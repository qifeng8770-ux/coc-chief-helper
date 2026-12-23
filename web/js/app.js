import {
  HERO_EQUIPMENTS,
  KEY_DEFENSES,
  FALLBACK_LAYOUTS,
  GLOBAL_ARMIES,
  ALL_EQUIPMENT_ID_MAP
} from './data/game-data.js?v=20261223-12';
import { getTroopIcon, getSpellIcon } from './data/unit-icons.js?v=20261223-12';
import {
  SAMPLE_EXPORT_JSON,
  formatSeconds,
  parseVillageExportJson
} from './core/village-parser.js?v=20261223-7';
import {
  BUILDINGS,
  LIGHTNING_DAMAGE,
  EARTHQUAKE_PERCENT,
  applyDynamicGameStats,
  calculatePlan
} from './core/zap-quake.js?v=20261223-7';
import {
  STAGE_OPTIONS,
  PLAYSTYLE_OPTIONS,
  getUpgradeAdvice
} from './core/upgrade-advisor.js?v=20261223-7';
import { parseShareLink } from './core/link-parser.js?v=20261223-7';

const STORAGE_KEY = 'coc_global_web_state_v1';
const LAYOUTS_PER_PAGE = 12;
const ARMIES_PER_PAGE = 6;
const NEWS_PER_PAGE = 6;

const NAV_ITEMS = [
  {
    id: 'layouts',
    label: '阵型库',
    heading: '国际服阵型库',
    sub: '点一下直达游戏导入 · 每日云端自动同步高赞新阵',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 22 8.5 12 15 2 8.5 12 2"/><polyline points="2 15.5 12 22 22 15.5"/></svg>'
  },
  {
    id: 'armies',
    label: '配兵库',
    heading: '热门配兵库',
    sub: '自动排雷你缺少的史诗装备与躺王条件 · 一键直达配兵',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/></svg>'
  },
  {
    id: 'calculator',
    label: '闪震计算',
    heading: '闪震法术计算器',
    sub: '精准计入地震递减机制 · 部落战前一眼算出最少法术格',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>'
  },
  {
    id: 'village',
    label: '我的村庄',
    heading: '村庄现状与升级规划',
    sub: '粘贴游戏导出 JSON 自动识别缺啥装备/防御 · 生成 T0→T2 升级顺序',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></svg>'
  },
  {
    id: 'vault',
    label: '私藏链接',
    heading: '私藏链接与收藏夹',
    sub: '粘贴群聊/Reddit/B站链接秒归档 · 支持导出 JSON 备份发朋友',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>'
  }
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

const state = {
  activeTab: 'layouts',
  layouts: [...FALLBACK_LAYOUTS],
  armies: [...GLOBAL_ARMIES],
  syncMeta: { source: '内置精选', updatedAt: '待云端首次同步' },
  officialNews: [],
  newsUpdatedAt: '',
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
    village: 'all',
    townHall: 'all',
    category: 'all',
    keyword: '',
    matchMyDefenses: false
  },

  // 配兵库筛选
  armyFilter: {
    townHall: 'all',
    style: 'all',
    showExcludeDrawer: false
  },

  // 闪震计算器状态
  calc: {
    buildingId: 'spiky_tower',
    buildingLevel: 2,
    lightningLevel: 14,
    earthquakeLevel: 8
  },

  // 玩家个人村庄现状（持久化）
  profile: {
    tag: persisted.profile?.tag || '',
    townHall: Number(persisted.profile?.townHall || 19),
    stage: persisted.profile?.stage || 'fresh_th',
    playstyle: persisted.profile?.playstyle || 'war',
    missingItems: Array.isArray(persisted.profile?.missingItems)
      ? persisted.profile.missingItems
      : [],
    missingDefenses: Array.isArray(persisted.profile?.missingDefenses)
      ? persisted.profile.missingDefenses
      : [],
    heroes: Array.isArray(persisted.profile?.heroes) ? persisted.profile.heroes : [],
    activeUpgrades: Array.isArray(persisted.profile?.activeUpgrades)
      ? persisted.profile.activeUpgrades
      : [],
    readyEpics: Array.isArray(persisted.profile?.readyEpics) ? persisted.profile.readyEpics : [],
    lowLevelEpics: Array.isArray(persisted.profile?.lowLevelEpics)
      ? persisted.profile.lowLevelEpics
      : [],
    underleveledDefenses: Array.isArray(persisted.profile?.underleveledDefenses)
      ? persisted.profile.underleveledDefenses
      : [],
    unknownNewEquipments: Array.isArray(persisted.profile?.unknownNewEquipments)
      ? persisted.profile.unknownNewEquipments
      : [],
    importedAt: Number(persisted.profile?.importedAt || 0)
  },

  // 收藏与私藏链接（持久化）
  favoriteIds: Array.isArray(persisted.favoriteIds) ? persisted.favoriteIds : [],
  customLinks: Array.isArray(persisted.customLinks) ? persisted.customLinks : [],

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
  isComposing: false
};

function getLiveRemainingSec(timerSec) {
  const base = Number(timerSec || 0);
  if (base <= 0) return 0;
  if (!state.profile.importedAt) return base;
  const elapsed = Math.floor((Date.now() - state.profile.importedAt) / 1000);
  return Math.max(0, base - Math.max(0, elapsed));
}

function persistState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        profile: state.profile,
        favoriteIds: state.favoriteIds,
        customLinks: state.customLinks
      })
    );
  } catch (err) {
    // 忽略隐私模式存储限制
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
  }, 2200);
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
      // 有真实阵型数据时直接替换掉演示占位数据，彻底避免点到无效示例链接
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
      if (state.activeTab === 'layouts' || state.activeTab === 'vault') {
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
      if (state.activeTab === 'armies' || state.activeTab === 'vault') {
        renderCurrentView();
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
    // 将云端新发现的装备 ID 自动注入全局装备表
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
      state.newsUpdatedAt = json.updatedAt || '';
      if (state.activeTab === 'layouts') {
        renderCurrentView();
      }
    }
  } catch (err) {
    // 忽略无公告文件
  }
}

function openNewsModal() {
  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  body.classList.add('modal-panel-wide');

  const allItems = state.officialNews;
  const tagOptions = ['all', '版本更新', '官方活动', '官方视频', '官方公告'];
  const filtered =
    state.newsFilterTag === 'all'
      ? allItems
      : allItems.filter((n) => n.tag === state.newsFilterTag);

  const totalPages = Math.max(1, Math.ceil(filtered.length / NEWS_PER_PAGE));
  if (state.newsPage > totalPages) state.newsPage = totalPages;
  if (state.newsPage < 1) state.newsPage = 1;
  const start = (state.newsPage - 1) * NEWS_PER_PAGE;
  const visible = filtered.slice(start, start + NEWS_PER_PAGE);

  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px">
      <div style="min-width:0">
        <span class="pill pill-sapphire">官方动态 · 中文译览</span>
        <span style="font-size:11.5px;color:var(--text-muted);margin-left:6px">共 ${filtered.length} 条</span>
      </div>
      <button type="button" class="neu-pill-btn" id="btnCloseModal" style="padding:6px 14px;flex-shrink:0">关闭</button>
    </div>

    <div class="chip-strip-scroll" style="margin-bottom:14px">
      ${tagOptions
        .map(
          (t) => `<button type="button" class="chip ${state.newsFilterTag === t ? 'active-sapphire' : ''}" data-news-tag="${t}">${t === 'all' ? '全部动态' : t}</button>`
        )
        .join('')}
    </div>

    ${
      visible.length === 0
        ? '<div class="empty-box" style="padding:36px 16px"><div class="empty-title">该分类暂无公告</div></div>'
        : `<div class="news-grid">
             ${visible
               .map(
                 (n) => `
                 <a class="neu-card-sm news-card" href="${escapeHtml(n.url)}" target="_blank" rel="noopener">
                   <div class="news-cover-wrap">
                     <img class="news-thumb" src="${escapeHtml(n.thumbnail || './assets/layouts/war-grid.png')}" alt="${escapeHtml(n.titleZh || n.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='./assets/layouts/war-grid.png';" />
                     <div class="news-cover-badges">
                       <span class="glass-badge">${escapeHtml(n.tag || '官方公告')}</span>
                       <span class="glass-badge">${escapeHtml(n.publishDate || '')}</span>
                     </div>
                   </div>
                   <div class="news-body">
                     <div class="news-title">${escapeHtml(n.titleZh || n.title)}</div>
                     ${n.summaryZh ? `<div class="news-summary">${escapeHtml(n.summaryZh)}</div>` : ''}
                     <div class="news-foot">
                       <span>点击直达官方原文</span>
                       <span>↗</span>
                     </div>
                   </div>
                 </a>
               `
               )
               .join('')}
           </div>`
    }

    ${
      totalPages > 1
        ? `<div class="pagination-bar" style="margin-top:14px;padding:8px 4px 0">
             <button type="button" class="page-btn" data-news-page="${state.newsPage - 1}" ${state.newsPage <= 1 ? 'disabled' : ''}>上一页</button>
             <span style="font-size:12.5px;font-weight:700;color:var(--text-soft)">第 ${state.newsPage} / ${totalPages} 页</span>
             <button type="button" class="page-btn" data-news-page="${state.newsPage + 1}" ${state.newsPage >= totalPages ? 'disabled' : ''}>下一页</button>
           </div>`
        : ''
    }
  `;
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function renderChrome() {
  const desktopNav = document.getElementById('desktopNav');
  const mobileNav = document.getElementById('mobileNav');
  const currentNav = NAV_ITEMS.find((n) => n.id === state.activeTab) || NAV_ITEMS[0];

  // 仅首次挂载导航按钮，后续切换原地更新 active 类，彻底杜绝侧栏闪烁与重排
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
        <span>${escapeHtml(item.label)}</span>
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

  const missingEquipCount = state.profile.missingItems.length;
  const missingDefCount = state.profile.missingDefenses.length;
  document.getElementById('topProfileBadge').textContent =
    `TH${state.profile.townHall} · 缺${missingEquipCount}装/${missingDefCount}防`;

  const railSummary = document.getElementById('railProfileSummary');
  if (railSummary) {
    railSummary.innerHTML = `
      <div class="rail-profile-title">
        <span>当前村庄画像</span>
        <span class="pill pill-gold">TH${state.profile.townHall}</span>
      </div>
      <div>已排除缺失装备/条件：<strong>${missingEquipCount}</strong> 项</div>
      <div>未建/未合并防御：<strong>${missingDefCount}</strong> 类</div>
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

function renderLayoutCardsBlock() {
  const f = state.layoutFilter;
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
                <span class="glass-badge glass-badge-gold">${VILLAGE_PREFIX[item.village] || 'TH'}${item.townHall} · ${CATEGORY_LABEL[item.category] || '精选'}</span>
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
               <span class="pill pill-${escapeHtml(latestNews.tone || 'sapphire')}" style="flex-shrink:0">${escapeHtml(latestNews.tag || '官方动态')}</span>
               <span class="news-ticker-title">${escapeHtml(latestNews.titleZh || latestNews.title)}</span>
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
        ${thOptions
          .map(
            (th) => `<button type="button" class="chip ${String(f.townHall) === String(th) ? 'active-gold' : ''}" data-layout-th="${th}">${th === 'all' ? '全部等级' : th + '本'}</button>`
          )
          .join('')}
      </div>

      <div class="chip-strip-scroll">
        ${CATEGORY_OPTIONS.map(
          (c) => `<button type="button" class="chip ${f.category === c.key ? 'active-elixir' : ''}" data-layout-cat="${c.key}">${c.label}</button>`
        ).join('')}
        ${VILLAGE_OPTIONS.filter((v) => v.key !== 'all').map(
          (v) => `<button type="button" class="chip ${f.village === v.key ? 'active-sapphire' : ''}" data-layout-village="${f.village === v.key ? 'all' : v.key}">${v.label}</button>`
        ).join('')}
      </div>
    </div>

    <div id="layoutGridWrap">${renderLayoutCardsBlock()}</div>
  `;
}

function renderArmiesView() {
  const f = state.armyFilter;
  const missingSet = new Set(state.profile.missingItems);
  const favSet = new Set(state.favoriteIds);
  const thOptions = ['all', 19, 18, 17, 16, 15, 14, 13, 12];

  const scoped = state.armies.filter((a) => {
    if (f.townHall !== 'all' && Number(a.townHall) !== Number(f.townHall)) return false;
    if (f.style !== 'all' && a.style !== f.style) return false;
    return true;
  });

  const playable = scoped.filter((a) => {
    const reqs = [...(a.requiredEquipments || []), ...(a.requiredConditions || [])];
    return !reqs.some((r) => missingSet.has(r));
  });
  const excludedCount = scoped.length - playable.length;
  const totalPages = Math.max(1, Math.ceil(playable.length / ARMIES_PER_PAGE));
  if (state.armyPage > totalPages) state.armyPage = totalPages;
  if (state.armyPage < 1) state.armyPage = 1;
  const visibleArmies = playable.slice((state.armyPage - 1) * ARMIES_PER_PAGE, state.armyPage * ARMIES_PER_PAGE);
  const pageButtons = buildPageNumbers(state.armyPage, totalPages);

  return `
    <div class="neu-card filter-shell">
      <div class="chip-strip-scroll">
        ${thOptions
          .map(
            (th) => `<button type="button" class="chip ${String(f.townHall) === String(th) ? 'active-elixir' : ''}" data-army-th="${th}">${th === 'all' ? '全部大本' : 'TH' + th}</button>`
          )
          .join('')}
      </div>

      <div class="chip-strip-scroll">
        ${STYLE_OPTIONS.map(
          (s) => `<button type="button" class="chip ${f.style === s.key ? 'active-gold' : ''}" data-army-style="${s.key}">${s.label}</button>`
        ).join('')}
      </div>

      <div class="exclude-banner" id="btnToggleExcludeDrawer">
        <div style="min-width:0">
          <span class="pill pill-gold" style="margin-right:6px">缺装备排雷</span>
          <strong style="font-size:12.5px">
            ${
              missingSet.size === 0
                ? '勾选缺少的装备/躺王状态，自动过滤玩不了的流派'
                : `已排除 ${missingSet.size} 项（隐藏 ${excludedCount} 套）`
            }
          </strong>
        </div>
        <span style="font-size:12px;font-weight:700;color:var(--gold);flex-shrink:0">
          ${f.showExcludeDrawer ? '收起 ▲' : '展开 ▼'}
        </span>
      </div>

      ${
        f.showExcludeDrawer
          ? `<div class="neu-inset exclude-drawer">
               <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-size:12px;color:var(--text-soft)">
                 <span>点选你【缺少】的装备或条件（与「我的村庄」双向同步）：</span>
                 ${missingSet.size > 0 ? '<button type="button" class="neu-pill-btn" id="btnClearMissingEquip" style="padding:4px 12px;font-size:12px">清空</button>' : ''}
               </div>
               <div class="chip-strip">
                 ${HERO_EQUIPMENTS.map((eq) => {
                   const active = missingSet.has(eq.key);
                   return `<button type="button" class="chip ${active ? 'active-danger' : ''}" data-toggle-missing="${eq.key}">${active ? '✕ 缺: ' : ''}${escapeHtml(eq.label)}</button>`;
                 }).join('')}
               </div>
             </div>`
          : ''
      }
    </div>

    <div class="result-meta-bar">
      <span>共 ${playable.length} 套可用配兵 · 第 ${state.armyPage}/${totalPages} 页</span>
      ${f.townHall !== 'all' || f.style !== 'all' ? '<button type="button" class="neu-pill-btn reset-filter-btn" id="btnResetArmyFilters">重置筛选</button>' : ''}
    </div>

    ${
      visibleArmies.length === 0
        ? `<div class="neu-card empty-box">
             <div class="empty-title">当前筛选条件下没有完全匹配的配兵</div>
             <div>放宽大本等级或调整「缺装备排雷」勾选，也可以试试全本通用的隐秘哥布林/雷龙流。</div>
           </div>`
        : `<div class="grid-cards">
            ${visibleArmies
              .map((army) => {
                const isFav = favSet.has(army.id);
                const reqLabels = [
                  ...(army.requiredEquipments || []),
                  ...(army.requiredConditions || [])
                ].map((k) => EQUIP_LABEL_MAP[k] || k);

                const affectedList = [];
                for (const u of army.troops) {
                  const b = state.troopBalanceMap[u.name];
                  if (b) {
                    affectedList.push({ name: u.name, ...b });
                  }
                }
                const hintStr = `${army.heroesHint || ''} ${army.title || ''}`;
                for (const [eqName, b] of Object.entries(state.equipmentBalanceMap || {})) {
                  const shortKey = eqName === '冰冻之箭' ? '冰箭' : eqName;
                  if (hintStr.includes(eqName) || hintStr.includes(shortKey)) {
                    affectedList.push({ name: eqName, ...b });
                  }
                }

                return `
                  <article class="neu-card army-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                        <span class="pill pill-gold">TH${army.townHall}</span>
                        ${army.source === 'live' ? `<span class="pill pill-sapphire">${escapeHtml(army.creator || '大神实测')}</span>` : `<span class="pill pill-elixir">${escapeHtml(army.difficulty)}</span>`}
                        ${
                          reqLabels.length === 0
                            ? '<span class="pill pill-emerald">零史诗</span>'
                            : `<span class="pill pill-crimson">需${reqLabels.length}项门槛</span>`
                        }
                      </div>
                      <span style="font-size:11.5px;font-weight:700;color:var(--text-muted)">${army.housingSpace}人口 · ${army.spellSpace}法术</span>
                    </div>

                    <div>
                      <h3 class="card-title">${escapeHtml(army.title)}</h3>
                    </div>

                    <div class="neu-inset unit-shelf">
                      <div class="unit-tiles">
                        ${army.troops
                          .map((u) => {
                            const bal = state.troopBalanceMap[u.name];
                            const icon = u.icon || getTroopIcon(u.name);
                            const balDot = bal
                              ? `<span class="unit-bal-dot ${bal.status}" title="${escapeHtml(bal.detail || '')}">${bal.status === 'buff' ? '↑' : '↓'}</span>`
                              : '';
                            const shortLabel = u.name.replace(/^超级/, '超').replace(/法术$/, '');
                            return `
                              <div class="unit-slot" title="${escapeHtml(u.name)} ×${u.count}${bal ? ` (${bal.status === 'buff' ? '增强' : '削弱'}: ${bal.detail})` : ''}">
                                <div class="unit-portrait-box">
                                  ${icon ? `<img class="unit-portrait" src="${escapeHtml(icon)}" alt="${escapeHtml(u.name)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" /><span class="unit-fallback-text" style="display:none">${escapeHtml(shortLabel.slice(0, 3))}</span>` : `<span class="unit-fallback-text">${escapeHtml(shortLabel.slice(0, 3))}</span>`}
                                  ${balDot}
                                  <span class="unit-qty-badge">×${u.count}</span>
                                </div>
                                <span class="unit-slot-name">${escapeHtml(shortLabel)}</span>
                              </div>
                            `;
                          })
                          .join('')}
                        ${army.spells
                          .map((s) => {
                            const icon = s.icon || getSpellIcon(s.name);
                            const shortLabel = s.name.replace(/法术$/, '');
                            return `
                              <div class="unit-slot" title="${escapeHtml(s.name)} ×${s.count}">
                                <div class="unit-portrait-box spell-box">
                                  ${icon ? `<img class="unit-portrait" src="${escapeHtml(icon)}" alt="${escapeHtml(s.name)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" /><span class="unit-fallback-text" style="display:none">${escapeHtml(shortLabel.slice(0, 3))}</span>` : `<span class="unit-fallback-text">${escapeHtml(shortLabel.slice(0, 3))}</span>`}
                                  <span class="unit-qty-badge">×${s.count}</span>
                                </div>
                                <span class="unit-slot-name">${escapeHtml(shortLabel)}</span>
                              </div>
                            `;
                          })
                          .join('')}
                        ${(() => {
                          const siegeIcon = getTroopIcon(army.siegeMachine);
                          const siegeShort = (army.siegeMachine || '攻城').split(/[（(\/]/)[0].trim().replace(/^攻城/, '');
                          return `
                            <div class="unit-slot" title="攻城机器：${escapeHtml(army.siegeMachine)}">
                              <div class="unit-portrait-box siege-box">
                                ${siegeIcon ? `<img class="unit-portrait" src="${escapeHtml(siegeIcon)}" alt="${escapeHtml(army.siegeMachine)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='block';" /><span class="unit-fallback-text" style="display:none">${escapeHtml(siegeShort.slice(0, 3))}</span>` : `<span class="unit-fallback-text">${escapeHtml(siegeShort.slice(0, 3))}</span>`}
                                <span class="unit-qty-badge">攻城</span>
                              </div>
                              <span class="unit-slot-name">${escapeHtml(siegeShort)}</span>
                            </div>
                          `;
                        })()}
                      </div>
                    </div>

                    <details class="army-details">
                      <summary>
                        <span>打法 / 装备建议${affectedList.length > 0 ? ` · ${affectedList.length}项增削` : ''}</span>
                        <span style="font-size:11px;opacity:0.75">展开 ▾</span>
                      </summary>
                      <div class="army-details-body">
                        <div><strong>思路：</strong>${escapeHtml(army.summary)}</div>
                        ${
                          affectedList.length > 0
                            ? `<div style="display:flex;flex-wrap:wrap;gap:6px">
                                 ${affectedList
                                   .map(
                                     (b) => `<span class="bal-tag ${b.status === 'buff' ? 'bal-buff' : 'bal-nerf'}">${escapeHtml(b.name)} ${b.status === 'buff' ? '↑增强' : '↓削弱'} · ${escapeHtml(b.detail)}</span>`
                                   )
                                   .join('')}
                               </div>`
                            : ''
                        }
                        ${reqLabels.length > 0 ? `<div><strong>所需条件：</strong>${reqLabels.map(escapeHtml).join('、')}</div>` : ''}
                        <div><strong>英雄装备：</strong>${escapeHtml(army.heroesHint)}</div>
                        <div><strong>平替说明：</strong>${escapeHtml(army.alternativeTip)}</div>
                        ${army.videoUrl ? `<div><a href="${escapeHtml(army.videoUrl)}" target="_blank" rel="noopener" style="color:var(--sapphire);font-weight:700">观看 ${escapeHtml(army.creator || '大神')} 原教学视频 ↗</a></div>` : ''}
                      </div>
                    </details>

                    <div class="card-actions" style="padding-top:2px">
                      <a class="neu-btn neu-btn-elixir primary-link" href="${escapeHtml(army.copyUrl)}" target="_blank" rel="noopener" data-direct-launch="${escapeHtml(army.copyUrl)}">
                        一键直达游戏配兵
                      </a>
                      <button type="button" class="neu-btn icon-btn" title="复制链接" data-copy-url="${escapeHtml(army.copyUrl)}">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                      </button>
                      <button type="button" class="neu-btn icon-btn ${isFav ? 'fav-on' : ''}" title="收藏" data-toggle-fav="${escapeHtml(army.id)}">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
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
    }
  `;
}

function renderCalculatorView() {
  const c = state.calc;
  const building = BUILDINGS.find((b) => b.id === c.buildingId) || BUILDINGS[0];
  const res = calculatePlan(c);

  return `
    <div class="calc-layout">
      <div>
        <div class="neu-card calc-result-hero">
          <div style="display:flex;justify-content:space-between;align-items:center">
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

          <div class="neu-inset" style="margin-top:16px;padding:12px 14px;font-size:12.5px;color:var(--text-soft)">
            <strong>实战提示：</strong>${escapeHtml(res.building.tip)}
          </div>
        </div>

        <div class="neu-card panel-card">
          <h3 class="panel-title">全部组合方案对比</h3>
          ${res.plans
            .map(
              (p, idx) => `
              <div class="neu-card-sm plan-compare-item ${idx === 0 ? 'best' : ''}">
                <div>
                  <div style="font-weight:700;font-size:14px">
                    ${escapeHtml(p.label)}
                    ${idx === 0 ? '<span class="pill pill-sapphire" style="margin-left:6px">推荐</span>' : ''}
                  </div>
                  <div style="font-size:12px;color:var(--text-soft);margin-top:3px">
                    地震 ${p.eqDamage} + 闪电 ${p.zapDamage} = ${p.totalDamage}（溢出 ${p.overkill}）
                  </div>
                </div>
                <strong style="font-size:17px;color:var(--sapphire)">${p.totalSpace} 格</strong>
              </div>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="neu-card panel-card">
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
    </div>
  `;
}

function renderVillageView() {
  const p = state.profile;
  const missingEquipSet = new Set(p.missingItems);
  const missingDefSet = new Set(p.missingDefenses);
  const advice = getUpgradeAdvice({
    townHall: p.townHall,
    stage: p.stage,
    playstyle: p.playstyle,
    missingItems: p.missingItems,
    missingDefenses: p.missingDefenses,
    underleveledDefenses: p.underleveledDefenses,
    lowLevelEpics: p.lowLevelEpics
  });

  const hasImported = (p.heroes && p.heroes.length > 0) || (p.activeUpgrades && p.activeUpgrades.length > 0);
  const liveUpgrades = (p.activeUpgrades || []).map((u) => {
    const rem = getLiveRemainingSec(u.timerSec);
    return { ...u, liveRem: rem, liveText: rem > 0 ? `剩 ${formatSeconds(rem)}` : '已完成 ✓' };
  });

  const importCardHtml = `
    <div class="neu-card panel-card">
      <div class="panel-head">
        <h3 class="panel-title">一键导入游戏「村庄数据 JSON」</h3>
        <div style="display:flex;gap:8px">
          <button type="button" class="neu-pill-btn" id="btnLoadSampleJson">填入 TH19 示例</button>
          ${hasImported ? `<button type="button" class="neu-pill-btn" id="btnToggleJsonImport">${state.showJsonImportBox ? '收起' : '更新 JSON'}</button>` : ''}
        </div>
      </div>
      ${
        state.showJsonImportBox || !hasImported
          ? `<div style="font-size:12.5px;color:var(--text-soft)">
               在国际服游戏内：<strong>设置 → 更多设置 → 导出数据（复制 JSON）</strong>，粘到下方纯本地解析，自动识别 19 本防御、6 位英雄躺王倒计时、43+ 件装备成型度，并同步你的真实法术等级到闪震计算器。
             </div>
             <textarea class="neu-inset json-textarea" id="villageJsonInput" placeholder="在此粘贴游戏内复制的 JSON 文本...">${escapeHtml(state.villageJsonDraft)}</textarea>
             <button type="button" class="neu-btn neu-btn-sapphire" id="btnParseVillageJson">
               自动识别并同步到全站筛选
             </button>`
          : `<div style="font-size:12.5px;color:var(--text-soft)">已同步 <strong>${escapeHtml(p.tag || 'TH' + p.townHall)}</strong>，升完新建筑后随时点右上角「更新 JSON」刷新倒计时。</div>`
      }
    </div>
  `;

  const liveQueueCardHtml = hasImported
    ? `<div class="neu-card panel-card">
         <div class="panel-head">
           <h3 class="panel-title">实时英雄与施工队列</h3>
           <span class="pill pill-sapphire">${liveUpgrades.filter((u) => u.liveRem > 0).length} 项施工中</span>
         </div>
         ${
           p.heroes.length > 0
             ? `<div class="chip-strip-scroll">
                  ${p.heroes
                    .map(
                      (h) =>
                        `<span class="pill ${h.upgrading ? 'pill-crimson' : 'pill-emerald'}" style="flex-shrink:0">${escapeHtml(h.short)} Lv.${h.level}${h.upgrading ? ' · 躺升中' : ''}</span>`
                    )
                    .join('')}
                </div>`
             : ''
         }
         ${
           liveUpgrades.length > 0
             ? `<div class="neu-inset" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">
                  ${liveUpgrades
                    .map(
                      (u) => `
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px">
                        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong>${escapeHtml(u.name)}</strong> Lv.${u.fromLevel}→${u.toLevel}${u.boosted ? ' · 学徒加速' : ''}</span>
                        <span class="pill ${u.liveRem > 0 ? 'pill-gold' : 'pill-emerald'}" style="flex-shrink:0">${escapeHtml(u.liveText)}</span>
                      </div>
                    `
                    )
                    .join('')}
                </div>`
             : ''
         }
         ${
           p.readyEpics && p.readyEpics.length > 0
             ? `<div style="font-size:12px;color:var(--text-soft)">
                  <strong>已成型史诗（≥18级，${p.readyEpics.length}件）：</strong>
                  ${p.readyEpics.map((e) => `${escapeHtml(e.label)}(Lv.${e.level})`).join('、')}
                </div>`
             : ''
         }
         ${
           p.lowLevelEpics && p.lowLevelEpics.length > 0
             ? `<div style="font-size:12px;color:var(--crimson)">
                  <strong>待冲档 / 未成型史诗（已自动排雷）：</strong>
                  ${p.lowLevelEpics.map((e) => `${escapeHtml(e.label)}(${e.level > 0 ? 'Lv.' + e.level : '未解锁'})`).join('、')}
                </div>`
             : ''
         }
         ${
           p.unknownNewEquipments && p.unknownNewEquipments.length > 0
             ? `<div style="font-size:12px;color:var(--sapphire)">
                  <strong>检测到最新版本装备：</strong>
                  ${p.unknownNewEquipments.map((e) => `${escapeHtml(e.label)}(Lv.${e.level})`).join('、')}
                </div>`
             : ''
         }
       </div>`
    : '';

  return `
    <div class="two-col">
      <!-- 左侧：已导入优先展示实时看板，未导入优先展示 JSON 导入框 -->
      <div style="display:flex;flex-direction:column;gap:18px">
        ${hasImported ? `${liveQueueCardHtml}${importCardHtml}` : `${importCardHtml}`}

        <div class="neu-card panel-card">
          <div class="panel-head">
            <h3 class="panel-title">我的现状手动微调</h3>
            ${p.tag ? `<span class="pill pill-muted">${escapeHtml(p.tag)}</span>` : ''}
          </div>

          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text-soft);margin-bottom:8px">当前大本等级</div>
            <div class="chip-strip-scroll">
              ${[19, 18, 17, 16, 15, 14, 13, 12]
                .map((th) => `<button type="button" class="chip ${p.townHall === th ? 'active-gold' : ''}" data-profile-th="${th}">TH${th}</button>`)
                .join('')}
            </div>
          </div>

          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text-soft);margin-bottom:8px">我缺少的英雄装备 / 限制条件（实时同步配兵库）</div>
            <div class="chip-strip">
              ${HERO_EQUIPMENTS.map((eq) => {
                const active = missingEquipSet.has(eq.key);
                return `<button type="button" class="chip ${active ? 'active-danger' : ''}" data-toggle-missing="${eq.key}">${active ? '✕ 缺: ' : ''}${escapeHtml(eq.label)}</button>`;
              }).join('')}
            </div>
          </div>

          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text-soft);margin-bottom:8px">尚未新建 / 尚未合并的关键防御（实时同步阵型库）</div>
            <div class="chip-strip">
              ${KEY_DEFENSES.map((d) => {
                const active = missingDefSet.has(d.key);
                return `<button type="button" class="chip ${active ? 'active-danger' : ''}" data-toggle-missing-def="${d.key}">${active ? '✕ 未建: ' : ''}${escapeHtml(d.label)}</button>`;
              }).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧：T0 -> T2 动态升级先后建议 -->
      <div class="neu-card panel-card">
        <h3 class="panel-title">专属升级先后建议（T0 → T2）</h3>

        <div>
          <div style="font-size:12.5px;font-weight:700;color:var(--text-soft);margin-bottom:8px">发育阶段</div>
          <div class="chip-strip">
            ${STAGE_OPTIONS.map(
              (s) => `<button type="button" class="chip ${p.stage === s.key ? 'active-gold' : ''}" data-profile-stage="${s.key}">${s.label}</button>`
            ).join('')}
          </div>
        </div>

        <div>
          <div style="font-size:12.5px;font-weight:700;color:var(--text-soft);margin-bottom:8px">主要玩法目标</div>
          <div class="chip-strip">
            ${PLAYSTYLE_OPTIONS.map(
              (s) => `<button type="button" class="chip ${p.playstyle === s.key ? 'active-elixir' : ''}" data-profile-style="${s.key}">${s.label}</button>`
            ).join('')}
          </div>
        </div>

        <div class="neu-inset" style="padding:14px 16px;font-size:13px;color:#92400E;background:#F6EFE2">
          ${escapeHtml(advice.summary)}
        </div>

        <div style="display:flex;flex-direction:column;gap:14px">
          ${advice.tiers
            .map(
              (tier) => `
              <div class="neu-card-sm tier-block">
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

function renderVaultPreviewBadges() {
  const preview = state.vaultPasteDraft.trim() ? parseShareLink(state.vaultPasteDraft) : null;
  if (!preview) return '';
  return `<div style="display:flex;gap:8px;flex-wrap:wrap">
    ${
      preview.valid
        ? `<span class="pill pill-emerald">识别成功</span>
           <span class="pill pill-gold">${preview.kind === 'army' ? '配兵链接' : '阵型链接'}</span>
           ${preview.townHall ? `<span class="pill pill-sapphire">${VILLAGE_PREFIX[preview.village] || 'TH'}${preview.townHall}</span>` : ''}`
        : `<span class="pill pill-crimson">${escapeHtml(preview.reason)}</span>`
    }
  </div>`;
}

function renderVaultView() {
  const favSet = new Set(state.favoriteIds);
  const favLayouts = state.layouts.filter((l) => favSet.has(l.id));
  const favArmies = state.armies.filter((a) => favSet.has(a.id));

  return `
    <div class="two-col">
      <div class="neu-card panel-card">
        <div class="panel-head">
          <h3 class="panel-title">粘贴群聊 / Reddit / B站链接秒归档</h3>
          <div class="backup-actions">
            <button type="button" class="neu-pill-btn" id="btnToggleRestoreBox">${state.showRestoreBox ? '收起恢复' : '导入备份'}</button>
            <button type="button" class="neu-pill-btn" id="btnExportBackup">导出备份</button>
          </div>
        </div>

        ${
          state.showRestoreBox
            ? `<div class="neu-inset" style="padding:12px;display:flex;flex-direction:column;gap:10px">
                 <div style="font-size:12px;color:var(--text-soft)">粘贴之前「导出备份」复制的 JSON，一键恢复村庄现状、收藏夹和私藏链接：</div>
                 <textarea class="neu-card-sm json-textarea" style="min-height:86px;background:#F4F7FC" id="restoreJsonInput" placeholder="粘贴个人备份 JSON...">${escapeHtml(state.restoreJsonDraft)}</textarea>
                 <button type="button" class="neu-btn neu-btn-sapphire" id="btnApplyRestoreBackup">确认恢复备份</button>
               </div>`
            : ''
        }

        <textarea class="neu-inset json-textarea" id="vaultPasteInput" placeholder="直接粘贴整段群聊文本或 https://link.clashofclans.com/... 链接，自动提取网址与大本等级">${escapeHtml(state.vaultPasteDraft)}</textarea>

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
                  .map(
                    (c) => `
                    <div class="neu-card-sm" style="padding:14px 16px;display:flex;flex-direction:column;gap:8px">
                      <div style="display:flex;justify-content:space-between;align-items:center">
                        <div style="display:flex;gap:6px">
                          <span class="pill pill-gold">${VILLAGE_PREFIX[c.village] || 'TH'}${c.townHall || '?'}</span>
                          <span class="pill pill-elixir">${c.kind === 'army' ? '配兵' : '阵型'}</span>
                        </div>
                        <button type="button" class="neu-pill-btn" style="padding:4px 10px;font-size:12px;color:var(--crimson)" data-del-custom="${escapeHtml(c.id)}">删除</button>
                      </div>
                      <div style="font-weight:700">${escapeHtml(c.title)}</div>
                      ${c.note ? `<div style="font-size:12.5px;color:var(--text-soft)">${escapeHtml(c.note)}</div>` : ''}
                      <div style="display:flex;gap:8px;margin-top:4px">
                        <a class="neu-btn neu-btn-gold" style="flex:1;height:38px;font-size:13px" href="${escapeHtml(c.url)}" target="_blank" rel="noopener">直达游戏导入</a>
                        <button type="button" class="neu-btn" style="height:38px;font-size:13px" data-copy-url="${escapeHtml(c.url)}">复制</button>
                      </div>
                    </div>
                  `
                  )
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
                        <div style="font-size:12px;color:var(--text-muted)">TH${item.townHall}</div>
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
  const modal = document.getElementById('previewModal');
  const body = document.getElementById('previewModalBody');
  body.classList.remove('modal-panel-wide');

  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
      <span class="pill pill-gold">${VILLAGE_PREFIX[item.village] || 'TH'}${item.townHall} · ${CATEGORY_LABEL[item.category] || '精选'}</span>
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
  document.body.style.overflow = 'hidden';
}

function closePreviewModal() {
  document.getElementById('previewModal').classList.add('hidden');
  document.body.style.overflow = '';
}

function renderCurrentView() {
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
    case 'village':
      root.innerHTML = renderVillageView();
      break;
    case 'vault':
      root.innerHTML = renderVaultView();
      break;
    default:
      root.innerHTML = renderLayoutsView();
  }
}

// 统一事件委托
document.addEventListener('click', (e) => {
  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) {
    state.activeTab = navBtn.dataset.nav;
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (e.target.closest('#btnQuickVillage')) {
    state.activeTab = 'village';
    renderCurrentView();
    return;
  }

  if (e.target.closest('#btnOpenNewsModal') || e.target.closest('#btnTopNews')) {
    state.newsPage = 1;
    openNewsModal();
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

  if (e.target.id === 'previewModal' || e.target.closest('#btnCloseModal')) {
    closePreviewModal();
    return;
  }

  // 配兵库筛选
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

  // 我的村庄现状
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
    renderCurrentView();
    showToast('已填入 TH19 示例导出 JSON，点击下方按钮解析');
    return;
  }

  if (e.target.closest('#btnParseVillageJson')) {
    try {
      const parsed = parseVillageExportJson(state.villageJsonDraft);
      state.profile.tag = parsed.tag;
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
      state.profile.importedAt = Date.now();
      state.showJsonImportBox = false;
      // 自动把阵型库切到玩家当前大本（若有该大本阵型）
      if (state.layouts.some((l) => l.village === 'home' && Number(l.townHall) === parsed.townHall)) {
        state.layoutFilter.village = 'home';
        state.layoutFilter.townHall = parsed.townHall;
      }
      if (parsed.spellLevels.lightning) state.calc.lightningLevel = parsed.spellLevels.lightning;
      if (parsed.spellLevels.earthquake) state.calc.earthquakeLevel = parsed.spellLevels.earthquake;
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

  // 私藏链接与收藏
  if (e.target.closest('#btnSaveCustomLink')) {
    const parsed = parseShareLink(state.vaultPasteDraft);
    if (!parsed.valid) {
      showToast(parsed.reason || '请输入有效链接');
      return;
    }
    state.customLinks.unshift({
      id: `vault_${Date.now()}`,
      title:
        state.vaultTitleDraft.trim() ||
        `${parsed.townHall ? `TH${parsed.townHall} ` : ''}${parsed.kind === 'army' ? '自存配兵' : '自存阵型'}`,
      note: state.vaultNoteDraft.trim(),
      url: parsed.url,
      kind: parsed.kind,
      village: parsed.village,
      townHall: parsed.townHall || state.profile.townHall,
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
      if (!obj || typeof obj !== 'object') throw new Error('无效备份格式');
      if (obj.profile && typeof obj.profile === 'object') {
        state.profile = { ...state.profile, ...obj.profile };
      }
      if (Array.isArray(obj.favoriteIds)) state.favoriteIds = obj.favoriteIds;
      if (Array.isArray(obj.customLinks)) state.customLinks = obj.customLinks;
      state.restoreJsonDraft = '';
      state.showRestoreBox = false;
      persistState();
      renderCurrentView();
      showToast('个人备份已成功恢复！');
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
        customLinks: state.customLinks
      },
      null,
      2
    );
    copyText(backup, '个人配置与私藏链接 JSON 已复制，可发给自己或朋友备份');
    return;
  }

  const copyBtn = e.target.closest('[data-copy-url]');
  if (copyBtn) {
    copyText(copyBtn.dataset.copyUrl, '官方链接已复制');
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
    showToast(exists ? '已取消收藏' : '已加入私藏');
  }
});

// 键盘 ESC 关闭预览弹窗
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closePreviewModal();
  }
});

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
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'layoutSearchInput') {
    state.layoutFilter.keyword = e.target.value;
    state.layoutPage = 1;
    if (state.isComposing) return;
    const wrap = document.getElementById('layoutGridWrap');
    if (wrap) wrap.innerHTML = renderLayoutCardsBlock();
  } else if (e.target.id === 'villageJsonInput') {
    state.villageJsonDraft = e.target.value;
  } else if (e.target.id === 'restoreJsonInput') {
    state.restoreJsonDraft = e.target.value;
  } else if (e.target.id === 'vaultPasteInput') {
    state.vaultPasteDraft = e.target.value;
    if (state.isComposing) return;
    const slot = document.getElementById('vaultPreviewSlot');
    if (slot) slot.innerHTML = renderVaultPreviewBadges();
  } else if (e.target.id === 'vaultTitleInput') {
    state.vaultTitleDraft = e.target.value;
  } else if (e.target.id === 'vaultNoteInput') {
    state.vaultNoteDraft = e.target.value;
  }
});

renderCurrentView();
loadDynamicGameStats();
loadCloudSyncedLayouts();
loadCloudSyncedArmies();
loadOfficialNews();
