/**
 * 零依赖免费 Gemini LLM 客户端（基于 Node 20 原生 fetch）
 * - 兼容 AI Studio (AIza*) 与 Vertex AI Express Mode (AQ.*) 双端点
 * - 支持默认模型降级链 + 404 时自动调用 /models 动态发现最新可用 gemini-*-flash
 * - 支持 429/5xx/超时有限退避重试、AbortController 30s 超时、JSON 强约束输出
 * - 提供带调用预算上限的 createBudgetedLlmClient，无密钥或超预算时静默返回 null，永不阻塞主同步
 */

export const VERTEX_BASE_URL = 'https://aiplatform.googleapis.com/v1/publishers/google';
export const AI_STUDIO_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export const DEFAULT_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash'
];

export const EXCLUDED_MODEL_TOKENS = [
  'embedding',
  'tts',
  'image',
  'imagen',
  'veo',
  'audio',
  'live',
  'vision',
  'tuning',
  'robotics',
  'computer-use',
  'aqa'
];

const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_RETRY_DELAYS = [2000, 5000];

/**
 * 脱敏错误信息，确保任何日志或返回值绝不泄露 API Key 原文
 */
export function sanitizeErrorMessage(message = '', apiKey = '') {
  let text = String(message || '').replace(/\s+/g, ' ').trim();
  if (apiKey) {
    const encoded = encodeURIComponent(apiKey);
    text = text.split(apiKey).join('[REDACTED]').split(encoded).join('[REDACTED]');
  }
  text = text.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]');
  return text.slice(0, 260);
}

/**
 * 按密钥前缀与可选环境变量解析候选端点列表
 * - AQ.* 优先尝试 Vertex AI Express Mode，备选 AI Studio
 * - AIza* 等默认使用 AI Studio
 */
export function resolveGeminiEndpoints(apiKey = '', envBaseUrl = '') {
  const key = String(apiKey || '').trim();
  const custom = String(envBaseUrl || '').trim().replace(/\/+$/, '');
  const isAq = key.startsWith('AQ.');

  if (custom) {
    const endpoints = [custom];
    if (isAq) {
      if (custom === VERTEX_BASE_URL) {
        endpoints.push(AI_STUDIO_BASE_URL);
      } else if (custom === AI_STUDIO_BASE_URL) {
        endpoints.push(VERTEX_BASE_URL);
      }
    }
    return endpoints;
  }

  return isAq ? [VERTEX_BASE_URL, AI_STUDIO_BASE_URL] : [AI_STUDIO_BASE_URL];
}

/**
 * 解析候选模型降级链
 */
export function resolveCandidateModels(envModel = '', fallbackModels = DEFAULT_GEMINI_MODELS) {
  const preferred = String(envModel || '').trim();
  const baseList = Array.isArray(fallbackModels) && fallbackModels.length > 0
    ? fallbackModels.map((m) => String(m || '').trim()).filter(Boolean)
    : [...DEFAULT_GEMINI_MODELS];

  const out = [];
  if (preferred) out.push(preferred);
  for (const m of baseList) {
    if (!out.includes(m)) out.push(m);
  }
  return out;
}

/**
 * 剥离 Markdown ```json 围栏并解析 JSON
 */
export function stripJsonFence(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return '';

  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  return raw;
}

export function parseJsonStrict(text = '') {
  const stripped = stripJsonFence(text);
  if (!stripped) {
    throw new Error('Empty JSON payload');
  }
  try {
    return JSON.parse(stripped);
  } catch (firstErr) {
    // 兜底提取最外层 JSON 对象或数组
    const objStart = stripped.indexOf('{');
    const objEnd = stripped.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      return JSON.parse(stripped.slice(objStart, objEnd + 1));
    }
    const arrStart = stripped.indexOf('[');
    const arrEnd = stripped.lastIndexOf(']');
    if (arrStart >= 0 && arrEnd > arrStart) {
      return JSON.parse(stripped.slice(arrStart, arrEnd + 1));
    }
    throw firstErr;
  }
}

export function isTransientLlmError(err) {
  const status = Number(err?.status || 0);
  if (status === 429 || (status >= 500 && status <= 599)) return true;
  if (err?.name === 'AbortError' || err?.isTimeout) return true;
  const msg = String(err?.message || err || '').toLowerCase();
  const markers = [
    'http 429',
    'http 500',
    'http 502',
    'http 503',
    'http 504',
    'resource_exhausted',
    'unavailable',
    'too many requests',
    'timed out',
    'timeout',
    'aborted',
    'econnreset',
    'fetch failed',
    'network'
  ];
  return markers.some((m) => msg.includes(m));
}

export function isModelNotFoundError(err) {
  const status = Number(err?.status || 0);
  if (status === 404) return true;
  const msg = String(err?.message || err || '').toLowerCase();
  return msg.includes('http 404') || msg.includes('not_found') || msg.includes('no longer available');
}

function parseGeminiFlashRank(modelId = '') {
  const low = String(modelId).toLowerCase();
  const match = low.match(/gemini-(\d+)(?:\.(\d+))?/);
  const major = match ? Number(match[1]) : 0;
  const minor = match && match[2] ? Number(match[2]) : 0;
  const notLite = low.includes('lite') ? 0 : 1;
  const isStable = /(preview|exp|alpha|beta|latest)/.test(low) ? 0 : 1;
  return [major, minor, notLite, isStable];
}

function compareFlashModelsDesc(a, b) {
  const ra = parseGeminiFlashRank(a);
  const rb = parseGeminiFlashRank(b);
  for (let i = 0; i < ra.length; i += 1) {
    if (rb[i] !== ra[i]) return rb[i] - ra[i];
  }
  return b.localeCompare(a);
}

function sleep(ms) {
  const wait = Number(ms) || 0;
  if (wait <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, wait));
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  let timer = null;
  let timedOut = false;

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(`Request timeout after ${timeoutMs}ms`);
      timeoutErr.isTimeout = true;
      timeoutErr.name = 'AbortError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isAiStudioEndpoint(baseUrl) {
  try {
    const parsed = new URL(String(baseUrl || '').trim());
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'generativelanguage.googleapis.com';
  } catch (err) {
    return false;
  }
}

/**
 * 当预设模型全部 404 时，动态请求 AI Studio /models 发现最新可用 gemini-*-flash 模型
 * - 仅适用于 AI Studio（Vertex Express 不提供通用 /publishers/google/models 列表接口）
 * - 使用 x-goog-api-key 请求头传递密钥，并对请求与解析异常统一做脱敏
 */
export async function discoverGeminiFlashModels(
  apiKey,
  baseUrl,
  { fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}
) {
  const key = String(apiKey || '').trim();
  if (!key || typeof fetchImpl !== 'function') return [];
  const cleanBase = String(baseUrl || AI_STUDIO_BASE_URL).replace(/\/+$/, '');
  if (!isAiStudioEndpoint(cleanBase)) return [];
  const listUrl = `${cleanBase}/models?pageSize=100`;

  let data;
  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      listUrl,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-goog-api-key': key
        }
      },
      timeoutMs
    );

    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} on /models`);
      err.status = res.status;
      throw err;
    }

    data = await res.json();
  } catch (err) {
    const safeErr = new Error(sanitizeErrorMessage(err?.message || err, key));
    if (err?.status) safeErr.status = err.status;
    throw safeErr;
  }
  const models = Array.isArray(data?.models) ? data.models : [];
  const seen = new Set();
  const candidates = [];

  for (const entry of models) {
    const rawName = String(entry?.name || '').trim();
    if (!rawName) continue;
    const shortName = rawName.split('/').pop();
    const low = shortName.toLowerCase();
    if (!low.includes('gemini') || !low.includes('flash')) continue;
    if (EXCLUDED_MODEL_TOKENS.some((tok) => low.includes(tok))) continue;
    const methods = Array.isArray(entry?.supportedGenerationMethods)
      ? entry.supportedGenerationMethods
      : [];
    if (methods.length > 0 && !methods.includes('generateContent')) continue;
    if (!seen.has(shortName)) {
      seen.add(shortName);
      candidates.push(shortName);
    }
  }

  candidates.sort(compareFlashModelsDesc);
  return candidates;
}

async function requestGeminiOnce({
  apiKey,
  baseUrl,
  model,
  systemPrompt,
  userPrompt,
  temperature,
  maxOutputTokens,
  fetchImpl,
  timeoutMs
}) {
  const modelPath = model.startsWith('models/') ? model : `models/${model}`;
  const url = `${baseUrl}/${modelPath}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: String(userPrompt || '') }] }],
    generationConfig: {
      temperature: typeof temperature === 'number' ? temperature : 0.3,
      maxOutputTokens: typeof maxOutputTokens === 'number' ? maxOutputTokens : 2048,
      responseMimeType: 'application/json'
    }
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: String(systemPrompt) }] };
  }

  const res = await fetchWithTimeout(
    fetchImpl,
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(body)
    },
    timeoutMs
  );

  let payloadText = '';
  try {
    payloadText = await res.text();
  } catch (err) {
    payloadText = '';
  }

  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${sanitizeErrorMessage(payloadText, apiKey)}`);
    err.status = res.status;
    throw err;
  }

  let respJson;
  try {
    respJson = JSON.parse(payloadText);
  } catch (err) {
    throw new Error(`Invalid Gemini envelope JSON: ${sanitizeErrorMessage(err.message, apiKey)}`);
  }

  const candidates = Array.isArray(respJson?.candidates) ? respJson.candidates : [];
  if (candidates.length === 0) {
    throw new Error('Gemini returned empty candidates');
  }
  const parts = Array.isArray(candidates[0]?.content?.parts) ? candidates[0].content.parts : [];
  const rawText = parts.map((p) => String(p?.text || '')).join('').trim();
  if (!rawText) {
    throw new Error('Gemini returned empty text');
  }

  return parseJsonStrict(rawText);
}

async function runWithTransientRetry(fn, retryDelays = DEFAULT_RETRY_DELAYS) {
  const delays = Array.isArray(retryDelays) ? retryDelays : DEFAULT_RETRY_DELAYS;
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= delays.length || !isTransientLlmError(err)) {
        throw err;
      }
      const waitMs = delays[attempt];
      attempt += 1;
      await sleep(waitMs);
    }
  }
}

/**
 * 调用免费 Gemini 生成结构化 JSON
 * - 未配置 apiKey 时直接返回 { configured: false, ok: false, data: null, reason: 'unconfigured' }
 * - 任何失败均安全捕获并返回 { configured: true, ok: false, data: null, reason }，绝不抛未捕获异常
 */
export async function callGeminiJson({
  apiKey = process.env.GEMINI_API_KEY,
  baseUrl = process.env.GEMINI_BASE_URL,
  model = process.env.GEMINI_MODEL,
  fallbackModels = DEFAULT_GEMINI_MODELS,
  systemPrompt = '',
  userPrompt = '',
  temperature = 0.3,
  maxOutputTokens = 2048,
  fetchImpl = globalThis.fetch,
  retryDelays = DEFAULT_RETRY_DELAYS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  consumeHttpBudget = null
} = {}) {
  const key = String(apiKey || '').trim();
  if (!key) {
    return { configured: false, ok: false, data: null, model: null, baseUrl: null, reason: 'unconfigured' };
  }
  if (typeof fetchImpl !== 'function') {
    return { configured: true, ok: false, data: null, model: null, baseUrl: null, reason: 'fetch_unavailable' };
  }

  const endpoints = resolveGeminiEndpoints(key, baseUrl);
  const candidateModels = resolveCandidateModels(model, fallbackModels);
  const attemptErrors = [];
  let sawNotFound = false;
  let httpBudgetExhausted = false;

  const tryConsumeHttp = () => {
    if (typeof consumeHttpBudget !== 'function') return true;
    const ok = consumeHttpBudget();
    if (!ok) {
      httpBudgetExhausted = true;
    }
    return ok;
  };

  const tryModelsOnEndpoint = async (endpoint, modelList) => {
    for (const modelName of modelList) {
      if (httpBudgetExhausted) return null;
      try {
        const data = await runWithTransientRetry(
          () => {
            if (!tryConsumeHttp()) {
              const budgetErr = new Error('http_budget_exceeded');
              budgetErr.isBudgetExhausted = true;
              throw budgetErr;
            }
            return requestGeminiOnce({
              apiKey: key,
              baseUrl: endpoint,
              model: modelName,
              systemPrompt,
              userPrompt,
              temperature,
              maxOutputTokens,
              fetchImpl,
              timeoutMs
            });
          },
          retryDelays
        );
        return { ok: true, data, model: modelName, baseUrl: endpoint };
      } catch (err) {
        if (err?.isBudgetExhausted) {
          attemptErrors.push('http_budget_exceeded');
          return null;
        }
        if (isModelNotFoundError(err)) {
          sawNotFound = true;
        }
        attemptErrors.push(`${modelName}: ${sanitizeErrorMessage(err?.message || err, key)}`);
      }
    }
    return null;
  };

  for (const endpoint of endpoints) {
    if (httpBudgetExhausted) break;
    const hit = await tryModelsOnEndpoint(endpoint, candidateModels);
    if (hit) {
      return { configured: true, ...hit, reason: '' };
    }
  }

  // 预设模型全部 404 时，仅对 AI Studio 端点动态发现最新可用 gemini-*-flash
  if (sawNotFound && !httpBudgetExhausted) {
    for (const endpoint of endpoints) {
      if (httpBudgetExhausted) break;
      if (!isAiStudioEndpoint(endpoint)) continue;
      if (!tryConsumeHttp()) {
        attemptErrors.push('http_budget_exceeded');
        break;
      }
      let discovered = [];
      try {
        discovered = await discoverGeminiFlashModels(key, endpoint, { fetchImpl, timeoutMs: Math.min(timeoutMs, 15000) });
      } catch (err) {
        attemptErrors.push(`discover: ${sanitizeErrorMessage(err?.message || err, key)}`);
        continue;
      }
      const freshModels = discovered.filter((m) => !candidateModels.includes(m)).slice(0, 3);
      if (freshModels.length === 0) continue;
      const hit = await tryModelsOnEndpoint(endpoint, freshModels);
      if (hit) {
        return { configured: true, ...hit, reason: '' };
      }
    }
  }

  return {
    configured: true,
    ok: false,
    data: null,
    model: null,
    baseUrl: null,
    reason: attemptErrors.slice(-3).join(' | ') || 'all_models_failed'
  };
}

/**
 * 创建带业务调用数 + 实际 HTTP 请求数双预算控制的免费 LLM 客户端
 * - 未配置密钥或超预算时返回 null 并记录原因，绝不抛未捕获异常
 */
export function createBudgetedLlmClient({
  apiKey = process.env.GEMINI_API_KEY,
  baseUrl = process.env.GEMINI_BASE_URL,
  model = process.env.GEMINI_MODEL,
  fallbackModels = DEFAULT_GEMINI_MODELS,
  maxCallsPerRun = 8,
  maxHttpRequestsPerRun,
  fetchImpl = globalThis.fetch,
  retryDelays = DEFAULT_RETRY_DELAYS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  temperature = 0.3,
  maxOutputTokens = 2048
} = {}) {
  const trimmedKey = String(apiKey || '').trim();
  const configured = Boolean(trimmedKey);
  const budget = Math.max(0, Number.isFinite(Number(maxCallsPerRun)) ? Number(maxCallsPerRun) : 8);
  const httpBudget = Number.isFinite(Number(maxHttpRequestsPerRun))
    ? Math.max(0, Number(maxHttpRequestsPerRun))
    : budget > 0
      ? Math.max(budget + 6, budget * 2)
      : 0;

  let callsUsed = 0;
  let httpRequestsUsed = 0;
  let lastModel = '';
  let stickyModel = '';
  let stickyBaseUrl = '';
  let lastReason = configured ? '' : 'unconfigured';
  const errors = [];

  function consumeHttpBudget() {
    if (httpRequestsUsed >= httpBudget) {
      lastReason = `http_budget_exceeded (${httpRequestsUsed}/${httpBudget})`;
      return false;
    }
    httpRequestsUsed += 1;
    return true;
  }

  async function generateJson({
    systemPrompt = '',
    userPrompt = '',
    temperature: callTemp,
    maxOutputTokens: callMaxTokens
  } = {}) {
    if (!configured) {
      lastReason = 'unconfigured';
      return null;
    }
    if (callsUsed >= budget) {
      lastReason = `budget_exceeded (${callsUsed}/${budget})`;
      return null;
    }
    if (httpRequestsUsed >= httpBudget) {
      lastReason = `http_budget_exceeded (${httpRequestsUsed}/${httpBudget})`;
      return null;
    }

    callsUsed += 1;
    try {
      const res = await callGeminiJson({
        apiKey: trimmedKey,
        baseUrl: stickyBaseUrl || baseUrl,
        model: stickyModel || model,
        fallbackModels,
        systemPrompt,
        userPrompt,
        temperature: typeof callTemp === 'number' ? callTemp : temperature,
        maxOutputTokens: typeof callMaxTokens === 'number' ? callMaxTokens : maxOutputTokens,
        fetchImpl,
        retryDelays,
        timeoutMs,
        consumeHttpBudget
      });
      if (res.ok) {
        lastModel = res.model || lastModel;
        if (res.model) stickyModel = res.model;
        if (res.baseUrl) stickyBaseUrl = res.baseUrl;
        lastReason = '';
        return res.data;
      }
      lastReason = res.reason || 'generation_failed';
      errors.push(lastReason);
      return null;
    } catch (err) {
      lastReason = sanitizeErrorMessage(err?.message || err, trimmedKey);
      errors.push(lastReason);
      return null;
    }
  }

  return {
    configured,
    isConfigured: () => configured,
    generateJson,
    getStats: () => ({
      configured,
      callsUsed,
      maxCallsPerRun: budget,
      remainingCalls: Math.max(0, budget - callsUsed),
      httpRequestsUsed,
      maxHttpRequestsPerRun: httpBudget,
      remainingHttpRequests: Math.max(0, httpBudget - httpRequestsUsed),
      lastModel,
      lastReason,
      errors: [...errors]
    })
  };
}
