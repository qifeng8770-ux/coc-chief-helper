/**
 * 纯前端 Canvas 2D 荣誉战绩海报生成器（1080×1440 轻拟态高清 PNG）
 * - buildPosterViewModel: 纯函数，整理首领档案、六王、核心装备、4 宫格指标、前 6 枚已点亮勋章与水印
 * - renderHonorPosterToDataUrl: 零外链纯原生 Canvas 2D 绘制，单图加载超时 2.5s 自动降级文字徽标
 * - downloadPosterPng: 兼容桌面与移动端浏览器的一键 PNG 下载
 */

import { getHeroIcon, getEquipmentIcon } from '../data/game-icons.js?v=20261224-12';

const CANONICAL_HERO_SLOTS = [
  { key: 'bk', id: 28000000, name: '野蛮人之王', short: '蛮王' },
  { key: 'aq', id: 28000001, name: '弓箭女皇', short: '女王' },
  { key: 'gw', id: 28000002, name: '大守护者', short: '咏王' },
  { key: 'rc', id: 28000004, name: '飞盾战神', short: '闰土' },
  { key: 'mp', id: 28000006, name: '亡灵王子', short: '亡灵王' },
  { key: 'dd', id: 28000007, name: '龙爵', short: '龙爵' }
];

const EQUIP_PRIORITY_KEYS = new Map([
  ['blizzard_axe', 100],
  ['electro_boots', 95],
  ['spiky_ball', 90],
  ['fireball', 88],
  ['rocket_spear', 86],
  ['action_figure', 84],
  ['magic_mirror', 82],
  ['meteor_staff', 80],
  ['rocket_backpack', 78],
  ['revenge_deck', 76],
  ['giant_gauntlet', 74],
  ['dark_crown', 72],
  ['snake_bracelet', 70],
  ['frost_flake', 68],
  ['frozen_arrow', 66],
  ['heroic_torch', 64],
  ['stick_horse', 62]
]);

function clampInt(val, min, max, fallback = 0) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function formatNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

function normalizeDisplayTag(raw) {
  const s = String(raw || '').trim();
  if (!s || s === '未标注标签') return '';
  const cleaned = s.toUpperCase().replace(/[^0-9A-Z]/g, '');
  return cleaned ? `#${cleaned}` : '';
}

function stripHeroPrefix(label) {
  const raw = String(label || '').trim();
  if (!raw) return '';
  const parts = raw.split(/[·:：]/);
  const tail = parts.length > 1 ? parts[parts.length - 1].trim() : raw;
  return tail.replace(/[（(][^）)]*[）)]/g, '').trim() || raw;
}

function formatDateDot(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '2026.12.24';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

function buildCanonicalHeroes(profile, officialPlayer) {
  const sourceList = [];
  if (Array.isArray(profile?.heroes) && profile.heroes.length > 0) {
    sourceList.push(...profile.heroes);
  }
  if (Array.isArray(officialPlayer?.heroes) && officialPlayer.heroes.length > 0) {
    sourceList.push(...officialPlayer.heroes);
  }

  const byKey = new Map();
  for (const raw of sourceList) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.village && String(raw.village).toLowerCase() !== 'home') continue;
    const iconPath = getHeroIcon(raw);
    if (!iconPath) continue;
    const slot = CANONICAL_HERO_SLOTS.find((s) => getHeroIcon(s.key) === iconPath);
    if (!slot) continue;
    const lv = clampInt(raw.level ?? raw.lvl, 0, 200, 0);
    const prev = byKey.get(slot.key);
    if (!prev || lv > prev.level) {
      byKey.set(slot.key, {
        key: slot.key,
        id: slot.id,
        name: slot.name,
        short: slot.short,
        level: lv,
        maxLevel: clampInt(raw.maxLevel, 0, 200, 0),
        upgrading: Boolean(raw.upgrading),
        icon: iconPath
      });
    }
  }

  return CANONICAL_HERO_SLOTS.map((slot) => {
    const found = byKey.get(slot.key);
    if (found) return found;
    return {
      key: slot.key,
      id: slot.id,
      name: slot.name,
      short: slot.short,
      level: 0,
      maxLevel: 0,
      upgrading: false,
      icon: getHeroIcon(slot.key)
    };
  });
}

function buildCoreEquipments(profile, officialPlayer) {
  const candidates = [];

  const pushCandidate = (item, hintRarity = '') => {
    if (!item || typeof item !== 'object') return;
    const level = clampInt(item.level ?? item.lvl, 0, 60, 0);
    if (level <= 0) return;
    const maxLevel = clampInt(item.maxLevel, 0, 60, 0);
    const label = String(item.label || item.name || item.key || '').trim();
    if (!label) return;

    const icon = getEquipmentIcon(item) || getEquipmentIcon(label);
    const lowerLabel = label.toLowerCase();
    const isMythic =
      hintRarity === 'mythic' ||
      item.rarity === 'mythic' ||
      item.rarity === 'legendary' ||
      maxLevel >= 33 ||
      level >= 28 ||
      Number(item.id || item.gameId || item.data) === 90000063 ||
      /神话|暴雪战斧|暴风雪战斧|blizzard\s*axe/i.test(lowerLabel);

    const rarity = isMythic ? 'mythic' : item.rarity === 'common' ? 'common' : 'epic';
    const isMaxed = isMythic ? level >= 33 : rarity === 'epic' ? level >= 27 : level >= 18;
    const key = String(item.key || (isMythic && /战斧|axe/i.test(lowerLabel) ? 'blizzard_axe' : '')).trim();
    const shortName = stripHeroPrefix(label).slice(0, 8) || label.slice(0, 8);
    const dedupKey = icon || key || shortName;

    candidates.push({
      dedupKey,
      key,
      id: Number(item.gameId || item.id || item.data || 0) || 0,
      name: label,
      shortName,
      level,
      maxLevel: maxLevel || (isMythic ? 33 : rarity === 'epic' ? 27 : 18),
      rarity,
      isMaxed,
      icon,
      priority: EQUIP_PRIORITY_KEYS.get(key) || (isMythic ? 99 : 50)
    });
  };

  if (Array.isArray(profile?.unknownNewEquipments)) {
    for (const eq of profile.unknownNewEquipments) pushCandidate(eq);
  }
  if (Array.isArray(profile?.readyEpics)) {
    for (const eq of profile.readyEpics) pushCandidate(eq, 'epic');
  }
  if (Array.isArray(officialPlayer?.equipment || officialPlayer?.heroEquipment)) {
    const rawList = officialPlayer.equipment || officialPlayer.heroEquipment;
    for (const eq of rawList) {
      const lv = clampInt(eq?.level ?? eq?.lvl, 0, 60, 0);
      const maxLv = clampInt(eq?.maxLevel, 0, 60, 0);
      if (maxLv >= 27 || lv >= 18) {
        pushCandidate(eq, maxLv >= 33 ? 'mythic' : 'epic');
      }
    }
  }
  if (candidates.length === 0 && Array.isArray(profile?.lowLevelEpics)) {
    for (const eq of profile.lowLevelEpics) {
      if (clampInt(eq?.level, 0, 60, 0) > 0) pushCandidate(eq, 'epic');
    }
  }

  const deduped = new Map();
  for (const item of candidates) {
    const prev = deduped.get(item.dedupKey);
    if (!prev || item.level > prev.level || (item.rarity === 'mythic' && prev.rarity !== 'mythic')) {
      deduped.set(item.dedupKey, item);
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => {
      const tierA = a.rarity === 'mythic' ? 3 : a.isMaxed ? 2 : 1;
      const tierB = b.rarity === 'mythic' ? 3 : b.isMaxed ? 2 : 1;
      if (tierB !== tierA) return tierB - tierA;
      if (b.level !== a.level) return b.level - a.level;
      return b.priority - a.priority;
    })
    .slice(0, 6)
    .map(({ dedupKey, priority, ...rest }) => rest);
}

function buildFourKpis({ profile, highlights, officialPlayer, clanName }) {
  const warStars = Math.max(
    0,
    Number(highlights?.warStars ?? officialPlayer?.warStars ?? profile?.warStars ?? 0) || 0
  );
  const totalAttacks = Math.max(0, Number(highlights?.totalAttacks ?? 0) || 0);
  const totalTriples = Math.max(0, Number(highlights?.totalTriples ?? 0) || 0);
  const rawTripleRate = Number(highlights?.tripleRate);
  const hasTripleRate = totalAttacks > 0 && Number.isFinite(rawTripleRate);

  const fastestSec = Math.max(0, Number(highlights?.fastestTripleSec ?? 0) || 0);
  const fastestTarget = String(highlights?.fastestTripleTarget || '').trim();
  const maxStreak = Math.max(0, Number(highlights?.maxTripleStreak ?? 0) || 0);

  const currentClanDays = Math.max(0, Number(highlights?.currentClanDays ?? 0) || 0);
  const bestTrophies = Math.max(
    0,
    Number(
      highlights?.bestLegendTrophies ??
        officialPlayer?.bestTrophies ??
        profile?.bestTrophies ??
        officialPlayer?.trophies ??
        0
    ) || 0
  );

  const kpi1 = {
    key: 'warStars',
    label: '累计战星',
    value: warStars > 0 ? formatNumber(warStars) : '--',
    sub: warStars > 0 ? '官方部落战累计' : '同步档案解锁',
    tone: 'gold'
  };

  const kpi2 = {
    key: 'tripleRate',
    label: '历史三星率',
    value: hasTripleRate ? `${rawTripleRate.toFixed(1).replace(/\.0$/, '')}%` : '--',
    sub: hasTripleRate ? `${totalTriples} / ${totalAttacks} 场三星` : '拉取生涯高光解锁',
    tone: 'sapphire'
  };

  let kpi3;
  if (fastestSec > 0) {
    const streakNote = maxStreak >= 3 ? ` · ${maxStreak}连三` : '';
    kpi3 = {
      key: 'fastestTriple',
      label: '最快三星',
      value: `${fastestSec}秒`,
      sub: `${fastestTarget ? `平 ${fastestTarget}` : '闪电速推'}${streakNote}`,
      tone: 'purple'
    };
  } else if (maxStreak > 0) {
    kpi3 = {
      key: 'maxStreak',
      label: '最长连三',
      value: `${maxStreak} 连三`,
      sub: '连续三星战绩纪录',
      tone: 'purple'
    };
  } else {
    kpi3 = {
      key: 'fastestTriple',
      label: '最快三星',
      value: '--',
      sub: '拉取生涯高光解锁',
      tone: 'purple'
    };
  }

  let kpi4;
  if (currentClanDays > 0) {
    kpi4 = {
      key: 'clanDays',
      label: '在盟坚守',
      value: `${currentClanDays} 天`,
      sub: bestTrophies >= 5000 ? `最高 ${formatNumber(bestTrophies)} 杯` : clanName || '部落常青树',
      tone: 'emerald'
    };
  } else if (bestTrophies > 0) {
    kpi4 = {
      key: 'bestTrophies',
      label: '历史最高杯',
      value: formatNumber(bestTrophies),
      sub: bestTrophies >= 5000 ? '传奇杯荣誉殿堂' : '个人最高冲杯',
      tone: 'emerald'
    };
  } else {
    kpi4 = {
      key: 'bestTrophies',
      label: '在盟 / 最高杯',
      value: '--',
      sub: '同步档案解锁',
      tone: 'emerald'
    };
  }

  return [kpi1, kpi2, kpi3, kpi4];
}

/**
 * 纯函数：将档案、8 维进度、高光、勋章、称号整理为海报渲染所需的标准化 ViewModel
 */
export function buildPosterViewModel({
  profile = null,
  progress8D = null,
  highlights = null,
  badges = [],
  titleInfo = null,
  clanName = '',
  officialPlayer = null,
  now = new Date()
} = {}) {
  const safeProfile = profile && typeof profile === 'object' ? profile : {};
  const safeOfficial = officialPlayer && typeof officialPlayer === 'object' ? officialPlayer : {};
  const safeHighlights = highlights && typeof highlights === 'object' ? highlights : {};

  const townHall = clampInt(safeProfile.townHall ?? safeOfficial.th ?? safeOfficial.townHallLevel, 1, 19, 19);
  const tag = normalizeDisplayTag(safeProfile.tag || safeOfficial.tag || '') || '#CHIEF';
  const rawName = String(safeProfile.name || safeOfficial.name || '').trim();
  const nickname = rawName || (tag !== '#CHIEF' ? tag : '部落首领');
  const resolvedClanName =
    String(
      clanName ||
        safeHighlights.currentClanName ||
        safeProfile.clanName ||
        safeOfficial.clanName ||
        safeOfficial.clan?.name ||
        ''
    ).trim() || '国际服自由首领';

  const heroes = buildCanonicalHeroes(safeProfile, safeOfficial);
  const heroSum = heroes.reduce((acc, h) => acc + h.level, 0);
  const equipments = buildCoreEquipments(safeProfile, safeOfficial);
  const readyEpicCount = Array.isArray(safeProfile.readyEpics)
    ? safeProfile.readyEpics.length
    : equipments.filter((e) => e.level >= 18).length;

  const overallPct = clampInt(progress8D?.overallPct, 0, 100, 0);
  const progressMode = String(progress8D?.mode || 'manual');
  const dimensions = Array.isArray(progress8D?.dimensions)
    ? progress8D.dimensions.slice(0, 8).map((d) => ({
        key: String(d?.key || ''),
        label: String(d?.label || ''),
        pct: clampInt(d?.pct, 0, 100, 0),
        available: Boolean(d?.available)
      }))
    : [];

  const kpis = buildFourKpis({
    profile: safeProfile,
    highlights: safeHighlights,
    officialPlayer: safeOfficial,
    clanName: resolvedClanName
  });

  const allBadges = Array.isArray(badges) ? badges.filter((b) => b && typeof b === 'object') : [];
  const unlockedBadges = allBadges
    .filter((b) => Boolean(b.unlocked))
    .slice(0, 6)
    .map((b) => ({
      id: String(b.id || ''),
      name: String(b.name || '荣誉勋章'),
      icon: String(b.icon || 'star'),
      tier: ['mythic', 'gold', 'purple', 'emerald'].includes(b.tier) ? b.tier : 'gold',
      requirement: String(b.requirement || b.progressText || '已达成')
    }));

  const resolvedTitle = {
    title: String(titleInfo?.title || `${townHall}本荣誉首领`).trim(),
    subtitle: String(titleInfo?.subtitle || '国际服部落冲突 · 个人成长与战绩档案').trim(),
    tone: ['mythic', 'gold', 'purple', 'emerald', 'sapphire'].includes(titleInfo?.tone)
      ? titleInfo.tone
      : 'gold'
  };

  return {
    width: 1080,
    height: 1440,
    headerLabel: 'CLASH OF CLANS · 首领荣誉战绩卡',
    nickname,
    tag,
    townHall,
    clanName: resolvedClanName,
    titleInfo: resolvedTitle,
    overallPct,
    progressMode,
    dimensions,
    heroes,
    heroSum,
    equipments,
    readyEpicCount,
    kpis,
    badges: unlockedBadges,
    unlockedBadgeCount: allBadges.filter((b) => Boolean(b.unlocked)).length,
    totalBadgeCount: allBadges.length || 12,
    footer: {
      brand: '部落冲突首领助手 · Honor Hall',
      watermark: 'coc-chief-helper',
      generatedDate: formatDateDot(now),
      qrSeed: `coc-chief-helper:${tag}:${townHall}`
    }
  };
}

/**
 * 安全预加载同源图片：单图超时 2.5s 或失败自动返回 null，绝不阻塞或抛错
 */
export function loadImageSafe(src, timeoutMs = 2500) {
  if (!src || typeof src !== 'string' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        img.onload = null;
        img.onerror = null;
      } catch (_) {
        // ignore
      }
      resolve(null);
    }, Math.max(200, Number(timeoutMs) || 2500));

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        finish(img);
      } else {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    try {
      img.decoding = 'async';
      img.src = src;
    } catch (_) {
      finish(null);
    }
  });
}

// ---------- Canvas 2D 轻拟态绘图工具 ----------

const FONT_SANS =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_MONO = '"SF Mono", ui-monospace, Menlo, Consolas, monospace';

const TONE_PALETTE = {
  mythic: { main: '#D97706', soft: '#FEF3C7', border: '#F59E0B', text: '#92400E', gradEnd: '#DC2626' },
  gold: { main: '#C58A1E', soft: '#FEF7E0', border: '#EAB308', text: '#854D0E', gradEnd: '#E6A832' },
  purple: { main: '#7C3AED', soft: '#F3E8FF', border: '#A78BFA', text: '#5B21B6', gradEnd: '#9333EA' },
  emerald: { main: '#059669', soft: '#D1FAE5', border: '#34D399', text: '#065F46', gradEnd: '#10B981' },
  sapphire: { main: '#2563EB', soft: '#DBEAFE', border: '#60A5FA', text: '#1E40AF', gradEnd: '#3B82F6' }
};

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawNeuCard(ctx, x, y, w, h, radius = 26, fill = '#F5F8FD') {
  // 左上高光软阴影
  ctx.save();
  ctx.shadowColor = 'rgba(255, 255, 255, 0.92)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = -6;
  ctx.shadowOffsetY = -6;
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();

  // 右下轻拟态投影
  ctx.save();
  ctx.shadowColor = 'rgba(130, 148, 178, 0.28)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 9;
  ctx.shadowOffsetY = 11;
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();

  // 柔和微描边
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawInsetTile(ctx, x, y, w, h, radius = 18, fill = '#ECF1F9', stroke = 'rgba(203, 213, 225, 0.72)') {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawPill(ctx, x, y, w, h, bg, text, textColor, font, border = '') {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.fillStyle = textColor;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text ?? '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  const ellipsis = '…';
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(str.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return str.slice(0, Math.max(1, lo)) + ellipsis;
}

function drawFallbackMonogram(ctx, cx, cy, size, label, accent = '#3B82F6') {
  ctx.save();
  const r = size / 2;
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(1, '#DCE6F5');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.fillStyle = '#1E293B';
  ctx.font = `700 ${Math.round(size * 0.3)}px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(label || '首').slice(0, 2), cx, cy + 1);
  ctx.restore();
}

function drawBadgeMedal(ctx, cx, cy, radius, tier) {
  const pal = TONE_PALETTE[tier] || TONE_PALETTE.gold;
  ctx.save();
  const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  grad.addColorStop(0, pal.main);
  grad.addColorStop(1, pal.gradEnd);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // 内环高光
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 居中五角星矢量图形
  const spikes = 5;
  const outerR = radius * 0.48;
  const innerR = radius * 0.22;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / spikes) * i - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
}

function drawStylizedQrEmblem(ctx, x, y, size, seedStr) {
  const cells = 15;
  const pad = 8;
  const cellSize = (size - pad * 2) / cells;

  // 白色圆角底板
  ctx.save();
  drawRoundedRectPath(ctx, x, y, size, size, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 简单确定性哈希
  let h = 2166136261;
  const s = String(seedStr || 'coc-chief-helper');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  const isFinder = (r, c) =>
    (r < 5 && c < 5) || (r < 5 && c >= cells - 5) || (r >= cells - 5 && c < 5);

  const drawFinder = (r0, c0) => {
    const fx = x + pad + c0 * cellSize;
    const fy = y + pad + r0 * cellSize;
    const fw = 5 * cellSize;
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(fx, fy, fw, fw);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(fx + cellSize, fy + cellSize, 3 * cellSize, 3 * cellSize);
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(fx + 2 * cellSize, fy + 2 * cellSize, cellSize, cellSize);
  };

  drawFinder(0, 0);
  drawFinder(0, cells - 5);
  drawFinder(cells - 5, 0);

  ctx.fillStyle = '#1E293B';
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      if (isFinder(r, c)) continue;
      // 间隔留白防止紧贴定位块
      if ((r === 5 && c <= 5) || (c === 5 && r <= 5)) continue;
      if ((r === 5 && c >= cells - 6) || (c === cells - 6 && r <= 5)) continue;
      if ((r === cells - 6 && c <= 5) || (c === 5 && r >= cells - 6)) continue;
      const bit = ((h ^ Math.imul(r + 3, 73856093) ^ Math.imul(c + 7, 19349663)) >>> 0) % 5;
      if (bit === 0 || bit === 2) {
        ctx.fillRect(
          x + pad + c * cellSize + 0.4,
          y + pad + r * cellSize + 0.4,
          cellSize - 0.8,
          cellSize - 0.8
        );
      }
    }
  }
  ctx.restore();
}

/**
 * 使用浏览器原生 Canvas 2D 渲染 1080×1440 高清轻拟态荣誉战绩海报，返回 PNG DataURL
 */
export async function renderHonorPosterToDataUrl(viewModel, options = {}) {
  const vm = viewModel && typeof viewModel === 'object' ? viewModel : buildPosterViewModel({});
  const W = 1080;
  const H = 1440;
  const timeoutMs = Number(options.imageTimeoutMs || 2500);

  if (typeof document === 'undefined') {
    throw new Error('当前运行环境不支持 Canvas 海报渲染');
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器 Canvas 2D 上下文初始化失败');
  }

  // 并发预加载全部同源英雄与装备 PNG 图标（单图超时自动降级）
  const heroImgsPromise = Promise.all(
    (vm.heroes || []).map((h) => loadImageSafe(h.icon, timeoutMs))
  );
  const equipImgsPromise = Promise.all(
    (vm.equipments || []).map((eq) => loadImageSafe(eq.icon, timeoutMs))
  );
  const [heroImgs, equipImgs] = await Promise.all([heroImgsPromise, equipImgsPromise]);

  // 1. 浅灰蓝轻拟态底色 + 柔和鎏金/蓝宝环境光
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#EEF2F8');
  bgGrad.addColorStop(0.5, '#E8EEF7');
  bgGrad.addColorStop(1, '#E2E9F4');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const glowGold = ctx.createRadialGradient(940, 120, 20, 940, 120, 420);
  glowGold.addColorStop(0, 'rgba(234, 179, 8, 0.14)');
  glowGold.addColorStop(1, 'rgba(234, 179, 8, 0)');
  ctx.fillStyle = glowGold;
  ctx.fillRect(0, 0, W, H);

  const glowSapphire = ctx.createRadialGradient(140, 1260, 20, 140, 1260, 440);
  glowSapphire.addColorStop(0, 'rgba(59, 130, 246, 0.12)');
  glowSapphire.addColorStop(1, 'rgba(59, 130, 246, 0)');
  ctx.fillStyle = glowSapphire;
  ctx.fillRect(0, 0, W, H);

  // 精致外框高光线
  ctx.save();
  drawRoundedRectPath(ctx, 20, 20, W - 40, H - 40, 34);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const M = 48;
  const CW = W - M * 2; // 984

  // 2. 顶部题头栏 (y = 40..84)
  ctx.save();
  const shieldGrad = ctx.createLinearGradient(M, 44, M + 32, 76);
  shieldGrad.addColorStop(0, '#2563EB');
  shieldGrad.addColorStop(1, '#D97706');
  drawRoundedRectPath(ctx, M, 44, 34, 34, 10);
  ctx.fillStyle = shieldGrad;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 18px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', M + 17, 62);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = `700 20px ${FONT_SANS}`;
  ctx.fillText(vm.headerLabel || 'CLASH OF CLANS · 首领荣誉战绩卡', M + 46, 62);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 18px ${FONT_MONO}`;
  ctx.fillText(vm.footer?.generatedDate || '', W - M, 62);
  ctx.restore();

  // 3. 首领档案主卡 (y = 100..348, height = 248)
  const heroCardY = 100;
  const heroCardH = 248;
  drawNeuCard(ctx, M, heroCardY, CW, heroCardH, 28, '#F6F9FE');

  const titlePal = TONE_PALETTE[vm.titleInfo?.tone] || TONE_PALETTE.gold;

  // 主卡顶部精致渐变色带
  ctx.save();
  drawRoundedRectPath(ctx, M + 28, heroCardY, CW - 56, 5, 3);
  const topBarGrad = ctx.createLinearGradient(M + 28, heroCardY, M + CW - 28, heroCardY);
  topBarGrad.addColorStop(0, '#2563EB');
  topBarGrad.addColorStop(0.55, titlePal.main);
  topBarGrad.addColorStop(1, '#7C3AED');
  ctx.fillStyle = topBarGrad;
  ctx.fill();
  ctx.restore();

  // 左侧大本标签 + 部落名
  const leftX = M + 36;
  const thGrad = ctx.createLinearGradient(leftX, heroCardY + 32, leftX + 104, heroCardY + 68);
  thGrad.addColorStop(0, '#1D4ED8');
  thGrad.addColorStop(1, '#3B82F6');
  drawPill(ctx, leftX, heroCardY + 32, 98, 36, thGrad, `TH${vm.townHall}`, '#FFFFFF', `800 18px ${FONT_MONO}`);

  ctx.save();
  ctx.font = `600 19px ${FONT_SANS}`;
  const clanLabel = truncateText(ctx, `部落 · ${vm.clanName}`, 520);
  const clanPillW = Math.min(548, ctx.measureText(clanLabel).width + 34);
  drawPill(
    ctx,
    leftX + 112,
    heroCardY + 32,
    clanPillW,
    36,
    '#EBF1FA',
    clanLabel,
    '#334155',
    `600 18px ${FONT_SANS}`,
    'rgba(148, 163, 184, 0.35)'
  );
  ctx.restore();

  // 昵称与玩家标签
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 44px ${FONT_SANS}`;
  const displayNick = truncateText(ctx, vm.nickname, 630);
  ctx.fillText(displayNick, leftX, heroCardY + 114);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 20px ${FONT_MONO}`;
  ctx.fillText(vm.tag, leftX, heroCardY + 154);
  ctx.restore();

  // 动态称号胶囊
  ctx.save();
  ctx.font = `700 20px ${FONT_SANS}`;
  const titleText = truncateText(ctx, `✦ ${vm.titleInfo?.title || '荣誉首领'}`, 600);
  const titlePillW = Math.min(640, ctx.measureText(titleText).width + 38);
  drawPill(
    ctx,
    leftX,
    heroCardY + 182,
    titlePillW,
    40,
    titlePal.soft,
    titleText,
    titlePal.text,
    `700 20px ${FONT_SANS}`,
    titlePal.border
  );
  ctx.restore();

  // 右侧综合满本率大圆环
  const ringCx = W - M - 122;
  const ringCy = heroCardY + 124;
  const ringR = 76;

  ctx.save();
  // 圆环内柔和底盘
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR + 12, 0, Math.PI * 2);
  ctx.fillStyle = '#EDF2FA';
  ctx.fill();

  // 轨道
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = '#D5DFEE';
  ctx.lineWidth = 14;
  ctx.stroke();

  // 进度弧
  const pctRatio = Math.max(0, Math.min(1, (vm.overallPct || 0) / 100));
  if (pctRatio > 0) {
    const arcGrad = ctx.createLinearGradient(ringCx - ringR, ringCy - ringR, ringCx + ringR, ringCy + ringR);
    arcGrad.addColorStop(0, '#2563EB');
    arcGrad.addColorStop(0.55, '#7C3AED');
    arcGrad.addColorStop(1, '#D97706');
    ctx.beginPath();
    ctx.arc(ringCx, ringCy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pctRatio);
    ctx.strokeStyle = arcGrad;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 38px ${FONT_MONO}`;
  ctx.fillText(`${vm.overallPct}%`, ringCx, ringCy - 10);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 15px ${FONT_SANS}`;
  ctx.fillText('综合满本率', ringCx, ringCy + 24);
  ctx.restore();

  // 4. 4 宫格战绩指标 (y = 372..514, height = 142)
  const kpiY = 372;
  const kpiH = 142;
  const kpiGap = 18;
  const kpiW = (CW - kpiGap * 3) / 4;
  const kpis = Array.isArray(vm.kpis) ? vm.kpis.slice(0, 4) : [];

  kpis.forEach((item, idx) => {
    const kx = M + idx * (kpiW + kpiGap);
    const pal = TONE_PALETTE[item.tone] || TONE_PALETTE.sapphire;
    drawNeuCard(ctx, kx, kpiY, kpiW, kpiH, 22, '#F5F8FD');

    // 顶部细色条
    ctx.save();
    drawRoundedRectPath(ctx, kx + 20, kpiY + 14, 34, 5, 3);
    ctx.fillStyle = pal.main;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 17px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, item.label, kpiW - 40), kx + 20, kpiY + 40);

    // 自适应数值字号防溢出
    const valStr = String(item.value ?? '--');
    let valFontSize = 34;
    ctx.font = `800 ${valFontSize}px ${FONT_MONO}`;
    while (valFontSize > 22 && ctx.measureText(valStr).width > kpiW - 40) {
      valFontSize -= 2;
      ctx.font = `800 ${valFontSize}px ${FONT_MONO}`;
    }
    ctx.fillStyle = '#0F172A';
    ctx.fillText(valStr, kx + 20, kpiY + 82);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 14px ${FONT_SANS}`;
    ctx.fillText(truncateText(ctx, item.sub || '', kpiW - 40), kx + 20, kpiY + 117);
    ctx.restore();
  });

  // 5. 六王战力阵列 (y = 538..748, height = 210)
  const heroSecY = 538;
  const heroSecH = 210;
  drawNeuCard(ctx, M, heroSecY, CW, heroSecH, 26, '#F5F8FD');

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillText('六王战力阵列', M + 32, heroSecY + 36);
  drawPill(
    ctx,
    W - M - 184,
    heroSecY + 20,
    152,
    32,
    '#FEF7E0',
    `六王总级 ${vm.heroSum}`,
    '#92400E',
    `700 15px ${FONT_MONO}`,
    '#FCD34D'
  );
  ctx.restore();

  const innerX = M + 32;
  const innerW = CW - 64; // 920
  const slotGap = 14;
  const heroTileW = (innerW - slotGap * 5) / 6; // ~141.67
  const heroTileY = heroSecY + 66;
  const heroTileH = 122;

  (vm.heroes || []).slice(0, 6).forEach((hero, idx) => {
    const tx = innerX + idx * (heroTileW + slotGap);
    drawInsetTile(ctx, tx, heroTileY, heroTileW, heroTileH, 18, '#EDF2FA', 'rgba(203, 213, 225, 0.65)');

    const img = heroImgs[idx];
    const cx = tx + heroTileW / 2;
    const imgSize = 58;
    const imgY = heroTileY + 12;

    if (img) {
      ctx.save();
      drawRoundedRectPath(ctx, cx - imgSize / 2, imgY, imgSize, imgSize, 14);
      ctx.clip();
      ctx.drawImage(img, cx - imgSize / 2, imgY, imgSize, imgSize);
      ctx.restore();
    } else {
      drawFallbackMonogram(ctx, cx, imgY + imgSize / 2, imgSize, hero.short, '#2563EB');
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = hero.level > 0 ? '#0F172A' : '#94A3B8';
    ctx.font = `800 19px ${FONT_MONO}`;
    ctx.fillText(hero.level > 0 ? `Lv.${hero.level}` : '--', cx, heroTileY + 86);

    ctx.fillStyle = '#64748B';
    ctx.font = `600 14px ${FONT_SANS}`;
    ctx.fillText(hero.short, cx, heroTileY + 107);
    ctx.restore();
  });

  // 6. 核心满级 / 神话装备 (y = 772..978, height = 206)
  const eqSecY = 772;
  const eqSecH = 206;
  drawNeuCard(ctx, M, eqSecY, CW, eqSecH, 26, '#F5F8FD');

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillText('核心史诗 · 神话装备', M + 32, eqSecY + 36);
  drawPill(
    ctx,
    W - M - 184,
    eqSecY + 20,
    152,
    32,
    '#F3E8FF',
    `已成型 ${vm.readyEpicCount} 件`,
    '#6B21A8',
    `700 15px ${FONT_SANS}`,
    '#C4B5FD'
  );
  ctx.restore();

  const eqList = Array.isArray(vm.equipments) ? vm.equipments.slice(0, 6) : [];
  const eqTileY = eqSecY + 66;
  const eqTileH = 118;

  if (eqList.length > 0) {
    eqList.forEach((eq, idx) => {
      const tx = innerX + idx * (heroTileW + slotGap);
      const isMythic = eq.rarity === 'mythic';
      const tileFill = isMythic ? '#FFF9EB' : '#F2EEFC';
      const tileBorder = isMythic ? 'rgba(245, 158, 11, 0.75)' : 'rgba(139, 92, 246, 0.45)';
      drawInsetTile(ctx, tx, eqTileY, heroTileW, eqTileH, 18, tileFill, tileBorder);

      const img = equipImgs[idx];
      const cx = tx + heroTileW / 2;
      const imgSize = 54;
      const imgY = eqTileY + 12;

      if (img) {
        ctx.save();
        drawRoundedRectPath(ctx, cx - imgSize / 2, imgY, imgSize, imgSize, 13);
        ctx.clip();
        ctx.drawImage(img, cx - imgSize / 2, imgY, imgSize, imgSize);
        ctx.restore();
      } else {
        drawFallbackMonogram(
          ctx,
          cx,
          imgY + imgSize / 2,
          imgSize,
          eq.shortName,
          isMythic ? '#D97706' : '#7C3AED'
        );
      }

      // 等级角标
      const lvBg = isMythic ? '#D97706' : eq.isMaxed ? '#7C3AED' : '#3B82F6';
      drawPill(
        ctx,
        cx - 32,
        eqTileY + 71,
        64,
        21,
        lvBg,
        `Lv.${eq.level}`,
        '#FFFFFF',
        `700 13px ${FONT_MONO}`
      );

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#334155';
      ctx.font = `600 13px ${FONT_SANS}`;
      ctx.fillText(truncateText(ctx, eq.shortName || eq.name, heroTileW - 14), cx, eqTileY + 104);
      ctx.restore();
    });
  } else {
    drawInsetTile(ctx, innerX, eqTileY, innerW, eqTileH, 18, '#EDF2FA');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 18px ${FONT_SANS}`;
    ctx.fillText('导入游戏村庄 JSON 或同步官方档案即可展示核心史诗与神话装备', W / 2, eqTileY + eqTileH / 2);
    ctx.restore();
  }

  // 7. 已点亮荣誉勋章墙（最多前 6 枚）(y = 1002..1262, height = 260)
  const badgeSecY = 1002;
  const badgeSecH = 260;
  drawNeuCard(ctx, M, badgeSecY, CW, badgeSecH, 26, '#F5F8FD');

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillText('荣誉勋章殿堂', M + 32, badgeSecY + 36);
  drawPill(
    ctx,
    W - M - 184,
    badgeSecY + 20,
    152,
    32,
    '#D1FAE5',
    `已点亮 ${vm.unlockedBadgeCount} / ${vm.totalBadgeCount}`,
    '#065F46',
    `700 15px ${FONT_MONO}`,
    '#6EE7B7'
  );
  ctx.restore();

  const badgeList = Array.isArray(vm.badges) ? vm.badges.slice(0, 6) : [];
  const badgeGridY = badgeSecY + 66;
  if (badgeList.length > 0) {
    const cols = 3;
    const bGapX = 16;
    const bGapY = 14;
    const bW = (innerW - bGapX * (cols - 1)) / cols; // ~296
    const bH = 80;

    badgeList.forEach((badge, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = innerX + col * (bW + bGapX);
      const by = badgeGridY + row * (bH + bGapY);
      const pal = TONE_PALETTE[badge.tier] || TONE_PALETTE.gold;

      drawInsetTile(ctx, bx, by, bW, bH, 18, '#FAFBFD', pal.border);
      drawBadgeMedal(ctx, bx + 36, by + bH / 2, 22, badge.tier);

      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillText(truncateText(ctx, badge.name, bW - 82), bx + 68, by + 29);

      ctx.fillStyle = '#64748B';
      ctx.font = `500 13px ${FONT_SANS}`;
      ctx.fillText(truncateText(ctx, badge.requirement || '荣誉达成', bW - 82), bx + 68, by + 54);
      ctx.restore();
    });
  } else {
    drawInsetTile(ctx, innerX, badgeGridY, innerW, 168, 18, '#EDF2FA');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 18px ${FONT_SANS}`;
    ctx.fillText('同步村庄与生涯高光，点亮属于你的 12 枚部落冲突荣誉勋章', W / 2, badgeGridY + 84);
    ctx.restore();
  }

  // 8. 底部品牌水印与离线二维码徽标 (y = 1286..1404)
  const footY = 1286;
  const footH = 114;
  drawNeuCard(ctx, M, footY, CW, footH, 24, '#F4F7FC');

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 22px ${FONT_SANS}`;
  ctx.fillText(vm.footer?.brand || '部落冲突首领助手 · Honor Hall', M + 32, footY + 38);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 16px ${FONT_SANS}`;
  ctx.fillText('国际服首领成长与部落战荣誉档案 · 纯前端本地实时渲染', M + 32, footY + 68);

  ctx.fillStyle = '#2563EB';
  ctx.font = `700 15px ${FONT_MONO}`;
  ctx.fillText(
    `${vm.footer?.watermark || 'coc-chief-helper'}  ·  ${vm.tag}  ·  ${vm.footer?.generatedDate || ''}`,
    M + 32,
    footY + 94
  );
  ctx.restore();

  drawStylizedQrEmblem(ctx, W - M - 114, footY + 13, 88, vm.footer?.qrSeed || 'coc-chief-helper');

  return canvas.toDataURL('image/png');
}

/**
 * 触发浏览器下载 PNG 海报（兼容桌面与移动端）
 */
export function downloadPosterPng(dataUrl, filename = 'coc-honor-poster.png') {
  if (!dataUrl || typeof dataUrl !== 'string' || typeof document === 'undefined') {
    return false;
  }
  const safeName =
    String(filename || 'coc-honor-poster.png')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'coc-honor-poster.png';
  const finalName = safeName.toLowerCase().endsWith('.png') ? safeName : `${safeName}.png`;

  let objectUrl = '';
  let href = dataUrl;
  try {
    if (dataUrl.startsWith('data:image/') && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx > 0) {
        const meta = dataUrl.slice(5, commaIdx);
        const mime = meta.split(';')[0] || 'image/png';
        const binStr = atob(dataUrl.slice(commaIdx + 1));
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        href = objectUrl;
      }
    }
  } catch (_) {
    href = dataUrl;
  }

  const link = document.createElement('a');
  link.href = href;
  link.download = finalName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (objectUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (_) {
        // ignore
      }
    }, 3000);
  }
  return true;
}
