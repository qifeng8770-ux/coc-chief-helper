import {
  HERO_EQUIPMENTS,
  KEY_DEFENSES,
  FALLBACK_LAYOUTS,
  GLOBAL_ARMIES,
  ALL_EQUIPMENT_ID_MAP
} from './data/game-data.js?v=20261224-20';
import { getTroopIcon, getSpellIcon } from './data/unit-icons.js?v=20261224-20';
import {
  getHeroIcon,
  getEquipmentIcon,
  uiIcon
} from './data/game-icons.js?v=20261224-20';
import {
  SAMPLE_EXPORT_JSON,
  formatSeconds,
  parseVillageExportJson,
  parseOfficialPlayerToVillage
} from './core/village-parser.js?v=20261224-20';
import {
  BUILDINGS,
  LIGHTNING_DAMAGE,
  EARTHQUAKE_PERCENT,
  applyDynamicGameStats,
  calculatePlan
} from './core/zap-quake.js?v=20261224-20';
import {
  STAGE_OPTIONS,
  PLAYSTYLE_OPTIONS,
  getUpgradeAdvice
} from './core/upgrade-advisor.js?v=20261224-20';
import { parseShareLink } from './core/link-parser.js?v=20261224-20';
import {
  FIREBALL_DAMAGE,
  GIANT_ARROW_DAMAGE,
  ROCKET_SPEAR_DATA,
  LEAGUE_DAILY_ORE,
  calcFireballPlan,
  calcGiantArrowTargets,
  calcRocketSpearShots,
  calcOreUpgradeCost,
  calcHammerVsPotion,
  summarizeVillageTimers
} from './core/coc-calculators.js?v=20261224-20';
import {
  BLACKLIST_CATEGORIES,
  normalizeTag,
  parseCoCTime,
  isCwlWar,
  fetchCurrentWarBasic,
  fetchPreviousWars,
  fetchPlayerJoinLeave,
  fetchClanJoinLeave,
  fetchPlayerWarHits,
  fetchCwlSeasons,
  fetchCwlGroup,
  fetchCwlSeasonArchive,
  fetchClanDonationsSummary,
  fetchClanMemberJoins,
  fetchClanRecords,
  fetchPlayerLegendSeason,
  fetchPlayerLegendSeries,
  fetchPlayerLegendHistory,
  analyzeSpyRisk,
  aggregateClanWars,
  buildClanWarReport,
  analyzeCwlGroupArchive,
  analyzePlayerLegend,
  formatWarReportText,
  analyzePlayerWarProfile,
  calculateCwlBonus,
  buildWarPlanFromWar,
  formatWarPlanText,
  parseDonationImportText,
  analyzeDonations,
  formatDonationReportText,
  buildAllianceOverview,
  formatAllianceRecruitText,
  formatInactiveRadarText,
  searchAllianceMembers,
  appendShareFooter
} from './core/clan-intel.js?v=20261224-20';
import { downloadWarReportXlsx } from './core/xlsx-exporter.js?v=20261224-20';
import {
  computeVillageProgress8D,
  createGrowthSnapshot,
  diffGrowthSnapshots,
  extractCareerHighlights,
  mergePartialHighlightsWithPrev,
  evaluateHonorBadges,
  generateChiefTitle
} from './core/personal-honors.js?v=20261225-4';
import {
  POSTER_THEMES,
  buildPosterViewModel,
  renderHonorPosterToDataUrl,
  downloadPosterPng
} from './core/honor-poster.js?v=20261224-20';
import {
  isCloudSyncConfigured,
  signUpWithEmailPassword,
  signInWithEmailPassword,
  refreshCloudSession,
  signOutCloud,
  pullCloudProfile,
  pushCloudProfile,
  pushGrowthSnapshot,
  fetchGrowthSnapshots,
  mergeLocalAndCloudState,
  fetchAllianceBlacklist,
  fetchAllianceWarPlan,
  fetchAllianceSharedLinks,
  fetchChiefHonorsBoard,
  fetchMyChiefHonorCard,
  fetchMyAdminRole,
  fetchAllianceAdmins,
  addAllianceAdmin,
  removeAllianceAdmin,
  upsertAllianceBlacklistEntry,
  deleteAllianceBlacklistEntry,
  saveAllianceWarPlan,
  publishAllianceSharedLink,
  deleteAllianceSharedLink,
  fetchMyLikedLinkIds,
  toggleAllianceLinkLike,
  upsertMyChiefHonorCard,
  deleteMyChiefHonorCard,
  mergeBlacklistWithAlliance,
  buildGrowthChartSeries,
  sanitizeHonorsCacheByTag,
  mergeHonorsCacheByTag
} from './core/cloud-sync.js?v=20261225-3';
import {
  getRecurringGameEvents,
  filterLiveSpecialEvents
} from './core/game-events.js?v=20261224-20';
import {
  normalizeGlobalMeta,
  evaluateComboOwnership,
  sortHeroCombos,
  findArmyBattleVariants,
  computeWarBenchmarkDelta,
  compareClanWithCwlBenchmark,
  filterLegendLeaderboard,
  translateWarLeagueName
} from './core/global-meta.js?v=20261224-20';
import {
  AI_ADVISOR_PRESETS,
  buildVillageAdvisorContext,
  buildGlobalMetaAdvisorContext,
  validateAdvisorQuestion,
  sanitizeAdvisorHistory,
  formatAdvisorAnswerHtml,
  fetchAiAdvisorQuota,
  askAiAdvisor
} from './core/ai-advisor.js?v=20261225-3';

const STORAGE_KEY = 'coc_global_web_state_v1';
const LAYOUTS_PER_PAGE = 12;
const ARMIES_PER_PAGE = 6;
const NEWS_PER_PAGE = 6;

const NAV_ITEMS = [
  {
    id: 'layouts',
    label: '阵型库',
    shortLabel: '阵型',
    heading: '国际服阵型库',
    sub: '点一下直达游戏导入 · 每日云端自动同步高赞新阵',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 22 8.5 12 15 2 8.5 12 2"/><polyline points="2 15.5 12 22 22 15.5"/></svg>'
  },
  {
    id: 'armies',
    label: '配兵库',
    shortLabel: '配兵',
    heading: '热门配兵库',
    sub: '自动排雷你缺少的史诗装备与躺王条件 · 一键直达配兵',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/></svg>'
  },
  {
    id: 'calculator',
    label: '计算器',
    shortLabel: '计算',
    heading: '战术计算器',
    sub: '闪震 / 火球巨箭长矛 / 矿石消耗 / 锤子药水性价比一站算清',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>'
  },
  {
    id: 'clan',
    label: '部落情报',
    shortLabel: '部落',
    heading: '部落情报台',
    sub: '查间谍、部落战红黑榜、招人背调、排兵捐兵与黑名单管理',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z"/><circle cx="12" cy="11" r="2.5"/></svg>'
  },
  {
    id: 'village',
    label: '我的村庄',
    shortLabel: '我的',
    heading: '村庄与荣誉',
    sub: '村庄档案 · 荣誉成长殿堂、升级规划与私藏备份',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></svg>'
  }
];

const CALC_SUBTABS = [
  { id: 'zap', label: '闪震计算', icon: 'bolt' },
  { id: 'equip', label: '装备斩杀', icon: 'swords' },
  { id: 'ore', label: '矿石消耗', icon: 'flame' },
  { id: 'value', label: '满防锤子', icon: 'hammer' }
];

const CLAN_SUBTABS = [
  { id: 'overview', label: '总览', icon: 'castle' },
  { id: 'war', label: '战绩', icon: 'war' },
  { id: 'members', label: '成员', icon: 'users' },
  { id: 'audit', label: '排查', icon: 'spy' }
];

const CLAN_MEMBER_TABS = [
  { id: 'donations', label: '实时捐兵' },
  { id: 'inactive', label: '死鱼雷达' },
  { id: 'warplan', label: '排兵备注' }
];

const CLAN_AUDIT_TABS = [
  { id: 'spy', label: '查间谍' },
  { id: 'player', label: '玩家/传奇' },
  { id: 'blacklist', label: '黑名单' }
];

const VILLAGE_SUBTABS = [
  { id: 'profile', label: '我的村庄', icon: 'home' },
  { id: 'honors', label: '荣誉成长', icon: 'trophy' },
  { id: 'upgrade', label: '升级规划', icon: 'arrowUp' },
  { id: 'vault', label: '私藏备份', icon: 'star' }
];

const DEFAULT_HERO_SLOTS = [
  { key: 'bk', id: 28000000, name: '野蛮人之王', short: '蛮王' },
  { key: 'aq', id: 28000001, name: '弓箭女皇', short: '女王' },
  { key: 'gw', id: 28000002, name: '大守护者', short: '咏王' },
  { key: 'rc', id: 28000004, name: '飞盾战神', short: '闰土' },
  { key: 'mp', id: 28000006, name: '亡灵王子', short: '亡灵王' },
  { key: 'dd', id: 28000007, name: '龙爵', short: '龙爵' }
];

const VILLAGE_OPTIONS = [
  { key: 'all', label: '全部村庄' },
  { key: 'home', label: '家乡大本' },
  { key: 'builder', label: '夜世界' },
  { key: 'capital', label: '部落都城' }
];

const CATEGORY_OPTIONS = [
  { key: 'all', label: '全部场景' },
  { key: 'cwl', label: '联赛' },
  { key: 'war', label: '部落战' },
  { key: 'trophy', label: '冲杯' },
  { key: 'farming', label: '护资源' }
];

const STYLE_OPTIONS = [
  { key: 'all', label: '全部流派' },
  { key: 'air', label: '空军流' },
  { key: 'ground', label: '地面流' },
  { key: 'hybrid', label: '混合进阶' },
  { key: 'farming', label: '打鱼刷墙' }
];

const CATEGORY_LABEL = {
  cwl: '联赛',
  war: '部落战',
  trophy: '冲杯',
  farming: '护资源',
  funny: '整活'
};

const VILLAGE_PREFIX = {
  home: 'TH',
  builder: 'BH',
  capital: 'CH'
};

const STAGE_SHORT_LABEL = {
  fresh_th: '刚升本',
  mid_th: '本中发育',
  late_th: '冲满本收尾'
};

const PLAYSTYLE_SHORT_LABEL = {
  war: '战/联赛三星',
  farming: '打鱼刷墙',
  casual: '低操稳推'
};

const EQUIP_LABEL_MAP = Object.fromEntries(HERO_EQUIPMENTS.map((e) => [e.key, e.label]));
const DEFENSE_LABEL_MAP = Object.fromEntries(KEY_DEFENSES.map((d) => [d.key, d.label]));

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderHelpTipBtn(tipText) {
  if (!tipText) return '';
  return `<button type="button" class="help-tip-btn" data-help-tip="${escapeHtml(tipText)}" title="${escapeHtml(tipText)}" aria-label="帮助说明">${uiIcon('help', 12)}</button>`;
}

function renderHeroIconWall(heroes = []) {
  const hasHeroes = Array.isArray(heroes) && heroes.length > 0;
  const list = hasHeroes ? heroes : DEFAULT_HERO_SLOTS.map((h) => ({ ...h, level: 0, upgrading: false, _empty: true }));

  return `
    <div class="hero-icon-wall" role="list" aria-label="六大英雄等级墙">
      ${list
        .map((h) => {
          const lv = toSafeInt(h.level, 0, 200, 0);
          const iconSrc = getHeroIcon(h) || getHeroIcon(h.key || h.id || h.short || h.name);
          const fullName = h.name || h.short || '英雄';
          const tip = h._empty
            ? `${fullName} · 待同步`
            : `${fullName} Lv.${lv}${h.upgrading ? ' · 升级中' : ''}`;
          const cls = [
            'hero-icon-tile',
            h.upgrading ? 'is-upgrading' : '',
            h._empty ? 'is-empty' : ''
          ]
            .filter(Boolean)
            .join(' ');
          return `
            <div class="${cls}" role="listitem" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">
              ${
                iconSrc
                  ? `<img src="${escapeHtml(iconSrc)}" alt="${escapeHtml(fullName)}" loading="lazy" />`
                  : `<span class="equip-fb-text">${escapeHtml((h.short || fullName).slice(0, 2))}</span>`
              }
              ${h.upgrading ? `<span class="hero-upg-badge" title="升级中">${uiIcon('hammer', 11)}</span>` : ''}
              <span class="hero-lv-badge">${h._empty ? '—' : escapeHtml(lv)}</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderEquipmentIconWall(profile) {
  const p = profile || {};
  const ready = Array.isArray(p.readyEpics) ? p.readyEpics : [];
  const low = Array.isArray(p.lowLevelEpics) ? p.lowLevelEpics : [];
  const mythic = (Array.isArray(p.unknownNewEquipments) ? p.unknownNewEquipments : []).filter(
    (e) => Number(e?.id) !== 90000062 && !String(e?.label || '').includes('#90000062')
  );
  const hasSyncedData = ready.length > 0 || low.length > 0 || mythic.length > 0;

  let tiles = [];
  if (hasSyncedData) {
    tiles = [
      ...mythic.map((e) => {
        const lbl = e.label || '神话装备';
        const isRealMythic =
          Number(e.id) === 90000063 || /神话|暴雪战斧|暴风雪战斧|blizzard axe/i.test(lbl);
        const lv = toSafeInt(e.level, 0, 50, 0);
        return {
          obj: e,
          label: lbl,
          level: lv,
          kind: isRealMythic ? 'mythic' : lv >= 18 ? 'ready' : 'dim'
        };
      }),
      ...ready.map((e) => ({
        obj: e,
        label: e.label || e.key || '史诗装备',
        level: toSafeInt(e.level, 0, 50, 0),
        kind: 'ready'
      })),
      ...low.map((e) => ({
        obj: e,
        label: e.label || e.key || '史诗装备',
        level: toSafeInt(e.level, 0, 50, 0),
        kind: 'dim'
      }))
    ];
  } else {
    const missingSet = new Set(p.missingItems || []);
    tiles = HERO_EQUIPMENTS.filter((e) => e.rarity === 'epic').map((eq) => ({
      obj: eq,
      label: eq.label,
      level: null,
      kind: missingSet.has(eq.key) ? 'dim' : 'ready'
    }));
  }

  return `
    <div class="equip-icon-grid" role="list" aria-label="史诗与神话装备图标墙">
      ${tiles
        .map((item) => {
          const iconSrc = getEquipmentIcon(item.obj) || getEquipmentIcon(item.label);
          const isMythic = item.kind === 'mythic';
          const isDim = item.kind === 'dim';
          const hasNumLv = typeof item.level === 'number';
          const lvText = hasNumLv ? (item.level > 0 ? String(item.level) : '—') : isDim ? '缺' : '✓';
          const tip = hasNumLv
            ? `${item.label} · ${item.level > 0 ? `Lv.${item.level}` : '未解锁'}`
            : `${item.label} · ${isDim ? '未成型/缺少' : '已成型'}`;
          const cls = ['equip-icon-tile', isMythic ? 'is-mythic' : '', isDim ? 'is-dim' : '']
            .filter(Boolean)
            .join(' ');
          return `
            <div class="${cls}" role="listitem" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">
              ${
                iconSrc
                  ? `<img src="${escapeHtml(iconSrc)}" alt="${escapeHtml(item.label)}" loading="lazy" />`
                  : `<span class="equip-fb-text">${escapeHtml(item.label.replace(/^[^·]+[·]\s*/, '').slice(0, 3))}</span>`
              }
              ${isDim && (!hasNumLv || item.level === 0) ? '<span class="equip-slash" aria-hidden="true"></span>' : ''}
              <span class="equip-lv-badge">${escapeHtml(lvText)}</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderMissingEquipIconGrid(missingEquipSet) {
  const epicList = HERO_EQUIPMENTS.filter((e) => e.rarity === 'epic');
  const condList = HERO_EQUIPMENTS.filter((e) => e.rarity !== 'epic');

  return `
    <div class="equip-icon-grid">
      ${epicList
        .map((eq) => {
          const active = missingEquipSet.has(eq.key);
          const iconSrc = getEquipmentIcon(eq);
          const tip = `${eq.label}${active ? '（已标记缺少 · 点击取消）' : '（点击标记缺少）'}`;
          return `
            <button type="button" class="equip-icon-tile is-toggle ${active ? 'is-missing' : ''}" data-toggle-missing="${escapeHtml(eq.key)}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}" aria-pressed="${active ? 'true' : 'false'}">
              ${
                iconSrc
                  ? `<img src="${escapeHtml(iconSrc)}" alt="${escapeHtml(eq.label)}" loading="lazy" />`
                  : `<span class="equip-fb-text">${escapeHtml(eq.label.replace(/^[^·]+[·]\s*/, '').slice(0, 3))}</span>`
              }
              ${active ? '<span class="equip-slash" aria-hidden="true"></span><span class="equip-miss-mark" aria-hidden="true">✕</span>' : ''}
            </button>
          `;
        })
        .join('')}
    </div>
    ${
      condList.length > 0
        ? `<div class="chip-strip" style="margin-top:8px">
             ${condList
               .map((c) => {
                 const active = missingEquipSet.has(c.key);
                 return `<button type="button" class="chip ${active ? 'active-danger' : ''}" data-toggle-missing="${escapeHtml(c.key)}">${active ? '✕ ' : ''}${escapeHtml(c.label)}</button>`;
               })
               .join('')}
           </div>`
        : ''
    }
  `;
}

const VALID_STAGES = new Set(STAGE_OPTIONS.map((s) => s.key));
const VALID_PLAYSTYLES = new Set(PLAYSTYLE_OPTIONS.map((p) => p.key));
const VALID_VILLAGES = new Set(['home', 'builder', 'capital']);
const VALID_LINK_KINDS = new Set(['layout', 'army']);
const VALID_UPGRADE_KINDS = new Set(['building', 'hero', 'lab', 'pet', 'trap', 'guardian']);
const VALID_WARPLAN_STATUS = new Set(['pending', 'tripled', 'cleanup']);

function toSafeInt(val, min = 0, max = Number.MAX_SAFE_INTEGER, fallback = min) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean' || typeof val === 'object') {
    return fallback;
  }
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  if (i < min) return min;
  if (i > max) return max;
  return i;
}

function toSafeString(val, maxLen = 500) {
  if (val === null || val === undefined || typeof val === 'object') return '';
  return String(val).trim().slice(0, maxLen);
}

function sanitizeClashShareUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const parsed = parseShareLink(trimmed);
  if (!parsed || !parsed.valid || typeof parsed.url !== 'string') return '';
  if (!parsed.url.startsWith('https://link.clashofclans.com/')) return '';
  try {
    const u = new URL(parsed.url);
    if (u.protocol !== 'https:' || u.hostname !== 'link.clashofclans.com') return '';
    return u.href;
  } catch (err) {
    return '';
  }
}

function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.href;
  } catch (err) {
    return '';
  }
}

function sanitizeStringArray(arr, maxLen = 80, maxItems = 200) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const s = item.trim().slice(0, maxLen);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeProgressStats(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  if (raw.heroes && typeof raw.heroes === 'object') {
    out.heroes = {
      levelSum: toSafeInt(raw.heroes.levelSum, 0, 10000, 0),
      maxSum: toSafeInt(raw.heroes.maxSum, 0, 10000, 0),
      count: toSafeInt(raw.heroes.count, 0, 20, 0)
    };
  }
  if (raw.equipment && typeof raw.equipment === 'object') {
    const avg = Number(raw.equipment.avgEpicLevel);
    out.equipment = {
      readyEpics: toSafeInt(raw.equipment.readyEpics, 0, 100, 0),
      totalEpics: toSafeInt(raw.equipment.totalEpics, 0, 100, 0),
      mythicCount: toSafeInt(raw.equipment.mythicCount, 0, 50, 0),
      avgEpicLevel: Number.isFinite(avg) ? Math.max(0, Math.min(60, Math.round(avg * 10) / 10)) : 0
    };
  }
  if (raw.defenses && typeof raw.defenses === 'object') {
    out.defenses = {
      totalLevel: toSafeInt(raw.defenses.totalLevel, 0, 100000, 0),
      maxEstimate: toSafeInt(raw.defenses.maxEstimate, 0, 100000, 0),
      buildingCount: toSafeInt(raw.defenses.buildingCount, 0, 500, 0)
    };
  }
  if (raw.walls && typeof raw.walls === 'object') {
    out.walls = {
      totalCount: toSafeInt(raw.walls.totalCount, 0, 1000, 0),
      maxCount: toSafeInt(raw.walls.maxCount, 0, 1000, 0),
      highLevelCount: toSafeInt(raw.walls.highLevelCount, 0, 1000, 0),
      maxWallLevel: toSafeInt(raw.walls.maxWallLevel, 0, 50, 0),
      levelSum: toSafeInt(raw.walls.levelSum, 0, 50000, 0)
    };
  }
  if (raw.pets && typeof raw.pets === 'object') {
    out.pets = {
      levelSum: toSafeInt(raw.pets.levelSum, 0, 5000, 0),
      maxSum: toSafeInt(raw.pets.maxSum, 0, 5000, 0),
      unlockedCount: toSafeInt(raw.pets.unlockedCount, 0, 50, 0)
    };
  }
  if (raw.units && typeof raw.units === 'object') {
    out.units = {
      levelSum: toSafeInt(raw.units.levelSum, 0, 10000, 0),
      maxSum: toSafeInt(raw.units.maxSum, 0, 10000, 0),
      unlockedCount: toSafeInt(raw.units.unlockedCount, 0, 200, 0)
    };
  }
  if (raw.spells && typeof raw.spells === 'object') {
    out.spells = {
      levelSum: toSafeInt(raw.spells.levelSum, 0, 5000, 0),
      maxSum: toSafeInt(raw.spells.maxSum, 0, 5000, 0),
      unlockedCount: toSafeInt(raw.spells.unlockedCount, 0, 100, 0)
    };
  }
  if (raw.builderBase && typeof raw.builderBase === 'object') {
    out.builderBase = {
      bhLevel: toSafeInt(raw.builderBase.bhLevel, 0, 20, 0),
      heroSum: toSafeInt(raw.builderBase.heroSum, 0, 1000, 0),
      buildingAvgPct: toSafeInt(raw.builderBase.buildingAvgPct, 0, 100, 0)
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

function sanitizeGrowthSnapshots(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < arr.length; i += 1) {
    const s = arr[i];
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const tag = normalizeTag(toSafeString(s.tag, 32));
    const at = toSafeString(s.at, 40) || new Date().toISOString();
    const id = toSafeString(s.id, 80) || `snap_${(tag ? tag.slice(1) : 'MANUAL')}_${at.slice(0, 10)}`;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      at,
      tag,
      th: toSafeInt(s.th, 0, 19, 0),
      heroSum: toSafeInt(s.heroSum, 0, 10000, 0),
      readyEpics: toSafeInt(s.readyEpics, 0, 100, 0),
      mythicCount: toSafeInt(s.mythicCount, 0, 50, 0),
      maxWalls: toSafeInt(s.maxWalls, 0, 1000, 0),
      overallPct: toSafeInt(s.overallPct, 0, 100, 0),
      warStars: toSafeInt(s.warStars, 0, 1000000, 0),
      bestTrophies: toSafeInt(s.bestTrophies, 0, 20000, 0)
    });
    if (out.length >= 40) break;
  }
  out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  return out;
}

function sanitizeCustomMoments(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  const today = new Date().toISOString().slice(0, 10);
  const ts = Date.now();
  for (let i = 0; i < arr.length; i += 1) {
    const m = arr[i];
    if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
    const title = toSafeString(m.title, 100);
    if (!title) continue;
    const id = toSafeString(m.id, 80) || `mom_${ts}_${i}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const date = toSafeString(m.date, 20) || today;
    const createdAt = toSafeString(m.createdAt, 40) || `${date}T00:00:00.000Z`;
    out.push({
      id,
      title,
      date,
      note: toSafeString(m.note, 300),
      createdAt,
      updatedAt: toSafeString(m.updatedAt, 40) || createdAt
    });
    if (out.length >= 200) break;
  }
  out.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return out;
}

function sanitizeCloudSession(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const accessToken = toSafeString(raw.accessToken, 4096);
  const refreshToken = toSafeString(raw.refreshToken, 1024);
  const userId = toSafeString(raw.user?.id || raw.userId, 128);
  const email = toSafeString(raw.user?.email || raw.email, 200).toLowerCase();
  if (!accessToken || !userId) return null;
  return {
    accessToken,
    refreshToken,
    expiresAt: toSafeInt(raw.expiresAt, 0, 9999999999999, 0),
    lastSyncedAt: toSafeString(raw.lastSyncedAt, 40),
    user: { id: userId, email }
  };
}

function sanitizeProfilePayload(raw, base = null) {
  const fallback = base && typeof base === 'object' ? base : {};
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const heroes = Array.isArray(src.heroes)
    ? src.heroes
        .filter((h) => h && typeof h === 'object' && !Array.isArray(h))
        .map((h) => {
          const name = toSafeString(h.name, 80);
          const short = toSafeString(h.short, 40) || name;
          if (!name && !short) return null;
          return {
            id: toSafeInt(h.id, 0, 999999999, 0),
            key: toSafeString(h.key, 60),
            name: name || short,
            short,
            level: toSafeInt(h.level, 0, 200, 0),
            upgrading: Boolean(h.upgrading),
            timerText: toSafeString(h.timerText, 60)
          };
        })
        .filter(Boolean)
    : Array.isArray(fallback.heroes)
      ? fallback.heroes
      : [];

  const activeUpgrades = Array.isArray(src.activeUpgrades)
    ? src.activeUpgrades
        .filter((u) => u && typeof u === 'object' && !Array.isArray(u))
        .map((u) => {
          const name = toSafeString(u.name, 100);
          if (!name) return null;
          const timerSec = toSafeInt(u.timerSec, 0, 31536000, 0);
          return {
            kind: VALID_UPGRADE_KINDS.has(u.kind) ? u.kind : 'building',
            name,
            fromLevel: toSafeInt(u.fromLevel, 0, 200, 0),
            toLevel: toSafeInt(u.toLevel, 0, 200, 0),
            timerSec,
            timerText: formatSeconds(timerSec),
            boosted: Boolean(u.boosted)
          };
        })
        .filter(Boolean)
    : Array.isArray(fallback.activeUpgrades)
      ? fallback.activeUpgrades
      : [];

  const sanitizeEpicList = (list) =>
    list
      .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
      .map((e) => {
        const label = toSafeString(e.label || e.name, 80);
        if (!label) return null;
        return {
          key: toSafeString(e.key, 60),
          label,
          rarity: e.rarity === 'common' ? 'common' : 'epic',
          gameId: toSafeInt(e.gameId, 0, 999999999, 0),
          level: toSafeInt(e.level, 0, 50, 0)
        };
      })
      .filter(Boolean);

  const readyEpics = Array.isArray(src.readyEpics)
    ? sanitizeEpicList(src.readyEpics)
    : Array.isArray(fallback.readyEpics)
      ? fallback.readyEpics
      : [];

  const lowLevelEpics = Array.isArray(src.lowLevelEpics)
    ? sanitizeEpicList(src.lowLevelEpics)
    : Array.isArray(fallback.lowLevelEpics)
      ? fallback.lowLevelEpics
      : [];

  const underleveledDefenses = Array.isArray(src.underleveledDefenses)
    ? src.underleveledDefenses
        .filter((d) => d && typeof d === 'object' && !Array.isArray(d))
        .map((d) => {
          const name = toSafeString(d.name, 80);
          if (!name) return null;
          return {
            id: toSafeInt(d.id, 0, 999999999, 0),
            name,
            minLevel: toSafeInt(d.minLevel, 0, 100, 0),
            maxLevel: toSafeInt(d.maxLevel, 0, 100, 0),
            count: toSafeInt(d.count, 0, 500, 1)
          };
        })
        .filter(Boolean)
    : Array.isArray(fallback.underleveledDefenses)
      ? fallback.underleveledDefenses
      : [];

  const unknownNewEquipments = Array.isArray(src.unknownNewEquipments)
    ? src.unknownNewEquipments
        .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
        .map((e) => {
          const label = toSafeString(e.label || e.name, 80);
          const id = toSafeInt(e.id, 0, 999999999, 0);
          if (!label || id === 90000062 || label.includes('#90000062')) return null;
          return {
            id,
            label,
            level: toSafeInt(e.level, 0, 50, 0)
          };
        })
        .filter(Boolean)
    : Array.isArray(fallback.unknownNewEquipments)
      ? fallback.unknownNewEquipments.filter(
          (e) => Number(e?.id) !== 90000062 && !String(e?.label || '').includes('#90000062')
        )
      : [];

  const fallbackTh = toSafeInt(fallback.townHall, 1, 19, 19);
  const fallbackStage = VALID_STAGES.has(fallback.stage) ? fallback.stage : 'fresh_th';
  const fallbackStyle = VALID_PLAYSTYLES.has(fallback.playstyle) ? fallback.playstyle : 'war';

  const spellSrc = src.spellLevels && typeof src.spellLevels === 'object' ? src.spellLevels : null;
  const spellFb = fallback.spellLevels && typeof fallback.spellLevels === 'object' ? fallback.spellLevels : null;
  const spellLevels = spellSrc || spellFb
    ? {
        lightning:
          spellSrc && 'lightning' in spellSrc
            ? (spellSrc.lightning === null ? null : toSafeInt(spellSrc.lightning, 0, 30, 0))
            : (spellFb?.lightning ?? null),
        earthquake:
          spellSrc && 'earthquake' in spellSrc
            ? (spellSrc.earthquake === null ? null : toSafeInt(spellSrc.earthquake, 0, 30, 0))
            : (spellFb?.earthquake ?? null)
      }
    : null;

  return {
    tag: 'tag' in src ? normalizeTag(toSafeString(src.tag, 32)) : normalizeTag(toSafeString(fallback.tag, 32)),
    name: 'name' in src ? toSafeString(src.name, 80) : toSafeString(fallback.name, 80),
    clanName: 'clanName' in src ? toSafeString(src.clanName, 80) : toSafeString(fallback.clanName, 80),
    townHall: 'townHall' in src ? toSafeInt(src.townHall, 1, 19, fallbackTh) : fallbackTh,
    stage: 'stage' in src && VALID_STAGES.has(src.stage) ? src.stage : fallbackStage,
    playstyle: 'playstyle' in src && VALID_PLAYSTYLES.has(src.playstyle) ? src.playstyle : fallbackStyle,
    missingItems: Array.isArray(src.missingItems)
      ? sanitizeStringArray(src.missingItems, 80)
      : sanitizeStringArray(fallback.missingItems, 80),
    missingDefenses: Array.isArray(src.missingDefenses)
      ? sanitizeStringArray(src.missingDefenses, 80)
      : sanitizeStringArray(fallback.missingDefenses, 80),
    heroes,
    activeUpgrades,
    readyEpics,
    lowLevelEpics,
    underleveledDefenses,
    unknownNewEquipments,
    warStars:
      'warStars' in src
        ? toSafeInt(src.warStars, 0, 1000000, 0)
        : toSafeInt(fallback.warStars, 0, 1000000, 0),
    bestTrophies:
      'bestTrophies' in src
        ? toSafeInt(src.bestTrophies, 0, 20000, 0)
        : toSafeInt(fallback.bestTrophies, 0, 20000, 0),
    spellLevels,
    progressStats:
      'progressStats' in src
        ? (src.progressStats === null ? null : sanitizeProgressStats(src.progressStats))
        : sanitizeProgressStats(fallback.progressStats),
    source:
      'source' in src
        ? toSafeString(src.source, 32)
        : toSafeString(fallback.source, 32),
    importedAt:
      'importedAt' in src
        ? toSafeInt(src.importedAt, 0, 9999999999999, 0)
        : toSafeInt(fallback.importedAt, 0, 9999999999999, 0),
    updatedAt:
      'updatedAt' in src
        ? toSafeInt(src.updatedAt, 0, 9999999999999, 0)
        : toSafeInt(fallback.updatedAt, 0, 9999999999999, 0)
  };
}

const HONORS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const HONORS_AUTO_COOLDOWN_MS = 10 * 60 * 1000;
const HONORS_CACHE_MAX_TAGS = 5;

function isUserEditingField() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(el.isContentEditable);
}

function isRaidWeekendActuallyOngoing(rw) {
  if (!rw || typeof rw !== 'object' || rw.state !== 'ongoing') return false;
  const endDate = rw.endTime ? parseCoCTime(rw.endTime) : null;
  if (endDate) {
    return endDate.getTime() > Date.now();
  }
  return rw.stale !== true;
}

function formatHonorsFetchedAt(fetchedAt) {
  const ts = Number(fetchedAt || 0);
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const diffMs = Math.max(0, Date.now() - ts);
  if (diffMs < 60 * 1000) return '刚刚';
  if (diffMs < 60 * 60 * 1000) return `${Math.floor(diffMs / 60000)} 分钟前`;
  if (diffMs < 24 * 60 * 60 * 1000) return `${Math.floor(diffMs / 3600000)} 小时前`;
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

function sanitizeBackupPayload(obj, baseProfile = null) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('无效备份格式');
  }

  const out = { rejectedLinksCount: 0 };

  if (obj.profile && typeof obj.profile === 'object' && !Array.isArray(obj.profile)) {
    out.profile = sanitizeProfilePayload(obj.profile, baseProfile);
  }

  if (Array.isArray(obj.favoriteIds)) {
    out.favoriteIds = sanitizeStringArray(obj.favoriteIds, 120, 500);
  }

  if (Array.isArray(obj.customLinks)) {
    const cleanLinks = [];
    const ts = Date.now();
    obj.customLinks.forEach((c, idx) => {
      if (!c || typeof c !== 'object' || Array.isArray(c)) {
        out.rejectedLinksCount += 1;
        return;
      }
      const safeUrl = sanitizeClashShareUrl(c.url);
      if (!safeUrl) {
        out.rejectedLinksCount += 1;
        return;
      }
      const parsed = parseShareLink(safeUrl);
      const village = VALID_VILLAGES.has(c.village)
        ? c.village
        : VALID_VILLAGES.has(parsed.village)
          ? parsed.village
          : 'home';
      const kind = VALID_LINK_KINDS.has(c.kind)
        ? c.kind
        : parsed.kind === 'army'
          ? 'army'
          : 'layout';
      const townHall = toSafeInt(c.townHall, 0, 19, toSafeInt(parsed.townHall, 0, 19, 0));
      cleanLinks.push({
        id: toSafeString(c.id, 80) || `vault_${ts}_${idx}`,
        title: toSafeString(c.title, 120) || (kind === 'army' ? '自存配兵' : '自存阵型'),
        note: toSafeString(c.note, 300),
        url: safeUrl,
        kind,
        village,
        townHall,
        createdAt: toSafeString(c.createdAt, 32)
      });
    });
    out.customLinks = cleanLinks;
  }

  if (typeof obj.clanTag === 'string') {
    out.clanTag = normalizeTag(obj.clanTag);
  }

  if (typeof obj.enemyClanTag === 'string') {
    out.enemyClanTag = normalizeTag(obj.enemyClanTag);
  }

  if (Array.isArray(obj.blacklist)) {
    const cleanBl = [];
    const seenTags = new Set();
    const ts = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    obj.blacklist.forEach((b, idx) => {
      if (!b || typeof b !== 'object' || Array.isArray(b)) return;
      const tag = normalizeTag(toSafeString(b.tag, 32));
      if (!tag || seenTags.has(tag)) return;
      seenTags.add(tag);
      cleanBl.push({
        id: toSafeString(b.id, 80) || `bl_${ts}_${idx}_${tag.slice(1)}`,
        tag,
        name: toSafeString(b.name, 80) || tag,
        category: BLACKLIST_CATEGORIES.includes(b.category) ? b.category : BLACKLIST_CATEGORIES[0],
        reason: toSafeString(b.reason, 300),
        addedAt: toSafeString(b.addedAt, 32) || today
      });
    });
    out.blacklist = cleanBl;
  }

  if (Array.isArray(obj.warPlans)) {
    const cleanPlans = [];
    const ts = Date.now();
    obj.warPlans.forEach((w, idx) => {
      if (!w || typeof w !== 'object' || Array.isArray(w)) return;
      const pos = toSafeInt(w.pos, 1, 100, idx + 1);
      cleanPlans.push({
        id: toSafeString(w.id, 80) || `wp_${ts}_${pos}_${idx}`,
        pos,
        memberName: toSafeString(w.memberName, 80) || `成员 ${pos}`,
        memberTag: normalizeTag(toSafeString(w.memberTag, 32)),
        th: toSafeInt(w.th, 0, 19, 0),
        targetPos: toSafeString(w.targetPos, 40),
        armyNote: toSafeString(w.armyNote, 200),
        tacticNote: toSafeString(w.tacticNote, 300),
        status: VALID_WARPLAN_STATUS.has(w.status) ? w.status : 'pending'
      });
    });
    out.warPlans = cleanPlans;
  }

  if (obj.warPlansByClan && typeof obj.warPlansByClan === 'object' && !Array.isArray(obj.warPlansByClan)) {
    const cleanByClan = {};
    Object.entries(obj.warPlansByClan).forEach(([rawTag, rows]) => {
      const norm = normalizeTag(rawTag);
      if (norm && Array.isArray(rows)) {
        cleanByClan[norm] = sanitizeCloudWarPlanRows(rows);
      }
    });
    out.warPlansByClan = cleanByClan;
  }

  if (obj.warPlanDirtyByClan && typeof obj.warPlanDirtyByClan === 'object' && !Array.isArray(obj.warPlanDirtyByClan)) {
    const cleanDirty = {};
    Object.entries(obj.warPlanDirtyByClan).forEach(([rawTag, dirty]) => {
      const norm = normalizeTag(rawTag);
      if (norm && dirty === true) {
        cleanDirty[norm] = true;
      }
    });
    out.warPlanDirtyByClan = cleanDirty;
  }

  if (Array.isArray(obj.donationRecords)) {
    const cleanDon = [];
    const ts = Date.now();
    obj.donationRecords.forEach((d, idx) => {
      if (!d || typeof d !== 'object' || Array.isArray(d)) return;
      const name = toSafeString(d.name, 80);
      const tag = normalizeTag(toSafeString(d.tag, 32));
      if (!name && !tag) return;
      cleanDon.push({
        id: toSafeString(d.id, 80) || `don_${ts}_${idx}`,
        tag,
        name: name || tag,
        donated: toSafeInt(d.donated, 0, 10000000, 0),
        received: toSafeInt(d.received, 0, 10000000, 0),
        note: toSafeString(d.note, 200)
      });
    });
    out.donationRecords = cleanDon;
  }

  if (
    obj.donationMinGoal !== undefined &&
    obj.donationMinGoal !== null &&
    obj.donationMinGoal !== '' &&
    typeof obj.donationMinGoal !== 'boolean' &&
    typeof obj.donationMinGoal !== 'object' &&
    Number.isFinite(Number(obj.donationMinGoal)) &&
    Number(obj.donationMinGoal) >= 0
  ) {
    out.donationMinGoal = toSafeInt(obj.donationMinGoal, 0, 1000000, 500);
  }

  if (Array.isArray(obj.growthSnapshots)) {
    out.growthSnapshots = sanitizeGrowthSnapshots(obj.growthSnapshots);
  }

  if (Array.isArray(obj.customMoments)) {
    out.customMoments = sanitizeCustomMoments(obj.customMoments);
  }

  if (obj.honorsCacheByTag && typeof obj.honorsCacheByTag === 'object' && !Array.isArray(obj.honorsCacheByTag)) {
    out.honorsCacheByTag = sanitizeHonorsCacheByTag(obj.honorsCacheByTag);
  }

  return out;
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch (err) {
    return {};
  }
}

const persisted = loadSavedState();
const sanitizedPersisted = (() => {
  try {
    return persisted && typeof persisted === 'object' && !Array.isArray(persisted)
      ? sanitizeBackupPayload(persisted)
      : {};
  } catch (err) {
    return {};
  }
})();

const VALID_CALC_SUBTABS = new Set(CALC_SUBTABS.map((t) => t.id));
const VALID_CLAN_SUBTABS = new Set(CLAN_SUBTABS.map((t) => t.id));
const VALID_CLAN_MEMBER_TABS = new Set(CLAN_MEMBER_TABS.map((t) => t.id));
const VALID_CLAN_AUDIT_TABS = new Set(CLAN_AUDIT_TABS.map((t) => t.id));
const VALID_VILLAGE_SUBTABS = new Set(['profile', 'honors', 'upgrade', 'vault']);

function resolveInitialClanTabs(raw) {
  const rawSub = raw?.clanSubTab;
  let clanSubTab = 'overview';
  let clanMemberTab = VALID_CLAN_MEMBER_TABS.has(raw?.clanMemberTab) ? raw.clanMemberTab : 'donations';
  let clanAuditTab = VALID_CLAN_AUDIT_TABS.has(raw?.clanAuditTab) ? raw.clanAuditTab : 'spy';

  if (VALID_CLAN_SUBTABS.has(rawSub)) {
    clanSubTab = rawSub;
  } else if (rawSub === 'spy') {
    clanSubTab = 'audit';
    clanAuditTab = 'spy';
  } else if (rawSub === 'recruit') {
    clanSubTab = 'audit';
    clanAuditTab = 'player';
  } else if (rawSub === 'blacklist') {
    clanSubTab = 'audit';
    clanAuditTab = 'blacklist';
  } else if (rawSub === 'donations') {
    clanSubTab = 'members';
    clanMemberTab = 'donations';
  } else if (rawSub === 'warplan') {
    clanSubTab = 'members';
    clanMemberTab = 'warplan';
  }

  return { clanSubTab, clanMemberTab, clanAuditTab };
}

const initialClanTabs = resolveInitialClanTabs(persisted);
const initialProfile = sanitizeProfilePayload(sanitizedPersisted.profile || {});

function buildParsedVillageSnapshot(profile) {
  const hasImported =
    (Array.isArray(profile.heroes) && profile.heroes.length > 0) ||
    (Array.isArray(profile.activeUpgrades) && profile.activeUpgrades.length > 0);
  if (!hasImported) return null;
  return {
    tag: profile.tag,
    townHall: profile.townHall,
    heroes: profile.heroes,
    activeUpgrades: profile.activeUpgrades,
    underleveledDefenses: profile.underleveledDefenses,
    readyEpics: profile.readyEpics
  };
}

const state = {
  activeTab: 'layouts',
  calcSubTab: VALID_CALC_SUBTABS.has(persisted.calcSubTab) ? persisted.calcSubTab : 'zap',
  clanSubTab: initialClanTabs.clanSubTab,
  clanMemberTab: initialClanTabs.clanMemberTab,
  clanAuditTab: initialClanTabs.clanAuditTab,
  villageSubTab: VALID_VILLAGE_SUBTABS.has(persisted.villageSubTab) ? persisted.villageSubTab : 'profile',
  layouts: [...FALLBACK_LAYOUTS],
  armies: [...GLOBAL_ARMIES],
  syncMeta: { source: '内置精选', updatedAt: '待云端首次同步' },
  officialNews: [],
  officialActiveEvents: [],
  newsUpdatedAt: '',
  liveArmiesAi: {},
  liveArmiesAiMeta: { updatedAt: '', model: '' },
  allianceAiBrief: { dailyBrief: null, warTips: {} },
  allianceClans: [],
  allianceLive: null,
  alliancePlayers: null,
  allianceSearchQuery: '',
  inactiveFilter: 'all',
  officialSyncQuery: '',
  villageOpenJsonDrawer: false,
  villageOpenManualDrawer: false,
  openCustomDonationDrawer: false,
  openAdminManagerDrawer: false,
  villageClanTagDraft: typeof sanitizedPersisted.clanTag === 'string' ? sanitizedPersisted.clanTag : '',
  statsUpdatedAt: '',
  troopBalanceMap: {},
  equipmentBalanceMap: {},
  recentStatChanges: [],
  layoutPage: 1,
  armyPage: 1,
  newsPage: 1,
  newsFilterTag: 'all',

  // 阵型库筛选
  layoutFilter: {
    source: 'all', // 'all' | 'alliance'
    village: 'all',
    townHall: 'all',
    category: 'all',
    keyword: '',
    matchMyDefenses: false
  },

  // 配兵库筛选
  armyFilter: {
    source: 'all', // 'all' | 'hot' | 'pro' | 'alliance'
    townHall: 'all',
    style: 'all',
    hideMissing: false,
    showExcludeDrawer: false
  },

  // 计算器状态
  calc: {
    buildingId: 'spiky_tower',
    buildingLevel: 2,
    lightningLevel: 14,
    earthquakeLevel: 8
  },
  equipCalc: {
    mode: 'fireball', // 'fireball' | 'arrow' | 'spear'
    buildingId: 'spiky_tower',
    buildingLevel: 2,
    fireballLevel: 27,
    eqLevel: 8,
    lightningLevel: 14,
    arrowLevel: 18,
    spearLevel: 27,
    championDps: 620
  },
  oreCalc: {
    rarity: 'epic',
    fromLevel: 1,
    toLevel: 27,
    leagueId: 'legend',
    warsPerWeek: 3,
    warWinRate: 60
  },
  valueCalc: {
    upgradeDays: 10,
    builders: 6,
    apprenticeLevel: 0
  },

  // 部落情报与首领管理台（持久化字段）
  clanTag: typeof sanitizedPersisted.clanTag === 'string' ? sanitizedPersisted.clanTag : '',
  enemyClanTag: typeof sanitizedPersisted.enemyClanTag === 'string' ? sanitizedPersisted.enemyClanTag : '',
  blacklist: Array.isArray(sanitizedPersisted.blacklist) ? sanitizedPersisted.blacklist : [],
  warPlans: Array.isArray(sanitizedPersisted.warPlans) ? sanitizedPersisted.warPlans : [],
  donationRecords: Array.isArray(sanitizedPersisted.donationRecords) ? sanitizedPersisted.donationRecords : [],
  donationMinGoal:
    sanitizedPersisted.donationMinGoal !== undefined ? sanitizedPersisted.donationMinGoal : 500,

  // 部落情报运行时状态（不持久化）
  intel: {
    // 查间谍
    spyPlayerInput: '',
    spyReqSeq: 0,
    spyAmbiguousToken: '',
    autoEnemyReqSeq: 0,
    warPlanReqSeq: 0,
    donationImportReqSeq: 0,
    donSummaryReqSeq: 0,
    spyLoading: false,
    spyDetecting: false,
    spyError: '',
    spyResults: [],
    spyRawHistories: {},
    spyEnemyMemberTags: [],

    // 部落战 & CWL
    warSearchTag: typeof sanitizedPersisted.clanTag === 'string' ? sanitizedPersisted.clanTag : '',
    warOwnerTag: '',
    warReqSeq: 0,
    warLoading: false,
    warError: '',
    warRawList: [],
    warReport: null,
    warSummary: null,
    warCurrent: null,
    warMode: 'regular', // 'regular' | 'cwl' | 'combined'
    warViewMode: 'table', // 'table' | 'card'
    warOnlyInClan: false,
    warShowAllCards: false,
    warSortKey: 'trueAvgStars',
    warSortDir: 'desc',
    warCombinedSortKey: 'overallTrueAvgStars',
    warCombinedSortDir: 'desc',
    warMemberSort: 'trueAvgStars',
    cwlSeasons: [],
    cwlGroup: null,
    cwlBonus: null,
    cwlBonusCount: 6,
    cwlSubTab: 'standings', // 'standings' | 'matrix' | 'bonus'
    cwlSelectedSeason: '',
    cwlArchive: null,
    cwlArchiveSeason: '',
    cwlArchiveReqSeq: 0,
    cwlArchiveLoading: false,
    cwlArchiveError: '',
    cwlArchiveCache: {},
    cwlArchiveAnalysis: null,

    // 玩家战力（部落战背调 / 传奇杯日报 / 全球Top200）
    playerPowerMode: 'recruit', // 'recruit' | 'legend' | 'top200'
    recruitInput: '',
    recruitLoading: false,
    recruitError: '',
    recruitProfile: null,
    recruitTag: '',
    recruitReqSeq: 0,
    legendInput: '',
    legendLoading: false,
    legendError: '',
    legendProfile: null,
    legendTag: '',
    legendReqSeq: 0,

    // 排兵
    warPlanImporting: false,

    // 捐兵
    donSummary: null,
    donSummaryLoading: false,
    donSummaryError: '',
    donImportingWar: false,
    showDonBatchBox: false,
    donBatchDraft: '',

    // 黑名单表单 & 筛选
    blFilterCategory: 'all',
    blSearch: '',
    blTagDraft: '',
    blNameDraft: '',
    blCatDraft: BLACKLIST_CATEGORIES[0],
    blReasonDraft: ''
  },

  // 玩家个人村庄现状（持久化）
  profile: initialProfile,
  parsedVillage: buildParsedVillageSnapshot(initialProfile),

  // 荣誉成长快照与手写高光手账（持久化）
  growthSnapshots: Array.isArray(sanitizedPersisted.growthSnapshots) ? sanitizedPersisted.growthSnapshots : [],
  customMoments: Array.isArray(sanitizedPersisted.customMoments) ? sanitizedPersisted.customMoments : [],

  // 静默就绪云同步会话（仅存必要会话字段，注销清空）
  cloudSession: sanitizeCloudSession(persisted.cloudSession),

  // 荣誉成长殿堂状态（cacheByTag 持久化 + 云同步，其余为运行时状态）
  honors: {
    reqSeq: 0,
    posterReqSeq: 0,
    loading: false,
    error: '',
    cacheByTag:
      sanitizedPersisted.honorsCacheByTag && typeof sanitizedPersisted.honorsCacheByTag === 'object'
        ? sanitizedPersisted.honorsCacheByTag
        : {},
    autoTriedAtByTag: {},
    pendingRender: false,
    inFlightNotifyManual: false,
    inFlightTag: '',
    selectedBadgeId: '',
    growthMetric: 'overallPct', // 'overallPct' | 'heroSum' | 'readyEpics'
    quickSyncQuery: '',
    showMomentForm: false,
    momentTitleDraft: '',
    momentDateDraft: new Date().toISOString().slice(0, 10),
    momentNoteDraft: '',
    posterDataUrl: '',
    posterFilename: '',
    posterTheme: 'imax_obsidian',
    posterLoading: false,
    posterError: ''
  },

  // 13 盟云端协同与社交留存运行时状态（不持久化）
  allianceShared: {
    blacklist: [],
    sharedLinks: [],
    likedLinkIds: [],
    likingIds: {},
    honorsBoard: [],
    myHonorCard: null,
    honorsSort: 'overallPct', // 'overallPct' | 'unlockedBadges' | 'heroSum' | 'fastestTripleSec' | 'clanDays'
    honorsPublishing: false,
    warPlanMeta: null,
    warPlanClanTag: '',
    warPlanReqSeq: 0,
    warPlanLoading: false,
    warPlanSaving: false,
    warPlanCache: {},
    warPlansByClan: {},
    warPlanDirtyByClan: {},
    warPlanEditRevByClan: {},
    adminRole: { isAdmin: false, isOwner: false, role: 'member', record: null },
    admins: [],
    adminsLoading: false,
    adminEmailDraft: '',
    adminNicknameDraft: '',
    adminClanTagDraft: '',
    adminSaving: false,
    blShareToAlliance: true,
    blPublishingId: '',
    sharingLinkId: ''
  },

  // 云同步交互运行时状态（不持久化）
  cloud: {
    mode: 'signin',
    emailDraft: '',
    passwordDraft: '',
    loading: false,
    syncing: false,
    error: ''
  },

  // 收藏与私藏链接（持久化）
  favoriteIds: Array.isArray(sanitizedPersisted.favoriteIds) ? sanitizedPersisted.favoriteIds : [],
  customLinks: Array.isArray(sanitizedPersisted.customLinks) ? sanitizedPersisted.customLinks : [],

  // 表单与面板临时状态
  villageJsonDraft: '',
  showJsonImportBox: !(Array.isArray(persisted.profile?.heroes) && persisted.profile.heroes.length > 0),
  vaultPasteDraft: '',
  vaultTitleDraft: '',
  vaultNoteDraft: '',
  showRestoreBox: false,
  restoreJsonDraft: '',
  isWeChatBrowser: /MicroMessenger/i.test(navigator.userAgent || ''),
  dismissWxBanner: false,
  isComposing: false,
  openArmyModalId: null,

  // 全服大数据（装备/战宠胜率、同本三星均线、CWL 段位参照、全球传奇 Top 200）
  globalMeta: normalizeGlobalMeta(null),
  equipMetaUi: { heroId: 2, sortBy: 'usage', onlyReady: false },
  cwlRefUi: { leagueId: null, warSize: 15, overviewOpen: false },
  legendTopUi: { tab: 'players', query: '', page: 1 },

  // 0 元实时问 AI 军师运行时状态（不持久化）
  aiAdvisor: {
    open: false,
    loading: false,
    includeVillage: true,
    draft: '',
    error: '',
    quota: null,
    quotaLoading: false,
    messages: [],
    reqSeq: 0
  }
};

if (persisted && typeof persisted === 'object') {
  if (persisted.warPlansByClan && typeof persisted.warPlansByClan === 'object' && !Array.isArray(persisted.warPlansByClan)) {
    Object.entries(persisted.warPlansByClan).forEach(([rawTag, rows]) => {
      const norm = normalizeTag(rawTag);
      if (norm && Array.isArray(rows)) {
        state.allianceShared.warPlansByClan[norm] = sanitizeCloudWarPlanRows(rows);
      }
    });
  }
  if (persisted.warPlanDirtyByClan && typeof persisted.warPlanDirtyByClan === 'object' && !Array.isArray(persisted.warPlanDirtyByClan)) {
    Object.entries(persisted.warPlanDirtyByClan).forEach(([rawTag, dirty]) => {
      const norm = normalizeTag(rawTag);
      if (norm && dirty === true) {
        state.allianceShared.warPlanDirtyByClan[norm] = true;
      }
    });
  }
}

if (state.clanTag) {
  const initTag = normalizeTag(state.clanTag);
  if (initTag) {
    if (state.allianceShared.warPlanDirtyByClan[initTag] && Array.isArray(state.allianceShared.warPlansByClan[initTag])) {
      state.warPlans = state.allianceShared.warPlansByClan[initTag].map((p) => ({ ...p }));
    } else if (Array.isArray(state.warPlans) && state.warPlans.length > 0 && !state.allianceShared.warPlansByClan[initTag]) {
      state.allianceShared.warPlansByClan[initTag] = state.warPlans.map((p) => ({ ...p }));
    }
  }
}

function getLiveRemainingSec(timerSec) {
  const base = Number(timerSec || 0);
  if (base <= 0) return 0;
  if (!state.profile.importedAt) return base;
  const elapsed = Math.floor((Date.now() - state.profile.importedAt) / 1000);
  return Math.max(0, base - Math.max(0, elapsed));
}

function getLiveParsedVillage() {
  if (!state.parsedVillage) return null;
  const activeUpgrades = (state.parsedVillage.activeUpgrades || [])
    .map((u) => {
      const rem = getLiveRemainingSec(u.timerSec);
      return {
        ...u,
        timerSec: rem,
        timerText: formatSeconds(rem)
      };
    })
    .filter((u) => u.timerSec > 0);
  return {
    ...state.parsedVillage,
    activeUpgrades
  };
}

let cloudSyncDebounceTimer = null;

function buildCloudSyncPayload() {
  return {
    profile: state.profile,
    favoriteIds: state.favoriteIds,
    customLinks: state.customLinks,
    clanTag: state.clanTag,
    blacklist: state.blacklist,
    customMoments: state.customMoments,
    growthSnapshots: state.growthSnapshots,
    // 仅上传完整拉取的高光缓存，防止单次接口抖动产生的残缺缓存扩散到其他设备
    honorsCacheByTag: sanitizeHonorsCacheByTag(state.honors.cacheByTag, {
      limit: HONORS_CACHE_MAX_TAGS,
      dropPartial: true
    })
  };
}

function scheduleCloudBackgroundSync() {
  if (!isCloudSyncConfigured() || !state.cloudSession?.accessToken) return;
  clearTimeout(cloudSyncDebounceTimer);
  cloudSyncDebounceTimer = setTimeout(() => {
    runCloudPushSilent();
  }, 2200);
}

function persistState(opts = {}) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        calcSubTab: state.calcSubTab,
        clanSubTab: state.clanSubTab,
        clanMemberTab: state.clanMemberTab,
        clanAuditTab: state.clanAuditTab,
        villageSubTab: state.villageSubTab,
        clanTag: state.clanTag,
        enemyClanTag: state.enemyClanTag,
        blacklist: state.blacklist,
        warPlans: state.warPlans,
        warPlansByClan: state.allianceShared.warPlansByClan,
        warPlanDirtyByClan: state.allianceShared.warPlanDirtyByClan,
        donationRecords: state.donationRecords,
        donationMinGoal: state.donationMinGoal,
        profile: state.profile,
        growthSnapshots: state.growthSnapshots,
        customMoments: state.customMoments,
        honorsCacheByTag: state.honors.cacheByTag,
        cloudSession: state.cloudSession,
        favoriteIds: state.favoriteIds,
        customLinks: state.customLinks
      })
    );
  } catch (err) {
    // 忽略隐私模式存储限制
  }
  if (!opts.skipCloudSync) {
    scheduleCloudBackgroundSync();
  }
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toastEl');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('hidden');
  }, 2400);
}

async function copyText(text, successMsg = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch (err) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(successMsg);
  }
}

async function loadCloudSyncedLayouts() {
  try {
    const res = await fetch('./data/live-layouts.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const json = await res.json();
    if (json && Array.isArray(json.items) && json.items.length > 0) {
      const seen = new Set();
      state.layouts = json.items.filter((item) => {
        const key = item.copyUrl || item.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      state.syncMeta = {
        source: `实时阵型库 (${state.layouts.length}套真图)`,
        updatedAt: json.updatedAt || ''
      };
      if (state.activeTab === 'layouts' || state.activeTab === 'village') {
        renderCurrentView();
      }
    }
  } catch (err) {
    // 无云端数据时静默使用内置精选
  }
}

async function loadCloudSyncedArmies() {
  try {
    const res = await fetch('./data/live-armies.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const json = await res.json();
    if (json && Array.isArray(json.items) && json.items.length > 0) {
      const merged = [...json.items, ...GLOBAL_ARMIES];
      const seen = new Set();
      state.armies = merged.filter((item) => {
        const key = item.copyUrl || item.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (state.activeTab === 'armies' || state.activeTab === 'village') {
        renderCurrentView();
      }
      if (state.openArmyModalId) {
        openArmyDetailModal(state.openArmyModalId);
      }
    }
  } catch (err) {
    // 离线时使用内置配兵库
  }
}

async function loadDynamicGameStats() {
  try {
    const res = await fetch('./data/game-stats.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const stats = await res.json();
    applyDynamicGameStats(stats);
    if (stats.equipmentsById && typeof stats.equipmentsById === 'object') {
      for (const [idStr, meta] of Object.entries(stats.equipmentsById)) {
        const id = Number(idStr);
        if (!ALL_EQUIPMENT_ID_MAP[id]) {
          ALL_EQUIPMENT_ID_MAP[id] = {
            name: meta.name || `新装备 #${id}`,
            hero: meta.hero || '',
            rarity: meta.rarity || 'epic'
          };
        }
      }
    }
    state.statsUpdatedAt = stats.updatedAt || '';
    state.troopBalanceMap = stats.troopBalanceMap && typeof stats.troopBalanceMap === 'object' ? stats.troopBalanceMap : {};
    state.equipmentBalanceMap = stats.equipmentBalanceMap && typeof stats.equipmentBalanceMap === 'object' ? stats.equipmentBalanceMap : {};
    state.recentStatChanges = Array.isArray(stats.recentChanges) ? stats.recentChanges : [];
    if (state.activeTab === 'calculator' || state.activeTab === 'armies') {
      renderCurrentView();
    }
  } catch (err) {
    // 离线时使用内置数值表
  }
}

async function loadOfficialNews() {
  try {
    const res = await fetch('./data/official-news.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const json = await res.json();
    if (json && Array.isArray(json.items) && json.items.length > 0) {
      state.officialNews = json.items;
      state.officialActiveEvents = Array.isArray(json.activeEvents) ? json.activeEvents : [];
      state.newsUpdatedAt = json.updatedAt || '';
      if (state.activeTab === 'layouts') {
        renderCurrentView();
      }
      const modal = document.getElementById('previewModal');
      if (modal && !modal.classList.contains('hidden') && !state.openArmyModalId && modal.querySelector('[data-news-tag]')) {
        openNewsModal();
      }
    }
  } catch (err) {
    // 忽略无公告文件
  }
}

async function loadLiveArmiesAi() {
  try {
    const res = await fetch(`./data/live-armies-ai.json?t=${Date.now()}`, { cache: 'no-cache' });
    if (!res.ok) {
      state.liveArmiesAi = {};
      return;
    }
    const json = await res.json();
    const rawItems = json && typeof json === 'object' && !Array.isArray(json) ? json.items : null;
    if (rawItems && typeof rawItems === 'object' && !Array.isArray(rawItems)) {
      state.liveArmiesAi = rawItems;
      state.liveArmiesAiMeta = {
        updatedAt: typeof json.updatedAt === 'string' ? json.updatedAt : '',
        model: typeof json.model === 'string' ? json.model : ''
      };
      if (Object.keys(rawItems).length > 0) {
        if (state.activeTab === 'armies') {
          renderCurrentView();
        }
        if (state.openArmyModalId) {
          openArmyDetailModal(state.openArmyModalId);
        }
      }
    } else {
      state.liveArmiesAi = {};
    }
  } catch (err) {
    state.liveArmiesAi = {};
  }
}

async function loadAllianceAiBrief() {
  try {
    const res = await fetch(`./data/alliance-ai-brief.json?t=${Date.now()}`, { cache: 'no-cache' });
    if (!res.ok) {
      state.allianceAiBrief = { dailyBrief: null, warTips: {} };
      return;
    }
    const json = await res.json();
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      state.allianceAiBrief = { dailyBrief: null, warTips: {} };
      return;
    }
    const rawDaily =
      json.dailyBrief && typeof json.dailyBrief === 'object' && !Array.isArray(json.dailyBrief)
        ? json.dailyBrief
        : null;
    const dailyBrief =
      rawDaily && String(rawDaily.content || '').trim()
        ? {
            date: String(rawDaily.date || '').trim(),
            title: String(rawDaily.title || '').trim(),
            content: String(rawDaily.content || '').trim(),
            copyText: String(rawDaily.copyText || '').trim(),
            highlights: Array.isArray(rawDaily.highlights)
              ? rawDaily.highlights.map((h) => String(h || '').trim()).filter(Boolean).slice(0, 3)
              : [],
            updatedAt: String(rawDaily.updatedAt || '').trim()
          }
        : null;

    const warTips = {};
    if (json.warTips && typeof json.warTips === 'object' && !Array.isArray(json.warTips)) {
      for (const [rawTag, tipObj] of Object.entries(json.warTips)) {
        if (!tipObj || typeof tipObj !== 'object' || Array.isArray(tipObj)) continue;
        const tipText = String(tipObj.tip || '').trim();
        if (!tipText) continue;
        const normTag = normalizeTag(rawTag);
        const normalizedTip = {
          warStartTime: String(tipObj.warStartTime || '').trim(),
          preparationStartTime: String(tipObj.preparationStartTime || '').trim(),
          opponentName: String(tipObj.opponentName || '').trim(),
          focusTag: String(tipObj.focusTag || '').trim(),
          tip: tipText,
          updatedAt: String(tipObj.updatedAt || '').trim()
        };
        if (normTag) warTips[normTag] = normalizedTip;
        if (rawTag && rawTag !== normTag) warTips[rawTag] = normalizedTip;
      }
    }

    state.allianceAiBrief = { dailyBrief, warTips };
    if ((dailyBrief || Object.keys(warTips).length > 0) && state.activeTab === 'clan') {
      renderCurrentView();
    }
  } catch (err) {
    state.allianceAiBrief = { dailyBrief: null, warTips: {} };
  }
}

async function loadGlobalMeta() {
  try {
    const res = await fetch('./data/global-meta.json', { cache: 'no-cache' });
    if (!res.ok) return;
    const json = await res.json();
    state.globalMeta = normalizeGlobalMeta(json);
    if (state.activeTab === 'armies' || state.activeTab === 'clan' || state.activeTab === 'village') {
      renderCurrentView();
    }
    if (state.openArmyModalId) {
      openArmyDetailModal(state.openArmyModalId);
    }
  } catch (err) {
    // 离线或无全服大数据时静默降级
  }
}

function getArmyAiGuide(armyId) {
  if (!armyId || !state.liveArmiesAi || typeof state.liveArmiesAi !== 'object') return null;
  const raw = state.liveArmiesAi[armyId];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const summaryZh = String(raw.summaryZh || '').trim();
  const steps = Array.isArray(raw.steps)
    ? raw.steps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 3)
    : [];
  const epicFallback = String(raw.epicFallback || '').trim();
  const difficulty = String(raw.difficulty || '').trim();
  const updatedAt = String(raw.updatedAt || '').trim();
  if (!summaryZh && steps.length === 0 && !epicFallback) return null;
  return { summaryZh, steps, epicFallback, difficulty, updatedAt };
}

function getWarAiTipForClan(clanTag, currentWar) {
  if (!currentWar || (currentWar.state !== 'inWar' && currentWar.state !== 'preparation')) {
    return null;
  }
  const warTips = state.allianceAiBrief?.warTips;
  if (!warTips || typeof warTips !== 'object') return null;
  const normTag = normalizeTag(clanTag || currentWar.clan?.tag || '');
  const tipObj = (normTag && warTips[normTag]) || (clanTag && warTips[clanTag]) || null;
  if (!tipObj || typeof tipObj !== 'object') return null;
  const tipText = String(tipObj.tip || '').trim();
  if (!tipText) return null;
  const tipKeys = [
    String(tipObj.preparationStartTime || '').trim(),
    String(tipObj.warStartTime || '').trim()
  ].filter(Boolean);
  const warKeys = [
    String(currentWar.preparationStartTime || '').trim(),
    String(currentWar.startTime || '').trim()
  ].filter(Boolean);
  if (tipKeys.length === 0 || warKeys.length === 0) return null;
  if (!tipKeys.some((k) => warKeys.includes(k))) return null;
  return {
    focusTag: String(tipObj.focusTag || '').trim(),
    tip: tipText,
    opponentName: String(tipObj.opponentName || '').trim(),
    updatedAt: String(tipObj.updatedAt || '').trim()
  };
}

async function loadAllianceData() {
  try {
    const [clansRes, liveRes, playersRes] = await Promise.allSettled([
      fetch('./data/alliance-clans.json', { cache: 'no-cache' }),
      fetch('./data/alliance-live.json', { cache: 'no-cache' }),
      fetch('./data/alliance-players.json', { cache: 'no-cache' })
    ]);
    let changed = false;
    if (clansRes.status === 'fulfilled' && clansRes.value.ok) {
      const list = await clansRes.value.json();
      if (Array.isArray(list)) {
        state.allianceClans = list
          .filter((c) => c && typeof c === 'object' && c.tag)
          .map((c) => ({
            name: String(c.name || c.tag).trim(),
            tag: normalizeTag(c.tag)
          }));
        changed = true;
      }
    }
    if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
      const live = await liveRes.value.json();
      if (live && typeof live === 'object') {
        state.allianceLive = live;
        changed = true;
      }
    }
    if (playersRes.status === 'fulfilled' && playersRes.value.ok) {
      const players = await playersRes.value.json();
      if (players && typeof players === 'object') {
        state.alliancePlayers = players;
        changed = true;
      }
    }
    if (changed && (state.activeTab === 'clan' || state.activeTab === 'village')) {
      renderCurrentView();
    }
  } catch (err) {
    // 静默忽略离线或文件缺失
  }
}

function getMergedBlacklist() {
  return mergeBlacklistWithAlliance(state.blacklist, state.allianceShared.blacklist);
}

function formatCloudTimeShort(isoStr) {
  const s = String(isoStr || '').trim();
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 16).replace('T', ' ');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

function renderIfNotTyping() {
  const activeTag = document.activeElement?.tagName || '';
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
  renderCurrentView();
}

function sanitizeCloudWarPlanRows(rows) {
  if (!Array.isArray(rows)) return [];
  const out = [];
  const baseTs = Date.now();
  for (let i = 0; i < rows.length; i += 1) {
    const p = rows[i];
    if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
    const pos = toSafeInt(p.pos, 1, 50, i + 1);
    const memberName = toSafeString(p.memberName || p.name, 80) || `成员 ${pos}`;
    out.push({
      id: toSafeString(p.id, 80) || `wp_cloud_${baseTs}_${i}_${pos}`,
      pos,
      memberName,
      memberTag: normalizeTag(toSafeString(p.memberTag || p.tag, 32)),
      th: toSafeInt(p.th, 0, 19, 0),
      targetPos: toSafeString(p.targetPos, 40),
      armyNote: toSafeString(p.armyNote, 200),
      tacticNote: toSafeString(p.tacticNote, 300),
      status: VALID_WARPLAN_STATUS.has(p.status) ? p.status : 'pending'
    });
    if (out.length >= 60) break;
  }
  return out;
}

const WAR_PLAN_CACHE_TTL_MS = 60 * 1000;

function markActiveWarPlanDirty() {
  const activeTag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  if (!activeTag) return;
  state.allianceShared.warPlanDirtyByClan[activeTag] = true;
  state.allianceShared.warPlanEditRevByClan[activeTag] =
    (Number(state.allianceShared.warPlanEditRevByClan[activeTag]) || 0) + 1;
  state.allianceShared.warPlansByClan[activeTag] = state.warPlans.map((p) => ({ ...p }));
}

function applyCloudWarPlanResult(normTag, planRow) {
  const hasDirtyDraft = Boolean(state.allianceShared.warPlanDirtyByClan[normTag]);
  if (planRow && Array.isArray(planRow.plans)) {
    const cleanPlans = sanitizeCloudWarPlanRows(planRow.plans);
    state.allianceShared.warPlanMeta = {
      clanTag: planRow.clanTag || normTag,
      clanName: planRow.clanName || '',
      updatedByName: planRow.updatedByName || '管理层',
      updatedAt: planRow.updatedAt || '',
      count: cleanPlans.length
    };
    // 管理员存在未发布草稿时仅刷新云端元数据与缓存，绝不覆盖正在编辑的草稿
    if (!hasDirtyDraft) {
      state.warPlans = cleanPlans;
      state.allianceShared.warPlansByClan[normTag] = cleanPlans.map((p) => ({ ...p }));
    }
  } else {
    state.allianceShared.warPlanMeta = null;
    if (!hasDirtyDraft) {
      const localDraft = state.allianceShared.warPlansByClan[normTag];
      state.warPlans = Array.isArray(localDraft) ? localDraft.map((p) => ({ ...p })) : [];
    }
  }
}

async function loadAllianceWarPlanForClan(rawClanTag, { force = false } = {}) {
  const normTag = normalizeTag(rawClanTag);
  if (!normTag || !isCloudSyncConfigured()) {
    state.allianceShared.warPlanMeta = null;
    state.allianceShared.warPlanClanTag = normTag;
    state.allianceShared.warPlanLoading = false;
    return;
  }
  if (!force && state.allianceShared.warPlanLoading && state.allianceShared.warPlanClanTag === normTag) {
    return;
  }
  const cached = state.allianceShared.warPlanCache[normTag];
  if (!force && cached && Date.now() - cached.fetchedAt < WAR_PLAN_CACHE_TTL_MS) {
    state.allianceShared.warPlanClanTag = normTag;
    state.allianceShared.warPlanLoading = false;
    applyCloudWarPlanResult(normTag, cached.data);
    if (
      state.activeTab === 'clan' &&
      state.clanSubTab === 'members' &&
      state.clanMemberTab === 'warplan'
    ) {
      renderIfNotTyping();
    }
    return;
  }

  const reqSeq = ++state.allianceShared.warPlanReqSeq;
  state.allianceShared.warPlanClanTag = normTag;
  state.allianceShared.warPlanLoading = true;
  try {
    const planRow = await fetchAllianceWarPlan(normTag);
    if (reqSeq !== state.allianceShared.warPlanReqSeq) return;
    if (normalizeTag(state.clanTag || state.intel.warSearchTag) !== normTag) return;
    state.allianceShared.warPlanCache[normTag] = { data: planRow, fetchedAt: Date.now() };
    applyCloudWarPlanResult(normTag, planRow);
  } catch (err) {
    // 云端排兵板未建表或离线时静默降级
  } finally {
    if (reqSeq === state.allianceShared.warPlanReqSeq) {
      state.allianceShared.warPlanLoading = false;
      if (
        state.activeTab === 'clan' &&
        state.clanSubTab === 'members' &&
        state.clanMemberTab === 'warplan'
      ) {
        renderIfNotTyping();
      }
    }
  }
}

async function loadAllianceSharedPublicData() {
  if (!isCloudSyncConfigured()) return;
  try {
    const [blRes, linksRes, boardRes] = await Promise.allSettled([
      fetchAllianceBlacklist(),
      fetchAllianceSharedLinks({ kind: 'all', limit: 120 }),
      fetchChiefHonorsBoard({ limit: 300 })
    ]);
    let changed = false;
    if (blRes.status === 'fulfilled' && Array.isArray(blRes.value)) {
      state.allianceShared.blacklist = blRes.value;
      recomputeSpyResultsWithBlacklist();
      changed = true;
    }
    if (linksRes.status === 'fulfilled' && Array.isArray(linksRes.value)) {
      state.allianceShared.sharedLinks = linksRes.value;
      changed = true;
    }
    if (boardRes.status === 'fulfilled' && Array.isArray(boardRes.value)) {
      state.allianceShared.honorsBoard = boardRes.value;
      changed = true;
    }
    const activeClan = normalizeTag(state.clanTag || state.intel.warSearchTag);
    if (activeClan) {
      loadAllianceWarPlanForClan(activeClan);
    }
    if (changed) {
      renderIfNotTyping();
    }
  } catch (err) {
    // 静默降级，绝不弹报错
  }
}

async function loadAllianceAuthedData() {
  if (!isCloudSyncConfigured() || !state.cloudSession?.accessToken) {
    resetAllianceAuthedRuntimeState();
    return;
  }
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  try {
    const session = await ensureValidCloudSession();
    if (!session || !isCurrentCloudAuth(authSeq, expectedUserId)) return;
    const [roleRes, likesRes, myHonorRes] = await Promise.allSettled([
      withCloudAuthRetry((s) => fetchMyAdminRole(s, undefined, { propagateAuthError: true })),
      withCloudAuthRetry((s) => fetchMyLikedLinkIds(s, undefined, { propagateAuthError: true })),
      withCloudAuthRetry((s) => fetchMyChiefHonorCard(s, undefined, { propagateAuthError: true }))
    ]);
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;

    let changed = false;
    if (roleRes.status === 'fulfilled' && roleRes.value) {
      state.allianceShared.adminRole = roleRes.value;
      changed = true;
      if (roleRes.value.isOwner) {
        state.allianceShared.adminsLoading = true;
        withCloudAuthRetry((s) => fetchAllianceAdmins(s))
          .then((list) => {
            if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
            state.allianceShared.admins = Array.isArray(list) ? list : [];
            state.allianceShared.adminsLoading = false;
            renderIfNotTyping();
          })
          .catch(() => {
            if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
            state.allianceShared.adminsLoading = false;
          });
      } else {
        state.allianceShared.admins = [];
        state.allianceShared.adminsLoading = false;
      }
    }
    if (likesRes.status === 'fulfilled' && Array.isArray(likesRes.value)) {
      state.allianceShared.likedLinkIds = likesRes.value;
      changed = true;
    }
    if (myHonorRes.status === 'fulfilled') {
      state.allianceShared.myHonorCard = myHonorRes.value || null;
      changed = true;
    }
    if (changed) {
      renderIfNotTyping();
    }
  } catch (err) {
    // 静默降级
  }
}

function applyUrlHashRoute(rawHash = window.location.hash) {
  const hash = String(rawHash || '').replace(/^#/, '').trim();
  if (!hash) return false;

  const params = new URLSearchParams(hash.includes('=') ? hash : '');
  const tabParam = String(params.get('tab') || '').trim().toLowerCase();
  const clanParam = String(params.get('clan') || '').trim();
  let matched = false;

  if (tabParam) {
    if (tabParam === 'layouts') {
      state.activeTab = 'layouts';
      matched = true;
    } else if (tabParam === 'armies') {
      state.activeTab = 'armies';
      matched = true;
    } else if (tabParam === 'calc' || tabParam === 'calculator') {
      state.activeTab = 'calculator';
      matched = true;
    } else if (tabParam === 'clan') {
      state.activeTab = 'clan';
      matched = true;
    } else if (tabParam === 'village') {
      state.activeTab = 'village';
      state.villageSubTab = 'profile';
      matched = true;
    } else if (tabParam === 'honors') {
      state.activeTab = 'village';
      state.villageSubTab = 'honors';
      matched = true;
    } else if (tabParam === 'vault') {
      state.activeTab = 'village';
      state.villageSubTab = 'vault';
      matched = true;
    } else if (tabParam === 'upgrade') {
      state.activeTab = 'village';
      state.villageSubTab = 'upgrade';
      matched = true;
    }
  }

  if (clanParam) {
    const rawClanBody = clanParam.replace(/^#/, '').trim().toUpperCase();
    const isValidClanHash = /^[0-9A-Z]{4,14}$/.test(rawClanBody);
    const normClan = isValidClanHash ? normalizeTag(rawClanBody) : '';
    if (normClan) {
      switchActiveClan(normClan, { persist: false });
      if (!tabParam) {
        state.activeTab = 'clan';
        state.clanSubTab = 'members';
        state.clanMemberTab = 'donations';
      }
      matched = true;
    }
  }

  return matched;
}

function openNewsModal() {
  state.openArmyModalId = null;
  state.aiAdvisor.open = false;
  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  body.classList.remove('modal-panel-army', 'modal-panel-poster', 'modal-panel-advisor');
  body.classList.add('modal-panel-wide', 'modal-panel-news');

  const allItems = state.officialNews;
  const recurringEvents = getRecurringGameEvents();
  const specialEvents = filterLiveSpecialEvents(state.officialActiveEvents);
  const activeRecurring = recurringEvents.filter((ev) => ev.status === 'active');

  const tagOptions = [
    { id: 'all', label: '全部动态' },
    { id: 'events', label: `🔥 活动日历${activeRecurring.length ? `(${activeRecurring.length})` : ''}` },
    { id: '版本更新', label: '版本更新' },
    { id: '官方活动', label: '官方活动' },
    { id: '官方视频', label: '官方视频' },
    { id: '官方公告', label: '官方公告' }
  ];

  const isEventsTab = state.newsFilterTag === 'events';
  const filtered = isEventsTab
    ? []
    : state.newsFilterTag === 'all'
      ? allItems
      : allItems.filter((n) => n.tag === state.newsFilterTag);

  const totalPages = Math.max(1, Math.ceil(filtered.length / NEWS_PER_PAGE));
  if (state.newsPage > totalPages) state.newsPage = totalPages;
  if (state.newsPage < 1) state.newsPage = 1;
  const start = (state.newsPage - 1) * NEWS_PER_PAGE;
  const visible = filtered.slice(start, start + NEWS_PER_PAGE);

  const headerCountText = isEventsTab
    ? `${activeRecurring.length} 项进行中 · ${recurringEvents.length + specialEvents.length} 项日程`
    : `共 ${filtered.length} 条`;

  const liveStripHtml =
    !isEventsTab && state.newsFilterTag === 'all' && state.newsPage === 1 && activeRecurring.length > 0
      ? `<button type="button" class="neu-card-sm events-banner-btn" data-news-tag="events">
           <div class="events-banner-left">
             <span class="pill pill-emerald">进行中</span>
             <span class="events-banner-text">${escapeHtml(
               activeRecurring.map((e) => `${e.title}（${e.countdownLabel}）`).join(' · ')
             )}</span>
           </div>
           <span class="events-banner-link">查看全部活动 ›</span>
         </button>`
      : '';

  const eventsTabHtml = isEventsTab
    ? `<div class="events-panel-stack">
         <div class="event-section-head">
           <span class="event-section-title">🔥 游戏内周期活动 · 实时倒计时</span>
           <span class="event-section-note">按国际服 UTC 时间自动推算</span>
         </div>
         <div class="event-grid">
           ${recurringEvents
             .map((ev) => {
               const isAct = ev.status === 'active';
               const toneCls =
                 ev.tone === 'gold'
                   ? 'pill-gold'
                   : ev.tone === 'crimson'
                     ? 'pill-crimson'
                     : ev.tone === 'elixir'
                       ? 'pill-elixir'
                       : ev.tone === 'emerald'
                         ? 'pill-emerald'
                         : 'pill-sapphire';
               return `
                 <div class="neu-card-sm event-card ${isAct ? 'is-active' : ''}">
                   <div class="event-card-top">
                     <div class="event-card-title-row">
                       <span class="pill ${isAct ? 'pill-emerald' : 'pill-muted'}">${isAct ? '进行中' : '即将开启'}</span>
                       <strong class="event-card-title">${escapeHtml(ev.title)}</strong>
                     </div>
                     <span class="pill ${toneCls} event-timer-pill">${escapeHtml(ev.countdownLabel)}</span>
                   </div>
                   <p class="event-card-summary">${escapeHtml(ev.summary)}</p>
                 </div>
               `;
             })
             .join('')}
         </div>
         ${
           specialEvents.length > 0
             ? `<div class="event-section-head" style="margin-top:16px">
                  <span class="event-section-title">⚡ 近期官方限时活动（自动同步）</span>
                  <span class="event-section-note">自动提炼近 16 天官方动态</span>
                </div>
                <div class="event-grid">
                  ${specialEvents
                    .map((ev) => {
                      const safeUrl = sanitizeHttpUrl(ev.url) || '';
                      const toneCls = ev.tone === 'emerald' ? 'pill-emerald' : 'pill-elixir';
                      return `
                        <article class="neu-card-sm event-card event-card-special">
                          <div class="event-card-top">
                            <div class="event-card-title-row">
                              <span class="pill ${toneCls}">${escapeHtml(ev.tag || '限时活动')}</span>
                              <strong class="event-card-title">${escapeHtml(ev.title)}</strong>
                            </div>
                            <span class="pill pill-sapphire event-timer-pill">${escapeHtml(ev.countdownLabel)}</span>
                          </div>
                          ${ev.summary ? `<p class="event-card-summary">${escapeHtml(ev.summary)}</p>` : ''}
                          ${
                            safeUrl
                              ? `<a class="event-card-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener">查看官方原文 ↗</a>`
                              : ''
                          }
                        </article>
                      `;
                    })
                    .join('')}
                </div>`
             : ''
         }
       </div>`
    : '';

  body.innerHTML = `
    <div class="news-modal-header">
      <div class="news-modal-head-row">
        <div style="min-width:0">
          <span class="pill pill-sapphire">官方动态 · 活动与中文精读</span>
          <span style="font-size:11.5px;color:var(--text-muted);margin-left:6px">${escapeHtml(headerCountText)}</span>
        </div>
        <button type="button" class="neu-pill-btn" id="btnCloseModal" style="padding:6px 14px;flex-shrink:0">关闭</button>
      </div>

      <div class="chip-strip-scroll news-modal-tabs">
        ${tagOptions
          .map(
            (t) => `<button type="button" class="chip ${state.newsFilterTag === t.id ? (t.id === 'events' ? 'active-gold' : 'active-sapphire') : ''}" data-news-tag="${escapeHtml(t.id)}">${escapeHtml(t.label)}</button>`
          )
          .join('')}
      </div>
    </div>

    <div class="news-modal-scroll">
      ${
        isEventsTab
          ? eventsTabHtml
          : `${liveStripHtml}${
              visible.length === 0
                ? '<div class="empty-box news-empty-box"><div class="empty-title">该分类暂无公告</div></div>'
                : `<div class="news-grid">
                     ${visible
                       .map((n) => {
                         const displayTitle = String(n.aiTitleZh || n.titleZh || n.titleEn || n.title || '').trim();
                         const rawTitleEn = String(n.titleEn || '').trim();
                         const showOriginalEn = Boolean(rawTitleEn && rawTitleEn !== displayTitle);
                         const impactTag = String(n.aiImpactTag || '').trim();
                         const impactToneCls =
                           impactTag === '增强削弱'
                             ? 'pill-crimson'
                             : impactTag === '白嫖福利'
                               ? 'pill-emerald'
                               : impactTag === '版本前瞻'
                                 ? 'pill-elixir'
                                 : 'pill-sapphire';
                         const bullets = Array.isArray(n.aiBullets)
                           ? n.aiBullets.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 3)
                           : [];
                         const safeUrl = sanitizeHttpUrl(n.url) || '#';

                         return `
                         <article class="neu-card-sm news-card">
                           <a class="news-cover-wrap" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener">
                             <img class="news-thumb" src="${escapeHtml(n.thumbnail || './assets/layouts/war-grid.png')}" alt="${escapeHtml(displayTitle)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='./assets/layouts/war-grid.png';" />
                             <div class="news-cover-badges">
                               <span class="glass-badge">${escapeHtml(n.tag || '官方公告')}</span>
                               <span class="glass-badge">${escapeHtml(n.publishDate || '')}</span>
                             </div>
                           </a>
                           <div class="news-body">
                             ${
                               impactTag
                                 ? `<div class="news-ai-tags">
                                      <span class="pill ${impactToneCls} news-impact-pill">${escapeHtml(impactTag)}</span>
                                      ${bullets.length > 0 ? '<span class="news-ai-mark">AI 省流精读</span>' : ''}
                                    </div>`
                                 : ''
                             }
                             <a class="news-title" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener">${escapeHtml(displayTitle)}</a>
                             ${
                               bullets.length > 0
                                 ? `<ul class="news-ai-bullets">
                                      ${bullets
                                        .map(
                                          (b, idx) => `<li><span class="news-ai-bullet-idx">${idx + 1}</span><span>${escapeHtml(b)}</span></li>`
                                        )
                                        .join('')}
                                    </ul>`
                                 : n.summaryZh
                                   ? `<div class="news-summary">${escapeHtml(n.summaryZh)}</div>`
                                   : ''
                             }
                             ${
                               showOriginalEn
                                 ? `<details class="news-en-details">
                                      <summary class="news-en-summary">查看英文原文</summary>
                                      <div class="news-en-text">${escapeHtml(rawTitleEn)}</div>
                                    </details>`
                                 : ''
                             }
                             <a class="news-foot" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener">
                               <span>点击直达官方原文</span>
                               <span>↗</span>
                             </a>
                           </div>
                         </article>
                       `;
                       })
                       .join('')}
                   </div>`
            }`
      }
    </div>

    ${
      !isEventsTab && totalPages > 1
        ? `<div class="news-modal-footer">
             <button type="button" class="page-btn" data-news-page="${state.newsPage - 1}" ${state.newsPage <= 1 ? 'disabled' : ''}>上一页</button>
             <span style="font-size:12.5px;font-weight:700;color:var(--text-soft)">第 ${state.newsPage} / ${totalPages} 页</span>
             <button type="button" class="page-btn" data-news-page="${state.newsPage + 1}" ${state.newsPage >= totalPages ? 'disabled' : ''}>下一页</button>
           </div>`
        : ''
    }
  `;
  modal.classList.remove('hidden');
  const scroller = body.querySelector('.news-modal-scroll');
  if (scroller) scroller.scrollTop = 0;
  document.body.style.overflow = 'hidden';
}

function renderChrome() {
  const desktopNav = document.getElementById('desktopNav');
  const mobileNav = document.getElementById('mobileNav');
  const currentNav = NAV_ITEMS.find((n) => n.id === state.activeTab) || NAV_ITEMS[0];

  if (!desktopNav.dataset.mounted) {
    desktopNav.innerHTML = NAV_ITEMS.map(
      (item) => `
      <button type="button" class="nav-item" data-nav="${item.id}">
        ${item.icon}
        <span>${escapeHtml(item.label)}</span>
      </button>
    `
    ).join('');
    desktopNav.dataset.mounted = '1';
  }

  if (!mobileNav.dataset.mounted) {
    mobileNav.innerHTML = NAV_ITEMS.map(
      (item) => `
      <button type="button" class="dock-btn" data-nav="${item.id}">
        ${item.icon}
        <span>${escapeHtml(item.shortLabel || item.label)}</span>
      </button>
    `
    ).join('');
    mobileNav.dataset.mounted = '1';
  }

  desktopNav.querySelectorAll('[data-nav]').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === state.activeTab);
  });
  mobileNav.querySelectorAll('[data-nav]').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === state.activeTab);
  });

  document.getElementById('pageHeading').textContent = currentNav.heading;
  document.getElementById('pageSub').textContent = currentNav.sub;

  const safeTh = toSafeInt(state.profile.townHall, 1, 19, 19);
  const missingEquipCount = state.profile.missingItems.length;
  const missingDefCount = state.profile.missingDefenses.length;
  const topBadgeEl = document.getElementById('topProfileBadge');
  if (topBadgeEl) topBadgeEl.textContent = String(safeTh);
  const quickVillageBtn = document.getElementById('btnQuickVillage');
  if (quickVillageBtn) {
    const fullTitle = `我的村庄 · TH${safeTh} · 缺${missingEquipCount}装/${missingDefCount}防`;
    quickVillageBtn.title = fullTitle;
    quickVillageBtn.setAttribute('aria-label', fullTitle);
  }
  const topDot = document.getElementById('topProfileDot');
  if (topDot) {
    topDot.classList.toggle('is-warn', missingEquipCount > 0 || missingDefCount > 0);
  }

  const railSummary = document.getElementById('railProfileSummary');
  if (railSummary) {
    railSummary.innerHTML = `
      <div class="rail-profile-title">
        <span>当前村庄画像</span>
        <span class="pill pill-gold">TH${escapeHtml(safeTh)}</span>
      </div>
      <div>已排除缺失装备/条件：<strong>${escapeHtml(missingEquipCount)}</strong> 项</div>
      <div>未建/未合并防御：<strong>${escapeHtml(missingDefCount)}</strong> 类</div>
      ${state.clanTag ? `<div style="margin-top:4px">绑定部落：<strong>${escapeHtml(state.clanTag)}</strong></div>` : ''}
      <div style="margin-top:8px;font-size:11.5px;color:var(--text-muted)">
        数据源：${escapeHtml(state.syncMeta.source)}
      </div>
    `;
  }
}

function getFilteredLayouts() {
  const f = state.layoutFilter;
  const kw = f.keyword.trim().toLowerCase();
  const missingDefSet = new Set(state.profile.missingDefenses);

  return state.layouts.filter((item) => {
    if (f.village !== 'all' && item.village !== f.village) return false;
    if (f.townHall !== 'all' && Number(item.townHall) !== Number(f.townHall)) return false;
    if (f.category !== 'all' && item.category !== f.category) return false;
    if (f.matchMyDefenses && missingDefSet.size > 0) {
      const reqs = item.requiredDefenses || [];
      if (reqs.some((d) => missingDefSet.has(d))) return false;
    }
    if (kw) {
      const hay = `${item.title} ${item.author} ${(item.tags || []).join(' ')} ${item.description}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function buildPageNumbers(current, total) {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = new Set([1, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('...');
    out.push(sorted[i]);
  }
  return out;
}

function renderAllianceSharedPoolBlock(kind = 'layout') {
  const isArmy = kind === 'army';
  const allKindItems = (state.allianceShared.sharedLinks || []).filter((item) => item && item.kind === kind);
  const thFilter = isArmy ? state.armyFilter.townHall : state.layoutFilter.townHall;
  const kw = isArmy ? '' : String(state.layoutFilter.keyword || '').trim().toLowerCase();

  const list = allKindItems.filter((item) => {
    if (thFilter !== 'all' && Number(item.townHall) !== Number(thFilter)) return false;
    if (kw) {
      const hay = `${item.title} ${item.note} ${item.authorName} ${item.authorClan}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const likedSet = new Set(state.allianceShared.likedLinkIds || []);
  const currentUserId = state.cloudSession?.user?.id || '';
  const isAdmin = Boolean(state.allianceShared.adminRole?.isAdmin);

  const metaBar = `
    <div class="result-meta-bar">
      <span>🔥 兄弟盟内部精选 · 共 ${list.length} 套${isArmy ? '配兵' : '阵型'}投稿</span>
      <button type="button" class="neu-pill-btn reset-filter-btn" id="btnGoVaultToShare">去私藏投稿 ›</button>
    </div>
  `;

  if (list.length === 0) {
    return `${metaBar}<div class="neu-card empty-box">
      <div class="empty-title">兄弟盟精选池暂无匹配${isArmy ? '配兵' : '阵型'}</div>
      <div style="margin-bottom:14px">在「我的 → 私藏备份」保存游戏分享链接后，点一下「分享给兄弟盟」即可成为首位投稿人。</div>
      <button type="button" class="neu-btn neu-btn-gold" id="btnGoVaultToShare">去私藏备份投稿</button>
    </div>`;
  }

  return `${metaBar}<div class="grid-cards">
    ${list
      .map((item) => {
        const safeUrl = sanitizeClashShareUrl(item.url);
        const safeTh = toSafeInt(item.townHall, 1, 19, 19);
        const safePrefix = VILLAGE_PREFIX[item.village] || 'TH';
        const authorLine = item.authorClan
          ? `${item.authorClan} · ${item.authorName || '兄弟盟首领'}`
          : item.authorName || '兄弟盟首领';
        const isLiked = likedSet.has(item.id);
        const isLiking = Boolean(state.allianceShared.likingIds[item.id]);
        const canDelete = Boolean((currentUserId && item.userId && currentUserId === item.userId) || isAdmin);
        const likesNum = toSafeInt(item.likesCount, 0, 999999, 0);
        const dateText = item.createdAt ? String(item.createdAt).slice(0, 10) : '';

        return `
          <article class="neu-card shared-pool-card">
            <div class="shared-pool-head">
              <div class="shared-pool-badges">
                <span class="pill pill-gold">${escapeHtml(safePrefix)}${escapeHtml(safeTh)}</span>
                <span class="pill ${isArmy ? 'pill-elixir' : 'pill-sapphire'}">${isArmy ? '兄弟盟配兵' : '兄弟盟阵型'}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                ${dateText ? `<span class="shared-pool-date">${escapeHtml(dateText)}</span>` : ''}
                ${
                  canDelete
                    ? `<button type="button" class="icon-circle-btn sm tone-crimson" data-del-shared-link="${escapeHtml(item.id)}" title="删除此投稿" aria-label="删除此投稿">${uiIcon('trash', 12)}</button>`
                    : ''
                }
              </div>
            </div>

            <h3 class="card-title shared-pool-title">${escapeHtml(item.title)}</h3>

            <div class="shared-pool-author">
              ${uiIcon('castle', 12)}
              <span>${escapeHtml(authorLine)}</span>
            </div>

            ${item.note ? `<p class="shared-pool-note">${escapeHtml(item.note)}</p>` : ''}

            <div class="card-actions shared-pool-actions">
              ${
                safeUrl
                  ? `<a class="neu-btn ${isArmy ? 'neu-btn-elixir' : 'neu-btn-gold'} primary-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener" data-direct-launch="${escapeHtml(safeUrl)}">
                       直达游戏导入
                     </a>
                     <button type="button" class="neu-btn icon-btn" title="复制链接" aria-label="复制链接" data-copy-url="${escapeHtml(safeUrl)}">
                       <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                     </button>`
                  : `<span class="pill pill-crimson shared-invalid-pill">非官方链接已拦截</span>`
              }
              <button type="button" class="neu-btn shared-like-btn ${isLiked ? 'is-liked' : ''}" data-toggle-shared-like="${escapeHtml(item.id)}" ${isLiking ? 'disabled' : ''} title="${isLiked ? '取消点赞' : '点赞支持'}" aria-label="点赞">
                <span aria-hidden="true">${isLiked ? '❤️' : '🤍'}</span>
                <span class="shared-like-count">${escapeHtml(likesNum)}</span>
              </button>
            </div>
          </article>
        `;
      })
      .join('')}
  </div>`;
}

function renderLayoutCardsBlock() {
  const f = state.layoutFilter;
  if (f.source === 'alliance') {
    return renderAllianceSharedPoolBlock('layout');
  }
  const list = getFilteredLayouts();
  const totalPages = Math.max(1, Math.ceil(list.length / LAYOUTS_PER_PAGE));
  if (state.layoutPage > totalPages) state.layoutPage = totalPages;
  if (state.layoutPage < 1) state.layoutPage = 1;

  const favSet = new Set(state.favoriteIds);
  const missingDefSet = new Set(state.profile.missingDefenses);
  const hasFilter =
    f.village !== 'all' ||
    f.townHall !== 'all' ||
    f.category !== 'all' ||
    f.keyword.trim() !== '' ||
    f.matchMyDefenses;

  const metaBar = `
    <div class="result-meta-bar">
      <span>共 ${list.length} 套阵型 · 第 ${state.layoutPage}/${totalPages} 页</span>
      ${hasFilter ? '<button type="button" class="neu-pill-btn reset-filter-btn" id="btnResetLayoutFilters">重置筛选</button>' : ''}
    </div>
  `;

  if (list.length === 0) {
    return `${metaBar}<div class="neu-card empty-box">
      <div class="empty-title">暂无匹配的国际服阵型</div>
      <div style="margin-bottom:14px">可以放宽大本等级或清除关键词，也支持在「私藏链接」保存自己找到的神阵。</div>
      ${hasFilter ? '<button type="button" class="neu-btn neu-btn-sapphire" id="btnResetLayoutFilters">一键重置全部筛选</button>' : ''}
    </div>`;
  }

  const startIdx = (state.layoutPage - 1) * LAYOUTS_PER_PAGE;
  const visibleList = list.slice(startIdx, startIdx + LAYOUTS_PER_PAGE);
  const pageButtons = buildPageNumbers(state.layoutPage, totalPages);

  return `${metaBar}<div class="grid-cards">
    ${visibleList
      .map((item) => {
        const isFav = favSet.has(item.id);
        const missingHit = (item.requiredDefenses || []).filter((d) => missingDefSet.has(d));
        return `
          <article class="neu-card layout-card">
            <div class="layout-thumb-box" data-preview-layout="${escapeHtml(item.id)}">
              <img class="layout-thumb" src="${escapeHtml(item.previewImage)}" alt="${escapeHtml(item.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='./assets/layouts/war-grid.png';" />
              <div class="thumb-overlay-top">
                <span class="glass-badge glass-badge-gold">${escapeHtml(VILLAGE_PREFIX[item.village] || 'TH')}${escapeHtml(item.townHall)} · ${escapeHtml(CATEGORY_LABEL[item.category] || '精选')}</span>
                <span class="glass-badge">${item.source === 'live' ? '真机实拍' : '精选'}</span>
              </div>
            </div>
            <div class="card-content">
              <h3 class="card-title">${escapeHtml(item.title)}</h3>
              <p class="card-desc">${escapeHtml(item.description)}</p>
              <div class="tag-list">
                ${
                  missingHit.length > 0
                    ? `<span class="pill pill-crimson">你缺少：${missingHit.map((k) => escapeHtml(DEFENSE_LABEL_MAP[k] || k)).join(' / ')}</span>`
                    : `<span class="pill pill-emerald">当前防御可直接导入</span>`
                }
                ${(item.tags || []).slice(0, 3).map((t) => `<span class="pill pill-muted">#${escapeHtml(t)}</span>`).join('')}
              </div>
              <div class="card-actions">
                <a class="neu-btn neu-btn-gold primary-link" href="${escapeHtml(item.copyUrl)}" target="_blank" rel="noopener" data-direct-launch="${escapeHtml(item.copyUrl)}">
                  直达游戏导入
                </a>
                <button type="button" class="neu-btn icon-btn" title="复制链接" data-copy-url="${escapeHtml(item.copyUrl)}">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
                <button type="button" class="neu-btn icon-btn ${isFav ? 'fav-on' : ''}" title="收藏" data-toggle-fav="${escapeHtml(item.id)}">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('')}
  </div>${
    totalPages > 1
      ? `<div class="neu-card pagination-bar" id="layoutPagination">
           <button type="button" class="page-btn" data-layout-page="${state.layoutPage - 1}" ${state.layoutPage <= 1 ? 'disabled' : ''}>上一页</button>
           <div class="page-nums">
             ${pageButtons
               .map((p) =>
                 p === '...'
                   ? '<span style="color:var(--text-muted);padding:0 4px">…</span>'
                   : `<button type="button" class="page-btn ${p === state.layoutPage ? 'active' : ''}" data-layout-page="${p}">${p}</button>`
               )
               .join('')}
           </div>
           <button type="button" class="page-btn" data-layout-page="${state.layoutPage + 1}" ${state.layoutPage >= totalPages ? 'disabled' : ''}>下一页</button>
         </div>`
      : ''
  }`;
}

function renderLayoutsView() {
  const f = state.layoutFilter;
  const thOptions =
    f.village === 'builder' || f.village === 'capital'
      ? ['all', 10, 9, 8, 7]
      : ['all', 19, 18, 17, 16, 15, 14, 13, 12];
  const missingDefSet = new Set(state.profile.missingDefenses);
  const latestNews = state.officialNews[0] || null;
  const allianceLayoutCount = (state.allianceShared.sharedLinks || []).filter((x) => x && x.kind === 'layout').length;

  return `
    ${
      state.isWeChatBrowser && !state.dismissWxBanner
        ? `<div class="wx-tip-banner">
             <span>检测到微信内打开：点右上角 <strong>···</strong> 选「在默认浏览器打开」，即可一键直达游戏导入。</span>
             <button type="button" class="neu-pill-btn" id="btnDismissWx" style="padding:3px 10px;font-size:11.5px;flex-shrink:0">知道了</button>
           </div>`
        : ''
    }

    ${
      latestNews
        ? `<div class="neu-card-sm news-ticker" id="btnOpenNewsModal">
             <div class="news-ticker-left">
               <span class="pill pill-${escapeHtml(latestNews.tone || 'sapphire')}" style="flex-shrink:0">${escapeHtml(latestNews.aiImpactTag || latestNews.tag || '官方动态')}</span>
               <span class="news-ticker-title">${escapeHtml(latestNews.aiTitleZh || latestNews.titleZh || latestNews.titleEn || latestNews.title)}</span>
             </div>
             <span style="font-size:12px;font-weight:700;color:var(--sapphire);flex-shrink:0">全部(${state.officialNews.length}) ›</span>
           </div>`
        : ''
    }

    <div class="neu-card filter-shell">
      <div class="search-toolbar">
        <div class="neu-inset search-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
          <input class="search-input" id="layoutSearchInput" placeholder="搜大本、流派克制（如 防电靴 / 冲杯）" value="${escapeHtml(f.keyword)}" />
        </div>
        <button type="button" class="neu-pill-btn filter-toggle-btn ${f.matchMyDefenses ? 'active-danger' : ''}" id="btnToggleDefenseMatch">
          ${f.matchMyDefenses ? '✓ 仅看能抄' : `排雷(${missingDefSet.size})`}
        </button>
      </div>

      <div class="chip-strip-scroll">
        <button type="button" class="chip chip-alliance-featured ${f.source === 'alliance' ? 'active-gold' : ''}" data-layout-source="${f.source === 'alliance' ? 'all' : 'alliance'}">🔥 兄弟盟精选 <span class="chip-count-badge">${escapeHtml(allianceLayoutCount)}</span></button>
        ${thOptions
          .map(
            (th) => `<button type="button" class="chip ${String(f.townHall) === String(th) ? 'active-gold' : ''}" data-layout-th="${th}">${th === 'all' ? '全部等级' : th + '本'}</button>`
          )
          .join('')}
      </div>

      ${
        f.source === 'alliance'
          ? ''
          : `<div class="chip-strip-scroll">
               ${CATEGORY_OPTIONS.map(
                 (c) => `<button type="button" class="chip ${f.category === c.key ? 'active-elixir' : ''}" data-layout-cat="${c.key}">${c.label}</button>`
               ).join('')}
               ${VILLAGE_OPTIONS.filter((v) => v.key !== 'all').map(
                 (v) => `<button type="button" class="chip ${f.village === v.key ? 'active-sapphire' : ''}" data-layout-village="${f.village === v.key ? 'all' : v.key}">${v.label}</button>`
               ).join('')}
             </div>`
      }
    </div>

    <div id="layoutGridWrap">${renderLayoutCardsBlock()}</div>
  `;
}

function isHotArmy(army) {
  return Boolean(
    army &&
      (army.stats?.percentage != null ||
        String(army.author || army.creator || '').includes('War Report'))
  );
}

function getHotArmiesSorted() {
  return state.armies
    .filter((a) => isHotArmy(a))
    .sort((a, b) => {
      const pa = Number(a.stats?.percentage) || 0;
      const pb = Number(b.stats?.percentage) || 0;
      if (pb !== pa) return pb - pa;
      return (Number(b.stats?.averageStars) || 0) - (Number(a.stats?.averageStars) || 0);
    });
}

function getHotRankMap() {
  return new Map(getHotArmiesSorted().map((a, i) => [a.id, i + 1]));
}

function getArmyAffectedBalances(army) {
  const affectedList = [];
  const seen = new Set();
  const pushUnique = (name, bal) => {
    if (!name || !bal || seen.has(name)) return;
    seen.add(name);
    affectedList.push({ name, ...bal });
  };
  for (const u of army.troops || []) {
    const b = state.troopBalanceMap[u.name];
    if (b) pushUnique(u.name, b);
  }
  const loadoutEquipNames = new Set(
    (army.heroLoadout || []).flatMap((h) => (h.equipments || []).map((eq) => eq.name))
  );
  const hintStr = `${army.heroesHint || ''} ${army.title || ''}`;
  for (const [eqName, b] of Object.entries(state.equipmentBalanceMap || {})) {
    const shortKey = eqName === '冰冻之箭' ? '冰箭' : eqName;
    if (loadoutEquipNames.has(eqName) || hintStr.includes(eqName) || hintStr.includes(shortKey)) {
      pushUnique(eqName, b);
    }
  }
  return affectedList;
}

function renderUnitSlotHtml({ name, count, icon, kind = 'troop', bal = null, fullLabel = false }) {
  const isSpell = kind === 'spell';
  const isSiege = kind === 'siege';
  const boxCls = isSpell ? ' spell-box' : isSiege ? ' siege-box' : '';
  const resolvedIcon = icon || (isSpell ? getSpellIcon(name) : getTroopIcon(name));
  const rawName = String(name || '');
  const shortLabel = isSiege
    ? fullLabel
      ? rawName
      : rawName.split(/[（(\/]/)[0].trim().replace(/^攻城/, '')
    : isSpell
      ? fullLabel
        ? rawName
        : rawName.replace(/法术$/, '')
      : fullLabel
        ? rawName
        : rawName.replace(/^超级/, '超').replace(/法术$/, '');
  const balDot = bal
    ? `<span class="unit-bal-dot ${bal.status}" title="${escapeHtml(bal.detail || '')}">${fullLabel ? (bal.status === 'buff' ? '↑增强' : '↓削弱') : bal.status === 'buff' ? '↑' : '↓'}</span>`
    : '';
  const qtyText = isSiege && (count === undefined || count === null || count === '') ? '攻城' : `×${escapeHtml(count)}`;
  const titleAttr = `${rawName}${isSiege && (count === undefined || count === null || count === '') ? '' : ` ×${count}`}${bal ? ` (${bal.status === 'buff' ? '增强' : '削弱'}: ${bal.detail || ''})` : ''}`;
  const fallbackChars = (shortLabel || rawName || '?').slice(0, 3);

  return `
    <div class="unit-slot" title="${escapeHtml(titleAttr)}">
      <div class="unit-portrait-box${boxCls}">
        ${
          resolvedIcon
            ? `<img class="unit-portrait" src="${escapeHtml(resolvedIcon)}" alt="${escapeHtml(rawName)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" /><span class="unit-fallback-text" style="display:none">${escapeHtml(fallbackChars)}</span>`
            : `<span class="unit-fallback-text">${escapeHtml(fallbackChars)}</span>`
        }
        ${balDot}
        <span class="unit-qty-badge">${qtyText}</span>
      </div>
      <span class="unit-slot-name">${escapeHtml(shortLabel || rawName)}</span>
    </div>
  `;
}

function formatHeroShortWithMode(hero) {
  const baseName = String(hero?.heroName || hero?.heroFullName || '').trim();
  const mode = String(hero?.mode || '').trim();
  if (!mode) return baseName;
  const modeShort = mode.startsWith('空') ? '空' : mode.startsWith('地') ? '地' : mode;
  return `${baseName}·${modeShort}`;
}

function renderArmyHeroMiniStrip(army, missingSet) {
  const loadout = Array.isArray(army.heroLoadout) ? army.heroLoadout : [];
  if (loadout.length > 0) {
    const shown = loadout.slice(0, 4);
    return `
      <div class="army-hero-strip" style="grid-template-columns:repeat(${shown.length}, minmax(0, 1fr))">
        ${shown
          .map((h) => {
            const label = formatHeroShortWithMode(h);
            const petText = h.petName ? String(h.petName) : '自选';
            const heroHasMissing = (h.equipments || []).some((eq) => eq.key && missingSet.has(eq.key));
            const fallbackChar = (h.heroName || h.heroFullName || '王').slice(0, 1);
            return `
              <div class="army-hero-mini${heroHasMissing ? ' has-missing' : ''}" title="${escapeHtml(h.heroFullName || h.heroName || '')}${h.mode ? `(${escapeHtml(h.mode)})` : ''} · 战宠：${escapeHtml(h.petName || '自选战宠')}">
                <div class="army-hero-mini-avatar">
                  ${
                    h.heroIcon
                      ? `<img src="${escapeHtml(h.heroIcon)}" alt="${escapeHtml(h.heroName || '')}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><span class="army-hero-mini-fb" style="display:none">${escapeHtml(fallbackChar)}</span>`
                      : `<span class="army-hero-mini-fb">${escapeHtml(fallbackChar)}</span>`
                  }
                </div>
                <div class="army-hero-mini-text">
                  <span class="army-hero-mini-name">${escapeHtml(label)}</span>
                  <span class="army-hero-mini-pet">${escapeHtml(petText)}</span>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }
  if (army.heroesHint) {
    return `
      <div class="army-hero-strip-fallback" title="${escapeHtml(army.heroesHint)}">
        <span class="army-hero-strip-tag">英雄</span>
        <span class="army-hero-strip-hint">${escapeHtml(army.heroesHint)}</span>
      </div>
    `;
  }
  return '';
}

function renderEquipmentMetaBoard() {
  const eqMeta = state.globalMeta?.equipmentMeta;
  if (!eqMeta || !Array.isArray(eqMeta.heroes) || eqMeta.heroes.length === 0) {
    return `
      <div class="neu-card empty-box">
        <div class="empty-title">全服装备与战宠胜率数据暂未就绪</div>
        <div>正在同步传奇杯实战大数据，请稍后刷新或先查看热门配兵榜。</div>
      </div>
    `;
  }

  const ui = state.equipMetaUi || { heroId: 2, sortBy: 'usage', onlyReady: false };
  const heroes = eqMeta.heroes;
  const selectedHero =
    heroes.find((h) => Number(h.heroId) === Number(ui.heroId)) || heroes[0];
  const officialPlayer = getCurrentOfficialPlayer();
  const officialEquipList = Array.isArray(officialPlayer?.equipment)
    ? officialPlayer.equipment
    : Array.isArray(officialPlayer?.heroEquipment)
      ? officialPlayer.heroEquipment
      : [];
  const hasProfileSignal =
    Boolean(state.profile?.importedAt) ||
    (Array.isArray(state.profile?.missingItems) && state.profile.missingItems.length > 0) ||
    (Array.isArray(state.profile?.readyEpics) && state.profile.readyEpics.length > 0) ||
    (Array.isArray(state.profile?.unknownNewEquipments) && state.profile.unknownNewEquipments.length > 0) ||
    officialEquipList.length > 0;

  const sortedCombos = sortHeroCombos(
    selectedHero?.combos || [],
    ui.sortBy,
    Number(selectedHero?.totalAttacks) || 0
  );
  const annotatedCombos = sortedCombos.map((combo) => ({
    combo,
    ownership: evaluateComboOwnership(combo, state.profile, officialPlayer)
  }));
  const visibleCombos =
    hasProfileSignal && ui.onlyReady
      ? annotatedCombos.filter((item) => item.ownership.status === 'ready')
      : annotatedCombos;

  const pets = Array.isArray(selectedHero?.pets) ? selectedHero.pets : [];

  return `
    <div class="equip-meta-shell">
      <div class="neu-card equip-meta-summary-bar">
        <span class="pill pill-gold">🏆 传奇杯大数据 · ${escapeHtml(eqMeta.date || '最新')}</span>
        <span class="pill pill-sapphire">总场次 ${escapeHtml(Number(eqMeta.totalAttacks || 0).toLocaleString())}</span>
        <span class="pill pill-elixir">玩家 ${escapeHtml(Number(eqMeta.totalPlayers || 0).toLocaleString())}</span>
        <span class="pill pill-emerald">大盘均三星 ${escapeHtml(eqMeta.overallThreeStarRate)}%</span>
        <span class="pill pill-muted">均摧毁 ${escapeHtml(eqMeta.overallAvgDestruction)}%</span>
      </div>

      <div class="neu-card panel-card">
        <div class="equip-meta-hero-strip" role="tablist" aria-label="选择英雄查看装备胜率">
          ${heroes
            .map((h) => {
              const active = Number(h.heroId) === Number(selectedHero.heroId);
              const heroName = h.heroName || h.heroFullName || '英雄';
              return `
                <button type="button" class="equip-meta-hero-btn ${active ? 'is-active' : ''}" data-equip-meta-hero="${escapeHtml(h.heroId)}" aria-selected="${active ? 'true' : 'false'}">
                  <span class="equip-meta-hero-avatar">
                    ${
                      h.heroIcon
                        ? `<img src="${escapeHtml(h.heroIcon)}" alt="${escapeHtml(heroName)}" loading="lazy" />`
                        : `<span>${escapeHtml(heroName.slice(0, 1))}</span>`
                    }
                  </span>
                  <span class="equip-meta-hero-name">${escapeHtml(heroName)}</span>
                  <span class="equip-meta-hero-rate">出场 ${escapeHtml(h.usageRate)}%</span>
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="equip-meta-toolbar">
          <div class="neu-inset seg-switch seg-grid-2" role="tablist" aria-label="装备组合排序">
            <button type="button" class="seg-btn ${ui.sortBy !== 'threeStar' ? 'active' : ''}" data-equip-meta-sort="usage">最热门</button>
            <button type="button" class="seg-btn ${ui.sortBy === 'threeStar' ? 'active-gold' : ''}" data-equip-meta-sort="threeStar">三星率最高</button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${
              hasProfileSignal
                ? `<button type="button" class="neu-pill-btn ${ui.onlyReady ? 'active' : ''}" id="btnToggleEquipMetaReady" aria-pressed="${ui.onlyReady ? 'true' : 'false'}">${ui.onlyReady ? '✓ 仅看已配齐' : '仅看已配齐'}</button>`
                : ''
            }
            <button type="button" class="neu-pill-btn top-ai-btn" data-open-advisor-preset="equip_priority">✨ 问军师升哪件</button>
          </div>
        </div>

        ${
          visibleCombos.length === 0
            ? `<div class="empty-box" style="padding:24px 12px">
                 <div class="empty-title">当前筛选下暂无已配齐的双技能组合</div>
                 <div style="margin-bottom:10px">关闭「仅看已配齐」即可查看 ${escapeHtml(selectedHero.heroFullName || selectedHero.heroName)} 全部高胜率组合。</div>
                 <button type="button" class="neu-pill-btn" id="btnToggleEquipMetaReady">显示全部组合</button>
               </div>`
            : `<div class="equip-combo-grid">
                 ${visibleCombos
                   .map(({ combo, ownership }, idx) => {
                     const eqs = Array.isArray(combo.equipments) ? combo.equipments : [];
                     const namesText = eqs.map((e) => e?.name || '装备').join(' + ');
                     const statusCls =
                       ownership.status === 'ready'
                         ? 'is-ready'
                         : ownership.status === 'missing'
                           ? 'is-missing'
                           : '';
                     const barPct = Math.min(100, Math.max(2, Number(combo.usageRate) || 0));
                     return `
                       <div class="neu-card-sm equip-combo-card ${statusCls}">
                         <div class="equip-combo-top">
                           <span class="equip-combo-rank">#${idx + 1}</span>
                           <div class="equip-combo-icons">
                             ${eqs
                               .map(
                                 (eq) => `
                                 <span class="equip-combo-icon-box" title="${escapeHtml(eq?.name || '')}">
                                   ${
                                     eq?.icon
                                       ? `<img src="${escapeHtml(eq.icon)}" alt="${escapeHtml(eq?.name || '')}" loading="lazy" />`
                                       : `<span>${escapeHtml(String(eq?.name || '装').slice(0, 2))}</span>`
                                   }
                                 </span>
                               `
                               )
                               .join('')}
                           </div>
                           <div class="equip-combo-names" title="${escapeHtml(namesText)}">${escapeHtml(namesText)}</div>
                           ${
                             ownership.label
                               ? `<span class="pill ${ownership.status === 'ready' ? 'pill-emerald' : 'pill-warn-soft'}">${escapeHtml(ownership.label)}</span>`
                               : ''
                           }
                         </div>
                         <div class="equip-combo-metrics">
                           <div class="equip-combo-winrate">${escapeHtml(combo.threeStarRate)}% <span>三星率</span></div>
                           <div class="equip-combo-substats">均 ${escapeHtml(combo.avgStars)}★ · 摧毁 ${escapeHtml(combo.avgDestruction)}% · ${escapeHtml(Number(combo.attacks || 0).toLocaleString())} 场</div>
                         </div>
                         <div class="equip-combo-bar-wrap">
                           <div class="equip-combo-bar-track" title="使用率 ${escapeHtml(combo.usageRate)}%">
                             <div class="equip-combo-bar-fill" style="width:${barPct}%"></div>
                           </div>
                           <span class="equip-combo-usage-val">使用 ${escapeHtml(combo.usageRate)}%</span>
                         </div>
                       </div>
                     `;
                   })
                   .join('')}
               </div>`
        }

        ${
          pets.length > 0
            ? `<div class="panel-head" style="margin-top:16px">
                 <h4 class="panel-title">热门战宠搭配胜率</h4>
                 <span class="pill pill-muted">${escapeHtml(selectedHero.heroFullName || selectedHero.heroName || '')}</span>
               </div>
               <div class="equip-pet-grid">
                 ${pets
                   .map(
                     (p) => `
                     <div class="neu-card-sm equip-pet-card">
                       <div class="equip-pet-avatar">
                         ${
                           p.icon
                             ? `<img src="${escapeHtml(p.icon)}" alt="${escapeHtml(p.name || '')}" loading="lazy" />`
                             : `<span>${escapeHtml(String(p.name || '宠').slice(0, 1))}</span>`
                         }
                       </div>
                       <div class="equip-pet-name">${escapeHtml(p.name || '战宠')}</div>
                       <div class="equip-pet-win">三星 ${escapeHtml(p.threeStarRate)}%</div>
                       <div class="equip-pet-meta">使用 ${escapeHtml(p.usageRate)}% · 摧毁 ${escapeHtml(p.avgDestruction)}% · ${escapeHtml(Number(p.attacks || 0).toLocaleString())}场</div>
                     </div>
                   `
                   )
                   .join('')}
               </div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderArmiesView() {
  const f = state.armyFilter;
  const missingSet = new Set(state.profile.missingItems);
  const favSet = new Set(state.favoriteIds);
  const thOptions = ['all', 19, 18, 17, 16, 15, 14, 13, 12];

  // 计算所有 War Report 全服热门榜的全局排名（按登场率降序）
  const allHotSorted = getHotArmiesSorted();
  const hotRankMap = new Map(allHotSorted.map((a, i) => [a.id, i + 1]));

  const isEquipMetaMode = f.source === 'equip_meta';
  if (isEquipMetaMode) {
    return `
      <div class="neu-card filter-shell">
        <div class="neu-inset seg-switch army-source-seg" role="tablist" aria-label="配兵来源切换">
          <button type="button" class="seg-btn" data-army-source="all">全部配兵</button>
          <button type="button" class="seg-btn" data-army-source="hot">🔥 热门榜</button>
          <button type="button" class="seg-btn active-gold" data-army-source="equip_meta">🏆 装备胜率</button>
          <button type="button" class="seg-btn" data-army-source="pro">大神/平替</button>
        </div>
      </div>
      ${renderEquipmentMetaBoard()}
    `;
  }

  const scoped = state.armies.filter((a) => {
    if (f.source === 'hot' && !isHotArmy(a)) return false;
    if (f.source === 'pro' && isHotArmy(a)) return false;
    if (f.townHall !== 'all' && Number(a.townHall) !== Number(f.townHall)) return false;
    if (f.style !== 'all' && a.style !== f.style) return false;
    return true;
  });

  if (f.source === 'hot') {
    scoped.sort((a, b) => {
      const pa = Number(a.stats?.percentage) || 0;
      const pb = Number(b.stats?.percentage) || 0;
      if (pb !== pa) return pb - pa;
      return (Number(b.stats?.averageStars) || 0) - (Number(a.stats?.averageStars) || 0);
    });
  }

  const missingInScopeCount = scoped.filter((a) => {
    const reqs = [...(a.requiredEquipments || []), ...(a.requiredConditions || [])];
    return reqs.some((r) => missingSet.has(r));
  }).length;

  // 全服热门榜或关闭「仅看我能玩」时绝不静默隐藏配兵，而是在卡片上清晰标出缺少/低级装备
  const shouldHideMissing = Boolean(f.hideMissing && f.source !== 'hot');
  const displayed = shouldHideMissing
    ? scoped.filter((a) => {
        const reqs = [...(a.requiredEquipments || []), ...(a.requiredConditions || [])];
        return !reqs.some((r) => missingSet.has(r));
      })
    : scoped;
  const excludedCount = scoped.length - displayed.length;

  const perPage = f.source === 'hot' ? 12 : ARMIES_PER_PAGE;
  const totalPages = Math.max(1, Math.ceil(displayed.length / perPage));
  if (state.armyPage > totalPages) state.armyPage = totalPages;
  if (state.armyPage < 1) state.armyPage = 1;
  const visibleArmies = displayed.slice((state.armyPage - 1) * perPage, state.armyPage * perPage);
  const pageButtons = buildPageNumbers(state.armyPage, totalPages);
  const hasAnyFilter = f.source !== 'all' || f.townHall !== 'all' || f.style !== 'all' || f.hideMissing;
  const allianceArmyCount = (state.allianceShared.sharedLinks || []).filter((x) => x && x.kind === 'army').length;
  const isAllianceMode = f.source === 'alliance';

  return `
    <div class="neu-card filter-shell">
      <div class="neu-inset seg-switch army-source-seg" role="tablist" aria-label="配兵来源切换">
        <button type="button" class="seg-btn ${f.source === 'all' ? 'active' : ''}" data-army-source="all">全部配兵</button>
        <button type="button" class="seg-btn ${f.source === 'hot' ? 'active-gold' : ''}" data-army-source="hot">🔥 热门榜</button>
        <button type="button" class="seg-btn ${f.source === 'equip_meta' ? 'active-gold' : ''}" data-army-source="equip_meta">🏆 装备胜率</button>
        <button type="button" class="seg-btn ${f.source === 'pro' ? 'active-elixir' : ''}" data-army-source="pro">大神/平替</button>
      </div>

      <div class="chip-strip-scroll">
        <button type="button" class="chip chip-alliance-featured ${isAllianceMode ? 'active-gold' : ''}" data-army-source="${isAllianceMode ? 'all' : 'alliance'}">🔥 兄弟盟精选 <span class="chip-count-badge">${escapeHtml(allianceArmyCount)}</span></button>
        ${thOptions
          .map(
            (th) => `<button type="button" class="chip ${String(f.townHall) === String(th) ? 'active-elixir' : ''}" data-army-th="${th}">${th === 'all' ? '全部大本' : 'TH' + th}</button>`
          )
          .join('')}
      </div>

      ${
        isAllianceMode
          ? ''
          : `<div class="chip-strip-scroll">
               ${STYLE_OPTIONS.map(
                 (s) => `<button type="button" class="chip ${f.style === s.key ? 'active-gold' : ''}" data-army-style="${s.key}">${s.label}</button>`
               ).join('')}
             </div>

             <div class="army-missing-mode-bar">
               <div class="exclude-banner" id="btnToggleExcludeDrawer">
                 <div style="min-width:0">
                   <span class="pill pill-gold" style="margin-right:6px">缺装备排雷</span>
                   <strong style="font-size:12.5px">
                     ${
                       missingSet.size === 0
                         ? '勾选缺少或低级的装备/躺王条件，自动标注或筛选'
                         : shouldHideMissing
                           ? `已排除 ${missingSet.size} 项（已隐藏 ${excludedCount} 套）`
                           : `已识别缺/低级 ${missingSet.size} 项（已在卡片标出，未隐藏热门榜）`
                     }
                   </strong>
                 </div>
                 <span style="font-size:12px;font-weight:700;color:var(--gold);flex-shrink:0">
                   ${f.showExcludeDrawer ? '收起 ▲' : '设置 ▼'}
                 </span>
               </div>

               ${
                 f.source === 'hot'
                   ? `<div class="army-hot-hint">War Report 全服实战大数据榜（共 ${allHotSorted.length} 套）默认全量展示，若你缺少或低级部分史诗装备，将在卡片顶部醒目标注并提示可平替。</div>`
                   : `<div class="neu-inset seg-switch seg-grid-2" role="tablist" aria-label="缺装备过滤模式">
                        <button type="button" class="seg-btn ${!f.hideMissing ? 'active-gold' : ''}" data-army-hide-missing="0">显示全部(标出缺啥)</button>
                        <button type="button" class="seg-btn ${f.hideMissing ? 'active' : ''}" data-army-hide-missing="1">仅看我能玩${missingInScopeCount > 0 ? ` (-${missingInScopeCount})` : ''}</button>
                      </div>`
               }
             </div>

             ${
               f.showExcludeDrawer
                 ? `<div class="neu-inset exclude-drawer">
                      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:12px;color:var(--text-soft)">
                        <span class="title-with-help">
                          <span>点选缺少/未成型装备</span>
                          ${renderHelpTipBtn('与「我的村庄」双向同步，标记后配兵库自动排雷标注或过滤')}
                        </span>
                        ${missingSet.size > 0 ? `<button type="button" class="icon-circle-btn sm" id="btnClearMissingEquip" title="清空排雷条件" aria-label="清空">${uiIcon('clear', 13)}</button>` : ''}
                      </div>
                      ${renderMissingEquipIconGrid(missingSet)}
                    </div>`
                 : ''
             }`
      }
    </div>

    ${
      isAllianceMode
        ? renderAllianceSharedPoolBlock('army')
        : `<div class="result-meta-bar">
      <span>共 ${displayed.length} 套${f.source === 'hot' ? '全服热门榜' : f.source === 'pro' ? '大神/平替配兵' : '配兵'} · 第 ${state.armyPage}/${totalPages} 页 · 点卡片看英雄装备与援军</span>
      ${hasAnyFilter ? '<button type="button" class="neu-pill-btn reset-filter-btn" id="btnResetArmyFilters">重置筛选</button>' : ''}
    </div>

    ${
      visibleArmies.length === 0
        ? `<div class="neu-card empty-box">
             <div class="empty-title">${f.source === 'hot' ? '当前筛选条件下暂无全服热门榜配兵' : '当前筛选条件下没有完全匹配的配兵'}</div>
             <div style="margin-bottom:14px">${
               f.source === 'hot'
                 ? `全服热门榜聚焦当前高本实战热门流派，清除大本与流派筛选即可恢复查看全部 ${allHotSorted.length} 套热门榜。`
                 : shouldHideMissing
                   ? '可切换为「显示全部(标出缺啥)」或清除大本与流派筛选查看热门流派与平替方案。'
                   : '可清除大本与流派筛选查看全部热门流派与平替方案。'
             }</div>
             <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
               ${shouldHideMissing ? '<button type="button" class="neu-btn neu-btn-gold" data-army-hide-missing="0">切换为显示全部(标出缺啥)</button>' : ''}
               ${
                 f.source === 'hot' || f.townHall !== 'all' || f.style !== 'all'
                   ? `<button type="button" class="neu-btn ${shouldHideMissing ? '' : 'neu-btn-gold'}" id="btnClearArmyThStyle">清除大本与流派筛选</button>`
                   : !shouldHideMissing
                     ? '<button type="button" class="neu-btn neu-btn-gold" id="btnResetArmyFilters">重置全部筛选</button>'
                     : ''
               }
             </div>
           </div>`
        : `<div class="grid-cards">
            ${visibleArmies
              .map((army) => {
                const isFav = favSet.has(army.id);
                const reqKeys = [
                  ...(army.requiredEquipments || []),
                  ...(army.requiredConditions || [])
                ];
                const reqLabels = reqKeys.map((k) => EQUIP_LABEL_MAP[k] || k);
                const missingHits = reqKeys.filter((k) => missingSet.has(k));
                const hot = isHotArmy(army);
                const hotRank = hotRankMap.get(army.id);
                const aiGuide = getArmyAiGuide(army.id);
                const aiGuideBadgeHtml = aiGuide
                  ? `<span class="pill pill-ai-guide">${aiGuide.difficulty ? `✨ AI · ${escapeHtml(aiGuide.difficulty)}` : '✨ 含AI攻略'}</span>`
                  : '';

                const statParts = [];
                if (army.stats && Number.isFinite(Number(army.stats.percentage))) {
                  statParts.push(`登场 ${Number(army.stats.percentage).toFixed(1)}%`);
                }
                if (army.stats && Number.isFinite(Number(army.stats.averageStars))) {
                  statParts.push(`${Number(army.stats.averageStars).toFixed(2)}★`);
                }
                const hotRankBadgeHtml =
                  hot && hotRank
                    ? `<span class="pill pill-hot-rank">#${hotRank} 热门${army.stats?.percentage != null ? ` · ${Number(army.stats.percentage).toFixed(1)}%` : ''}</span>`
                    : '';
                const statBadgeHtml =
                  hot && army.stats?.averageStars != null
                    ? `<span class="pill pill-warreport">均 ${Number(army.stats.averageStars).toFixed(2)}★</span>`
                    : !hot && statParts.length > 0
                      ? `<span class="pill pill-warreport">${escapeHtml(statParts.join(' · '))}</span>`
                      : '';

                let equipStatusBadgeHtml = '';
                if (missingHits.length > 0) {
                  const shownNames = missingHits
                    .slice(0, 1)
                    .map((k) => EQUIP_LABEL_MAP[k] || k)
                    .join('、');
                  const extra = missingHits.length > 1 ? ` 等${missingHits.length}项` : '';
                  equipStatusBadgeHtml = `<span class="pill pill-warn-soft">缺：${escapeHtml(shownNames)}${extra}</span>`;
                } else if (missingSet.size > 0) {
                  equipStatusBadgeHtml = '<span class="pill pill-emerald">✓ 装备已齐</span>';
                } else if (reqLabels.length === 0) {
                  equipStatusBadgeHtml = '<span class="pill pill-emerald">零史诗</span>';
                } else {
                  equipStatusBadgeHtml = `<span class="pill pill-crimson">需${reqLabels.length}项门槛</span>`;
                }

                // 组合卡片图标墙：最多 8 格（<=8 全显示；>8 展示前 7 格 + 第 8 格「+N 全部」按钮）
                const cardUnits = [
                  ...(army.troops || []).map((u) => ({
                    name: u.name,
                    count: u.count,
                    icon: u.icon,
                    kind: 'troop',
                    bal: state.troopBalanceMap[u.name] || null
                  })),
                  ...(army.spells || []).map((s) => ({
                    name: s.name,
                    count: s.count,
                    icon: s.icon,
                    kind: 'spell',
                    bal: null
                  })),
                  ...(army.siegeMachine
                    ? [{ name: army.siegeMachine, count: '', icon: '', kind: 'siege', bal: null }]
                    : [])
                ];
                const overflowCount = cardUnits.length > 8 ? cardUnits.length - 7 : 0;
                const shownCardUnits = overflowCount > 0 ? cardUnits.slice(0, 7) : cardUnits;

                return `
                  <article class="neu-card army-card">
                    <div class="army-card-clickzone" data-open-army-detail="${escapeHtml(army.id)}" role="button" tabindex="0" aria-label="查看 ${escapeHtml(army.title)} 战术详情">
                      <div class="army-card-head">
                        <div class="army-card-badges">
                          ${hotRankBadgeHtml}
                          <span class="pill pill-gold">TH${escapeHtml(army.townHall)}</span>
                          ${!hot && army.source === 'live' ? `<span class="pill pill-sapphire">${escapeHtml(army.creator || army.author || '大神实测')}</span>` : ''}
                          ${!hot && army.source !== 'live' ? `<span class="pill pill-elixir">${escapeHtml(army.difficulty)}</span>` : ''}
                          ${statBadgeHtml}
                          ${equipStatusBadgeHtml}
                          ${aiGuideBadgeHtml}
                        </div>
                        <span class="army-card-cap">${escapeHtml(army.housingSpace)}人口·${escapeHtml(army.spellSpace)}法术</span>
                      </div>

                      <h3 class="card-title army-card-title">${escapeHtml(army.title)}</h3>

                      <div class="neu-inset unit-shelf unit-shelf-card">
                        <div class="unit-tiles unit-tiles-card">
                          ${shownCardUnits.map((item) => renderUnitSlotHtml(item)).join('')}
                          ${
                            overflowCount > 0
                              ? `<button type="button" class="unit-slot unit-more-slot" data-open-army-detail="${escapeHtml(army.id)}" title="查看全部 ${cardUnits.length} 项兵种与法术">
                                   <div class="unit-portrait-box unit-more-box">
                                     <span class="unit-more-num">+${overflowCount}</span>
                                   </div>
                                   <span class="unit-slot-name unit-more-text">全部</span>
                                 </button>`
                              : ''
                          }
                        </div>
                      </div>

                      ${renderArmyHeroMiniStrip(army, missingSet)}
                    </div>

                    <div class="card-actions army-card-actions">
                      <button type="button" class="neu-btn army-detail-btn" data-open-army-detail="${escapeHtml(army.id)}">
                        详情
                      </button>
                      <a class="neu-btn neu-btn-elixir primary-link" href="${escapeHtml(army.copyUrl)}" target="_blank" rel="noopener" data-direct-launch="${escapeHtml(army.copyUrl)}">
                        直达游戏配兵
                      </a>
                      <button type="button" class="neu-btn icon-btn" title="复制链接" aria-label="复制链接" data-copy-url="${escapeHtml(army.copyUrl)}">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                      </button>
                      <button type="button" class="neu-btn icon-btn ${isFav ? 'fav-on' : ''}" title="${isFav ? '取消收藏' : '收藏'}" aria-label="${isFav ? '取消收藏' : '收藏'}" data-toggle-fav="${escapeHtml(army.id)}">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                      </button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>${
            totalPages > 1
              ? `<div class="neu-card pagination-bar" id="armyPagination">
                   <button type="button" class="page-btn" data-army-page="${state.armyPage - 1}" ${state.armyPage <= 1 ? 'disabled' : ''}>上一页</button>
                   <div class="page-nums">
                     ${pageButtons
                       .map((p) =>
                         p === '...'
                           ? '<span style="color:var(--text-muted);padding:0 4px">…</span>'
                           : `<button type="button" class="page-btn ${p === state.armyPage ? 'active' : ''}" data-army-page="${p}">${p}</button>`
                       )
                       .join('')}
                   </div>
                   <button type="button" class="page-btn" data-army-page="${state.armyPage + 1}" ${state.armyPage >= totalPages ? 'disabled' : ''}>下一页</button>
                 </div>`
              : ''
          }`
    }`
    }
  `;
}

/* ==================== 计算器中心（4 子标签） ==================== */

function renderCalcZapSubtab() {
  const c = state.calc;
  const building = BUILDINGS.find((b) => b.id === c.buildingId) || BUILDINGS[0];
  const res = calculatePlan(c);

  return `
    <div class="calc-grid-3">
      <div class="neu-card calc-result-hero calc-slot-hero">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="pill pill-sapphire">最优省空间推荐</span>
          <span class="pill pill-muted">${escapeHtml(res.building.name)} Lv.${res.buildingLevel} · ${res.maxHp} HP</span>
        </div>

        <div class="big-formula">
          ${
            res.best.eqCount > 0
              ? `<div class="formula-item"><img class="formula-spell-icon" src="./assets/units/s_10.png" alt="地震法术" onerror="this.style.display='none'" /><span class="formula-num eq">${res.best.eqCount}</span> <span class="formula-unit">瓶 ${res.earthquakeLevel}级地震</span></div><span style="font-size:24px;color:var(--text-muted);font-weight:700">+</span>`
              : ''
          }
          <div class="formula-item"><img class="formula-spell-icon" src="./assets/units/s_0.png" alt="闪电法术" onerror="this.style.display='none'" /><span class="formula-num zap">${res.best.zapCount}</span> <span class="formula-unit">瓶 ${res.lightningLevel}级闪电</span></div>
        </div>

        <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap">
          <span class="pill pill-sapphire">共占 ${res.best.totalSpace} 格法术空间</span>
          ${res.savedSpace > 0 ? `<span class="pill pill-emerald">比纯闪电省 ${res.savedSpace} 格</span>` : ''}
          <span class="pill pill-muted">总伤害 ${res.best.totalDamage}（溢出 ${res.best.overkill}）</span>
        </div>

        <div class="neu-inset hp-meter">
          ${res.best.eqRatioPct > 0 ? `<div class="hp-fill-eq" style="width:${res.best.eqRatioPct}%"></div>` : ''}
          <div class="hp-fill-zap" style="width:${100 - res.best.eqRatioPct}%"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);margin-top:8px">
          <span>${res.best.eqDamage > 0 ? `地震伤害 ${res.best.eqDamage} (${res.best.eqRatioPct}%)` : '纯闪电直劈'}</span>
          <span>闪电伤害 ${res.best.zapDamage}</span>
        </div>

        <div class="neu-inset" style="margin-top:14px;padding:11px 13px;font-size:12.5px;color:var(--text-soft)">
          <strong>实战提示：</strong>${escapeHtml(res.building.tip)}
        </div>
      </div>

      <div class="neu-card panel-card calc-slot-controls">
        <div>
          <h3 class="panel-title" style="margin-bottom:12px">1. 选择目标防守建筑</h3>
          <div class="building-grid">
            ${BUILDINGS.map(
              (b) => `
              <button type="button" class="building-tile ${b.id === c.buildingId ? 'selected' : ''}" data-calc-building="${b.id}">
                <img class="building-icon" src="./assets/defenses/${b.id}.png" alt="${escapeHtml(b.name)}" loading="lazy" onerror="this.style.display='none'" />
                <span>${escapeHtml(b.shortName)}</span>
              </button>`
            ).join('')}
          </div>
        </div>

        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-soft);margin-bottom:10px">2. 建筑等级（当前 Lv.${c.buildingLevel}）</div>
          <div class="chip-strip-scroll">
            ${building.levels
              .map(
                (lv) => `<button type="button" class="chip ${c.buildingLevel === lv.level ? 'active-gold' : ''}" data-calc-blv="${lv.level}">Lv.${lv.level}</button>`
              )
              .join('')}
          </div>
        </div>

        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-soft);margin-bottom:10px">3. 你的闪电法术等级（单瓶 ${LIGHTNING_DAMAGE[c.lightningLevel]} 伤害）</div>
          <div class="chip-strip-scroll">
            ${Object.keys(LIGHTNING_DAMAGE)
              .map(
                (lv) => `<button type="button" class="chip ${Number(lv) === c.lightningLevel ? 'active-sapphire' : ''}" data-calc-zap="${lv}">${lv}级</button>`
              )
              .join('')}
          </div>
        </div>

        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-soft);margin-bottom:10px">4. 你的地震法术等级（首瓶 ${Math.round(EARTHQUAKE_PERCENT[c.earthquakeLevel] * 1000) / 10}% 血量）</div>
          <div class="chip-strip-scroll">
            ${Object.keys(EARTHQUAKE_PERCENT)
              .map(
                (lv) => `<button type="button" class="chip ${Number(lv) === c.earthquakeLevel ? 'active-gold' : ''}" data-calc-eq="${lv}">${lv}级</button>`
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="neu-card panel-card calc-slot-detail">
        <h3 class="panel-title">全部组合方案对比</h3>
        ${res.plans
          .map(
            (p, idx) => `
            <div class="neu-card-sm plan-compare-item ${idx === 0 ? 'best' : ''}">
              <div style="min-width:0">
                <div style="font-weight:700;font-size:14px">
                  ${escapeHtml(p.label)}
                  ${idx === 0 ? '<span class="pill pill-sapphire" style="margin-left:6px">推荐</span>' : ''}
                </div>
                <div style="font-size:12px;color:var(--text-soft);margin-top:3px">
                  地震 ${p.eqDamage} + 闪电 ${p.zapDamage} = ${p.totalDamage}（溢出 ${p.overkill}）
                </div>
              </div>
              <strong style="font-size:17px;color:var(--sapphire);flex-shrink:0">${p.totalSpace} 格</strong>
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;
}

function getSelectedEquipTarget() {
  const ec = state.equipCalc;
  const building = BUILDINGS.find((b) => b.id === ec.buildingId) || BUILDINGS[0];
  const levelEntry =
    building.levels.find((l) => l.level === Number(ec.buildingLevel)) ||
    building.levels[building.levels.length - 1];
  return { building, levelEntry };
}

function renderEquipResultParts() {
  const ec = state.equipCalc;
  const { building, levelEntry } = getSelectedEquipTarget();

  if (ec.mode === 'fireball') {
    const res = calcFireballPlan({
      targetHp: levelEntry.hp,
      fireballLevel: ec.fireballLevel,
      eqLevel: ec.eqLevel,
      lightningLevel: ec.lightningLevel
    });
    const best = res.bestPlan;
    return {
      heroHtml: `
        <div class="neu-card calc-result-hero">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="pill ${res.instantKill ? 'pill-emerald' : 'pill-gold'}">
              ${res.instantKill ? '火球一发秒杀！' : '火球 + 地震/闪电最优方案'}
            </span>
            <span class="pill pill-muted">${escapeHtml(building.name)} Lv.${levelEntry.level} · ${res.targetHp} HP</span>
          </div>

          <div class="stat-grid-3" style="margin:14px 0">
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">Lv.${ec.fireballLevel} 火球</span>
              <span class="stat-tile-val" style="color:var(--gold)">${res.fireballDamage}</span>
              <span class="stat-tile-sub">${res.instantKill ? '溢出 ' + (res.fireballDamage - res.targetHp) : '差 ' + (res.targetHp - res.fireballDamage) + ' HP'}</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">最优补刀</span>
              <span class="stat-tile-val" style="color:var(--sapphire)">${best.eqCount}震+${best.lightningCount}闪</span>
              <span class="stat-tile-sub">仅占 ${best.spellSpace} 格</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">组合总伤</span>
              <span class="stat-tile-val" style="color:var(--emerald)">${best.totalDamage}</span>
              <span class="stat-tile-sub">溢出 ${best.overkill} HP</span>
            </div>
          </div>

          <div class="neu-inset" style="padding:11px 13px;font-size:12.5px;color:var(--text-soft)">
            ${
              res.instantKill
                ? `<strong>结论：</strong>Lv.${ec.fireballLevel} 火球（${res.fireballDamage} 伤）可直接秒杀 ${escapeHtml(building.name)} Lv.${levelEntry.level}，无需补任何法术！`
                : `<strong>结论：</strong>推荐 <strong>${best.eqCount} 瓶 ${ec.eqLevel}级地震${best.lightningCount > 0 ? ` + ${best.lightningCount} 瓶 ${ec.lightningLevel}级闪电` : ''}</strong> 配合火球收尾（共占 ${best.spellSpace} 格法术）。`
            }
          </div>
        </div>
      `,
      detailHtml: `
        <div class="neu-card panel-card">
          <h3 class="panel-title">0~4 瓶地震补刀全方案对比</h3>
          ${res.plans
            .map(
              (p) => `
              <div class="neu-card-sm plan-compare-item ${p.recommended ? 'best' : ''}">
                <div style="min-width:0">
                  <div style="font-weight:700;font-size:13.5px">
                    火球 + ${p.eqCount} 地震${p.lightningCount > 0 ? ` + ${p.lightningCount} 闪电` : ''}
                    ${p.recommended ? '<span class="pill pill-sapphire" style="margin-left:6px">最优</span>' : ''}
                  </div>
                  <div style="font-size:12px;color:var(--text-soft);margin-top:3px">
                    火球 ${p.fireballDamage} + 地震 ${p.eqDamage}${p.lightningCount > 0 ? ` + 闪电 ${p.lightningDamage}` : ''} = ${p.totalDamage}（溢出 ${p.overkill}）
                  </div>
                </div>
                <strong style="font-size:16px;color:var(--sapphire);flex-shrink:0">${p.spellSpace} 格</strong>
              </div>
            `
            )
            .join('')}
        </div>
      `
    };
  }

  if (ec.mode === 'arrow') {
    const res = calcGiantArrowTargets({ arrowLevel: ec.arrowLevel, buildings: BUILDINGS });
    const canKillCurrent = res.arrowDamage >= levelEntry.hp;
    const gapCurrent = Math.max(0, levelEntry.hp - res.arrowDamage);

    return {
      heroHtml: `
        <div class="neu-card calc-result-hero">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="pill ${canKillCurrent ? 'pill-emerald' : 'pill-crimson'}">
              ${canKillCurrent ? '一箭穿死当前目标！' : '当前目标差 ' + gapCurrent + ' HP'}
            </span>
            <span class="pill pill-muted">${escapeHtml(building.name)} Lv.${levelEntry.level} · ${levelEntry.hp} HP</span>
          </div>

          <div class="stat-grid-2" style="margin:14px 0 0">
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">Lv.${res.arrowLevel} 女王巨箭伤害</span>
              <span class="stat-tile-val" style="color:var(--elixir)">${res.arrowDamage}</span>
              <span class="stat-tile-sub">全图直线穿透伤害</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">对当前目标判定</span>
              <span class="stat-tile-val" style="color:${canKillCurrent ? 'var(--emerald)' : 'var(--crimson)'}">
                ${canKillCurrent ? '可直接穿死' : `剩 ${gapCurrent} HP`}
              </span>
              <span class="stat-tile-sub">${canKillCurrent ? '无需补闪电' : '建议搭配 1 闪电/地震补刀'}</span>
            </div>
          </div>
        </div>
      `,
      detailHtml: `
        <div class="neu-card panel-card">
          <div class="panel-head">
            <h3 class="panel-title">Lv.${res.arrowLevel} 巨箭一箭穿射建筑总表</h3>
            <span class="pill pill-elixir">${res.arrowDamage} 伤害</span>
          </div>
          <div class="arrow-grid">
            ${res.results
              .map(
                (item) => `
                <div class="neu-card-sm arrow-card ${item.canKillMax ? 'can-max' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <strong style="font-size:13.5px">${escapeHtml(item.name)}</strong>
                    <span class="pill ${item.canKillMax ? 'pill-emerald' : item.maxKilledLevel > 0 ? 'pill-gold' : 'pill-muted'}">
                      ${item.canKillMax ? '可穿满级' : item.maxKilledLevel > 0 ? `最高 Lv.${item.maxKilledLevel}` : '暂不可秒'}
                    </span>
                  </div>
                  <div style="font-size:12px;color:var(--text-soft)">
                    ${
                      item.canKillMax
                        ? `满级 Lv.${item.maxLevel}（${item.maxHp} HP）一箭带走`
                        : item.maxKilledLevel > 0
                          ? `可穿 Lv.${item.maxKilledLevel}（${item.maxKilledHp} HP），距满级 Lv.${item.maxLevel} 差 ${item.gapToMax} HP`
                          : `满级 Lv.${item.maxLevel}（${item.maxHp} HP），还差 ${item.gapToMax} HP`
                    }
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </div>
      `
    };
  }

  // spear mode
  const res = calcRocketSpearShots({
    targetHp: levelEntry.hp,
    spearLevel: ec.spearLevel,
    championDps: ec.championDps
  });
  const totalPips = Math.max(res.shotsAvailable, Number.isFinite(res.shotsNeeded) ? Math.min(res.shotsNeeded, 16) : res.shotsAvailable);

  return {
    heroHtml: `
      <div class="neu-card calc-result-hero">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="pill ${res.canKill ? 'pill-emerald' : 'pill-crimson'}">
            ${res.canKill ? `够用！需要 ${res.shotsNeeded} 矛（剩 ${res.leftoverShots} 矛）` : `发数不够！全打完还剩 ${res.remainingHp} HP`}
          </span>
          <span class="pill pill-muted">${escapeHtml(building.name)} Lv.${levelEntry.level} · ${levelEntry.hp} HP</span>
        </div>

        <div class="stat-grid-3" style="margin:14px 0">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">单矛伤害</span>
            <span class="stat-tile-val" style="color:var(--sapphire)">${res.perShotDamage}</span>
            <span class="stat-tile-sub">普攻+长矛</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">需要发数</span>
            <span class="stat-tile-val" style="color:${res.canKill ? 'var(--emerald)' : 'var(--crimson)'}">${Number.isFinite(res.shotsNeeded) ? res.shotsNeeded : '∞'} 矛</span>
            <span class="stat-tile-sub">可用 ${res.shotsAvailable} 矛</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">${res.canKill ? '剩余弹药' : '剩余血量'}</span>
            <span class="stat-tile-val" style="color:${res.canKill ? 'var(--gold)' : 'var(--crimson)'}">${res.canKill ? res.leftoverShots + ' 矛' : res.remainingHp + ' HP'}</span>
            <span class="stat-tile-sub">${res.canKill ? '可清周边' : '需补普攻'}</span>
          </div>
        </div>

        <div class="spear-pips" aria-label="火箭长矛发数示意">
          ${Array.from({ length: totalPips }, (_, i) => {
            const idx = i + 1;
            let cls = 'left';
            if (idx <= res.shotsNeeded && idx <= res.shotsAvailable) cls = 'used';
            else if (idx > res.shotsAvailable) cls = 'short';
            return `<span class="spear-pip ${cls}">${idx}</span>`;
          }).join('')}
        </div>

        <div class="neu-inset" style="padding:11px 13px;font-size:12.5px;color:var(--text-soft)">
          <strong>图例：</strong>蓝色为斩杀消耗发数，绿色为剩余发数，红色为超出当前等级弹药上限的缺口。
        </div>
      </div>
    `,
    detailHtml: ''
  };
}

function renderCalcEquipSubtab() {
  const ec = state.equipCalc;
  const { building } = getSelectedEquipTarget();
  const { heroHtml, detailHtml } = renderEquipResultParts();

  return `
    <div class="calc-grid-3">
      <div id="equipResultSlot" class="calc-slot-hero">
        ${heroHtml}
      </div>

      <div class="neu-card panel-card calc-slot-controls">
        <div>
          <div class="field-label"><span>选择英雄装备计算模式</span></div>
          <div class="neu-inset seg-switch seg-grid-3">
            <button type="button" class="seg-btn ${ec.mode === 'fireball' ? 'active-gold' : ''}" data-equip-mode="fireball">咏王火球</button>
            <button type="button" class="seg-btn ${ec.mode === 'arrow' ? 'active-elixir' : ''}" data-equip-mode="arrow">女王巨箭</button>
            <button type="button" class="seg-btn ${ec.mode === 'spear' ? 'active' : ''}" data-equip-mode="spear">火箭长矛</button>
          </div>
        </div>

        ${
          ec.mode === 'fireball'
            ? `<div>
                 <div class="field-label">
                   <span>火球等级（Lv.${ec.fireballLevel} · ${FIREBALL_DAMAGE[ec.fireballLevel]} 伤）</span>
                 </div>
                 <div class="chip-grid-5" style="margin-bottom:10px">
                   ${[15, 18, 21, 24, 27].map((lv) => `<button type="button" class="chip ${ec.fireballLevel === lv ? 'active-gold' : ''}" data-fb-lv="${lv}">Lv.${lv}</button>`).join('')}
                 </div>
                 <select class="neu-select" id="selectFireballLv">
                   ${Object.keys(FIREBALL_DAMAGE).map((lv) => `<option value="${lv}" ${Number(lv) === ec.fireballLevel ? 'selected' : ''}>火球 Lv.${lv}（${FIREBALL_DAMAGE[lv]} 伤害）</option>`).join('')}
                 </select>
               </div>
               <div class="form-grid-2">
                 <div>
                   <div class="field-label"><span>地震等级</span></div>
                   <select class="neu-select" id="selectEquipEqLv">
                     ${Object.keys(EARTHQUAKE_PERCENT).map((lv) => `<option value="${lv}" ${Number(lv) === ec.eqLevel ? 'selected' : ''}>地震 ${lv}级 (${Math.round(EARTHQUAKE_PERCENT[lv] * 1000) / 10}%)</option>`).join('')}
                   </select>
                 </div>
                 <div>
                   <div class="field-label"><span>补刀闪电等级</span></div>
                   <select class="neu-select" id="selectEquipZapLv">
                     ${Object.keys(LIGHTNING_DAMAGE).map((lv) => `<option value="${lv}" ${Number(lv) === ec.lightningLevel ? 'selected' : ''}>闪电 ${lv}级 (${LIGHTNING_DAMAGE[lv]}伤)</option>`).join('')}
                   </select>
                 </div>
               </div>`
            : ec.mode === 'arrow'
              ? `<div>
                   <div class="field-label">
                     <span>巨箭等级（Lv.${ec.arrowLevel} · ${GIANT_ARROW_DAMAGE[ec.arrowLevel]} 伤）</span>
                   </div>
                   <div class="chip-grid-4" style="margin-bottom:10px">
                     ${[9, 12, 15, 18].map((lv) => `<button type="button" class="chip ${ec.arrowLevel === lv ? 'active-elixir' : ''}" data-arrow-lv="${lv}">Lv.${lv}</button>`).join('')}
                   </div>
                   <select class="neu-select" id="selectArrowLv">
                     ${Object.keys(GIANT_ARROW_DAMAGE).map((lv) => `<option value="${lv}" ${Number(lv) === ec.arrowLevel ? 'selected' : ''}>巨箭 Lv.${lv}（${GIANT_ARROW_DAMAGE[lv]} 伤害）</option>`).join('')}
                   </select>
                 </div>`
              : `<div>
                   <div class="field-label">
                     <span>火箭长矛等级（Lv.${ec.spearLevel} · ${ROCKET_SPEAR_DATA[ec.spearLevel].shots}发 / +${ROCKET_SPEAR_DATA[ec.spearLevel].bonusDamage}）</span>
                   </div>
                   <div class="chip-grid-5" style="margin-bottom:10px">
                     ${[12, 18, 21, 24, 27].map((lv) => `<button type="button" class="chip ${ec.spearLevel === lv ? 'active-sapphire' : ''}" data-spear-lv="${lv}">Lv.${lv}</button>`).join('')}
                   </div>
                   <select class="neu-select" id="selectSpearLv">
                     ${Object.keys(ROCKET_SPEAR_DATA).map((lv) => `<option value="${lv}" ${Number(lv) === ec.spearLevel ? 'selected' : ''}>长矛 Lv.${lv}（${ROCKET_SPEAR_DATA[lv].shots}发 · +${ROCKET_SPEAR_DATA[lv].bonusDamage}）</option>`).join('')}
                   </select>
                 </div>
                 <div>
                   <div class="field-label">
                     <span>闰土秒伤（DPS）</span>
                     <strong id="spearDpsLabel" style="color:var(--sapphire)">${ec.championDps} DPS</strong>
                   </div>
                   <input type="range" class="neu-range" id="rangeSpearDps" min="300" max="900" step="10" value="${ec.championDps}" />
                 </div>`
        }

        <div>
          <div class="field-label"><span>目标防御建筑（复用全套实拍图标）</span></div>
          <div class="building-grid">
            ${BUILDINGS.map(
              (b) => `
              <button type="button" class="building-tile ${b.id === ec.buildingId ? 'selected' : ''}" data-equip-building="${b.id}">
                <img class="building-icon" src="./assets/defenses/${b.id}.png" alt="${escapeHtml(b.name)}" loading="lazy" onerror="this.style.display='none'" />
                <span>${escapeHtml(b.shortName)}</span>
              </button>`
            ).join('')}
          </div>
        </div>

        <div>
          <div class="field-label"><span>目标建筑等级（当前 Lv.${ec.buildingLevel}）</span></div>
          <div class="chip-strip-scroll">
            ${building.levels
              .map(
                (lv) => `<button type="button" class="chip ${ec.buildingLevel === lv.level ? 'active-gold' : ''}" data-equip-blv="${lv.level}">Lv.${lv.level}</button>`
              )
              .join('')}
          </div>
        </div>
      </div>

      ${detailHtml ? `<div id="equipDetailSlot" class="calc-slot-detail">${detailHtml}</div>` : ''}
    </div>
  `;
}

function renderOreResultBlock() {
  const oc = state.oreCalc;
  const res = calcOreUpgradeCost({
    rarity: oc.rarity,
    fromLevel: oc.fromLevel,
    toLevel: oc.toLevel,
    leagueId: oc.leagueId,
    warsPerWeek: oc.warsPerWeek,
    warWinRate: oc.warWinRate / 100
  });

  const fmtDays = (d) => (!Number.isFinite(d) ? '无来源' : `${d} 天`);

  return `
    <div class="neu-card calc-result-hero">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="pill ${res.rarity === 'epic' ? 'pill-elixir' : 'pill-sapphire'}">
          ${res.rarity === 'epic' ? '史诗装备' : '普通装备'} Lv.${res.fromLevel} → Lv.${res.toLevel}
        </span>
        <span class="pill ${res.estimatedDays === 0 ? 'pill-emerald' : 'pill-gold'}">
          ${res.estimatedDays === 0 ? '已达目标等级' : `预计攒满 ${fmtDays(res.estimatedDays)}`}
        </span>
      </div>

      <div class="ore-grid" style="margin:16px 0">
        <div class="ore-card ore-shiny ${res.bottleneck === 'shiny' ? 'bottleneck' : ''}">
          <div class="ore-head">
            <span style="display:inline-flex;align-items:center;gap:6px"><span class="ore-dot shiny"></span>闪亮矿石</span>
            ${res.bottleneck === 'shiny' ? '<span class="pill pill-crimson">瓶颈</span>' : ''}
          </div>
          <div class="ore-num">${res.shiny.toLocaleString()}</div>
          <div class="ore-sub">日均 +${res.dailyShiny} · 约 ${fmtDays(res.daysShiny)}</div>
        </div>

        <div class="ore-card ore-glowy ${res.bottleneck === 'glowy' ? 'bottleneck' : ''}">
          <div class="ore-head">
            <span style="display:inline-flex;align-items:center;gap:6px"><span class="ore-dot glowy"></span>璀璨矿石</span>
            ${res.bottleneck === 'glowy' ? '<span class="pill pill-crimson">瓶颈</span>' : ''}
          </div>
          <div class="ore-num">${res.glowy.toLocaleString()}</div>
          <div class="ore-sub">日均 +${res.dailyGlowy} · 约 ${fmtDays(res.daysGlowy)}</div>
        </div>

        <div class="ore-card ore-starry ${res.bottleneck === 'starry' ? 'bottleneck' : ''}">
          <div class="ore-head">
            <span style="display:inline-flex;align-items:center;gap:6px"><span class="ore-dot starry"></span>星辉矿石</span>
            ${res.bottleneck === 'starry' ? '<span class="pill pill-crimson">瓶颈</span>' : ''}
          </div>
          <div class="ore-num">${res.starry.toLocaleString()}</div>
          <div class="ore-sub">日均 +${res.dailyStarry} · 约 ${fmtDays(res.daysStarry)}</div>
        </div>
      </div>

      <div class="neu-inset" style="padding:12px 14px;font-size:12.5px;color:var(--text-soft)">
        <strong>瓶颈诊断：</strong>${escapeHtml(res.bottleneckLabel)}
      </div>
    </div>
  `;
}

function renderCalcOreSubtab() {
  const oc = state.oreCalc;
  const maxLv = oc.rarity === 'common' ? 18 : 27;
  const quickTargets = oc.rarity === 'common' ? [9, 12, 15, 18] : [18, 21, 24, 27];
  const levelOptions = Array.from({ length: maxLv }, (_, i) => i + 1);

  return `
    <div class="calc-layout">
      <div id="oreResultSlot" style="display:flex;flex-direction:column;gap:18px">
        ${renderOreResultBlock()}
      </div>

      <div class="neu-card panel-card">
        <div>
          <div class="field-label"><span>装备品质</span></div>
          <div class="neu-inset seg-switch seg-grid-2">
            <button type="button" class="seg-btn ${oc.rarity === 'epic' ? 'active-elixir' : ''}" data-ore-rarity="epic">史诗装备 (1~27)</button>
            <button type="button" class="seg-btn ${oc.rarity === 'common' ? 'active' : ''}" data-ore-rarity="common">普通装备 (1~18)</button>
          </div>
        </div>

        <div class="form-grid-2">
          <div>
            <div class="field-label"><span>当前等级</span></div>
            <select class="neu-select" id="selectOreFrom">
              ${levelOptions.map((lv) => `<option value="${lv}" ${lv === oc.fromLevel ? 'selected' : ''}>Lv.${lv}</option>`).join('')}
            </select>
          </div>
          <div>
            <div class="field-label"><span>目标等级</span></div>
            <select class="neu-select" id="selectOreTo">
              ${levelOptions.map((lv) => `<option value="${lv}" ${lv === oc.toLevel ? 'selected' : ''}>Lv.${lv}</option>`).join('')}
            </select>
          </div>
        </div>

        <div>
          <div class="field-label"><span>常用档位快捷目标</span></div>
          <div class="chip-grid-4">
            ${quickTargets
              .map((lv) => `<button type="button" class="chip ${oc.toLevel === lv ? 'active-elixir' : ''}" data-ore-target="${lv}">Lv.${lv}</button>`)
              .join('')}
          </div>
        </div>

        <div>
          <div class="field-label"><span>当前杯段（每日胜利之星产出）</span></div>
          <select class="neu-select" id="selectOreLeague">
            ${LEAGUE_DAILY_ORE.map(
              (l) => `<option value="${l.id}" ${l.id === oc.leagueId ? 'selected' : ''}>${escapeHtml(l.label)}（日产 ${l.shiny}闪亮 / ${l.glowy}璀璨）</option>`
            ).join('')}
          </select>
        </div>

        <div>
          <div class="field-label"><span>每周部落战次数</span></div>
          <div class="chip-grid-5">
            ${[0, 1, 2, 3, 3.5].map((w) => `<button type="button" class="chip ${oc.warsPerWeek === w ? 'active-gold' : ''}" data-ore-wars="${w}">${w}场</button>`).join('')}
          </div>
        </div>

        <div>
          <div class="field-label">
            <span>部落战胜率估算</span>
            <strong id="oreWinRateLabel" style="color:var(--sapphire)">${oc.warWinRate}%</strong>
          </div>
          <input type="range" class="neu-range" id="rangeOreWinRate" min="0" max="100" step="5" value="${oc.warWinRate}" />
        </div>
      </div>
    </div>
  `;
}

function renderValueResultParts() {
  const vc = state.valueCalc;
  const res = calcHammerVsPotion({
    upgradeDays: vc.upgradeDays,
    builders: vc.builders,
    apprenticeLevel: vc.apprenticeLevel
  });
  const villageSummary = summarizeVillageTimers(getLiveParsedVillage());

  const titleMap = {
    hammer: '推荐换「建筑之锤」',
    potion: '推荐换「建筑师药水」',
    tie: '两者临界打平'
  };

  return {
    heroHtml: `
      <div class="verdict-banner ${res.recommendation}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="pill ${res.recommendation === 'hammer' ? 'pill-gold' : res.recommendation === 'potion' ? 'pill-sapphire' : 'pill-elixir'}">
            120 联赛奖章最优解
          </span>
          <span class="pill pill-muted">${res.builders} 工人临界线：${res.breakEvenDays} 天</span>
        </div>
        <div class="verdict-title">${titleMap[res.recommendation]}</div>
        <div style="font-size:13px;color:var(--text-soft);line-height:1.55">${escapeHtml(res.summary)}</div>

        <div class="stat-grid-2" style="margin-top:6px">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">1 把建筑之锤 (120 奖章)</span>
            <span class="stat-tile-val" style="color:var(--gold)">省 ${res.upgradeHours} h</span>
            <span class="stat-tile-sub">直接秒完 ${res.upgradeDays} 天 + 省资源</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">${res.potionsCountEquivalent} 瓶建筑师药水 (120 奖章)</span>
            <span class="stat-tile-val" style="color:var(--sapphire)">省 ${res.potionsEquivalentHours} h</span>
            <span class="stat-tile-sub">单瓶净省 ${res.potionSavedHoursPerBuy} 工人小时</span>
          </div>
        </div>
      </div>
    `,
    detailHtml: `
      <div class="neu-card panel-card">
        <div class="panel-head">
          <h3 class="panel-title">联动「我的村庄」在建队列</h3>
          ${
            villageSummary.hasVillage
              ? `<span class="pill pill-emerald" style="flex-shrink:0">${villageSummary.activeCount} 项施工中</span>`
              : '<button type="button" class="neu-pill-btn" data-nav="village">导入村庄 ›</button>'
          }
        </div>

        ${
          villageSummary.hasVillage
            ? `<div class="stat-grid-2">
                 <div class="neu-card-sm stat-tile">
                   <span class="stat-tile-label">最长单项剩余</span>
                   <span class="stat-tile-val" style="color:var(--gold)">${formatSeconds(villageSummary.maxTimerSeconds)}</span>
                   <span class="stat-tile-sub">约 ${(villageSummary.maxTimerSeconds / 86400).toFixed(1)} 天</span>
                 </div>
                 <div class="neu-card-sm stat-tile">
                   <span class="stat-tile-label">当前在建总工时</span>
                   <span class="stat-tile-val" style="color:var(--sapphire)">${formatSeconds(villageSummary.totalTimerSeconds)}</span>
                   <span class="stat-tile-sub">共 ${villageSummary.activeCount} 个并发队列</span>
                 </div>
               </div>
               ${
                 villageSummary.topUpgrades.length > 0
                   ? `<div class="neu-inset" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">
                        ${villageSummary.topUpgrades
                          .map(
                            (u) => `
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px">
                              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                                <strong>${escapeHtml(u.name)}</strong> ${u.fromLevel || u.toLevel ? `Lv.${escapeHtml(toSafeInt(u.fromLevel, 0, 200, 0))}→${escapeHtml(toSafeInt(u.toLevel, 0, 200, 0))}` : ''}
                              </span>
                              <span class="pill ${u.days >= res.breakEvenDays ? 'pill-gold' : 'pill-muted'}" style="flex-shrink:0">剩 ${escapeHtml(u.timerText)}</span>
                            </div>
                          `
                          )
                          .join('')}
                      </div>`
                   : ''
               }`
            : ''
        }

        <div class="neu-inset" style="padding:12px 14px;font-size:12.5px;color:var(--text-soft)">
          <strong>用书 / 用锤建议：</strong>${escapeHtml(villageSummary.bookRecommendation)}
        </div>
      </div>
    `
  };
}

function renderCalcValueSubtab() {
  const vc = state.valueCalc;
  const { heroHtml, detailHtml } = renderValueResultParts();

  return `
    <div class="calc-grid-3">
      <div id="valueHeroSlot" class="calc-slot-hero">
        ${heroHtml}
      </div>

      <div class="neu-card panel-card calc-slot-controls">
        <h3 class="panel-title">参数设置</h3>

        <div>
          <div class="field-label">
            <span>计划秒掉的单建筑升级工期（天）</span>
            <strong id="valueDaysLabel" style="color:var(--gold)">${vc.upgradeDays} 天</strong>
          </div>
          <input type="range" class="neu-range" id="rangeValueDays" min="1" max="20" step="0.5" value="${vc.upgradeDays}" />
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
            <input type="number" class="neu-inset text-input" id="inputValueDays" min="0.5" max="30" step="0.5" value="${vc.upgradeDays}" />
            <div class="chip-grid-5">
              ${[7, 9, 12, 14, 16].map((d) => `<button type="button" class="chip ${vc.upgradeDays === d ? 'active-gold' : ''}" data-value-days="${d}">${d}天</button>`).join('')}
            </div>
          </div>
        </div>

        <div>
          <div class="field-label"><span>可用建筑工人数量</span></div>
          <div class="neu-inset seg-switch seg-grid-2">
            <button type="button" class="seg-btn ${vc.builders === 5 ? 'active' : ''}" data-value-builders="5">5 工人 (7.5天)</button>
            <button type="button" class="seg-btn ${vc.builders === 6 ? 'active-gold' : ''}" data-value-builders="6">6 工人 (9天)</button>
          </div>
        </div>

        <div>
          <div class="field-label"><span>工匠学徒等级（Lv.${vc.apprenticeLevel} · 每日省 ${vc.apprenticeLevel}h）</span></div>
          <div class="chip-grid-3">
            ${[0, 1, 2, 3, 4, 5, 6, 7, 8]
              .map((lv) => `<button type="button" class="chip ${vc.apprenticeLevel === lv ? 'active-sapphire' : ''}" data-value-apprentice="${lv}">${lv === 0 ? '未解锁' : `Lv.${lv}`}</button>`)
              .join('')}
          </div>
        </div>
      </div>

      <div id="valueDetailSlot" class="calc-slot-detail">
        ${detailHtml}
      </div>
    </div>
  `;
}

function renderCalculatorView() {
  let content = '';
  switch (state.calcSubTab) {
    case 'equip':
      content = renderCalcEquipSubtab();
      break;
    case 'ore':
      content = renderCalcOreSubtab();
      break;
    case 'value':
      content = renderCalcValueSubtab();
      break;
    case 'zap':
    default:
      content = renderCalcZapSubtab();
  }

  return `
    <div class="neu-card subtab-bar subtab-grid-4 subtab-compact-pc" role="tablist" aria-label="计算器子功能">
      ${CALC_SUBTABS.map(
        (t) => `<button type="button" class="subtab-btn ${state.calcSubTab === t.id ? 'active' : ''}" data-calc-subtab="${t.id}">${uiIcon(t.icon, 14)}<span>${escapeHtml(t.label)}</span></button>`
      ).join('')}
    </div>
    ${content}
  `;
}

/* ==================== 部落情报与首领管理台（4 栏单行精简） ==================== */

function renderClanSpySubtab() {
  const it = state.intel;
  const allyDirCount = state.allianceLive?.memberDirectory
    ? Object.keys(state.allianceLive.memberDirectory).length
    : 0;
  const mergedBlCount = getMergedBlacklist().length;

  return `
    <div class="bento-audit">
      <div class="bento-sticky-side">
        <div class="neu-card panel-card">
          <div class="panel-head">
            <div class="title-with-help">
              <h3 class="panel-title">防间谍批量核查</h3>
              ${renderHelpTipBtn('自动识别 14 天内战前退部、频繁跳槽、友盟自己人身份与 13 盟共享/本地黑名单命中')}
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
              ${allyDirCount > 0 ? `<span class="pill pill-emerald" title="13盟友军库">${allyDirCount}友军</span>` : ''}
              <span class="pill pill-sapphire" title="全盟+本地黑名单数">${mergedBlCount}黑</span>
            </div>
          </div>

          <div class="form-grid-2">
            <div>
              <div class="field-label"><span>自家部落</span></div>
              <div class="input-row-stack">
                <input class="neu-inset text-input" id="spyOwnClanInput" placeholder="输入全服任意部落 #标签，如 #2RUUUJ8JJ" value="${escapeHtml(state.clanTag)}" />
                <button type="button" class="neu-btn neu-btn-sapphire" id="btnAutoDetectOpponent" ${it.spyDetecting ? 'disabled' : ''}>
                  ${it.spyDetecting ? '检测中...' : '检测当前对手'}
                </button>
              </div>
            </div>

            <div>
              <div class="field-label"><span>当前对手</span></div>
              <input class="neu-inset text-input" id="spyEnemyClanInput" placeholder="自动检测或输入全服 #对手标签" value="${escapeHtml(state.enemyClanTag)}" />
            </div>
          </div>

          <div>
            <div class="field-label"><span>待核查玩家（支持全服任意 #标签免费查询）</span></div>
            <textarea class="neu-inset json-textarea" style="min-height:84px" id="spyPlayersInput" placeholder="每行一个全服任意玩家 #标签（示范盟可输昵称）&#10;例如：#QCLJJRU08">${escapeHtml(it.spyPlayerInput)}</textarea>
            <div id="spySuggestSlot">${renderAuditAllySuggestHtml('spy', it.spyPlayerInput)}</div>
          </div>

          <div>
            <button type="button" class="neu-btn neu-btn-gold btn-full" id="btnRunSpyCheck" ${it.spyLoading ? 'disabled' : ''}>
              ${uiIcon('spy', 15)}<span>${it.spyLoading ? '追踪中...' : '开始查间谍'}</span>
            </button>
          </div>

          ${it.spyError ? `<div class="error-banner">${escapeHtml(it.spyError)}</div>` : ''}
        </div>
      </div>

      <div class="bento-main">
        ${
          it.spyLoading
            ? '<div class="neu-card loading-box"><span class="spinner"></span><span>正在追踪玩家进退历史并比对黑名单...</span></div>'
            : it.spyResults.length > 0
              ? it.spyResults
                  .map((r) => {
                    const pillCls =
                      r.riskLevel === 'HIGH' ? 'pill-crimson' : r.riskLevel === 'MEDIUM' ? 'pill-gold' : 'pill-emerald';
                    const isBlacklisted = Boolean(r.blacklistHit);
                    const isAllyOwn = Boolean(r.allyHit && !isBlacklisted && r.riskLevel !== 'HIGH');
                    return `
                      <article class="neu-card risk-card risk-${r.riskLevel}${isAllyOwn ? ' ally-verified' : ''}">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0">
                            ${
                              isAllyOwn
                                ? `<span class="pill pill-ally-verified">✓ 友盟自己人 · ${escapeHtml(r.allyHit.clanName || r.allyHit.clanTag)}</span>`
                                : `<span class="pill ${pillCls}">${escapeHtml(r.riskLabel)}</span>`
                            }
                            <strong style="font-size:16px">${escapeHtml(r.playerName || r.playerTag)}</strong>
                            <span class="pill pill-muted">${escapeHtml(r.playerTag)}</span>
                            ${r.latestTh ? `<span class="pill pill-gold">TH${r.latestTh}</span>` : ''}
                            ${
                              isBlacklisted
                                ? r.blacklistHit.shared
                                  ? `<span class="pill pill-crimson pill-alliance-bl">🛡 全盟黑名单 · ${escapeHtml(r.blacklistHit.category || '黑名单')}</span>`
                                  : `<span class="pill pill-crimson">⚠ 黑名单 · ${escapeHtml(r.blacklistHit.category || '黑名单')}</span>`
                                : ''
                            }
                          </div>
                          <div style="display:flex;gap:8px;align-items:center;flex-shrink:0">
                            <span class="pill pill-muted">风险 ${r.score}</span>
                            ${
                              r.blacklistHit?.shared
                                ? ''
                                : `<button type="button" class="neu-pill-btn" style="color:${isBlacklisted ? 'var(--text-soft)' : 'var(--crimson)'}" data-quick-blacklist-tag="${escapeHtml(r.playerTag)}" data-quick-blacklist-name="${escapeHtml(r.playerName || r.playerTag)}" data-quick-blacklist-cat="间谍嫌疑" data-quick-blacklist-reason="${escapeHtml(r.reasons[0] || '查间谍标记')}">
                                     ${isBlacklisted ? '取消拉黑' : '拉黑'}
                                   </button>`
                            }
                          </div>
                        </div>

                        <ul class="reason-list">
                          ${r.reasons.map((msg) => `<li>${escapeHtml(msg)}</li>`).join('')}
                        </ul>

                        <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--text-soft)">
                          <span class="pill pill-muted">30天跳槽 ${r.recent30dHops}</span>
                          <span class="pill pill-muted">累计跳槽 ${r.totalHops}</span>
                          <span class="pill pill-muted">敌方关联 ${r.matchedEnemyEvents.length}</span>
                        </div>

                        ${
                          r.timeline.length > 0
                            ? `<details class="army-details" ${r.riskLevel === 'HIGH' ? 'open' : ''}>
                                 <summary>
                                   <span>进退时间线（最近 ${r.timeline.length} 条）</span>
                                   <span style="font-size:11px;opacity:0.75">展开 ▾</span>
                                 </summary>
                                 <div class="timeline-list" style="margin-top:8px">
                                   ${r.timeline
                                     .map(
                                       (ev) => `
                                       <div class="timeline-item ${ev.isEnemy ? 'enemy-hit' : ''}">
                                         <span class="timeline-dot ${ev.type === 'join' ? 'join' : 'leave'}"></span>
                                         <div style="min-width:0;flex:1">
                                           <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
                                             <strong>${escapeHtml(ev.typeLabel)} ${escapeHtml(ev.clanName || ev.clanTag || '未知部落')}</strong>
                                             <span style="font-size:11.5px;color:var(--text-muted)">${escapeHtml(ev.dateText || ev.time || '')}${ev.daysAgo !== null ? ` (${ev.daysAgo}天前)` : ''}</span>
                                           </div>
                                           <div style="font-size:11.5px;color:var(--text-soft)">
                                             ${escapeHtml(ev.clanTag || '')}
                                             ${ev.isEnemy ? '<span class="pill pill-crimson" style="margin-left:6px">敌方</span>' : ''}
                                             ${ev.isOwn ? '<span class="pill pill-sapphire" style="margin-left:6px">自家</span>' : ''}
                                           </div>
                                         </div>
                                       </div>
                                     `
                                     )
                                     .join('')}
                                 </div>
                               </details>`
                            : ''
                        }
                      </article>
                    `;
                  })
                  .join('')
              : '<div class="neu-card empty-box" style="padding:36px 20px"><div class="empty-title">输入对手与玩家标签，一键揪出潜伏间谍</div></div>'
        }
      </div>
    </div>
  `;
}

function getActiveWarReportSummary() {
  const report = state.intel.warReport;
  const expectedTag = normalizeTag(state.intel.warSearchTag || state.clanTag);
  const reportTag = normalizeTag(report?.clanTag || state.intel.warSummary?.clanTag);
  if (expectedTag && reportTag && reportTag !== expectedTag) {
    return null;
  }
  if (!report) return state.intel.warSummary;
  if (state.intel.warMode === 'cwl') return report.cwl;
  if (state.intel.warMode === 'regular') return report.regular;
  return report.regular.warCount > 0 ? report.regular : report.cwl;
}

function extractMaxWinStreak(records) {
  if (!records || typeof records !== 'object') return 0;
  const raw =
    records.warWinStreak?.value ??
    records.warWinStreak?.count ??
    records.warWinStreak ??
    records.maxWarWinStreak ??
    0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function formatSignedDiff(val) {
  const num = Number(val) || 0;
  if (num > 0) return { text: `+${num.toFixed(2)}`, cls: 'val-pos' };
  if (num < 0) return { text: num.toFixed(2), cls: 'val-neg' };
  return { text: '0.00', cls: 'val-muted' };
}

function formatFixed2(val) {
  const num = Number(val) || 0;
  return num.toFixed(2);
}

function sortWarRows(rows, sortKey, sortDir, isCombined = false) {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sortKey === 'name') {
      const cmp = String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
      if (cmp !== 0) return cmp * dir;
    } else if (sortKey === 'inClan') {
      const av = a.inClan === true ? 2 : a.inClan === false ? 0 : 1;
      const bv = b.inClan === true ? 2 : b.inClan === false ? 0 : 1;
      if (av !== bv) return (av - bv) * dir;
    } else {
      const av = Number(a[sortKey]) || 0;
      const bv = Number(b[sortKey]) || 0;
      if (av !== bv) return (av - bv) * dir;
    }
    // 次级稳定排序
    if (isCombined) {
      if ((b.overallTrueAvgStars || 0) !== (a.overallTrueAvgStars || 0)) {
        return (b.overallTrueAvgStars || 0) - (a.overallTrueAvgStars || 0);
      }
      return (b.totalWars || 0) - (a.totalWars || 0);
    }
    if ((b.trueAvgStars || 0) !== (a.trueAvgStars || 0)) {
      return (b.trueAvgStars || 0) - (a.trueAvgStars || 0);
    }
    if ((b.tripleRate || 0) !== (a.tripleRate || 0)) {
      return (b.tripleRate || 0) - (a.tripleRate || 0);
    }
    return (b.actualAttacks || 0) - (a.actualAttacks || 0);
  });
}

function renderSortableTh(label, key, currentKey, currentDir, extraClass = '', fullTitle = '') {
  const isSorted = currentKey === key;
  const arrow = isSorted ? `<span class="sort-arrow">${currentDir === 'asc' ? '▴' : '▾'}</span>` : '';
  const cls = [extraClass, isSorted ? 'is-sorted' : ''].filter(Boolean).join(' ');
  const tipLabel = fullTitle || label;
  return `<th class="${cls}" data-table-sort="${escapeHtml(key)}" title="点击按「${escapeHtml(tipLabel)}」排序">${escapeHtml(label)}${arrow}</th>`;
}

function renderWarBucketTable(members, { isCwl, hasLiveRoster, sortKey, sortDir }) {
  const recentColLabel = isCwl ? '当季' : '近5场';
  return `
    <div class="pro-table-wrap">
      <table class="pro-data-table" aria-label="${isCwl ? 'CWL联赛战' : '普通部落战'}成员攻防总表">
        <thead>
          <tr>
            ${renderSortableTh('# / 玩家', 'name', sortKey, sortDir, 'col-sticky', '玩家昵称')}
            ${renderSortableTh(isCwl ? '当季上场' : '近5场', 'latestRounds', sortKey, sortDir, '', isCwl ? '当季上场轮次' : '近5场参战')}
            ${renderSortableTh('参战', 'warsParticipated', sortKey, sortDir, '', '总参战场次')}
            ${renderSortableTh('出刀/应打', 'actualAttacks', sortKey, sortDir, '', '实际进攻/应出刀')}
            ${renderSortableTh('漏刀', 'missedAttacks', sortKey, sortDir, '', '漏刀次数')}
            ${renderSortableTh('三星率', 'tripleRate', sortKey, sortDir, '', '三星次数与三星率')}
            ${renderSortableTh('二星率', 'twoStarRate', sortKey, sortDir, '', '二星次数与二星率')}
            ${renderSortableTh('一星率', 'oneStarRate', sortKey, sortDir, '', '一星次数与一星率')}
            ${renderSortableTh('零星率', 'zeroStarRate', sortKey, sortDir, '', '零星次数与零星率')}
            ${renderSortableTh('平均星', 'avgStars', sortKey, sortDir, '', '平均星数')}
            ${renderSortableTh('真实均星', 'trueAvgStars', sortKey, sortDir, '', '真实均星（含漏刀）')}
            ${renderSortableTh('防守均星', 'avgDefenseStars', sortKey, sortDir, '', '防守均星')}
            ${renderSortableTh('攻防星差', 'netStarDiff', sortKey, sortDir, '', '攻防星差')}
            ${renderSortableTh('摧毁率', 'avgDestruction', sortKey, sortDir, '', '平均摧毁率')}
          </tr>
        </thead>
        <tbody>
          ${members
            .map((m, idx) => {
              const diff = formatSignedDiff(m.netStarDiff);
              const isElite = (Number(m.trueAvgStars) || 0) >= 2.7 && (Number(m.actualAttacks) || 0) > 0;
              const leftBadge =
                hasLiveRoster && m.inClan === false
                  ? '<span class="tbl-mini-tag left-clan">离部</span>'
                  : '';
              return `
                <tr>
                  <td class="col-sticky">
                    <div class="tbl-player-cell">
                      <span class="tbl-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>
                      <div class="tbl-player-meta">
                        <span class="tbl-player-name" title="${escapeHtml(m.name)} (${escapeHtml(m.tag || '')})">${escapeHtml(m.name)}</span>
                        <span class="tbl-player-sub">
                          ${m.th ? `<span class="tbl-mini-tag">TH${m.th}</span>` : ''}
                          ${leftBadge}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td>${Number(m.latestRounds || 0)}</td>
                  <td>${Number(m.warsParticipated || 0)}</td>
                  <td>${Number(m.actualAttacks || 0)}/${Number(m.expectedAttacks || 0)}</td>
                  <td>${m.missedAttacks > 0 ? `<span class="tbl-miss-badge">${m.missedAttacks}</span>` : '<span class="val-muted">0</span>'}</td>
                  <td><span class="${(Number(m.tripleRate) || 0) >= 60 ? 'val-pos' : ''}">${Number(m.triples || 0)} (${Number(m.tripleRate || 0)}%)</span>${(() => {
                    if (!m.th || !(Number(m.actualAttacks || 0) > 0)) return '';
                    const b = computeWarBenchmarkDelta(m.tripleRate, m.th, state.globalMeta?.warBenchmarks);
                    if (!b || !b.signedDelta) return '';
                    const toneCls = b.tone === 'pos' ? 'is-pos' : b.tone === 'neg' ? 'is-neg' : 'is-neu is-neutral';
                    return `<span class="tbl-bench-delta ${toneCls}" title="${escapeHtml(b.detailLabel)}">${escapeHtml(b.signedDelta)}</span>`;
                  })()}</td>
                  <td>${Number(m.twoStars || 0)} (${Number(m.twoStarRate || 0)}%)</td>
                  <td>${Number(m.oneStars || 0)} (${Number(m.oneStarRate || 0)}%)</td>
                  <td>${Number(m.zeroStars || 0)} (${Number(m.zeroStarRate || 0)}%)</td>
                  <td class="val-strong">${formatFixed2(m.avgStars)}</td>
                  <td><span class="${isElite ? 'val-elite' : 'val-strong'}">${formatFixed2(m.trueAvgStars)}</span></td>
                  <td>${formatFixed2(m.avgDefenseStars)}</td>
                  <td class="${diff.cls}">${diff.text}</td>
                  <td>${Number(m.avgDestruction || 0)}%</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderCombinedTable(rows, { hasLiveRoster, sortKey, sortDir }) {
  return `
    <div class="pro-table-wrap">
      <table class="pro-data-table" aria-label="普通战与CWL联赛综合对比大表">
        <thead>
          <tr>
            ${renderSortableTh('# / 玩家', 'name', sortKey, sortDir, 'col-sticky', '玩家昵称')}
            ${renderSortableTh('大本', 'th', sortKey, sortDir, 'col-center', '大本等级')}
            ${renderSortableTh('状态', 'inClan', sortKey, sortDir, 'col-center', '在部状态')}
            ${renderSortableTh('普通战', 'regWars', sortKey, sortDir, '', '普通战参战场次')}
            ${renderSortableTh('普三星%', 'regTripleRate', sortKey, sortDir, '', '普通战三星率')}
            ${renderSortableTh('普真均星', 'regTrueAvgStars', sortKey, sortDir, '', '普通战真实均星')}
            ${renderSortableTh('普星差', 'regNetDiff', sortKey, sortDir, '', '普通战攻防星差')}
            ${renderSortableTh('联赛', 'cwlWars', sortKey, sortDir, '', 'CWL 联赛参战轮次')}
            ${renderSortableTh('当季', 'cwlLatestRounds', sortKey, sortDir, '', '当季 CWL 上场轮次')}
            ${renderSortableTh('联三星%', 'cwlTripleRate', sortKey, sortDir, '', '联赛三星率')}
            ${renderSortableTh('联真均星', 'cwlTrueAvgStars', sortKey, sortDir, '', '联赛真实均星')}
            ${renderSortableTh('联星差', 'cwlNetDiff', sortKey, sortDir, '', '联赛攻防星差')}
            ${renderSortableTh('综真均星', 'overallTrueAvgStars', sortKey, sortDir, '', '综合真实均星')}
            ${renderSortableTh('综星差', 'overallNetDiff', sortKey, sortDir, '', '综合攻防星差')}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((m, idx) => {
              const regDiff = formatSignedDiff(m.regNetDiff);
              const cwlDiff = formatSignedDiff(m.cwlNetDiff);
              const allDiff = formatSignedDiff(m.overallNetDiff);
              const regElite = (Number(m.regTrueAvgStars) || 0) >= 2.7 && (Number(m.regWars) || 0) > 0;
              const cwlElite = (Number(m.cwlTrueAvgStars) || 0) >= 2.7 && (Number(m.cwlWars) || 0) > 0;
              const allElite = (Number(m.overallTrueAvgStars) || 0) >= 2.7 && (Number(m.totalWars) || 0) > 0;
              const statusHtml =
                m.inClan === true
                  ? '<span class="tbl-mini-tag in-clan">在部</span>'
                  : m.inClan === false
                    ? '<span class="tbl-mini-tag left-clan">离部</span>'
                    : '<span class="val-muted">-</span>';
              return `
                <tr>
                  <td class="col-sticky">
                    <div class="tbl-player-cell">
                      <span class="tbl-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>
                      <span class="tbl-player-name" title="${escapeHtml(m.name)} (${escapeHtml(m.tag || '')})">${escapeHtml(m.name)}</span>
                    </div>
                  </td>
                  <td class="col-center">${m.th ? `<span class="tbl-mini-tag">TH${m.th}</span>` : '-'}</td>
                  <td class="col-center">${statusHtml}</td>
                  <td>${m.regWars > 0 ? `${m.regWars}场` : '<span class="val-muted">0</span>'}</td>
                  <td>${m.regWars > 0 ? `${Number(m.regTripleRate || 0)}%` : '<span class="val-muted">-</span>'}</td>
                  <td>${m.regWars > 0 ? `<span class="${regElite ? 'val-elite' : 'val-strong'}">${formatFixed2(m.regTrueAvgStars)}</span>` : '<span class="val-muted">-</span>'}</td>
                  <td class="${m.regWars > 0 ? regDiff.cls : 'val-muted'}">${m.regWars > 0 ? regDiff.text : '-'}</td>
                  <td>${m.cwlWars > 0 ? `${m.cwlWars}轮` : '<span class="val-muted">0</span>'}</td>
                  <td>${m.cwlLatestRounds > 0 ? `${m.cwlLatestRounds}轮` : '<span class="val-muted">0</span>'}</td>
                  <td>${m.cwlWars > 0 ? `${Number(m.cwlTripleRate || 0)}%` : '<span class="val-muted">-</span>'}</td>
                  <td>${m.cwlWars > 0 ? `<span class="${cwlElite ? 'val-elite' : 'val-strong'}">${formatFixed2(m.cwlTrueAvgStars)}</span>` : '<span class="val-muted">-</span>'}</td>
                  <td class="${m.cwlWars > 0 ? cwlDiff.cls : 'val-muted'}">${m.cwlWars > 0 ? cwlDiff.text : '-'}</td>
                  <td>${m.totalWars > 0 ? `<span class="${allElite ? 'val-elite' : 'val-strong'}">${formatFixed2(m.overallTrueAvgStars)}</span>` : '<span class="val-muted">-</span>'}</td>
                  <td class="${m.totalWars > 0 ? allDiff.cls : 'val-muted'}">${m.totalWars > 0 ? allDiff.text : '-'}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderWarBucketCards(members, { isCwl, hasLiveRoster }) {
  return `
    <div class="member-list">
      ${members
        .map((m, idx) => {
          const diff = formatSignedDiff(m.netStarDiff);
          return `
            <div class="neu-card-sm member-card-pro">
              <div class="member-card-top">
                <div class="member-name-group">
                  <span class="tbl-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>
                  <strong class="member-name">${escapeHtml(m.name)}</strong>
                  ${m.th ? `<span class="pill pill-muted">TH${m.th}</span>` : ''}
                  ${hasLiveRoster && m.inClan === false ? '<span class="tbl-mini-tag left-clan">离部</span>' : ''}
                </div>
                <div class="member-miss-cell">
                  ${m.missedAttacks > 0 ? `<span class="pill pill-crimson">漏 ${m.missedAttacks} 刀</span>` : '<span class="pill pill-emerald">满勤</span>'}
                </div>
              </div>
              <div class="member-card-metrics">
                <div class="member-card-metric">
                  <span class="member-card-metric-k">真实均星</span>
                  <span class="member-card-metric-v" style="color:${m.trueAvgStars >= 2.7 ? '#047857' : 'var(--sapphire)'}">${formatFixed2(m.trueAvgStars)}★</span>
                </div>
                <div class="member-card-metric">
                  <span class="member-card-metric-k">攻防星差</span>
                  <span class="member-card-metric-v ${diff.cls}">${diff.text}</span>
                </div>
                <div class="member-card-metric">
                  <span class="member-card-metric-k">三星率</span>
                  <span class="member-card-metric-v" style="color:${m.tripleRate >= 60 ? '#059669' : 'var(--text)'}">${m.tripleRate}% (${m.triples})</span>
                </div>
                <div class="member-card-metric">
                  <span class="member-card-metric-k">${isCwl ? '联赛出刀' : '出刀/防守'}</span>
                  <span class="member-card-metric-v" style="color:var(--text-soft)">${m.actualAttacks}/${m.expectedAttacks} · 防${formatFixed2(m.avgDefenseStars)}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderCombinedCards(rows, { hasLiveRoster }) {
  return `
    <div class="member-list">
      ${rows
        .map((m, idx) => {
          const allDiff = formatSignedDiff(m.overallNetDiff);
          const regDiff = formatSignedDiff(m.regNetDiff);
          const cwlDiff = formatSignedDiff(m.cwlNetDiff);
          return `
            <div class="neu-card-sm member-card-pro">
              <div class="member-card-top">
                <div class="member-name-group">
                  <span class="tbl-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>
                  <strong class="member-name">${escapeHtml(m.name)}</strong>
                  ${m.th ? `<span class="pill pill-muted">TH${m.th}</span>` : ''}
                  ${m.inClan === true ? '<span class="tbl-mini-tag in-clan">在部</span>' : m.inClan === false ? '<span class="tbl-mini-tag left-clan">离部</span>' : ''}
                </div>
                <span class="pill ${m.overallNetDiff >= 0 ? 'pill-emerald' : 'pill-crimson'}">综合星差 ${allDiff.text}</span>
              </div>
              <div class="member-card-metrics">
                <div class="member-card-metric">
                  <span class="member-card-metric-k">普通战 (${m.regWars}场)</span>
                  <span class="member-card-metric-v">${m.regWars > 0 ? `${formatFixed2(m.regTrueAvgStars)}★` : '-'}</span>
                </div>
                <div class="member-card-metric">
                  <span class="member-card-metric-k">普通星差</span>
                  <span class="member-card-metric-v ${m.regWars > 0 ? regDiff.cls : 'val-muted'}">${m.regWars > 0 ? regDiff.text : '-'}</span>
                </div>
                <div class="member-card-metric">
                  <span class="member-card-metric-k">联赛 (${m.cwlWars}轮)</span>
                  <span class="member-card-metric-v">${m.cwlWars > 0 ? `${formatFixed2(m.cwlTrueAvgStars)}★` : '-'}</span>
                </div>
                <div class="member-card-metric">
                  <span class="member-card-metric-k">联赛星差</span>
                  <span class="member-card-metric-v ${m.cwlWars > 0 ? cwlDiff.cls : 'val-muted'}">${m.cwlWars > 0 ? cwlDiff.text : '-'}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function hasLiveCwlArchiveData(group) {
  return Boolean(
    group &&
      typeof group === 'object' &&
      Array.isArray(group.clans) &&
      group.clans.length > 0 &&
      Array.isArray(group.rounds) &&
      group.rounds.length > 0 &&
      group.state &&
      group.state !== 'notInWar'
  );
}

function renderCwlRoundCell(cell) {
  if (!cell) return '<span class="cwl-cell cwl-c-bench">·</span>';
  if (cell.status === 'played') {
    const s = Number(cell.stars) || 0;
    const cls = s >= 3 ? 'cwl-c-3' : s === 2 ? 'cwl-c-2' : s === 1 ? 'cwl-c-1' : 'cwl-c-0';
    const tip = cell.destruction !== undefined ? ` title="${s}★ · ${cell.destruction}%"` : '';
    return `<span class="cwl-cell ${cls}"${tip}>${escapeHtml(cell.label || `${s}★`)}</span>`;
  }
  if (cell.status === 'missed') {
    return `<span class="cwl-cell cwl-c-miss">${escapeHtml(cell.label || '漏刀')}</span>`;
  }
  if (cell.status === 'pending') {
    return `<span class="cwl-cell cwl-c-pend">${escapeHtml(cell.label || '待出')}</span>`;
  }
  if (cell.status === 'unscheduled') {
    return `<span class="cwl-cell cwl-c-unsched" title="尚未排期">${escapeHtml(cell.label || '待定')}</span>`;
  }
  return `<span class="cwl-cell cwl-c-bench">${escapeHtml(cell.label || '休')}</span>`;
}

function renderCwlArchiveCard(cwl) {
  const it = state.intel;
  const analysis = it.cwlArchiveAnalysis;
  const seasons = cwl?.seasonsSummary || [];
  const subTab = it.cwlSubTab || 'standings';

  // 优先使用当前所选赛季的 cwlArchiveAnalysis（严格归属本部落成员）生成额外奖章推荐名单，切赛季时同步切换
  let displayRecommended = [];
  let displayRuleNote = cwl?.ruleNote || '';
  if (analysis && Array.isArray(analysis.substitutions) && analysis.substitutions.length > 0) {
    const activeSubs = analysis.substitutions.filter(
      (m) => (m.attacksUsed || 0) > 0 || (m.roundsPlayed || 0) > 0
    );
    const sourcePool = activeSubs.length > 0 ? activeSubs : analysis.substitutions;
    const ranked = [...sourcePool]
      .sort((a, b) => {
        const af = a.attacksUsed > 0 && a.missedAttacks === 0 ? 1 : 0;
        const bf = b.attacksUsed > 0 && b.missedAttacks === 0 ? 1 : 0;
        if (bf !== af) return bf - af;
        if (a.missedAttacks !== b.missedAttacks) return a.missedAttacks - b.missedAttacks;
        if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
        if ((b.avgDestruction || 0) !== (a.avgDestruction || 0)) {
          return (b.avgDestruction || 0) - (a.avgDestruction || 0);
        }
        return (b.attacksUsed || 0) - (a.attacksUsed || 0);
      })
      .slice(0, it.cwlBonusCount);
    displayRecommended = ranked.map((m, idx) => ({
      rank: idx + 1,
      name: m.name,
      th: m.th,
      reason:
        m.attacksUsed > 0 && m.missedAttacks === 0
          ? `满勤 ${m.attacksUsed} 刀 · ${m.totalStars}★ (${m.avgDestruction}%)`
          : m.missedAttacks > 0
            ? `出 ${m.attacksUsed} 刀(漏${m.missedAttacks}) · ${m.totalStars}★`
            : '联赛大名单成员（待出刀）'
    }));
    if (displayRecommended.length > 0) {
      const slotHint =
        analysis.medalEstimate?.totalBonusSlots > 0
          ? `本赛季可发 ${analysis.medalEstimate.totalBonusSlots} 份额外奖章，`
          : '';
      const seasonLabel = analysis.season || it.cwlSelectedSeason || cwl?.season || '当前赛季';
      displayRuleNote = `${slotHint}以下基于 ${seasonLabel} 本部落真实出刀按「满勤无漏刀 → 总星数 → 场均摧毁」推荐前 ${it.cwlBonusCount} 名。`;
    }
  } else if (Array.isArray(cwl?.recommendedList) && cwl.recommendedList.length > 0) {
    displayRecommended = cwl.recommendedList;
  }

  let bodyHtml = '';
  if (subTab === 'standings') {
    if (it.cwlArchiveLoading) {
      bodyHtml =
        '<div class="loading-box" style="padding:22px 12px"><span class="spinner"></span><span>正在拉取 CWL 同组 8 部落档案...</span></div>';
    } else if (it.cwlArchiveError) {
      bodyHtml = `<div class="error-banner">${escapeHtml(it.cwlArchiveError)}</div>`;
    } else if (analysis && Array.isArray(analysis.standings) && analysis.standings.length > 0) {
      const med = analysis.medalEstimate || {};
      bodyHtml = `
        <div class="stat-grid-3">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">本部落排名</span>
            <span class="stat-tile-val" style="color:var(--elixir)">${med.ownRank ? `第 ${med.ownRank} 名` : '-'}</span>
            <span class="stat-tile-sub">${escapeHtml(med.leagueName || cwl?.leagueName || 'CWL 小组')}</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">满 8★ 基础奖章</span>
            <span class="stat-tile-val" style="color:var(--gold)">${med.baseMedals8Stars ? `${med.baseMedals8Stars} 枚` : '-'}</span>
            <span class="stat-tile-sub">0★拿20% · 每星+10%</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">可发额外奖章</span>
            <span class="stat-tile-val" style="color:var(--emerald)">${Number(med.totalBonusSlots || 0)} 人</span>
            <span class="stat-tile-sub">保底${Number(med.guaranteedBonusSlots || 0)} + 胜场${Number(med.winBonusSlots || 0)}</span>
          </div>
        </div>

        <div class="table-scroll-hint">
          <span>含每场胜利 +10 奖星 · 标金行为本部落</span>
          <span>共 ${analysis.standings.length} 个部落</span>
        </div>

        <div class="pro-table-wrap">
          <table class="pro-data-table" aria-label="CWL同组8部落升降级积分榜">
            <thead>
              <tr>
                <th class="col-sticky"># / 部落名</th>
                <th class="col-center">胜-平-负</th>
                <th>进攻星</th>
                <th>胜场奖星</th>
                <th>总星★</th>
                <th>总摧毁率</th>
              </tr>
            </thead>
            <tbody>
              ${analysis.standings
                .map((row) => {
                  const zoneCls =
                    row.zone === 'promote'
                      ? 'cwl-zone-promote'
                      : row.zone === 'demote'
                        ? 'cwl-zone-demote'
                        : 'cwl-zone-stay';
                  return `
                    <tr class="${row.isOwn ? 'cwl-own-row' : ''}">
                      <td class="col-sticky">
                        <div class="tbl-player-cell">
                          <span class="tbl-rank ${row.rank <= 3 ? 'top3' : ''}">${row.rank}</span>
                          <div class="tbl-player-meta">
                            <span class="tbl-player-name" title="${escapeHtml(row.name)} (${escapeHtml(row.tag)})">${escapeHtml(row.name || row.tag)}</span>
                            <span class="tbl-player-sub">
                              <span class="cwl-zone-tag ${zoneCls}">${escapeHtml(row.zoneLabel || '保级区')}</span>
                              ${row.isOwn ? '<span class="cwl-own-badge">本部落</span>' : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td class="col-center">${row.wins}-${row.ties}-${row.losses}</td>
                      <td>${row.attackStars}</td>
                      <td class="val-pos">+${row.winBonusStars}</td>
                      <td class="val-strong" style="color:var(--gold)">${row.totalStars}★</td>
                      <td>${Number(row.totalDestruction || 0).toFixed(2)}%</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      bodyHtml =
        '<div class="empty-box" style="padding:24px 12px"><div class="empty-title">暂无该赛季小组积分榜明细</div><div>可在上方下拉框切换其他历史 CWL 赛季查看完整 8 部落排名。</div></div>';
    }
  } else if (subTab === 'matrix') {
    if (it.cwlArchiveLoading) {
      bodyHtml =
        '<div class="loading-box" style="padding:22px 12px"><span class="spinner"></span><span>正在构建 R1~R7 轮换矩阵...</span></div>';
    } else if (analysis) {
      const roundMatches = Array.isArray(analysis.roundMatches) ? analysis.roundMatches : [];
      const subs = Array.isArray(analysis.substitutions) ? analysis.substitutions : [];
      const reachedCount = subs.filter((m) => m.reached8Stars).length;
      bodyHtml = `
        ${
          roundMatches.length > 0
            ? `<div class="cwl-rounds-grid">
                 ${roundMatches
                   .map((rm) => {
                     const badgeCls =
                       rm.result === 'win'
                         ? 'pill-emerald'
                         : rm.result === 'loss'
                           ? 'pill-crimson'
                           : rm.result === 'inWar'
                             ? 'pill-sapphire'
                             : 'pill-gold';
                     return `
                       <div class="neu-card-sm cwl-round-card ${escapeHtml(rm.result || 'upcoming')}">
                         <div class="cwl-round-head">
                           <span>R${rm.round}</span>
                           <span class="pill ${badgeCls}" style="padding:2px 7px;font-size:10.5px">${escapeHtml(rm.resultLabel || '待开')}</span>
                         </div>
                         <div class="cwl-round-opp" title="${escapeHtml(rm.opponentName || '')}">vs ${escapeHtml(rm.opponentName || '待定')}</div>
                         <div class="cwl-round-score">
                           <strong>${rm.ownStars}★ (${Number(rm.ownDestruction || 0).toFixed(1)}%)</strong>
                           <span>${rm.opponentStars}★</span>
                         </div>
                       </div>
                     `;
                   })
                   .join('')}
               </div>`
            : ''
        }

        <div class="table-scroll-hint">
          <span>满 8★ 拿满 100% 奖章（已达标 ${reachedCount}/${subs.length} 人）</span>
          <span>左右滑动看 R1~R7</span>
        </div>

        ${
          subs.length > 0
            ? `<div class="pro-table-wrap">
                 <table class="pro-data-table" aria-label="CWL 7轮换人替补矩阵">
                   <thead>
                     <tr>
                       <th class="col-sticky"># / 玩家</th>
                       <th class="col-center">8★奖章</th>
                       <th>上场</th>
                       <th>总星</th>
                       <th class="col-center">R1</th>
                       <th class="col-center">R2</th>
                       <th class="col-center">R3</th>
                       <th class="col-center">R4</th>
                       <th class="col-center">R5</th>
                       <th class="col-center">R6</th>
                       <th class="col-center">R7</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${subs
                       .map((m, idx) => {
                         const cells = Array.isArray(m.cells) ? m.cells : [];
                         return `
                           <tr>
                             <td class="col-sticky">
                               <div class="tbl-player-cell">
                                 <span class="tbl-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>
                                 <div class="tbl-player-meta">
                                   <span class="tbl-player-name" title="${escapeHtml(m.name)} (${escapeHtml(m.tag)})">${escapeHtml(m.name)}</span>
                                   <span class="tbl-player-sub">
                                     ${m.th ? `<span class="tbl-mini-tag">TH${m.th}</span>` : ''}
                                     ${m.missedAttacks > 0 ? `<span class="tbl-mini-tag left-clan">漏${m.missedAttacks}</span>` : ''}
                                   </span>
                                 </div>
                               </div>
                             </td>
                             <td class="col-center">
                               ${m.reached8Stars ? '<span class="cwl-medal-done">100% ✓</span>' : `<span class="cwl-medal-prog">${Number(m.medalPercent || 20)}%</span>`}
                             </td>
                             <td>${Number(m.roundsPlayed || 0)}轮</td>
                             <td class="val-strong" style="color:${m.reached8Stars ? '#047857' : 'var(--text)'}">${Number(m.totalStars || 0)}★</td>
                             ${Array.from({ length: 7 }, (_, rIdx) => `<td class="col-center">${renderCwlRoundCell(cells[rIdx])}</td>`).join('')}
                           </tr>
                         `;
                       })
                       .join('')}
                   </tbody>
                 </table>
               </div>`
            : '<div class="empty-box" style="padding:24px 12px"><div class="empty-title">暂无轮换明细数据</div></div>'
        }
      `;
    } else {
      bodyHtml =
        '<div class="empty-box" style="padding:24px 12px"><div class="empty-title">暂无 7 轮换人矩阵</div><div>请选择一个包含详细对阵的 CWL 赛季。</div></div>';
    }
  } else {
    // subTab === 'bonus'
    bodyHtml = it.cwlArchiveLoading
      ? '<div class="loading-box" style="padding:22px 12px"><span class="spinner"></span><span>正在加载所选赛季的本部落出刀与奖章推荐...</span></div>'
      : `
      <div class="chip-grid-5">
        ${[4, 5, 6, 7, 8].map((n) => `<button type="button" class="chip ${it.cwlBonusCount === n ? 'active-elixir' : ''}" data-cwl-bonus="${n}">${n} 人</button>`).join('')}
      </div>

      <div class="neu-inset" style="padding:11px 14px;font-size:12.5px;color:var(--text-soft)">
        ${escapeHtml(displayRuleNote)}
      </div>

      ${
        displayRecommended.length > 0
          ? `<div class="member-list">
               ${displayRecommended
                 .map(
                   (m) => `
                   <div class="neu-card-sm" style="padding:11px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                     <div style="display:flex;align-items:center;gap:8px;min-width:0">
                       <span class="pill pill-gold">#${escapeHtml(m.rank)}</span>
                       <strong>${escapeHtml(m.name)}</strong>
                       ${m.th ? `<span class="pill pill-muted">TH${escapeHtml(m.th)}</span>` : ''}
                     </div>
                     <span class="pill pill-emerald">${escapeHtml(m.reason)}</span>
                   </div>
                 `
                 )
                 .join('')}
             </div>`
          : ''
      }

      ${
        seasons.length > 0
          ? `<div class="war-cards-grid">
               ${seasons
                 .slice(0, 6)
                 .map(
                   (s) => `
                 <div class="neu-card-sm war-history-card">
                   <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                     <strong>${escapeHtml(s.season || '未知赛季')}</strong>
                     <span class="pill pill-elixir">${escapeHtml(s.leagueName)}</span>
                   </div>
                   <div style="font-size:12.5px;color:var(--text-soft)">
                     ${s.rank ? `第 ${escapeHtml(s.rank)} 名 · ` : ''}${escapeHtml(s.stars)}★ · ${escapeHtml(s.destruction)}%
                   </div>
                   <div style="font-size:12px;color:var(--text-muted)">
                     战绩：${escapeHtml(s.rounds.won)}胜 ${escapeHtml(s.rounds.tied)}平 ${escapeHtml(s.rounds.lost)}负
                   </div>
                 </div>
               `
                 )
                 .join('')}
             </div>`
          : '<div style="font-size:12.5px;color:var(--text-muted)">暂无历史 CWL 赛季数据。</div>'
      }
    `;
  }

  return `
    <div class="neu-card panel-card">
      <div class="panel-head">
        <div style="min-width:0">
          <h3 class="panel-title">CWL 小组赛积分榜 & 7 轮换人</h3>
          <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(analysis?.medalEstimate?.leagueName || cwl?.leagueName || 'CWL 联赛')}${it.cwlSelectedSeason || cwl?.season ? ` · ${escapeHtml(it.cwlSelectedSeason || cwl.season)}` : ''}</div>
        </div>
        ${analysis?.medalEstimate?.totalBonusSlots ? `<span class="pill pill-elixir">额外奖章 ${analysis.medalEstimate.totalBonusSlots} 份</span>` : ''}
      </div>

      ${
        seasons.length > 0
          ? `<div class="cwl-season-bar">
               <select class="neu-select" id="selectCwlSeason" aria-label="切换 CWL 赛季档案">
                 ${seasons
                   .map(
                     (s) => `<option value="${escapeHtml(s.season)}" ${s.season === it.cwlSelectedSeason ? 'selected' : ''}>${escapeHtml(s.season)} · ${escapeHtml(s.leagueName)}${s.rank ? `（第${s.rank}名）` : ''}</option>`
                   )
                   .join('')}
               </select>
             </div>`
          : ''
      }

      <div class="neu-inset seg-switch cwl-mode-seg" role="tablist" aria-label="CWL 视图切换">
        <button type="button" class="seg-btn ${subTab === 'standings' ? 'active-elixir' : ''}" data-cwl-subtab="standings">8部落积分榜</button>
        <button type="button" class="seg-btn ${subTab === 'matrix' ? 'active-gold' : ''}" data-cwl-subtab="matrix">7轮换人表</button>
        <button type="button" class="seg-btn ${subTab === 'bonus' ? 'active' : ''}" data-cwl-subtab="bonus">额外奖章推荐</button>
      </div>

      ${bodyHtml}
    </div>
  `;
}
function getActiveAllianceClanTag(allowFallback = false) {
  let tag = '';
  if (state.clanSubTab === 'war') {
    tag = normalizeTag(state.intel.warSearchTag || state.clanTag);
  } else {
    tag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  }
  if (tag) return tag;
  if (allowFallback) {
    if (Array.isArray(state.allianceClans) && state.allianceClans.length > 0) {
      return normalizeTag(state.allianceClans[0].tag);
    }
    const keys = state.allianceLive?.clans ? Object.keys(state.allianceLive.clans) : [];
    if (keys.length > 0) return normalizeTag(keys[0]);
  }
  return '';
}

function getActiveClanLive({ allowFallback = false, preferActiveWar = false, overviewFallback = false } = {}) {
  const live = state.allianceLive;
  if (!live || !live.clans || typeof live.clans !== 'object') return null;
  const tag = getActiveAllianceClanTag(false);
  if (tag && live.clans[tag]) {
    return live.clans[tag];
  }
  // 仅当用户从未指定任何部落标签时才允许 allowFallback 回退兄弟部落；
  // 若已填外部部落标签，除非总览页显式启用 overviewFallback 仅展示联盟实时战况，否则严禁串成第一个兄弟部落
  if (tag && !overviewFallback) return null;
  if (!allowFallback && !overviewFallback) return null;
  const clanValues = Object.values(live.clans).filter(Boolean);
  if (preferActiveWar) {
    const activeWarClan = clanValues.find(
      (c) => c.currentWar && (c.currentWar.state === 'inWar' || c.currentWar.state === 'preparation')
    );
    if (activeWarClan) return activeWarClan;
  }
  const firstTag = getActiveAllianceClanTag(true);
  return (firstTag && live.clans[firstTag]) || clanValues[0] || null;
}

function switchActiveClan(rawTag, { persist = true, savePreviousDraft = true } = {}) {
  const normTag = normalizeTag(rawTag);
  const prevClanTag = normalizeTag(state.clanTag);
  const prevWarTag = normalizeTag(state.intel.warSearchTag);
  const prevReportTag = normalizeTag(state.intel.warReport?.clanTag || state.intel.warSummary?.clanTag);
  const prevOwnerTag = normalizeTag(state.intel.warOwnerTag);
  const changed =
    normTag !== prevClanTag ||
    normTag !== prevWarTag ||
    (prevReportTag && prevReportTag !== normTag) ||
    (prevOwnerTag && prevOwnerTag !== normTag);

  if (changed) {
    state.intel.warReqSeq += 1;
    state.intel.cwlArchiveReqSeq += 1;
    state.intel.spyReqSeq += 1;
    state.intel.autoEnemyReqSeq += 1;
    state.intel.warPlanReqSeq += 1;
    state.intel.donationImportReqSeq += 1;
    state.intel.donSummaryReqSeq += 1;
    state.intel.spyLoading = false;
    state.intel.spyDetecting = false;
    state.intel.spyError = '';
    state.intel.spyResults = [];
    state.intel.spyEnemyMemberTags = [];
    state.intel.warPlanImporting = false;
    state.intel.donImportingWar = false;
    state.intel.donSummaryLoading = false;
    state.intel.warOwnerTag = '';
    state.intel.warReport = null;
    state.intel.warSummary = null;
    state.intel.warRawList = [];
    state.intel.warCurrent = null;
    state.intel.warError = '';
    state.intel.warLoading = false;
    state.intel.warShowAllCards = false;
    state.intel.cwlSeasons = [];
    state.intel.cwlGroup = null;
    state.intel.cwlBonus = null;
    state.intel.cwlArchive = null;
    state.intel.cwlArchiveSeason = '';
    state.intel.cwlSelectedSeason = '';
    state.intel.cwlArchiveAnalysis = null;
    state.intel.cwlArchiveError = '';
    state.intel.cwlArchiveLoading = false;
    state.intel.donSummary = null;
    state.intel.donSummaryError = '';
  }

  state.clanTag = normTag;
  state.intel.warSearchTag = normTag;
  state.villageClanTagDraft = normTag;
  state.cwlRefUi.leagueId = null;
  if (changed) {
    if (savePreviousDraft && prevClanTag && !state.allianceShared.warPlanLoading && Array.isArray(state.warPlans)) {
      state.allianceShared.warPlansByClan[prevClanTag] = state.warPlans.map((p) => ({ ...p }));
    }
    const nextDraft = normTag ? state.allianceShared.warPlansByClan[normTag] : null;
    state.warPlans = Array.isArray(nextDraft) ? nextDraft.map((p) => ({ ...p })) : [];
    state.allianceShared.warPlanMeta = null;
    state.allianceShared.warPlanClanTag = '';
    state.allianceShared.warPlanLoading = false;
    if (normTag) {
      loadAllianceWarPlanForClan(normTag);
    }
  }
  if (persist) {
    persistState();
  }
  return { tag: normTag, changed };
}

function formatAllianceUpdatedAt(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatLiveWarRemindText(clanLive) {
  const cw = clanLive?.currentWar;
  if (!cw) return '';
  const ownName = cw.clan?.name || clanLive.name || clanLive.tag;
  const oppName = cw.opponent?.name || '对手部落';
  const lines = [
    `【部落战实时催刀】${ownName} vs ${oppName}（${cw.teamSize}v${cw.teamSize}）`,
    `当前比分：${cw.clan?.stars ?? 0}★ (${cw.clan?.destructionPercentage ?? 0}%) : ${cw.opponent?.stars ?? 0}★ (${cw.opponent?.destructionPercentage ?? 0}%)`,
    `我方剩余出刀：${cw.clan?.remainingAttacks ?? 0} / ${cw.totalPossibleAttacks ?? 0} 刀`
  ];
  const unattacked = Array.isArray(cw.unattackedMembers) ? cw.unattackedMembers : [];
  if (unattacked.length === 0) {
    lines.push('全员已出完刀，辛苦大家！');
  } else {
    lines.push(`尚未出完刀名单（${unattacked.length} 人）：`);
    unattacked.forEach((m) => {
      lines.push(`#${m.mapPosition} ${m.name}（TH${m.townHallLevel || '?'}）· 剩 ${m.attacksRemaining} 刀`);
    });
  }
  return appendShareFooter(lines.join('\n'));
}

function getRaidMemberMaxAttacks(m) {
  const raw = Number(
    m?.maxAttacks ??
      m?.totalAttackLimit ??
      ((Number(m?.attackLimit) || 0) + (Number(m?.bonusAttackLimit) || 0))
  );
  return Number.isFinite(raw) && raw > 0 ? raw : 5;
}

function formatRaidRemindText(clanLive) {
  const rw = clanLive?.raidWeekend;
  if (!rw) return '';
  const clanName = clanLive.name || clanLive.tag;
  const isOngoing = isRaidWeekendActuallyOngoing(rw);
  const isEnded = !isOngoing;
  const members = Array.isArray(rw.members) ? rw.members : [];
  const normalized = members.map((m) => {
    const maxAttacks = getRaidMemberMaxAttacks(m);
    const attacks = Math.max(0, Number(m.attacks) || 0);
    const remaining =
      m.remainingAttacks !== undefined && m.remainingAttacks !== null
        ? Math.max(0, Number(m.remainingAttacks) || 0)
        : Math.max(0, maxAttacks - attacks);
    return { ...m, maxAttacks, attacks, remaining };
  });
  const unfinished = normalized
    .filter((m) => m.remaining > 0)
    .sort((a, b) => b.remaining - a.remaining || a.capitalResourcesLooted - b.capitalResourcesLooted);
  const lines = [
    `${isEnded ? '【周末都城突袭复盘】' : '【周末都城突袭催刀榜】'}${clanName}`,
    `总掠夺：${Number(rw.capitalTotalLoot || 0).toLocaleString()} 都城币 · 总出刀：${rw.totalAttacks || 0} 刀 · 预估突袭奖章：${Number(rw.estimatedMedals || 0).toLocaleString()}`
  ];
  if (unfinished.length === 0) {
    lines.push(
      isEnded
        ? '本期已参战成员全部按各自刀数上限打满（5/5 或 6/6），辛苦大家！'
        : '已参战成员全部按各自刀数上限打满（5/5 或 6/6），感谢兄弟们！'
    );
  } else {
    lines.push(`${isEnded ? '未打满上限复盘' : '未打满成员'}（${unfinished.length} 人）：`);
    unfinished.forEach((m, idx) => {
      lines.push(
        `${idx + 1}. ${m.name}：已打 ${m.attacks}/${m.maxAttacks} 刀（${isEnded ? '缺' : '剩'} ${m.remaining} 刀 · 掠夺 ${Number(m.capitalResourcesLooted || 0).toLocaleString()}）`
      );
    });
  }
  return appendShareFooter(lines.join('\n'));
}

function renderWarAiTipInnerHtml(warAiTip) {
  if (!warAiTip || !warAiTip.tip) return '';
  return `
    <div class="war-ai-tip-head">
      <span class="war-ai-tip-label">🧠 AI 军师赛前提示</span>
      ${warAiTip.focusTag ? `<span class="pill pill-elixir war-ai-focus-pill">${escapeHtml(warAiTip.focusTag)}</span>` : ''}
    </div>
    <p class="war-ai-tip-text">${escapeHtml(warAiTip.tip)}</p>
  `;
}

function renderStrengthCompareBox(sc, warAiTip = null) {
  if (!sc || typeof sc !== 'object' || !sc.own || !sc.opponent) {
    if (warAiTip && warAiTip.tip) {
      return `<div class="neu-inset war-ai-tip-standalone">${renderWarAiTipInnerHtml(warAiTip)}</div>`;
    }
    return '';
  }
  const own = sc.own;
  const opp = sc.opponent;

  const metricBar = (label, ownVal, oppVal, ownText, oppText) => {
    const o = Math.max(0, Number(ownVal) || 0);
    const e = Math.max(0, Number(oppVal) || 0);
    const maxVal = Math.max(o, e, 1);
    const ownPct = Math.max(4, Math.round((o / maxVal) * 100));
    const oppPct = Math.max(4, Math.round((e / maxVal) * 100));
    return `
      <div class="strength-metric-row">
        <div class="strength-metric-labels">
          <span class="strength-metric-own">${escapeHtml(ownText)}</span>
          <span class="strength-metric-name">${escapeHtml(label)}</span>
          <span class="strength-metric-opp">${escapeHtml(oppText)}</span>
        </div>
        <div class="strength-dual-bar">
          <div class="strength-bar-left-track"><div class="strength-bar-own-fill" style="width:${ownPct}%"></div></div>
          <div class="strength-bar-right-track"><div class="strength-bar-opp-fill" style="width:${oppPct}%"></div></div>
        </div>
      </div>
    `;
  };

  const sampleIncomplete = Boolean(sc.sampleIncomplete);
  const verdictStr = sampleIncomplete
    ? '样本覆盖不足 · 仅供参考'
    : String(sc.verdict || '').trim().replaceAll('六王均级', '六王总级');
  const verdictCls = sampleIncomplete
    ? 'pill-muted'
    : sc.advantage === 'own' || (!sc.advantage && verdictStr.includes('优势'))
      ? 'pill-emerald'
      : sc.advantage === 'opp' || (!sc.advantage && (verdictStr.includes('硬仗') || verdictStr.includes('占优')))
        ? 'pill-crimson'
        : 'pill-gold';

  const ownSampleTarget = Number(own.sampleTarget || own.count || own.sampleSize || 0);
  const oppSampleTarget = Number(opp.sampleTarget || opp.count || opp.sampleSize || 0);
  const sampleMeta =
    ownSampleTarget > 0 || oppSampleTarget > 0
      ? `（采样 ${Number(own.sampleSize || 0)}/${ownSampleTarget} vs ${Number(opp.sampleSize || 0)}/${oppSampleTarget}）`
      : '';

  return `
    <div class="neu-inset strength-compare-box">
      <div class="strength-compare-head">
        <span class="strength-compare-title">赛前敌我实力透视${escapeHtml(sampleMeta)}</span>
        ${verdictStr ? `<span class="pill ${verdictCls}">${escapeHtml(verdictStr)}</span>` : ''}
      </div>
      <div class="strength-compare-rows">
        ${metricBar(
          '19 本数量',
          own.th19Count,
          opp.th19Count,
          `${Number(own.th19Count || 0)} 座${own.th18Count ? ` (18本×${own.th18Count})` : ''}`,
          `${Number(opp.th19Count || 0)} 座${opp.th18Count ? ` (18本×${opp.th18Count})` : ''}`
        )}
        ${metricBar(
          '六王总级',
          own.avgHeroSum,
          opp.avgHeroSum,
          `${Number(own.avgHeroSum || 0).toFixed(1)} 级`,
          `${Number(opp.avgHeroSum || 0).toFixed(1)} 级`
        )}
        ${metricBar(
          '满级装备均值',
          own.avgMaxedEpics,
          opp.avgMaxedEpics,
          `${Number(own.avgMaxedEpics || 0).toFixed(1)} 件`,
          `${Number(opp.avgMaxedEpics || 0).toFixed(1)} 件`
        )}
      </div>
      ${
        warAiTip && warAiTip.tip
          ? `<div class="war-ai-tip-strip">${renderWarAiTipInnerHtml(warAiTip)}</div>`
          : ''
      }
    </div>
  `;
}

function renderAllianceLiveWarAndRaidBlock({
  showClanTitle = false,
  allowFallback = false,
  preferActiveWar = false,
  overviewFallback = false
} = {}) {
  const live = state.allianceLive;
  if (!live || !live.configured) return '';

  const activeTag = getActiveAllianceClanTag(false);
  const clanLive = getActiveClanLive({ allowFallback, preferActiveWar, overviewFallback });
  if (!clanLive) return '';

  const isExternalOverviewFallback = Boolean(
    overviewFallback && activeTag && normalizeTag(clanLive.tag) !== activeTag
  );
  const parts = [];
  const clanLabel = clanLive.name || clanLive.tag;
  const warTitlePrefix = isExternalOverviewFallback
    ? `联盟实时战况 · ${escapeHtml(clanLabel)} · `
    : showClanTitle
      ? `${escapeHtml(clanLabel)} · `
      : '';
  const raidTitlePrefix = isExternalOverviewFallback
    ? `联盟实时都城 · ${escapeHtml(clanLabel)} · `
    : showClanTitle
      ? `${escapeHtml(clanLabel)} · `
      : '';

  const cw = clanLive.currentWar;
  if (cw && (cw.state === 'inWar' || cw.state === 'preparation')) {
    const isPrep = cw.state === 'preparation';
    const unattacked = Array.isArray(cw.unattackedMembers) ? cw.unattackedMembers : [];
    const updText = formatAllianceUpdatedAt(live.updatedAt);
    const warAiTip = getWarAiTipForClan(clanLive.tag, cw);

    parts.push(`
      <details class="neu-card compact-collapse" ${!isPrep || cw.strengthCompare || warAiTip ? 'open' : ''}>
        <summary class="compact-collapse-summary">
          <div class="compact-summary-left">
            <span class="pill ${isPrep ? 'pill-gold' : 'pill-crimson'}">${isPrep ? '准备日' : '战斗日'}</span>
            <strong class="compact-summary-title">${warTitlePrefix}${cw.teamSize}v${cw.teamSize} · ${cw.clan?.stars ?? 0}★ : ${cw.opponent?.stars ?? 0}★</strong>
            <span class="compact-summary-meta">vs ${escapeHtml(cw.opponent?.name || '对手')}</span>
          </div>
          <span class="compact-summary-arrow">▾</span>
        </summary>
        <div class="compact-collapse-body">
          <div style="font-size:11px;color:var(--text-muted)">云端更新于 ${escapeHtml(updText)}</div>
          <div class="neu-inset live-war-vs-grid">
            <div class="live-war-side">
              <span class="live-war-clan-name">${escapeHtml(cw.clan?.name || clanLive.name || '我方')}</span>
              <span class="live-war-score-big">${cw.clan?.stars ?? 0}★</span>
              <span class="live-war-meta-line">${cw.clan?.destructionPercentage ?? 0}% · 剩 ${cw.clan?.remainingAttacks ?? 0}/${cw.totalPossibleAttacks ?? 0} 刀</span>
            </div>
            <span class="live-war-vs-badge">VS</span>
            <div class="live-war-side opponent">
              <span class="live-war-clan-name">${escapeHtml(cw.opponent?.name || '对手')}</span>
              <span class="live-war-score-big">${cw.opponent?.stars ?? 0}★</span>
              <span class="live-war-meta-line">${cw.opponent?.destructionPercentage ?? 0}% · 已出 ${cw.opponent?.attacks ?? 0} 刀</span>
            </div>
          </div>

          ${renderStrengthCompareBox(cw.strengthCompare, warAiTip)}

          ${
            !isPrep && unattacked.length > 0
              ? `<div class="unattacked-box">
                   <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                     <strong style="font-size:12.5px;color:var(--crimson)">尚未出完刀（${unattacked.length} 人）</strong>
                     <button type="button" class="neu-pill-btn" id="btnCopyLiveWarRemind" style="padding:4px 12px;font-size:12px;color:var(--crimson)">一键复制催刀</button>
                   </div>
                   <div class="unattacked-chips">
                     ${unattacked
                       .map(
                         (m) => `<span class="pill pill-crimson">#${escapeHtml(m.mapPosition)} ${escapeHtml(m.name)} · 剩${escapeHtml(m.attacksRemaining)}刀</span>`
                       )
                       .join('')}
                   </div>
                 </div>`
              : !isPrep
                ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span class="pill pill-emerald">✓ 全员已出完刀</span></div>'
                : ''
          }
        </div>
      </details>
    `);
  }

  const rw = clanLive.raidWeekend;
  if (rw && (rw.participantCount > 0 || rw.capitalTotalLoot > 0 || (rw.members && rw.members.length > 0))) {
    const raidRows = [...(rw.members || [])]
      .map((m) => {
        const maxAttacks = getRaidMemberMaxAttacks(m);
        const attacks = Math.max(0, Number(m.attacks) || 0);
        const remainingAttacks =
          m.remainingAttacks !== undefined && m.remainingAttacks !== null
            ? Math.max(0, Number(m.remainingAttacks) || 0)
            : Math.max(0, maxAttacks - attacks);
        return { ...m, maxAttacks, attacks, remainingAttacks };
      })
      .sort(
        (a, b) =>
          (b.remainingAttacks || 0) - (a.remainingAttacks || 0) ||
          (a.capitalResourcesLooted || 0) - (b.capitalResourcesLooted || 0)
      );
    const isOngoing = isRaidWeekendActuallyOngoing(rw);
    const isEnded = !isOngoing && Boolean(rw.state === 'ended' || rw.stale === true || (rw.endTime && parseCoCTime(rw.endTime)?.getTime() <= Date.now()));

    parts.push(`
      <details class="neu-card compact-collapse" ${isOngoing ? 'open' : ''}>
        <summary class="compact-collapse-summary">
          <div class="compact-summary-left">
            <span class="pill ${isOngoing ? 'pill-gold' : 'pill-muted'}">${isOngoing ? '突袭中' : isEnded ? '都城复盘' : '周末都城'}</span>
            <strong class="compact-summary-title">${raidTitlePrefix}预估 ${Number(rw.estimatedMedals || 0).toLocaleString()} 奖章</strong>
            <span class="compact-summary-meta">${rw.unfinishedCount > 0 ? `未满刀 ${rw.unfinishedCount}人` : `${rw.participantCount || raidRows.length}人满勤`}</span>
          </div>
          <span class="compact-summary-arrow">▾</span>
        </summary>
        <div class="compact-collapse-body">
          <div class="stat-grid-3">
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">总掠夺都城币</span>
              <span class="stat-tile-val" style="color:var(--gold)">${Number(rw.capitalTotalLoot || 0).toLocaleString()}</span>
              <span class="stat-tile-sub">摧毁 ${rw.enemyDistrictsDestroyed || 0} 卫城</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">总出刀数</span>
              <span class="stat-tile-val" style="color:var(--sapphire)">${rw.totalAttacks || 0} 刀</span>
              <span class="stat-tile-sub">${rw.unfinishedCount > 0 ? `缺 ${rw.unfinishedCount} 人未满` : '满勤 0 缺刀'}</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">预估突袭奖章</span>
              <span class="stat-tile-val" style="color:var(--emerald)">${Number(rw.estimatedMedals || 0).toLocaleString()}</span>
              <span class="stat-tile-sub">攻${rw.offensiveReward || 0}×6 + 防${rw.defensiveReward || 0}</span>
            </div>
          </div>

          ${
            raidRows.length > 0
              ? `<div class="pro-table-wrap" style="max-height:min(42vh, 320px)">
                   <table class="pro-data-table" aria-label="周末都城突袭成员出刀明细表">
                     <thead>
                       <tr>
                         <th class="col-sticky"># / 成员</th>
                         <th>已打/上限</th>
                         <th>${isEnded ? '复盘状态' : '剩余刀'}</th>
                         <th>掠夺都城币</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${raidRows
                         .map(
                           (m, idx) => `
                           <tr>
                             <td class="col-sticky">
                               <div class="tbl-player-cell">
                                 <span class="tbl-rank">${idx + 1}</span>
                                 <span class="tbl-player-name" title="${escapeHtml(m.name)}">${escapeHtml(m.name)}</span>
                               </div>
                             </td>
                             <td>${m.attacks}/${m.maxAttacks}</td>
                             <td><span class="pill ${m.remainingAttacks > 0 ? 'pill-crimson' : 'pill-emerald'}">${m.remainingAttacks > 0 ? `${isEnded ? '缺' : '剩'} ${m.remainingAttacks} 刀` : '满刀'}</span></td>
                             <td><strong>${Number(m.capitalResourcesLooted || 0).toLocaleString()}</strong></td>
                           </tr>
                         `
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>`
              : ''
          }

          <button type="button" class="neu-btn neu-btn-gold btn-full" id="btnCopyRaidRemind">
            ${isEnded ? '复制都城复盘' : '一键复制都城催刀榜'}
          </button>
        </div>
      </details>
    `);
  }

  return parts.join('');
}

function renderAllianceMemberSearchResultsHtml() {
  const q = String(state.allianceSearchQuery || '').trim();
  if (!q) return '';
  const res = searchAllianceMembers(state.allianceLive, q, { limit: 20 });
  const matches = Array.isArray(res?.matches) ? res.matches : [];

  if (matches.length === 0) {
    return `<div style="font-size:12px;color:var(--text-muted);padding:4px 2px">未匹配到「${escapeHtml(q)}」</div>`;
  }

  return `
    <div class="alliance-search-meta">
      <span>命中 ${Number(res.total || matches.length)} 位${res.total > matches.length ? `（前 ${matches.length}）` : ''}</span>
      <span>战力 / 间谍 / 部落</span>
    </div>
    <div class="alliance-search-list">
      ${matches
        .map(
          (m) => `
          <div class="neu-card-sm alliance-member-item">
            <div class="alliance-member-info">
              <div class="alliance-member-id">
                <span class="alliance-member-name">${escapeHtml(m.name || m.tag)}</span>
                ${m.th ? `<span class="pill pill-sapphire" style="padding:1px 5px;font-size:10px">TH${escapeHtml(m.th)}</span>` : ''}
                <span class="pill pill-gold" style="padding:1px 5px;font-size:10px">${escapeHtml(m.clanName || m.clanTag)}</span>
              </div>
              <div class="alliance-member-stats">
                <span>${escapeHtml(m.tag)}</span>
                <span title="本季捐兵">↑<strong style="color:var(--emerald)">${Number(m.donations || 0).toLocaleString()}</strong></span>
                <span title="本季收兵">↓<strong>${Number(m.received || 0).toLocaleString()}</strong></span>
                <span title="奖杯数">🏆<strong>${Number(m.trophies || 0).toLocaleString()}</strong></span>
              </div>
            </div>
            <div class="alliance-member-actions">
              <button type="button" class="icon-circle-btn tone-elixir" data-alliance-action="power" data-member-tag="${escapeHtml(m.tag)}" title="看战力" aria-label="看战力">${uiIcon('chart', 15)}</button>
              <button type="button" class="icon-circle-btn tone-sapphire" data-alliance-action="spy" data-member-tag="${escapeHtml(m.tag)}" title="查间谍" aria-label="查间谍">${uiIcon('spy', 15)}</button>
              <button type="button" class="icon-circle-btn tone-gold" data-alliance-action="clan" data-member-clan="${escapeHtml(m.clanTag)}" title="进部落" aria-label="进部落">${uiIcon('castle', 15)}</button>
            </div>
          </div>
        `
        )
        .join('')}
    </div>
  `;
}

function extractAuditSuggestQuery(mode, rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return '';
  if (mode === 'spy') {
    const lines = s.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
    return lines.length > 0 ? lines[lines.length - 1] : '';
  }
  return s;
}

function renderAuditAllySuggestHtml(mode, rawInput) {
  const q = extractAuditSuggestQuery(mode, rawInput);
  if (!q || !state.allianceLive?.clans) return '';
  const res = searchAllianceMembers(state.allianceLive, q, { limit: 6 });
  const matches = Array.isArray(res?.matches) ? res.matches : [];
  if (matches.length === 0) return '';

  return `
    <div class="neu-inset ally-suggest-box">
      <div class="ally-suggest-head">跨 13 盟匹配候选（点一下直接填入并查询）</div>
      <div class="ally-suggest-list">
        ${matches
          .map(
            (m) => `
            <button type="button" class="ally-suggest-btn" data-audit-pick-mode="${escapeHtml(mode)}" data-audit-pick-tag="${escapeHtml(m.tag)}">
              <span class="ally-suggest-left">
                <span class="ally-suggest-name">${escapeHtml(m.name || m.tag)}</span>
                ${m.th ? `<span class="pill pill-sapphire" style="padding:1px 5px;font-size:10px;flex-shrink:0">TH${escapeHtml(m.th)}</span>` : ''}
                <span class="pill pill-gold" style="padding:1px 5px;font-size:10px;flex-shrink:0">${escapeHtml(m.clanName || m.clanTag)}</span>
              </span>
              <span class="ally-suggest-right">${escapeHtml(m.tag)}</span>
            </button>
          `
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderWarBenchmarkStrip() {
  const wb = state.globalMeta?.warBenchmarks;
  const byTh = wb?.byTownHall;
  if (!byTh || typeof byTh !== 'object') return '';
  const ths = [19, 18, 17, 16].filter((th) => {
    const rawRate = byTh[String(th)]?.threeStarRate;
    if (rawRate === null || rawRate === undefined || typeof rawRate === 'boolean' || typeof rawRate === 'object') return false;
    if (typeof rawRate === 'string' && rawRate.trim() === '') return false;
    const n = Number(rawRate);
    return Number.isFinite(n) && n >= 0 && n <= 100;
  });
  if (ths.length === 0) return '';
  const period = String(wb.period || '').slice(0, 7);
  return `
    <div class="war-benchmark-strip" aria-label="全服同本部落战三星率均线">
      <span class="war-bench-title">全服部落战三星均线${period ? ` (${escapeHtml(period)})` : ''}</span>
      ${ths
        .map((th) => {
          const item = byTh[String(th)];
          return `<span class="pill pill-muted">TH${escapeHtml(th)} <strong>${escapeHtml(item.threeStarRate)}%</strong></span>`;
        })
        .join('')}
    </div>
  `;
}

function renderCwlBenchmarkCard({ collapsible = false } = {}) {
  const cwlBench = state.globalMeta?.cwlBenchmarks;
  if (!cwlBench || !Array.isArray(cwlBench.leagues) || cwlBench.leagues.length === 0) return '';

  const clanLive = getActiveClanLive({ allowFallback: true });
  const res = compareClanWithCwlBenchmark(clanLive, cwlBench, {
    leagueId: state.cwlRefUi?.leagueId,
    warSize: state.cwlRefUi?.warSize
  });
  if (!res) return '';

  // 去重全部联赛段位（按原序保留最高到最低）
  const seenLeague = new Set();
  const uniqueLeagues = [];
  for (const l of cwlBench.leagues) {
    if (!l || seenLeague.has(l.leagueId)) continue;
    seenLeague.add(l.leagueId);
    uniqueLeagues.push(l);
  }

  const clanName = clanLive?.name || state.clanTag || '当前部落';
  const clanLeagueZh = clanLive?.warLeague ? translateWarLeagueName(clanLive.warLeague) : '';
  const maxWarSize = Math.max(1, Number(res.warSize) || 15);
  const toneClass = ['emerald', 'gold', 'crimson', 'muted'].includes(res.tone) ? res.tone : 'muted';
  const verdictPillCls =
    toneClass === 'emerald'
      ? 'pill-emerald'
      : toneClass === 'crimson'
        ? 'pill-crimson'
        : toneClass === 'gold'
          ? 'pill-gold'
          : 'pill-muted';

  const innerHtml = `
    <div class="panel-head">
      <div class="title-with-help">
        <h3 class="panel-title">CWL 联赛段位全服阵容参照</h3>
        ${renderHelpTipBtn('将当前兄弟部落大本最高的前 15/30 人，与同段位全服 CWL 部落的平均大本构成直接对照')}
      </div>
      <span class="pill pill-muted">${escapeHtml(res.season || '最新季')} · ${escapeHtml(Number(res.clanCountInLeague || 0).toLocaleString())} 盟样本</span>
    </div>

    <div class="cwl-bench-controls">
      <select class="neu-select cwl-bench-select" id="selectCwlBenchLeague" aria-label="选择对照的 CWL 段位">
        ${uniqueLeagues
          .map(
            (l) =>
              `<option value="${escapeHtml(l.leagueId)}" ${l.leagueId === res.leagueId ? 'selected' : ''}>${escapeHtml(l.nameZh || translateWarLeagueName(l.nameEn))}</option>`
          )
          .join('')}
      </select>
      <div class="neu-inset seg-switch seg-grid-2" role="tablist" aria-label="CWL 对战规模">
        <button type="button" class="seg-btn ${res.warSize === 15 ? 'active-gold' : ''}" data-cwl-bench-size="15">15v15</button>
        <button type="button" class="seg-btn ${res.warSize === 30 ? 'active-elixir' : ''}" data-cwl-bench-size="30" ${res.has30v30 ? '' : 'disabled title="该段位仅设 15v15 赛制"'}>30v30</button>
      </div>
    </div>

    <div class="cwl-bench-verdict tone-${toneClass}">
      <div class="cwl-bench-verdict-main">
        <strong>${escapeHtml(res.verdict)}</strong>
        <span>${escapeHtml(clanName)}${clanLeagueZh ? `（现属 ${escapeHtml(clanLeagueZh)}）` : ''} ${res.lineupCount > 0 ? `Top ${escapeHtml(res.lineupCount)} 均本 <strong>TH${escapeHtml(res.clanAvgTh)}</strong>` : '暂无成员大本数据'} vs ${escapeHtml(res.nameZh)} 全服均本 <strong>TH${escapeHtml(res.benchAvgTh)}</strong></span>
      </div>
    </div>

    <div class="cwl-bench-rows">
      ${(res.rows || [])
        .map((r) => {
          const clanPct = Math.min(100, Math.max(0, Math.round((Number(r.clanCount || 0) / maxWarSize) * 100)));
          const globalPct = Math.min(100, Math.max(0, Math.round((Number(r.benchAvgCount || 0) / maxWarSize) * 100)));
          const diffVal = Number(r.diff || 0);
          const diffStr = diffVal > 0 ? `+${diffVal}` : String(diffVal);
          return `
            <div class="cwl-bench-row">
              <span class="cwl-bench-th">${escapeHtml(r.label)}</span>
              <div class="cwl-bench-bars">
                <div class="cwl-bar-track" title="本部落 ${escapeHtml(r.clanCount)} 人">
                  <div class="cwl-bar-clan" style="width:${clanPct}%"></div>
                </div>
                <div class="cwl-bar-track" title="同段位全服平均 ${escapeHtml(r.benchAvgCount)} 人">
                  <div class="cwl-bar-global" style="width:${globalPct}%"></div>
                </div>
              </div>
              <div class="cwl-bench-nums">
                <strong>${escapeHtml(r.clanCount)}</strong>
                <span>/ 均 ${escapeHtml(r.benchAvgCount)} (${escapeHtml(diffStr)})</span>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  if (collapsible) {
    const isOpen = Boolean(state.cwlRefUi?.overviewOpen);
    return `
      <details class="neu-card compact-collapse" id="drawerOverviewCwlBench"${isOpen ? ' open' : ''}>
        <summary class="compact-collapse-summary">
          <div class="compact-summary-left">
            <strong class="compact-summary-title">CWL 段位全服阵容参照</strong>
            <span class="pill ${verdictPillCls}">${escapeHtml(res.nameZh)} · ${escapeHtml(res.warSize)}v${escapeHtml(res.warSize)}</span>
          </div>
          <span class="compact-summary-arrow">▾</span>
        </summary>
        <div class="compact-collapse-body">
          <div class="cwl-bench-card">${innerHtml}</div>
        </div>
      </details>
    `;
  }

  return `<div class="neu-card panel-card cwl-bench-card">${innerHtml}</div>`;
}

function renderOverviewLegendCard() {
  const lb = state.globalMeta?.legendLeaderboard;
  if (!lb || (!Array.isArray(lb.players) || lb.players.length === 0)) return '';
  const topPlayers = lb.players.slice(0, 5);
  const topCountries = (Array.isArray(lb.countries) ? lb.countries : []).slice(0, 5);

  return `
    <div class="neu-card panel-card overview-legend-card">
      <div class="panel-head">
        <div class="title-with-help">
          <h3 class="panel-title">👑 全球传奇 Top 5 速览</h3>
          ${renderHelpTipBtn('展示全球传奇杯实时前列玩家与 Top 200 玩家国家分布，点击可展开完整 200 强榜单')}
        </div>
        <button type="button" class="neu-pill-btn" id="btnOpenLegendTop200">完整 Top 200 →</button>
      </div>

      <div class="legend-top-list">
        ${topPlayers
          .map((p) => {
            const rankNum = Number(p.rank) || 0;
            const rankCls = rankNum >= 1 && rankNum <= 3 ? ` rank-${rankNum}` : '';
            return `
              <div class="neu-card-sm legend-top-row">
                <span class="legend-rank-badge${rankCls}">#${escapeHtml(rankNum)}</span>
                <div class="legend-top-main">
                  <div class="legend-top-name" title="${escapeHtml(p.name || '')} (${escapeHtml(p.tag || '')})">${escapeHtml(p.name || p.tag || '未知')}</div>
                  <div class="legend-top-sub">${escapeHtml(p.clanName || '无部落')}</div>
                </div>
                <span class="legend-top-score">🏆 ${escapeHtml(Number(p.trophies || 0).toLocaleString())}</span>
                <button type="button" class="neu-pill-btn" data-inspect-legend-player="${escapeHtml(p.tag || '')}">查日报</button>
              </div>
            `;
          })
          .join('')}
      </div>

      ${
        topCountries.length > 0
          ? `<div class="tag-list" style="margin-top:8px">
               ${topCountries
                 .map(
                   (ct) =>
                     `<span class="pill pill-muted">${escapeHtml(ct.nameZh || ct.nameEn || ct.code)} <strong>${escapeHtml(ct.count)}</strong></span>`
                 )
                 .join('')}
             </div>`
          : ''
      }
    </div>
  `;
}

function renderLegendTop200ResultsHtml() {
  const lb = state.globalMeta?.legendLeaderboard;
  if (!lb) {
    return '<div class="empty-box" style="padding:24px 12px"><div class="empty-title">全球传奇杯巅峰榜数据暂未就绪</div></div>';
  }
  const ui = state.legendTopUi || { tab: 'players', query: '', page: 1 };
  const tab = ui.tab === 'clans' ? 'clans' : ui.tab === 'countries' ? 'countries' : 'players';
  const query = String((ui.queries && ui.queries[tab]) ?? ui.query ?? '');

  if (tab === 'countries') {
    const q = query.trim().toLowerCase();
    const rankedCountries = (Array.isArray(lb.countries) ? lb.countries : []).map((c, idx) => ({
      ...c,
      origRank: idx + 1
    }));
    const list = rankedCountries.filter((c) => {
      if (!q) return true;
      const hay = `${c.nameZh || ''} ${c.nameEn || ''} ${c.code || ''}`.toLowerCase();
      return hay.includes(q);
    });
    if (list.length === 0) {
      return '<div class="empty-box" style="padding:24px 12px"><div class="empty-title">未匹配到相关国家/地区</div></div>';
    }
    const totalPlayers = Math.max(1, (lb.players || []).length || 200);
    return `
      <div class="legend-country-grid">
        ${list
          .map((ct) => {
            const pct = Math.round(((Number(ct.count) || 0) / totalPlayers) * 1000) / 10;
            return `
              <div class="legend-country-card">
                <div class="legend-country-left">
                  <span class="legend-rank-badge${ct.origRank <= 3 ? ` rank-${ct.origRank}` : ''}">#${ct.origRank}</span>
                  <span class="legend-country-name">${escapeHtml(ct.nameZh || ct.nameEn || ct.code || '未知')}</span>
                  ${ct.code ? `<span class="legend-country-code">${escapeHtml(ct.code)}</span>` : ''}
                </div>
                <div class="legend-country-meta"><strong>${escapeHtml(ct.count)}人</strong> · ${escapeHtml(pct)}%</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  const rawList = tab === 'clans' ? lb.clans || [] : lb.players || [];
  const filtered = filterLegendLeaderboard(rawList, query);
  const perPage = 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const curPage = Math.max(1, Math.min(Number(ui.page) || 1, totalPages));
  state.legendTopUi.page = curPage;
  const visible = filtered.slice((curPage - 1) * perPage, curPage * perPage);
  const pageButtons = buildPageNumbers(curPage, totalPages);

  if (visible.length === 0) {
    return '<div class="empty-box" style="padding:24px 12px"><div class="empty-title">未找到匹配的榜单记录</div><div>试试更换昵称、部落名或 #标签关键词。</div></div>';
  }

  const renderDelta = (rank, prevRank) => {
    const r = Number(rank) || 0;
    const pr = Number(prevRank) || 0;
    if (!pr || pr === r) return '<span class="legend-rank-delta">—</span>';
    if (pr > r) return `<span class="legend-rank-delta up">▲${escapeHtml(pr - r)}</span>`;
    return `<span class="legend-rank-delta down">▼${escapeHtml(r - pr)}</span>`;
  };

  return `
    <div class="result-meta-bar" style="margin-bottom:8px">
      <span>共 ${escapeHtml(filtered.length)} 条 · 第 ${escapeHtml(curPage)}/${escapeHtml(totalPages)} 页</span>
    </div>
    <div class="legend-top-list">
      ${
        tab === 'players'
          ? visible
              .map((p) => {
                const rankNum = Number(p.rank) || 0;
                const rankCls = rankNum >= 1 && rankNum <= 3 ? ` rank-${rankNum}` : '';
                return `
                  <div class="legend-top-row">
                    <span class="legend-rank-badge${rankCls}">#${escapeHtml(rankNum)}</span>
                    ${renderDelta(p.rank, p.previousRank)}
                    <div class="legend-top-main">
                      <div class="legend-top-name" title="${escapeHtml(p.name || '')} (${escapeHtml(p.tag || '')})">${escapeHtml(p.name || p.tag || '未知')}</div>
                      <div class="legend-top-sub">${escapeHtml(p.tag || '')}${p.clanName ? ` · ${escapeHtml(p.clanName)}` : ''} · 攻${escapeHtml(p.attackWins || 0)}/防${escapeHtml(p.defenseWins || 0)}</div>
                    </div>
                    <span class="legend-top-score">🏆 ${escapeHtml(Number(p.trophies || 0).toLocaleString())}</span>
                    <button type="button" class="neu-pill-btn" data-inspect-legend-player="${escapeHtml(p.tag || '')}">查日报</button>
                  </div>
                `;
              })
              .join('')
          : visible
              .map((c) => {
                const rankNum = Number(c.rank) || 0;
                const rankCls = rankNum >= 1 && rankNum <= 3 ? ` rank-${rankNum}` : '';
                return `
                  <div class="legend-top-row">
                    <span class="legend-rank-badge${rankCls}">#${escapeHtml(rankNum)}</span>
                    ${renderDelta(c.rank, c.previousRank)}
                    <div class="legend-top-main">
                      <div class="legend-top-name" title="${escapeHtml(c.name || '')} (${escapeHtml(c.tag || '')})">${escapeHtml(c.name || c.tag || '未知')}</div>
                      <div class="legend-top-sub">${escapeHtml(c.tag || '')}${c.countryName ? ` · ${escapeHtml(c.countryName)}` : ''} · Lv.${escapeHtml(c.clanLevel || 0)} · ${escapeHtml(c.members || 0)}/50人</div>
                    </div>
                    <span class="legend-top-score">🏆 ${escapeHtml(Number(c.clanPoints || 0).toLocaleString())}</span>
                    <button type="button" class="neu-pill-btn" data-inspect-legend-clan="${escapeHtml(c.tag || '')}">查战报</button>
                  </div>
                `;
              })
              .join('')
      }
    </div>
    ${
      totalPages > 1
        ? `<div class="pagination-bar" style="margin-top:12px">
             <button type="button" class="page-btn" data-legend-top-page="${curPage - 1}" ${curPage <= 1 ? 'disabled' : ''}>上一页</button>
             <div class="page-nums">
               ${pageButtons
                 .map((p) =>
                   p === '...'
                     ? '<span style="color:var(--text-muted);padding:0 4px">…</span>'
                     : `<button type="button" class="page-btn ${p === curPage ? 'active' : ''}" data-legend-top-page="${p}">${p}</button>`
                 )
                 .join('')}
             </div>
             <button type="button" class="page-btn" data-legend-top-page="${curPage + 1}" ${curPage >= totalPages ? 'disabled' : ''}>下一页</button>
           </div>`
        : ''
    }
  `;
}

function renderLegendTop200Panel() {
  const lb = state.globalMeta?.legendLeaderboard;
  if (!lb || ((lb.players || []).length === 0 && (lb.clans || []).length === 0)) {
    return `
      <div class="neu-card empty-box">
        <div class="empty-title">全球传奇杯 Top 200 数据暂未就绪</div>
        <div>正在从云端加载最新全球巅峰榜单，请稍后刷新重试。</div>
      </div>
    `;
  }
  const ui = state.legendTopUi || { tab: 'players', query: '', page: 1 };
  const tab = ui.tab === 'clans' ? 'clans' : ui.tab === 'countries' ? 'countries' : 'players';

  return `
    <div class="neu-card panel-card legend-top-shell">
      <div class="panel-head">
        <div class="title-with-help">
          <h3 class="panel-title">👑 全球传奇杯 Top 200 巅峰榜</h3>
          ${renderHelpTipBtn('支持按昵称、部落名、#标签或国家搜索，玩家可一键跳传奇杯日报，部落可一键查近 60 场战报')}
        </div>
        <span class="pill pill-gold">${escapeHtml(lb.source || 'War Report')} · 200 强</span>
      </div>

      <div class="legend-top-toolbar">
        <div class="neu-inset seg-switch seg-grid-3" role="tablist" aria-label="全球传奇榜分类">
          <button type="button" class="seg-btn ${tab === 'players' ? 'active-gold' : ''}" data-legend-top-tab="players">玩家 Top 200</button>
          <button type="button" class="seg-btn ${tab === 'clans' ? 'active-elixir' : ''}" data-legend-top-tab="clans">部落 Top 200</button>
          <button type="button" class="seg-btn ${tab === 'countries' ? 'active' : ''}" data-legend-top-tab="countries">国家分布</button>
        </div>
        <div class="neu-inset search-wrap legend-top-search">
          ${uiIcon('search', 15)}
          <input class="search-input" id="legendTopSearchInput" placeholder="搜昵称 / 部落 / #标签 / 国家" value="${escapeHtml((ui.queries && ui.queries[tab]) ?? ui.query ?? '')}" />
        </div>
      </div>

      <div id="legendTopResultsSlot">${renderLegendTop200ResultsHtml()}</div>
    </div>
  `;
}

function renderClanOverviewSubtab() {
  const overview = buildAllianceOverview(state.allianceLive, state.allianceClans);
  const rows = Array.isArray(overview?.rows) ? overview.rows : [];
  const activeWarCount = rows.filter(
    (r) => r.warState === 'inWar' || r.warState === 'preparation'
  ).length;
  const activeTag = getActiveAllianceClanTag(true);
  const updText = overview?.updatedAt ? formatAllianceUpdatedAt(overview.updatedAt) : '';
  const totalMembers = Number(overview?.totalMembers || 0);
  const hasSearch = Boolean(String(state.allianceSearchQuery || '').trim());
  const liveWarRaidHtml = renderAllianceLiveWarAndRaidBlock({
    showClanTitle: true,
    allowFallback: true,
    preferActiveWar: true,
    overviewFallback: true
  });
  const syncedClanCount = rows.filter((r) => r.isSynced !== false).length;
  const dailyBrief = state.allianceAiBrief?.dailyBrief;
  const todayBjStr = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const briefBadgeText =
    dailyBrief?.date && dailyBrief.date !== todayBjStr ? '📰 13 盟最近战报简评' : '📰 13 盟今日战报简评';
  const dailyBriefHtml =
    dailyBrief && dailyBrief.content
      ? `<section class="neu-card ai-brief-card" aria-label="${escapeHtml(briefBadgeText)}">
           <div class="ai-brief-head">
             <div class="ai-brief-head-left">
               <span class="ai-brief-badge">${escapeHtml(briefBadgeText)}</span>
               ${dailyBrief.date ? `<span class="pill pill-sapphire">${escapeHtml(dailyBrief.date)}</span>` : ''}
             </div>
             <button type="button" class="neu-pill-btn ai-brief-copy-btn" data-copy-alliance-brief>
               ${uiIcon('copy', 13)}
               <span>一键复制发群</span>
             </button>
           </div>
           ${dailyBrief.title ? `<h3 class="ai-brief-title">${escapeHtml(dailyBrief.title)}</h3>` : ''}
           ${
             Array.isArray(dailyBrief.highlights) && dailyBrief.highlights.length > 0
               ? `<div class="ai-brief-highlights">
                    ${dailyBrief.highlights
                      .slice(0, 3)
                      .map((hl) => `<span class="pill pill-gold ai-brief-hl-pill">${escapeHtml(hl)}</span>`)
                      .join('')}
                  </div>`
               : ''
           }
           <p class="ai-brief-content">${escapeHtml(dailyBrief.content)}</p>
         </section>`
      : '';

  return `
    <div class="intel-stack">
      ${dailyBriefHtml}
      <div class="overview-top-grid">
        <div class="neu-card alliance-search-card">
          <div class="alliance-search-row">
            <div class="neu-inset search-wrap">
              ${uiIcon('search', 16)}
              <input class="search-input" id="allianceMemberSearchInput" placeholder="跨 13 盟搜玩家昵称或 #标签（${totalMembers > 0 ? `${totalMembers}人` : '全盟'}）" value="${escapeHtml(state.allianceSearchQuery)}" />
            </div>
            <button type="button" class="icon-circle-btn sm${hasSearch ? '' : ' hidden'}" id="btnClearAllianceSearch" title="清空搜索" aria-label="清空搜索">${uiIcon('clear', 14)}</button>
          </div>
          <div id="allianceSearchResultsSlot">${renderAllianceMemberSearchResultsHtml()}</div>
        </div>

        <div class="stat-grid-4">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">联盟总人数</span>
            <span class="stat-tile-val" style="color:var(--sapphire)">${Number(overview?.totalMembers || 0)}</span>
            <span class="stat-tile-sub">${rows.length || 13} 盟</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">招人空位</span>
            <span class="stat-tile-val" style="color:var(--emerald)">+${Number(overview?.totalVacancies || 0)}</span>
            <span class="stat-tile-sub">${Number(overview?.totalVacancies || 0) > 0 ? '可招人' : syncedClanCount === 0 ? '待同步' : '满员'}</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">总捐兵</span>
            <span class="stat-tile-val" style="color:var(--gold)">${Number(overview?.totalDonations || 0).toLocaleString()}</span>
            <span class="stat-tile-sub">${updText || '实时'}</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">部落战</span>
            <span class="stat-tile-val" style="color:${activeWarCount > 0 ? 'var(--crimson)' : 'var(--text)'}">${activeWarCount}/${rows.length || 13}</span>
            <span class="stat-tile-sub">${(() => {
              const inWarCnt = rows.filter((r) => r.warState === 'inWar').length;
              const prepCnt = rows.filter((r) => r.warState === 'preparation').length;
              if (inWarCnt > 0 && prepCnt > 0) return `${inWarCnt}战·${prepCnt}备`;
              if (inWarCnt > 0) return `${inWarCnt}战斗日`;
              if (prepCnt > 0) return `${prepCnt}准备日`;
              return '休战';
            })()}</span>
          </div>
        </div>
      </div>

      <div class="bento-overview-main">
        <div class="bento-col">
          <div class="neu-card panel-card">
            <div class="panel-head">
              <div class="title-with-help">
                <h3 class="panel-title">13 盟总览 &amp; 招人空位</h3>
                ${renderHelpTipBtn('点击任意部落行直达实时战况或捐兵榜；悬停表头查看中文说明')}
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                ${updText ? `<span class="pill pill-emerald" title="云端同步时间">${uiIcon('clock', 12)}<span>${escapeHtml(updText)}</span></span>` : ''}
                <button type="button" class="icon-circle-btn tone-gold" id="btnCopyAllianceRecruit" title="一键复制 13 盟招人空位榜" aria-label="复制 13 盟招人空位榜">${uiIcon('copy', 14)}</button>
              </div>
            </div>

            ${
              rows.length > 0
                ? `<div class="pro-table-wrap">
                     <table class="pro-data-table alliance-overview-table" aria-label="13盟联盟总览与招人空位榜">
                       <thead>
                         <tr>
                           <th class="col-sticky" title="兄弟部落">部落</th>
                           <th class="col-ao-cap" title="在部人数 / 招人空位">人数/空位</th>
                           <th title="本季总捐兵">总捐兵</th>
                           <th class="col-center" title="当前连胜">连胜</th>
                           <th class="col-ao-war" title="实时部落战况">实时战况</th>
                           <th title="周末都城预估奖章">都城奖章</th>
                           <th class="col-center" title="7天低活跃/疑似死鱼">低活跃</th>
                         </tr>
                       </thead>
                       <tbody>
                         ${rows
                           .map((r, idx) => {
                             const isSel = normalizeTag(r.tag) === activeTag;
                             const isSynced = r.isSynced !== false;
                             const vac = Number(r.vacancies || 0);
                             const warCls = !isSynced
                               ? 'pill-muted'
                               : r.warState === 'inWar'
                                 ? 'pill-crimson'
                                 : r.warState === 'preparation'
                                   ? 'pill-gold'
                                   : 'pill-muted';
                             const scoreText = isSynced && r.warScoreText ? String(r.warScoreText) : '-';
                             const isMutedScore = !isSynced || !r.warScoreText || !/[0-9★%]/.test(scoreText);
                             return `
                               <tr class="overview-clan-row ${isSel ? 'is-selected' : ''}" data-select-overview-clan="${escapeHtml(r.tag)}" data-row-war-state="${escapeHtml(isSynced ? r.warState || '' : '')}">
                                 <td class="col-sticky">
                                   <div class="tbl-player-cell">
                                     <span class="tbl-rank ${idx < 3 ? 'top3' : ''}">${idx + 1}</span>
                                     <span class="tbl-player-name" title="${escapeHtml(r.name)} (${escapeHtml(r.tag)})">${escapeHtml(r.name || r.tag)}</span>
                                   </div>
                                 </td>
                                 <td class="col-ao-cap">
                                   ${
                                     isSynced
                                       ? `<span class="ao-cap-cell"><strong class="ao-cap-num">${Number(r.memberCount || 0)}/50</strong><span class="ao-cap-vac">${vac > 0 ? `<span class="overview-vacancy-badge">+${vac}</span>` : ''}</span></span>`
                                       : '<span class="pill pill-muted">暂无数据</span>'
                                   }
                                 </td>
                                 <td>${isSynced ? `<strong style="color:var(--emerald)">${Number(r.totalDonations || 0).toLocaleString()}</strong>` : '<span class="val-muted">-</span>'}</td>
                                 <td class="col-center">${isSynced ? (Number(r.warWinStreak || 0) > 0 ? `<span class="pill pill-gold ao-streak-pill">${r.warWinStreak}</span>` : '<span class="val-muted ao-streak-zero">0</span>') : '<span class="val-muted">-</span>'}</td>
                                 <td class="col-ao-war">
                                   <span class="ao-war-cell">
                                     <span class="pill ${warCls} ao-war-pill">${escapeHtml(isSynced ? r.warStatusLabel || '休' : '暂无数据')}</span>
                                     <span class="ao-war-score ${isMutedScore ? 'val-muted' : ''}">${escapeHtml(scoreText)}</span>
                                   </span>
                                 </td>
                                 <td>${isSynced && Number(r.raidMedals || 0) > 0 ? `<strong>${Number(r.raidMedals).toLocaleString()}</strong>` : '<span class="val-muted">-</span>'}</td>
                                 <td class="col-center">${isSynced ? (Number(r.suspectCount || 0) > 0 ? `<span class="pill pill-crimson ao-streak-pill">${r.suspectCount}</span>` : '<span class="val-muted ao-streak-zero">0</span>') : '<span class="val-muted">-</span>'}</td>
                               </tr>
                             `;
                           })
                           .join('')}
                       </tbody>
                     </table>
                   </div>`
                : '<div class="empty-box" style="padding:24px 12px"><div class="empty-title">正在载入 13 盟数据...</div></div>'
            }
          </div>
        </div>

        <div class="bento-col">
          ${
            liveWarRaidHtml ||
            '<div class="neu-card empty-box" style="padding:28px 16px"><div class="empty-title">当前暂未开战</div><div>点击左侧任意部落查看战报或捐兵榜。</div></div>'
          }
          ${renderCwlBenchmarkCard({ collapsible: true })}
          ${renderOverviewLegendCard()}
        </div>
      </div>
    </div>
  `;
}

function renderClanInactiveSubtab() {
  const activeTag = getActiveAllianceClanTag(false);
  const clanLive = getActiveClanLive({ allowFallback: true });
  const radar = clanLive?.inactiveRadar || null;

  if (!clanLive || !radar || !Array.isArray(radar.rows)) {
    const isExternal = Boolean(activeTag && (!state.allianceLive?.clans || !state.allianceLive.clans[activeTag]));
    return `
      <div class="intel-stack">
        <div class="neu-card empty-box" style="padding:28px 16px">
          <div class="empty-title">${isExternal ? `当前部落（${escapeHtml(activeTag)}）不在 13 个兄弟部落云端快照中` : '暂无当前部落的死鱼雷达数据'}</div>
          <div>请从上方「兄弟部落」下拉框切换至 13 盟中的任意部落，查看 7 天低活跃与疑似死鱼清理雷达。</div>
        </div>
      </div>
    `;
  }

  const compareDays = Number(radar.compareDays || 0);
  const suspectCount = Number(radar.suspectCount || 0);
  const watchCount = Number(radar.watchCount || 0);
  const allRows = radar.rows;
  const filterMode = state.inactiveFilter || 'all';
  const visibleRows =
    filterMode === 'suspect'
      ? allRows.filter((r) => r.status === 'suspect')
      : filterMode === 'watch'
        ? allRows.filter((r) => r.status === 'watch')
        : allRows;

  const fmtDelta = (val) => {
    if (val === null || val === undefined) return '<span class="val-muted">-</span>';
    const n = Number(val);
    if (!Number.isFinite(n)) return '<span class="val-muted">-</span>';
    if (n > 0) return `<span class="val-pos">+${n.toLocaleString()}</span>`;
    if (n < 0) return `<span class="val-neg">${n.toLocaleString()}</span>`;
    return '<span class="val-muted">0</span>';
  };

  return `
    <div class="intel-stack">
      <div class="neu-card panel-card">
        <div class="panel-head">
          <div class="title-with-help">
            <h3 class="panel-title">死鱼雷达 · ${escapeHtml(clanLive.name || clanLive.tag)}</h3>
            ${renderHelpTipBtn(compareDays > 0 ? `对比近 ${compareDays} 天快照（基线 ${radar.compareDate || ''}）判定低活跃与疑似死鱼` : `已记录首日基线（${radar.compareDate || '今日'}），次日起开启跨日增量追踪`)}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            <span class="pill ${suspectCount > 0 ? 'pill-crimson' : 'pill-emerald'}">${suspectCount > 0 ? `死鱼 ${suspectCount}` : '活跃'}</span>
            <button type="button" class="icon-circle-btn tone-gold" id="btnCopyInactiveRadar" title="一键复制清人提醒名单" aria-label="复制清人提醒名单">${uiIcon('copy', 14)}</button>
          </div>
        </div>

        <div class="stat-grid-3">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">对比周期</span>
            <span class="stat-tile-val" style="color:var(--sapphire)">${compareDays > 0 ? `${compareDays} 天` : '首日基线'}</span>
            <span class="stat-tile-sub">${escapeHtml(radar.compareDate || '今日')}</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">疑似死鱼</span>
            <span class="stat-tile-val" style="color:${suspectCount > 0 ? 'var(--crimson)' : 'var(--emerald)'}">${suspectCount} 人</span>
            <span class="stat-tile-sub">建议优先清理</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">待观察</span>
            <span class="stat-tile-val" style="color:var(--gold)">${watchCount} 人</span>
            <span class="stat-tile-sub">零捐零收未突袭</span>
          </div>
        </div>

        <div class="chip-grid-3">
          <button type="button" class="chip ${filterMode === 'all' ? 'active-sapphire' : ''}" data-inactive-filter="all">全部 (${allRows.length})</button>
          <button type="button" class="chip ${filterMode === 'suspect' ? 'active-danger' : ''}" data-inactive-filter="suspect">疑似死鱼 (${suspectCount})</button>
          <button type="button" class="chip ${filterMode === 'watch' ? 'active-gold' : ''}" data-inactive-filter="watch">待观察 (${watchCount})</button>
        </div>

        ${
          visibleRows.length === 0
            ? '<div class="empty-box" style="padding:20px 12px"><div class="empty-title">当前筛选下暂无低活跃成员</div></div>'
            : `<div class="pro-table-wrap">
                 <table class="pro-data-table" aria-label="7天低活跃与疑似死鱼清理雷达表">
                   <thead>
                     <tr>
                       <th class="col-sticky" title="成员">成员</th>
                       <th title="活跃状态">状态</th>
                       <th title="${compareDays > 0 ? `近${compareDays}天捐兵增量` : '本季捐兵'}">${compareDays > 0 ? `↑${compareDays}d` : '↑捐'}</th>
                       <th title="${compareDays > 0 ? `近${compareDays}天收兵增量` : '本季收兵'}">${compareDays > 0 ? `↓${compareDays}d` : '↓收'}</th>
                       <th title="奖杯变化">🏆±</th>
                       <th title="周末都城突袭刀数">🏅</th>
                       <th title="判定说明">说明</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${visibleRows
                       .map((m, idx) => {
                         const stCls =
                           m.status === 'suspect'
                             ? 'pill-crimson'
                             : m.status === 'watch'
                               ? 'pill-gold'
                               : 'pill-emerald';
                         return `
                           <tr>
                             <td class="col-sticky">
                               <div class="tbl-player-cell">
                                 <span class="tbl-rank">${idx + 1}</span>
                                 <span class="tbl-player-name" title="${escapeHtml(m.name)} (${escapeHtml(m.tag || '')})">${escapeHtml(m.name)}</span>
                                 ${m.townHallLevel ? `<span class="tbl-th-tag">TH${escapeHtml(m.townHallLevel)}</span>` : ''}
                               </div>
                             </td>
                             <td><span class="pill ${stCls}">${escapeHtml(m.statusLabel || m.status)}</span></td>
                             <td>${compareDays > 0 ? fmtDelta(m.deltaDonations) : Number(m.donations || 0).toLocaleString()}</td>
                             <td>${compareDays > 0 ? fmtDelta(m.deltaReceived) : Number(m.donationsReceived || 0).toLocaleString()}</td>
                             <td>${compareDays > 0 ? fmtDelta(m.deltaTrophies) : '<span class="val-muted">-</span>'}</td>
                             <td>${Number(m.raidAttacks || 0)} 刀</td>
                             <td style="font-size:11.5px;color:var(--text-soft)">${escapeHtml(m.reason || '-')}</td>
                           </tr>
                         `;
                       })
                       .join('')}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    </div>
  `;
}

function renderClanMembersWrapper() {
  const tab = state.clanMemberTab || 'donations';
  let body = '';
  if (tab === 'inactive') {
    body = renderClanInactiveSubtab();
  } else if (tab === 'warplan') {
    body = renderClanWarPlanSubtab();
  } else {
    body = renderClanDonationsSubtab();
  }

  return `
    <div class="intel-stack">
      <div class="intel-mode-row">
        <div class="neu-card clan-inner-seg-card sub-segment-bar">
          <div class="neu-inset seg-switch seg-grid-3" role="tablist" aria-label="成员管理分组">
            ${CLAN_MEMBER_TABS.map(
              (t) => `<button type="button" class="seg-btn ${tab === t.id ? 'active-gold' : ''}" data-clan-member-tab="${t.id}">${escapeHtml(t.label)}</button>`
            ).join('')}
          </div>
        </div>
      </div>
      ${body}
    </div>
  `;
}

function renderClanAuditWrapper() {
  const tab = state.clanAuditTab || 'spy';
  const powerMode =
    state.intel.playerPowerMode === 'legend'
      ? 'legend'
      : state.intel.playerPowerMode === 'top200'
        ? 'top200'
        : 'recruit';
  let body = '';
  if (tab === 'player') {
    body = renderClanRecruitSubtab();
  } else if (tab === 'blacklist') {
    body = renderClanBlacklistSubtab();
  } else {
    body = renderClanSpySubtab();
  }

  return `
    <div class="intel-stack">
      <div class="intel-mode-row">
        <div class="neu-card clan-inner-seg-card sub-segment-bar">
          <div class="neu-inset seg-switch seg-grid-3" role="tablist" aria-label="排查与风控分组">
            ${CLAN_AUDIT_TABS.map(
              (t) => `<button type="button" class="seg-btn ${tab === t.id ? 'active-elixir' : ''}" data-clan-audit-tab="${t.id}">${escapeHtml(t.label)}</button>`
            ).join('')}
          </div>
        </div>
        ${
          tab === 'player'
            ? `<div class="neu-card clan-inner-seg-card sub-segment-bar">
                 <div class="neu-inset seg-switch seg-grid-3" role="tablist" aria-label="玩家战力功能切换">
                   <button type="button" class="seg-btn ${powerMode === 'recruit' ? 'active-elixir' : ''}" data-player-power-mode="recruit">部落战背调</button>
                   <button type="button" class="seg-btn ${powerMode === 'legend' ? 'active-gold' : ''}" data-player-power-mode="legend">传奇杯日报</button>
                   <button type="button" class="seg-btn ${powerMode === 'top200' ? 'active-gold' : ''}" data-player-power-mode="top200">👑 全球Top200</button>
                 </div>
               </div>`
            : ''
        }
      </div>
      ${body}
    </div>
  `;
}

function renderAllianceSwitcherBar() {
  if (!Array.isArray(state.allianceClans) || state.allianceClans.length === 0) return '';
  const activeTag = getActiveAllianceClanTag(true);
  const matched = state.allianceClans.some((c) => c.tag === activeTag);
  const configured = Boolean(state.allianceLive?.configured);
  const updText = configured ? formatAllianceUpdatedAt(state.allianceLive.updatedAt) : '';

  return `
    <div class="neu-card alliance-switcher-bar">
      <span class="alliance-switcher-label" title="切换兄弟部落">
        ${uiIcon('castle', 15)}
      </span>
      <select class="neu-select alliance-clan-select" id="selectAllianceClan" aria-label="切换兄弟部落">
        ${
          !matched
            ? `<option value="" selected>${activeTag ? `自定义：${escapeHtml(activeTag)}` : '选择兄弟部落...'}</option>`
            : ''
        }
        ${state.allianceClans
          .map(
            (c) =>
              `<option value="${escapeHtml(c.tag)}" ${c.tag === activeTag ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.tag)})</option>`
          )
          .join('')}
      </select>
      ${
        configured && updText
          ? `<span class="pill pill-emerald alliance-sync-pill" title="云端更新时间">${uiIcon('clock', 12)}<span>${escapeHtml(updText)}</span></span>`
          : ''
      }
    </div>
  `;
}

function renderClanWarSubtab() {
  const it = state.intel;
  const activeTargetTag = normalizeTag(it.warSearchTag || state.clanTag);
  const rawReport = it.warReport;
  const reportTag = normalizeTag(rawReport?.clanTag || '');
  const reportMatchesTarget = !activeTargetTag || !reportTag || reportTag === activeTargetTag;
  const report = reportMatchesTarget ? rawReport : null;
  const hasReport = Boolean(report && (report.totalFetched > 0 || report.combined.length > 0));
  const ownTag = normalizeTag(report?.clanTag || it.warSearchTag || state.clanTag);
  const cwl =
    reportMatchesTarget && (hasReport || it.cwlSeasons.length > 0 || it.cwlGroup)
      ? calculateCwlBonus(it.cwlSeasons, it.cwlGroup, it.cwlBonusCount, ownTag)
      : null;

  let reportBodyHtml = '';
  if (it.warLoading) {
    reportBodyHtml =
      '<div class="neu-card loading-box"><span class="spinner"></span><span>正在拉取近 60 场普通战/CWL 联赛、在部成员与连胜纪录...</span></div>';
  } else if (hasReport) {
    const mode = it.warMode;
    const isCombined = mode === 'combined';
    const isCwl = mode === 'cwl';
    const activeBucket = isCwl ? report.cwl : report.regular;
    const maxStreak = extractMaxWinStreak(report.records);

    const rawRows = isCombined ? report.combined : activeBucket.members;
    const filteredRows =
      report.hasLiveRoster && it.warOnlyInClan
        ? rawRows.filter((m) => m.inClan === true)
        : rawRows;
    const activeSortKey = isCombined ? it.warCombinedSortKey : it.warSortKey;
    const activeSortDir = isCombined ? it.warCombinedSortDir : it.warSortDir;
    const sortedRows = sortWarRows(filteredRows, activeSortKey, activeSortDir, isCombined);

    const missedPeople = activeBucket.members.filter((m) => m.missedAttacks > 0).length;
    const totalMissed = activeBucket.members.reduce((acc, m) => acc + (Number(m.missedAttacks) || 0), 0);
    const dualActiveCount = report.combined.filter((m) => m.regWars > 0 && m.cwlWars > 0).length;

    const kpiHtml = isCombined
      ? `
        <div class="stat-grid-4">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">综合统计人数</span>
            <span class="stat-tile-val" style="color:var(--sapphire)">${report.combined.length} 人</span>
            <span class="stat-tile-sub">${report.hasLiveRoster ? `在部 ${report.currentMemberCount} 人` : '双赛制去重'}</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">普通部落战</span>
            <span class="stat-tile-val" style="color:var(--gold)">${report.regular.warCount} 场</span>
            <span class="stat-tile-sub">胜率 ${report.regular.winRate}%</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">CWL 联赛战</span>
            <span class="stat-tile-val" style="color:var(--elixir)">${report.cwl.warCount} 轮</span>
            <span class="stat-tile-sub">胜率 ${report.cwl.winRate}%</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">双线参战主力</span>
            <span class="stat-tile-val" style="color:var(--emerald)">${dualActiveCount} 人</span>
            <span class="stat-tile-sub">普通+联赛均有出战</span>
          </div>
        </div>
      `
      : `
        <div class="stat-grid-4">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">胜 / 负 / 平</span>
            <span class="stat-tile-val" style="color:var(--emerald)">${activeBucket.wins}/${activeBucket.losses}/${activeBucket.ties}</span>
            <span class="stat-tile-sub">胜率 ${activeBucket.winRate}%</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">当前连胜</span>
            <span class="stat-tile-val" style="color:var(--gold)">${activeBucket.streak} ${isCwl ? '轮' : '场'}</span>
            <span class="stat-tile-sub">${!isCwl && maxStreak > 0 ? `历史最高 ${maxStreak} 连胜` : `共 ${activeBucket.warCount} ${isCwl ? '轮' : '场'}样本`}</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">场均星 / 摧毁</span>
            <span class="stat-tile-val" style="color:var(--sapphire)">${activeBucket.avgStars}★</span>
            <span class="stat-tile-sub">摧毁 ${activeBucket.avgDestruction}%</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">参战人数</span>
            <span class="stat-tile-val">${activeBucket.members.length} 人</span>
            <span class="stat-tile-sub" style="color:${missedPeople > 0 ? 'var(--crimson)' : 'var(--emerald)'}">${missedPeople > 0 ? `漏刀 ${missedPeople} 人(${totalMissed}刀)` : '全员满勤 0 漏刀'}</span>
          </div>
        </div>
      `;

    const modeTitle = isCombined ? '综合双赛制对比' : isCwl ? 'CWL 联赛攻防榜' : '普通部落战攻防榜';
    const warCards = !isCombined ? activeBucket.warCards || [] : [];
    const visibleWarCards = it.warShowAllCards ? warCards : warCards.slice(0, 6);

    const cardQuickSortHtml =
      it.warViewMode === 'card'
        ? isCombined
          ? `<div class="chip-grid-3">
               <button type="button" class="chip ${activeSortKey === 'overallTrueAvgStars' ? 'active-gold' : ''}" data-war-sort="overallTrueAvgStars">综合真实星</button>
               <button type="button" class="chip ${activeSortKey === 'overallNetDiff' ? 'active-sapphire' : ''}" data-war-sort="overallNetDiff">综合星差</button>
               <button type="button" class="chip ${activeSortKey === 'totalWars' ? 'active-elixir' : ''}" data-war-sort="totalWars">总参战场次</button>
             </div>`
          : `<div class="chip-grid-4">
               <button type="button" class="chip ${activeSortKey === 'trueAvgStars' ? 'active-gold' : ''}" data-war-sort="trueAvgStars">真实均星</button>
               <button type="button" class="chip ${activeSortKey === 'netStarDiff' ? 'active-sapphire' : ''}" data-war-sort="netStarDiff">攻防星差</button>
               <button type="button" class="chip ${activeSortKey === 'tripleRate' ? 'active-elixir' : ''}" data-war-sort="tripleRate">三星率</button>
               <button type="button" class="chip ${activeSortKey === 'missedAttacks' ? 'active-danger' : ''}" data-war-sort="missedAttacks">漏刀数</button>
             </div>`
        : '';

    reportBodyHtml = `
      <div class="neu-card panel-card">
        <div class="panel-head">
          <div style="min-width:0">
            <h3 class="panel-title">${escapeHtml(report.clanName || report.clanTag)}</h3>
            <div style="font-size:12px;color:var(--text-muted)">
              ${escapeHtml(report.clanTag)} · 共采 ${report.totalFetched} 场（普通 ${report.regular.warCount} 场 / 联赛 ${report.cwl.warCount} 轮）
            </div>
          </div>
          ${report.hasLiveRoster ? `<span class="pill pill-emerald">在部 ${report.currentMemberCount} 人</span>` : ''}
        </div>

        <div class="neu-inset seg-switch war-mode-seg" role="tablist" aria-label="赛制切分">
          <button type="button" class="seg-btn ${mode === 'regular' ? 'active-gold' : ''}" data-war-mode="regular">
            <span>普通部落战</span>
            <span class="seg-sub">${report.regular.warCount}场 · 2刀制</span>
          </button>
          <button type="button" class="seg-btn ${mode === 'cwl' ? 'active-elixir' : ''}" data-war-mode="cwl">
            <span>CWL 联赛战</span>
            <span class="seg-sub">${report.cwl.warCount}轮 · 1刀制</span>
          </button>
          <button type="button" class="seg-btn ${mode === 'combined' ? 'active' : ''}" data-war-mode="combined">
            <span>综合对比</span>
            <span class="seg-sub">${report.combined.length}人同屏</span>
          </button>
        </div>

        ${kpiHtml}

        <div class="action-stack">
          <button type="button" class="neu-btn neu-btn-emerald btn-full" id="btnExportWarXlsx">
            ${uiIcon('excel', 16)}
            <span>导出 Excel</span>
          </button>
          <div class="btn-grid-2">
            <button type="button" class="neu-pill-btn" id="btnCopyMissedReport" style="color:var(--crimson)">${uiIcon('copy', 13)}<span>催刀榜</span></button>
            <button type="button" class="neu-pill-btn" id="btnCopyMvpReport" style="color:var(--emerald)">${uiIcon('copy', 13)}<span>三星红榜</span></button>
          </div>
        </div>
      </div>

      <div class="neu-card panel-card">
        <div class="table-toolbar">
          <div class="table-toolbar-left">
            <h3 class="panel-title">${modeTitle}</h3>
            <span class="pill pill-muted">${sortedRows.length} 人</span>
            ${
              report.hasLiveRoster
                ? `<button type="button" class="in-clan-toggle ${it.warOnlyInClan ? 'active' : ''}" id="btnToggleOnlyInClan">${it.warOnlyInClan ? '✓ 仅看在部成员' : '仅看在部成员'}</button>`
                : ''
            }
          </div>
          <div class="table-toolbar-right">
            <div class="neu-inset seg-switch seg-grid-2 view-mode-seg" role="tablist" aria-label="视图切换">
              <button type="button" class="seg-btn ${it.warViewMode === 'table' ? 'active' : ''}" data-war-view="table">大表格</button>
              <button type="button" class="seg-btn ${it.warViewMode === 'card' ? 'active-gold' : ''}" data-war-view="card">卡片</button>
            </div>
          </div>
        </div>

        ${renderWarBenchmarkStrip()}

        ${
          it.warViewMode === 'table'
            ? `<div class="table-scroll-hint">
                 <span>左右滑动看 14 列 · 点表头可排序</span>
                 <span>首列已冻结</span>
               </div>`
            : cardQuickSortHtml
        }

        ${
          sortedRows.length === 0
            ? `<div class="empty-box" style="padding:28px 16px">
                 <div class="empty-title">当前赛制暂无成员记录</div>
                 <div>${it.warOnlyInClan ? '可关闭「仅看在部成员」查看全部历史参战人员，或切换其他赛制标签。' : '该部落近期样本中暂无此赛制记录，可切换到其他赛制标签查看。'}</div>
               </div>`
            : it.warViewMode === 'table'
              ? isCombined
                ? renderCombinedTable(sortedRows, {
                    hasLiveRoster: report.hasLiveRoster,
                    sortKey: activeSortKey,
                    sortDir: activeSortDir
                  })
                : renderWarBucketTable(sortedRows, {
                    isCwl,
                    hasLiveRoster: report.hasLiveRoster,
                    sortKey: activeSortKey,
                    sortDir: activeSortDir
                  })
              : isCombined
                ? renderCombinedCards(sortedRows, { hasLiveRoster: report.hasLiveRoster })
                : renderWarBucketCards(sortedRows, { isCwl, hasLiveRoster: report.hasLiveRoster })
        }
      </div>

      ${
        !isCombined && warCards.length > 0
          ? `<details class="neu-card compact-collapse">
               <summary class="compact-collapse-summary">
                 <div class="compact-summary-left">
                   <strong class="compact-summary-title">近期${isCwl ? ' CWL 联赛' : '普通部落战'}对阵记录</strong>
                   <span class="pill pill-muted">共 ${warCards.length} ${isCwl ? '轮' : '场'}</span>
                 </div>
                 <span class="compact-summary-arrow">▾</span>
               </summary>
               <div class="compact-collapse-body">
                 <div class="war-cards-grid">
                   ${visibleWarCards
                     .map(
                       (w) => `
                       <div class="neu-card-sm war-history-card ${w.result}">
                         <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                           <span class="pill ${w.result === 'win' ? 'pill-emerald' : w.result === 'loss' ? 'pill-crimson' : 'pill-gold'}">${escapeHtml(w.resultLabel)} · ${w.teamSize}v${w.teamSize}</span>
                           <span style="font-size:11.5px;color:var(--text-muted)">${escapeHtml(w.dateText)}</span>
                         </div>
                         <div style="font-size:13.5px;font-weight:750;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                           vs ${escapeHtml(w.opponentName)}
                         </div>
                         <div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-soft)">
                           <strong>${w.ownStars}★ (${w.ownDestruction}%)</strong>
                           <span>:</span>
                           <span>${w.opponentStars}★ (${w.opponentDestruction}%)</span>
                         </div>
                       </div>
                     `
                     )
                     .join('')}
                 </div>
                 ${
                   warCards.length > 6
                     ? `<div class="war-cards-toggle-row">
                          <button type="button" class="neu-pill-btn" id="btnToggleAllWarCards">
                            ${it.warShowAllCards ? '收起至前 6 场 ▴' : `展开全部 ${warCards.length} ${isCwl ? '轮' : '场'} ▾`}
                          </button>
                        </div>`
                     : ''
                 }
               </div>
             </details>`
          : ''
      }
    `;
  } else {
    reportBodyHtml =
      '<div class="neu-card empty-box" style="padding:28px 16px"><div class="empty-title">输入全服任意部落 #标签免费查询，或选上方示范盟一键出战报</div><div>全服通用：自动分离普通战与 CWL 联赛，支持双向冻结大表格与 8 表 Excel 导出。</div></div>';
  }

  return `
    <div class="intel-stack">
      <div class="neu-card compact-search-bar">
        <div class="input-row-inline">
          <input class="neu-inset text-input" id="warClanTagInput" placeholder="输入全服任意部落 #标签免费查询，如 #2RUUUJ8JJ" value="${escapeHtml(it.warSearchTag || state.clanTag)}" />
          <button type="button" class="neu-btn neu-btn-gold" id="btnFetchClanWar" ${it.warLoading ? 'disabled' : ''}>
            ${it.warLoading ? '拉取中...' : '拉取战报'}
          </button>
        </div>
        ${it.warError ? `<div class="error-banner">${escapeHtml(it.warError)}</div>` : ''}
      </div>

      ${renderAllianceLiveWarAndRaidBlock()}

      ${reportBodyHtml}

      ${!hasReport || it.warMode === 'cwl' ? renderCwlBenchmarkCard() : ''}

      ${cwl && (!hasReport || it.warMode === 'cwl') ? renderCwlArchiveCard(cwl) : ''}
    </div>
  `;
}

function renderLegendSvgChart(points = []) {
  if (!Array.isArray(points) || points.length === 0) return '';
  const data = points.slice(-24);
  const w = 640;
  const h = 214;
  const padL = 38;
  const padR = 14;
  const padT = 24;
  const padB = 30;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const nets = data.map((d) => Number(d.netTrophies) || 0);
  const maxPos = Math.max(20, ...nets, 0);
  const minNeg = Math.min(-20, ...nets, 0);
  const span = Math.max(1, maxPos - minNeg);
  const zeroY = padT + (maxPos / span) * innerH;

  const slotW = innerW / data.length;
  const barW = Math.max(8, Math.min(24, slotW * 0.62));
  const tickStep = data.length <= 8 ? 1 : data.length <= 16 ? 2 : 3;

  const barsSvg = data
    .map((pt, idx) => {
      const val = Number(pt.netTrophies) || 0;
      const cx = padL + idx * slotW + slotW / 2;
      const x = cx - barW / 2;
      const barH = Math.max(2, (Math.abs(val) / span) * innerH);
      const y = val >= 0 ? zeroY - barH : zeroY;
      const fill = val >= 0 ? '#10B981' : '#E11D48';
      const showVal =
        data.length <= 12 || idx === data.length - 1 || (idx % 2 === 0 && idx < data.length - 2);
      const labelY = val >= 0 ? Math.max(13, y - 5) : Math.min(h - padB + 10, y + barH + 11);
      const showTick =
        idx === data.length - 1 || (idx % tickStep === 0 && data.length - 1 - idx >= Math.min(2, tickStep));
      const valText = val > 0 ? `+${val}` : String(val);

      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3.5" fill="${fill}" opacity="0.9">
            <title>${escapeHtml(pt.day)}：净 ${valText} 杯（攻 +${pt.attackTrophies} / 防 -${pt.defenseLossAbs}）</title>
          </rect>
          ${showVal ? `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${val >= 0 ? '#047857' : '#BE123C'}">${valText}</text>` : ''}
          ${showTick ? `<text x="${cx.toFixed(1)}" y="${(h - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="#64748B">${escapeHtml(pt.shortDay || pt.day.slice(5))}</text>` : ''}
        </g>
      `;
    })
    .join('');

  return `
    <div class="neu-inset legend-chart-wrap">
      <div class="legend-chart-head">
        <span>每日净涨跌杯趋势图（近 ${data.length} 个活跃日）</span>
        <span class="legend-chart-dots">
          <span class="legend-dot-item"><span class="legend-dot pos"></span>净涨杯</span>
          <span class="legend-dot-item"><span class="legend-dot neg"></span>净掉杯</span>
        </span>
      </div>
      <svg class="legend-svg-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="传奇杯每日净涨跌柱状图">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${w - padR}" y2="${zeroY.toFixed(1)}" stroke="rgba(71,85,105,0.45)" stroke-width="1.2" />
        <line x1="${padL}" y1="${(padT + innerH).toFixed(1)}" x2="${w - padR}" y2="${(padT + innerH).toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="3 3" />
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" font-size="10" font-weight="700" fill="#047857">+${Math.round(maxPos)}</text>
        <text x="${padL - 5}" y="${(zeroY + 3).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#64748B">0</text>
        <text x="${padL - 5}" y="${(padT + innerH + 3).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#BE123C">${Math.round(minNeg)}</text>
        ${barsSvg}
      </svg>
    </div>
  `;
}

function renderLegendDailyPanel() {
  const it = state.intel;
  const prof = it.legendProfile;
  const selfTag = normalizeTag(state.profile.tag);

  let resultHtml = '';
  if (it.legendLoading) {
    resultHtml =
      '<div class="neu-card loading-box"><span class="spinner"></span><span>正在拉取传奇杯当季 +8/-8 攻防日报、实测配兵与历届结算...</span></div>';
  } else if (prof) {
    if (!prof.hasLegendData) {
      resultHtml = `
        <div class="neu-card empty-box" style="padding:32px 18px">
          <div class="empty-title">${escapeHtml(prof.playerName || it.legendTag)} 近期暂无传奇杯冲杯记录</div>
          <div style="margin-bottom:14px">该玩家本赛季尚未进入传奇杯或暂无公开的 +8/-8 攻防活跃日。</div>
          <button type="button" class="neu-btn neu-btn-gold" id="btnTryLegendDemo">一键体验全球传奇榜首示例 (#QUCRRQJPJ)</button>
        </div>
      `;
    } else {
      const st = prof.stats || {};
      const netAvg = Number(st.netPerDayAvg) || 0;
      const offAvg = Number(st.averageOffense) || 0;
      const defAvg = Math.abs(Number(st.averageDefense) || 0);
      const seasonLabel =
        prof.seasonStart && prof.seasonEnd
          ? `${String(prof.seasonStart).slice(0, 10)} ~ ${String(prof.seasonEnd).slice(0, 10)}`
          : '本赛季传奇追踪';

      resultHtml = `
        <div class="neu-card panel-card">
          <div class="panel-head">
            <div style="min-width:0">
              <h3 class="panel-title">${escapeHtml(prof.playerName || it.legendTag)}</h3>
              <div style="font-size:12px;color:var(--text-muted)">${escapeHtml(prof.playerTag || it.legendTag)} · ${escapeHtml(seasonLabel)}</div>
            </div>
            <span class="pill pill-gold">活跃 ${prof.activeDaysCount} 天</span>
          </div>

          <div class="stat-grid-4">
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">记录活跃天数</span>
              <span class="stat-tile-val">${prof.activeDaysCount} 天</span>
              <span class="stat-tile-sub">攻 ${st.attacks || 0} 刀 / 防 ${st.defenses || 0} 次</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">场均进攻涨杯</span>
              <span class="stat-tile-val" style="color:var(--emerald)">+${offAvg.toFixed(1)}</span>
              <span class="stat-tile-sub">三星率 ${Number(st.tripleRate || 0)}% (${st.attackTriples || 0}三)</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">场均防守掉杯</span>
              <span class="stat-tile-val" style="color:var(--crimson)">-${defAvg.toFixed(1)}</span>
              <span class="stat-tile-sub">被三星 ${st.defenseTriples || 0} 次</span>
            </div>
            <div class="neu-card-sm stat-tile">
              <span class="stat-tile-label">日均净涨跌</span>
              <span class="stat-tile-val" style="color:${netAvg >= 0 ? 'var(--emerald)' : 'var(--crimson)'}">${netAvg >= 0 ? '+' : ''}${netAvg.toFixed(1)}</span>
              <span class="stat-tile-sub">每日攻防净胜均值</span>
            </div>
          </div>

          ${renderLegendSvgChart(prof.chartPoints)}
        </div>

        ${
          Array.isArray(prof.armyLinks) && prof.armyLinks.length > 0
            ? `<div class="neu-card panel-card">
                 <div class="panel-head">
                   <h3 class="panel-title">传奇大神当季实测配兵</h3>
                   <span class="pill pill-elixir">${prof.armyLinks.length} 套可抄</span>
                 </div>
                 <div class="legend-army-grid">
                   ${prof.armyLinks
                     .map(
                       (a) => `
                       <div class="neu-card-sm legend-army-card">
                         <div class="legend-army-head">
                           <strong style="font-size:13.5px">实测冲杯配兵 #${a.index}</strong>
                           <span class="pill pill-gold">直达游戏</span>
                         </div>
                         <div style="display:flex;gap:8px;align-items:center">
                           <a class="neu-btn neu-btn-elixir" style="flex:1;height:36px;font-size:12.5px" href="${escapeHtml(a.copyUrl)}" target="_blank" rel="noopener" data-direct-launch="${escapeHtml(a.copyUrl)}">${uiIcon('external', 14)}<span>直达游戏</span></a>
                           <button type="button" class="icon-circle-btn" data-copy-url="${escapeHtml(a.copyUrl)}" title="复制配兵链接" aria-label="复制配兵链接">${uiIcon('copy', 14)}</button>
                         </div>
                       </div>
                     `
                     )
                     .join('')}
                 </div>
               </div>`
            : ''
        }

        ${
          Array.isArray(prof.dailyRows) && prof.dailyRows.length > 0
            ? `<div class="neu-card panel-card">
                 <div class="panel-head">
                   <h3 class="panel-title">每日 +8 / -8 攻防明细</h3>
                   <span class="pill pill-muted">近 ${prof.dailyRows.length} 天</span>
                 </div>
                 <div class="pro-table-wrap">
                   <table class="pro-data-table" aria-label="传奇杯每日攻防明细表">
                     <thead>
                       <tr>
                         <th class="col-sticky" title="日期">日期</th>
                         <th title="当日进攻刀数">⚔️攻</th>
                         <th title="进攻涨杯">↑杯</th>
                         <th title="当日防守次数">🛡️防</th>
                         <th title="防守掉杯">↓杯</th>
                         <th title="当日净涨跌">±净</th>
                         <th title="结算奖杯与全球排名">🏆结算</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${prof.dailyRows
                         .map((r) => {
                           const net = Number(r.netTrophies) || 0;
                           const defAbs = Math.abs(Number(r.defenseTrophies) || 0);
                           const netCls = net > 0 ? 'val-pos' : net < 0 ? 'val-neg' : 'val-muted';
                           const rankText = r.globalRank ? ` · #${r.globalRank}` : '';
                           const closeText = r.closingTrophies ? `${r.closingTrophies}🏆${rankText}` : '-';
                           return `
                             <tr>
                               <td class="col-sticky"><strong style="font-size:12px">${escapeHtml(r.day)}</strong></td>
                               <td>${Number(r.attacks || 0)} 刀</td>
                               <td class="val-pos">+${Number(r.attackTrophies || 0)}</td>
                               <td>${Number(r.defenses || 0)} 次</td>
                               <td class="val-neg">-${defAbs}</td>
                               <td class="${netCls}">${net > 0 ? `+${net}` : net}</td>
                               <td>${escapeHtml(closeText)}</td>
                             </tr>
                           `;
                         })
                         .join('')}
                     </tbody>
                   </table>
                 </div>
               </div>`
            : ''
        }
      `;
    }

    if (Array.isArray(prof.pastSeasons) && prof.pastSeasons.length > 0) {
      resultHtml += `
        <div class="neu-card panel-card">
          <div class="panel-head">
            <h3 class="panel-title">历届传奇赛季结算档案</h3>
            <span class="pill pill-gold">近 ${prof.pastSeasons.length} 届</span>
          </div>
          <div class="war-cards-grid">
            ${prof.pastSeasons
              .map(
                (s) => `
                <div class="neu-card-sm war-history-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <strong>${escapeHtml(s.season || '未知赛季')}</strong>
                    <span class="pill pill-gold">🏆 ${Number(s.trophies || 0)}</span>
                  </div>
                  <div style="font-size:12px;color:var(--text-soft)">
                    ${escapeHtml(s.leagueName || 'Legend League')}
                  </div>
                  <div style="font-size:11.5px;color:var(--text-muted)">
                    进攻胜场 ${Number(s.attackWins || 0)}${s.expLevel ? ` · Lv.${s.expLevel}` : ''}
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </div>
      `;
    }
  } else {
    resultHtml =
      '<div class="neu-card empty-box" style="padding:36px 20px"><div class="empty-title">输入传奇玩家标签，查看每日 +8 / -8 冲杯趋势与实测配兵</div><div>可点上方「榜首示例 #QUCRRQJPJ」一键体验实时传奇数据与配兵直拷！</div></div>';
  }

  return `
    <div class="bento-audit">
      <div class="bento-sticky-side">
        <div class="neu-card panel-card">
          <div class="panel-head">
            <div class="title-with-help">
              <h3 class="panel-title">传奇杯冲杯日报</h3>
              ${renderHelpTipBtn('支持输入全服任意传奇杯玩家 #标签免费查询（示范盟可输昵称），查看每日 +8/-8 攻防趋势与实测配兵')}
            </div>
            <span class="pill pill-gold">+8/-8</span>
          </div>
          <div class="input-row-inline">
            <input class="neu-inset text-input" id="legendPlayerInput" placeholder="输入全服任意传奇玩家 #标签免费查询" value="${escapeHtml(it.legendInput)}" />
            <button type="button" class="neu-btn neu-btn-gold" id="btnRunLegendCheck" ${it.legendLoading ? 'disabled' : ''}>
              ${it.legendLoading ? '查询中' : '查传奇'}
            </button>
          </div>
          <div id="legendSuggestSlot">${renderAuditAllySuggestHtml('legend', it.legendInput)}</div>
          <div class="btn-grid-2">
            <button type="button" class="neu-pill-btn" id="btnFillLegendDemo" style="color:var(--gold)">榜首示例</button>
            <button type="button" class="neu-pill-btn" id="btnFillLegendSelf">${selfTag ? `我的 ${selfTag}` : '我的村庄'}</button>
          </div>
          ${it.legendError ? `<div class="error-banner">${escapeHtml(it.legendError)}</div>` : ''}
        </div>
      </div>

      <div class="bento-main">
        ${resultHtml}
      </div>
    </div>
  `;
}

function renderClanRecruitSubtab() {
  const it = state.intel;
  const mode =
    it.playerPowerMode === 'legend'
      ? 'legend'
      : it.playerPowerMode === 'top200'
        ? 'top200'
        : 'recruit';
  const prof = it.recruitProfile;
  const profTag = normalizeTag(prof?.playerTag || '');
  const mergedBl = getMergedBlacklist();
  const blHit = profTag
    ? mergedBl.find((b) => normalizeTag(b.tag) === profTag)
    : null;
  const localBlHit = profTag
    ? state.blacklist.some((b) => normalizeTag(b.tag) === profTag)
    : false;

  if (mode === 'legend') {
    return renderLegendDailyPanel();
  }
  if (mode === 'top200') {
    return renderLegendTop200Panel();
  }

  return `
    <div class="bento-audit">
      <div class="bento-sticky-side">
        <div class="neu-card panel-card">
          <div class="panel-head">
            <div class="title-with-help">
              <h3 class="panel-title">招人战力背调</h3>
              ${renderHelpTipBtn('支持输入全服任意玩家 #标签免费查询，自动汇总近期公开出刀的三星率、黑三率、30天跳槽次数与黑名单交叉比对')}
            </div>
          </div>
          <div class="input-row-inline">
            <input class="neu-inset text-input" id="recruitPlayerInput" placeholder="输入全服任意玩家 #标签免费背调" value="${escapeHtml(it.recruitInput)}" />
            <button type="button" class="neu-btn neu-btn-elixir" id="btnRunRecruitCheck" ${it.recruitLoading ? 'disabled' : ''}>
              ${it.recruitLoading ? '背调中' : '查战力'}
            </button>
          </div>
          <div id="recruitSuggestSlot">${renderAuditAllySuggestHtml('recruit', it.recruitInput)}</div>
          ${it.recruitError ? `<div class="error-banner">${escapeHtml(it.recruitError)}</div>` : ''}
        </div>
      </div>

      <div class="bento-main">
        ${
          it.recruitLoading
            ? '<div class="neu-card loading-box"><span class="spinner"></span><span>正在拉取该玩家出刀记录与进退轨迹...</span></div>'
            : prof
              ? `
                <div class="neu-card panel-card">
                  <div class="panel-head" style="flex-wrap:wrap">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <h3 class="panel-title">${escapeHtml(prof.playerName || profTag || '未知玩家')}</h3>
                      ${profTag ? `<span class="pill pill-muted">${escapeHtml(profTag)}</span>` : ''}
                      ${prof.latestTh ? `<span class="pill pill-gold">TH${escapeHtml(prof.latestTh)}</span>` : ''}
                      ${
                        blHit
                          ? blHit.shared
                            ? `<span class="pill pill-crimson pill-alliance-bl">🛡 全盟黑名单 · ${escapeHtml(blHit.category || '黑名单')}</span>`
                            : `<span class="pill pill-crimson">⚠ 黑名单 · ${escapeHtml(blHit.category)}</span>`
                          : ''
                      }
                    </div>
                    ${
                      profTag && !blHit?.shared
                        ? `<button type="button" class="neu-pill-btn" style="color:${localBlHit ? 'var(--text-soft)' : 'var(--crimson)'}" data-quick-blacklist-tag="${escapeHtml(profTag)}" data-quick-blacklist-name="${escapeHtml(prof.playerName || profTag)}" data-quick-blacklist-cat="其他违规" data-quick-blacklist-reason="${escapeHtml(prof.verdict)}">
                             ${localBlHit ? '取消拉黑' : '拉黑'}
                           </button>`
                        : ''
                    }
                  </div>

                  <div class="neu-inset" style="padding:11px 13px;font-size:13px;color:var(--text)">
                    <strong>背调结论：</strong>${escapeHtml(prof.verdict)}
                  </div>

                  <div class="tag-list" style="margin-top:0">
                    ${prof.tags.map((t) => `<span class="pill ${t.includes('预警') || t.includes('偏高') ? 'pill-crimson' : t.includes('主力') || t.includes('稳定') ? 'pill-emerald' : 'pill-sapphire'}">${escapeHtml(t)}</span>`).join('')}
                  </div>

                  <div class="stat-grid-4">
                    <div class="neu-card-sm stat-tile">
                      <span class="stat-tile-label">样本刀数</span>
                      <span class="stat-tile-val">${prof.totalAttacks}</span>
                      <span class="stat-tile-sub">近期公开</span>
                    </div>
                    <div class="neu-card-sm stat-tile">
                      <span class="stat-tile-label">三星率</span>
                      <span class="stat-tile-val" style="color:var(--emerald)">${prof.tripleRate}%</span>
                      <span class="stat-tile-sub">黑三 ${prof.oneOrZeroRate}%</span>
                    </div>
                    <div class="neu-card-sm stat-tile">
                      <span class="stat-tile-label">场均星</span>
                      <span class="stat-tile-val" style="color:var(--sapphire)">${prof.avgStars}★</span>
                      <span class="stat-tile-sub">摧毁 ${prof.avgDestruction}%</span>
                    </div>
                    <div class="neu-card-sm stat-tile">
                      <span class="stat-tile-label">30天跳槽</span>
                      <span class="stat-tile-val" style="color:${prof.recent30dHops >= 4 ? 'var(--crimson)' : 'var(--gold)'}">${prof.recent30dHops} 次</span>
                      <span class="stat-tile-sub">${prof.recent30dHops >= 4 ? '频繁换部' : '较稳定'}</span>
                    </div>
                  </div>

                  <div class="rate-bars">
                    <div class="rate-bar-row">
                      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700">
                        <span style="color:#047857">三星率</span><span>${prof.tripleRate}%</span>
                      </div>
                      <div class="rate-bar-track"><div class="rate-bar-fill triple" style="width:${prof.tripleRate}%"></div></div>
                    </div>
                    <div class="rate-bar-row">
                      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700">
                        <span style="color:var(--sapphire)">二星率</span><span>${prof.twoStarRate}%</span>
                      </div>
                      <div class="rate-bar-track"><div class="rate-bar-fill two" style="width:${prof.twoStarRate}%"></div></div>
                    </div>
                    <div class="rate-bar-row">
                      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700">
                        <span style="color:var(--crimson)">一星 / 黑三率</span><span>${prof.oneOrZeroRate}%</span>
                      </div>
                      <div class="rate-bar-track"><div class="rate-bar-fill fail" style="width:${prof.oneOrZeroRate}%"></div></div>
                    </div>
                  </div>
                </div>

                ${
                  prof.recentHits.length > 0
                    ? `<div class="neu-card panel-card">
                         <h3 class="panel-title">近期出刀明细（${prof.recentHits.length} 刀）</h3>
                         <div class="member-list">
                           ${prof.recentHits
                             .map(
                               (h) => `
                               <div class="neu-card-sm" style="padding:9px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px">
                                 <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                                   <span class="pill ${h.stars === 3 ? 'pill-emerald' : h.stars === 2 ? 'pill-sapphire' : 'pill-crimson'}">${h.stars}★ · ${h.destructionPercentage}%</span>
                                   <span>打 ${h.defenderTh ? `TH${h.defenderTh}` : '对手'} ${escapeHtml(h.defenderName || '')}</span>
                                   ${h.fresh ? '<span class="pill pill-gold">初探</span>' : ''}
                                 </div>
                                 <span style="color:var(--text-muted);font-size:11.5px">${escapeHtml(h.dateText || '')}</span>
                               </div>
                             `
                             )
                             .join('')}
                         </div>
                       </div>`
                    : ''
                }
              `
              : '<div class="neu-card empty-box" style="padding:36px 20px"><div class="empty-title">输入应聘玩家标签，3 秒看透真实战力</div></div>'
        }
      </div>
    </div>
  `;
}

function renderClanWarPlanSubtab() {
  const it = state.intel;
  const plans = [...state.warPlans].sort((a, b) => (Number(a.pos) || 999) - (Number(b.pos) || 999));
  const isAdmin = Boolean(state.allianceShared.adminRole?.isAdmin);
  const activeClanTag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  const cloudMeta =
    state.allianceShared.warPlanMeta &&
    (!activeClanTag || normalizeTag(state.allianceShared.warPlanMeta.clanTag) === activeClanTag)
      ? state.allianceShared.warPlanMeta
      : null;
  const isCloudReadOnly = Boolean(cloudMeta && !isAdmin);
  const statusMeta = {
    pending: { label: '⏳ 待出刀', cls: 'pill-muted' },
    tripled: { label: '✅ 已三星', cls: 'pill-emerald' },
    cleanup: { label: '🟠 待补刀', cls: 'pill-gold' }
  };

  return `
    <div class="intel-stack">
      <div class="neu-card panel-card">
        <div class="panel-head">
          <div class="title-with-help">
            <h3 class="panel-title">出刀排兵板</h3>
            <span class="pill pill-muted">${plans.length} 位</span>
            ${cloudMeta ? '<span class="pill pill-emerald">☁️ 云端协同</span>' : ''}
            ${renderHelpTipBtn('切换兄弟部落自动同步全盟云端排兵；管理员编辑后可一键发布给全部成员实时查看')}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            <button type="button" class="icon-circle-btn tone-gold" id="btnCopyWarPlan" title="复制排兵指令" aria-label="复制排兵指令">${uiIcon('copy', 14)}</button>
            ${
              !isCloudReadOnly
                ? `<button type="button" class="icon-circle-btn" id="btnAddWarPlanRow" title="手动新增位号" aria-label="新增位号">${uiIcon('plus', 14)}</button>
                   ${plans.length > 0 ? `<button type="button" class="icon-circle-btn tone-crimson" id="btnClearWarPlan" title="清空排兵板" aria-label="清空排兵板">${uiIcon('trash', 14)}</button>` : ''}`
                : ''
            }
          </div>
        </div>

        ${
          cloudMeta
            ? `<div class="neu-inset warplan-cloud-bar">
                 <div class="warplan-cloud-meta">
                   <span>☁️ ${escapeHtml(cloudMeta.clanName || cloudMeta.clanTag)} 云端排兵</span>
                   <span>· 编辑者：<strong>${escapeHtml(cloudMeta.updatedByName || '管理层')}</strong></span>
                   ${cloudMeta.updatedAt ? `<span>· 更新：${escapeHtml(formatCloudTimeShort(cloudMeta.updatedAt))}</span>` : ''}
                 </div>
                 ${isCloudReadOnly ? '<span class="pill pill-sapphire">成员只读</span>' : '<span class="pill pill-gold">管理员可发布</span>'}
               </div>`
            : ''
        }

        <div class="warplan-action-row">
          ${
            !isCloudReadOnly
              ? `<button type="button" class="neu-btn neu-btn-sapphire" style="flex:1" id="btnImportWarPlan" ${it.warPlanImporting ? 'disabled' : ''}>
                   ${uiIcon('sync', 15)}<span>${it.warPlanImporting ? '导入中...' : '从最新部落战导入位号'}</span>
                 </button>`
              : ''
          }
          ${
            isAdmin
              ? `<button type="button" class="neu-btn neu-btn-emerald" style="flex:1" id="btnPublishCloudWarPlan" ${state.allianceShared.warPlanSaving || state.allianceShared.warPlanLoading ? 'disabled' : ''}>
                   ${uiIcon('star', 15)}<span>${state.allianceShared.warPlanSaving ? '发布中...' : state.allianceShared.warPlanLoading ? '同步排兵中...' : '发布云端排兵'}</span>
                 </button>`
              : ''
          }
        </div>
      </div>

      ${
        plans.length === 0
          ? '<div class="neu-card empty-box" style="padding:30px 16px"><div class="empty-title">暂无排兵记录</div></div>'
          : `<div class="member-list">
               ${plans
                 .map((p) => {
                   const st = statusMeta[p.status] || statusMeta.pending;
                   if (isCloudReadOnly) {
                     return `
                       <div class="neu-card warplan-item warplan-item-readonly">
                         <div class="warplan-top">
                           <div class="warplan-id-group">
                             <span class="pill pill-gold warplan-pos">#${escapeHtml(p.pos)}</span>
                             <strong class="warplan-readonly-name">${escapeHtml(p.memberName)}</strong>
                             ${toSafeInt(p.th, 0, 19, 0) > 0 ? `<span class="pill pill-muted warplan-th">TH${escapeHtml(toSafeInt(p.th, 0, 19, 0))}</span>` : ''}
                           </div>
                           <span class="pill ${st.cls}">${st.label}</span>
                         </div>
                         <div class="warplan-readonly-notes">
                           ${p.targetPos ? `<span class="pill pill-sapphire">目标 ${escapeHtml(p.targetPos)}</span>` : ''}
                           ${p.armyNote ? `<span class="pill pill-elixir">${escapeHtml(p.armyNote)}</span>` : ''}
                           ${p.tacticNote ? `<span class="warplan-readonly-tactic">${escapeHtml(p.tacticNote)}</span>` : ''}
                         </div>
                       </div>
                     `;
                   }
                   return `
                     <div class="neu-card warplan-item">
                       <div class="warplan-top">
                         <div class="warplan-id-group">
                           <span class="pill pill-gold warplan-pos">#${escapeHtml(p.pos)}</span>
                           <input class="mini-input warplan-name-input" data-wp-id="${escapeHtml(p.id)}" data-wp-field="memberName" value="${escapeHtml(p.memberName)}" placeholder="成员名" />
                           ${toSafeInt(p.th, 0, 19, 0) > 0 ? `<span class="pill pill-muted warplan-th">TH${escapeHtml(toSafeInt(p.th, 0, 19, 0))}</span>` : ''}
                         </div>
                         <div class="warplan-act-group">
                           <button type="button" class="neu-pill-btn ${st.cls} warplan-status-btn" data-wp-status="${escapeHtml(p.id)}" title="点击切换出刀状态">${st.label}</button>
                           <button type="button" class="icon-circle-btn sm tone-crimson" data-wp-del="${escapeHtml(p.id)}" title="删除此位号" aria-label="删除">${uiIcon('trash', 13)}</button>
                         </div>
                       </div>
                       <div class="warplan-fields">
                         <input class="mini-input warplan-target-input" data-wp-id="${escapeHtml(p.id)}" data-wp-field="targetPos" value="${escapeHtml(p.targetPos)}" placeholder="目标位号" />
                         <input class="mini-input warplan-army-input" data-wp-id="${escapeHtml(p.id)}" data-wp-field="armyNote" value="${escapeHtml(p.armyNote)}" placeholder="配兵流派（如 根骑火球）" />
                         <input class="mini-input warplan-tactic-input" data-wp-id="${escapeHtml(p.id)}" data-wp-field="tacticNote" value="${escapeHtml(p.tacticNote)}" placeholder="战术备注（如 清边防黑雷 / 留补刀）" />
                       </div>
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </div>
  `;
}

function renderDonationKpiAndRows() {
  const analysis = analyzeDonations(state.donationRecords, state.donationMinGoal);
  return {
    analysis,
    kpiHtml: `
      <div class="stat-grid-4">
        <div class="neu-card-sm stat-tile">
          <span class="stat-tile-label">台账总捐兵</span>
          <span class="stat-tile-val" style="color:var(--emerald)">${analysis.totalDonated.toLocaleString()}</span>
          <span class="stat-tile-sub">共 ${analysis.rows.length} 位成员</span>
        </div>
        <div class="neu-card-sm stat-tile">
          <span class="stat-tile-label">台账总收兵</span>
          <span class="stat-tile-val" style="color:var(--sapphire)">${analysis.totalReceived.toLocaleString()}</span>
          <span class="stat-tile-sub">综合捐收比 ${analysis.avgRatio}</span>
        </div>
        <div class="neu-card-sm stat-tile">
          <span class="stat-tile-label">已达标人数</span>
          <span class="stat-tile-val" style="color:var(--gold)">${analysis.qualifiedCount} 人</span>
          <span class="stat-tile-sub">达标线 ≥ ${state.donationMinGoal}</span>
        </div>
        <div class="neu-card-sm stat-tile">
          <span class="stat-tile-label">只收不捐预警</span>
          <span class="stat-tile-val" style="color:var(--crimson)">${analysis.warningCount} 人</span>
          <span class="stat-tile-sub">红牌重点提醒</span>
        </div>
      </div>
    `
  };
}

function renderClanDonationsSubtab() {
  const it = state.intel;
  const { analysis, kpiHtml } = renderDonationKpiAndRows();
  const isConfigured = Boolean(state.allianceLive?.configured);
  const clanLive = getActiveClanLive({ allowFallback: true });
  const hasLiveMembers = Boolean(isConfigured && clanLive && Array.isArray(clanLive.members) && clanLive.members.length > 0);
  const minGoal = Math.max(0, Number(state.donationMinGoal) || 0);

  let allianceLiveDonationHtml = '';
  const activeTag = getActiveAllianceClanTag(false);
  const isExternalTag = Boolean(activeTag && (!state.allianceLive?.clans || !state.allianceLive.clans[activeTag]));
  if (hasLiveMembers) {
    const members = clanLive.members;
    const unqualifiedCount = members.filter((m) => (Number(m.donations) || 0) < minGoal).length;
    const updText = formatAllianceUpdatedAt(state.allianceLive.updatedAt);

    allianceLiveDonationHtml = `
      <div class="neu-card panel-card">
        <div class="panel-head">
          <div class="title-with-help">
            <h3 class="panel-title">实时捐兵 · ${escapeHtml(clanLive.name || clanLive.tag)}</h3>
            ${updText ? `<span class="pill pill-emerald" title="云端更新时间">${uiIcon('clock', 12)}<span>${escapeHtml(updText)}</span></span>` : ''}
            ${renderHelpTipBtn('每 2 小时自动同步全员捐收数据；捐兵数绿色为已达标，红色为未达标')}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            <label class="live-goal-pill" title="本月捐兵达标线">
              <span>达标</span>
              <input type="number" class="mini-input live-goal-input" id="donationGoalInput" min="0" step="50" value="${state.donationMinGoal}" />
            </label>
            <button type="button" class="icon-circle-btn tone-sapphire" id="btnLoadAllianceDonToLedger" title="载入到自定义台账" aria-label="载入台账">${uiIcon('sync', 14)}</button>
            <button type="button" class="icon-circle-btn tone-gold" id="btnCopyAllianceDonReport" title="复制真实捐兵红黑榜" aria-label="复制红黑榜">${uiIcon('copy', 14)}</button>
          </div>
        </div>

        <div class="stat-grid-3">
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">总捐兵</span>
            <span class="stat-tile-val" style="color:var(--emerald)">${Number(clanLive.totalDonations || 0).toLocaleString()}</span>
            <span class="stat-tile-sub">${members.length} 人</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">总收兵</span>
            <span class="stat-tile-val" style="color:var(--sapphire)">${Number(clanLive.totalReceived || 0).toLocaleString()}</span>
            <span class="stat-tile-sub">在部 ${clanLive.memberCount || members.length} 人</span>
          </div>
          <div class="neu-card-sm stat-tile">
            <span class="stat-tile-label">未达标</span>
            <span class="stat-tile-val" style="color:${unqualifiedCount > 0 ? 'var(--crimson)' : 'var(--emerald)'}">${unqualifiedCount} 人</span>
            <span class="stat-tile-sub">达标线 ≥ ${minGoal}</span>
          </div>
        </div>

        <div class="pro-table-wrap">
          <table class="pro-data-table" aria-label="官方云端实时捐兵全员大表">
            <thead>
              <tr>
                <th class="col-sticky" title="成员昵称">成员</th>
                <th class="col-center" title="大本等级">大本</th>
                <th title="本季捐兵（绿=达标 / 红=未达标）">捐兵</th>
                <th title="本季收兵">收兵</th>
                <th title="捐收比">捐收比</th>
                <th title="当前奖杯数">奖杯</th>
              </tr>
            </thead>
            <tbody>
              ${members
                .map((m, idx) => {
                  const ok = (Number(m.donations) || 0) >= minGoal;
                  return `
                    <tr>
                      <td class="col-sticky">
                        <div class="tbl-player-cell">
                          <span class="tbl-rank">${idx + 1}</span>
                          <span class="tbl-player-name" title="${escapeHtml(m.name)}${m.roleLabel ? ` · ${escapeHtml(m.roleLabel)}` : ''}">${escapeHtml(m.name)}</span>
                        </div>
                      </td>
                      <td class="col-center">${m.townHallLevel ? `<span class="tbl-th-tag">${escapeHtml(m.townHallLevel)}</span>` : '-'}</td>
                      <td><span class="${ok ? 'don-val-ok' : 'don-val-warn'}" title="${ok ? '已达标' : '未达标红牌'}">${Number(m.donations || 0).toLocaleString()}</span></td>
                      <td>${Number(m.donationsReceived || 0).toLocaleString()}</td>
                      <td>${escapeHtml(m.ratioLabel || '0.00')}</td>
                      <td>${Number(m.trophies || 0) > 0 ? Number(m.trophies).toLocaleString() : '<span class="val-muted">-</span>'}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (isExternalTag) {
    allianceLiveDonationHtml = `
      <div class="alliance-setup-banner">
        <div>当前部落（${escapeHtml(activeTag)}）不在 13 个兄弟部落云端快照中，无法载入云端实时捐兵；可在上方切换至 13 盟兄弟部落，或使用下方本地自定义台账。</div>
      </div>
    `;
  } else if (isConfigured && Number(state.allianceLive?.syncedCount || 0) > 0) {
    allianceLiveDonationHtml = `
      <div class="alliance-setup-banner">
        <div>当前所选部落（${escapeHtml(activeTag || '未选择')}）暂无实时成员快照，可在上方切换至已同步的兄弟部落查看全员实时捐兵榜。</div>
      </div>
    `;
  }

  const customLedgerInnerHtml = `
    <div class="panel-head">
      <h3 class="panel-title">本地自定义台账</h3>
      ${state.donationRecords.length > 0 ? '<button type="button" class="neu-pill-btn panel-clear-btn" id="btnClearDonRecords">清空</button>' : ''}
    </div>

    ${
      !hasLiveMembers
        ? `<div class="neu-inset goal-inline-bar">
             <span style="font-size:12.5px;font-weight:700;color:var(--text-soft)">本月捐兵达标线</span>
             <input type="number" class="mini-input" style="width:96px;font-weight:700;text-align:center" id="donationGoalInput" min="0" step="50" value="${state.donationMinGoal}" />
           </div>`
        : ''
    }

    <div id="donationKpiSlot">${kpiHtml}</div>

    <div class="btn-grid-2">
      <button type="button" class="neu-btn neu-btn-sapphire" id="btnImportDonFromWar" ${it.donImportingWar ? 'disabled' : ''}>
        ${it.donImportingWar ? '载入中...' : '从部落战载入全员'}
      </button>
      <button type="button" class="neu-btn" id="btnToggleDonImport">${it.showDonBatchBox ? '收起批量导入' : '批量粘贴导入'}</button>
      <button type="button" class="neu-btn" id="btnAddDonRow">+ 手动添加成员</button>
      <button type="button" class="neu-btn neu-btn-gold" id="btnCopyDonReport">复制捐兵红黑榜</button>
    </div>

    ${
      it.showDonBatchBox
        ? `<div class="neu-inset" style="padding:10px;display:flex;flex-direction:column;gap:8px">
             <div style="font-size:12px;color:var(--text-soft)">每行一条，支持 <code>昵称 捐兵 收兵</code>、<code>#标签 昵称 捐兵 收兵</code> 或逗号/Tab 分隔：</div>
             <textarea class="neu-card-sm json-textarea" style="min-height:84px;background:#F4F7FC" id="donBatchInput" placeholder="阿强 1800 900&#10;#QCLJJRU08 小明 120 1400&#10;副首领,2500,600">${escapeHtml(it.donBatchDraft)}</textarea>
             <button type="button" class="neu-btn neu-btn-sapphire btn-full" id="btnApplyDonBatch">识别并追加到捐兵台账</button>
           </div>`
        : ''
    }

    ${
      analysis.rows.length === 0
        ? '<div class="empty-box" style="padding:20px 12px"><div class="empty-title">暂无本地记录</div><div>需要手动调整或统计非兄弟部落时可在此录入。</div></div>'
        : `<div class="member-list">
             ${analysis.rows
               .map((r) => {
                 const badgeCls =
                   r.status === 'qualified' ? 'pill-emerald' : r.status === 'warning' ? 'pill-crimson' : 'pill-gold';
                 return `
                   <div class="neu-card-sm donation-item">
                     <div class="don-head">
                       <input class="mini-input don-name-input" data-don-id="${escapeHtml(r.id)}" data-don-field="name" value="${escapeHtml(r.name)}" placeholder="昵称" />
                       <span class="pill ${badgeCls} don-status-pill">${escapeHtml(r.statusLabel)}</span>
                       <button type="button" class="icon-circle-btn sm tone-crimson" data-don-del="${escapeHtml(r.id)}" title="删除" aria-label="删除">${uiIcon('trash', 13)}</button>
                     </div>
                     <div class="don-metrics">
                       <label class="don-num-field">
                         <span class="don-num-prefix">捐</span>
                         <input type="number" class="don-num-input" min="0" data-don-id="${escapeHtml(r.id)}" data-don-field="donated" value="${escapeHtml(toSafeInt(r.donated, 0, 10000000, 0))}" title="捐兵数" placeholder="0" />
                       </label>
                       <label class="don-num-field">
                         <span class="don-num-prefix">收</span>
                         <input type="number" class="don-num-input" min="0" data-don-id="${escapeHtml(r.id)}" data-don-field="received" value="${escapeHtml(toSafeInt(r.received, 0, 10000000, 0))}" title="收兵数" placeholder="0" />
                       </label>
                       <span class="pill pill-muted don-ratio-pill">比 ${escapeHtml(r.ratioLabel)}</span>
                     </div>
                   </div>
                 `;
               })
               .join('')}
           </div>`
    }
  `;

  return `
    <div class="intel-stack">
      ${allianceLiveDonationHtml}

      ${
        hasLiveMembers
          ? `<details class="neu-card compact-collapse" id="customDonationDetails" ${state.openCustomDonationDrawer ? 'open' : ''}>
               <summary class="compact-collapse-summary">
                 <div class="compact-summary-left">
                   <strong class="compact-summary-title">本地自定义 / 手工补录台账</strong>
                   <span class="pill pill-muted">${state.donationRecords.length} 条</span>
                 </div>
                 <span class="compact-summary-arrow">▾</span>
               </summary>
               <div class="compact-collapse-body">
                 ${customLedgerInnerHtml}
               </div>
             </details>`
          : `<div class="neu-card panel-card">${customLedgerInnerHtml}</div>`
      }
    </div>
  `;
}

function renderBlacklistListBlock() {
  const it = state.intel;
  const kw = it.blSearch.trim().toLowerCase();
  const isAdmin = Boolean(state.allianceShared.adminRole?.isAdmin);
  const merged = getMergedBlacklist();
  const filtered = merged.filter((item) => {
    if (it.blFilterCategory !== 'all' && item.category !== it.blFilterCategory) return false;
    if (kw) {
      const hay = `${item.tag} ${item.name} ${item.category} ${item.reason} ${item.reporterName || ''} ${item.reporterClan || ''}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    return '<div class="empty-box" style="padding:28px 16px"><div class="empty-title">暂无匹配的黑名单记录</div><div>添加后的标签会自动在「查间谍」与「招人背调」中触发高危标红预警。</div></div>';
  }

  return `<div class="member-list">
    ${filtered
      .map((b) => {
        const isShared = Boolean(b.shared);
        const reporterText = [b.reporterClan, b.reporterName].filter(Boolean).join(' · ');
        const dateText = b.addedAt ? String(b.addedAt).slice(0, 10) : '';
        return `
        <div class="neu-card-sm blacklist-item ${isShared ? 'blacklist-item-shared' : ''}">
          <div class="bl-item-head">
            <div class="bl-item-meta">
              ${isShared ? '<span class="pill pill-sapphire">🛡 全盟共享</span>' : '<span class="pill pill-muted">仅本地</span>'}
              <span class="pill pill-crimson">${escapeHtml(b.category)}</span>
              <strong>${escapeHtml(b.name || b.tag)}</strong>
              <span class="pill pill-muted">${escapeHtml(b.tag)}</span>
            </div>
            <div class="bl-item-actions">
              ${dateText ? `<span style="font-size:11.5px;color:var(--text-muted)">${escapeHtml(dateText)}</span>` : ''}
              <button type="button" class="icon-circle-btn sm" data-copy-url="${escapeHtml(b.tag)}" title="复制标签" aria-label="复制标签">${uiIcon('copy', 13)}</button>
              ${
                !isShared && isAdmin
                  ? `<button type="button" class="neu-pill-btn bl-push-btn" data-alliance-bl-push="${escapeHtml(b.id)}" ${state.allianceShared.blPublishingId === b.id ? 'disabled' : ''}>${state.allianceShared.blPublishingId === b.id ? '推送中...' : '推至全盟'}</button>`
                  : ''
              }
              ${
                isShared && isAdmin
                  ? `<button type="button" class="icon-circle-btn sm tone-crimson" data-alliance-bl-del="${escapeHtml(b.tag)}" title="从 13 盟共享移除" aria-label="移除共享黑名单">${uiIcon('trash', 13)}</button>`
                  : !isShared
                    ? `<button type="button" class="icon-circle-btn sm tone-crimson" data-bl-del="${escapeHtml(b.id)}" title="移除本地黑名单" aria-label="移除">${uiIcon('trash', 13)}</button>`
                    : ''
              }
            </div>
          </div>
          ${b.reason ? `<div style="font-size:12.5px;color:var(--text-soft)">原因：${escapeHtml(b.reason)}</div>` : ''}
          ${isShared && reporterText ? `<div style="font-size:11.5px;color:var(--text-muted)">上报：${escapeHtml(reporterText)}</div>` : ''}
        </div>
      `;
      })
      .join('')}
  </div>`;
}

function renderOwnerAdminManagerDrawer() {
  if (!state.allianceShared.adminRole?.isOwner) return '';
  const admins = state.allianceShared.admins || [];

  return `
    <details class="neu-card compact-collapse admin-manager-drawer" id="drawerAdminManager" ${state.openAdminManagerDrawer ? 'open' : ''}>
      <summary class="compact-collapse-summary">
        <div class="compact-summary-left">
          <strong class="compact-summary-title">管理层授权（添加/移除副首领邮箱）</strong>
          <span class="pill pill-sapphire">${admins.length} 位管理员</span>
        </div>
        <span class="compact-summary-arrow">▾</span>
      </summary>
      <div class="compact-collapse-body">
        <div class="admin-add-grid">
          <input class="neu-inset text-input" id="adminEmailInput" type="email" placeholder="副首领已注册的云端邮箱（必填）" value="${escapeHtml(state.allianceShared.adminEmailDraft)}" />
          <input class="neu-inset text-input" id="adminNicknameInput" placeholder="备注昵称（如 梦回副首）" value="${escapeHtml(state.allianceShared.adminNicknameDraft)}" />
          <input class="neu-inset text-input" id="adminClanTagInput" placeholder="所属部落 #标签（选填）" value="${escapeHtml(state.allianceShared.adminClanTagDraft)}" />
          <button type="button" class="neu-btn neu-btn-sapphire" id="btnAddAllianceAdmin" ${state.allianceShared.adminSaving ? 'disabled' : ''}>
            ${state.allianceShared.adminSaving ? '授权中...' : '添加副首领'}
          </button>
        </div>

        <div class="admin-list">
          ${
            admins.length === 0
              ? '<div style="font-size:12.5px;color:var(--text-muted)">暂无管理员记录</div>'
              : admins
                  .map(
                    (a) => `
                    <div class="neu-card-sm admin-row">
                      <div class="admin-row-meta">
                        <span class="pill ${a.role === 'owner' ? 'pill-gold' : 'pill-sapphire'}">${a.role === 'owner' ? '超级管理员' : '副首领'}</span>
                        <strong>${escapeHtml(a.email)}</strong>
                        ${a.nickname ? `<span class="pill pill-muted">${escapeHtml(a.nickname)}</span>` : ''}
                        ${a.clanTag ? `<span class="pill pill-muted">${escapeHtml(a.clanTag)}</span>` : ''}
                      </div>
                      ${
                        a.role === 'owner'
                          ? '<span style="font-size:11.5px;color:var(--text-muted)">不可移除</span>'
                          : `<button type="button" class="icon-circle-btn sm tone-crimson" data-remove-admin-email="${escapeHtml(a.email)}" title="撤销管理员权限" aria-label="移除管理员">${uiIcon('trash', 13)}</button>`
                      }
                    </div>
                  `
                  )
                  .join('')
          }
        </div>
      </div>
    </details>
  `;
}

function renderClanBlacklistSubtab() {
  const it = state.intel;
  const isAdmin = Boolean(state.allianceShared.adminRole?.isAdmin);
  const merged = getMergedBlacklist();
  const sharedCount = merged.filter((x) => x.shared).length;

  return `
    <div class="intel-stack">
      <div class="bento-audit">
        <div class="bento-sticky-side">
          <div class="neu-card panel-card">
            <div class="panel-head">
              <div class="title-with-help">
                <h3 class="panel-title">新增黑名单</h3>
                ${renderHelpTipBtn('添加后的标签会在「查间谍」与「招人背调」中自动触发高危标红预警；管理员可同步发布至 13 盟全盟共享')}
              </div>
              <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                ${sharedCount > 0 ? `<span class="pill pill-sapphire">全盟 ${sharedCount}</span>` : ''}
                <span class="pill pill-crimson">${merged.length} 条</span>
              </div>
            </div>

            <div class="form-grid-3">
              <input class="neu-inset text-input" id="blTagInput" placeholder="玩家 #标签（必填）" value="${escapeHtml(it.blTagDraft)}" />
              <input class="neu-inset text-input" id="blNameInput" placeholder="玩家昵称（选填）" value="${escapeHtml(it.blNameDraft)}" />
              <select class="neu-select" id="blCatSelect">
                ${BLACKLIST_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${it.blCatDraft === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
              </select>
            </div>

            <input class="neu-inset text-input" id="blReasonInput" placeholder="拉黑原因（如 连续漏刀 / 疑似间谍）" value="${escapeHtml(it.blReasonDraft)}" />

            ${
              isAdmin
                ? `<label class="alliance-check-row">
                     <input type="checkbox" id="blShareToAllianceCheck" ${state.allianceShared.blShareToAlliance ? 'checked' : ''} />
                     <span>同时发布到 13 盟共享黑名单（全盟联防）</span>
                   </label>`
                : ''
            }

            <button type="button" class="neu-btn neu-btn-gold btn-full" id="btnAddBlacklist">${uiIcon('plus', 15)}<span>${isAdmin && state.allianceShared.blShareToAlliance ? '加入并发布到 13 盟共享' : '加入黑名单'}</span></button>
          </div>
        </div>

        <div class="bento-main">
          <div class="neu-card panel-card">
            <div class="neu-inset search-wrap">
              ${uiIcon('search', 16)}
              <input class="search-input" id="blSearchInput" placeholder="搜索黑名单标签、昵称或原因..." value="${escapeHtml(it.blSearch)}" />
            </div>

            <div class="chip-strip-scroll">
              <button type="button" class="chip ${it.blFilterCategory === 'all' ? 'active-danger' : ''}" data-bl-cat="all">全部 (${merged.length})</button>
              ${BLACKLIST_CATEGORIES.map(
                (c) => `<button type="button" class="chip ${it.blFilterCategory === c ? 'active-danger' : ''}" data-bl-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
              ).join('')}
            </div>

            <div id="blacklistListWrap">${renderBlacklistListBlock()}</div>
          </div>
        </div>
      </div>

      ${renderOwnerAdminManagerDrawer()}
    </div>
  `;
}

function renderClanView() {
  let content = '';
  switch (state.clanSubTab) {
    case 'war':
      content = renderClanWarSubtab();
      break;
    case 'members':
      content = renderClanMembersWrapper();
      break;
    case 'audit':
      content = renderClanAuditWrapper();
      break;
    case 'overview':
    default:
      content = renderClanOverviewSubtab();
  }

  return `
    <div class="clan-top-toolbar">
      <div class="neu-card subtab-bar subtab-grid-4 subtab-compact-pc" role="tablist" aria-label="部落情报子功能">
        ${CLAN_SUBTABS.map(
          (t) => `<button type="button" class="subtab-btn ${state.clanSubTab === t.id ? 'active-gold' : ''}" data-clan-subtab="${t.id}">${uiIcon(t.icon, 14)}<span>${escapeHtml(t.label)}</span></button>`
        ).join('')}
      </div>
      ${state.clanSubTab !== 'overview' ? renderAllianceSwitcherBar() : ''}
    </div>
    ${content}
    <div class="intel-footer-note">实时战绩与轨迹由 ClashKing、War Report &amp; 云端 2 小时同步提供</div>
  `;
}

/* ==================== 我的村庄 / 荣誉成长 / 升级规划 / 私藏备份（4 栏对称） ==================== */

function renderVillageSubtabBar() {
  return `
    <div class="neu-card subtab-bar subtab-grid-4 subtab-compact-pc" role="tablist" aria-label="我的村庄子功能">
      ${VILLAGE_SUBTABS.map(
        (t) => `<button type="button" class="subtab-btn ${state.villageSubTab === t.id ? 'active-gold' : ''}" data-village-subtab="${t.id}">${uiIcon(t.icon, 14)}<span>${escapeHtml(t.label)}</span></button>`
      ).join('')}
    </div>
  `;
}

function getCurrentOfficialPlayer() {
  const playersMap = state.alliancePlayers?.players;
  if (!playersMap || typeof playersMap !== 'object') return null;
  const selfTag = normalizeTag(state.profile.tag);
  if (!selfTag) return null;
  return (
    playersMap[selfTag] ||
    Object.values(playersMap).find((p) => p && normalizeTag(p.tag) === selfTag) ||
    null
  );
}

function recordGrowthSnapshotForCurrentProfile(officialPlayer = null) {
  const resolvedOfficial = officialPlayer || getCurrentOfficialPlayer();
  const progress8D = computeVillageProgress8D(state.profile, resolvedOfficial);
  const snap = createGrowthSnapshot(state.profile, progress8D);
  if (!snap.tag && snap.heroSum <= 0 && snap.overallPct <= 0) {
    return { snap: null, diff: { hasDiff: false, summaryText: '', deltas: [] } };
  }

  const prevSameTag = snap.tag
    ? state.growthSnapshots.find(
        (s) => s && normalizeTag(s.tag) === snap.tag && s.id !== snap.id
      ) || null
    : null;

  const nextList = [
    snap,
    ...state.growthSnapshots.filter((s) => s && s.id !== snap.id)
  ];
  nextList.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  state.growthSnapshots = nextList.slice(0, 40);

  if (isCloudSyncConfigured() && state.cloudSession?.accessToken && snap.tag) {
    withCloudAuthRetry((session) => pushGrowthSnapshot(session, snap)).catch(() => {
      // 静默忽略离线或未配置快照表
    });
  }

  const diff = prevSameTag ? diffGrowthSnapshots(prevSameTag, snap) : { hasDiff: false, summaryText: '', deltas: [] };
  return { snap, diff };
}

function getHonorsComputedBundle() {
  const officialPlayer = getCurrentOfficialPlayer();
  const normTag = normalizeTag(state.profile.tag || officialPlayer?.tag || '');
  const progress8D = computeVillageProgress8D(state.profile, officialPlayer);
  const cached = normTag ? state.honors.cacheByTag[normTag] || null : null;
  const highlights = cached
    ? cached.highlights
    : extractCareerHighlights({
        playerTag: normTag,
        officialPlayer,
        ownClanTag: state.clanTag
      });
  const badges = evaluateHonorBadges({
    profile: state.profile,
    progress8D,
    highlights,
    officialPlayer
  });
  const titleInfo = generateChiefTitle({
    profile: state.profile,
    progress8D,
    highlights,
    badges
  });
  const clanName =
    String(
      highlights.currentClanName ||
        state.profile.clanName ||
        officialPlayer?.clanName ||
        ''
    ).trim();

  let growthDiff = { hasDiff: false, daysApart: 0, summaryText: '', deltas: [] };
  if (normTag) {
    const sameTagSnaps = state.growthSnapshots.filter(
      (s) => s && normalizeTag(s.tag) === normTag
    );
    if (sameTagSnaps.length >= 2) {
      growthDiff = diffGrowthSnapshots(sameTagSnaps[1], sameTagSnaps[0]);
    } else if (sameTagSnaps.length === 1) {
      const liveSnap = createGrowthSnapshot(state.profile, progress8D);
      growthDiff = diffGrowthSnapshots(sameTagSnaps[0], liveSnap);
    }
  }

  return {
    officialPlayer,
    normTag,
    progress8D,
    cached,
    highlights,
    badges,
    titleInfo,
    clanName,
    growthDiff
  };
}

function formatHonorsModeLabel(mode, availableCount) {
  if (mode === 'full_json') return `8 维全览 (${availableCount}/8)`;
  if (mode === 'official_api') return `官方档案 (${availableCount}/8)`;
  return '待同步档案';
}

function getDimTone(key) {
  switch (key) {
    case 'heroes':
    case 'walls':
      return 'gold';
    case 'equipment':
    case 'pets':
      return 'purple';
    case 'defenses':
    case 'units':
      return 'sapphire';
    default:
      return 'emerald';
  }
}

function renderHonorsQuickSyncMatchesHtml() {
  const q = String(state.honors.quickSyncQuery || '').trim();
  const list = getOfficialSyncCandidates(q).slice(0, 6);
  if (list.length === 0) {
    return q
      ? '<div style="font-size:12px;color:var(--text-muted);padding:4px 2px">未匹配到 13 盟档案，可输入精确 #标签 或去「我的村庄」导 JSON</div>'
      : '';
  }

  return `
    <div class="official-player-list honors-quick-matches">
      ${list
        .map(
          (p) => `
          <div class="neu-card-sm official-player-item">
            <div class="official-player-meta">
              <div class="official-player-top">
                <span class="official-player-name">${escapeHtml(p.name || p.tag)}</span>
                ${p.th ? `<span class="pill pill-gold" style="padding:1px 6px;font-size:10.5px">TH${escapeHtml(p.th)}</span>` : ''}
              </div>
              <div class="official-player-sub">${escapeHtml(p.clanName || p.clanTag || '兄弟部落')} · ${escapeHtml(p.tag)}</div>
            </div>
            <button type="button" class="neu-btn neu-btn-emerald honors-quick-pick-btn" data-honors-sync-player="${escapeHtml(p.tag)}">
              ${uiIcon('sync', 13)}<span>点亮</span>
            </button>
          </div>
        `
        )
        .join('')}
    </div>
  `;
}

function renderHonorsQuickSyncBanner(normTag) {
  const isUnsynced = !normTag || normTag === '#DEMO_TH19' || normTag === '#DEMO';
  if (!isUnsynced) return '';
  const ap = state.alliancePlayers;
  const count = ap?.players && typeof ap.players === 'object' ? Object.keys(ap.players).length : 0;

  return `
    <div class="neu-card honors-quick-sync-banner" id="honorsQuickSyncBanner">
      <div class="honors-quick-sync-head">
        <div class="honors-quick-sync-title">✨ 1 秒搜自己名字，立刻点亮 8 维进度 + 12 勋章 + 超英电影海报</div>
        ${count > 0 ? `<span class="pill pill-emerald" style="flex-shrink:0">${escapeHtml(count)}人档案就绪</span>` : ''}
      </div>
      <div class="input-row-inline">
        <input class="neu-inset text-input" id="honorsQuickSyncInput" placeholder="输入你的游戏昵称或 #标签（如 #QCLJJRU08）" value="${escapeHtml(state.honors.quickSyncQuery)}" />
        <button type="button" class="neu-btn neu-btn-emerald" id="btnHonorsQuickSync">
          ${uiIcon('sync', 14)}<span>一键同步</span>
        </button>
      </div>
      <div id="honorsQuickSyncResultsSlot">${renderHonorsQuickSyncMatchesHtml()}</div>
    </div>
  `;
}

const GROWTH_METRICS = [
  { id: 'overallPct', label: '满本率 %', unit: '%', tone: 'gold', stroke: '#DF8E14', gradFrom: 'rgba(247, 179, 52, 0.36)', gradTo: 'rgba(247, 179, 52, 0.02)' },
  { id: 'heroSum', label: '六王总级', unit: '级', tone: 'sapphire', stroke: '#2563EB', gradFrom: 'rgba(59, 130, 246, 0.34)', gradTo: 'rgba(59, 130, 246, 0.02)' },
  { id: 'readyEpics', label: '成型史诗', unit: '件', tone: 'purple', stroke: '#7C3AED', gradFrom: 'rgba(139, 92, 246, 0.34)', gradTo: 'rgba(139, 92, 246, 0.02)' }
];

function renderGrowthTrendSvg(series, metricMeta) {
  const pts = Array.isArray(series?.points) ? series.points : [];
  const W = 360;
  const H = 148;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (pts.length === 0) {
    return '<div class="neu-inset" style="padding:16px;text-align:center;font-size:12.5px;color:var(--text-muted)">同步村庄档案后自动记录每日成长节点。</div>';
  }

  const values = pts.map((p) => Number(p.value) || 0);
  let minV = Math.min(...values);
  let maxV = Math.max(...values);
  if (minV === maxV) {
    const pad = metricMeta.id === 'overallPct' ? 10 : Math.max(2, Math.round(maxV * 0.1) || 5);
    minV = Math.max(0, minV - pad);
    maxV = metricMeta.id === 'overallPct' ? Math.min(100, maxV + pad) : maxV + pad;
    if (maxV <= minV) maxV = minV + 10;
  } else {
    const span = maxV - minV;
    minV = Math.max(0, Math.floor(minV - span * 0.15));
    maxV = Math.ceil(maxV + span * 0.15);
    if (metricMeta.id === 'overallPct') maxV = Math.min(100, maxV);
  }
  const range = Math.max(1, maxV - minV);

  const coords = pts.map((p, idx) => {
    const x = pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
    const y = padT + plotH - ((Number(p.value) - minV) / range) * plotH;
    return { x, y, label: p.label, date: p.date, value: p.value };
  });

  // 平滑二次贝塞尔路径
  let lineD = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(1);
    lineD += ` C ${midX} ${prev.y.toFixed(1)}, ${midX} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }

  const baseY = padT + plotH;
  const areaD =
    coords.length > 1
      ? `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
      : '';

  const gradId = `growthArea_${metricMeta.id}`;
  const glowId = `growthGlow_${metricMeta.id}`;
  const midTick = Math.round((minV + maxV) / 2);
  const labelIndices =
    coords.length <= 4
      ? coords.map((_, i) => i)
      : [0, Math.floor((coords.length - 1) / 2), coords.length - 1];

  return `
    <div class="growth-svg-box">
      <svg class="growth-trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(metricMeta.label)}成长趋势折线图">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${metricMeta.gradFrom}" />
            <stop offset="100%" stop-color="${metricMeta.gradTo}" />
          </linearGradient>
          <filter id="${glowId}" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <!-- 水平参考线 -->
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${(padT + plotH / 2).toFixed(1)}" x2="${W - padR}" y2="${(padT + plotH / 2).toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="3 3" />
        <line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="rgba(148,163,184,0.34)" />

        <!-- Y 轴刻度 -->
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" class="growth-axis-text">${escapeHtml(maxV)}</text>
        <text x="${padL - 5}" y="${(padT + plotH / 2 + 4).toFixed(1)}" text-anchor="end" class="growth-axis-text">${escapeHtml(midTick)}</text>
        <text x="${padL - 5}" y="${baseY + 4}" text-anchor="end" class="growth-axis-text">${escapeHtml(minV)}</text>

        <!-- 面积填充 & 发光曲线 -->
        ${areaD ? `<path d="${areaD}" fill="url(#${gradId})" />` : ''}
        ${
          coords.length > 1
            ? `<path d="${lineD}" fill="none" stroke="${metricMeta.stroke}" stroke-width="2.6" stroke-linecap="round" filter="url(#${glowId})" />`
            : `<line x1="${padL}" y1="${coords[0].y.toFixed(1)}" x2="${W - padR}" y2="${coords[0].y.toFixed(1)}" stroke="${metricMeta.stroke}" stroke-width="1.6" stroke-dasharray="4 4" opacity="0.55" />`
        }

        <!-- 节点与最新值标注 -->
        ${coords
          .map((c, idx) => {
            const isLast = idx === coords.length - 1;
            return `
              <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${isLast ? 5 : 3.2}" fill="#FFFFFF" stroke="${metricMeta.stroke}" stroke-width="${isLast ? 2.6 : 2}">
                <title>${escapeHtml(c.date)}：${escapeHtml(c.value)}${escapeHtml(metricMeta.unit)}</title>
              </circle>
              ${
                isLast
                  ? `<text x="${Math.min(W - padR - 4, Math.max(padL + 16, c.x)).toFixed(1)}" y="${Math.max(12, c.y - 9).toFixed(1)}" text-anchor="middle" class="growth-val-callout" fill="${metricMeta.stroke}">${escapeHtml(c.value)}${escapeHtml(metricMeta.unit)}</text>`
                  : ''
              }
            `;
          })
          .join('')}

        <!-- X 轴日期 -->
        ${labelIndices
          .map((idx) => {
            const c = coords[idx];
            return `<text x="${c.x.toFixed(1)}" y="${H - 6}" text-anchor="middle" class="growth-axis-text">${escapeHtml(c.label)}</text>`;
          })
          .join('')}
      </svg>
    </div>
  `;
}

function renderHonorsGrowthChartCard(normTag, progress8D) {
  const metricId = state.honors.growthMetric || 'overallPct';
  const metricMeta = GROWTH_METRICS.find((m) => m.id === metricId) || GROWTH_METRICS[0];
  const sameTagSnaps = normTag
    ? state.growthSnapshots.filter((s) => s && normalizeTag(s.tag) === normTag)
    : state.growthSnapshots;

  const liveBaseline = createGrowthSnapshot(state.profile, progress8D);
  const effectiveSnaps =
    sameTagSnaps.length > 0
      ? sameTagSnaps
      : [
          {
            ...liveBaseline,
            tag: normTag || liveBaseline.tag || '#LOCAL',
            at: new Date().toISOString()
          }
        ];

  const series = buildGrowthChartSeries(
    effectiveSnaps,
    sameTagSnaps.length > 0 ? normTag : '',
    metricMeta.id
  );
  const ptCount = series.points.length;
  let spanText = '第 1 天基准';
  if (ptCount >= 2) {
    const firstMs = Date.parse(series.points[0].date);
    const lastMs = Date.parse(series.points[ptCount - 1].date);
    const days = Number.isFinite(firstMs) && Number.isFinite(lastMs) ? Math.max(1, Math.round((lastMs - firstMs) / 86400000)) : ptCount;
    spanText = `跨度 ${days} 天 · ${ptCount} 个节点`;
  }
  const delta = Number(series.deltaFromFirst || 0);
  const deltaLabel =
    ptCount < 2
      ? '今日基准已记录'
      : delta > 0
        ? `累计 +${delta}${metricMeta.unit}`
        : delta < 0
          ? `累计 ${delta}${metricMeta.unit}`
          : '与初期持平';

  return `
    <div class="neu-card panel-card growth-chart-card">
      <div class="panel-head">
        <div class="title-with-help">
          <h3 class="panel-title">个人成长趋势</h3>
          ${renderHelpTipBtn('每次同步官方档案或导入 JSON 自动沉淀每日节点，登录云同步后跨设备累计成长曲线')}
        </div>
        <span class="pill ${delta > 0 ? 'pill-emerald' : 'pill-muted'}">${escapeHtml(deltaLabel)}</span>
      </div>

      <div class="growth-chart-toolbar">
        <div class="chip-strip-scroll">
          ${GROWTH_METRICS.map(
            (m) => `<button type="button" class="chip ${metricMeta.id === m.id ? 'active-gold' : ''}" data-growth-metric="${escapeHtml(m.id)}">${escapeHtml(m.label)}</button>`
          ).join('')}
        </div>
        <span class="growth-span-note">${escapeHtml(spanText)}</span>
      </div>

      ${renderGrowthTrendSvg(series, metricMeta)}

      ${
        ptCount < 2
          ? '<div class="growth-day1-tip">当前为第 1 天基准节点，后续每次同步自动连线记录你的满本与六王成长轨迹。</div>'
          : ''
      }
    </div>
  `;
}

const HONORS_BOARD_SORTS = [
  { id: 'overallPct', label: '满本度', fmt: (r) => `${toSafeInt(r.overallPct, 0, 100, 0)}%` },
  { id: 'unlockedBadges', label: '勋章数', fmt: (r) => `${toSafeInt(r.unlockedBadges, 0, 99, 0)} 枚` },
  { id: 'heroSum', label: '六王总级', fmt: (r) => `${toSafeInt(r.heroSum, 0, 9999, 0)} 级` },
  { id: 'fastestTripleSec', label: '最快三星', fmt: (r) => (r.fastestTripleSec ? `${toSafeInt(r.fastestTripleSec, 1, 999, 0)}秒` : '--') },
  { id: 'clanDays', label: '坚守天数', fmt: (r) => `${toSafeInt(r.clanDays, 0, 99999, 0)} 天` }
];

function renderChiefHonorsBoardCard() {
  const sortKey = state.allianceShared.honorsSort || 'overallPct';
  const sortMeta = HONORS_BOARD_SORTS.find((s) => s.id === sortKey) || HONORS_BOARD_SORTS[0];
  const rawBoard = Array.isArray(state.allianceShared.honorsBoard) ? state.allianceShared.honorsBoard : [];
  const sorted = [...rawBoard].sort((a, b) => {
    if (sortKey === 'fastestTripleSec') {
      const av = a.fastestTripleSec && a.fastestTripleSec > 0 ? a.fastestTripleSec : 999999;
      const bv = b.fastestTripleSec && b.fastestTripleSec > 0 ? b.fastestTripleSec : 999999;
      if (av !== bv) return av - bv;
      return (Number(b.overallPct) || 0) - (Number(a.overallPct) || 0);
    }
    const av = Number(a[sortKey]) || 0;
    const bv = Number(b[sortKey]) || 0;
    if (bv !== av) return bv - av;
    return (Number(b.overallPct) || 0) - (Number(a.overallPct) || 0);
  });

  const isLoggedIn = Boolean(state.cloudSession?.accessToken);
  const myUserId = state.cloudSession?.user?.id || '';
  const myEntry = isLoggedIn
    ? state.allianceShared.myHonorCard || (myUserId ? rawBoard.find((r) => r.userId === myUserId) : null)
    : null;

  return `
    <div class="neu-card panel-card honors-board-card" id="chiefHonorsBoardCard">
      <div class="panel-head">
        <div class="title-with-help">
          <h3 class="panel-title">🏆 13 盟首领荣誉排行榜</h3>
          <span class="pill pill-gold">${escapeHtml(sorted.length)} 人在榜</span>
          <span class="pill pill-muted" style="font-size:10.5px">玩家自主上传</span>
          ${renderHelpTipBtn('展示已自愿上榜的兄弟盟首领实力（数据由玩家自主上传），点击任意上榜大佬可直接查看他的战力背调')}
        </div>
        <div class="honors-board-actions">
          ${
            isLoggedIn
              ? `<button type="button" class="neu-btn neu-btn-gold honors-board-cta" id="btnUpsertHonorBoard" ${state.allianceShared.honorsPublishing ? 'disabled' : ''}>
                   ${state.allianceShared.honorsPublishing ? '提交中...' : myEntry ? '更新我的名片' : '上榜 / 更新名片'}
                 </button>
                 ${
                   myEntry
                     ? '<button type="button" class="neu-pill-btn" style="padding:6px 11px;font-size:12px" id="btnDeleteHonorBoard">撤下名片</button>'
                     : ''
                 }`
              : '<button type="button" class="neu-pill-btn" style="padding:6px 12px;font-size:12px;color:var(--sapphire)" id="btnGoLoginForHonorBoard">登录后上榜 ›</button>'
          }
        </div>
      </div>

      <div class="chip-strip-scroll">
        ${HONORS_BOARD_SORTS.map(
          (s) => `<button type="button" class="chip ${sortKey === s.id ? 'active-gold' : ''}" data-honors-board-sort="${escapeHtml(s.id)}">${escapeHtml(s.label)}</button>`
        ).join('')}
      </div>

      ${
        sorted.length === 0
          ? '<div class="empty-box" style="padding:24px 14px"><div class="empty-title">虚位以待 · 成为第一位上榜首领</div><div>登录云端账号后点击右上角「上榜 / 更新名片」，即可与 13 盟大佬同台竞技。</div></div>'
          : `<div class="honors-board-list">
               ${sorted
                 .slice(0, 30)
                 .map((row, idx) => {
                   const rank = idx + 1;
                   const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';
                   const isMe = Boolean(myUserId && row.userId === myUserId);
                   const metricText = sortMeta.fmt(row);
                   return `
                     <button type="button" class="neu-card-sm honors-board-row ${isMe ? 'is-me' : ''}" data-inspect-honor-player="${escapeHtml(row.playerTag)}" title="点击查看 ${escapeHtml(row.nickname)} 战力详情">
                       <div class="honors-board-rank ${rank <= 3 ? `rank-${rank}` : ''}">
                         ${medal || escapeHtml(rank)}
                       </div>
                       <div class="honors-board-main">
                         <div class="honors-board-top">
                           <strong class="honors-board-nick">${escapeHtml(row.nickname)}</strong>
                           <span class="pill pill-gold" style="padding:1px 6px;font-size:10.5px">TH${escapeHtml(toSafeInt(row.townHall, 1, 19, 19))}</span>
                           ${row.clanName ? `<span class="pill pill-sapphire" style="padding:1px 6px;font-size:10.5px">${escapeHtml(row.clanName)}</span>` : ''}
                           ${isMe ? '<span class="pill pill-emerald" style="padding:1px 6px;font-size:10.5px">我</span>' : ''}
                         </div>
                         <div class="honors-board-sub">
                           ${row.chiefTitle ? `<span class="honors-board-title">${escapeHtml(row.chiefTitle)}</span>` : ''}
                           <span>${escapeHtml(row.playerTag)}</span>
                         </div>
                       </div>
                       <div class="honors-board-metric">
                         <span class="honors-board-metric-val">${escapeHtml(metricText)}</span>
                         <span class="honors-board-metric-lbl">${escapeHtml(sortMeta.label)}</span>
                       </div>
                     </button>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </div>
  `;
}

function renderVillageHonorsContent() {
  const {
    officialPlayer,
    normTag,
    progress8D,
    cached,
    highlights,
    badges,
    titleInfo,
    clanName,
    growthDiff
  } = getHonorsComputedBundle();

  const p = state.profile;
  const nickname =
    String(p.name || officialPlayer?.name || '').trim() ||
    (normTag ? normTag : '未同步首领');
  const safeTh = toSafeInt(p.townHall || officialPlayer?.th, 1, 19, 19);
  const overallPct = toSafeInt(progress8D.overallPct, 0, 100, 0);
  const ringR = 34;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - overallPct / 100);
  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const selectedBadge = badges.find((b) => b.id === state.honors.selectedBadgeId) || null;

  const warStarsVal = Math.max(
    0,
    Number(highlights.warStars || officialPlayer?.warStars || p.warStars || 0) || 0
  );
  const hasTripleData = Number(highlights.totalAttacks || 0) > 0;
  const fastestSec = highlights.fastestTripleSec;
  const maxStreak = Math.max(0, Number(highlights.maxTripleStreak || 0) || 0);
  const clanDays = Math.max(0, Number(highlights.currentClanDays || 0) || 0);
  const bestTrophies = Math.max(
    0,
    Number(highlights.bestLegendTrophies || officialPlayer?.bestTrophies || p.bestTrophies || 0) || 0
  );

  const warBench = computeWarBenchmarkDelta(
    hasTripleData ? highlights.tripleRate : null,
    safeTh,
    state.globalMeta?.warBenchmarks
  );
  const warBenchToneCls = warBench
    ? warBench.tone === 'pos'
      ? 'is-pos'
      : warBench.tone === 'neg'
        ? 'is-neg'
        : 'is-neu is-neutral'
    : '';
  const warBenchHtml = warBench
    ? `<div class="honors-bench-tag ${warBenchToneCls}" title="${escapeHtml(warBench.detailLabel)}">${escapeHtml(
        warBench.delta !== null ? warBench.detailLabel : warBench.shortLabel
      )}</div>`
    : '';

  const kpiCards = [
    {
      label: '累计战星',
      val: warStarsVal > 0 ? warStarsVal.toLocaleString('en-US') : '--',
      sub: warStarsVal > 0 ? '官方部落战战星' : '同步官方档案解锁',
      tone: 'gold',
      icon: 'star'
    },
    {
      label: '历史三星率',
      val: hasTripleData ? `${Number(highlights.tripleRate || 0).toFixed(1).replace(/\.0$/, '')}%` : '--',
      sub: hasTripleData ? `${highlights.totalTriples} / ${highlights.totalAttacks} 场三星` : '点击拉取生涯高光',
      benchHtml: warBenchHtml,
      tone: 'sapphire',
      icon: 'war'
    },
    fastestSec && fastestSec > 0
      ? {
          label: '最快三星',
          val: `${fastestSec}秒`,
          sub: `${highlights.fastestTripleTarget ? `平 ${highlights.fastestTripleTarget}` : '极速平推'}${maxStreak >= 3 ? ` · 最长 ${maxStreak} 连三` : ''}`,
          tone: 'purple',
          icon: 'bolt'
        }
      : {
          label: '最长连三',
          val: maxStreak > 0 ? `${maxStreak} 连三` : '--',
          sub: maxStreak > 0 ? '公开战绩连续三星' : '点击拉取生涯高光',
          tone: 'purple',
          icon: 'flame'
        },
    clanDays > 0
      ? {
          label: '在盟坚守',
          val: `${clanDays} 天`,
          sub: bestTrophies >= 5000 ? `最高 ${bestTrophies.toLocaleString('en-US')} 杯` : (clanName || '部落常青树'),
          tone: 'emerald',
          icon: 'castle'
        }
      : {
          label: '历史最高杯',
          val: bestTrophies > 0 ? bestTrophies.toLocaleString('en-US') : '--',
          sub: bestTrophies >= 5000 ? '传奇杯荣誉殿堂' : '同步档案或拉取高光',
          tone: 'emerald',
          icon: 'trophy'
        }
  ];

  const autoMilestones = Array.isArray(highlights.autoMilestones) ? highlights.autoMilestones : [];
  const customMoments = Array.isArray(state.customMoments) ? state.customMoments : [];

  return `
    <div class="honors-stage">
      ${renderHonorsQuickSyncBanner(normTag)}
      <!-- 顶部首领荣誉横幅卡 -->
      <div class="neu-card honors-hero-card">
        <div class="honors-hero-top">
          <div class="honors-identity">
            <div class="honors-name-row">
              <h2 class="honors-nickname">${escapeHtml(nickname)}</h2>
              <span class="pill pill-gold">TH${escapeHtml(safeTh)}</span>
              ${normTag ? `<span class="pill pill-muted">${escapeHtml(normTag)}</span>` : ''}
              ${clanName ? `<span class="pill pill-sapphire">${uiIcon('castle', 12)}<span>${escapeHtml(clanName)}</span></span>` : ''}
            </div>
            <div class="honors-title-row">
              <span class="honors-title-badge tone-${escapeHtml(titleInfo.tone || 'gold')}">
                ${uiIcon('medal', 14)}
                <span>${escapeHtml(titleInfo.title)}</span>
              </span>
              <div class="honors-title-sub">${escapeHtml(titleInfo.subtitle)}</div>
            </div>
          </div>

          <div class="honors-ring-box" aria-label="综合满本率 ${escapeHtml(overallPct)}%">
            <div class="honors-ring-wrap">
              <svg class="honors-ring-svg" viewBox="0 0 80 80" aria-hidden="true">
                <defs>
                  <linearGradient id="honorsRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#F7B334" />
                    <stop offset="100%" stop-color="#2563EB" />
                  </linearGradient>
                </defs>
                <circle class="honors-ring-track" cx="40" cy="40" r="${ringR}" />
                <circle class="honors-ring-fill" cx="40" cy="40" r="${ringR}" stroke-dasharray="${ringCirc.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}" />
              </svg>
              <div class="honors-ring-center">
                <span class="honors-ring-pct">${escapeHtml(overallPct)}%</span>
                <span class="honors-ring-label">满本率</span>
              </div>
            </div>
            <span class="honors-ring-mode">${escapeHtml(formatHonorsModeLabel(progress8D.mode, progress8D.availableCount))}</span>
          </div>
        </div>

        ${
          growthDiff.hasDiff && growthDiff.summaryText
            ? `<div class="honors-growth-bar">
                 <span>🎉</span>
                 <span>${escapeHtml(growthDiff.summaryText)}</span>
               </div>`
            : ''
        }

        <div class="honors-hero-actions">
          <button type="button" class="neu-btn neu-btn-sapphire" id="btnFetchHonorsHighlights" ${state.honors.loading ? 'disabled' : ''}>
            ${uiIcon('sync', 15)}
            <span>${state.honors.loading ? '同步生涯中...' : cached ? '刷新生涯高光' : '拉取生涯高光'}</span>
          </button>
          <button type="button" class="neu-btn neu-btn-gold" id="btnOpenHonorPoster">
            ${uiIcon('trophy', 15)}
            <span>生成战绩海报</span>
          </button>
          ${
            state.honors.error
              ? `<span class="honors-fetch-note" style="color:var(--crimson)">${escapeHtml(state.honors.error)}</span>`
              : cached
                ? `<span class="honors-fetch-note">已同步公开战绩 · ${escapeHtml(highlights.totalAttacks)} 刀${cached.fetchedAt ? ` · ${escapeHtml(formatHonorsFetchedAt(cached.fetchedAt))}` : ''}</span>`
                : `<span class="honors-fetch-note">${normTag ? '打开本页会自动静默同步，也可手动立即拉取' : '请先在「我的村庄」导入 JSON 或一键同步'}</span>`
          }
        </div>
      </div>

      <!-- PC 双栏 Bento（左 1.15fr + 右 1fr） / 手机单列 -->
      <div class="bento-honors">
        <!-- 左列：8 维满本进度仪表盘 + 12 枚荣誉勋章墙 -->
        <div class="bento-col">
          <div class="neu-card panel-card">
            <div class="panel-head">
              <div class="title-with-help">
                <h3 class="panel-title">8 维满本进度</h3>
                ${renderHelpTipBtn('导入游戏 JSON 可全亮 8 个维度；仅使用官方一键同步时展示六王、史诗装备与法术真实进度')}
              </div>
              <span class="pill ${progress8D.availableCount >= 8 ? 'pill-emerald' : 'pill-gold'}">${escapeHtml(progress8D.availableCount)} / 8 维已解锁</span>
            </div>

            <div class="honors-8d-grid">
              ${progress8D.dimensions
                .map((dim) => {
                  const tone = getDimTone(dim.key);
                  const pct = toSafeInt(dim.pct, 0, 100, 0);
                  return `
                    <div class="honors-dim-tile ${dim.available ? '' : 'is-locked'}" title="${escapeHtml(dim.label)} · ${escapeHtml(dim.detail)}">
                      <div class="honors-dim-top">
                        <span class="honors-dim-label">${escapeHtml(dim.label)}</span>
                        ${
                          dim.available
                            ? `<span class="honors-dim-pct tone-${tone}">${escapeHtml(pct)}%</span>`
                            : '<span class="honors-dim-pct tone-muted">导 JSON 解锁</span>'
                        }
                      </div>
                      <div class="honors-dim-track">
                        <div class="honors-dim-fill tone-${tone}" style="width:${dim.available ? pct : 0}%"></div>
                      </div>
                      <div class="honors-dim-detail">${escapeHtml(dim.available ? dim.detail : '导入游戏导出 JSON 解锁')}</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="neu-card panel-card">
            <div class="panel-head">
              <div class="title-with-help">
                <h3 class="panel-title">荣誉勋章墙</h3>
                ${renderHelpTipBtn('点击任意勋章查看达成条件与实时进度；炽金/鎏金/紫晶/翡翠代表不同稀有度')}
              </div>
              <span class="pill pill-elixir">已点亮 ${escapeHtml(unlockedCount)} / ${escapeHtml(badges.length)}</span>
            </div>

            <div class="honors-badge-grid" role="list" aria-label="12 枚荣誉勋章墙">
              ${badges
                .map((b) => {
                  const pct = toSafeInt(b.progressPct, 0, 100, 0);
                  const tier = ['mythic', 'gold', 'purple', 'emerald'].includes(b.tier) ? b.tier : 'gold';
                  const isSel = selectedBadge && selectedBadge.id === b.id;
                  const tip = `${b.name}：${b.requirement}（${b.progressText}）`;
                  return `
                    <button
                      type="button"
                      class="honor-badge-card ${b.unlocked ? `is-unlocked tier-${tier}` : 'is-locked'} ${isSel ? 'is-selected' : ''}"
                      data-honor-badge="${escapeHtml(b.id)}"
                      title="${escapeHtml(tip)}"
                      aria-label="${escapeHtml(tip)}"
                    >
                      <span class="honor-badge-icon" aria-hidden="true">${escapeHtml(b.icon)}</span>
                      <span class="honor-badge-name">${escapeHtml(b.name)}</span>
                      <span class="honor-badge-prog">${escapeHtml(b.progressText)}</span>
                      <span class="honor-badge-bar" aria-hidden="true">
                        <span class="honor-badge-bar-fill tier-${tier}" style="width:${pct}%"></span>
                      </span>
                    </button>
                  `;
                })
                .join('')}
            </div>

            ${
              selectedBadge
                ? `<div class="neu-inset honor-badge-detail-box">
                     <div style="min-width:0">
                       <strong>${escapeHtml(selectedBadge.icon)} ${escapeHtml(selectedBadge.name)}</strong>
                       <span style="margin-left:6px">${escapeHtml(selectedBadge.requirement)}</span>
                     </div>
                     <span class="pill ${selectedBadge.unlocked ? 'pill-emerald' : 'pill-muted'}" style="flex-shrink:0">${selectedBadge.unlocked ? '已达成' : escapeHtml(selectedBadge.progressText)}</span>
                   </div>`
                : ''
            }
          </div>
        </div>

        <!-- 右列：生涯高光 4 宫格 KPI + 关键时刻高光编年史与手写手账 -->
        <div class="bento-col">
          <div class="neu-card panel-card">
            <div class="panel-head">
              <h3 class="panel-title">生涯高光</h3>
              <span class="pill ${cached ? 'pill-emerald' : 'pill-muted'}">${cached ? '已同步生涯' : '档案概览'}</span>
            </div>

            <div class="honors-kpi-grid">
              ${kpiCards
                .map(
                  (k) => `
                  <div class="neu-card-sm honors-kpi-tile">
                    <div class="honors-kpi-label">${uiIcon(k.icon, 13)}<span>${escapeHtml(k.label)}</span></div>
                    <div class="honors-kpi-val tone-${k.tone}">${escapeHtml(k.val)}</div>
                    <div class="honors-kpi-sub" title="${escapeHtml(k.sub)}">${escapeHtml(k.sub)}</div>
                    ${k.benchHtml || ''}
                  </div>
                `
                )
                .join('')}
            </div>
          </div>

          ${renderHonorsGrowthChartCard(normTag, progress8D)}

          <div class="neu-card panel-card">
            <div class="panel-head">
              <div class="title-with-help">
                <h3 class="panel-title">关键时刻</h3>
                ${renderHelpTipBtn('自动归档连三、最快三星、入盟坚守等高光里程碑；也可手写记录升本、首三、联赛晋级时刻')}
              </div>
              <button type="button" class="neu-pill-btn" style="padding:5px 11px;font-size:12px" id="btnToggleMomentForm">
                ${uiIcon('plus', 13)}
                <span>${state.honors.showMomentForm ? '收起记录' : '记一条高光'}</span>
              </button>
            </div>

            ${
              state.honors.showMomentForm
                ? `<div class="neu-inset honors-moment-form">
                     <div class="honors-moment-form-row">
                       <input class="neu-card-sm text-input" style="background:#F5F8FD" id="momentTitleInput" maxlength="100" placeholder="高光标题（如：19本满墙达成 / 联赛七连三）" value="${escapeHtml(state.honors.momentTitleDraft)}" />
                       <input class="neu-card-sm text-input" style="background:#F5F8FD" id="momentDateInput" type="date" value="${escapeHtml(state.honors.momentDateDraft)}" />
                     </div>
                     <input class="neu-card-sm text-input" style="background:#F5F8FD" id="momentNoteInput" maxlength="300" placeholder="备注细节（选填，例如：火球超弓平推满防19本）" value="${escapeHtml(state.honors.momentNoteDraft)}" />
                     <button type="button" class="neu-btn neu-btn-emerald" style="height:38px;font-size:13px" id="btnAddCustomMoment">保存到我的高光手账</button>
                   </div>`
                : ''
            }

            <div class="honors-timeline">
              ${
                customMoments.length === 0 && autoMilestones.length === 0
                  ? '<div class="neu-inset" style="padding:14px;font-size:12.5px;color:var(--text-muted);text-align:center">点击上方「拉取生涯高光」自动生成战绩里程碑，或点「记一条高光」手写你的首领日记。</div>'
                  : ''
              }
              ${customMoments
                .map(
                  (m) => `
                  <div class="neu-card-sm honors-moment-item">
                    <span class="honors-moment-icon tone-custom" aria-hidden="true">📝</span>
                    <div class="honors-moment-body">
                      <div class="honors-moment-head">
                        <span class="honors-moment-title">${escapeHtml(m.title)}</span>
                        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                          ${m.date ? `<span class="honors-moment-date">${escapeHtml(m.date)}</span>` : ''}
                          <button type="button" class="icon-circle-btn sm tone-crimson" data-del-moment="${escapeHtml(m.id)}" title="删除此条手账" aria-label="删除此条手账">${uiIcon('trash', 12)}</button>
                        </div>
                      </div>
                      ${m.note ? `<div class="honors-moment-detail">${escapeHtml(m.note)}</div>` : ''}
                    </div>
                  </div>
                `
                )
                .join('')}
              ${autoMilestones
                .map(
                  (ms) => `
                  <div class="neu-card-sm honors-moment-item">
                    <span class="honors-moment-icon tone-${escapeHtml(ms.tone || 'gold')}" aria-hidden="true">${escapeHtml(ms.icon || '⭐')}</span>
                    <div class="honors-moment-body">
                      <div class="honors-moment-head">
                        <span class="honors-moment-title">${escapeHtml(ms.title)}</span>
                        ${ms.date ? `<span class="honors-moment-date">${escapeHtml(ms.date)}</span>` : ''}
                      </div>
                      ${ms.detail ? `<div class="honors-moment-detail">${escapeHtml(ms.detail)}</div>` : ''}
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>

      ${renderChiefHonorsBoardCard()}
    </div>
  `;
}

function renderCloudSyncCard() {
  if (!isCloudSyncConfigured()) return '';
  const session = state.cloudSession;
  const email = session?.user?.email || '';
  const lastSyncText = session?.lastSyncedAt
    ? session.lastSyncedAt.replace('T', ' ').slice(0, 16)
    : '等待同步';

  if (session && session.accessToken) {
    return `
      <div class="neu-card panel-card cloud-sync-card">
        <div class="panel-head">
          <div class="title-with-help">
            <h3 class="panel-title">云端同步</h3>
            ${renderHelpTipBtn('已登录账号会在本地改动后自动防抖静默同步，收藏夹、私藏链接、高光手账与成长快照跨设备漫游')}
          </div>
          <span class="pill pill-emerald">${state.cloud.syncing ? '同步中...' : '已登录'}</span>
        </div>
        <div class="cloud-sync-signed-bar">
          <div class="cloud-sync-user-meta">
            <span class="pill pill-sapphire">${escapeHtml(email || '已认证账号')}</span>
            <span>上次同步：${escapeHtml(lastSyncText)}</span>
          </div>
          <div class="cloud-sync-actions">
            <button type="button" class="neu-btn neu-btn-sapphire" style="height:36px;font-size:13px" id="btnCloudSyncNow" ${state.cloud.syncing ? 'disabled' : ''}>
              ${uiIcon('sync', 14)}
              <span>${state.cloud.syncing ? '同步中...' : '立即同步'}</span>
            </button>
            <button type="button" class="neu-btn" style="height:36px;font-size:13px" id="btnCloudSignOut">退出登录</button>
          </div>
        </div>
        ${state.cloud.error ? `<div style="font-size:12px;color:var(--crimson)">${escapeHtml(state.cloud.error)}</div>` : ''}
      </div>
    `;
  }

  const isSignUp = state.cloud.mode === 'signup';
  return `
    <div class="neu-card panel-card cloud-sync-card">
      <div class="panel-head">
        <div class="title-with-help">
          <h3 class="panel-title">云端同步</h3>
          ${renderHelpTipBtn('首次登录会自动把当前设备已有收藏、私藏链接、高光手账与成长快照无损合并上云')}
        </div>
        <div class="seg-switch" style="padding:3px;width:auto;display:inline-flex">
          <button type="button" class="seg-btn ${!isSignUp ? 'active' : ''}" style="padding:4px 12px;font-size:12px" data-cloud-mode="signin">登录</button>
          <button type="button" class="seg-btn ${isSignUp ? 'active' : ''}" style="padding:4px 12px;font-size:12px" data-cloud-mode="signup">注册</button>
        </div>
      </div>

      <div class="cloud-sync-form-grid">
        <input class="neu-inset text-input" id="cloudEmailInput" type="email" autocomplete="email" placeholder="输入邮箱地址" value="${escapeHtml(state.cloud.emailDraft)}" />
        <input class="neu-inset text-input" id="cloudPasswordInput" type="password" autocomplete="${isSignUp ? 'new-password' : 'current-password'}" placeholder="${isSignUp ? '设置密码（至少 6 位）' : '输入密码'}" value="${escapeHtml(state.cloud.passwordDraft)}" />
        <button type="button" class="neu-btn neu-btn-emerald" id="btnCloudAuthSubmit" ${state.cloud.loading ? 'disabled' : ''}>
          ${state.cloud.loading ? '处理中...' : isSignUp ? '注册并同步' : '登录并合并'}
        </button>
      </div>
      ${state.cloud.error ? `<div style="font-size:12px;color:var(--crimson)">${escapeHtml(state.cloud.error)}</div>` : ''}
    </div>
  `;
}

let cloudAuthSeq = 0;
let cloudRefreshInFlight = null;
let cloudSyncOwnerSeq = 0;
let cloudPullMergedAuthSeq = -1;

function isCurrentCloudAuth(authSeq, expectedUserId = '') {
  if (authSeq !== cloudAuthSeq) return false;
  if (!state.cloudSession?.accessToken) return false;
  if (expectedUserId && state.cloudSession?.user?.id !== expectedUserId) return false;
  return true;
}

function resetAllianceAuthedRuntimeState() {
  state.allianceShared.adminRole = { isAdmin: false, isOwner: false, role: 'member', record: null };
  state.allianceShared.admins = [];
  state.allianceShared.adminsLoading = false;
  state.allianceShared.adminEmailDraft = '';
  state.allianceShared.adminNicknameDraft = '';
  state.allianceShared.adminClanTagDraft = '';
  state.allianceShared.adminSaving = false;
  state.allianceShared.likedLinkIds = [];
  state.allianceShared.likingIds = {};
  state.allianceShared.myHonorCard = null;
  state.allianceShared.honorsPublishing = false;
  state.allianceShared.warPlanSaving = false;
  state.allianceShared.blPublishingId = '';
  state.allianceShared.sharingLinkId = '';
}

async function ensureValidCloudSession({ forceRefresh = false } = {}) {
  if (!isCloudSyncConfigured() || !state.cloudSession?.accessToken) return null;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  const now = Date.now();
  const expiresAt = Number(state.cloudSession.expiresAt || 0);
  const needsRefresh = forceRefresh || (expiresAt > 0 && expiresAt - now < 60000);
  if (!needsRefresh) {
    return state.cloudSession;
  }
  const currentRefreshToken = String(state.cloudSession.refreshToken || '').trim();
  if (!currentRefreshToken) {
    return forceRefresh ? null : state.cloudSession;
  }

  if (
    cloudRefreshInFlight &&
    cloudRefreshInFlight.authSeq === authSeq &&
    cloudRefreshInFlight.refreshToken === currentRefreshToken
  ) {
    return cloudRefreshInFlight.promise;
  }

  const refreshPromise = (async () => {
    const refreshed = await refreshCloudSession(currentRefreshToken);
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) {
      return null;
    }
    state.cloudSession = sanitizeCloudSession({
      ...refreshed,
      lastSyncedAt: state.cloudSession?.lastSyncedAt || ''
    });
    persistState({ skipCloudSync: true });
    return state.cloudSession;
  })();

  const entry = { authSeq, refreshToken: currentRefreshToken, promise: refreshPromise };
  cloudRefreshInFlight = entry;
  try {
    return await refreshPromise;
  } finally {
    if (cloudRefreshInFlight === entry) {
      cloudRefreshInFlight = null;
    }
  }
}

async function withCloudAuthRetry(fn, { retryOn401 = true } = {}) {
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  const session = await ensureValidCloudSession();
  if (!session || !isCurrentCloudAuth(authSeq, expectedUserId)) {
    throw new Error('登录状态已过期，请重新登录');
  }
  try {
    return await fn(session);
  } catch (err) {
    const canRetry =
      retryOn401 &&
      err?.status === 401 &&
      isCurrentCloudAuth(authSeq, expectedUserId) &&
      Boolean(state.cloudSession?.refreshToken);
    if (!canRetry) {
      throw err;
    }
    // 若并发请求已先行刷新出更新的 accessToken，直接复用而不再重复刷新
    if (
      state.cloudSession?.accessToken &&
      state.cloudSession.accessToken !== session.accessToken
    ) {
      return await fn(state.cloudSession);
    }
    const refreshed = await ensureValidCloudSession({ forceRefresh: true });
    if (!refreshed || !isCurrentCloudAuth(authSeq, expectedUserId)) {
      throw err;
    }
    return await fn(refreshed);
  }
}

function applyMergedCloudState(merged) {
  if (!merged || typeof merged !== 'object') return;
  const clean = sanitizeBackupPayload(merged, state.profile);
  if (clean.profile) {
    state.profile = clean.profile;
    state.parsedVillage = buildParsedVillageSnapshot(state.profile);
  }
  if (Array.isArray(clean.favoriteIds)) state.favoriteIds = clean.favoriteIds;
  if (Array.isArray(clean.customLinks)) state.customLinks = clean.customLinks;
  if (Array.isArray(clean.blacklist)) state.blacklist = clean.blacklist;
  if (Array.isArray(clean.customMoments)) state.customMoments = clean.customMoments;
  if (Array.isArray(clean.growthSnapshots)) state.growthSnapshots = clean.growthSnapshots;
  if (clean.honorsCacheByTag && typeof clean.honorsCacheByTag === 'object') {
    state.honors.cacheByTag = mergeHonorsCacheByTag(
      state.honors.cacheByTag,
      clean.honorsCacheByTag,
      HONORS_CACHE_MAX_TAGS
    );
  }
  if (typeof clean.clanTag === 'string' && clean.clanTag && !state.clanTag) {
    switchActiveClan(clean.clanTag, { persist: false });
  }
  recomputeSpyResultsWithBlacklist();
}

async function runCloudSyncNow({ silent = false } = {}) {
  if (!isCloudSyncConfigured() || !state.cloudSession?.accessToken) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  if (state.cloud.syncing && cloudSyncOwnerSeq === authSeq) return;
  cloudSyncOwnerSeq = authSeq;
  state.cloud.syncing = true;
  state.cloud.error = '';
  if (!silent) renderCurrentView();

  try {
    // 必须先确保远端档案拉取成功（含 401 刷新重试），读取失败绝不以空对象覆盖云端档案
    const remoteProfile = await withCloudAuthRetry((s) => pullCloudProfile(s));
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;

    const remoteSnaps = await withCloudAuthRetry((s) =>
      fetchGrowthSnapshots(s, state.profile.tag || '')
    ).catch(() => null);
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;

    const remotePayload =
      remoteProfile && remoteProfile.payload && typeof remoteProfile.payload === 'object'
        ? { ...remoteProfile.payload }
        : {};
    if (Array.isArray(remoteSnaps) && remoteSnaps.length > 0) {
      remotePayload.growthSnapshots = [
        ...(Array.isArray(remotePayload.growthSnapshots) ? remotePayload.growthSnapshots : []),
        ...remoteSnaps
      ];
    }

    const merged = mergeLocalAndCloudState(buildCloudSyncPayload(), remotePayload);
    applyMergedCloudState(merged);
    cloudPullMergedAuthSeq = authSeq;
    await withCloudAuthRetry((s) => pushCloudProfile(s, buildCloudSyncPayload()));
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
    if (state.growthSnapshots.length > 0 && state.growthSnapshots[0].tag) {
      withCloudAuthRetry((s) => pushGrowthSnapshot(s, state.growthSnapshots[0])).catch(() => {});
    }
    if (isCurrentCloudAuth(authSeq, expectedUserId) && state.cloudSession) {
      state.cloudSession = {
        ...state.cloudSession,
        lastSyncedAt: new Date().toISOString()
      };
    }
    persistState({ skipCloudSync: true });
    if (!silent) showToast('云端数据已无损合并并同步完成');
  } catch (err) {
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
    state.cloud.error = err?.message || '云同步失败，请稍后重试';
    if (!silent) showToast(state.cloud.error);
  } finally {
    if (cloudSyncOwnerSeq === authSeq) {
      state.cloud.syncing = false;
      cloudSyncOwnerSeq = 0;
    }
    const isHonorsView = state.activeTab === 'village' && state.villageSubTab === 'honors';
    if (!silent) {
      state.honors.pendingRender = false;
      renderCurrentView();
    } else if (isHonorsView) {
      if (!isUserEditingField() && !state.honors.showMomentForm) {
        state.honors.pendingRender = false;
        renderCurrentView();
      } else {
        state.honors.pendingRender = true;
      }
    }
    maybeAutoRefreshHonorsHighlights();
  }
}

async function runCloudPushSilent() {
  if (!isCloudSyncConfigured() || !state.cloudSession?.accessToken) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  // 当前登录会话尚未完成一次成功的远端拉取合并前，禁止静默覆盖推送，改为执行完整安全同步
  if (cloudPullMergedAuthSeq !== authSeq) {
    return runCloudSyncNow({ silent: true });
  }
  try {
    await withCloudAuthRetry((session) => pushCloudProfile(session, buildCloudSyncPayload()));
    if (isCurrentCloudAuth(authSeq, expectedUserId) && state.cloudSession) {
      state.cloudSession = {
        ...state.cloudSession,
        lastSyncedAt: new Date().toISOString()
      };
      persistState({ skipCloudSync: true });
    }
  } catch (err) {
    // 后台静默同步失败不打断用户操作
  }
}

async function handleCloudAuthSubmit() {
  if (!isCloudSyncConfigured() || state.cloud.loading) return;
  state.cloud.loading = true;
  state.cloud.error = '';
  renderCurrentView();
  try {
    const isSignUp = state.cloud.mode === 'signup';
    const session = isSignUp
      ? await signUpWithEmailPassword(state.cloud.emailDraft, state.cloud.passwordDraft)
      : await signInWithEmailPassword(state.cloud.emailDraft, state.cloud.passwordDraft);

    if (session.needsEmailConfirm && !session.accessToken) {
      state.cloud.passwordDraft = '';
      showToast('注册成功，请查收邮箱验证邮件后再登录');
      state.cloud.mode = 'signin';
      return;
    }

    cloudAuthSeq += 1;
    cloudRefreshInFlight = null;
    cloudSyncOwnerSeq = 0;
    cloudPullMergedAuthSeq = -1;
    state.cloud.syncing = false;
    resetAllianceAuthedRuntimeState();
    resetAiAdvisorSessionState();
    state.cloudSession = sanitizeCloudSession({
      ...session,
      lastSyncedAt: ''
    });
    state.cloud.passwordDraft = '';
    persistState({ skipCloudSync: true });
    await runCloudSyncNow({ silent: false });
    loadAllianceAuthedData();
  } catch (err) {
    state.cloud.error = err?.message || '账号验证失败，请重试';
    showToast(state.cloud.error);
  } finally {
    state.cloud.loading = false;
    renderCurrentView();
  }
}

async function handleCloudSignOut() {
  const token = state.cloudSession?.accessToken || '';
  cloudAuthSeq += 1;
  cloudRefreshInFlight = null;
  cloudSyncOwnerSeq = 0;
  cloudPullMergedAuthSeq = -1;
  state.cloud.syncing = false;
  state.cloudSession = null;
  state.cloud.error = '';
  state.cloud.passwordDraft = '';
  resetAiAdvisorSessionState();
  resetAllianceAuthedRuntimeState();
  clearTimeout(cloudSyncDebounceTimer);
  persistState({ skipCloudSync: true });
  renderCurrentView();
  showToast('已退出云同步账号，本地数据已完整保留');
  if (token && isCloudSyncConfigured()) {
    signOutCloud(token).catch(() => {});
  }
}

function maybeAutoRefreshHonorsHighlights() {
  if (state.activeTab !== 'village' || state.villageSubTab !== 'honors') return;
  if (state.honors.loading || state.cloud.syncing) return;
  const officialPlayer = getCurrentOfficialPlayer();
  const normTag = normalizeTag(state.profile.tag || officialPlayer?.tag || '');
  if (!normTag) return;

  const now = Date.now();
  const cached = state.honors.cacheByTag[normTag] || null;
  // partial 残缺缓存不享受 6 小时 TTL，仅受 10 分钟冷却约束以便尽快自愈补齐
  const isFresh = Boolean(
    cached &&
      cached.partial !== true &&
      now - Number(cached.fetchedAt || 0) < HONORS_CACHE_TTL_MS
  );
  if (isFresh) return;

  const lastTried = Number(state.honors.autoTriedAtByTag?.[normTag] || 0);
  if (now - lastTried < HONORS_AUTO_COOLDOWN_MS) return;

  state.honors.autoTriedAtByTag = {
    ...(state.honors.autoTriedAtByTag || {}),
    [normTag]: now
  };
  handleFetchHonorsHighlights({ silent: true });
}

async function handleFetchHonorsHighlights({ silent = false } = {}) {
  const officialPlayer = getCurrentOfficialPlayer();
  const normTag = normalizeTag(state.profile.tag || officialPlayer?.tag || '');
  if (!normTag) {
    if (!silent) {
      showToast('请先在「我的村庄」导入游戏 JSON 或一键同步你的玩家标签');
    }
    return;
  }
  if (state.honors.loading) {
    if (silent) return;
    // 同标签静默请求已在途时复用同一轮请求，避免重复发两轮接口；若已切换为其他标签则取消旧请求直接拉新标签
    if (state.honors.inFlightTag === normTag) {
      state.honors.inFlightNotifyManual = true;
      showToast('正在后台同步生涯高光，请稍候...');
      return;
    }
  }

  const reqSeq = ++state.honors.reqSeq;
  state.honors.loading = true;
  state.honors.inFlightTag = normTag;
  state.honors.inFlightNotifyManual = !silent;
  if (!silent) {
    state.honors.error = '';
    renderCurrentView();
  }

  let updated = false;
  try {
    const [warRes, jlRes, legendRes] = await Promise.allSettled([
      fetchPlayerWarHits(normTag, 50),
      fetchPlayerJoinLeave(normTag, 100),
      fetchPlayerLegendHistory(normTag)
    ]);

    if (reqSeq !== state.honors.reqSeq) return;

    const notifyManual = state.honors.inFlightNotifyManual === true;
    const warFailed = warRes.status === 'rejected';
    const jlFailed = jlRes.status === 'rejected';
    const legendFailed = legendRes.status === 'rejected';
    const allFailed = warFailed && jlFailed && legendFailed;
    const anyFailed = warFailed || jlFailed || legendFailed;

    if (allFailed) {
      if (notifyManual) {
        state.honors.error = '生涯高光接口暂不可达，请稍后重试';
        showToast(state.honors.error);
      }
      return;
    }

    const prevCached = state.honors.cacheByTag[normTag] || null;
    if (silent && !notifyManual && anyFailed && prevCached) {
      // 静默后台刷新遇到部分接口抖动时，不降级覆盖已有缓存
      return;
    }

    const warHits = warRes.status === 'fulfilled' ? warRes.value : [];
    const joinLeave = jlRes.status === 'fulfilled' ? jlRes.value : [];
    const legendHistory = legendRes.status === 'fulfilled' ? legendRes.value : [];

    const freshHighlights = extractCareerHighlights({
      playerTag: normTag,
      warHits,
      joinLeave,
      legendHistory,
      officialPlayer,
      ownClanTag: state.clanTag
    });

    const highlights =
      anyFailed && prevCached?.highlights
        ? mergePartialHighlightsWithPrev(freshHighlights, prevCached.highlights, {
            warFailed,
            jlFailed,
            legendFailed
          })
        : freshHighlights;

    const isPartialResult = anyFailed && (!prevCached || prevCached.partial === true);

    state.honors.cacheByTag = sanitizeHonorsCacheByTag(
      {
        ...(state.honors.cacheByTag || {}),
        [normTag]: {
          fetchedAt: Date.now(),
          ...(isPartialResult ? { partial: true } : {}),
          highlights
        }
      },
      { limit: HONORS_CACHE_MAX_TAGS }
    );
    state.honors.error = '';
    updated = true;
    // 部分失败的残缺缓存仅留本地，不触发云端同步覆盖其他设备
    persistState({ skipCloudSync: isPartialResult });
    if (notifyManual) {
      showToast(
        anyFailed
          ? `生涯高光已更新（部分接口波动${prevCached ? '，已保留旧缓存字段' : '，稍后将自动补齐'}）`
          : `生涯高光已更新：${highlights.totalAttacks} 刀 ${highlights.totalTriples} 三${highlights.maxTripleStreak > 0 ? ` · 最长 ${highlights.maxTripleStreak} 连三` : ''}`
      );
    }
  } catch (err) {
    if (reqSeq !== state.honors.reqSeq) return;
    if (state.honors.inFlightNotifyManual) {
      state.honors.error = err?.message || '拉取生涯高光失败';
      showToast(state.honors.error);
    }
  } finally {
    if (reqSeq !== state.honors.reqSeq) return;
    const notifyManual = state.honors.inFlightNotifyManual === true;
    state.honors.loading = false;
    state.honors.inFlightTag = '';
    state.honors.inFlightNotifyManual = false;
    const isHonorsView = state.activeTab === 'village' && state.villageSubTab === 'honors';
    if (notifyManual) {
      state.honors.pendingRender = false;
      renderCurrentView();
    } else if (updated && isHonorsView) {
      if (!isUserEditingField() && !state.honors.showMomentForm) {
        state.honors.pendingRender = false;
        renderCurrentView();
      } else {
        state.honors.pendingRender = true;
      }
    }
    // 仅当在途期间用户切换了玩家标签时，才为新标签补触发静默刷新（避免手动失败/残缺后立刻重发一轮请求）
    const currentNormTag = normalizeTag(state.profile.tag || getCurrentOfficialPlayer()?.tag || '');
    if (currentNormTag && currentNormTag !== normTag) {
      maybeAutoRefreshHonorsHighlights();
    }
  }
}

async function renderHonorPosterInModal(themeId) {
  const activeTheme = POSTER_THEMES.some((t) => t.id === themeId) ? themeId : 'imax_obsidian';
  state.honors.posterTheme = activeTheme;

  const posterReqSeq = ++state.honors.posterReqSeq;
  const bundle = getHonorsComputedBundle();
  const safeFileBase = `${bundle.normTag ? bundle.normTag.slice(1) : 'chief'}-${activeTheme}-poster.png`;
  state.honors.posterLoading = true;
  state.honors.posterError = '';
  state.honors.posterDataUrl = '';
  state.honors.posterFilename = safeFileBase;

  document.querySelectorAll('[data-poster-theme]').forEach((btn) => {
    btn.classList.toggle('active-gold', btn.dataset.posterTheme === activeTheme);
  });

  const stage = document.getElementById('honorPosterStage');
  const dlBtn = document.getElementById('btnDownloadHonorPoster');
  if (stage) {
    stage.innerHTML = '<div style="font-size:13px;color:var(--text-muted)">正在渲染 1080×1440 电影风高清海报...</div>';
  }
  if (dlBtn) {
    dlBtn.disabled = true;
  }

  try {
    const vm = buildPosterViewModel({
      profile: state.profile,
      progress8D: bundle.progress8D,
      highlights: bundle.highlights,
      badges: bundle.badges,
      titleInfo: bundle.titleInfo,
      clanName: bundle.clanName,
      officialPlayer: bundle.officialPlayer
    });
    const dataUrl = await renderHonorPosterToDataUrl(vm, { theme: activeTheme });
    if (posterReqSeq !== state.honors.posterReqSeq) return;
    state.honors.posterDataUrl = dataUrl;
    state.honors.posterLoading = false;

    const latestStage = document.getElementById('honorPosterStage');
    const latestDlBtn = document.getElementById('btnDownloadHonorPoster');
    if (latestStage) {
      latestStage.innerHTML = `<img id="honorPosterImg" src="${escapeHtml(dataUrl)}" alt="首领荣誉战绩海报" />`;
    }
    if (latestDlBtn) {
      latestDlBtn.disabled = false;
    }
  } catch (err) {
    if (posterReqSeq !== state.honors.posterReqSeq) return;
    state.honors.posterLoading = false;
    state.honors.posterError = err?.message || '战绩海报渲染失败';
    const latestStage = document.getElementById('honorPosterStage');
    if (latestStage) {
      latestStage.innerHTML = `<div style="font-size:13px;color:var(--crimson)">${escapeHtml(state.honors.posterError)}</div>`;
    }
  }
}

async function openHonorPosterModal() {
  state.openArmyModalId = null;
  state.aiAdvisor.open = false;
  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  body.classList.remove('modal-panel-wide', 'modal-panel-army', 'modal-panel-news', 'modal-panel-advisor');
  body.classList.add('modal-panel-poster');

  const activeTheme = state.honors.posterTheme || 'imax_obsidian';
  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
      <div style="display:flex;align-items:center;gap:8px;min-width:0">
        <span class="pill pill-gold">1080×1440 电影风战绩海报</span>
      </div>
      <button type="button" class="neu-pill-btn" id="btnCloseModal" style="padding:6px 14px;flex-shrink:0">关闭</button>
    </div>
    <div class="poster-theme-bar" role="tablist" aria-label="切换海报风格">
      ${POSTER_THEMES.map(
        (t) =>
          `<button type="button" class="poster-theme-btn ${t.id === activeTheme ? 'active-gold' : ''}" data-poster-theme="${escapeHtml(t.id)}" title="${escapeHtml(t.desc)}">${escapeHtml(t.label)}</button>`
      ).join('')}
    </div>
    <div class="neu-inset poster-preview-stage" id="honorPosterStage">
      <div style="font-size:13px;color:var(--text-muted)">正在渲染高清 PNG 海报...</div>
    </div>
    <div style="display:flex;gap:10px">
      <button type="button" class="neu-btn neu-btn-gold" style="flex:1" id="btnDownloadHonorPoster" disabled>
        ${uiIcon('external', 15)}
        <span>一键下载高清 PNG</span>
      </button>
    </div>
  `;

  modal.classList.remove('hidden');
  body.scrollTop = 0;
  document.body.style.overflow = 'hidden';

  await renderHonorPosterInModal(activeTheme);
}

function matchOfficialSyncPlayers(queryStr) {
  const playersMap = state.alliancePlayers?.players;
  if (!playersMap || typeof playersMap !== 'object') {
    return { exactTag: '', matches: [], total: 0 };
  }
  const all = Object.values(playersMap).filter((p) => p && typeof p === 'object' && p.tag);
  const q = String(queryStr || '').trim();
  if (!q) {
    const selfTag = normalizeTag(state.profile.tag);
    if (selfTag && playersMap[selfTag]) {
      return { exactTag: selfTag, matches: [playersMap[selfTag]], total: 1 };
    }
    return { exactTag: '', matches: [], total: 0 };
  }

  const normQ = normalizeTag(q);
  if (q.startsWith('#')) {
    const hit =
      (normQ && playersMap[normQ]) ||
      all.find((p) => normalizeTag(p.tag) === normQ) ||
      null;
    if (hit) {
      return { exactTag: normalizeTag(hit.tag), matches: [hit], total: 1 };
    }
    return { exactTag: normQ, matches: [], total: 0 };
  }
  if (/^[0-9A-Za-z]{4,}$/.test(q) && normQ && playersMap[normQ]) {
    return { exactTag: normQ, matches: [playersMap[normQ]], total: 1 };
  }

  const lower = q.toLowerCase();
  const cleanTagQuery = lower.replace(/^#/, '');
  const matched = all.filter((p) => {
    const tagClean = String(p.tag || '').toLowerCase().replace(/^#/, '');
    const nameLower = String(p.name || '').toLowerCase();
    const clanLower = String(p.clanName || '').toLowerCase();
    return (
      tagClean.includes(cleanTagQuery) ||
      nameLower.includes(lower) ||
      clanLower.includes(lower)
    );
  });

  matched.sort((a, b) => {
    const aExact = String(a.tag || '').toLowerCase().replace(/^#/, '') === cleanTagQuery ? 0 : 1;
    const bExact = String(b.tag || '').toLowerCase().replace(/^#/, '') === cleanTagQuery ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    return (Number(b.th) || 0) - (Number(a.th) || 0);
  });

  return { exactTag: '', matches: matched, total: matched.length };
}

function getOfficialSyncCandidates(queryStr) {
  return matchOfficialSyncPlayers(queryStr).matches.slice(0, 8);
}

function renderOfficialSyncMatchesHtml() {
  const q = String(state.officialSyncQuery || '').trim();
  const list = getOfficialSyncCandidates(q);
  if (list.length === 0) {
    return q
      ? '<div style="font-size:12px;color:var(--text-muted);padding:4px 2px">未匹配到成员，可换关键词或展开 JSON 导入</div>'
      : '';
  }

  return `
    <div class="official-player-list">
      ${list
        .map((p) => {
          const isCurrent = normalizeTag(p.tag) === normalizeTag(state.profile.tag);
          return `
            <div class="neu-card-sm official-player-item">
              <div class="official-player-meta">
                <div class="official-player-top">
                  <span class="official-player-name">${escapeHtml(p.name || p.tag)}</span>
                  ${p.th ? `<span class="pill pill-gold" style="padding:1px 6px;font-size:10.5px">TH${escapeHtml(p.th)}</span>` : ''}
                  ${isCurrent ? '<span class="pill pill-emerald" style="padding:1px 6px;font-size:10.5px">当前</span>' : ''}
                </div>
                <div class="official-player-sub">${escapeHtml(p.clanName || p.clanTag || '兄弟部落')} · ${escapeHtml(p.tag)}</div>
              </div>
              <button type="button" class="icon-circle-btn tone-emerald" data-sync-official-player="${escapeHtml(p.tag)}" title="同步 ${escapeHtml(p.name || p.tag)} 的六王与装备" aria-label="一键同步">
                ${uiIcon('sync', 15)}
              </button>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderOfficialSyncCard() {
  const ap = state.alliancePlayers;
  const playersMap = ap?.players && typeof ap.players === 'object' ? ap.players : null;
  const count = playersMap ? Object.keys(playersMap).length : 0;
  const ready = Boolean(ap?.configured && count > 0);
  const updText = ap?.updatedAt ? formatAllianceUpdatedAt(ap.updatedAt) : '';

  return `
    <div class="neu-card panel-card official-sync-card">
      <div class="panel-head">
        <div class="title-with-help">
          <h3 class="panel-title">官方一键同步</h3>
          ${renderHelpTipBtn('免导 JSON，从 13 盟云端档案直接同步你的大本、六王与全部史诗/神话装备等级')}
        </div>
        <div style="display:flex;align-items:center;gap:5px;flex-shrink:0">
          ${ready && updText ? `<span class="pill pill-emerald" title="云端更新时间">${uiIcon('clock', 12)}<span>${escapeHtml(updText)}</span></span>` : ''}
          <span class="pill ${ready ? 'pill-sapphire' : 'pill-muted'}">${ready ? `${count}人` : '待同步'}</span>
        </div>
      </div>

      ${
        ready
          ? `<div class="input-row-inline">
               <input class="neu-inset text-input" id="officialPlayerSearchInput" placeholder="#标签 或 13盟昵称" value="${escapeHtml(state.officialSyncQuery)}" />
               <button type="button" class="neu-btn neu-btn-emerald" id="btnSyncOfficialQuick">${uiIcon('sync', 14)}<span>同步</span></button>
             </div>
             <div id="officialPlayerResultsSlot">${renderOfficialSyncMatchesHtml()}</div>`
          : `<div class="neu-inset official-sync-soft-tip">
               例行同步就绪后即可按昵称/#标签一键同步；当前可展开下方抽屉导入 JSON。
             </div>`
      }
    </div>
  `;
}

function renderVillageProfileContent() {
  const p = state.profile;
  const missingEquipSet = new Set(p.missingItems);
  const missingDefSet = new Set(p.missingDefenses);

  const hasImported = (p.heroes && p.heroes.length > 0) || (p.activeUpgrades && p.activeUpgrades.length > 0);
  const liveUpgrades = (p.activeUpgrades || []).map((u) => {
    const rem = getLiveRemainingSec(u.timerSec);
    return { ...u, liveRem: rem, liveText: rem > 0 ? `剩 ${formatSeconds(rem)}` : '已完成 ✓' };
  });

  const readyEpicsCount = Array.isArray(p.readyEpics) ? p.readyEpics.length : 0;
  const lowEpicsCount = Array.isArray(p.lowLevelEpics) ? p.lowLevelEpics.length : 0;
  const newEpicsCount = (Array.isArray(p.unknownNewEquipments) ? p.unknownNewEquipments : []).filter(
    (e) =>
      Number(e?.id) === 90000063 ||
      /神话|暴雪战斧|暴风雪战斧|blizzard axe/i.test(String(e?.label || ''))
  ).length;
  const activeUpgradeCount = liveUpgrades.filter((u) => u.liveRem > 0).length;
  const isOfficialNoTimers = p.source === 'official_api' && liveUpgrades.length === 0;

  const heroEquipWallCardHtml = `
    <div class="neu-card panel-card">
      <div class="panel-head">
        <div class="title-with-help">
          <h3 class="panel-title">六王与装备墙</h3>
          ${renderHelpTipBtn(
            isOfficialNoTimers
              ? '官方同步涵盖六王与全部装备等级，不含工期；如需施工倒计时可展开右侧 JSON 抽屉补充一次（后续同步自动保留）'
              : '悬停任意英雄或装备图标查看中文全称与等级；未成型/未解锁自动灰显并同步配兵排雷'
          )}
        </div>
        <div class="panel-head-badges">
          <span class="pill pill-gold">TH${escapeHtml(toSafeInt(p.townHall, 1, 19, 19))}</span>
          ${p.tag ? `<span class="pill pill-muted">${escapeHtml(p.tag)}</span>` : ''}
          ${
            activeUpgradeCount > 0
              ? `<span class="pill pill-sapphire">${uiIcon('hammer', 12)}<span>${activeUpgradeCount}</span></span>`
              : hasImported
                ? '<span class="pill pill-emerald">已同步</span>'
                : '<span class="pill pill-muted">待同步</span>'
          }
        </div>
      </div>

      ${renderHeroIconWall(p.heroes)}

      <div class="equip-wall-head">
        <span class="equip-wall-title">史诗 / 神话装备</span>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          ${newEpicsCount > 0 ? `<span class="pill pill-gold">神话 ${newEpicsCount}</span>` : ''}
          ${
            readyEpicsCount > 0 || lowEpicsCount > 0
              ? `<span class="pill pill-elixir">成型 ${readyEpicsCount}</span>
                 <span class="pill pill-muted">待冲 ${lowEpicsCount}</span>`
              : `<span class="pill pill-muted">缺 ${missingEquipSet.size} 项</span>`
          }
        </div>
      </div>

      ${renderEquipmentIconWall(p)}

      ${
        liveUpgrades.length > 0
          ? `<div class="neu-inset" style="padding:10px 12px;display:flex;flex-direction:column;gap:7px">
               ${liveUpgrades
                 .map(
                   (u) => `
                   <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px">
                     <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong>${escapeHtml(u.name)}</strong> Lv.${escapeHtml(toSafeInt(u.fromLevel, 0, 200, 0))}→${escapeHtml(toSafeInt(u.toLevel, 0, 200, 0))}${u.boosted ? ' · ⚡' : ''}</span>
                     <span class="pill ${u.liveRem > 0 ? 'pill-gold' : 'pill-emerald'}" style="flex-shrink:0">${escapeHtml(u.liveText)}</span>
                   </div>
                 `
                 )
                 .join('')}
             </div>`
          : ''
      }
    </div>
  `;

  const jsonDrawerHtml = `
    <details class="neu-card compact-collapse" id="drawerVillageJson" ${state.villageOpenJsonDrawer ? 'open' : ''}>
      <summary class="compact-collapse-summary">
        <div class="compact-summary-left">
          <span class="pill ${hasImported ? 'pill-emerald' : 'pill-sapphire'}">${hasImported ? '已导入' : '选填'}</span>
          <strong class="compact-summary-title">导入游戏 JSON</strong>
          ${renderHelpTipBtn('游戏内：设置 → 更多设置 → 导出数据，本地解析建筑等级与实时施工倒计时')}
        </div>
        <span class="compact-summary-arrow">▾</span>
      </summary>
      <div class="compact-collapse-body">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span style="font-size:12px;color:var(--text-muted)">补充防御与施工队列</span>
          <button type="button" class="neu-pill-btn" style="padding:4px 10px;font-size:11.5px;flex-shrink:0" id="btnLoadSampleJson">TH19示例</button>
        </div>
        <textarea class="neu-inset json-textarea" style="min-height:82px" id="villageJsonInput" placeholder="粘贴游戏导出 JSON...">${escapeHtml(state.villageJsonDraft)}</textarea>
        <button type="button" class="neu-btn neu-btn-sapphire btn-full" id="btnParseVillageJson">
          解析并同步全站
        </button>
      </div>
    </details>
  `;

  const manualDrawerHtml = `
    <details class="neu-card compact-collapse" id="drawerVillageManual" ${state.villageOpenManualDrawer ? 'open' : ''}>
      <summary class="compact-collapse-summary">
        <div class="compact-summary-left">
          <span class="pill pill-gold">TH${escapeHtml(toSafeInt(p.townHall, 1, 19, 19))}</span>
          <strong class="compact-summary-title">手动微调</strong>
          <span class="compact-summary-meta">缺${missingEquipSet.size}装 · ${missingDefSet.size}防</span>
        </div>
        <span class="compact-summary-arrow">▾</span>
      </summary>
      <div class="compact-collapse-body">
        <div>
          <div class="field-label"><span>自家部落标签</span></div>
          <div class="input-row-inline">
            <input class="neu-inset text-input" id="villageClanTagInput" placeholder="#2RUUUJ8JJ" value="${escapeHtml(state.villageClanTagDraft)}" />
            <button type="button" class="neu-btn" id="btnSaveVillageClanTag">保存</button>
          </div>
        </div>

        <div>
          <div class="field-label"><span>大本等级</span></div>
          <div class="chip-strip-scroll">
            ${[19, 18, 17, 16, 15, 14, 13, 12]
              .map((th) => `<button type="button" class="chip ${p.townHall === th ? 'active-gold' : ''}" data-profile-th="${th}">TH${th}</button>`)
              .join('')}
          </div>
        </div>

        <div>
          <div class="field-label">
            <span class="title-with-help">
              <span>缺失装备（点图标切换）</span>
              ${renderHelpTipBtn('点击装备图标即可切换缺失状态，同步排雷配兵库；悬停查看装备名')}
            </span>
          </div>
          ${renderMissingEquipIconGrid(missingEquipSet)}
        </div>

        <div>
          <div class="field-label"><span>未建/未合并防御</span></div>
          <div class="chip-strip">
            ${KEY_DEFENSES.map((d) => {
              const active = missingDefSet.has(d.key);
              return `<button type="button" class="chip ${active ? 'active-danger' : ''}" data-toggle-missing-def="${d.key}">${active ? '✕ ' : ''}${escapeHtml(d.label)}</button>`;
            }).join('')}
          </div>
        </div>
      </div>
    </details>
  `;

  return `
    <div class="bento-village-profile">
      <div class="bento-col">
        ${heroEquipWallCardHtml}
      </div>
      <div class="bento-col">
        ${renderOfficialSyncCard()}
        ${jsonDrawerHtml}
        ${manualDrawerHtml}
      </div>
    </div>
  `;
}

function renderVillageUpgradeContent() {
  const p = state.profile;
  const advice = getUpgradeAdvice({
    townHall: p.townHall,
    stage: p.stage,
    playstyle: p.playstyle,
    missingItems: p.missingItems,
    missingDefenses: p.missingDefenses,
    underleveledDefenses: p.underleveledDefenses,
    lowLevelEpics: p.lowLevelEpics
  });

  return `
    <div class="neu-card ai-upgrade-entry-card">
      <div>
        <div style="font-size:15px;font-weight:800;margin-bottom:4px">✨ AI 军师定制升级诊断</div>
        <div style="font-size:12.5px;color:var(--text-soft);line-height:1.5">自动结合当前 TH${escapeHtml(toSafeInt(p.townHall, 1, 19, 19))} 大本、六王、装备墙与施工队列，给出下一步升级优先级和矿石分配</div>
      </div>
      <button type="button" class="neu-btn neu-btn-elixir" id="btnDiagnoseMyVillage">一键问军师</button>
    </div>
    <div class="bento-village-upgrade">
      <div class="bento-sticky-side">
        <div class="neu-card panel-card">
          <div class="panel-head">
            <h3 class="panel-title">发育与目标</h3>
            <span class="pill pill-gold">TH${escapeHtml(toSafeInt(p.townHall, 1, 19, 19))}</span>
          </div>

          <div>
            <div class="field-label"><span>发育阶段</span></div>
            <div class="chip-grid-3">
              ${STAGE_OPTIONS.map(
                (s) => `<button type="button" class="chip ${p.stage === s.key ? 'active-gold' : ''}" data-profile-stage="${s.key}" title="${escapeHtml(s.label)}">${escapeHtml(STAGE_SHORT_LABEL[s.key] || s.label)}</button>`
              ).join('')}
            </div>
          </div>

          <div>
            <div class="field-label"><span>玩法目标</span></div>
            <div class="chip-grid-3">
              ${PLAYSTYLE_OPTIONS.map(
                (s) => `<button type="button" class="chip ${p.playstyle === s.key ? 'active-elixir' : ''}" data-profile-style="${s.key}" title="${escapeHtml(s.label)}">${escapeHtml(PLAYSTYLE_SHORT_LABEL[s.key] || s.label)}</button>`
              ).join('')}
            </div>
          </div>

          <div class="neu-inset" style="padding:11px 13px;font-size:12.5px;color:#92400E;background:#F6EFE2">
            ${escapeHtml(advice.summary)}
          </div>
        </div>
      </div>

      <div class="bento-main">
        <div class="upgrade-tiers-grid">
          ${advice.tiers
            .map(
              (tier) => `
              <div class="neu-card panel-card tier-block">
                <div class="tier-header">
                  <span class="tier-tag tier-${tier.tier}">${tier.tier}</span>
                  <strong style="font-size:14px">${escapeHtml(tier.title)}</strong>
                </div>
                ${tier.items
                  .map(
                    (rec) => `
                    <div class="rec-row">
                      <div class="rec-name">${escapeHtml(rec.name)}</div>
                      <div class="rec-reason">${escapeHtml(rec.reason)}</div>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderVillageView() {
  let content = '';
  if (state.villageSubTab === 'honors') {
    content = renderVillageHonorsContent();
  } else if (state.villageSubTab === 'vault') {
    content = renderVaultView();
  } else if (state.villageSubTab === 'upgrade') {
    content = renderVillageUpgradeContent();
  } else {
    content = renderVillageProfileContent();
  }
  return `
    ${renderVillageSubtabBar()}
    ${content}
  `;
}

function renderVaultPreviewBadges() {
  const preview = state.vaultPasteDraft.trim() ? parseShareLink(state.vaultPasteDraft) : null;
  if (!preview) return '';
  return `<div style="display:flex;gap:8px;flex-wrap:wrap">
    ${
      preview.valid
        ? `<span class="pill pill-emerald">识别成功</span>
           <span class="pill pill-gold">${preview.kind === 'army' ? '配兵链接' : '阵型链接'}</span>
           ${preview.townHall ? `<span class="pill pill-sapphire">${escapeHtml(VILLAGE_PREFIX[preview.village] || 'TH')}${escapeHtml(preview.townHall)}</span>` : ''}`
        : `<span class="pill pill-crimson">${escapeHtml(preview.reason)}</span>`
    }
  </div>`;
}

function renderVaultView() {
  const favSet = new Set(state.favoriteIds);
  const favLayouts = state.layouts.filter((l) => favSet.has(l.id));
  const favArmies = state.armies.filter((a) => favSet.has(a.id));

  return `
    ${renderCloudSyncCard()}
    <div class="two-col">
      <div class="neu-card panel-card">
        <div class="panel-head">
          <div class="title-with-help">
            <h3 class="panel-title">粘贴链接秒归档</h3>
            ${renderHelpTipBtn(`导出/导入备份包含：村庄画像、收藏夹、私藏链接、高光手账(${state.customMoments.length})、成长快照(${state.growthSnapshots.length})、部落标签、黑名单(${state.blacklist.length})、排兵(${state.warPlans.length})、捐兵台账(${state.donationRecords.length})，方便与副首领同步`)}
          </div>
          <div class="backup-actions" style="flex-shrink:0">
            <button type="button" class="neu-pill-btn" style="padding:6px 10px;font-size:12px" id="btnToggleRestoreBox">${state.showRestoreBox ? '收起' : '导入'}</button>
            <button type="button" class="icon-circle-btn tone-gold" id="btnExportBackup" title="导出全量备份 JSON" aria-label="导出备份">${uiIcon('copy', 14)}</button>
          </div>
        </div>

        ${
          state.showRestoreBox
            ? `<div class="neu-inset" style="padding:12px;display:flex;flex-direction:column;gap:10px">
                 <textarea class="neu-card-sm json-textarea" style="min-height:86px;background:#F4F7FC" id="restoreJsonInput" placeholder="粘贴之前导出的备份 JSON...">${escapeHtml(state.restoreJsonDraft)}</textarea>
                 <button type="button" class="neu-btn neu-btn-sapphire" id="btnApplyRestoreBackup">确认恢复备份</button>
               </div>`
            : ''
        }

        <textarea class="neu-inset json-textarea vault-paste-compact" id="vaultPasteInput" placeholder="直接粘贴整段群聊文本或 https://link.clashofclans.com/... 链接，自动提取网址与大本等级">${escapeHtml(state.vaultPasteDraft)}</textarea>

        <div id="vaultPreviewSlot">${renderVaultPreviewBadges()}</div>

        <input class="neu-inset text-input" id="vaultTitleInput" placeholder="起个好记的名字（选填，例如：联赛防电靴16本）" value="${escapeHtml(state.vaultTitleDraft)}" />
        <input class="neu-inset text-input" id="vaultNoteInput" placeholder="备注（选填，例如：城堡放双冰人+弓箭）" value="${escapeHtml(state.vaultNoteDraft)}" />
        <button type="button" class="neu-btn neu-btn-gold" id="btnSaveCustomLink">保存到我的私藏链接库</button>
      </div>

      <div style="display:flex;flex-direction:column;gap:18px">
        <div class="neu-card panel-card">
          <h3 class="panel-title">我的私藏链接（${state.customLinks.length}）</h3>
          ${
            state.customLinks.length === 0
              ? '<div style="font-size:13px;color:var(--text-muted)">还没有保存自定义链接，在左侧粘入即可永久存在手机本地。</div>'
              : state.customLinks
                  .map((c) => {
                    const safeUrl = sanitizeClashShareUrl(c.url);
                    const safeTh = toSafeInt(c.townHall, 0, 19, 0);
                    const safePrefix = VILLAGE_PREFIX[c.village] || 'TH';
                    return `
                    <div class="custom-link-item">
                      <div style="display:flex;justify-content:space-between;align-items:center">
                        <div style="display:flex;gap:6px">
                          <span class="pill pill-gold">${escapeHtml(safePrefix)}${safeTh > 0 ? escapeHtml(safeTh) : '?'}</span>
                          <span class="pill pill-elixir">${c.kind === 'army' ? '配兵' : '阵型'}</span>
                        </div>
                        <button type="button" class="icon-circle-btn sm tone-crimson" data-del-custom="${escapeHtml(c.id)}" title="删除此链接" aria-label="删除">${uiIcon('trash', 13)}</button>
                      </div>
                      <div style="font-weight:700">${escapeHtml(c.title)}</div>
                      ${c.note ? `<div style="font-size:12.5px;color:var(--text-soft)">${escapeHtml(c.note)}</div>` : ''}
                      ${
                        safeUrl
                          ? `<div style="display:flex;gap:8px;margin-top:4px;align-items:center;flex-wrap:wrap">
                               <a class="neu-btn neu-btn-gold" style="flex:1;min-width:108px;height:36px;font-size:13px" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener">${uiIcon('external', 14)}<span>直达游戏</span></a>
                               <button type="button" class="neu-btn neu-btn-sapphire vault-share-btn" style="height:36px;padding:0 12px;font-size:12.5px" data-share-custom-link="${escapeHtml(c.id)}" ${state.allianceShared.sharingLinkId === c.id ? 'disabled' : ''}>${state.allianceShared.sharingLinkId === c.id ? '投稿中...' : '分享给兄弟盟'}</button>
                               <button type="button" class="icon-circle-btn" data-copy-url="${escapeHtml(safeUrl)}" title="复制链接" aria-label="复制链接">${uiIcon('copy', 14)}</button>
                             </div>`
                          : '<div style="font-size:12px;color:var(--crimson)">链接地址无效或已拦截</div>'
                      }
                    </div>
                  `;
                  })
                  .join('')
          }
        </div>

        <div class="neu-card panel-card">
          <h3 class="panel-title">收藏的阵型与配兵（${favLayouts.length + favArmies.length}）</h3>
          ${
            favLayouts.length + favArmies.length === 0
              ? '<div style="font-size:13px;color:var(--text-muted)">在阵型库或配兵库点击星标，即可在这里一键直达游戏。</div>'
              : [...favLayouts, ...favArmies]
                  .map(
                    (item) => `
                    <div class="neu-card-sm" style="padding:14px 16px;display:flex;justify-content:space-between;align-items:center;gap:12px">
                      <div style="min-width:0">
                        <div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(item.title)}</div>
                        <div style="font-size:12px;color:var(--text-muted)">TH${escapeHtml(item.townHall)}</div>
                      </div>
                      <a class="neu-btn neu-btn-sapphire" style="height:36px;padding:0 14px;font-size:12.5px;flex-shrink:0" href="${escapeHtml(item.copyUrl)}" target="_blank" rel="noopener">直达游戏</a>
                    </div>
                  `
                  )
                  .join('')
          }
        </div>
      </div>
    </div>
  `;
}

function openPreviewModal(layoutId) {
  const item = state.layouts.find((l) => l.id === layoutId);
  if (!item) return;
  state.openArmyModalId = null;
  state.aiAdvisor.open = false;
  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  body.classList.remove('modal-panel-wide', 'modal-panel-army', 'modal-panel-news', 'modal-panel-poster', 'modal-panel-advisor');

  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
      <span class="pill pill-gold">${escapeHtml(VILLAGE_PREFIX[item.village] || 'TH')}${escapeHtml(item.townHall)} · ${escapeHtml(CATEGORY_LABEL[item.category] || '精选')}</span>
      <div style="display:flex;gap:8px">
        <a class="neu-pill-btn" href="${escapeHtml(item.previewImage)}" target="_blank" rel="noopener">看超清原图</a>
        <button type="button" class="neu-pill-btn" id="btnCloseModal">关闭</button>
      </div>
    </div>
    <img class="modal-img" src="${escapeHtml(item.previewImage)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='./assets/layouts/war-grid.png';" />
    <h3 style="margin:0 0 8px;font-size:18px">${escapeHtml(item.title)}</h3>
    <p style="margin:0 0 14px;font-size:13.5px;color:var(--text-soft)">${escapeHtml(item.description)}</p>
    <div style="font-size:12px;color:var(--text-muted);margin-bottom:16px">来源：${escapeHtml(item.author)} · 更新：${escapeHtml(item.updatedAt || '')}</div>
    <div style="display:flex;gap:10px">
      <a class="neu-btn neu-btn-gold" style="flex:1" href="${escapeHtml(item.copyUrl)}" target="_blank" rel="noopener" data-direct-launch="${escapeHtml(item.copyUrl)}">直达游戏导入阵型</a>
      <button type="button" class="neu-btn" data-copy-url="${escapeHtml(item.copyUrl)}">复制链接</button>
    </div>
  `;
  modal.classList.remove('hidden');
  body.scrollTop = 0;
  document.body.style.overflow = 'hidden';
}

function openArmyDetailModal(armyId) {
  const army = state.armies.find((a) => a.id === armyId);
  if (!army) return;
  state.openArmyModalId = army.id;
  state.aiAdvisor.open = false;

  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  body.classList.remove('modal-panel-news', 'modal-panel-poster', 'modal-panel-advisor');
  body.classList.add('modal-panel-wide', 'modal-panel-army');

  const missingSet = new Set(state.profile.missingItems);
  const isFav = state.favoriteIds.includes(army.id);
  const hot = isHotArmy(army);
  const hotRank = getHotRankMap().get(army.id);
  const reqKeys = [...(army.requiredEquipments || []), ...(army.requiredConditions || [])];
  const reqLabels = reqKeys.map((k) => ({ key: k, label: EQUIP_LABEL_MAP[k] || k, missing: missingSet.has(k) }));
  const missingHits = reqLabels.filter((r) => r.missing);
  const affectedList = getArmyAffectedBalances(army);
  const aiGuide = getArmyAiGuide(army.id);
  const aiDiffCls =
    aiGuide?.difficulty === '新手友好'
      ? 'pill-emerald'
      : aiGuide?.difficulty === '高手向'
        ? 'pill-crimson'
        : aiGuide?.difficulty === '进阶操作'
          ? 'pill-gold'
          : 'pill-elixir';
  const aiGuideSectionHtml = aiGuide
    ? `<section class="army-modal-section army-ai-section">
         <div class="neu-card-sm army-ai-card">
           <div class="army-ai-head">
             <h4 class="army-ai-title">✨ AI 实战打法拆解</h4>
             ${aiGuide.difficulty ? `<span class="pill ${aiDiffCls}">${escapeHtml(aiGuide.difficulty)}</span>` : ''}
           </div>
           ${aiGuide.summaryZh ? `<p class="army-ai-summary">${escapeHtml(aiGuide.summaryZh)}</p>` : ''}
           ${
             aiGuide.steps.length > 0
               ? `<ol class="army-ai-steps">
                    ${aiGuide.steps
                      .map(
                        (step, idx) => `
                        <li class="army-ai-step-item">
                          <span class="army-ai-step-num">${idx + 1}</span>
                          <span class="army-ai-step-text">${escapeHtml(step)}</span>
                        </li>`
                      )
                      .join('')}
                  </ol>`
               : ''
           }
           ${
             aiGuide.epicFallback
               ? `<div class="army-ai-fallback">
                    <span class="army-ai-fallback-k">缺史诗/神话平替</span>
                    <p class="army-ai-fallback-p">${escapeHtml(aiGuide.epicFallback)}</p>
                  </div>`
               : ''
           }
         </div>
       </section>`
    : '';

  const heroLoadout = Array.isArray(army.heroLoadout) ? army.heroLoadout : [];
  const ccTroops = Array.isArray(army.ccTroops) ? army.ccTroops : [];
  const ccSpells = Array.isArray(army.ccSpells) ? army.ccSpells : [];
  const hasStructuredCc = ccTroops.length > 0 || ccSpells.length > 0;
  const cleanCcNote = army.ccNote ? String(army.ccNote).replace(/^援军建议[：:]\s*/, '').trim() : '';

  const siegeNames = String(army.siegeMachine || '')
    .split(/\s*\/\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const safeVideoUrl = sanitizeHttpUrl(army.videoUrl);
  const safeSourceUrl = sanitizeHttpUrl(army.sourceUrl);

  const sourceLabel = hot
    ? `#${hotRank || 1} 全服热门${army.stats?.percentage != null ? ` · 登场 ${Number(army.stats.percentage).toFixed(1)}%` : ''}`
    : army.source === 'live'
      ? army.creator || army.author || '大神实测'
      : '内置精选';

  const heroSectionHtml =
    heroLoadout.length > 0
      ? `<div class="hero-loadout-grid">
           ${heroLoadout
             .map((hero) => {
               const heroTitle = hero.heroFullName || hero.heroName || '出战英雄';
               const modeText = String(hero.mode || '').trim();
               const modeCls = modeText.includes('空') ? 'mode-air' : modeText.includes('地') ? 'mode-ground' : '';
               const fallbackChar = (hero.heroName || heroTitle).slice(0, 1);
               const hasPet = Boolean(hero.petName || hero.petIcon);
               const petFallback = (hero.petName || '宠').slice(0, 1);
               const equips = Array.isArray(hero.equipments) ? hero.equipments : [];

               return `
                 <div class="neu-card-sm hero-loadout-card">
                   <div class="hero-loadout-top">
                     <div class="hero-identity">
                       <div class="hero-avatar-box">
                         ${
                           hero.heroIcon
                             ? `<img src="${escapeHtml(hero.heroIcon)}" alt="${escapeHtml(heroTitle)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><span class="hero-avatar-fb" style="display:none">${escapeHtml(fallbackChar)}</span>`
                             : `<span class="hero-avatar-fb">${escapeHtml(fallbackChar)}</span>`
                         }
                       </div>
                       <div class="hero-name-wrap">
                         <div class="hero-name-line">
                           <span class="hero-name-text">${escapeHtml(heroTitle)}</span>
                           ${modeText ? `<span class="hero-mode-pill ${modeCls}">${escapeHtml(modeText)}</span>` : ''}
                         </div>
                       </div>
                     </div>

                     ${
                       hasPet
                         ? `<div class="hero-pet-badge" title="搭配战宠：${escapeHtml(hero.petName || '')}">
                              <div class="hero-pet-avatar">
                                ${
                                  hero.petIcon
                                    ? `<img src="${escapeHtml(hero.petIcon)}" alt="${escapeHtml(hero.petName || '')}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><span class="hero-pet-fb" style="display:none">${escapeHtml(petFallback)}</span>`
                                    : `<span class="hero-pet-fb">${escapeHtml(petFallback)}</span>`
                                }
                              </div>
                              <span class="hero-pet-name">${escapeHtml(hero.petName || '战宠')}</span>
                            </div>`
                         : '<span class="hero-pet-badge pet-any">自选战宠</span>'
                     }
                   </div>

                   <div class="hero-equip-grid">
                     ${
                       equips.length > 0
                         ? equips
                             .map((eq) => {
                               const isMissing = Boolean(eq.key && missingSet.has(eq.key));
                               const eqBal = state.equipmentBalanceMap?.[eq.name] || null;
                               const eqFb = String(eq.name || '装').slice(0, 2);
                               return `
                                 <div class="hero-equip-card${isMissing ? ' is-missing' : ''}" title="${escapeHtml(eq.name || '')}${isMissing ? '（缺/低级）' : ''}">
                                   <div class="hero-equip-icon-box">
                                     ${
                                       eq.icon
                                         ? `<img src="${escapeHtml(eq.icon)}" alt="${escapeHtml(eq.name || '')}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><span class="hero-equip-fb" style="display:none">${escapeHtml(eqFb)}</span>`
                                         : `<span class="hero-equip-fb">${escapeHtml(eqFb)}</span>`
                                     }
                                     ${eqBal ? `<span class="unit-bal-dot ${eqBal.status}">${eqBal.status === 'buff' ? '↑' : '↓'}</span>` : ''}
                                   </div>
                                   <div class="hero-equip-meta">
                                     <span class="hero-equip-name">${escapeHtml(eq.name || '装备')}</span>
                                     ${isMissing ? '<span class="hero-equip-missing-tag">缺/低级</span>' : ''}
                                   </div>
                                 </div>
                               `;
                             })
                             .join('')
                         : '<div class="hero-equip-empty">常规装备搭配</div>'
                     }
                   </div>
                 </div>
               `;
             })
             .join('')}
         </div>`
      : `<div class="neu-inset army-modal-text-box">${escapeHtml(army.heroesHint || '暂无详细英雄与装备说明')}</div>`;

  const armyVariant = findArmyBattleVariants(army, state.globalMeta?.equipmentMeta);
  const variantSectionHtml =
    armyVariant && Array.isArray(armyVariant.heroes) && armyVariant.heroes.length > 0
      ? `<section class="army-modal-section army-variant-section">
           <div class="army-modal-sec-head">
             <h4 class="army-modal-sec-title">🏆 传奇杯同流派高胜率变种</h4>
             <span class="pill pill-gold">三星 ${escapeHtml(armyVariant.threeStarRate)}% · ${escapeHtml(Number(armyVariant.attacks || 0).toLocaleString())} 场</span>
           </div>
           <div class="army-variant-grid">
             ${armyVariant.heroes
               .map((vh) => {
                 const topCombos = (Array.isArray(vh.topCombos) ? vh.topCombos : []).slice(0, 2);
                 const topPets = (Array.isArray(vh.topPets) ? vh.topPets : []).slice(0, 2);
                 const hName = vh.heroName || '英雄';
                 return `
                   <div class="neu-card-sm army-variant-card">
                     <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0">
                       <div style="display:flex;align-items:center;gap:6px;min-width:0">
                         <div class="army-variant-mini-icons">
                           ${
                             vh.heroIcon
                               ? `<img src="${escapeHtml(vh.heroIcon)}" alt="${escapeHtml(hName)}" loading="lazy" />`
                               : `<span>${escapeHtml(hName.slice(0, 1))}</span>`
                           }
                         </div>
                         <strong style="font-size:13px">${escapeHtml(hName)}</strong>
                       </div>
                       <span class="pill pill-muted">出场 ${escapeHtml(vh.usageRate)}%</span>
                     </div>
                     ${topCombos
                       .map((c) => {
                         const eqs = Array.isArray(c.equipments) ? c.equipments : [];
                         const names = eqs.map((e) => e?.name || '装备').join(' + ');
                         return `
                           <div class="army-variant-row">
                             <div class="army-variant-mini-icons">
                               ${eqs
                                 .map((e) =>
                                   e?.icon
                                     ? `<img src="${escapeHtml(e.icon)}" alt="${escapeHtml(e.name || '')}" title="${escapeHtml(e.name || '')}" loading="lazy" />`
                                     : `<span>${escapeHtml(String(e?.name || '装').slice(0, 1))}</span>`
                                 )
                                 .join('')}
                             </div>
                             <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHtml(names)}">${escapeHtml(names)}</span>
                             <span style="flex-shrink:0;font-variant-numeric:tabular-nums">用${escapeHtml(c.usageRate)}% · <strong style="color:var(--emerald)">三${escapeHtml(c.threeStarRate)}%</strong></span>
                           </div>
                         `;
                       })
                       .join('')}
                     ${topPets
                       .map(
                         (p) => `
                           <div class="army-variant-row is-pet">
                             <div class="army-variant-mini-icons">
                               ${
                                 p.icon
                                   ? `<img src="${escapeHtml(p.icon)}" alt="${escapeHtml(p.name || '')}" title="${escapeHtml(p.name || '')}" loading="lazy" />`
                                   : `<span>${escapeHtml(String(p.name || '宠').slice(0, 1))}</span>`
                               }
                             </div>
                             <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHtml(p.name || '')}">战宠 · ${escapeHtml(p.name || '战宠')}</span>
                             <span style="flex-shrink:0;font-variant-numeric:tabular-nums">用${escapeHtml(p.usageRate)}% · <strong style="color:var(--emerald)">三${escapeHtml(p.threeStarRate)}%</strong></span>
                           </div>
                         `
                       )
                       .join('')}
                   </div>
                 `;
               })
               .join('')}
           </div>
         </section>`
      : '';

  const ccSectionHtml =
    hasStructuredCc || cleanCcNote
      ? `<section class="army-modal-section">
           <div class="army-modal-sec-head">
             <h4 class="army-modal-sec-title">部落城堡援军配比</h4>
             ${
               hasStructuredCc
                 ? `<span class="pill pill-muted">${ccTroops.length > 0 ? `${ccTroops.length} 种援兵` : ''}${ccTroops.length > 0 && ccSpells.length > 0 ? ' · ' : ''}${ccSpells.length > 0 ? `${ccSpells.length} 种援军法术` : ''}</span>`
                 : ''
             }
           </div>
           ${
             hasStructuredCc
               ? `<div class="neu-inset unit-shelf army-modal-unit-shelf">
                    <div class="unit-tiles unit-tiles-modal">
                      ${ccTroops
                        .map((u) =>
                          renderUnitSlotHtml({
                            name: u.name,
                            count: u.count,
                            icon: u.icon,
                            kind: 'troop',
                            bal: state.troopBalanceMap[u.name] || null,
                            fullLabel: true
                          })
                        )
                        .join('')}
                      ${ccSpells
                        .map((s) =>
                          renderUnitSlotHtml({
                            name: s.name,
                            count: s.count,
                            icon: s.icon,
                            kind: 'spell',
                            bal: null,
                            fullLabel: true
                          })
                        )
                        .join('')}
                    </div>
                  </div>`
               : `<div class="neu-inset army-modal-text-box">${escapeHtml(cleanCcNote)}</div>`
           }
         </section>`
      : '';

  body.innerHTML = `
    <div class="army-modal-header">
      <div class="army-modal-head-main">
        <div class="army-modal-badges">
          <span class="pill ${hot ? 'pill-hot-rank' : army.source === 'live' ? 'pill-sapphire' : 'pill-elixir'}">${escapeHtml(sourceLabel)}</span>
          <span class="pill pill-gold">TH${escapeHtml(army.townHall)}</span>
          ${army.stats?.averageStars != null ? `<span class="pill pill-warreport">均 ${Number(army.stats.averageStars).toFixed(2)}★</span>` : ''}
          ${army.stats?.averageDestruction != null ? `<span class="pill pill-muted">摧毁 ${Number(army.stats.averageDestruction).toFixed(1)}%</span>` : ''}
          ${!hot && army.difficulty ? `<span class="pill pill-muted">${escapeHtml(army.difficulty)}</span>` : ''}
          <span class="pill pill-muted">${escapeHtml(army.housingSpace)}人口 · ${escapeHtml(army.spellSpace)}法术</span>
          ${
            missingHits.length > 0
              ? `<span class="pill pill-warn-soft">缺/低级 ${missingHits.length} 项</span>`
              : missingSet.size > 0
                ? '<span class="pill pill-emerald">✓ 装备已齐</span>'
                : reqLabels.length === 0
                  ? '<span class="pill pill-emerald">零史诗</span>'
                  : ''
          }
        </div>
        <h3 class="army-modal-title">${escapeHtml(army.title)}</h3>
      </div>
      <button type="button" class="neu-disc army-modal-close" id="btnCloseModal" aria-label="关闭弹窗" title="关闭">×</button>
    </div>

    <div class="army-modal-scroll" id="armyModalScroll">
      ${aiGuideSectionHtml}
      <section class="army-modal-section">
        <div class="army-modal-sec-head">
          <h4 class="army-modal-sec-title">出战英雄 · 战宠 · 技能装备</h4>
          ${heroLoadout.length > 0 ? `<span class="pill pill-muted">${heroLoadout.length} 位出战</span>` : ''}
        </div>
        ${heroSectionHtml}
      </section>

      ${variantSectionHtml}

      <section class="army-modal-section">
        <div class="army-modal-sec-head">
          <h4 class="army-modal-sec-title">完整部队、法术与攻城机器</h4>
          <span class="pill pill-muted">${(army.troops || []).length} 兵种 · ${(army.spells || []).length} 法术${siegeNames.length > 0 ? ` · ${siegeNames.length} 攻城` : ''}</span>
        </div>

        <div class="army-modal-unit-groups">
          ${
            (army.troops || []).length > 0
              ? `<div class="neu-inset unit-shelf army-modal-unit-shelf">
                   <div class="unit-shelf-label">主力部队（${army.troops.length} 种 · ${escapeHtml(army.housingSpace)} 人口）</div>
                   <div class="unit-tiles unit-tiles-modal">
                     ${army.troops
                       .map((u) =>
                         renderUnitSlotHtml({
                           name: u.name,
                           count: u.count,
                           icon: u.icon,
                           kind: 'troop',
                           bal: state.troopBalanceMap[u.name] || null,
                           fullLabel: true
                         })
                       )
                       .join('')}
                   </div>
                 </div>`
              : ''
          }

          ${
            (army.spells || []).length > 0
              ? `<div class="neu-inset unit-shelf army-modal-unit-shelf">
                   <div class="unit-shelf-label">法术配置（${army.spells.length} 种 · ${escapeHtml(army.spellSpace)} 空间）</div>
                   <div class="unit-tiles unit-tiles-modal">
                     ${army.spells
                       .map((s) =>
                         renderUnitSlotHtml({
                           name: s.name,
                           count: s.count,
                           icon: s.icon,
                           kind: 'spell',
                           bal: null,
                           fullLabel: true
                         })
                       )
                       .join('')}
                   </div>
                 </div>`
              : ''
          }

          ${
            siegeNames.length > 0
              ? `<div class="neu-inset unit-shelf army-modal-unit-shelf">
                   <div class="unit-shelf-label">攻城机器</div>
                   <div class="unit-tiles unit-tiles-modal">
                     ${siegeNames
                       .map((sn) =>
                         renderUnitSlotHtml({
                           name: sn,
                           count: '',
                           icon: '',
                           kind: 'siege',
                           bal: null,
                           fullLabel: true
                         })
                       )
                       .join('')}
                   </div>
                 </div>`
              : ''
          }
        </div>
      </section>

      ${ccSectionHtml}

      <section class="army-modal-section">
        <div class="army-modal-sec-head">
          <h4 class="army-modal-sec-title">版本增削变动 · 打法与平替建议</h4>
        </div>

        <div class="army-modal-notes">
          ${
            affectedList.length > 0
              ? `<div class="balance-callout">
                   <span style="font-weight:700;color:var(--text)">近期增削：</span>
                   ${affectedList
                     .map(
                       (b) => `<span class="bal-tag ${b.status === 'buff' ? 'bal-buff' : 'bal-nerf'}">${escapeHtml(b.name)} ${b.status === 'buff' ? '↑增强' : '↓削弱'}${b.detail ? ` · ${escapeHtml(b.detail)}` : ''}</span>`
                     )
                     .join('')}
                 </div>`
              : ''
          }

          ${
            reqLabels.length > 0
              ? `<div class="army-modal-req-bar">
                   <span class="army-modal-note-k">门槛条件</span>
                   <div class="army-modal-req-chips">
                     ${reqLabels
                       .map(
                         (r) => `<span class="pill ${r.missing ? 'pill-warn-soft' : 'pill-muted'}">${r.missing ? '缺/低级 · ' : ''}${escapeHtml(r.label)}</span>`
                       )
                       .join('')}
                   </div>
                 </div>`
              : ''
          }

          ${
            army.summary
              ? `<div class="neu-inset army-modal-text-box">
                   <div class="army-modal-note-k">打法思路</div>
                   <p class="army-modal-note-p">${escapeHtml(army.summary)}</p>
                 </div>`
              : ''
          }

          ${
            army.alternativeTip
              ? `<div class="alt-box">
                   <div class="army-modal-note-k" style="color:#1E40AF">平替与实用提示</div>
                   <p class="army-modal-note-p">${escapeHtml(army.alternativeTip)}</p>
                 </div>`
              : ''
          }

          ${
            safeVideoUrl || safeSourceUrl
              ? `<div class="army-modal-ext-links">
                   ${safeVideoUrl ? `<a class="neu-pill-btn" href="${escapeHtml(safeVideoUrl)}" target="_blank" rel="noopener">观看 ${escapeHtml(army.creator || '大神')} 原教学视频 ↗</a>` : ''}
                   ${safeSourceUrl ? `<a class="neu-pill-btn" href="${escapeHtml(safeSourceUrl)}" target="_blank" rel="noopener">查看榜单来源（${escapeHtml(army.creator || army.author || '原站')}）↗</a>` : ''}
                 </div>`
              : ''
          }
        </div>
      </section>
    </div>

    <div class="army-modal-footer">
      <a class="neu-btn neu-btn-elixir army-modal-primary" href="${escapeHtml(army.copyUrl)}" target="_blank" rel="noopener" data-direct-launch="${escapeHtml(army.copyUrl)}">
        一键直达游戏导入配兵
      </a>
      <div class="army-modal-sub-actions">
        <button type="button" class="neu-btn" data-copy-url="${escapeHtml(army.copyUrl)}">
          复制链接
        </button>
        <button type="button" class="neu-btn army-modal-fav-btn ${isFav ? 'fav-on' : ''}" id="btnArmyModalFav" data-toggle-fav="${escapeHtml(army.id)}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          <span>${isFav ? '已收藏' : '收藏'}</span>
        </button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
  const scroller = document.getElementById('armyModalScroll');
  if (scroller) scroller.scrollTop = 0;
  document.body.style.overflow = 'hidden';
}

function syncArmyModalFavButton(armyId) {
  if (!state.openArmyModalId || state.openArmyModalId !== armyId) return;
  const btn = document.getElementById('btnArmyModalFav');
  if (!btn) return;
  const isFav = state.favoriteIds.includes(armyId);
  btn.classList.toggle('fav-on', isFav);
  const poly = btn.querySelector('polygon');
  if (poly) poly.setAttribute('fill', isFav ? 'currentColor' : 'none');
  const span = btn.querySelector('span');
  if (span) span.textContent = isFav ? '已收藏' : '收藏';
}

function getTodayBeijingDateStr() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

function resetAiAdvisorSessionState() {
  const adv = state.aiAdvisor;
  adv.quota = null;
  adv.quotaLoading = false;
  adv.quotaSeq = (Number(adv.quotaSeq) || 0) + 1;
  adv.reqSeq = (Number(adv.reqSeq) || 0) + 1;
  adv.loading = false;
  adv.error = '';
  adv.draft = '';
  adv.messages = [];
  adv.includeVillage = true;
}

function getAiAdvisorQuotaDisplay() {
  const isAuthed = Boolean(state.cloudSession?.accessToken);
  if (!isAuthed) {
    return { text: '登录后每日免费 5 次', toneCls: 'pill-muted' };
  }
  const q = state.aiAdvisor.quota;
  if (q && typeof q === 'object') {
    const remaining = Math.max(0, Number(q.remaining ?? 0));
    const limit = Math.max(1, Number(q.limit ?? 5));
    return {
      text: `今日剩余 ${remaining}/${limit} 次`,
      toneCls: remaining > 0 ? 'pill-emerald' : 'pill-crimson'
    };
  }
  if (state.aiAdvisor.quotaLoading) {
    return { text: '查询额度中...', toneCls: 'pill-sapphire' };
  }
  return { text: '每日免费 5 次', toneCls: 'pill-elixir' };
}

function syncAiAdvisorQuotaPill() {
  if (!state.aiAdvisor.open) return;
  const pill = document.getElementById('advisorQuotaPill');
  if (!pill) return;
  const { text, toneCls } = getAiAdvisorQuotaDisplay();
  pill.className = `pill ${toneCls} advisor-quota-pill`;
  pill.textContent = text;
}

async function refreshAiAdvisorQuota({ force = false } = {}) {
  if (!isCloudSyncConfigured() || !state.cloudSession?.accessToken) return;
  const adv = state.aiAdvisor;
  const cachedDate = String(adv.quota?.usage_date || '').trim();
  const isStaleDay = Boolean(cachedDate && cachedDate !== getTodayBeijingDateStr());
  if (!force && !isStaleDay && (adv.quota || adv.quotaLoading)) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  const myQuotaSeq = (Number(adv.quotaSeq) || 0) + 1;
  adv.quotaSeq = myQuotaSeq;
  adv.quotaLoading = true;
  syncAiAdvisorQuotaPill();
  try {
    const quota = await withCloudAuthRetry((session) => fetchAiAdvisorQuota(session));
    if (!isCurrentCloudAuth(authSeq, expectedUserId) || myQuotaSeq !== adv.quotaSeq) return;
    if (quota && typeof quota === 'object') {
      adv.quota = quota;
    }
  } catch (err) {
    // 静默拉取额度失败不打断用户打开对话窗
  } finally {
    if (isCurrentCloudAuth(authSeq, expectedUserId) && myQuotaSeq === adv.quotaSeq) {
      adv.quotaLoading = false;
      syncAiAdvisorQuotaPill();
    }
  }
}

function renderAiAdvisorModal({ scrollToBottom = false } = {}) {
  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  const adv = state.aiAdvisor;
  const isAuthed = Boolean(state.cloudSession?.accessToken);
  const previewCtx = buildVillageAdvisorContext(state.profile, getCurrentOfficialPlayer(), null);
  const hasRealProfile = Boolean(previewCtx?.hasProfile);
  const th = hasRealProfile ? toSafeInt(previewCtx.townHall || state.profile?.townHall, 1, 19, 19) : null;
  const { text: quotaText, toneCls: quotaToneCls } = getAiAdvisorQuotaDisplay();

  body.className = 'modal-panel neu-card modal-panel-wide modal-panel-advisor';

  const presetsHtml = `
    <div class="advisor-preset-chips">
      ${AI_ADVISOR_PRESETS.map(
        (p) =>
          `<button type="button" class="chip advisor-preset-chip" data-advisor-preset="${escapeHtml(p.id)}" ${adv.loading ? 'disabled' : ''}>${escapeHtml(p.label)}</button>`
      ).join('')}
    </div>
  `;

  const welcomeHtml =
    adv.messages.length === 0 && !adv.loading
      ? `<div class="neu-inset advisor-welcome-box">
           <p><strong>首领好，有什么战术或养成难题尽管问我</strong></p>
           <p>${
             hasRealProfile
               ? `军师会自动读取你导入的 TH${escapeHtml(th)} 大本、六王等级、英雄装备墙与施工队列，并结合最新传奇杯全服装备胜率大数据为你量身答疑。`
               : '军师会结合最新传奇杯全服装备胜率大数据为你答疑；在「我的村庄」导入 JSON 或一键同步后，还能针对你的大本和装备墙做专属诊断。'
           }</p>
         </div>`
      : '';

  const messagesHtml =
    adv.messages.length > 0 || adv.loading
      ? `<div class="advisor-msg-list">
           ${adv.messages
             .map((m, idx) => {
               if (m.role === 'user') {
                 return `
                   <div class="advisor-msg-row is-user">
                     <div class="advisor-bubble user-bubble">${escapeHtml(m.content)}</div>
                   </div>
                 `;
               }
               const followUps = Array.isArray(m.followUps) ? m.followUps.filter((q) => typeof q === 'string' && q.trim()) : [];
               return `
                 <div class="advisor-msg-row is-assistant">
                   <div class="neu-card-sm advisor-bubble assistant-bubble">
                     <div class="advisor-msg-html">${formatAdvisorAnswerHtml(m.content)}</div>
                     <div class="advisor-msg-foot">
                       <button type="button" class="neu-pill-btn advisor-copy-btn" data-copy-advisor-idx="${idx}">复制回答</button>
                     </div>
                     ${
                       followUps.length > 0
                         ? `<div class="advisor-followups">
                              ${followUps
                                .map(
                                  (q) =>
                                    `<button type="button" class="chip advisor-followup-chip" data-advisor-followup="${escapeHtml(q)}" ${adv.loading ? 'disabled' : ''}>${escapeHtml(q)}</button>`
                                )
                                .join('')}
                            </div>`
                         : ''
                     }
                   </div>
                 </div>
               `;
             })
             .join('')}
           ${
             adv.loading
               ? `<div class="advisor-msg-row is-assistant">
                    <div class="neu-card-sm advisor-bubble assistant-bubble">
                      <div class="advisor-typing">军师正在结合你的村庄与全服数据推演...</div>
                    </div>
                  </div>`
               : ''
           }
         </div>`
      : '';

  const errorHtml = adv.error
    ? `<div class="error-banner advisor-error-banner">${escapeHtml(adv.error)}</div>`
    : '';

  const inputBarHtml = isAuthed
    ? `<textarea id="advisorPromptInput" class="neu-inset advisor-textarea" rows="1" maxlength="600" placeholder="问配兵、装备矿石优先级、部落战打法...（回车发送，Shift+回车换行）" ${adv.loading ? 'disabled' : ''}>${escapeHtml(adv.draft)}</textarea>
       <button type="button" class="neu-btn neu-btn-elixir advisor-send-btn" id="btnSendAdvisorPrompt" ${adv.loading ? 'disabled' : ''}>${adv.loading ? '思考中' : '发送'}</button>`
    : `<div class="neu-inset advisor-auth-gate">
         <div class="advisor-auth-gate-text">登录 0 元邮箱云同步账号后，每天可免费向 AI 军师提问 5 次（防恶意刷接口保护免费额度）</div>
         <button type="button" class="neu-btn neu-btn-gold" id="btnAdvisorGoLogin">去登录 / 免费注册</button>
       </div>`;

  body.innerHTML = `
    <div class="advisor-modal-head">
      <div class="advisor-head-left" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0">
        <strong class="advisor-head-title">🧠 AI 首领军师</strong>
        <span class="pill ${quotaToneCls} advisor-quota-pill" id="advisorQuotaPill">${escapeHtml(quotaText)}</span>
      </div>
      <div class="advisor-head-actions" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex-shrink:0">
        <button type="button" class="neu-pill-btn ${adv.includeVillage && hasRealProfile ? 'active' : ''}" data-toggle-advisor-ctx title="切换是否带入当前村庄档案给 AI 军师">${!hasRealProfile ? '未导入档案' : adv.includeVillage ? `✓ 带入TH${escapeHtml(th)}档案` : '不带档案'}</button>
        ${adv.messages.length > 0 ? '<button type="button" class="neu-pill-btn" id="btnClearAdvisorChat" title="清空当前对话记录">清空</button>' : ''}
        <button type="button" class="neu-pill-btn" id="btnCloseModal" aria-label="关闭弹窗" title="关闭">×</button>
      </div>
    </div>
    <div class="advisor-chat-scroll" id="advisorChatScroll">
      ${presetsHtml}
      ${welcomeHtml}
      ${messagesHtml}
      ${errorHtml}
    </div>
    <div class="advisor-input-bar">
      ${inputBarHtml}
    </div>
  `;

  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  const scrollEl = document.getElementById('advisorChatScroll');
  if (scrollEl && scrollToBottom) {
    scrollEl.scrollTop = scrollEl.scrollHeight;
  }

  const promptEl = document.getElementById('advisorPromptInput');
  if (promptEl && promptEl.value) {
    promptEl.style.height = 'auto';
    promptEl.style.height = `${Math.min(108, Math.max(40, promptEl.scrollHeight))}px`;
  }
}

async function handleSendAdvisorQuestion({ presetId = '', question = '' } = {}) {
  const adv = state.aiAdvisor;
  const rawQuestion = typeof question === 'string' && question.trim() ? question : adv.draft;

  if (!state.cloudSession?.accessToken) {
    if (rawQuestion && rawQuestion.trim()) {
      adv.draft = rawQuestion.trim();
    }
    showToast('请先登录云端邮箱账号后免费提问');
    if (adv.open) {
      renderAiAdvisorModal({ scrollToBottom: true });
      const loginBtn = document.getElementById('btnAdvisorGoLogin');
      if (loginBtn) loginBtn.focus();
    }
    return;
  }

  if (!isCloudSyncConfigured()) {
    adv.error = '云端服务暂未配置，无法连接 AI 军师';
    if (adv.open) renderAiAdvisorModal({ scrollToBottom: true });
    return;
  }

  if (adv.loading) return;

  const checked = validateAdvisorQuestion(rawQuestion, presetId);
  if (!checked.ok) {
    adv.error = checked.error || '请输入你想咨询的问题';
    showToast(adv.error);
    if (adv.open) renderAiAdvisorModal({ scrollToBottom: true });
    return;
  }

  const history = sanitizeAdvisorHistory(adv.messages);
  const fullVillageCtx = adv.includeVillage
    ? buildVillageAdvisorContext(state.profile, getCurrentOfficialPlayer(), null)
    : null;
  const villageContext = fullVillageCtx?.hasProfile ? fullVillageCtx : null;
  const metaContext = buildGlobalMetaAdvisorContext(state.globalMeta);

  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  const reqSeq = ++adv.reqSeq;
  const userMsgIdx = adv.messages.length;
  adv.inFlightCount = (Number(adv.inFlightCount) || 0) + 1;
  const hadOverlapAtStart = adv.inFlightCount > 1;
  adv.error = '';
  adv.draft = '';
  adv.loading = true;
  adv.messages = [...adv.messages, { role: 'user', content: checked.text }];
  if (adv.open) {
    renderAiAdvisorModal({ scrollToBottom: true });
  }

  try {
    const res = await withCloudAuthRetry((session) =>
      askAiAdvisor(session, {
        preset: presetId || '',
        question: checked.text,
        history,
        villageContext,
        metaContext
      })
    );
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
    if (reqSeq !== adv.reqSeq) {
      // 旧请求滞后返回：不采用旧配额快照防止覆盖新请求余额，直接重查权威余额
      refreshAiAdvisorQuota({ force: true });
      return;
    }
    if (res?.quota && typeof res.quota === 'object') {
      adv.quotaSeq = (Number(adv.quotaSeq) || 0) + 1;
      adv.quotaLoading = false;
      adv.quota = res.quota;
      syncAiAdvisorQuotaPill();
    }
    if (hadOverlapAtStart || (Number(adv.inFlightCount) || 0) > 1) {
      // 存在清空后的并发重叠请求：再向服务端校准一次最终权威余额
      refreshAiAdvisorQuota({ force: true });
    }
    const answerText = String(res?.answer || '').trim() || '军师暂时没有返回有效内容，请换个方式再问一次。';
    adv.messages = [
      ...adv.messages,
      {
        role: 'assistant',
        content: answerText,
        followUps: Array.isArray(res?.followUps) ? res.followUps : [],
        model: res?.model || ''
      }
    ];
  } catch (err) {
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
    if (reqSeq !== adv.reqSeq) {
      refreshAiAdvisorQuota({ force: true });
      return;
    }
    if (err?.quota && typeof err.quota === 'object') {
      adv.quotaSeq = (Number(adv.quotaSeq) || 0) + 1;
      adv.quotaLoading = false;
      adv.quota = err.quota;
      syncAiAdvisorQuotaPill();
    }
    const shouldForceRefreshQuota =
      hadOverlapAtStart ||
      (Number(adv.inFlightCount) || 0) > 1 ||
      err?.code === 'timeout' ||
      (Number(err?.status) >= 500 && err?.refunded !== true);
    if (shouldForceRefreshQuota) {
      refreshAiAdvisorQuota({ force: true });
    }
    // 标记失败消息并恢复草稿，避免失败问题污染下一轮对话历史且便于直接重试
    if (adv.messages[userMsgIdx] && adv.messages[userMsgIdx].role === 'user') {
      adv.messages = adv.messages.map((m, idx) =>
        idx === userMsgIdx ? { ...m, failed: true } : m
      );
    }
    if (!adv.draft) {
      adv.draft = checked.text;
    }
    adv.error = err?.message || 'AI 军师暂时开小差了，请稍后重试';
    showToast(adv.error);
  } finally {
    adv.inFlightCount = Math.max(0, (Number(adv.inFlightCount) || 0) - 1);
    if (reqSeq === adv.reqSeq && isCurrentCloudAuth(authSeq, expectedUserId)) {
      adv.loading = false;
      if (adv.open) {
        renderAiAdvisorModal({ scrollToBottom: true });
      }
    }
  }
}

function openAiAdvisorModal({ presetId = '' } = {}) {
  state.openArmyModalId = null;
  state.aiAdvisor.open = true;
  state.aiAdvisor.error = '';
  renderAiAdvisorModal({ scrollToBottom: true });

  const cachedDate = String(state.aiAdvisor.quota?.usage_date || '').trim();
  const isStaleDay = Boolean(cachedDate && cachedDate !== getTodayBeijingDateStr());
  if (state.cloudSession?.accessToken && (!state.aiAdvisor.quota || isStaleDay)) {
    refreshAiAdvisorQuota({ force: isStaleDay });
  }

  if (presetId) {
    const preset = AI_ADVISOR_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      if (state.cloudSession?.accessToken) {
        handleSendAdvisorQuestion({ presetId: preset.id, question: preset.prompt });
      } else {
        state.aiAdvisor.draft = preset.prompt || '';
        showToast('请先登录云端邮箱账号后免费提问');
        renderAiAdvisorModal({ scrollToBottom: true });
      }
    }
  }
}

function closePreviewModal() {
  state.openArmyModalId = null;
  state.aiAdvisor.open = false;
  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  modal.classList.add('hidden');
  body.classList.remove('modal-panel-wide', 'modal-panel-army', 'modal-panel-poster', 'modal-panel-news', 'modal-panel-advisor');
  document.body.style.overflow = '';
}

function renderCurrentView() {
  if (state.activeTab === 'vault') {
    state.activeTab = 'village';
    state.villageSubTab = 'vault';
  }
  renderChrome();
  const root = document.getElementById('viewRoot');
  switch (state.activeTab) {
    case 'layouts':
      root.innerHTML = renderLayoutsView();
      break;
    case 'armies':
      root.innerHTML = renderArmiesView();
      break;
    case 'calculator':
      root.innerHTML = renderCalculatorView();
      break;
    case 'clan':
      root.innerHTML = renderClanView();
      break;
    case 'village':
      root.innerHTML = renderVillageView();
      break;
    default:
      root.innerHTML = renderLayoutsView();
  }
}

/* ==================== 部落情报异步操作函数 ==================== */

function recomputeSpyResultsWithBlacklist() {
  if (!Array.isArray(state.intel.spyResults) || state.intel.spyResults.length === 0) return;
  const allyDir = state.allianceLive?.memberDirectory || null;
  const mergedBl = getMergedBlacklist();
  const recomputed = state.intel.spyResults.map((r) =>
    analyzeSpyRisk({
      playerTag: r.playerTag,
      playerHistory: state.intel.spyRawHistories[r.playerTag] || [],
      enemyClanTag: state.enemyClanTag,
      ownClanTag: state.clanTag,
      enemyMemberTags: state.intel.spyEnemyMemberTags,
      blacklist: mergedBl,
      allianceDirectory: allyDir
    })
  );
  const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  recomputed.sort((a, b) => (order[a.riskLevel] ?? 3) - (order[b.riskLevel] ?? 3) || b.score - a.score);
  state.intel.spyResults = recomputed;
}

function addBlacklistEntry({ tag, name = '', category = BLACKLIST_CATEGORIES[0], reason = '' }) {
  const norm = normalizeTag(tag);
  if (!norm) {
    showToast('请输入有效的玩家标签（如 #QCLJJRU08）');
    return false;
  }
  const existing = state.blacklist.find((b) => normalizeTag(b.tag) === norm);
  if (existing) {
    showToast(`${norm} 已在黑名单中`);
    return false;
  }
  state.blacklist.unshift({
    id: `bl_${Date.now()}_${norm.slice(1)}`,
    tag: norm,
    name: String(name || '').trim() || norm,
    category: BLACKLIST_CATEGORIES.includes(category) ? category : BLACKLIST_CATEGORIES[0],
    reason: String(reason || '').trim(),
    addedAt: new Date().toISOString().slice(0, 10)
  });
  // 若已有查间谍结果，立即用新黑名单重算风险并重排
  recomputeSpyResultsWithBlacklist();
  persistState();
  showToast(`已将 ${norm} 加入黑名单`);
  return true;
}

function removeBlacklistByTag(tag) {
  const norm = normalizeTag(tag);
  if (!norm) return false;
  const before = state.blacklist.length;
  state.blacklist = state.blacklist.filter((b) => normalizeTag(b.tag) !== norm);
  if (state.blacklist.length === before) return false;
  recomputeSpyResultsWithBlacklist();
  persistState();
  showToast(`已将 ${norm} 移出黑名单`);
  return true;
}

async function handleAutoDetectOpponent() {
  const ownTag = normalizeTag(state.clanTag);
  if (!ownTag) {
    showToast('请先填写自家部落标签（如 #2RUUUJ8JJ）');
    return;
  }
  switchActiveClan(ownTag, { persist: true });
  const reqSeq = ++state.intel.autoEnemyReqSeq;
  state.intel.spyDetecting = true;
  state.intel.spyError = '';
  renderCurrentView();

  try {
    const basic = await fetchCurrentWarBasic(ownTag);
    if (reqSeq !== state.intel.autoEnemyReqSeq) return;
    let oppTag = '';
    if (basic && basic.clan && basic.opponent) {
      const cTag = normalizeTag(basic.clan.tag);
      const oTag = normalizeTag(basic.opponent.tag);
      oppTag = cTag === ownTag ? oTag : cTag;
    }
    if (!oppTag) {
      // 兜底：取最近一场部落战的对手
      const prev = await fetchPreviousWars(ownTag, 1);
      if (reqSeq !== state.intel.autoEnemyReqSeq) return;
      const latest = prev?.items?.[0];
      if (latest) {
        const cTag = normalizeTag(latest.clan?.tag);
        const oTag = normalizeTag(latest.opponent?.tag);
        oppTag = cTag === ownTag ? oTag : cTag;
      }
    }
    if (reqSeq !== state.intel.autoEnemyReqSeq) return;
    if (oppTag) {
      state.enemyClanTag = oppTag;
      persistState();
      showToast(`已检测到对手部落：${oppTag}`);
    } else {
      showToast('当前未检测到进行中的部落战对手，可手动填写对手标签');
    }
  } catch (err) {
    if (reqSeq !== state.intel.autoEnemyReqSeq) return;
    state.intel.spyError = err.message || '自动检测对手失败';
  } finally {
    if (reqSeq !== state.intel.autoEnemyReqSeq) return;
    state.intel.spyDetecting = false;
    renderCurrentView();
  }
}

function resolvePlayerTagOrAllyNameDetailed(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return { tag: '', ambiguous: false, count: 0, query: '' };
  if (s.startsWith('#')) {
    return { tag: normalizeTag(s), ambiguous: false, count: 1, query: s };
  }
  const norm = normalizeTag(s);
  if (/^[0-9A-Za-z]{4,}$/.test(s) && norm && state.allianceLive?.memberDirectory?.[norm]) {
    return { tag: norm, ambiguous: false, count: 1, query: s };
  }
  if (state.allianceLive?.clans) {
    const res = searchAllianceMembers(state.allianceLive, s, { limit: 6 });
    const total = Number(res?.total ?? res?.matches?.length ?? 0);
    if (total === 1 && res?.matches?.[0]?.tag) {
      return { tag: normalizeTag(res.matches[0].tag), ambiguous: false, count: 1, query: s };
    }
    if (total >= 2) {
      return { tag: '', ambiguous: true, count: total, query: s };
    }
  }
  if (/^[0-9A-Za-z]{4,}$/.test(s)) {
    return { tag: norm, ambiguous: false, count: 1, query: s };
  }
  return { tag: '', ambiguous: false, count: 0, query: s };
}

async function handleRunSpyCheck() {
  const raw = state.intel.spyPlayerInput.trim();
  const lines = raw
    .split(/[\r\n,，;；]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tokens = [];
  for (const trimmed of lines) {
    if (trimmed.startsWith('#')) {
      for (const part of trimmed.split(/\s+/)) {
        const t = normalizeTag(part);
        if (t) tokens.push(t);
      }
      continue;
    }
    const lineRes = resolvePlayerTagOrAllyNameDetailed(trimmed);
    if (lineRes.ambiguous) {
      state.intel.spyAmbiguousToken = lineRes.query;
      const slot = document.getElementById('spySuggestSlot');
      if (slot) slot.innerHTML = renderAuditAllySuggestHtml('spy', lineRes.query);
      showToast(`匹配到 ${lineRes.count} 位成员，请从下方候选列表点选具体账号`);
      return;
    }
    if (lineRes.tag) {
      tokens.push(lineRes.tag);
      continue;
    }
    if (/\s/.test(trimmed)) {
      for (const part of trimmed.split(/\s+/)) {
        const partRes = resolvePlayerTagOrAllyNameDetailed(part);
        if (partRes.ambiguous) {
          state.intel.spyAmbiguousToken = partRes.query;
          const slot = document.getElementById('spySuggestSlot');
          if (slot) slot.innerHTML = renderAuditAllySuggestHtml('spy', partRes.query);
          showToast(`匹配到 ${partRes.count} 位成员，请从下方候选列表点选具体账号`);
          return;
        }
        if (partRes.tag) tokens.push(partRes.tag);
      }
    }
  }
  state.intel.spyAmbiguousToken = '';
  const uniqueTags = [...new Set(tokens)];

  if (uniqueTags.length === 0) {
    showToast('请至少输入一个待查玩家标签（如 #QCLJJRU08）');
    return;
  }

  const reqSeq = ++state.intel.spyReqSeq;
  const ownTag = normalizeTag(state.clanTag) || state.clanTag.trim();
  const enemyTag = normalizeTag(state.enemyClanTag) || state.enemyClanTag.trim();
  state.clanTag = ownTag;
  state.enemyClanTag = enemyTag;
  state.intel.spyLoading = true;
  state.intel.spyError = '';
  persistState();
  renderCurrentView();

  try {
    let enemyMemberTags = [];
    if (enemyTag) {
      // 优先拉取真实当前敌方在部成员列表（member-joins）
      try {
        const memberJoins = await fetchClanMemberJoins(enemyTag);
        if (reqSeq !== state.intel.spyReqSeq) return;
        const liveMembers = (memberJoins?.items || [])
          .map((item) => normalizeTag(item?.playerTag || item?.tag || item?.player_tag || ''))
          .filter(Boolean);
        enemyMemberTags = [...new Set(liveMembers)];
      } catch (err) {
        if (reqSeq !== state.intel.spyReqSeq) return;
        // 忽略，下方自动回退到 join-leave
      }

      // 若 member-joins 返回空，再回退 join-leave：按时间正序对每个玩家只保留最后一条事件，仅最后一条为 join 时纳入参考名单
      if (enemyMemberTags.length === 0) {
        try {
          const clanJl = await fetchClanJoinLeave(enemyTag, 80);
          if (reqSeq !== state.intel.spyReqSeq) return;
          const events = (clanJl?.items || [])
            .map((ev, idx) => {
              const pTag = normalizeTag(ev?.tag || ev?.playerTag || ev?.player_tag || '');
              const type = String(ev?.type || '').trim().toLowerCase();
              const parsedDate = parseCoCTime(ev?.time);
              const ts = parsedDate ? parsedDate.getTime() : 0;
              return { pTag, type, ts, idx };
            })
            .filter((ev) => ev.pTag && (ev.type === 'join' || ev.type === 'leave'));

          // 按时间正序排列（最老在前、最新在后）
          events.sort((a, b) => a.ts - b.ts || a.idx - b.idx);
          const lastEventByTag = new Map();
          for (const ev of events) {
            lastEventByTag.set(ev.pTag, ev.type);
          }
          enemyMemberTags = [...lastEventByTag.entries()]
            .filter(([, type]) => type === 'join')
            .map(([pTag]) => pTag);
        } catch (err) {
          if (reqSeq !== state.intel.spyReqSeq) return;
          // 敌方记录可选，失败不阻断主流程
        }
      }
    }
    if (reqSeq !== state.intel.spyReqSeq) return;
    state.intel.spyEnemyMemberTags = enemyMemberTags;

    const allyDir = state.allianceLive?.memberDirectory || null;
    const mergedBl = getMergedBlacklist();
    const rawHistoriesBatch = {};
    const settled = await Promise.all(
      uniqueTags.map(async (tag) => {
        const histRes = await fetchPlayerJoinLeave(tag, 80);
        const items = histRes?.items || [];
        rawHistoriesBatch[tag] = items;
        return analyzeSpyRisk({
          playerTag: tag,
          playerHistory: items,
          enemyClanTag: enemyTag,
          ownClanTag: ownTag,
          enemyMemberTags,
          blacklist: mergedBl,
          allianceDirectory: allyDir
        });
      })
    );
    if (reqSeq !== state.intel.spyReqSeq) return;

    Object.assign(state.intel.spyRawHistories, rawHistoriesBatch);
    const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    settled.sort((a, b) => (order[a.riskLevel] ?? 3) - (order[b.riskLevel] ?? 3) || b.score - a.score);
    state.intel.spyResults = settled;
    showToast(`已完成 ${settled.length} 位玩家间谍风险排查`);
  } catch (err) {
    if (reqSeq !== state.intel.spyReqSeq) return;
    state.intel.spyError = err.message || '查间谍请求失败，请检查网络或标签格式';
  } finally {
    if (reqSeq !== state.intel.spyReqSeq) return;
    state.intel.spyLoading = false;
    renderCurrentView();
  }
}

async function handleFetchClanWar() {
  const tag = normalizeTag(state.intel.warSearchTag || state.clanTag);
  if (!tag) {
    showToast('请输入有效的部落标签（如 #2RUUUJ8JJ）');
    return;
  }
  const warReqSeq = ++state.intel.warReqSeq;
  const cwlReqSeq = ++state.intel.cwlArchiveReqSeq;
  const existingReportTag = normalizeTag(state.intel.warReport?.clanTag || state.intel.warOwnerTag);
  if (existingReportTag && existingReportTag !== tag) {
    state.intel.warRawList = [];
    state.intel.warReport = null;
    state.intel.warSummary = null;
    state.intel.warCurrent = null;
    state.intel.cwlSeasons = [];
    state.intel.cwlGroup = null;
    state.intel.cwlBonus = null;
    state.intel.cwlArchive = null;
    state.intel.cwlArchiveSeason = '';
    state.intel.cwlSelectedSeason = '';
    state.intel.cwlArchiveAnalysis = null;
    state.intel.cwlArchiveError = '';
  }
  state.intel.warSearchTag = tag;
  state.intel.warOwnerTag = tag;
  if (!state.clanTag) {
    state.clanTag = tag;
    state.villageClanTagDraft = tag;
  }
  state.intel.warLoading = true;
  state.intel.warError = '';
  state.intel.cwlArchiveLoading = false;
  persistState();
  renderCurrentView();

  try {
    const [warsRes, seasonsRes, groupRes, joinsRes, recordsRes] = await Promise.allSettled([
      fetchPreviousWars(tag, 60),
      fetchCwlSeasons(tag),
      fetchCwlGroup(tag),
      fetchClanMemberJoins(tag),
      fetchClanRecords(tag)
    ]);

    if (warReqSeq !== state.intel.warReqSeq || cwlReqSeq !== state.intel.cwlArchiveReqSeq) {
      return;
    }

    if (warsRes.status === 'rejected' && seasonsRes.status === 'rejected') {
      throw warsRes.reason || new Error('拉取部落战数据失败');
    }

    const wars = warsRes.status === 'fulfilled' ? warsRes.value?.items || [] : [];
    const seasons = seasonsRes.status === 'fulfilled' ? seasonsRes.value?.items || [] : [];
    const group = groupRes.status === 'fulfilled' ? groupRes.value : null;
    const memberJoins = joinsRes.status === 'fulfilled' ? joinsRes.value : { clanTag: tag, items: [] };
    const records = recordsRes.status === 'fulfilled' ? recordsRes.value : null;

    const report = buildClanWarReport({
      wars,
      ownClanTag: tag,
      memberJoins,
      records,
      cwlSeasons: seasons
    });

    state.intel.warRawList = wars;
    state.intel.warReport = report;
    state.intel.cwlSeasons = seasons;
    state.intel.cwlGroup = group;
    state.intel.warShowAllCards = false;
    state.intel.cwlArchiveError = '';
    state.intel.cwlArchiveAnalysis = null;
    state.intel.warMode =
      report.regular.warCount === 0 && report.cwl.warCount > 0 ? 'cwl' : 'regular';
    state.intel.warSummary =
      state.intel.warMode === 'cwl' ? report.cwl : report.regular;
    if (!report.hasLiveRoster) {
      state.intel.warOnlyInClan = false;
    }

    // 同步加载最新一届 CWL 8 部落小组赛档案（实时 group 优先，其次最新历史赛季）
    const sortedSeasons = [...seasons]
      .filter((s) => s && s.season)
      .sort((a, b) => String(b.season).localeCompare(String(a.season)));
    const latestSeasonObj = sortedSeasons[0] || null;
    if (hasLiveCwlArchiveData(group)) {
      const liveSeasonKey = String(group.season || latestSeasonObj?.season || '');
      state.intel.cwlSelectedSeason = liveSeasonKey;
      state.intel.cwlArchiveSeason = liveSeasonKey;
      state.intel.cwlArchive = group;
      state.intel.cwlArchiveCache[`${tag}::${liveSeasonKey}`] = group;
      state.intel.cwlArchiveAnalysis = analyzeCwlGroupArchive(group, tag, latestSeasonObj);
    } else if (latestSeasonObj?.season) {
      const seasonStr = String(latestSeasonObj.season);
      state.intel.cwlSelectedSeason = seasonStr;
      state.intel.cwlArchiveSeason = seasonStr;
      try {
        const cacheKey = `${tag}::${seasonStr}`;
        const archive =
          state.intel.cwlArchiveCache[cacheKey] ||
          (await fetchCwlSeasonArchive(tag, seasonStr));
        if (archive) {
          state.intel.cwlArchiveCache[cacheKey] = archive;
        }
        if (
          warReqSeq === state.intel.warReqSeq &&
          cwlReqSeq === state.intel.cwlArchiveReqSeq &&
          state.intel.cwlSelectedSeason === seasonStr
        ) {
          if (archive) {
            state.intel.cwlArchive = archive;
            state.intel.cwlArchiveAnalysis = analyzeCwlGroupArchive(archive, tag, latestSeasonObj);
          }
        }
      } catch (err) {
        if (
          warReqSeq === state.intel.warReqSeq &&
          cwlReqSeq === state.intel.cwlArchiveReqSeq &&
          state.intel.cwlSelectedSeason === seasonStr
        ) {
          state.intel.cwlArchiveError = err.message || '拉取 CWL 小组赛档案失败';
        }
      }
    } else {
      state.intel.cwlSelectedSeason = '';
      state.intel.cwlArchiveSeason = '';
      state.intel.cwlArchive = null;
    }

    if (warReqSeq !== state.intel.warReqSeq || cwlReqSeq !== state.intel.cwlArchiveReqSeq) {
      return;
    }

    if (wars.length === 0 && seasons.length === 0) {
      state.intel.warError = '未查询到公开的部落战或联赛记录（请确认部落标签正确且日志已公开）';
    } else {
      showToast(
        `已生成报表：普通战 ${report.regular.warCount} 场 · CWL 联赛 ${report.cwl.warCount} 轮`
      );
    }
  } catch (err) {
    if (warReqSeq === state.intel.warReqSeq) {
      state.intel.warError = err.message || '拉取部落战数据失败';
    }
  } finally {
    if (warReqSeq === state.intel.warReqSeq) {
      state.intel.warLoading = false;
      renderCurrentView();
    }
  }
}

async function handleSelectCwlSeason(seasonStr) {
  const tag = normalizeTag(state.intel.warReport?.clanTag || state.intel.warSearchTag || state.clanTag);
  const seasonKey = String(seasonStr || '').trim();
  if (!tag || !seasonKey) return;

  const reqSeq = ++state.intel.cwlArchiveReqSeq;
  state.intel.cwlSelectedSeason = seasonKey;
  state.intel.cwlArchiveError = '';
  const seasonMeta =
    (state.intel.cwlSeasons || []).find((s) => String(s.season) === seasonKey) || null;
  const cacheKey = `${tag}::${seasonKey}`;

  if (hasLiveCwlArchiveData(state.intel.cwlGroup) && String(state.intel.cwlGroup.season || '') === seasonKey) {
    state.intel.cwlArchiveLoading = false;
    state.intel.cwlArchiveAnalysis = analyzeCwlGroupArchive(state.intel.cwlGroup, tag, seasonMeta);
    renderCurrentView();
    return;
  }

  if (state.intel.cwlArchiveCache[cacheKey]) {
    state.intel.cwlArchiveLoading = false;
    state.intel.cwlArchiveAnalysis = analyzeCwlGroupArchive(
      state.intel.cwlArchiveCache[cacheKey],
      tag,
      seasonMeta
    );
    renderCurrentView();
    return;
  }

  state.intel.cwlArchiveLoading = true;
  renderCurrentView();
  try {
    const archive = await fetchCwlSeasonArchive(tag, seasonKey);
    if (archive) {
      state.intel.cwlArchiveCache[cacheKey] = archive;
    }
    if (reqSeq !== state.intel.cwlArchiveReqSeq || state.intel.cwlSelectedSeason !== seasonKey) {
      return;
    }
    if (archive) {
      state.intel.cwlArchiveAnalysis = analyzeCwlGroupArchive(archive, tag, seasonMeta);
    } else {
      state.intel.cwlArchiveAnalysis = null;
      state.intel.cwlArchiveError = `未找到 ${seasonKey} 赛季的 CWL 详细小组赛档案`;
    }
  } catch (err) {
    if (reqSeq !== state.intel.cwlArchiveReqSeq || state.intel.cwlSelectedSeason !== seasonKey) {
      return;
    }
    state.intel.cwlArchiveAnalysis = null;
    state.intel.cwlArchiveError = err.message || '拉取历史 CWL 赛季档案失败';
  } finally {
    if (reqSeq === state.intel.cwlArchiveReqSeq && state.intel.cwlSelectedSeason === seasonKey) {
      state.intel.cwlArchiveLoading = false;
      renderCurrentView();
    }
  }
}

async function handleRunLegendCheck(overrideTag = '') {
  const rawInput = overrideTag || state.intel.legendInput;
  const resolved = resolvePlayerTagOrAllyNameDetailed(rawInput);
  if (resolved.ambiguous) {
    const slot = document.getElementById('legendSuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('legend', state.intel.legendInput);
    showToast(`匹配到 ${resolved.count} 位成员，请从下方候选列表点选具体账号`);
    return;
  }
  const tag = resolved.tag;
  if (!tag) {
    showToast('请输入有效的传奇玩家 #标签 或 13 盟昵称');
    return;
  }
  const reqSeq = ++state.intel.legendReqSeq;
  state.intel.legendTag = tag;
  state.intel.legendInput = tag;
  state.intel.legendProfile = null;
  state.intel.legendLoading = true;
  state.intel.legendError = '';
  renderCurrentView();

  try {
    const [seasonRes, seriesRes, historyRes] = await Promise.allSettled([
      fetchPlayerLegendSeason(tag),
      fetchPlayerLegendSeries(tag),
      fetchPlayerLegendHistory(tag)
    ]);

    if (reqSeq !== state.intel.legendReqSeq) return;

    if (
      seasonRes.status === 'rejected' &&
      seriesRes.status === 'rejected' &&
      historyRes.status === 'rejected'
    ) {
      throw seasonRes.reason || seriesRes.reason || new Error('拉取传奇杯数据失败');
    }

    const seasonData = seasonRes.status === 'fulfilled' ? seasonRes.value : null;
    const seriesData = seriesRes.status === 'fulfilled' ? seriesRes.value : null;
    const historyData = historyRes.status === 'fulfilled' ? historyRes.value : null;

    const prof = analyzePlayerLegend({
      playerTag: tag,
      seasonData,
      seriesData,
      historyData
    });
    state.intel.legendProfile = prof;
    showToast(
      prof.hasLegendData
        ? `已载入 ${prof.playerName || tag} 的 ${prof.activeDaysCount} 天传奇杯日报`
        : `${prof.playerName || tag} 近期暂无传奇杯活跃日`
    );
  } catch (err) {
    if (reqSeq !== state.intel.legendReqSeq) return;
    state.intel.legendProfile = null;
    state.intel.legendError = err.message || '查询传奇杯数据失败，请稍后重试';
  } finally {
    if (reqSeq === state.intel.legendReqSeq) {
      state.intel.legendLoading = false;
      renderCurrentView();
    }
  }
}

async function handleRunRecruitCheck() {
  const resolved = resolvePlayerTagOrAllyNameDetailed(state.intel.recruitInput);
  if (resolved.ambiguous) {
    const slot = document.getElementById('recruitSuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('recruit', state.intel.recruitInput);
    showToast(`匹配到 ${resolved.count} 位成员，请从下方候选列表点选具体账号`);
    return;
  }
  const tag = resolved.tag;
  if (!tag) {
    showToast('请输入有效的玩家 #标签 或 13 盟昵称');
    return;
  }
  const reqSeq = ++state.intel.recruitReqSeq;
  state.intel.recruitTag = tag;
  state.intel.recruitInput = tag;
  state.intel.recruitProfile = null;
  state.intel.recruitLoading = true;
  state.intel.recruitError = '';
  renderCurrentView();

  try {
    const [hitsRes, jlRes] = await Promise.all([
      fetchPlayerWarHits(tag, 40),
      fetchPlayerJoinLeave(tag, 80)
    ]);
    if (reqSeq !== state.intel.recruitReqSeq) return;
    const analyzed = analyzePlayerWarProfile(hitsRes?.items || [], jlRes?.items || []);
    state.intel.recruitProfile = { ...analyzed, playerTag: tag };
    showToast(`已完成 ${analyzed.playerName || tag} 战力背调`);
  } catch (err) {
    if (reqSeq !== state.intel.recruitReqSeq) return;
    state.intel.recruitProfile = null;
    state.intel.recruitError = err.message || '玩家背调失败，请检查网络后重试';
  } finally {
    if (reqSeq === state.intel.recruitReqSeq) {
      state.intel.recruitLoading = false;
      renderCurrentView();
    }
  }
}

async function getLatestWarForClan() {
  const tag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  if (!tag) {
    throw new Error('请先在「查间谍」或「部落战」输入自家部落标签');
  }
  const cachedTag = normalizeTag(state.intel.warReport?.clanTag || state.intel.warSummary?.clanTag);
  if (state.intel.warRawList.length > 0 && cachedTag === tag) {
    const regularWar = state.intel.warRawList.find((w) => !isCwlWar(w));
    return { war: regularWar || state.intel.warRawList[0], tag };
  }
  const prev = await fetchPreviousWars(tag, 5);
  const items = prev?.items || [];
  const war = items.find((w) => !isCwlWar(w)) || items[0];
  if (!war) {
    throw new Error(`未查询到 ${tag} 的最近一场部落战成员名单`);
  }
  return { war, tag };
}

async function handleImportWarPlanFromWar() {
  const reqSeq = ++state.intel.warPlanReqSeq;
  const targetClanTag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  state.intel.warPlanImporting = true;
  renderCurrentView();
  try {
    const { war, tag } = await getLatestWarForClan();
    if (reqSeq !== state.intel.warPlanReqSeq) return;
    if (targetClanTag && normalizeTag(state.clanTag || state.intel.warSearchTag) !== targetClanTag) return;
    const imported = buildWarPlanFromWar(war, tag);
    if (imported.length === 0) {
      throw new Error('最新部落战中未提取到自家成员位号');
    }
    state.warPlans = imported;
    markActiveWarPlanDirty();
    persistState();
    showToast(`已从最新部落战导入 ${imported.length} 个参战位号`);
  } catch (err) {
    if (reqSeq !== state.intel.warPlanReqSeq) return;
    showToast(err.message || '导入排兵失败');
  } finally {
    if (reqSeq !== state.intel.warPlanReqSeq) return;
    state.intel.warPlanImporting = false;
    renderCurrentView();
  }
}

async function handleFetchClanDonationSummary() {
  const tag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  if (!tag) {
    showToast('请先填写自家部落标签');
    return;
  }
  const reqSeq = ++state.intel.donSummaryReqSeq;
  state.intel.donSummaryLoading = true;
  state.intel.donSummaryError = '';
  renderCurrentView();
  try {
    const summary = await fetchClanDonationsSummary(tag);
    if (reqSeq !== state.intel.donSummaryReqSeq) return;
    state.intel.donSummary = summary;
    if (!summary) {
      state.intel.donSummaryError = '未查询到该部落的本月捐兵概况';
    } else {
      showToast('已更新部落本月捐兵概况');
    }
  } catch (err) {
    if (reqSeq !== state.intel.donSummaryReqSeq) return;
    state.intel.donSummaryError = err.message || '拉取捐兵概况失败';
  } finally {
    if (reqSeq !== state.intel.donSummaryReqSeq) return;
    state.intel.donSummaryLoading = false;
    renderCurrentView();
  }
}

async function handleImportDonationsFromWar() {
  const reqSeq = ++state.intel.donationImportReqSeq;
  const targetClanTag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  state.intel.donImportingWar = true;
  renderCurrentView();
  try {
    const { war, tag } = await getLatestWarForClan();
    if (reqSeq !== state.intel.donationImportReqSeq) return;
    if (targetClanTag && normalizeTag(state.clanTag || state.intel.warSearchTag) !== targetClanTag) return;
    const plans = buildWarPlanFromWar(war, tag);
    if (plans.length === 0) {
      throw new Error('未在最新部落战中提取到成员');
    }
    const existingByTag = new Map();
    for (const r of state.donationRecords) {
      const norm = normalizeTag(r.tag);
      if (norm) existingByTag.set(norm, r);
    }
    const baseTs = Date.now();
    const seenTags = new Set();
    const nextRecords = [];
    for (const m of plans) {
      const norm = normalizeTag(m.memberTag || '');
      if (norm && seenTags.has(norm)) continue;
      if (norm) seenTags.add(norm);
      const prev = norm ? existingByTag.get(norm) : null;
      nextRecords.push({
        id: prev?.id || `don_${baseTs}_${nextRecords.length}_${m.pos}`,
        tag: norm,
        name: m.memberName,
        donated: prev ? prev.donated : 0,
        received: prev ? prev.received : 0,
        note: prev ? prev.note : ''
      });
    }
    state.donationRecords = nextRecords;
    persistState();
    showToast(`已载入当前部落 ${nextRecords.length} 位成员到自定义台账`);
  } catch (err) {
    if (reqSeq !== state.intel.donationImportReqSeq) return;
    showToast(err.message || '载入成员失败');
  } finally {
    if (reqSeq !== state.intel.donationImportReqSeq) return;
    state.intel.donImportingWar = false;
    renderCurrentView();
  }
}

function applyOfficialPlayerSync(rawTag) {
  const playersMap = state.alliancePlayers?.players;
  if (!playersMap || typeof playersMap !== 'object') {
    showToast('官方成员档案尚未就绪');
    return;
  }
  const normTag = normalizeTag(rawTag);
  const apiPlayer =
    (normTag && playersMap[normTag]) ||
    Object.values(playersMap).find((p) => normalizeTag(p?.tag) === normTag) ||
    null;
  if (!apiPlayer) {
    showToast('未找到该玩家档案，请从匹配列表中选择');
    return;
  }
  try {
    const prevTag = normalizeTag(state.profile.tag);
    const parsed = parseOfficialPlayerToVillage(apiPlayer, state.profile);
    const nextTag = normalizeTag(parsed.tag || normTag);
    const isSwitch = Boolean(parsed.isAccountSwitch || (prevTag && nextTag && prevTag !== nextTag));
    const nextStage =
      isSwitch && VALID_STAGES.has(parsed.suggestedStage)
        ? parsed.suggestedStage
        : state.profile.stage;

    state.profile = sanitizeProfilePayload(
      {
        ...state.profile,
        tag: nextTag,
        name: parsed.name || apiPlayer.name || '',
        clanName: apiPlayer.clanName || '',
        townHall: parsed.townHall || state.profile.townHall,
        stage: nextStage,
        importedAt: isSwitch ? 0 : state.profile.importedAt,
        updatedAt: Date.now(),
        warStars: toSafeInt(apiPlayer.warStars, 0, 1000000, 0),
        bestTrophies: toSafeInt(apiPlayer.bestTrophies || apiPlayer.trophies, 0, 20000, 0),
        spellLevels: parsed.spellLevels || null,
        progressStats: parsed.progressStats !== undefined ? parsed.progressStats : (isSwitch ? null : state.profile.progressStats),
        missingItems: Array.isArray(parsed.missingItems) ? parsed.missingItems : state.profile.missingItems,
        missingDefenses: Array.isArray(parsed.missingDefenses)
          ? parsed.missingDefenses
          : state.profile.missingDefenses,
        heroes: Array.isArray(parsed.heroes) ? parsed.heroes : state.profile.heroes,
        activeUpgrades: Array.isArray(parsed.activeUpgrades)
          ? parsed.activeUpgrades
          : state.profile.activeUpgrades,
        readyEpics: Array.isArray(parsed.readyEpics) ? parsed.readyEpics : state.profile.readyEpics,
        lowLevelEpics: Array.isArray(parsed.lowLevelEpics) ? parsed.lowLevelEpics : state.profile.lowLevelEpics,
        underleveledDefenses: Array.isArray(parsed.underleveledDefenses)
          ? parsed.underleveledDefenses
          : state.profile.underleveledDefenses,
        unknownNewEquipments: Array.isArray(parsed.unknownNewEquipments)
          ? parsed.unknownNewEquipments
          : [],
        source: 'official_api'
      },
      state.profile
    );
    state.parsedVillage = buildParsedVillageSnapshot(state.profile);
    recordGrowthSnapshotForCurrentProfile(apiPlayer);
    if (apiPlayer.clanTag && !state.clanTag) {
      const cTag = normalizeTag(apiPlayer.clanTag);
      if (cTag) {
        switchActiveClan(cTag, { persist: false });
      }
    }
    if (state.layouts.some((l) => l.village === 'home' && Number(l.townHall) === state.profile.townHall)) {
      state.layoutFilter.village = 'home';
      state.layoutFilter.townHall = state.profile.townHall;
    }
    let resetUnlockedSpell = false;
    const lightningLv = parsed.spellLevels?.lightning;
    if (lightningLv) {
      state.calc.lightningLevel = lightningLv;
      state.equipCalc.lightningLevel = lightningLv;
    } else if (lightningLv === null && isSwitch) {
      state.calc.lightningLevel = 1;
      state.equipCalc.lightningLevel = 1;
      resetUnlockedSpell = true;
    }
    const earthquakeLv = parsed.spellLevels?.earthquake;
    if (earthquakeLv) {
      state.calc.earthquakeLevel = earthquakeLv;
      state.equipCalc.eqLevel = earthquakeLv;
    } else if (earthquakeLv === null && isSwitch) {
      state.calc.earthquakeLevel = 1;
      state.equipCalc.eqLevel = 1;
      resetUnlockedSpell = true;
    }
    state.officialSyncQuery = '';
    state.honors.quickSyncQuery = '';
    persistState();
    renderCurrentView();
    maybeAutoRefreshHonorsHighlights();
    showToast(
      `已同步 ${parsed.name || apiPlayer.name || nextTag}（TH${state.profile.townHall}）：${state.profile.readyEpics.length}件成型史诗，全站筛选已更新${resetUnlockedSpell ? '（未解锁法术已重置）' : ''}`
    );
  } catch (err) {
    showToast(err.message || '同步官方数据失败');
  }
}

/* ==================== 13 盟云端协同与留存交互处理器 ==================== */

function getCurrentReporterMeta() {
  const email = state.cloudSession?.user?.email || '';
  const name =
    String(
      state.profile.name ||
        state.allianceShared.adminRole?.record?.nickname ||
        (email ? email.split('@')[0] : '') ||
        '管理层'
    ).trim();
  const clan = String(state.profile.clanName || '').trim();
  return { name, clan };
}

async function handlePublishAllianceBlacklistEntry({ tag, name = '', category = BLACKLIST_CATEGORIES[0], reason = '' }, pushId = '') {
  if (!state.allianceShared.adminRole?.isAdmin || !state.cloudSession?.accessToken) {
    showToast('仅 13 盟授权管理员可发布到全盟黑名单');
    return false;
  }
  const normTag = normalizeTag(tag);
  if (!normTag) {
    showToast('请输入有效的玩家标签');
    return false;
  }
  if (pushId) {
    state.allianceShared.blPublishingId = pushId;
    renderCurrentView();
  }
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  try {
    const { name: reporterName, clan: reporterClan } = getCurrentReporterMeta();
    const saved = await withCloudAuthRetry((session) =>
      upsertAllianceBlacklistEntry(session, {
        tag: normTag,
        name: name || normTag,
        category,
        reason,
        reporterName,
        reporterClan
      })
    );
    state.allianceShared.blacklist = [
      saved,
      ...(state.allianceShared.blacklist || []).filter((x) => normalizeTag(x.tag) !== normTag)
    ];
    recomputeSpyResultsWithBlacklist();
    showToast(`已同步 ${normTag} 至 13 盟全盟黑名单`);
    return true;
  } catch (err) {
    showToast(err?.message || '同步全盟黑名单失败');
    return false;
  } finally {
    if (pushId && isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.blPublishingId = '';
    }
    renderCurrentView();
  }
}

async function handleDeleteAllianceBlacklistEntry(rawTag) {
  if (!state.allianceShared.adminRole?.isAdmin || !state.cloudSession?.accessToken) return;
  const normTag = normalizeTag(rawTag);
  if (!normTag) return;
  try {
    await withCloudAuthRetry((session) => deleteAllianceBlacklistEntry(session, normTag));
    state.allianceShared.blacklist = (state.allianceShared.blacklist || []).filter(
      (x) => normalizeTag(x.tag) !== normTag
    );
    recomputeSpyResultsWithBlacklist();
    renderCurrentView();
    showToast(`已从 13 盟共享黑名单移除 ${normTag}`);
  } catch (err) {
    showToast(err?.message || '移除全盟黑名单失败');
  }
}

async function handleAddAllianceAdmin() {
  if (!state.allianceShared.adminRole?.isOwner || !state.cloudSession?.accessToken || state.allianceShared.adminSaving) return;
  const email = String(state.allianceShared.adminEmailDraft || '').trim().toLowerCase();
  if (!email) {
    showToast('请输入要授权的副首领登录邮箱');
    return;
  }
  const selfEmail = String(state.cloudSession?.user?.email || '').trim().toLowerCase();
  const existingOwner = (state.allianceShared.admins || []).find(
    (a) => a.email === email && a.role === 'owner'
  );
  if ((selfEmail && email === selfEmail) || existingOwner) {
    showToast('不可降级或覆盖超级管理员账号');
    return;
  }
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  const nicknameDraft = state.allianceShared.adminNicknameDraft;
  const clanTagDraft = state.allianceShared.adminClanTagDraft;
  state.allianceShared.adminSaving = true;
  renderCurrentView();
  try {
    const saved = await withCloudAuthRetry((session) =>
      addAllianceAdmin(session, {
        email,
        nickname: nicknameDraft,
        clanTag: clanTagDraft
      })
    );
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
    state.allianceShared.admins = [
      ...(state.allianceShared.admins || []).filter((a) => a.email !== saved.email),
      saved
    ];
    state.allianceShared.adminEmailDraft = '';
    state.allianceShared.adminNicknameDraft = '';
    state.allianceShared.adminClanTagDraft = '';
    showToast(`已授权 ${saved.email} 为兄弟盟管理员`);
  } catch (err) {
    showToast(err?.message || '授权管理员失败');
  } finally {
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.adminSaving = false;
    }
    renderCurrentView();
  }
}

async function handleRemoveAllianceAdmin(rawEmail) {
  if (!state.allianceShared.adminRole?.isOwner || !state.cloudSession?.accessToken) return;
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  try {
    await withCloudAuthRetry((session) => removeAllianceAdmin(session, email));
    if (!isCurrentCloudAuth(authSeq, expectedUserId)) return;
    state.allianceShared.admins = (state.allianceShared.admins || []).filter((a) => a.email !== email);
    renderCurrentView();
    showToast(`已撤销 ${email} 的管理员权限`);
  } catch (err) {
    showToast(err?.message || '撤销管理员失败');
  }
}

async function handlePublishCloudWarPlan() {
  if (!state.allianceShared.adminRole?.isAdmin || !state.cloudSession?.accessToken) {
    showToast('仅授权管理员可发布全盟云端排兵');
    return;
  }
  if (state.allianceShared.warPlanLoading) {
    showToast('正在同步该部落云端排兵，请稍候再发布');
    return;
  }
  const activeTag = normalizeTag(state.clanTag || state.intel.warSearchTag);
  if (!activeTag) {
    showToast('请先在上方选择要发布排兵的兄弟部落');
    return;
  }
  if (state.allianceShared.warPlanSaving) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  const targetClanTag = activeTag;
  const matchedClan = state.allianceClans.find((c) => c.tag === targetClanTag);
  const targetClanName = matchedClan?.name || state.intel.warSummary?.clanName || targetClanTag;
  const payloadPlans = state.warPlans.map((p) => ({ ...p }));
  const publishEditRev = Number(state.allianceShared.warPlanEditRevByClan[targetClanTag] || 0);
  state.allianceShared.warPlanSaving = true;
  renderCurrentView();
  try {
    const { name: editorName } = getCurrentReporterMeta();
    const saved = await withCloudAuthRetry((session) =>
      saveAllianceWarPlan(session, {
        clanTag: targetClanTag,
        clanName: targetClanName,
        plans: payloadPlans,
        updatedByName: editorName
      })
    );
    state.allianceShared.warPlanCache[targetClanTag] = { data: saved, fetchedAt: Date.now() };
    const unchangedDuringPublish =
      Number(state.allianceShared.warPlanEditRevByClan[targetClanTag] || 0) === publishEditRev;
    if (unchangedDuringPublish) {
      state.allianceShared.warPlansByClan[targetClanTag] = Array.isArray(saved.plans)
        ? saved.plans.map((p) => ({ ...p }))
        : payloadPlans;
      delete state.allianceShared.warPlanDirtyByClan[targetClanTag];
      persistState({ skipCloudSync: true });
    }
    if (normalizeTag(state.clanTag || state.intel.warSearchTag) === targetClanTag) {
      state.allianceShared.warPlanMeta = {
        clanTag: saved.clanTag,
        clanName: saved.clanName,
        updatedByName: saved.updatedByName || editorName,
        updatedAt: saved.updatedAt || new Date().toISOString(),
        count: Array.isArray(saved.plans) ? saved.plans.length : payloadPlans.length
      };
      state.allianceShared.warPlanClanTag = saved.clanTag;
    }
    showToast(`已发布 ${saved.clanName || targetClanTag} 云端排兵，全盟成员实时可见！`);
  } catch (err) {
    showToast(err?.message || '发布云端排兵失败');
  } finally {
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.warPlanSaving = false;
    }
    renderCurrentView();
  }
}

async function handleShareCustomLinkToAlliance(customId) {
  if (!state.cloudSession?.accessToken) {
    showToast('请先在上方登录云端账号即可投稿给兄弟盟');
    return;
  }
  const item = state.customLinks.find((c) => c.id === customId);
  if (!item) return;
  const safeUrl = sanitizeClashShareUrl(item.url);
  if (!safeUrl) {
    showToast('仅支持投稿官方 https://link.clashofclans.com/ 链接');
    return;
  }
  if (state.allianceShared.sharingLinkId) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  state.allianceShared.sharingLinkId = customId;
  renderCurrentView();
  try {
    const { name: authorName, clan: authorClan } = getCurrentReporterMeta();
    const saved = await withCloudAuthRetry((session) =>
      publishAllianceSharedLink(session, {
        kind: item.kind === 'army' ? 'army' : 'layout',
        village: item.village || 'home',
        townHall: toSafeInt(item.townHall, 1, 19, toSafeInt(state.profile.townHall, 1, 19, 19)),
        title: item.title,
        url: safeUrl,
        note: item.note || '',
        authorName,
        authorClan,
        authorTag: state.profile.tag || ''
      })
    );
    state.allianceShared.sharedLinks = [
      saved,
      ...(state.allianceShared.sharedLinks || []).filter((x) => x.id !== saved.id)
    ];
    showToast(`已投稿至「${saved.kind === 'army' ? '配兵库' : '阵型库'} · 兄弟盟精选」！`);
  } catch (err) {
    showToast(err?.message || '投稿失败，请稍后重试');
  } finally {
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.sharingLinkId = '';
    }
    renderCurrentView();
  }
}

async function handleToggleSharedLinkLike(linkId) {
  if (!linkId) return;
  if (!state.cloudSession?.accessToken) {
    showToast('请先在「我的 → 私藏备份」登录云端账号即可点赞');
    return;
  }
  if (state.allianceShared.likingIds[linkId]) return;
  const item = (state.allianceShared.sharedLinks || []).find((x) => x.id === linkId);
  if (!item) return;

  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  const wasLiked = state.allianceShared.likedLinkIds.includes(linkId);
  const prevCount = toSafeInt(item.likesCount, 0, 999999, 0);

  // 乐观更新 + 防抖锁
  state.allianceShared.likingIds[linkId] = true;
  if (wasLiked) {
    state.allianceShared.likedLinkIds = state.allianceShared.likedLinkIds.filter((x) => x !== linkId);
    item.likesCount = Math.max(0, prevCount - 1);
  } else {
    state.allianceShared.likedLinkIds = [...state.allianceShared.likedLinkIds, linkId];
    item.likesCount = prevCount + 1;
  }
  renderCurrentView();

  try {
    await withCloudAuthRetry((session) => toggleAllianceLinkLike(session, linkId, wasLiked));
  } catch (err) {
    // 失败回滚（跨账号登出/切号后绝不把旧账号点赞写回新账号）
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      if (wasLiked) {
        if (!state.allianceShared.likedLinkIds.includes(linkId)) {
          state.allianceShared.likedLinkIds = [...state.allianceShared.likedLinkIds, linkId];
        }
      } else {
        state.allianceShared.likedLinkIds = state.allianceShared.likedLinkIds.filter((x) => x !== linkId);
      }
    }
    item.likesCount = prevCount;
    showToast(err?.message || '点赞操作失败，请稍后重试');
  } finally {
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      delete state.allianceShared.likingIds[linkId];
    }
    renderCurrentView();
  }
}

async function handleDeleteSharedLink(linkId) {
  if (!linkId || !state.cloudSession?.accessToken) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  try {
    await withCloudAuthRetry((session) => deleteAllianceSharedLink(session, linkId));
    state.allianceShared.sharedLinks = (state.allianceShared.sharedLinks || []).filter((x) => x.id !== linkId);
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.likedLinkIds = (state.allianceShared.likedLinkIds || []).filter((x) => x !== linkId);
    }
    renderCurrentView();
    showToast('已删除该条兄弟盟精选投稿');
  } catch (err) {
    showToast(err?.message || '删除投稿失败');
  }
}

async function handleUpsertHonorBoard() {
  if (!state.cloudSession?.accessToken) {
    showToast('请先登录云端账号即可上榜');
    return;
  }
  if (state.allianceShared.honorsPublishing) return;
  const bundle = getHonorsComputedBundle();
  const demoNormTag = normalizeTag('#DEMO_TH19');
  if (!bundle.normTag || bundle.normTag === demoNormTag || state.profile.isSample) {
    showToast('请先同步你的真实村庄标签后再上榜（示例村庄不可上榜）');
    return;
  }

  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  state.allianceShared.honorsPublishing = true;
  renderCurrentView();
  try {
    const p = state.profile;
    const official = bundle.officialPlayer;
    const unlockedBadgesList = bundle.badges.filter((b) => b.unlocked);
    const heroSum = (p.heroes || []).reduce((sum, h) => sum + (Number(h?.level) || 0), 0);
    const readyEpics = Array.isArray(p.readyEpics) ? p.readyEpics.length : 0;
    const mythicCount = (Array.isArray(p.unknownNewEquipments) ? p.unknownNewEquipments : []).filter(
      (e) => Number(e?.id) === 90000063 || /神话|暴雪战斧|暴风雪战斧|blizzard axe/i.test(String(e?.label || ''))
    ).length;

    const saved = await withCloudAuthRetry((session) =>
      upsertMyChiefHonorCard(session, {
        playerTag: bundle.normTag,
        nickname: p.name || official?.name || bundle.normTag,
        clanTag: official?.clanTag || state.clanTag || '',
        clanName: bundle.clanName || '',
        townHall: toSafeInt(p.townHall || official?.th, 1, 19, 19),
        overallPct: toSafeInt(bundle.progress8D.overallPct, 0, 100, 0),
        heroSum,
        readyEpics,
        mythicCount,
        unlockedBadges: unlockedBadgesList.length,
        warStars: Math.max(0, Number(bundle.highlights.warStars || official?.warStars || p.warStars || 0) || 0),
        tripleRate: Number(bundle.highlights.tripleRate || 0) || 0,
        fastestTripleSec: bundle.highlights.fastestTripleSec || null,
        clanDays: Math.max(0, Number(bundle.highlights.currentClanDays || 0) || 0),
        chiefTitle: bundle.titleInfo.title || '',
        badges: unlockedBadgesList.slice(0, 8).map((b) => b.id),
        isPublic: true
      })
    );

    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.myHonorCard = saved;
    }
    state.allianceShared.honorsBoard = [
      saved,
      ...(state.allianceShared.honorsBoard || []).filter((x) => x.userId !== saved.userId)
    ];
    showToast('已更新你在 13 盟首领荣誉排行榜的名片！');
  } catch (err) {
    showToast(err?.message || '上榜失败，请稍后重试');
  } finally {
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.honorsPublishing = false;
    }
    renderCurrentView();
  }
}

async function handleDeleteHonorBoard() {
  if (!state.cloudSession?.accessToken || state.allianceShared.honorsPublishing) return;
  const authSeq = cloudAuthSeq;
  const expectedUserId = state.cloudSession?.user?.id || '';
  state.allianceShared.honorsPublishing = true;
  renderCurrentView();
  try {
    const res = await withCloudAuthRetry((session) => deleteMyChiefHonorCard(session));
    const myId = res?.userId || expectedUserId;
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.myHonorCard = null;
    }
    state.allianceShared.honorsBoard = (state.allianceShared.honorsBoard || []).filter((x) => x.userId !== myId);
    showToast('已从 13 盟首领荣誉榜撤下你的名片');
  } catch (err) {
    showToast(err?.message || '撤下名片失败');
  } finally {
    if (isCurrentCloudAuth(authSeq, expectedUserId)) {
      state.allianceShared.honorsPublishing = false;
    }
    renderCurrentView();
  }
}

/* ==================== 统一事件委托 ==================== */

document.addEventListener('click', (e) => {
  const helpBtn = e.target.closest('[data-help-tip]');
  if (helpBtn) {
    e.preventDefault();
    e.stopPropagation();
    showToast(helpBtn.dataset.helpTip);
    return;
  }

  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) {
    const target = navBtn.dataset.nav;
    if (target === 'vault') {
      state.activeTab = 'village';
      state.villageSubTab = 'vault';
      persistState();
    } else {
      state.activeTab = target;
    }
    renderCurrentView();
    maybeAutoRefreshHonorsHighlights();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  const villageSubBtn = e.target.closest('[data-village-subtab]');
  if (villageSubBtn) {
    state.villageSubTab = villageSubBtn.dataset.villageSubtab;
    persistState();
    renderCurrentView();
    maybeAutoRefreshHonorsHighlights();
    return;
  }

  if (e.target.closest('#btnQuickVillage')) {
    state.activeTab = 'village';
    state.villageSubTab = 'profile';
    persistState();
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnOpenNewsModal') || e.target.closest('#btnTopNews')) {
    state.newsPage = 1;
    openNewsModal();
    return;
  }

  if (e.target.closest('#btnTopAiAdvisor')) {
    openAiAdvisorModal();
    return;
  }

  if (e.target.closest('#btnDiagnoseMyVillage')) {
    openAiAdvisorModal({ presetId: 'diagnose_village' });
    return;
  }

  const openAdvisorPresetBtn = e.target.closest('[data-open-advisor-preset]');
  if (openAdvisorPresetBtn) {
    openAiAdvisorModal({ presetId: openAdvisorPresetBtn.dataset.openAdvisorPreset || '' });
    return;
  }

  if (e.target.closest('[data-toggle-advisor-ctx]')) {
    state.aiAdvisor.includeVillage = !state.aiAdvisor.includeVillage;
    renderAiAdvisorModal();
    return;
  }

  if (e.target.closest('#btnClearAdvisorChat')) {
    const hadInFlight = Boolean(state.aiAdvisor.loading);
    state.aiAdvisor.reqSeq += 1;
    state.aiAdvisor.loading = false;
    state.aiAdvisor.messages = [];
    state.aiAdvisor.error = '';
    renderAiAdvisorModal();
    if (hadInFlight && state.cloudSession?.accessToken) {
      refreshAiAdvisorQuota({ force: true });
    }
    return;
  }

  if (e.target.closest('#btnAdvisorGoLogin')) {
    closePreviewModal();
    state.activeTab = 'village';
    state.villageSubTab = 'vault';
    persistState();
    renderCurrentView();
    requestAnimationFrame(() => {
      const emailEl = document.getElementById('cloudEmailInput');
      if (emailEl) {
        emailEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        emailEl.focus({ preventScroll: true });
      }
    });
    return;
  }

  if (e.target.closest('#btnSendAdvisorPrompt')) {
    handleSendAdvisorQuestion();
    return;
  }

  const advisorPresetBtn = e.target.closest('[data-advisor-preset]');
  if (advisorPresetBtn && !advisorPresetBtn.disabled) {
    const presetId = advisorPresetBtn.dataset.advisorPreset || '';
    const preset = AI_ADVISOR_PRESETS.find((p) => p.id === presetId);
    handleSendAdvisorQuestion({
      presetId,
      question: preset?.prompt || advisorPresetBtn.textContent.trim()
    });
    return;
  }

  const advisorFollowupBtn = e.target.closest('[data-advisor-followup]');
  if (advisorFollowupBtn && !advisorFollowupBtn.disabled) {
    const followQ = advisorFollowupBtn.dataset.advisorFollowup || '';
    handleSendAdvisorQuestion({ question: followQ });
    return;
  }

  const copyAdvisorBtn = e.target.closest('[data-copy-advisor-idx]');
  if (copyAdvisorBtn) {
    const idx = Number(copyAdvisorBtn.dataset.copyAdvisorIdx);
    const msg = state.aiAdvisor.messages[idx];
    if (msg?.content) {
      copyText(appendShareFooter(msg.content), '军师建议已复制，可直接发群！');
    }
    return;
  }

  const newsTagBtn = e.target.closest('[data-news-tag]');
  if (newsTagBtn) {
    state.newsFilterTag = newsTagBtn.dataset.newsTag;
    state.newsPage = 1;
    openNewsModal();
    return;
  }

  const newsPageBtn = e.target.closest('[data-news-page]');
  if (newsPageBtn && !newsPageBtn.disabled) {
    state.newsPage = Number(newsPageBtn.dataset.newsPage);
    openNewsModal();
    return;
  }

  const armyPageBtn = e.target.closest('[data-army-page]');
  if (armyPageBtn && !armyPageBtn.disabled) {
    state.armyPage = Number(armyPageBtn.dataset.armyPage);
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (e.target.closest('#btnResetArmyFilters')) {
    state.armyFilter.source = 'all';
    state.armyFilter.townHall = 'all';
    state.armyFilter.style = 'all';
    state.armyFilter.hideMissing = false;
    state.armyPage = 1;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnClearArmyThStyle')) {
    state.armyFilter.townHall = 'all';
    state.armyFilter.style = 'all';
    state.armyPage = 1;
    renderCurrentView();
    return;
  }

  const pageBtn = e.target.closest('[data-layout-page]');
  if (pageBtn && !pageBtn.disabled) {
    state.layoutPage = Number(pageBtn.dataset.layoutPage);
    const wrap = document.getElementById('layoutGridWrap');
    if (wrap) wrap.innerHTML = renderLayoutCardsBlock();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  // 阵型库筛选
  const lSourceBtn = e.target.closest('[data-layout-source]');
  if (lSourceBtn) {
    state.layoutFilter.source = lSourceBtn.dataset.layoutSource === 'alliance' ? 'alliance' : 'all';
    state.layoutPage = 1;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnGoVaultToShare')) {
    state.activeTab = 'village';
    state.villageSubTab = 'vault';
    persistState();
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  const likeSharedBtn = e.target.closest('[data-toggle-shared-like]');
  if (likeSharedBtn) {
    handleToggleSharedLinkLike(likeSharedBtn.dataset.toggleSharedLike);
    return;
  }

  const delSharedBtn = e.target.closest('[data-del-shared-link]');
  if (delSharedBtn) {
    handleDeleteSharedLink(delSharedBtn.dataset.delSharedLink);
    return;
  }

  const shareCustomBtn = e.target.closest('[data-share-custom-link]');
  if (shareCustomBtn) {
    handleShareCustomLinkToAlliance(shareCustomBtn.dataset.shareCustomLink);
    return;
  }

  const vBtn = e.target.closest('[data-layout-village]');
  if (vBtn) {
    state.layoutFilter.village = vBtn.dataset.layoutVillage;
    state.layoutFilter.townHall = 'all';
    state.layoutPage = 1;
    renderCurrentView();
    return;
  }

  const lthBtn = e.target.closest('[data-layout-th]');
  if (lthBtn) {
    state.layoutFilter.townHall = lthBtn.dataset.layoutTh;
    state.layoutPage = 1;
    renderCurrentView();
    return;
  }

  const lcatBtn = e.target.closest('[data-layout-cat]');
  if (lcatBtn) {
    state.layoutFilter.category = lcatBtn.dataset.layoutCat;
    state.layoutPage = 1;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnDismissWx')) {
    state.dismissWxBanner = true;
    renderCurrentView();
    return;
  }

  const launchLink = e.target.closest('[data-direct-launch]');
  if (launchLink && state.isWeChatBrowser) {
    copyText(
      launchLink.dataset.directLaunch,
      '微信内可能拦截直跳：链接已自动复制，请在默认浏览器打开！'
    );
  }

  if (e.target.closest('#btnResetLayoutFilters')) {
    state.layoutFilter = {
      source: 'all',
      village: 'all',
      townHall: 'all',
      category: 'all',
      keyword: '',
      matchMyDefenses: false
    };
    state.layoutPage = 1;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnToggleDefenseMatch')) {
    state.layoutFilter.matchMyDefenses = !state.layoutFilter.matchMyDefenses;
    renderCurrentView();
    return;
  }

  const previewTarget = e.target.closest('[data-preview-layout]');
  if (previewTarget) {
    openPreviewModal(previewTarget.dataset.previewLayout);
    return;
  }

  const armyDetailTrigger = e.target.closest('[data-open-army-detail]');
  if (armyDetailTrigger) {
    openArmyDetailModal(armyDetailTrigger.dataset.openArmyDetail);
    return;
  }

  if (e.target.id === 'previewModal' || e.target.closest('#btnCloseModal')) {
    closePreviewModal();
    return;
  }

  // 配兵库筛选
  const aSourceBtn = e.target.closest('[data-army-source]');
  if (aSourceBtn) {
    const nextSource = aSourceBtn.dataset.armySource;
    if (
      nextSource === 'all' ||
      nextSource === 'hot' ||
      nextSource === 'equip_meta' ||
      nextSource === 'pro' ||
      nextSource === 'alliance'
    ) {
      state.armyFilter.source = nextSource;
      state.armyPage = 1;
      renderCurrentView();
    }
    return;
  }

  const equipMetaHeroBtn = e.target.closest('[data-equip-meta-hero]');
  if (equipMetaHeroBtn) {
    const nextHeroId = Number(equipMetaHeroBtn.dataset.equipMetaHero);
    if (Number.isFinite(nextHeroId)) {
      state.equipMetaUi.heroId = nextHeroId;
      renderCurrentView();
    }
    return;
  }

  const equipMetaSortBtn = e.target.closest('[data-equip-meta-sort]');
  if (equipMetaSortBtn) {
    state.equipMetaUi.sortBy =
      equipMetaSortBtn.dataset.equipMetaSort === 'threeStar' ? 'threeStar' : 'usage';
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnToggleEquipMetaReady')) {
    state.equipMetaUi.onlyReady = !state.equipMetaUi.onlyReady;
    renderCurrentView();
    return;
  }

  const aHideBtn = e.target.closest('[data-army-hide-missing]');
  if (aHideBtn) {
    state.armyFilter.hideMissing = aHideBtn.dataset.armyHideMissing === '1';
    state.armyPage = 1;
    renderCurrentView();
    return;
  }

  const athBtn = e.target.closest('[data-army-th]');
  if (athBtn) {
    state.armyFilter.townHall = athBtn.dataset.armyTh;
    state.armyPage = 1;
    renderCurrentView();
    return;
  }

  const aStyleBtn = e.target.closest('[data-army-style]');
  if (aStyleBtn) {
    state.armyFilter.style = aStyleBtn.dataset.armyStyle;
    state.armyPage = 1;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnToggleExcludeDrawer')) {
    state.armyFilter.showExcludeDrawer = !state.armyFilter.showExcludeDrawer;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnClearMissingEquip')) {
    state.profile.missingItems = [];
    persistState();
    renderCurrentView();
    showToast('已清空缺失装备排雷条件');
    return;
  }

  const toggleMissing = e.target.closest('[data-toggle-missing]');
  if (toggleMissing) {
    const key = toggleMissing.dataset.toggleMissing;
    const list = state.profile.missingItems;
    state.profile.missingItems = list.includes(key)
      ? list.filter((i) => i !== key)
      : [...list, key];
    persistState();
    renderCurrentView();
    return;
  }

  const toggleMissingDef = e.target.closest('[data-toggle-missing-def]');
  if (toggleMissingDef) {
    const key = toggleMissingDef.dataset.toggleMissingDef;
    const list = state.profile.missingDefenses;
    state.profile.missingDefenses = list.includes(key)
      ? list.filter((i) => i !== key)
      : [...list, key];
    persistState();
    renderCurrentView();
    return;
  }

  // 计算器子标签切换
  const calcSubBtn = e.target.closest('[data-calc-subtab]');
  if (calcSubBtn) {
    state.calcSubTab = calcSubBtn.dataset.calcSubtab;
    persistState();
    renderCurrentView();
    return;
  }

  // 闪震计算器交互
  const calcB = e.target.closest('[data-calc-building]');
  if (calcB) {
    const b = BUILDINGS.find((x) => x.id === calcB.dataset.calcBuilding) || BUILDINGS[0];
    state.calc.buildingId = b.id;
    state.calc.buildingLevel = b.levels[b.levels.length - 1].level;
    renderCurrentView();
    return;
  }

  const calcBlv = e.target.closest('[data-calc-blv]');
  if (calcBlv) {
    state.calc.buildingLevel = Number(calcBlv.dataset.calcBlv);
    renderCurrentView();
    return;
  }

  const calcZap = e.target.closest('[data-calc-zap]');
  if (calcZap) {
    state.calc.lightningLevel = Number(calcZap.dataset.calcZap);
    renderCurrentView();
    return;
  }

  const calcEq = e.target.closest('[data-calc-eq]');
  if (calcEq) {
    state.calc.earthquakeLevel = Number(calcEq.dataset.calcEq);
    renderCurrentView();
    return;
  }

  // 火球 / 巨箭 / 长矛交互
  const eqModeBtn = e.target.closest('[data-equip-mode]');
  if (eqModeBtn) {
    state.equipCalc.mode = eqModeBtn.dataset.equipMode;
    renderCurrentView();
    return;
  }

  const eqBuildBtn = e.target.closest('[data-equip-building]');
  if (eqBuildBtn) {
    const b = BUILDINGS.find((x) => x.id === eqBuildBtn.dataset.equipBuilding) || BUILDINGS[0];
    state.equipCalc.buildingId = b.id;
    state.equipCalc.buildingLevel = b.levels[b.levels.length - 1].level;
    renderCurrentView();
    return;
  }

  const eqBlvBtn = e.target.closest('[data-equip-blv]');
  if (eqBlvBtn) {
    state.equipCalc.buildingLevel = Number(eqBlvBtn.dataset.equipBlv);
    renderCurrentView();
    return;
  }

  const fbLvBtn = e.target.closest('[data-fb-lv]');
  if (fbLvBtn) {
    state.equipCalc.fireballLevel = Number(fbLvBtn.dataset.fbLv);
    renderCurrentView();
    return;
  }

  const arrowLvBtn = e.target.closest('[data-arrow-lv]');
  if (arrowLvBtn) {
    state.equipCalc.arrowLevel = Number(arrowLvBtn.dataset.arrowLv);
    renderCurrentView();
    return;
  }

  const spearLvBtn = e.target.closest('[data-spear-lv]');
  if (spearLvBtn) {
    state.equipCalc.spearLevel = Number(spearLvBtn.dataset.spearLv);
    renderCurrentView();
    return;
  }

  // 矿石消耗交互
  const oreRarityBtn = e.target.closest('[data-ore-rarity]');
  if (oreRarityBtn) {
    const nextRarity = oreRarityBtn.dataset.oreRarity;
    state.oreCalc.rarity = nextRarity;
    const maxLv = nextRarity === 'common' ? 18 : 27;
    if (state.oreCalc.fromLevel > maxLv) state.oreCalc.fromLevel = 1;
    state.oreCalc.toLevel = maxLv;
    renderCurrentView();
    return;
  }

  const oreTargetBtn = e.target.closest('[data-ore-target]');
  if (oreTargetBtn) {
    state.oreCalc.toLevel = Number(oreTargetBtn.dataset.oreTarget);
    renderCurrentView();
    return;
  }

  const oreWarsBtn = e.target.closest('[data-ore-wars]');
  if (oreWarsBtn) {
    state.oreCalc.warsPerWeek = Number(oreWarsBtn.dataset.oreWars);
    renderCurrentView();
    return;
  }

  // 满防与锤子交互
  const valueDaysBtn = e.target.closest('[data-value-days]');
  if (valueDaysBtn) {
    state.valueCalc.upgradeDays = Number(valueDaysBtn.dataset.valueDays);
    renderCurrentView();
    return;
  }

  const valueBuildersBtn = e.target.closest('[data-value-builders]');
  if (valueBuildersBtn) {
    state.valueCalc.builders = Number(valueBuildersBtn.dataset.valueBuilders);
    renderCurrentView();
    return;
  }

  const valueAppBtn = e.target.closest('[data-value-apprentice]');
  if (valueAppBtn) {
    state.valueCalc.apprenticeLevel = Number(valueAppBtn.dataset.valueApprentice);
    renderCurrentView();
    return;
  }

  // 部落情报子标签切换
  const clanSubBtn = e.target.closest('[data-clan-subtab]');
  if (clanSubBtn) {
    state.clanSubTab = clanSubBtn.dataset.clanSubtab;
    persistState();
    renderCurrentView();
    return;
  }

  const clanMemberTabBtn = e.target.closest('[data-clan-member-tab]');
  if (clanMemberTabBtn) {
    const nextTab = clanMemberTabBtn.dataset.clanMemberTab;
    if (VALID_CLAN_MEMBER_TABS.has(nextTab)) {
      state.clanMemberTab = nextTab;
      persistState();
      renderCurrentView();
      if (nextTab === 'warplan') {
        const activeTag = normalizeTag(state.clanTag || state.intel.warSearchTag);
        if (activeTag) {
          loadAllianceWarPlanForClan(activeTag);
        }
      }
    }
    return;
  }

  const clanAuditTabBtn = e.target.closest('[data-clan-audit-tab]');
  if (clanAuditTabBtn) {
    const nextTab = clanAuditTabBtn.dataset.clanAuditTab;
    if (VALID_CLAN_AUDIT_TABS.has(nextTab)) {
      state.clanAuditTab = nextTab;
      persistState();
      renderCurrentView();
    }
    return;
  }

  if (e.target.closest('#btnClearAllianceSearch')) {
    state.allianceSearchQuery = '';
    const inp = document.getElementById('allianceMemberSearchInput');
    if (inp) {
      inp.value = '';
      inp.focus();
    }
    const clearBtn = document.getElementById('btnClearAllianceSearch');
    if (clearBtn) clearBtn.classList.add('hidden');
    const slot = document.getElementById('allianceSearchResultsSlot');
    if (slot) slot.innerHTML = '';
    return;
  }

  const allianceActBtn = e.target.closest('[data-alliance-action]');
  if (allianceActBtn) {
    const act = allianceActBtn.dataset.allianceAction;
    if (act === 'power') {
      const tag = normalizeTag(allianceActBtn.dataset.memberTag || '');
      if (!tag) return;
      state.clanSubTab = 'audit';
      state.clanAuditTab = 'player';
      state.intel.playerPowerMode = 'recruit';
      state.intel.recruitInput = tag;
      persistState();
      handleRunRecruitCheck();
    } else if (act === 'spy') {
      const tag = normalizeTag(allianceActBtn.dataset.memberTag || '');
      if (!tag) return;
      state.clanSubTab = 'audit';
      state.clanAuditTab = 'spy';
      state.intel.spyPlayerInput = tag;
      persistState();
      handleRunSpyCheck();
    } else if (act === 'clan') {
      const clanTag = normalizeTag(allianceActBtn.dataset.memberClan || '');
      if (!clanTag) return;
      switchActiveClan(clanTag, { persist: false });
      state.clanSubTab = 'members';
      state.clanMemberTab = 'donations';
      persistState();
      renderCurrentView();
      const matchedClan = state.allianceClans.find((c) => c.tag === clanTag);
      showToast(`已切至 ${matchedClan ? matchedClan.name : clanTag} 实时捐兵榜`);
    }
    return;
  }

  const auditPickBtn = e.target.closest('[data-audit-pick-mode]');
  if (auditPickBtn) {
    const mode = auditPickBtn.dataset.auditPickMode;
    const tag = normalizeTag(auditPickBtn.dataset.auditPickTag || '');
    if (!tag) return;
    if (mode === 'spy') {
      const lines = String(state.intel.spyPlayerInput || '')
        .split(/[\r\n,，;；]+/)
        .map((l) => l.trim())
        .filter(Boolean);
      const amb = String(state.intel.spyAmbiguousToken || '').trim();
      if (lines.length <= 1) {
        state.intel.spyPlayerInput = tag;
      } else if (amb) {
        const exactIdx = lines.findIndex((l) => l === amb);
        if (exactIdx >= 0) {
          lines[exactIdx] = tag;
        } else {
          const partIdx = lines.findIndex((l) => l.split(/\s+/).includes(amb));
          if (partIdx >= 0) {
            lines[partIdx] = lines[partIdx]
              .split(/\s+/)
              .map((p) => (p === amb ? tag : p))
              .join(' ');
          } else {
            lines[lines.length - 1] = tag;
          }
        }
        state.intel.spyPlayerInput = lines.join('\n');
      } else {
        lines[lines.length - 1] = tag;
        state.intel.spyPlayerInput = lines.join('\n');
      }
      state.intel.spyAmbiguousToken = '';
      handleRunSpyCheck();
    } else if (mode === 'recruit') {
      state.intel.recruitInput = tag;
      handleRunRecruitCheck();
    } else if (mode === 'legend') {
      state.intel.legendInput = tag;
      handleRunLegendCheck(tag);
    }
    return;
  }

  const overviewRow = e.target.closest('[data-select-overview-clan]');
  if (overviewRow) {
    const normTag = normalizeTag(overviewRow.dataset.selectOverviewClan);
    if (!normTag) return;
    const rowWarState = overviewRow.dataset.rowWarState || '';
    switchActiveClan(normTag, { persist: false });
    const matchedClan = state.allianceClans.find((c) => c.tag === normTag);
    if (rowWarState === 'inWar' || rowWarState === 'preparation') {
      state.clanSubTab = 'war';
      persistState();
      handleFetchClanWar();
      showToast(`已切至 ${matchedClan ? matchedClan.name : normTag} 实时战况与战报`);
    } else {
      state.clanSubTab = 'members';
      state.clanMemberTab = 'donations';
      persistState();
      renderCurrentView();
      showToast(`已切至 ${matchedClan ? matchedClan.name : normTag} 实时捐兵榜`);
    }
    return;
  }

  if (e.target.closest('#btnCopyAllianceRecruit')) {
    const overview = buildAllianceOverview(state.allianceLive, state.allianceClans);
    const txt = formatAllianceRecruitText(overview);
    if (txt) copyText(txt, '13 盟招人空位榜已复制，可直接发群！');
    return;
  }

  if (e.target.closest('#btnCopyInactiveRadar')) {
    const clanLive = getActiveClanLive({ allowFallback: true });
    if (!clanLive?.inactiveRadar) {
      const activeTag = getActiveAllianceClanTag(false);
      showToast(activeTag ? '当前部落不在 13 个兄弟部落云端快照中' : '当前部落暂无死鱼雷达数据');
      return;
    }
    const txt = formatInactiveRadarText(clanLive.name || clanLive.tag, clanLive.inactiveRadar);
    if (txt) copyText(txt, '清人提醒名单已复制，可直接发群！');
    return;
  }

  const inactiveFilterBtn = e.target.closest('[data-inactive-filter]');
  if (inactiveFilterBtn) {
    state.inactiveFilter = inactiveFilterBtn.dataset.inactiveFilter || 'all';
    renderCurrentView();
    return;
  }

  const syncOfficialBtn = e.target.closest('[data-sync-official-player]');
  if (syncOfficialBtn) {
    applyOfficialPlayerSync(syncOfficialBtn.dataset.syncOfficialPlayer);
    return;
  }

  if (e.target.closest('#btnSyncOfficialQuick')) {
    const q = String(state.officialSyncQuery || '').trim();
    const matchRes = matchOfficialSyncPlayers(q);
    if (matchRes.exactTag) {
      applyOfficialPlayerSync(matchRes.exactTag);
    } else if (matchRes.total === 1 && matchRes.matches[0]?.tag) {
      applyOfficialPlayerSync(matchRes.matches[0].tag);
    } else if (matchRes.total >= 2) {
      const slot = document.getElementById('officialPlayerResultsSlot');
      if (slot) slot.innerHTML = renderOfficialSyncMatchesHtml();
      showToast(`匹配到 ${matchRes.total} 位成员，请从下方候选列表点选具体账号`);
    } else if (q) {
      applyOfficialPlayerSync(q);
    } else {
      showToast('请输入 #标签 或昵称以匹配 13 盟成员');
    }
    return;
  }

  if (e.target.closest('#btnCopyLiveWarRemind')) {
    const isOverview = state.clanSubTab === 'overview';
    const clanLive = getActiveClanLive({
      allowFallback: true,
      preferActiveWar: isOverview,
      overviewFallback: isOverview
    });
    const txt = formatLiveWarRemindText(clanLive);
    if (txt) copyText(txt, '实时部落战催刀名单已复制，可直接发群！');
    return;
  }

  if (e.target.closest('#btnCopyRaidRemind')) {
    const isOverview = state.clanSubTab === 'overview';
    const clanLive = getActiveClanLive({
      allowFallback: true,
      preferActiveWar: isOverview,
      overviewFallback: isOverview
    });
    const txt = formatRaidRemindText(clanLive);
    const isEnded = !isRaidWeekendActuallyOngoing(clanLive?.raidWeekend);
    if (txt) {
      copyText(
        txt,
        isEnded ? '周末都城突袭复盘已复制，可直接发群！' : '周末都城突袭催刀榜已复制，可直接发群！'
      );
    }
    return;
  }

  if (e.target.closest('#btnLoadAllianceDonToLedger')) {
    const clanLive = getActiveClanLive({ allowFallback: true });
    if (!clanLive || !Array.isArray(clanLive.members) || clanLive.members.length === 0) {
      const activeTag = getActiveAllianceClanTag(false);
      showToast(activeTag ? '当前部落不在 13 个兄弟部落云端快照中' : '当前部落暂无云端实时成员数据');
      return;
    }
    const baseTs = Date.now();
    state.donationRecords = clanLive.members.map((m, idx) => ({
      id: `don_live_${baseTs}_${idx}`,
      tag: normalizeTag(m.tag || ''),
      name: String(m.name || m.tag || `成员 ${idx + 1}`).trim(),
      donated: toSafeInt(m.donations, 0, 10000000, 0),
      received: toSafeInt(m.donationsReceived, 0, 10000000, 0),
      note: m.roleLabel || ''
    }));
    state.openCustomDonationDrawer = true;
    persistState();
    renderCurrentView();
    showToast(`已载入 ${state.donationRecords.length} 位成员真实捐收数据到自定义台账`);
    return;
  }

  if (e.target.closest('#btnCopyAllianceDonReport')) {
    const clanLive = getActiveClanLive({ allowFallback: true });
    if (!clanLive || !Array.isArray(clanLive.members) || clanLive.members.length === 0) {
      const activeTag = getActiveAllianceClanTag(false);
      showToast(activeTag ? '当前部落不在 13 个兄弟部落云端快照中' : '当前部落暂无云端实时捐兵数据');
      return;
    }
    const records = clanLive.members.map((m) => ({
      tag: m.tag || '',
      name: m.name || '',
      donated: Number(m.donations) || 0,
      received: Number(m.donationsReceived) || 0
    }));
    const liveAnalysis = analyzeDonations(records, state.donationMinGoal);
    copyText(
      `【${clanLive.name || clanLive.tag} 官方实时捐兵榜】\n` +
        formatDonationReportText(liveAnalysis, state.donationMinGoal),
      '官方真实捐兵红黑榜已复制，可直接发群！'
    );
    return;
  }

  // 查间谍操作
  if (e.target.closest('#btnAutoDetectOpponent')) {
    handleAutoDetectOpponent();
    return;
  }

  if (e.target.closest('#btnRunSpyCheck')) {
    handleRunSpyCheck();
    return;
  }

  const quickBlBtn = e.target.closest('[data-quick-blacklist-tag]');
  if (quickBlBtn) {
    const blTag = normalizeTag(quickBlBtn.dataset.quickBlacklistTag);
    const alreadyInBl = blTag && state.blacklist.some((b) => normalizeTag(b.tag) === blTag);
    if (alreadyInBl) {
      removeBlacklistByTag(blTag);
    } else {
      addBlacklistEntry({
        tag: quickBlBtn.dataset.quickBlacklistTag,
        name: quickBlBtn.dataset.quickBlacklistName,
        category: quickBlBtn.dataset.quickBlacklistCat,
        reason: quickBlBtn.dataset.quickBlacklistReason
      });
    }
    renderCurrentView();
    return;
  }

  // 部落战 & 联赛操作
  if (e.target.closest('#btnFetchClanWar')) {
    handleFetchClanWar();
    return;
  }

  const warModeBtn = e.target.closest('[data-war-mode]');
  if (warModeBtn) {
    const nextMode = warModeBtn.dataset.warMode;
    if (nextMode === 'regular' || nextMode === 'cwl' || nextMode === 'combined') {
      state.intel.warMode = nextMode;
      state.intel.warShowAllCards = false;
      state.intel.warSummary = getActiveWarReportSummary();
      renderCurrentView();
    }
    return;
  }

  const warViewBtn = e.target.closest('[data-war-view]');
  if (warViewBtn) {
    state.intel.warViewMode = warViewBtn.dataset.warView === 'card' ? 'card' : 'table';
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnToggleOnlyInClan')) {
    state.intel.warOnlyInClan = !state.intel.warOnlyInClan;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnToggleAllWarCards')) {
    state.intel.warShowAllCards = !state.intel.warShowAllCards;
    renderCurrentView();
    return;
  }

  const tableSortTh = e.target.closest('[data-table-sort]');
  if (tableSortTh) {
    const key = tableSortTh.dataset.tableSort;
    if (state.intel.warMode === 'combined') {
      if (state.intel.warCombinedSortKey === key) {
        state.intel.warCombinedSortDir = state.intel.warCombinedSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.intel.warCombinedSortKey = key;
        state.intel.warCombinedSortDir = key === 'name' ? 'asc' : 'desc';
      }
    } else {
      if (state.intel.warSortKey === key) {
        state.intel.warSortDir = state.intel.warSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.intel.warSortKey = key;
        state.intel.warSortDir = key === 'name' ? 'asc' : 'desc';
      }
    }
    renderCurrentView();
    return;
  }

  const warSortBtn = e.target.closest('[data-war-sort]');
  if (warSortBtn) {
    const key = warSortBtn.dataset.warSort;
    if (state.intel.warMode === 'combined') {
      state.intel.warCombinedSortKey = key;
      state.intel.warCombinedSortDir = 'desc';
    } else {
      state.intel.warSortKey = key;
      state.intel.warSortDir = 'desc';
      state.intel.warMemberSort = key;
    }
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnExportWarXlsx')) {
    const report = state.intel.warReport;
    const expectedTag = normalizeTag(state.intel.warSearchTag || state.clanTag);
    const reportTag = normalizeTag(report?.clanTag || '');
    if (!report) {
      showToast('请先拉取部落战绩与联赛报表');
      return;
    }
    if (expectedTag && reportTag && reportTag !== expectedTag) {
      showToast('当前战报归属与所选部落不一致，请先重新拉取该部落战报');
      return;
    }
    try {
      const safeName = String(report.clanName || report.clanTag || 'clan')
        .trim()
        .replace(/[\\/:*?"<>|\s]+/g, '_');
      const today = new Date().toISOString().slice(0, 10);
      const filename = `部落战报_${safeName}_${today}.xlsx`;
      downloadWarReportXlsx(report, filename);
      showToast(`已导出 8 表 Excel：${filename}`);
    } catch (err) {
      showToast(err.message || '导出 Excel 失败');
    }
    return;
  }

  const cwlBonusBtn = e.target.closest('[data-cwl-bonus]');
  if (cwlBonusBtn) {
    state.intel.cwlBonusCount = Number(cwlBonusBtn.dataset.cwlBonus);
    renderCurrentView();
    return;
  }

  const cwlSubBtn = e.target.closest('[data-cwl-subtab]');
  if (cwlSubBtn) {
    const next = cwlSubBtn.dataset.cwlSubtab;
    if (next === 'standings' || next === 'matrix' || next === 'bonus') {
      state.intel.cwlSubTab = next;
      renderCurrentView();
    }
    return;
  }

  if (e.target.closest('#btnCopyMissedReport')) {
    const targetSummary = getActiveWarReportSummary();
    if (!targetSummary) {
      showToast('当前战报与所选部落不一致，请先重新拉取战报');
      return;
    }
    copyText(formatWarReportText(targetSummary, 'missed'), '漏刀催刀榜文案已复制，可直接发群！');
    return;
  }

  if (e.target.closest('#btnCopyMvpReport')) {
    const targetSummary = getActiveWarReportSummary();
    if (!targetSummary) {
      showToast('当前战报与所选部落不一致，请先重新拉取战报');
      return;
    }
    copyText(formatWarReportText(targetSummary, 'mvp'), '三星红榜文案已复制，可直接发群！');
    return;
  }

  // 玩家战力（部落战背调 / 传奇杯日报 / 全球Top200）操作
  const powerModeBtn = e.target.closest('[data-player-power-mode]');
  if (powerModeBtn) {
    const nextMode = powerModeBtn.dataset.playerPowerMode;
    state.intel.playerPowerMode =
      nextMode === 'legend' ? 'legend' : nextMode === 'top200' ? 'top200' : 'recruit';
    renderCurrentView();
    return;
  }

  const cwlBenchSizeBtn = e.target.closest('[data-cwl-bench-size]');
  if (cwlBenchSizeBtn && !cwlBenchSizeBtn.disabled) {
    state.cwlRefUi.warSize = Number(cwlBenchSizeBtn.dataset.cwlBenchSize) === 30 ? 30 : 15;
    renderCurrentView();
    return;
  }

  const legendTopTabBtn = e.target.closest('[data-legend-top-tab]');
  if (legendTopTabBtn) {
    const nextTab = legendTopTabBtn.dataset.legendTopTab;
    if (nextTab === 'players' || nextTab === 'clans' || nextTab === 'countries') {
      state.legendTopUi.queries ||= { players: '', clans: '', countries: '' };
      state.legendTopUi.tab = nextTab;
      state.legendTopUi.query = state.legendTopUi.queries[nextTab] || '';
      state.legendTopUi.page = 1;
      renderCurrentView();
    }
    return;
  }

  const legendTopPageBtn = e.target.closest('[data-legend-top-page]');
  if (legendTopPageBtn && !legendTopPageBtn.disabled) {
    const nextPage = Math.max(1, Number(legendTopPageBtn.dataset.legendTopPage) || 1);
    state.legendTopUi.page = nextPage;
    const slot = document.getElementById('legendTopResultsSlot');
    if (slot) {
      slot.innerHTML = renderLegendTop200ResultsHtml();
    } else {
      renderCurrentView();
    }
    return;
  }

  const inspectLegendPlayerBtn = e.target.closest('[data-inspect-legend-player]');
  if (inspectLegendPlayerBtn) {
    const tag = normalizeTag(inspectLegendPlayerBtn.dataset.inspectLegendPlayer);
    if (tag) {
      state.activeTab = 'clan';
      state.clanSubTab = 'audit';
      state.clanAuditTab = 'player';
      state.intel.playerPowerMode = 'legend';
      state.intel.legendInput = tag;
      handleRunLegendCheck(tag);
    }
    return;
  }

  const inspectLegendClanBtn = e.target.closest('[data-inspect-legend-clan]');
  if (inspectLegendClanBtn) {
    const tag = normalizeTag(inspectLegendClanBtn.dataset.inspectLegendClan);
    if (tag) {
      state.activeTab = 'clan';
      state.clanSubTab = 'war';
      state.intel.warSearchTag = tag;
      handleFetchClanWar();
    }
    return;
  }

  if (e.target.closest('#btnOpenLegendTop200')) {
    state.activeTab = 'clan';
    state.clanSubTab = 'audit';
    state.clanAuditTab = 'player';
    state.intel.playerPowerMode = 'top200';
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnRunRecruitCheck')) {
    handleRunRecruitCheck();
    return;
  }

  if (e.target.closest('#btnRunLegendCheck')) {
    handleRunLegendCheck();
    return;
  }

  if (e.target.closest('#btnFillLegendDemo') || e.target.closest('#btnTryLegendDemo')) {
    state.intel.legendInput = '#QUCRRQJPJ';
    handleRunLegendCheck('#QUCRRQJPJ');
    return;
  }

  if (e.target.closest('#btnFillLegendSelf')) {
    const selfTag = normalizeTag(state.profile.tag);
    if (!selfTag) {
      showToast('请先在「我的村庄」导入村庄 JSON 以同步个人标签');
      return;
    }
    state.intel.legendInput = selfTag;
    handleRunLegendCheck(selfTag);
    return;
  }

  // 出刀排兵操作
  if (e.target.closest('#btnImportWarPlan')) {
    handleImportWarPlanFromWar();
    return;
  }

  if (e.target.closest('#btnPublishCloudWarPlan')) {
    handlePublishCloudWarPlan();
    return;
  }

  if (e.target.closest('#btnAddWarPlanRow')) {
    const nextPos = state.warPlans.reduce((max, p) => Math.max(max, Number(p.pos) || 0), 0) + 1;
    state.warPlans.push({
      id: `wp_${Date.now()}_${nextPos}`,
      pos: nextPos,
      memberName: `成员 ${nextPos}`,
      memberTag: '',
      th: state.profile.townHall || 17,
      targetPos: String(nextPos),
      armyNote: '',
      tacticNote: '',
      status: 'pending'
    });
    markActiveWarPlanDirty();
    persistState();
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnCopyWarPlan')) {
    copyText(formatWarPlanText(state.warPlans, state.intel.warSummary?.clanName || state.clanTag), '排兵指令已复制，可直接发群！');
    return;
  }

  if (e.target.closest('#btnClearWarPlan')) {
    state.warPlans = [];
    markActiveWarPlanDirty();
    persistState();
    renderCurrentView();
    showToast('已清空排兵板');
    return;
  }

  const wpStatusBtn = e.target.closest('[data-wp-status]');
  if (wpStatusBtn) {
    const id = wpStatusBtn.dataset.wpStatus;
    const cycle = { pending: 'tripled', tripled: 'cleanup', cleanup: 'pending' };
    const row = state.warPlans.find((p) => p.id === id);
    if (row) {
      row.status = cycle[row.status] || 'pending';
      markActiveWarPlanDirty();
      persistState();
      renderCurrentView();
    }
    return;
  }

  const wpDelBtn = e.target.closest('[data-wp-del]');
  if (wpDelBtn) {
    state.warPlans = state.warPlans.filter((p) => p.id !== wpDelBtn.dataset.wpDel);
    markActiveWarPlanDirty();
    persistState();
    renderCurrentView();
    return;
  }

  // 捐兵统计操作
  if (e.target.closest('#btnFetchClanDonationSummary')) {
    handleFetchClanDonationSummary();
    return;
  }

  if (e.target.closest('#btnImportDonFromWar')) {
    handleImportDonationsFromWar();
    return;
  }

  if (e.target.closest('#btnToggleDonImport')) {
    state.intel.showDonBatchBox = !state.intel.showDonBatchBox;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnApplyDonBatch')) {
    const parsed = parseDonationImportText(state.intel.donBatchDraft);
    if (parsed.length === 0) {
      showToast('未识别到有效捐兵行，请按「昵称 捐兵 收兵」格式粘贴');
      return;
    }
    const baseTs = Date.now();
    parsed.forEach((item, idx) => {
      state.donationRecords.push({ ...item, id: `don_${baseTs}_${idx}` });
    });
    state.intel.donBatchDraft = '';
    state.intel.showDonBatchBox = false;
    persistState();
    renderCurrentView();
    showToast(`已成功导入 ${parsed.length} 条捐兵记录`);
    return;
  }

  if (e.target.closest('#btnAddDonRow')) {
    state.donationRecords.push({
      id: `don_${Date.now()}_${state.donationRecords.length + 1}`,
      tag: '',
      name: `成员 ${state.donationRecords.length + 1}`,
      donated: 0,
      received: 0,
      note: ''
    });
    persistState();
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnCopyDonReport')) {
    const analysis = analyzeDonations(state.donationRecords, state.donationMinGoal);
    copyText(formatDonationReportText(analysis, state.donationMinGoal), '本月捐兵红黑榜已复制，可直接发群！');
    return;
  }

  if (e.target.closest('#btnClearDonRecords')) {
    state.donationRecords = [];
    persistState();
    renderCurrentView();
    showToast('已清空捐兵台账');
    return;
  }

  const donDelBtn = e.target.closest('[data-don-del]');
  if (donDelBtn) {
    state.donationRecords = state.donationRecords.filter((r) => r.id !== donDelBtn.dataset.donDel);
    persistState();
    renderCurrentView();
    return;
  }

  // 黑名单操作
  if (e.target.closest('#btnAddBlacklist')) {
    const payload = {
      tag: state.intel.blTagDraft,
      name: state.intel.blNameDraft,
      category: state.intel.blCatDraft,
      reason: state.intel.blReasonDraft
    };
    const shouldShare = Boolean(
      state.allianceShared.adminRole?.isAdmin &&
      state.allianceShared.blShareToAlliance &&
      state.cloudSession?.accessToken
    );
    const added = addBlacklistEntry(payload);
    if (added || shouldShare) {
      if (shouldShare) {
        handlePublishAllianceBlacklistEntry(payload);
      }
      state.intel.blTagDraft = '';
      state.intel.blNameDraft = '';
      state.intel.blReasonDraft = '';
      renderCurrentView();
    }
    return;
  }

  const pushAllianceBlBtn = e.target.closest('[data-alliance-bl-push]');
  if (pushAllianceBlBtn) {
    const item = state.blacklist.find((b) => b.id === pushAllianceBlBtn.dataset.allianceBlPush);
    if (item) {
      handlePublishAllianceBlacklistEntry(item, item.id);
    }
    return;
  }

  const delAllianceBlBtn = e.target.closest('[data-alliance-bl-del]');
  if (delAllianceBlBtn) {
    handleDeleteAllianceBlacklistEntry(delAllianceBlBtn.dataset.allianceBlDel);
    return;
  }

  if (e.target.closest('#btnAddAllianceAdmin')) {
    handleAddAllianceAdmin();
    return;
  }

  const removeAdminBtn = e.target.closest('[data-remove-admin-email]');
  if (removeAdminBtn) {
    handleRemoveAllianceAdmin(removeAdminBtn.dataset.removeAdminEmail);
    return;
  }

  const blCatBtn = e.target.closest('[data-bl-cat]');
  if (blCatBtn) {
    state.intel.blFilterCategory = blCatBtn.dataset.blCat;
    renderCurrentView();
    return;
  }

  const blDelBtn = e.target.closest('[data-bl-del]');
  if (blDelBtn) {
    state.blacklist = state.blacklist.filter((b) => b.id !== blDelBtn.dataset.blDel);
    recomputeSpyResultsWithBlacklist();
    persistState();
    renderCurrentView();
    showToast('已从黑名单移除');
    return;
  }

  // 我的村庄现状
  if (e.target.closest('#btnSaveVillageClanTag')) {
    const input = document.getElementById('villageClanTagInput');
    const rawVal = input ? input.value : state.villageClanTagDraft;
    const { tag: norm } = switchActiveClan(rawVal, { persist: true });
    renderCurrentView();
    showToast(norm ? `已保存自家部落标签 ${norm}` : '已清空部落标签');
    return;
  }

  const pTh = e.target.closest('[data-profile-th]');
  if (pTh) {
    state.profile.townHall = Number(pTh.dataset.profileTh);
    persistState();
    renderCurrentView();
    return;
  }

  const pStage = e.target.closest('[data-profile-stage]');
  if (pStage) {
    state.profile.stage = pStage.dataset.profileStage;
    persistState();
    renderCurrentView();
    return;
  }

  const pStyle = e.target.closest('[data-profile-style]');
  if (pStyle) {
    state.profile.playstyle = pStyle.dataset.profileStyle;
    persistState();
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnToggleJsonImport')) {
    state.showJsonImportBox = !state.showJsonImportBox;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnLoadSampleJson')) {
    state.villageJsonDraft = SAMPLE_EXPORT_JSON;
    state.showJsonImportBox = true;
    state.villageOpenJsonDrawer = true;
    renderCurrentView();
    showToast('已填入 TH19 示例导出 JSON，点击下方按钮解析');
    return;
  }

  if (e.target.closest('#btnParseVillageJson')) {
    try {
      const parsed = parseVillageExportJson(state.villageJsonDraft);
      const normParsedTag = normalizeTag(parsed.tag);
      const matchedOfficial =
        normParsedTag && state.alliancePlayers?.players
          ? state.alliancePlayers.players[normParsedTag] ||
            Object.values(state.alliancePlayers.players).find((p) => p && normalizeTag(p.tag) === normParsedTag) ||
            null
          : null;
      const isSameAccount = normParsedTag && normParsedTag === normalizeTag(state.profile.tag);
      state.profile.tag = normParsedTag || parsed.tag;
      if (matchedOfficial) {
        state.profile.name = toSafeString(matchedOfficial.name, 80);
        state.profile.clanName = toSafeString(matchedOfficial.clanName, 80);
        state.profile.warStars = toSafeInt(matchedOfficial.warStars, 0, 1000000, 0);
        state.profile.bestTrophies = toSafeInt(matchedOfficial.bestTrophies || matchedOfficial.trophies, 0, 20000, 0);
      } else if (!isSameAccount) {
        state.profile.name = '';
        state.profile.clanName = '';
        state.profile.warStars = 0;
        state.profile.bestTrophies = 0;
      }
      state.profile.townHall = parsed.townHall;
      state.profile.missingItems = parsed.missingEquipments;
      state.profile.missingDefenses = parsed.missingDefenses;
      state.profile.stage = parsed.suggestedStage;
      state.profile.heroes = parsed.heroes;
      state.profile.activeUpgrades = parsed.activeUpgrades;
      state.profile.readyEpics = parsed.readyEpics;
      state.profile.lowLevelEpics = parsed.lowLevelEpics;
      state.profile.underleveledDefenses = parsed.underleveledDefenses;
      state.profile.unknownNewEquipments = parsed.unknownNewEquipments || [];
      state.profile.progressStats = sanitizeProgressStats(parsed.progressStats);
      state.profile.spellLevels = parsed.spellLevels || null;
      state.profile.source = 'json';
      state.profile.importedAt = Date.now();
      state.profile.updatedAt = state.profile.importedAt;
      state.parsedVillage = parsed;
      state.showJsonImportBox = false;
      state.villageOpenJsonDrawer = false;
      if (state.layouts.some((l) => l.village === 'home' && Number(l.townHall) === parsed.townHall)) {
        state.layoutFilter.village = 'home';
        state.layoutFilter.townHall = parsed.townHall;
      }
      if (parsed.spellLevels.lightning) {
        state.calc.lightningLevel = parsed.spellLevels.lightning;
        state.equipCalc.lightningLevel = parsed.spellLevels.lightning;
      }
      if (parsed.spellLevels.earthquake) {
        state.calc.earthquakeLevel = parsed.spellLevels.earthquake;
        state.equipCalc.eqLevel = parsed.spellLevels.earthquake;
      }
      recordGrowthSnapshotForCurrentProfile(matchedOfficial);
      persistState();
      renderCurrentView();
      showToast(
        `TH${parsed.townHall} 识别成功：${parsed.readyEpics.length}件成型史诗 / ${parsed.activeUpgrades.length}项施工中`
      );
    } catch (err) {
      showToast(err.message || 'JSON 解析失败');
    }
    return;
  }

  // 荣誉成长殿堂交互
  const honorsSyncPick = e.target.closest('[data-honors-sync-player]');
  if (honorsSyncPick) {
    applyOfficialPlayerSync(honorsSyncPick.dataset.honorsSyncPlayer);
    return;
  }

  if (e.target.closest('#btnHonorsQuickSync')) {
    const q = String(state.honors.quickSyncQuery || '').trim();
    const matchRes = matchOfficialSyncPlayers(q);
    if (matchRes.exactTag) {
      applyOfficialPlayerSync(matchRes.exactTag);
    } else if (matchRes.total === 1 && matchRes.matches[0]?.tag) {
      applyOfficialPlayerSync(matchRes.matches[0].tag);
    } else if (matchRes.total >= 2) {
      const slot = document.getElementById('honorsQuickSyncResultsSlot');
      if (slot) slot.innerHTML = renderHonorsQuickSyncMatchesHtml();
      showToast(`匹配到 ${matchRes.total} 位成员，请从下方点选你的账号`);
    } else if (q) {
      applyOfficialPlayerSync(q);
    } else {
      showToast('请输入你的游戏昵称或 #标签（如 #QCLJJRU08）');
    }
    return;
  }

  const growthMetricBtn = e.target.closest('[data-growth-metric]');
  if (growthMetricBtn) {
    const nextMetric = growthMetricBtn.dataset.growthMetric;
    if (nextMetric === 'overallPct' || nextMetric === 'heroSum' || nextMetric === 'readyEpics') {
      state.honors.growthMetric = nextMetric;
      renderCurrentView();
    }
    return;
  }

  const boardSortBtn = e.target.closest('[data-honors-board-sort]');
  if (boardSortBtn) {
    state.allianceShared.honorsSort = boardSortBtn.dataset.honorsBoardSort || 'overallPct';
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnUpsertHonorBoard')) {
    handleUpsertHonorBoard();
    return;
  }

  if (e.target.closest('#btnDeleteHonorBoard')) {
    handleDeleteHonorBoard();
    return;
  }

  if (e.target.closest('#btnGoLoginForHonorBoard')) {
    state.activeTab = 'village';
    state.villageSubTab = 'vault';
    persistState();
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast('登录云端账号后即可上榜 13 盟首领荣誉排行榜');
    return;
  }

  const inspectHonorPlayerBtn = e.target.closest('[data-inspect-honor-player]');
  if (inspectHonorPlayerBtn) {
    const targetTag = normalizeTag(inspectHonorPlayerBtn.dataset.inspectHonorPlayer);
    if (targetTag) {
      state.activeTab = 'clan';
      state.clanSubTab = 'audit';
      state.clanAuditTab = 'player';
      state.intel.playerPowerMode = 'recruit';
      state.intel.recruitInput = targetTag;
      persistState();
      handleRunRecruitCheck();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }

  if (e.target.closest('#btnFetchHonorsHighlights')) {
    handleFetchHonorsHighlights();
    return;
  }

  if (e.target.closest('#btnOpenHonorPoster')) {
    openHonorPosterModal();
    return;
  }

  const posterThemeBtn = e.target.closest('[data-poster-theme]');
  if (posterThemeBtn) {
    renderHonorPosterInModal(posterThemeBtn.dataset.posterTheme);
    return;
  }

  if (e.target.closest('#btnDownloadHonorPoster')) {
    if (state.honors.posterDataUrl) {
      downloadPosterPng(state.honors.posterDataUrl, state.honors.posterFilename || 'coc-honor-poster.png');
      showToast('高清战绩海报已开始下载');
    }
    return;
  }

  const honorBadgeBtn = e.target.closest('[data-honor-badge]');
  if (honorBadgeBtn) {
    const id = honorBadgeBtn.dataset.honorBadge;
    state.honors.selectedBadgeId = state.honors.selectedBadgeId === id ? '' : id;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnToggleMomentForm')) {
    state.honors.showMomentForm = !state.honors.showMomentForm;
    if (state.honors.showMomentForm && !state.honors.momentDateDraft) {
      state.honors.momentDateDraft = new Date().toISOString().slice(0, 10);
    }
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnAddCustomMoment')) {
    const title = toSafeString(state.honors.momentTitleDraft, 100);
    if (!title) {
      showToast('请输入高光标题');
      return;
    }
    const date = toSafeString(state.honors.momentDateDraft, 20) || new Date().toISOString().slice(0, 10);
    const note = toSafeString(state.honors.momentNoteDraft, 300);
    const nowIso = new Date().toISOString();
    state.customMoments = sanitizeCustomMoments([
      {
        id: `mom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        date,
        note,
        createdAt: nowIso,
        updatedAt: nowIso
      },
      ...state.customMoments
    ]);
    state.honors.momentTitleDraft = '';
    state.honors.momentNoteDraft = '';
    state.honors.showMomentForm = false;
    persistState();
    renderCurrentView();
    showToast('已记入你的高光手账');
    return;
  }

  const delMomentBtn = e.target.closest('[data-del-moment]');
  if (delMomentBtn) {
    const id = delMomentBtn.dataset.delMoment;
    state.customMoments = state.customMoments.filter((m) => m.id !== id);
    persistState();
    renderCurrentView();
    showToast('已删除该条高光记录');
    return;
  }

  // 静默就绪邮箱密码云同步交互
  const cloudModeBtn = e.target.closest('[data-cloud-mode]');
  if (cloudModeBtn) {
    state.cloud.mode = cloudModeBtn.dataset.cloudMode === 'signup' ? 'signup' : 'signin';
    state.cloud.error = '';
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnCloudAuthSubmit')) {
    handleCloudAuthSubmit();
    return;
  }

  if (e.target.closest('#btnCloudSyncNow')) {
    runCloudSyncNow({ silent: false });
    return;
  }

  if (e.target.closest('#btnCloudSignOut')) {
    handleCloudSignOut();
    return;
  }

  // 私藏链接与收藏
  if (e.target.closest('#btnSaveCustomLink')) {
    const parsed = parseShareLink(state.vaultPasteDraft);
    if (!parsed.valid) {
      showToast(parsed.reason || '请输入有效链接');
      return;
    }
    const safeUrl = sanitizeClashShareUrl(parsed.url);
    if (!safeUrl) {
      showToast('仅支持保存官方 https://link.clashofclans.com/ 分享链接');
      return;
    }
    state.customLinks.unshift({
      id: `vault_${Date.now()}`,
      title:
        state.vaultTitleDraft.trim() ||
        `${parsed.townHall ? `TH${parsed.townHall} ` : ''}${parsed.kind === 'army' ? '自存配兵' : '自存阵型'}`,
      note: state.vaultNoteDraft.trim(),
      url: safeUrl,
      kind: parsed.kind,
      village: parsed.village,
      townHall: toSafeInt(parsed.townHall, 0, 19, toSafeInt(state.profile.townHall, 1, 19, 19)),
      createdAt: new Date().toISOString().slice(0, 10)
    });
    state.vaultPasteDraft = '';
    state.vaultTitleDraft = '';
    state.vaultNoteDraft = '';
    persistState();
    renderCurrentView();
    showToast('已存入私藏链接库');
    return;
  }

  const delCustom = e.target.closest('[data-del-custom]');
  if (delCustom) {
    state.customLinks = state.customLinks.filter((c) => c.id !== delCustom.dataset.delCustom);
    persistState();
    renderCurrentView();
    showToast('已删除');
    return;
  }

  if (e.target.closest('#btnToggleRestoreBox')) {
    state.showRestoreBox = !state.showRestoreBox;
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnApplyRestoreBackup')) {
    try {
      const obj = JSON.parse(state.restoreJsonDraft.trim());
      const clean = sanitizeBackupPayload(obj, state.profile);
      if (clean.profile) {
        state.profile = clean.profile;
        state.parsedVillage = buildParsedVillageSnapshot(state.profile);
      }
      if (Array.isArray(clean.favoriteIds)) state.favoriteIds = clean.favoriteIds;
      if (Array.isArray(clean.customLinks)) state.customLinks = clean.customLinks;
      if (clean.warPlansByClan && typeof clean.warPlansByClan === 'object') {
        state.allianceShared.warPlansByClan = {};
        Object.entries(clean.warPlansByClan).forEach(([tag, rows]) => {
          state.allianceShared.warPlansByClan[tag] = rows.map((p) => ({ ...p }));
        });
      }
      if (clean.warPlanDirtyByClan && typeof clean.warPlanDirtyByClan === 'object') {
        state.allianceShared.warPlanDirtyByClan = { ...clean.warPlanDirtyByClan };
      }
      if (typeof clean.clanTag === 'string') {
        switchActiveClan(clean.clanTag, { persist: false, savePreviousDraft: false });
      }
      if (typeof clean.enemyClanTag === 'string') state.enemyClanTag = clean.enemyClanTag;
      if (Array.isArray(clean.blacklist)) state.blacklist = clean.blacklist;
      const restoredActiveTag = normalizeTag(state.clanTag || state.intel.warSearchTag);
      if (
        restoredActiveTag &&
        clean.warPlanDirtyByClan?.[restoredActiveTag] &&
        Array.isArray(clean.warPlansByClan?.[restoredActiveTag])
      ) {
        state.warPlans = clean.warPlansByClan[restoredActiveTag].map((p) => ({ ...p }));
        state.allianceShared.warPlansByClan[restoredActiveTag] = state.warPlans.map((p) => ({ ...p }));
        state.allianceShared.warPlanDirtyByClan[restoredActiveTag] = true;
      } else if (Array.isArray(clean.warPlans)) {
        state.warPlans = clean.warPlans;
        if (clean.warPlans.length > 0 || Boolean(restoredActiveTag && clean.warPlanDirtyByClan?.[restoredActiveTag])) {
          markActiveWarPlanDirty();
        }
      }
      if (Array.isArray(clean.donationRecords)) state.donationRecords = clean.donationRecords;
      if (clean.donationMinGoal !== undefined) {
        state.donationMinGoal = clean.donationMinGoal;
      }
      if (Array.isArray(clean.growthSnapshots)) state.growthSnapshots = clean.growthSnapshots;
      if (Array.isArray(clean.customMoments)) state.customMoments = clean.customMoments;
      if (clean.honorsCacheByTag && typeof clean.honorsCacheByTag === 'object') {
        state.honors.cacheByTag = mergeHonorsCacheByTag(
          state.honors.cacheByTag,
          clean.honorsCacheByTag,
          HONORS_CACHE_MAX_TAGS
        );
      }
      recomputeSpyResultsWithBlacklist();
      state.restoreJsonDraft = '';
      state.showRestoreBox = false;
      persistState();
      renderCurrentView();
      maybeAutoRefreshHonorsHighlights();
      showToast(
        clean.rejectedLinksCount > 0
          ? `备份已恢复（已拦截清洗 ${clean.rejectedLinksCount} 条非法链接）`
          : '个人配置与首领管理备份已全部恢复！'
      );
    } catch (err) {
      showToast('备份 JSON 无效，请确认完整粘贴');
    }
    return;
  }

  if (e.target.closest('#btnExportBackup')) {
    const backup = JSON.stringify(
      {
        profile: state.profile,
        favoriteIds: state.favoriteIds,
        customLinks: state.customLinks,
        growthSnapshots: state.growthSnapshots,
        customMoments: state.customMoments,
        honorsCacheByTag: state.honors.cacheByTag,
        clanTag: state.clanTag,
        enemyClanTag: state.enemyClanTag,
        blacklist: state.blacklist,
        warPlans: state.warPlans,
        warPlansByClan: state.allianceShared.warPlansByClan,
        warPlanDirtyByClan: state.allianceShared.warPlanDirtyByClan,
        donationRecords: state.donationRecords,
        donationMinGoal: state.donationMinGoal
      },
      null,
      2
    );
    copyText(backup, '全量配置与部落管理数据 JSON 已复制，可发给副首领共享');
    return;
  }

  const copyAllianceBriefBtn = e.target.closest('[data-copy-alliance-brief]');
  if (copyAllianceBriefBtn) {
    const brief = state.allianceAiBrief?.dailyBrief;
    const textToCopy = appendShareFooter(String(brief?.copyText || brief?.content || '').trim());
    if (textToCopy) {
      copyText(textToCopy, '战报简评已复制，可直接发群！');
    }
    return;
  }

  const copyBtn = e.target.closest('[data-copy-url]');
  if (copyBtn) {
    copyText(copyBtn.dataset.copyUrl, '已复制到剪贴板');
    return;
  }

  const favBtn = e.target.closest('[data-toggle-fav]');
  if (favBtn) {
    const id = favBtn.dataset.toggleFav;
    const exists = state.favoriteIds.includes(id);
    state.favoriteIds = exists
      ? state.favoriteIds.filter((x) => x !== id)
      : [id, ...state.favoriteIds];
    persistState();
    renderCurrentView();
    syncArmyModalFavButton(id);
    showToast(exists ? '已取消收藏' : '已加入私藏');
  }
});

// 下拉选择与数值失焦提交事件
document.addEventListener('change', (e) => {
  const t = e.target;
  if (!t) return;

  if (t.id === 'selectFireballLv') {
    state.equipCalc.fireballLevel = Number(t.value);
    renderCurrentView();
  } else if (t.id === 'selectEquipEqLv') {
    state.equipCalc.eqLevel = Number(t.value);
    renderCurrentView();
  } else if (t.id === 'selectEquipZapLv') {
    state.equipCalc.lightningLevel = Number(t.value);
    renderCurrentView();
  } else if (t.id === 'selectArrowLv') {
    state.equipCalc.arrowLevel = Number(t.value);
    renderCurrentView();
  } else if (t.id === 'selectSpearLv') {
    state.equipCalc.spearLevel = Number(t.value);
    renderCurrentView();
  } else if (t.id === 'selectOreFrom') {
    state.oreCalc.fromLevel = Number(t.value);
    renderCurrentView();
  } else if (t.id === 'selectOreTo') {
    state.oreCalc.toLevel = Number(t.value);
    renderCurrentView();
  } else if (t.id === 'selectOreLeague') {
    state.oreCalc.leagueId = t.value;
    renderCurrentView();
  } else if (t.id === 'blCatSelect') {
    state.intel.blCatDraft = t.value;
  } else if (t.id === 'blShareToAllianceCheck') {
    state.allianceShared.blShareToAlliance = Boolean(t.checked);
    renderCurrentView();
  } else if (t.id === 'selectAllianceClan') {
    const normTag = normalizeTag(t.value);
    if (!normTag) return;
    switchActiveClan(normTag, { persist: true });
    const matchedClan = state.allianceClans.find((c) => c.tag === normTag);
    if (state.clanSubTab === 'war') {
      handleFetchClanWar();
    } else {
      renderCurrentView();
    }
    showToast(`已切换兄弟部落：${matchedClan ? matchedClan.name : normTag} (${normTag})`);
  } else if (t.id === 'selectCwlSeason') {
    handleSelectCwlSeason(t.value);
  } else if (t.id === 'selectCwlBenchLeague') {
    const nextLeagueId = Number(t.value);
    state.cwlRefUi.leagueId = Number.isFinite(nextLeagueId) && nextLeagueId > 0 ? nextLeagueId : null;
    renderCurrentView();
  } else if (t.id === 'donationGoalInput') {
    state.donationMinGoal = Math.max(0, Number(t.value) || 0);
    persistState();
    renderCurrentView();
  } else if (t.dataset.donId && (t.dataset.donField === 'donated' || t.dataset.donField === 'received')) {
    const row = state.donationRecords.find((r) => r.id === t.dataset.donId);
    if (row) {
      row[t.dataset.donField] = Math.max(0, Math.floor(Number(t.value) || 0));
      persistState();
      renderCurrentView();
    }
  } else if (t.id === 'inputValueDays') {
    const val = Math.max(0.5, Math.min(30, Number(t.value) || 10));
    state.valueCalc.upgradeDays = val;
    renderCurrentView();
  }
});

// 键盘 ESC 关闭预览弹窗 & 回车发送 AI 军师提问 & 回车/空格打开聚焦配兵详情
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closePreviewModal();
    return;
  }
  if (
    e.target?.id === 'advisorPromptInput' &&
    e.key === 'Enter' &&
    !e.shiftKey &&
    !e.isComposing &&
    !state.isComposing
  ) {
    e.preventDefault();
    handleSendAdvisorQuestion();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('.army-card-clickzone[data-open-army-detail]')) {
    e.preventDefault();
    openArmyDetailModal(e.target.dataset.openArmyDetail);
  }
});

// 同步折叠抽屉展开状态，避免内部编辑或勾选触发重绘时意外收起
document.addEventListener(
  'toggle',
  (e) => {
    const t = e.target;
    if (!t || t.tagName !== 'DETAILS') return;
    if (t.id === 'drawerVillageJson') {
      state.villageOpenJsonDrawer = Boolean(t.open);
    } else if (t.id === 'drawerVillageManual') {
      state.villageOpenManualDrawer = Boolean(t.open);
    } else if (t.id === 'customDonationDetails') {
      state.openCustomDonationDrawer = Boolean(t.open);
    } else if (t.id === 'drawerAdminManager') {
      state.openAdminManagerDrawer = Boolean(t.open);
    } else if (t.id === 'drawerOverviewCwlBench') {
      state.cwlRefUi.overviewOpen = Boolean(t.open);
    }
  },
  true
);

// 中文输入法防打断 + 局部 DOM 刷新（绝不重建输入框丢焦点）
document.addEventListener('compositionstart', () => {
  state.isComposing = true;
});

document.addEventListener('compositionend', (e) => {
  state.isComposing = false;
  if (e.target && e.target.id === 'layoutSearchInput') {
    state.layoutFilter.keyword = e.target.value;
    const wrap = document.getElementById('layoutGridWrap');
    if (wrap) wrap.innerHTML = renderLayoutCardsBlock();
  } else if (e.target && e.target.id === 'vaultPasteInput') {
    state.vaultPasteDraft = e.target.value;
    const slot = document.getElementById('vaultPreviewSlot');
    if (slot) slot.innerHTML = renderVaultPreviewBadges();
  } else if (e.target && e.target.id === 'blSearchInput') {
    state.intel.blSearch = e.target.value;
    const wrap = document.getElementById('blacklistListWrap');
    if (wrap) wrap.innerHTML = renderBlacklistListBlock();
  } else if (e.target && e.target.id === 'officialPlayerSearchInput') {
    state.officialSyncQuery = e.target.value;
    const slot = document.getElementById('officialPlayerResultsSlot');
    if (slot) slot.innerHTML = renderOfficialSyncMatchesHtml();
  } else if (e.target && e.target.id === 'honorsQuickSyncInput') {
    state.honors.quickSyncQuery = e.target.value;
    const slot = document.getElementById('honorsQuickSyncResultsSlot');
    if (slot) slot.innerHTML = renderHonorsQuickSyncMatchesHtml();
  } else if (e.target && e.target.id === 'allianceMemberSearchInput') {
    state.allianceSearchQuery = e.target.value;
    const clearBtn = document.getElementById('btnClearAllianceSearch');
    if (clearBtn) clearBtn.classList.toggle('hidden', !e.target.value.trim());
    const slot = document.getElementById('allianceSearchResultsSlot');
    if (slot) slot.innerHTML = renderAllianceMemberSearchResultsHtml();
  } else if (e.target && e.target.id === 'spyPlayersInput') {
    state.intel.spyPlayerInput = e.target.value;
    const slot = document.getElementById('spySuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('spy', e.target.value);
  } else if (e.target && e.target.id === 'recruitPlayerInput') {
    state.intel.recruitInput = e.target.value;
    const slot = document.getElementById('recruitSuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('recruit', e.target.value);
  } else if (e.target && e.target.id === 'legendPlayerInput') {
    state.intel.legendInput = e.target.value;
    const slot = document.getElementById('legendSuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('legend', e.target.value);
  } else if (e.target && e.target.id === 'legendTopSearchInput') {
    state.legendTopUi.query = e.target.value;
    state.legendTopUi.page = 1;
    const slot = document.getElementById('legendTopResultsSlot');
    if (slot) slot.innerHTML = renderLegendTop200ResultsHtml();
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (!t) return;

  if (t.id === 'layoutSearchInput') {
    state.layoutFilter.keyword = t.value;
    state.layoutPage = 1;
    if (state.isComposing) return;
    const wrap = document.getElementById('layoutGridWrap');
    if (wrap) wrap.innerHTML = renderLayoutCardsBlock();
  } else if (t.id === 'allianceMemberSearchInput') {
    state.allianceSearchQuery = t.value;
    const clearBtn = document.getElementById('btnClearAllianceSearch');
    if (clearBtn) clearBtn.classList.toggle('hidden', !t.value.trim());
    if (state.isComposing) return;
    const slot = document.getElementById('allianceSearchResultsSlot');
    if (slot) slot.innerHTML = renderAllianceMemberSearchResultsHtml();
  } else if (t.id === 'officialPlayerSearchInput') {
    state.officialSyncQuery = t.value;
    if (state.isComposing) return;
    const slot = document.getElementById('officialPlayerResultsSlot');
    if (slot) slot.innerHTML = renderOfficialSyncMatchesHtml();
  } else if (t.id === 'honorsQuickSyncInput') {
    state.honors.quickSyncQuery = t.value;
    if (state.isComposing) return;
    const slot = document.getElementById('honorsQuickSyncResultsSlot');
    if (slot) slot.innerHTML = renderHonorsQuickSyncMatchesHtml();
  } else if (t.id === 'adminEmailInput') {
    state.allianceShared.adminEmailDraft = t.value;
  } else if (t.id === 'adminNicknameInput') {
    state.allianceShared.adminNicknameDraft = t.value;
  } else if (t.id === 'adminClanTagInput') {
    state.allianceShared.adminClanTagDraft = t.value;
  } else if (t.id === 'villageJsonInput') {
    state.villageJsonDraft = t.value;
  } else if (t.id === 'villageClanTagInput') {
    state.villageClanTagDraft = t.value;
  } else if (t.id === 'restoreJsonInput') {
    state.restoreJsonDraft = t.value;
  } else if (t.id === 'vaultPasteInput') {
    state.vaultPasteDraft = t.value;
    if (state.isComposing) return;
    const slot = document.getElementById('vaultPreviewSlot');
    if (slot) slot.innerHTML = renderVaultPreviewBadges();
  } else if (t.id === 'vaultTitleInput') {
    state.vaultTitleDraft = t.value;
  } else if (t.id === 'vaultNoteInput') {
    state.vaultNoteDraft = t.value;
  } else if (t.id === 'momentTitleInput') {
    state.honors.momentTitleDraft = t.value;
  } else if (t.id === 'momentDateInput') {
    state.honors.momentDateDraft = t.value;
  } else if (t.id === 'momentNoteInput') {
    state.honors.momentNoteDraft = t.value;
  } else if (t.id === 'cloudEmailInput') {
    state.cloud.emailDraft = t.value;
  } else if (t.id === 'cloudPasswordInput') {
    state.cloud.passwordDraft = t.value;
  } else if (t.id === 'advisorPromptInput') {
    state.aiAdvisor.draft = t.value;
    t.style.height = 'auto';
    t.style.height = `${Math.min(108, Math.max(40, t.scrollHeight))}px`;
  } else if (t.id === 'rangeSpearDps') {
    state.equipCalc.championDps = Number(t.value);
    const lbl = document.getElementById('spearDpsLabel');
    if (lbl) lbl.textContent = `${state.equipCalc.championDps} DPS`;
    const slot = document.getElementById('equipResultSlot');
    if (slot) slot.innerHTML = renderEquipResultParts().heroHtml;
  } else if (t.id === 'rangeOreWinRate') {
    state.oreCalc.warWinRate = Number(t.value);
    const lbl = document.getElementById('oreWinRateLabel');
    if (lbl) lbl.textContent = `${state.oreCalc.warWinRate}%`;
    const slot = document.getElementById('oreResultSlot');
    if (slot) slot.innerHTML = renderOreResultBlock();
  } else if (t.id === 'rangeValueDays') {
    state.valueCalc.upgradeDays = Number(t.value);
    const lbl = document.getElementById('valueDaysLabel');
    if (lbl) lbl.textContent = `${state.valueCalc.upgradeDays} 天`;
    const numInp = document.getElementById('inputValueDays');
    if (numInp) numInp.value = state.valueCalc.upgradeDays;
    const parts = renderValueResultParts();
    const heroSlot = document.getElementById('valueHeroSlot');
    if (heroSlot) heroSlot.innerHTML = parts.heroHtml;
    const detailSlot = document.getElementById('valueDetailSlot');
    if (detailSlot) detailSlot.innerHTML = parts.detailHtml;
  } else if (t.id === 'spyOwnClanInput') {
    switchActiveClan(t.value, { persist: true });
  } else if (t.id === 'spyEnemyClanInput') {
    state.enemyClanTag = t.value;
    persistState();
  } else if (t.id === 'spyPlayersInput') {
    state.intel.spyPlayerInput = t.value;
    if (state.isComposing) return;
    const slot = document.getElementById('spySuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('spy', t.value);
  } else if (t.id === 'warClanTagInput') {
    state.intel.warSearchTag = t.value;
  } else if (t.id === 'recruitPlayerInput') {
    state.intel.recruitInput = t.value;
    if (state.isComposing) return;
    const slot = document.getElementById('recruitSuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('recruit', t.value);
  } else if (t.id === 'legendPlayerInput') {
    state.intel.legendInput = t.value;
    if (state.isComposing) return;
    const slot = document.getElementById('legendSuggestSlot');
    if (slot) slot.innerHTML = renderAuditAllySuggestHtml('legend', t.value);
  } else if (t.id === 'legendTopSearchInput') {
    const curTab = state.legendTopUi.tab || 'players';
    state.legendTopUi.queries ||= { players: '', clans: '', countries: '' };
    state.legendTopUi.queries[curTab] = t.value;
    state.legendTopUi.query = t.value;
    state.legendTopUi.page = 1;
    if (state.isComposing) return;
    const slot = document.getElementById('legendTopResultsSlot');
    if (slot) slot.innerHTML = renderLegendTop200ResultsHtml();
  } else if (t.id === 'donBatchInput') {
    state.intel.donBatchDraft = t.value;
  } else if (t.id === 'blTagInput') {
    state.intel.blTagDraft = t.value;
  } else if (t.id === 'blNameInput') {
    state.intel.blNameDraft = t.value;
  } else if (t.id === 'blReasonInput') {
    state.intel.blReasonDraft = t.value;
  } else if (t.id === 'blSearchInput') {
    state.intel.blSearch = t.value;
    if (state.isComposing) return;
    const wrap = document.getElementById('blacklistListWrap');
    if (wrap) wrap.innerHTML = renderBlacklistListBlock();
  } else if (t.dataset.wpId && t.dataset.wpField) {
    const row = state.warPlans.find((p) => p.id === t.dataset.wpId);
    if (row) {
      row[t.dataset.wpField] = t.value;
      markActiveWarPlanDirty();
      persistState();
    }
  } else if (t.dataset.donId && t.dataset.donField) {
    const row = state.donationRecords.find((r) => r.id === t.dataset.donId);
    if (row) {
      if (t.dataset.donField === 'name') {
        row.name = t.value;
      } else {
        row[t.dataset.donField] = Math.max(0, Math.floor(Number(t.value) || 0));
        const kpiSlot = document.getElementById('donationKpiSlot');
        if (kpiSlot) kpiSlot.innerHTML = renderDonationKpiAndRows().kpiHtml;
      }
      persistState();
    }
  }
});

applyUrlHashRoute();
renderCurrentView();
loadDynamicGameStats();
loadCloudSyncedLayouts();
loadCloudSyncedArmies();
loadLiveArmiesAi();
loadOfficialNews();
loadAllianceData();
loadAllianceAiBrief();
loadGlobalMeta();
loadAllianceSharedPublicData();
if (isCloudSyncConfigured() && state.cloudSession?.accessToken) {
  runCloudSyncNow({ silent: true });
  loadAllianceAuthedData();
} else {
  maybeAutoRefreshHonorsHighlights();
}
window.addEventListener('hashchange', () => {
  if (applyUrlHashRoute()) {
    renderCurrentView();
    maybeAutoRefreshHonorsHighlights();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});
document.addEventListener('focusout', (e) => {
  if (!state.honors.pendingRender) return;
  const nextFocus = e?.relatedTarget;
  // 若焦点正要移到按钮/链接上，延迟更长等待点击事件先完成，避免 DOM 重绘吞掉点击
  const delayMs =
    nextFocus && typeof nextFocus.closest === 'function' && nextFocus.closest('button, a, summary, [role="button"]')
      ? 240
      : 160;
  setTimeout(() => {
    if (!state.honors.pendingRender) return;
    if (isUserEditingField() || state.honors.showMomentForm) return;
    state.honors.pendingRender = false;
    if (state.activeTab === 'village' && state.villageSubTab === 'honors') {
      renderCurrentView();
    }
  }, delayMs);
});
