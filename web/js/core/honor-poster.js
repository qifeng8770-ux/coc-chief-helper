/**
 * 纯前端 Canvas 2D 荣誉战绩海报生成器（1080×1440 轻拟态高清 PNG）
 * - buildPosterViewModel: 纯函数，整理首领档案、六王、核心装备、4 宫格指标、前 6 枚已点亮勋章与水印
 * - renderHonorPosterToDataUrl: 零外链纯原生 Canvas 2D 绘制，单图加载超时 2.5s 自动降级文字徽标
 * - downloadPosterPng: 兼容桌面与移动端浏览器的一键 PNG 下载
 */

import { getHeroIcon, getHeroFullIcon, getEquipmentIcon } from '../data/game-icons.js?v=20261224-13';

export const POSTER_THEMES = Object.freeze([
  { id: 'imax_obsidian', label: '暗夜复联', desc: '黑金青光 IMAX' },
  { id: 'magma_forge', label: '烈焰战神', desc: '熔岩暗金史诗' },
  { id: 'cosmic_thunder', label: '星穹雷霆', desc: '暗紫电弧幻影' },
  { id: 'classic_light', label: '经典拟态', desc: '浅灰蓝轻拟态' }
]);

const CINEMA_THEME_PALETTES = {
  imax_obsidian: {
    id: 'imax_obsidian',
    seed: 2026,
    bgStops: ['#040712', '#0E1C36', '#091122', '#03050B'],
    coreGlowA: 'rgba(255, 175, 45, 0.52)',
    coreGlowB: 'rgba(34, 211, 238, 0.36)',
    rayColor: 'rgba(255, 200, 92, 0.13)',
    accent1: '#FBBF24',
    accent2: '#38BDF8',
    accentDeep: '#B45309',
    fogColor: '#070D1C',
    sparkColors: ['#FEF08A', '#F59E0B', '#38BDF8', '#FFFFFF'],
    cardBg: 'rgba(9, 16, 32, 0.80)',
    cardBorder: 'rgba(251, 191, 36, 0.42)',
    mode: 'rays',
    editionText: 'IMAX EDITION · CLASH OF CLANS'
  },
  magma_forge: {
    id: 'magma_forge',
    seed: 7777,
    bgStops: ['#110306', '#2D0A10', '#180509', '#070102'],
    coreGlowA: 'rgba(255, 80, 28, 0.56)',
    coreGlowB: 'rgba(251, 191, 36, 0.34)',
    rayColor: 'rgba(255, 110, 48, 0.15)',
    accent1: '#FB923C',
    accent2: '#F43F5E',
    accentDeep: '#991B1B',
    fogColor: '#140407',
    sparkColors: ['#FEF08A', '#FB923C', '#EF4444', '#FFFFFF'],
    cardBg: 'rgba(24, 7, 11, 0.82)',
    cardBorder: 'rgba(251, 146, 60, 0.48)',
    mode: 'magma',
    editionText: 'WARLORD EDITION · CLASH OF CLANS'
  },
  cosmic_thunder: {
    id: 'cosmic_thunder',
    seed: 9999,
    bgStops: ['#070416', '#1E0D47', '#0F0829', '#04020D'],
    coreGlowA: 'rgba(168, 85, 247, 0.55)',
    coreGlowB: 'rgba(56, 189, 248, 0.40)',
    rayColor: 'rgba(192, 132, 252, 0.14)',
    accent1: '#E879F9',
    accent2: '#38BDF8',
    accentDeep: '#6D28D9',
    fogColor: '#0A051D',
    sparkColors: ['#F5D0FE', '#C084FC', '#38BDF8', '#FDE68A'],
    cardBg: 'rgba(15, 9, 36, 0.82)',
    cardBorder: 'rgba(192, 132, 252, 0.50)',
    mode: 'lightning',
    editionText: 'ELECTRO TITAN EDITION · CLASH OF CLANS'
  }
};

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
        icon: iconPath,
        fullIcon: getHeroFullIcon(slot.key)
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
      icon: getHeroIcon(slot.key),
      fullIcon: getHeroFullIcon(slot.key)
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

function drawSlantCardPath(ctx, x, y, w, h, slant = 16) {
  ctx.beginPath();
  ctx.moveTo(x + slant, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - slant, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

function renderSuperheroCinemaPoster(ctx, vm, theme, heroFullMap, equipImgs) {
  const W = 1080;
  const H = 1440;
  const FONT = FONT_SANS;
  const DISPLAY = '"Arial Black", "Impact", "PingFang SC", system-ui, sans-serif';

  let seed = theme.seed || 2026;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // 1. 深空电影级暗底渐变
  const bgGrad = ctx.createLinearGradient(0, 0, W * 0.85, H);
  bgGrad.addColorStop(0, theme.bgStops[0]);
  bgGrad.addColorStop(0.36, theme.bgStops[1]);
  bgGrad.addColorStop(0.7, theme.bgStops[2]);
  bgGrad.addColorStop(1, theme.bgStops[3]);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. 英雄背后的超新星核心光爆 + 右上冷暖对撞轮廓光
  const burst = ctx.createRadialGradient(480, 390, 24, 480, 390, 620);
  burst.addColorStop(0, theme.coreGlowA);
  burst.addColorStop(0.45, theme.coreGlowB);
  burst.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = burst;
  ctx.fillRect(0, 0, W, 1020);

  const counterGlow = ctx.createRadialGradient(930, 210, 10, 930, 210, 480);
  counterGlow.addColorStop(0, theme.coreGlowB);
  counterGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = counterGlow;
  ctx.fillRect(300, 0, 780, 760);

  // 3. 主题专属氛围特效（IMAX 神光 / 熔岩斩击 / 雷霆电弧）
  ctx.save();
  if (theme.mode === 'rays') {
    ctx.translate(480, 390);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + 0.14;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 960, a, a + 0.048);
      ctx.closePath();
      const g = ctx.createRadialGradient(0, 0, 50, 0, 0, 880);
      g.addColorStop(0, theme.rayColor);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fill();
    }
  } else if (theme.mode === 'magma') {
    for (let i = 0; i < 6; i++) {
      const y0 = 140 + i * 150;
      const g = ctx.createLinearGradient(0, y0, W, y0 - 300);
      g.addColorStop(0, 'rgba(255,80,20,0)');
      g.addColorStop(0.5, 'rgba(255,140,45,0.26)');
      g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2.5 + (i % 2) * 3;
      ctx.beginPath();
      ctx.moveTo(-60, y0);
      ctx.lineTo(W + 60, y0 - 300);
      ctx.stroke();
    }
  } else {
    const drawBolt = (x1, y1, x2, y2, color, lw) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.shadowColor = color;
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let s = 1; s < 11; s++) {
        const t = s / 11;
        ctx.lineTo(x1 + (x2 - x1) * t + (rand() - 0.5) * 70, y1 + (y2 - y1) * t + (rand() - 0.5) * 44);
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    };
    drawBolt(70, 20, 350, 410, 'rgba(56,189,248,0.75)', 3.2);
    drawBolt(1010, 40, 720, 460, 'rgba(232,121,249,0.75)', 3.2);
    drawBolt(190, 480, 20, 820, 'rgba(192,132,252,0.50)', 2.2);
    drawBolt(960, 480, 1060, 920, 'rgba(56,189,248,0.50)', 2.2);
  }
  ctx.restore();

  // 4. 倾斜巨幅 TH 大本建筑水印
  ctx.save();
  ctx.translate(W / 2, 290);
  ctx.rotate(-0.07);
  ctx.font = `900 320px ${DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.032)';
  ctx.fillText(`TH${vm.townHall}`, 0, 0);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.065)';
  ctx.strokeText(`TH${vm.townHall}`, 0, 0);
  ctx.restore();

  // 5. 顶部非对称电影版眉（左英文版式 + 右斜切部落徽标）
  ctx.save();
  ctx.font = `800 20px ${FONT}`;
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
  ctx.fillText(theme.editionText, 54, 62);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  ctx.font = `800 21px ${FONT}`;
  const clanParts = [vm.clanName, vm.tag].filter(Boolean);
  const clanTagText = `⚔ ${truncateText(ctx, clanParts.join('  ·  ') || '首领荣誉档案', 380)}`;
  const cw = Math.min(440, ctx.measureText(clanTagText).width + 48);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  drawSlantCardPath(ctx, W - 54 - cw, 42, cw, 40, 12);
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = theme.accent1;
  ctx.textAlign = 'center';
  ctx.fillText(clanTagText, W - 54 - cw / 2, 63);
  ctx.restore();

  // 6. 非对称复联式全员「全身立绘」群像构图（零边框，远中近三景深层次）
  const drawHeroFull = (key, { cx, cy, targetH, rot = 0, glowColor, glowBlur = 32, alpha = 1 }) => {
    const img = heroFullMap.get(key);
    if (!img || !img.height) return;
    const scale = targetH / img.height;
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  };

  // 天空后景：龙爵右上俯冲、亡灵王左上翱翔
  drawHeroFull('dd', { cx: 880, cy: 255, targetH: 375, rot: -0.06, glowColor: theme.accent1, glowBlur: 34, alpha: 0.94 });
  drawHeroFull('mp', { cx: 215, cy: 245, targetH: 325, rot: 0.05, glowColor: theme.accent2, glowBlur: 32, alpha: 0.94 });

  // 中景两翼：咏王左翼悬浮、闰土右翼突刺
  drawHeroFull('gw', { cx: 145, cy: 485, targetH: 390, glowColor: theme.accent2, glowBlur: 28, alpha: 0.96 });
  drawHeroFull('rc', { cx: 915, cy: 495, targetH: 410, glowColor: theme.accent2, glowBlur: 28, alpha: 0.96 });

  // 前景双 C 位巨像：蛮王与女王全身耸立中央
  drawHeroFull('bk', { cx: 410, cy: 445, targetH: 520, glowColor: theme.accent1, glowBlur: 44, alpha: 1 });
  drawHeroFull('aq', { cx: 645, cy: 460, targetH: 520, glowColor: theme.accent2, glowBlur: 42, alpha: 1 });

  // 7. 脚下电影烟雾渐变过渡，将立绘自然融进下方暗影舞台
  const fogGrad = ctx.createLinearGradient(0, 505, 0, 745);
  fogGrad.addColorStop(0, 'rgba(0,0,0,0)');
  fogGrad.addColorStop(0.55, `${theme.fogColor}CC`);
  fogGrad.addColorStop(0.85, theme.fogColor);
  fogGrad.addColorStop(1, theme.fogColor);
  ctx.fillStyle = fogGrad;
  ctx.fillRect(0, 505, W, 250);

  // 8. 倾斜能量斩击光带 + 中心耀斑
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 690);
  ctx.lineTo(W, 632);
  ctx.lineTo(W, 646);
  ctx.lineTo(0, 704);
  ctx.closePath();
  const slashG = ctx.createLinearGradient(0, 690, W, 632);
  slashG.addColorStop(0, 'rgba(255,255,255,0)');
  slashG.addColorStop(0.18, theme.accent2);
  slashG.addColorStop(0.52, '#FFFFFF');
  slashG.addColorStop(0.82, theme.accent1);
  slashG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = slashG;
  ctx.shadowColor = theme.accent1;
  ctx.shadowBlur = 24;
  ctx.fill();

  const hotFlare = ctx.createRadialGradient(540, 668, 4, 540, 668, 180);
  hotFlare.addColorStop(0, 'rgba(255,255,255,0.95)');
  hotFlare.addColorStop(0.35, theme.coreGlowA);
  hotFlare.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hotFlare;
  ctx.fillRect(360, 620, 360, 96);
  ctx.restore();

  // 9. 非对称片名主视觉（左大字 3D 金属昵称 + 斜切称号丝带 | 右侧发光 TH 满本圆环）
  ctx.save();
  const rx = 928;
  const ry = 762;
  const rRad = 78;
  ctx.beginPath();
  ctx.arc(rx, ry, rRad, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 10, 22, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 10;
  ctx.stroke();

  const pctRatio = Math.max(0, Math.min(100, Number(vm.overallPct) || 0)) / 100;
  const arcG = ctx.createLinearGradient(rx - rRad, ry - rRad, rx + rRad, ry + rRad);
  arcG.addColorStop(0, theme.accent1);
  arcG.addColorStop(1, theme.accent2);
  ctx.beginPath();
  ctx.arc(rx, ry, rRad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pctRatio);
  ctx.strokeStyle = arcG;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.shadowColor = theme.accent1;
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 42px ${DISPLAY}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(`TH${vm.townHall}`, rx, ry - 12);
  ctx.font = `800 22px ${DISPLAY}`;
  ctx.fillStyle = theme.accent1;
  ctx.fillText(`${vm.overallPct}% MAX`, rx, ry + 26);

  // 左侧 3D 浮雕金属片名
  const playerName = String(vm.nickname || vm.playerName || '首领');
  let nameSize = 80;
  ctx.font = `900 ${nameSize}px ${FONT}`;
  while (ctx.measureText(playerName).width > 745 && nameSize > 42) {
    nameSize -= 4;
    ctx.font = `900 ${nameSize}px ${FONT}`;
  }
  const safePlayerName = truncateText(ctx, playerName, 745);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.88)';
  ctx.fillText(safePlayerName, 62, 742);

  const nameG = ctx.createLinearGradient(0, 696, 0, 776);
  nameG.addColorStop(0, '#FFFFFF');
  nameG.addColorStop(0.45, '#FEF3C7');
  nameG.addColorStop(0.68, theme.accent1);
  nameG.addColorStop(1, theme.accentDeep);
  ctx.shadowColor = theme.accent1;
  ctx.shadowBlur = 24;
  ctx.fillStyle = nameG;
  ctx.fillText(safePlayerName, 58, 736);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.strokeText(safePlayerName, 58, 736);

  // 斜切动态称号丝带
  const rawTitle = String(vm.titleInfo?.title || '部落主力首领');
  ctx.font = `800 26px ${FONT}`;
  const subText = `★  ${truncateText(ctx, rawTitle, 650)}`;
  const subW = Math.min(730, ctx.measureText(subText).width + 52);
  const subBg = ctx.createLinearGradient(58, 788, 58 + subW, 788);
  subBg.addColorStop(0, theme.accent1);
  subBg.addColorStop(1, theme.accent2);
  ctx.globalAlpha = 0.22;
  drawSlantCardPath(ctx, 58, 786, subW, 44, 14);
  ctx.fillStyle = subBg;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(subText, 82, 809);
  ctx.restore();

  // 10. 六王等级斜切悬浮条（按玩家最高等级降序，前两名高光）
  ctx.save();
  const orderedHeroes = [...(vm.heroes || [])].sort((a, b) => (b.level || 0) - (a.level || 0));
  const pillGap = 12;
  const pillW = (W - 116 - pillGap * 5) / 6;
  const pillY = 852;
  const pillH = 44;
  orderedHeroes.slice(0, 6).forEach((h, i) => {
    const px = 58 + i * (pillW + pillGap);
    ctx.fillStyle = i < 2 ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.05)';
    drawSlantCardPath(ctx, px, pillY, pillW, pillH, 10);
    ctx.fill();
    ctx.strokeStyle = i < 2 ? theme.accent1 : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = i < 2 ? 1.8 : 1.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 19px ${FONT}`;
    ctx.fillStyle = i < 2 ? '#FEF3C7' : '#CBD5E1';
    ctx.fillText(`${h.short} ${h.level > 0 ? h.level : '—'}`, px + pillW / 2, pillY + pillH / 2 + 1);
  });
  ctx.restore();

  // 11. 破规整双非对称下部档案区（左战绩聚光灯 + 右错位上浮招牌武器库）
  const kpis = Array.isArray(vm.kpis) && vm.kpis.length >= 4 ? vm.kpis : [
    { label: '官方战星', value: '--' },
    { label: '六王总级', value: String(vm.heroSum || 0) },
    { label: '成型史诗', value: '0' },
    { label: '满本进度', value: `${vm.overallPct || 0}%` }
  ];

  // 左面板：战绩档案聚光灯 (x=58, y=924, w=478, h=264)
  ctx.save();
  const lx = 58;
  const ly = 924;
  const lw = 478;
  const lh = 264;
  ctx.fillStyle = theme.cardBg;
  drawRoundedRectPath(ctx, lx, ly, lw, lh, 22);
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  const lBar = ctx.createLinearGradient(lx, ly, lx + 180, ly);
  lBar.addColorStop(0, theme.accent1);
  lBar.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = lBar;
  ctx.fillRect(lx + 24, ly, 180, 4);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 18px ${FONT}`;
  ctx.fillStyle = 'rgba(203,213,225,0.75)';
  ctx.fillText('COMBAT RECORD · 战绩档案', lx + 26, ly + 32);

  const primaryVal = String(kpis[0]?.value ?? '--');
  let pFont = 68;
  ctx.font = `900 ${pFont}px ${DISPLAY}`;
  while (pFont > 38 && ctx.measureText(primaryVal).width > 250) {
    pFont -= 4;
    ctx.font = `900 ${pFont}px ${DISPLAY}`;
  }
  const primaryValW = ctx.measureText(primaryVal).width;
  ctx.fillStyle = theme.accent1;
  ctx.shadowColor = theme.accent1;
  ctx.shadowBlur = 20;
  ctx.fillText(primaryVal, lx + 26, ly + 100);
  ctx.shadowBlur = 0;

  ctx.font = `800 22px ${FONT}`;
  ctx.fillStyle = '#F8FAFC';
  const primaryLabel = truncateText(ctx, `★ ${kpis[0]?.label || '核心战绩'}`, lw - 66 - primaryValW);
  ctx.fillText(primaryLabel, lx + 26 + primaryValW + 16, ly + 108);

  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(lx + 26, ly + 150, lw - 52, 1.5);

  const subKpis = kpis.slice(1, 4);
  const sColW = (lw - 44) / 3;
  subKpis.forEach((k, i) => {
    const sx = lx + 22 + sColW * i + sColW / 2;
    ctx.textAlign = 'center';
    const sv = String(k?.value ?? '--');
    let sf = 30;
    ctx.font = `900 ${sf}px ${DISPLAY}`;
    while (sf > 20 && ctx.measureText(sv).width > sColW - 10) {
      sf -= 2;
      ctx.font = `900 ${sf}px ${DISPLAY}`;
    }
    ctx.fillStyle = i === 0 ? theme.accent2 : '#FFFFFF';
    ctx.fillText(sv, sx, ly + 194);
    ctx.font = `700 17px ${FONT}`;
    ctx.fillStyle = 'rgba(203,213,225,0.78)';
    ctx.fillText(truncateText(ctx, k?.label || '', sColW - 8), sx, ly + 232);
  });
  ctx.restore();

  // 右面板：错位上浮 12px 招牌武器库 (x=558, y=912, w=464, h=276)
  ctx.save();
  const ax = 558;
  const ay = 912;
  const aw = 464;
  const ah = 276;
  ctx.fillStyle = theme.cardBg;
  drawRoundedRectPath(ctx, ax, ay, aw, ah, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const eqList = Array.isArray(vm.equipments) ? vm.equipments : [];
  const featX = ax + 20;
  const featY = ay + 18;
  const featW = aw - 40;
  const featH = 112;

  if (eqList.length > 0) {
    const leadEq = eqList[0];
    const leadImg = equipImgs[0];
    const isMythicLead = leadEq.rarity === 'mythic';
    const featG = ctx.createLinearGradient(featX, featY, featX + featW, featY);
    featG.addColorStop(0, isMythicLead ? 'rgba(245,158,11,0.34)' : 'rgba(56,189,248,0.22)');
    featG.addColorStop(1, 'rgba(15,23,42,0.45)');
    ctx.fillStyle = featG;
    drawRoundedRectPath(ctx, featX, featY, featW, featH, 16);
    ctx.fill();
    ctx.strokeStyle = isMythicLead ? '#FBBF24' : theme.accent2;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (leadImg) {
      ctx.save();
      ctx.shadowColor = isMythicLead ? '#F59E0B' : theme.accent2;
      ctx.shadowBlur = 22;
      ctx.drawImage(leadImg, featX + 14, featY + 10, 92, 92);
      ctx.restore();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 16px ${FONT}`;
    ctx.fillStyle = isMythicLead ? '#FDE68A' : '#BAE6FD';
    ctx.fillText(isMythicLead ? '🔥 SIGNATURE MYTHIC · 核心神话' : '⚡ CORE EPIC · 招牌满级装备', featX + 118, featY + 32);

    ctx.textAlign = 'right';
    ctx.font = `900 36px ${DISPLAY}`;
    ctx.fillStyle = isMythicLead ? '#FBBF24' : theme.accent2;
    const lvTag = `LV.${leadEq.level}`;
    const lvW = ctx.measureText(lvTag).width;
    ctx.fillText(lvTag, featX + featW - 16, featY + 76);

    ctx.textAlign = 'left';
    ctx.font = `900 30px ${FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(truncateText(ctx, leadEq.shortName || leadEq.name || '核心装备', featW - 144 - lvW), featX + 118, featY + 76);

    const restEq = eqList.slice(1, 6);
    const rGap = 11;
    const rSize = (featW - rGap * 4) / 5;
    const rTop = featY + featH + 18;
    for (let i = 0; i < 5; i++) {
      const ex = featX + i * (rSize + rGap);
      const eq = restEq[i];
      ctx.save();
      drawRoundedRectPath(ctx, ex, rTop, rSize, rSize + 24, 14);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.strokeStyle = eq ? 'rgba(148, 163, 184, 0.34)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (eq) {
        const img = equipImgs[i + 1];
        if (img) {
          ctx.drawImage(img, ex + 6, rTop + 5, rSize - 12, rSize - 12);
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 15px ${DISPLAY}`;
        ctx.fillStyle = eq.rarity === 'mythic' ? '#FBBF24' : theme.accent2;
        ctx.fillText(`LV.${eq.level}`, ex + rSize / 2, rTop + rSize + 10);
      } else {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 18px ${FONT}`;
        ctx.fillStyle = 'rgba(148,163,184,0.35)';
        ctx.fillText('—', ex + rSize / 2, rTop + (rSize + 24) / 2);
      }
      ctx.restore();
    }
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 22px ${FONT}`;
    ctx.fillStyle = 'rgba(203,213,225,0.65)';
    ctx.fillText('同步档案即可点亮核心武器库', ax + aw / 2, ay + ah / 2);
  }
  ctx.restore();

  // 12. 底部斜切发光荣誉勋章带 (y=1214..1288)
  ctx.save();
  const badges = Array.isArray(vm.badges) ? vm.badges.slice(0, 6) : [];
  const mGap = 14;
  const mW = (W - 116 - mGap * 5) / 6;
  const mY = 1214;
  const mH = 74;
  if (badges.length > 0) {
    badges.forEach((b, i) => {
      const mx = 58 + i * (mW + mGap);
      const bColor =
        b.tier === 'mythic'
          ? '#F59E0B'
          : b.tier === 'purple'
            ? '#C084FC'
            : b.tier === 'emerald'
              ? '#34D399'
              : theme.accent1;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      drawSlantCardPath(ctx, mx, mY, mW, mH, 12);
      ctx.fill();
      ctx.strokeStyle = bColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 21px ${FONT}`;
      ctx.fillStyle = bColor;
      ctx.fillText(b.tier === 'mythic' ? '🔥' : '★', mx + mW / 2, mY + 24);
      ctx.font = `800 17px ${FONT}`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(truncateText(ctx, b.name || '', mW - 18), mx + mW / 2, mY + 53);
    });
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    drawRoundedRectPath(ctx, 58, mY, W - 116, mH, 16);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 20px ${FONT}`;
    ctx.fillStyle = 'rgba(203,213,225,0.68)';
    ctx.fillText('★ 首领荣誉勋章殿堂 · 持续征战点亮更多徽章 ★', W / 2, mY + mH / 2);
  }
  ctx.restore();

  // 13. 好莱坞影院演职表底栏
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 18px ${FONT}`;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
  const billingLine = `STARRING  ${vm.clanName || 'CLASH'}  ·  ${vm.tag || 'CHIEF'}  ·  TOWN HALL ${vm.townHall}  ·  6 HEROES LV.${vm.heroSum}`;
  ctx.fillText(truncateText(ctx, billingLine, W - 120), W / 2, 1336);
  ctx.font = `800 21px ${FONT}`;
  ctx.fillStyle = theme.accent1;
  ctx.fillText(`首领助手 · COC CHIEF HELPER  |  ${vm.footer?.generatedDate || ''}`, W / 2, 1378);
  ctx.restore();

  // 14. 前景漂浮火星 / 能量粒子
  ctx.save();
  for (let i = 0; i < 74; i++) {
    const sx = rand() * W;
    const sy = rand() * H;
    const r = 1.2 + rand() * 4.0;
    const color = theme.sparkColors[Math.floor(rand() * theme.sparkColors.length)];
    ctx.globalAlpha = 0.25 + rand() * 0.7;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 精致金属电影外框
  ctx.save();
  const bG = ctx.createLinearGradient(0, 0, W, H);
  bG.addColorStop(0, theme.accent1);
  bG.addColorStop(0.5, theme.accent2);
  bG.addColorStop(1, theme.accent1);
  ctx.strokeStyle = bG;
  ctx.globalAlpha = 0.36;
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, 22, 22, W - 44, H - 44, 24);
  ctx.stroke();
  ctx.restore();
}

/**
 * 使用浏览器原生 Canvas 2D 渲染 1080×1440 高清荣誉战绩海报，返回 PNG DataURL
 * 支持一键切换 4 套风格：imax_obsidian(默认) / magma_forge / cosmic_thunder / classic_light
 */
export async function renderHonorPosterToDataUrl(viewModel, options = {}) {
  const vm = viewModel && typeof viewModel === 'object' ? viewModel : buildPosterViewModel({});
  const W = 1080;
  const H = 1440;
  const timeoutMs = Number(options.imageTimeoutMs || 3500);
  const requestedTheme = String(options.theme || vm.theme || 'imax_obsidian').trim();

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

  const cinemaTheme = CINEMA_THEME_PALETTES[requestedTheme] || null;
  if (cinemaTheme) {
    // 并发加载 6 位英雄全身透明立绘（若某张缺失自动回退头像）+ 核心装备图标
    const heroesArr = Array.isArray(vm.heroes) ? vm.heroes : [];
    const [heroEntries, equipImgs] = await Promise.all([
      Promise.all(
        heroesArr.map(async (h) => {
          const fullImg = h.fullIcon ? await loadImageSafe(h.fullIcon, timeoutMs) : null;
          if (fullImg) return [h.key, fullImg];
          const fallbackImg = h.icon ? await loadImageSafe(h.icon, timeoutMs) : null;
          return [h.key, fallbackImg];
        })
      ),
      Promise.all((vm.equipments || []).map((eq) => loadImageSafe(eq.icon, timeoutMs)))
    ]);
    const heroFullMap = new Map(heroEntries);
    renderSuperheroCinemaPoster(ctx, vm, cinemaTheme, heroFullMap, equipImgs);
    return canvas.toDataURL('image/png');
  }

  // 经典浅拟态风格：并发预加载头像与装备图标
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
