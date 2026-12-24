/**
 * 部落冲突首领助手 · 「0 元实时问 AI 军师」Supabase Edge Function
 * - 纯 Deno 标准 Web API，零外部冷门依赖
 * - 强校验 Supabase JWT 登录态（区分真实 401 与鉴权服务 503）
 * - 仅服务端 service_role 调用原子扣减与按原始日期退费 RPC，彻底杜绝普通用户自行退费刷额度
 * - 全局 20s 推理总时间预算（覆盖响应正文读取，为失败退费预留余量，严格低于前端 28s 超时）
 * - 支持 Gemini AQ.* (Vertex Express -> AI Studio) 与 AIza* (AI Studio)，全程 x-goog-api-key 请求头
 */

const PRIMARY_ORIGIN = 'https://qifeng8770-ux.github.io';
const VERTEX_BASE_URL = 'https://aiplatform.googleapis.com/v1/publishers/google';
const AI_STUDIO_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

const DEFAULT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview'
];

const MAX_QUESTION_LEN = 600;
const MAX_HISTORY_ITEMS = 6;
const MAX_HISTORY_ITEM_LEN = 800;
const SUPABASE_RPC_TIMEOUT_MS = 6000;
const TOTAL_REQUEST_BUDGET_MS = 24000;
const REFUND_RESERVE_MS = 3500;
const TOTAL_LLM_BUDGET_MS = 18000;
const PER_ATTEMPT_MAX_TIMEOUT_MS = 7500;
const MIN_ATTEMPT_BUDGET_MS = 2500;

const PRESET_PROMPTS: Record<string, string> = {
  diagnose_village:
    '请结合我当前的村庄大本、六王等级、英雄装备与施工队列，诊断下一步最优先升级的 3 个目标和矿石分配建议。',
  match_army:
    '根据我目前已成型的英雄装备和大本等级，推荐 2 套当前版本胜率最高、最稳的配兵流派及操作要点。',
  equip_priority:
    '结合当前传奇杯大数据胜率和我现有的装备情况，我的闪亮/星辉矿石接下来优先喂哪两件装备性价比最高？',
  war_attack_tip:
    '当前大本版本打部落战和CWL联赛，最稳的保二争三开局清边与大守护技能释放节奏是什么？'
};

const SYSTEM_PROMPT = [
  '你是「部落冲突首领助手」内置的资深部落冲突（Clash of Clans 国际服）首领军师，熟悉 TH11~TH19 版本生态、六王轮升策略、普通/史诗/神话英雄装备矿石性价比、主流配兵流派与部落战/CWL联赛打法。',
  '回答要求：',
  '1. 紧扣用户传入的【玩家村庄档案】和【全服装备胜率大数据】给具体、可落地的建议；如果用户未导入村庄档案，先给通用思路再简短提示可导入档案获得更精准诊断。',
  '2. 语气像有经验的老首领直接聊实战：口语化、干脆利落、分条清晰，先给结论再说原因，整体控制在 220~420 字以内。',
  '3. 严禁使用夸张 AI 套话（禁止出现“狂喜”“炸裂”“王炸”“重磅”“划重点”“作为AI”“综上所述”等空泛套话），严禁输出任何 HTML 标签或 Markdown 链接。',
  '4. 仅可使用纯文本换行、`**关键词**` 少量加粗、`- ` 或 `1. ` 列表排版。',
  '5. 你必须且只能输出严格 JSON 对象，格式为：',
  '{"answer": "你的实战建议正文", "followUps": ["简短追问1", "简短追问2"]}',
  '其中 followUps 提供 2~3 条与刚才回答紧密相关的简短追问（每条不超过 22 字）。'
].join('\n');

interface QuotaInfo {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  usage_date: string;
  is_admin: boolean;
  refunded?: boolean;
}

interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

function resolveCorsOrigin(originHeader: string | null): string {
  const origin = String(originHeader || '').trim();
  if (!origin) return PRIMARY_ORIGIN;
  if (origin === PRIMARY_ORIGIN) return origin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return origin;
  }
  const extraOrigin = (Deno.env.get('ALLOWED_ORIGIN') || '').trim();
  if (extraOrigin && origin === extraOrigin) {
    return origin;
  }
  return PRIMARY_ORIGIN;
}

function buildCorsHeaders(req: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveCorsOrigin(req.headers.get('origin')),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function jsonResponse(
  req: Request,
  payload: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8'
    }
  });
}

function sanitizeErrorMessage(message: unknown, apiKey = ''): string {
  let text = String(message || '').replace(/\s+/g, ' ').trim();
  if (apiKey) {
    const encoded = encodeURIComponent(apiKey);
    text = text.split(apiKey).join('[REDACTED]').split(encoded).join('[REDACTED]');
  }
  return text.slice(0, 240);
}

/**
 * 带全程超时的 fetch + body 读取（响应头返回后继续保护 res.text() 读取）
 */
async function fetchTextWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ status: number; ok: boolean; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(100, timeoutMs));
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = res.status === 204 ? '' : await res.text();
    return { status: res.status, ok: res.ok, text };
  } finally {
    clearTimeout(timer);
  }
}

function resolveGeminiEndpoints(apiKey: string, envBaseUrl = ''): string[] {
  const key = apiKey.trim();
  const custom = envBaseUrl.trim().replace(/\/+$/, '');
  const isAq = key.startsWith('AQ.');

  if (custom) {
    const list = [custom];
    if (isAq) {
      if (custom === VERTEX_BASE_URL) list.push(AI_STUDIO_BASE_URL);
      else if (custom === AI_STUDIO_BASE_URL) list.push(VERTEX_BASE_URL);
    }
    return list;
  }

  return isAq ? [AI_STUDIO_BASE_URL, VERTEX_BASE_URL] : [AI_STUDIO_BASE_URL];
}

function resolveCandidateModels(envModel = ''): string[] {
  const preferred = envModel.trim();
  const out: string[] = [];
  if (preferred) out.push(preferred);
  for (const m of DEFAULT_MODELS) {
    if (!out.includes(m)) out.push(m);
  }
  return out;
}

function stripJsonFence(text: string): string {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return raw;
}

function parseAdvisorModelJson(rawText: string): { answer: string; followUps: string[] } {
  const stripped = stripJsonFence(rawText);
  if (!stripped) {
    throw new Error('empty_model_output');
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(stripped.slice(start, end + 1));
      } catch {
        parsed = null;
      }
    }
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const record = parsed as Record<string, unknown>;
    const rawAnswer =
      typeof record.answer === 'string'
        ? record.answer
        : typeof record.reply === 'string'
          ? record.reply
          : typeof record.content === 'string'
            ? record.content
            : '';
    const answer = rawAnswer.trim();
    if (!answer) {
      throw new Error('missing_or_nonstring_answer_field');
    }
    const rawFollowUps = Array.isArray(record.followUps) ? record.followUps : [];
    const followUps = rawFollowUps
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.replace(/\s+/g, ' ').trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 3);
    return { answer, followUps };
  }

  throw new Error('invalid_json_output');
}

function sanitizeHistory(raw: unknown): HistoryMessage[] {
  if (!Array.isArray(raw)) return [];
  const clean: HistoryMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (rec.failed === true) continue;
    const role = rec.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const content = String(rec.content ?? '')
      .trim()
      .slice(0, MAX_HISTORY_ITEM_LEN);
    if (!content) continue;
    clean.push({ role, content });
  }
  return clean.slice(-MAX_HISTORY_ITEMS);
}

/**
 * 结构化白名单摘要：按完整条目裁剪，绝不暴力截断 JSON 字符串导致破坏结构或丢失末尾全服数据
 */
function formatVillagePromptBlock(raw: unknown): string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '';
  const v = raw as Record<string, unknown>;
  if (v.hasProfile === false) return '';

  const lines: string[] = [];
  const th = Number(v.townHall);
  if (Number.isInteger(th) && th > 0) {
    lines.push(`大本等级：TH${th}`);
  }

  if (Array.isArray(v.heroLevels) && v.heroLevels.length > 0) {
    const hs = v.heroLevels
      .slice(0, 6)
      .map((h) => {
        if (!h || typeof h !== 'object') return '';
        const hr = h as Record<string, unknown>;
        const name = String(hr.name || '').trim().slice(0, 20);
        const lv = Math.max(0, Math.floor(Number(hr.level) || 0));
        return name ? `${name} Lv.${lv}${hr.upgrading ? '(升)' : ''}` : '';
      })
      .filter(Boolean);
    if (hs.length > 0) lines.push(`六王等级：${hs.join('、')}`);
  }

  if (Array.isArray(v.mythicEquipments) && v.mythicEquipments.length > 0) {
    const ms = v.mythicEquipments
      .slice(0, 6)
      .map((e) => {
        if (!e || typeof e !== 'object') return '';
        const er = e as Record<string, unknown>;
        const name = String(er.name || '').trim().slice(0, 30);
        const lv = Math.max(0, Math.floor(Number(er.level) || 0));
        return name ? `${name} Lv.${lv}` : '';
      })
      .filter(Boolean);
    if (ms.length > 0) lines.push(`神话/新版本装备：${ms.join('、')}`);
  }

  if (Array.isArray(v.readyEpics) && v.readyEpics.length > 0) {
    const es = v.readyEpics
      .slice(0, 16)
      .map((e) => {
        if (!e || typeof e !== 'object') return '';
        const er = e as Record<string, unknown>;
        const name = String(er.name || '').trim().slice(0, 24);
        const lv = Math.max(0, Math.floor(Number(er.level) || 0));
        return name ? `${name}(Lv.${lv})` : '';
      })
      .filter(Boolean);
    if (es.length > 0) lines.push(`已成型史诗装备：${es.join('、')}`);
  }

  if (Array.isArray(v.missingEpics) && v.missingEpics.length > 0) {
    const me = v.missingEpics
      .slice(0, 14)
      .map((e) => {
        if (!e || typeof e !== 'object') return '';
        const er = e as Record<string, unknown>;
        const name = String(er.name || '').trim().slice(0, 24);
        const lv = Math.max(0, Math.floor(Number(er.level) || 0));
        return name ? (lv > 0 ? `${name}(Lv.${lv})` : name) : '';
      })
      .filter(Boolean);
    if (me.length > 0) lines.push(`未成型/缺失史诗：${me.join('、')}`);
  }

  if (Array.isArray(v.activeUpgrades) && v.activeUpgrades.length > 0) {
    const up = v.activeUpgrades
      .slice(0, 8)
      .map((u) => {
        if (!u || typeof u !== 'object') return '';
        const ur = u as Record<string, unknown>;
        const name = String(ur.name || '').trim().slice(0, 24);
        const targetLv = Math.max(0, Math.floor(Number(ur.targetLevel ?? ur.toLevel ?? 0) || 0));
        const timer = String(ur.timerText || '').trim().slice(0, 20);
        if (!name) return '';
        return `${name}${targetLv > 0 ? `→Lv.${targetLv}` : ''}${timer ? `(${timer})` : ''}`;
      })
      .filter(Boolean);
    if (up.length > 0) lines.push(`当前施工中：${up.join('、')}`);
  }

  if (Array.isArray(v.underleveledDefenses) && v.underleveledDefenses.length > 0) {
    const defs = v.underleveledDefenses
      .slice(0, 6)
      .map((d) => {
        if (!d || typeof d !== 'object') return '';
        const dr = d as Record<string, unknown>;
        const name = String(dr.name || '').trim().slice(0, 24);
        const minLv = Math.max(0, Math.floor(Number(dr.minLevel) || 0));
        const maxLv = Math.max(0, Math.floor(Number(dr.maxLevel) || 0));
        return name ? `${name}(Lv.${minLv}/${maxLv})` : '';
      })
      .filter(Boolean);
    if (defs.length > 0) lines.push(`短板防御：${defs.join('、')}`);
  }

  return lines.join('\n');
}

function formatMetaPromptBlock(rawMeta: unknown, fallbackVillageRaw: unknown): string {
  const m =
    rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
      ? (rawMeta as Record<string, unknown>)
      : null;
  const fallbackCombos =
    fallbackVillageRaw && typeof fallbackVillageRaw === 'object' && !Array.isArray(fallbackVillageRaw)
      ? (fallbackVillageRaw as Record<string, unknown>).topMetaCombos
      : null;
  const combos = Array.isArray(m?.topMetaCombos)
    ? m.topMetaCombos
    : Array.isArray(fallbackCombos)
      ? fallbackCombos
      : [];
  if (combos.length === 0) return '';

  const lines: string[] = [];
  if (m?.date) {
    lines.push(`传奇杯样本日期：${String(m.date).trim().slice(0, 20)}`);
  }
  const rows = combos
    .slice(0, 10)
    .map((c) => {
      if (!c || typeof c !== 'object') return '';
      const cr = c as Record<string, unknown>;
      const hero = String(cr.hero || '').trim().slice(0, 16);
      const combo = String(cr.combo || '').trim().slice(0, 36);
      const wr = Number(cr.threeStarRate);
      const ur = Number(cr.usageRate);
      if (!hero || !combo) return '';
      return `${hero}: ${combo} (三星${Number.isFinite(wr) ? wr : 0}% / 出场${Number.isFinite(ur) ? ur : 0}%)`;
    })
    .filter(Boolean);
  if (rows.length > 0) {
    lines.push(...rows);
  }
  return lines.join('\n');
}

function buildUserPrompt(
  question: string,
  villageContext: unknown,
  metaContext: unknown
): string {
  const parts: string[] = [];
  const villageStr = formatVillagePromptBlock(villageContext);
  if (villageStr) {
    parts.push(`【玩家村庄档案】\n${villageStr}`);
  }
  const metaStr = formatMetaPromptBlock(metaContext, villageContext);
  if (metaStr) {
    parts.push(`【全服装备胜率大数据】\n${metaStr}`);
  }
  parts.push(`【玩家提问】\n${question}`);
  return parts.join('\n\n');
}

async function verifySupabaseUser(
  supabaseUrl: string,
  anonKey: string,
  accessToken: string,
  timeoutMs = SUPABASE_RPC_TIMEOUT_MS
): Promise<
  | { ok: true; userId: string }
  | { ok: false; kind: 'unauthorized' | 'service_error' }
> {
  try {
    const res = await fetchTextWithTimeout(
      `${supabaseUrl}/auth/v1/user`,
      {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`
        }
      },
      timeoutMs
    );
    if (res.status === 401 || res.status === 403) {
      return { ok: false, kind: 'unauthorized' };
    }
    if (!res.ok) {
      return { ok: false, kind: 'service_error' };
    }
    const data = res.text ? JSON.parse(res.text) : null;
    const userId = String(data?.id || '').trim();
    return userId ? { ok: true, userId } : { ok: false, kind: 'unauthorized' };
  } catch {
    return { ok: false, kind: 'service_error' };
  }
}

/**
 * 仅使用受信任服务端 SUPABASE_SERVICE_ROLE_KEY 调用扣减/退费 RPC
 */
async function callServiceQuotaRpc(
  supabaseUrl: string,
  serviceRoleKey: string,
  rpcName: 'consume_ai_advisor_quota_for_user' | 'refund_ai_advisor_quota_for_user',
  rpcBody: Record<string, unknown>,
  timeoutMs = SUPABASE_RPC_TIMEOUT_MS
): Promise<{ ok: boolean; status: number; quota: QuotaInfo | null }> {
  try {
    const res = await fetchTextWithTimeout(
      `${supabaseUrl}/rest/v1/rpc/${rpcName}`,
      {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(rpcBody)
      },
      timeoutMs
    );
    let data: unknown = null;
    if (res.text) {
      try {
        data = JSON.parse(res.text);
      } catch {
        data = null;
      }
    }
    if (!res.ok || !data || typeof data !== 'object') {
      return { ok: false, status: res.status, quota: null };
    }
    return { ok: true, status: res.status, quota: data as QuotaInfo };
  } catch {
    return { ok: false, status: 0, quota: null };
  }
}

async function callGeminiAdvisor(params: {
  apiKey: string;
  baseUrlEnv: string;
  modelEnv: string;
  history: HistoryMessage[];
  userPrompt: string;
  totalBudgetMs?: number;
}): Promise<{ ok: true; answer: string; followUps: string[]; model: string } | { ok: false; reason: string }> {
  const { apiKey, baseUrlEnv, modelEnv, history, userPrompt } = params;
  const budgetMs = Math.max(MIN_ATTEMPT_BUDGET_MS, params.totalBudgetMs || TOTAL_LLM_BUDGET_MS);
  const deadline = Date.now() + budgetMs;

  const endpoints = resolveGeminiEndpoints(apiKey, baseUrlEnv);
  const models = resolveCandidateModels(modelEnv);
  const errors: string[] = [];

  const contents = [
    ...history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    })),
    {
      role: 'user',
      parts: [{ text: userPrompt }]
    }
  ];

  const requestPayload = {
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }]
    },
    contents,
    generationConfig: {
      temperature: 0.45,
      maxOutputTokens: 1400,
      responseMimeType: 'application/json'
    }
  };

  const tryOneModel = async (
    endpoint: string,
    model: string
  ): Promise<
    | { ok: true; answer: string; followUps: string[]; model: string }
    | { ok: false; status: number; transient: boolean; stopEndpoint: boolean }
  > => {
    const remainingMs = deadline - Date.now();
    if (remainingMs < MIN_ATTEMPT_BUDGET_MS) {
      errors.push('total_budget_exhausted');
      return { ok: false, status: 0, transient: false, stopEndpoint: true };
    }

    const attemptTimeoutMs = Math.min(PER_ATTEMPT_MAX_TIMEOUT_MS, remainingMs);
    const modelPath = model.startsWith('models/') ? model : `models/${model}`;
    const url = `${endpoint}/${modelPath}:generateContent`;

    try {
      const res = await fetchTextWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(requestPayload)
        },
        attemptTimeoutMs
      );

      if (!res.ok) {
        errors.push(`${model}@${res.status}: ${sanitizeErrorMessage(res.text, apiKey)}`);
        const stopEndpoint = res.status === 401 || res.status === 403;
        const transient = res.status === 429 || res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504;
        return { ok: false, status: res.status, transient, stopEndpoint };
      }

      const envelope = JSON.parse(res.text);
      const candidates = Array.isArray(envelope?.candidates) ? envelope.candidates : [];
      const parts = Array.isArray(candidates[0]?.content?.parts)
        ? candidates[0].content.parts
        : [];
      const text = parts
        .filter((p: Record<string, unknown>) => p?.thought !== true)
        .map((p: Record<string, unknown>) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();

      const parsed = parseAdvisorModelJson(text);
      return {
        ok: true,
        answer: parsed.answer,
        followUps: parsed.followUps,
        model
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${model}: ${sanitizeErrorMessage(msg, apiKey)}`);
      return { ok: false, status: 0, transient: true, stopEndpoint: false };
    }
  };

  for (const endpoint of endpoints) {
    let sawTransientOnEndpoint = false;
    let endpointStopped = false;

    for (const model of models) {
      if (deadline - Date.now() < MIN_ATTEMPT_BUDGET_MS) {
        errors.push('total_budget_exhausted');
        return { ok: false, reason: errors.slice(-3).join(' | ') };
      }
      const attempt = await tryOneModel(endpoint, model);
      if (attempt.ok) {
        return attempt;
      }
      if (attempt.transient) {
        sawTransientOnEndpoint = true;
      }
      if (attempt.stopEndpoint) {
        endpointStopped = true;
        break;
      }
    }

    // 若本端点仅遇到 503/429 瞬时拥堵且仍有充裕预算，短暂退避后对首选模型快速重试 1 次
    if (!endpointStopped && sawTransientOnEndpoint && models[0] && deadline - Date.now() >= 5000) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      const retry = await tryOneModel(endpoint, models[0]);
      if (retry.ok) {
        return retry;
      }
    }
  }

  return {
    ok: false,
    reason: errors.slice(-3).join(' | ') || 'all_models_failed'
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(req)
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'method_not_allowed', message: '仅支持 POST 请求' }, 405);
  }

  // 从请求入口开始计算全局截止时间（24s，严格小于前端 28s 超时，并为退费预留余量）
  const requestDeadline = Date.now() + TOTAL_REQUEST_BUDGET_MS;
  const remainingBudgetMs = () => Math.max(0, requestDeadline - Date.now());

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (
    Deno.env.get('SUPABASE_ANON_KEY') ||
    req.headers.get('apikey') ||
    ''
  ).trim();
  const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      req,
      { error: 'service_misconfigured', message: '云端服务环境变量未就绪，请稍后再试' },
      503
    );
  }

  // 1. 强校验 Authorization: Bearer <jwt>（区分真实 401 与鉴权服务 503）
  const authHeader = (req.headers.get('authorization') || '').trim();
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const accessToken = bearerMatch ? bearerMatch[1].trim() : '';
  if (!accessToken) {
    return jsonResponse(
      req,
      { error: 'unauthorized', message: '请先登录云端账号后再向 AI 军师提问' },
      401
    );
  }

  const authTimeoutMs = Math.min(SUPABASE_RPC_TIMEOUT_MS, Math.max(1000, remainingBudgetMs() - REFUND_RESERVE_MS));
  const userCheck = await verifySupabaseUser(supabaseUrl, supabaseAnonKey, accessToken, authTimeoutMs);
  if (!userCheck.ok) {
    if (userCheck.kind === 'service_error') {
      return jsonResponse(
        req,
        { error: 'auth_unavailable', message: '账号鉴权服务暂时繁忙，请稍后再试' },
        503
      );
    }
    return jsonResponse(
      req,
      { error: 'unauthorized', message: '登录状态已过期，请重新登录后再试' },
      401
    );
  }

  const verifiedUserId = userCheck.userId;

  // 2. 解析并校验请求体（纳入全局预算保护，防止慢请求体耗尽后续推理与退费预算）
  let body: Record<string, unknown>;
  try {
    const bodyTimeoutMs = Math.min(3000, Math.max(500, remainingBudgetMs() - REFUND_RESERVE_MS - MIN_ATTEMPT_BUDGET_MS));
    let bodyTimer: ReturnType<typeof setTimeout> | undefined;
    const rawBodyText = await Promise.race([
      req.text(),
      new Promise<never>((_, reject) => {
        bodyTimer = setTimeout(() => reject(new Error('request_body_timeout')), bodyTimeoutMs);
      })
    ]).finally(() => {
      if (bodyTimer !== undefined) clearTimeout(bodyTimer);
    });
    const parsed = JSON.parse(rawBodyText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse(req, { error: 'invalid_body', message: '请求参数格式不正确' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof Error && err.message === 'request_body_timeout') {
      return jsonResponse(req, { error: 'request_timeout', message: '请求发送超时，请重试' }, 503);
    }
    return jsonResponse(req, { error: 'invalid_json', message: '请求体必须是有效 JSON' }, 400);
  }

  const presetId = String(body.preset || '').trim();
  let question = String(body.question ?? '').trim().slice(0, MAX_QUESTION_LEN);
  if (!question && presetId && PRESET_PROMPTS[presetId]) {
    question = PRESET_PROMPTS[presetId];
  }
  if (!question) {
    return jsonResponse(
      req,
      { error: 'empty_question', message: '请输入想咨询的问题，或先选择一个快捷提问场景' },
      400
    );
  }

  const history = sanitizeHistory(body.history);
  const villageContext = body.villageContext;
  const metaContext = body.metaContext;

  // 3. 扣减前确认仍有足够预算完成扣减 + 至少 1 次推理 + 退费，避免先扣费再预算耗尽
  const preConsumeRemaining = remainingBudgetMs();
  if (preConsumeRemaining < MIN_ATTEMPT_BUDGET_MS + REFUND_RESERVE_MS + 1500) {
    return jsonResponse(
      req,
      { error: 'upstream_timeout', message: '当前网络响应较慢，未扣减本次次数，请稍后重试' },
      503
    );
  }
  const consumeTimeoutMs = Math.min(
    SUPABASE_RPC_TIMEOUT_MS,
    Math.max(1200, preConsumeRemaining - MIN_ATTEMPT_BUDGET_MS - REFUND_RESERVE_MS)
  );
  const consumeRes = await callServiceQuotaRpc(
    supabaseUrl,
    serviceRoleKey,
    'consume_ai_advisor_quota_for_user',
    { p_user_id: verifiedUserId },
    consumeTimeoutMs
  );
  if (!consumeRes.ok || !consumeRes.quota) {
    return jsonResponse(
      req,
      { error: 'quota_check_failed', message: '配额校验服务暂时繁忙，请稍后再试' },
      503
    );
  }

  const quota = consumeRes.quota;
  if (!quota.allowed) {
    return jsonResponse(
      req,
      {
        error: 'quota_exceeded',
        message: '今日免费问军师次数已用完（北京时间 00:00 重置）',
        quota
      },
      429
    );
  }

  // 单次请求内防重退费闭包：按原始扣减 usage_date 退费，仅确认 refunded === true 才告知已退还
  let refundAttempted = false;
  const tryRefundOnce = async (): Promise<{ refunded: boolean; quota: QuotaInfo }> => {
    if (refundAttempted || !quota.usage_date) {
      return { refunded: false, quota };
    }
    refundAttempted = true;
    const refundTimeoutMs = Math.min(REFUND_RESERVE_MS, Math.max(1200, remainingBudgetMs()));
    const refundRes = await callServiceQuotaRpc(
      supabaseUrl,
      serviceRoleKey,
      'refund_ai_advisor_quota_for_user',
      { p_user_id: verifiedUserId, p_usage_date: quota.usage_date },
      refundTimeoutMs
    );
    const refunded = Boolean(refundRes.ok && refundRes.quota && refundRes.quota.refunded === true);
    return {
      refunded,
      quota: refunded && refundRes.quota ? refundRes.quota : quota
    };
  };

  // 4. 调用 Gemini（20s 总预算，失败按原日期尝试退费并诚实回报状态）
  const geminiApiKey = (Deno.env.get('GEMINI_API_KEY') || '').trim();
  if (!geminiApiKey) {
    const r = await tryRefundOnce();
    return jsonResponse(
      req,
      {
        error: 'ai_unconfigured',
        message: r.refunded
          ? '云端 AI 军师尚未完成密钥配置，已自动退还本次次数，请稍后再试'
          : '云端 AI 军师尚未完成密钥配置，请稍后刷新剩余次数再试',
        refunded: r.refunded,
        quota: r.quota
      },
      503
    );
  }

  const userPrompt = buildUserPrompt(question, villageContext, metaContext);
  const remainingForLlmMs = Math.min(
    TOTAL_LLM_BUDGET_MS,
    requestDeadline - Date.now() - REFUND_RESERVE_MS
  );
  const llmResult =
    remainingForLlmMs >= MIN_ATTEMPT_BUDGET_MS
      ? await callGeminiAdvisor({
          apiKey: geminiApiKey,
          baseUrlEnv: Deno.env.get('GEMINI_BASE_URL') || '',
          modelEnv: Deno.env.get('GEMINI_MODEL') || '',
          history,
          userPrompt,
          totalBudgetMs: remainingForLlmMs
        })
      : { ok: false as const, reason: 'request_budget_exhausted_before_llm' };

  if (!llmResult.ok) {
    console.error('[ai-advisor] upstream failed:', llmResult.reason);
    const r = await tryRefundOnce();
    return jsonResponse(
      req,
      {
        error: 'upstream_unavailable',
        message: r.refunded
          ? 'AI 军师当前思考繁忙或线路波动，已自动退还本次次数，请稍后再试'
          : 'AI 军师当前思考繁忙或线路波动，本次额度同步稍有延迟，请刷新后重试',
        refunded: r.refunded,
        quota: r.quota
      },
      503
    );
  }

  return jsonResponse(
    req,
    {
      answer: llmResult.answer,
      followUps: llmResult.followUps,
      model: llmResult.model,
      quota
    },
    200
  );
});
