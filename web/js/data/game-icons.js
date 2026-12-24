/**
 * 统一本地官方游戏图标（英雄 / 装备 / 战宠）与极简线性 SVG 图标资产模块
 * 所有图片路径严格校验存在于 web/assets/{heroes,equipment,pets}/，绝不返回破图路径。
 */

export const HERO_ICON_BY_KEY = Object.freeze({
  bk: './assets/heroes/h_0.png',
  aq: './assets/heroes/h_1.png',
  gw: './assets/heroes/h_2.png',
  rc: './assets/heroes/h_4.png',
  mp: './assets/heroes/h_6.png',
  dd: './assets/heroes/h_7.png'
});

export const HERO_FULL_ICON_BY_KEY = Object.freeze({
  bk: './assets/heroes-full/h_0_full.png',
  aq: './assets/heroes-full/h_1_full.png',
  gw: './assets/heroes-full/h_2_full.png',
  rc: './assets/heroes-full/h_4_full.png',
  mp: './assets/heroes-full/h_6_full.png',
  dd: './assets/heroes-full/h_7_full.png'
});

const HERO_ID_TO_KEY = new Map([
  [28000000, 'bk'],
  [28000001, 'aq'],
  [28000002, 'gw'],
  [28000004, 'rc'],
  [28000006, 'mp'],
  [28000007, 'dd'],
  [0, 'bk'],
  [1, 'aq'],
  [2, 'gw'],
  [4, 'rc'],
  [6, 'mp'],
  [7, 'dd']
]);

const HERO_ALIAS_TO_KEY = new Map([
  // key
  ['bk', 'bk'],
  ['aq', 'aq'],
  ['gw', 'gw'],
  ['rc', 'rc'],
  ['mp', 'mp'],
  ['dd', 'dd'],
  // 中文简称与全称
  ['蛮王', 'bk'],
  ['野蛮人之王', 'bk'],
  ['女王', 'aq'],
  ['弓箭女皇', 'aq'],
  ['弓箭女王', 'aq'],
  ['咏王', 'gw'],
  ['大守护者', 'gw'],
  ['闰土', 'rc'],
  ['飞盾战神', 'rc'],
  ['亡灵王', 'mp'],
  ['亡灵王子', 'mp'],
  ['龙爵', 'dd'],
  ['飞龙公爵', 'dd'],
  // 官方英文名（规范化后）
  ['barbarian_king', 'bk'],
  ['archer_queen', 'aq'],
  ['grand_warden', 'gw'],
  ['royal_champion', 'rc'],
  ['minion_prince', 'mp'],
  ['dragon_duke', 'dd']
]);

function normalizeAsciiToken(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function stripParens(str) {
  return String(str || '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim();
}

function parseStrictNonNegInt(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const num = Number(trimmed);
    return Number.isSafeInteger(num) ? num : null;
  }
  return null;
}

function lookupHeroString(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  const exactKey = HERO_ALIAS_TO_KEY.get(trimmed) || HERO_ALIAS_TO_KEY.get(normalizeAsciiToken(trimmed));
  if (exactKey) return HERO_ICON_BY_KEY[exactKey] || '';

  const stripped = stripParens(trimmed);
  if (stripped && stripped !== trimmed) {
    const strippedKey = HERO_ALIAS_TO_KEY.get(stripped) || HERO_ALIAS_TO_KEY.get(normalizeAsciiToken(stripped));
    if (strippedKey) return HERO_ICON_BY_KEY[strippedKey] || '';
  }

  const num = parseStrictNonNegInt(trimmed);
  if (num !== null) {
    const byId = HERO_ID_TO_KEY.get(num);
    if (byId) return HERO_ICON_BY_KEY[byId] || '';
  }
  return '';
}

/**
 * 获取官方英雄本地头像路径。
 * 支持 key ('bk'..'dd')、游戏 ID (28000000..28000007)、短索引 (0,1,2,4,6,7)、中文简称/全称、英文名及英雄对象。
 */
export function getHeroIcon(heroKeyOrId) {
  if (heroKeyOrId === null || heroKeyOrId === undefined || typeof heroKeyOrId === 'boolean') {
    return '';
  }

  if (typeof heroKeyOrId === 'number') {
    const key = HERO_ID_TO_KEY.get(heroKeyOrId);
    return key ? HERO_ICON_BY_KEY[key] : '';
  }

  if (typeof heroKeyOrId === 'string') {
    return lookupHeroString(heroKeyOrId);
  }

  if (typeof heroKeyOrId === 'object') {
    for (const field of [heroKeyOrId.key, heroKeyOrId.short, heroKeyOrId.name, heroKeyOrId.heroName, heroKeyOrId.heroFullName]) {
      if (typeof field === 'string' && field.trim()) {
        const hit = lookupHeroString(field);
        if (hit) return hit;
      }
    }
    for (const idField of [heroKeyOrId.id, heroKeyOrId.data, heroKeyOrId.gameId, heroKeyOrId.heroId]) {
      const num = parseStrictNonNegInt(idField);
      if (num !== null) {
        const key = HERO_ID_TO_KEY.get(num);
        if (key) return HERO_ICON_BY_KEY[key];
      }
    }
  }

  return '';
}

/**
 * 获取官方英雄全身透明立绘 PNG 路径（用于超英电影风战绩海报）
 */
export function getHeroFullIcon(heroKeyOrId) {
  const portrait = getHeroIcon(heroKeyOrId);
  if (!portrait) return '';
  for (const [key, iconPath] of Object.entries(HERO_ICON_BY_KEY)) {
    if (iconPath === portrait) {
      return HERO_FULL_ICON_BY_KEY[key] || '';
    }
  }
  return '';
}

// 磁盘 web/assets/equipment/ 实际存在的全部 44 张官方装备图标索引
const EQUIPMENT_SPECS = [
  // 16 件核心史诗装备
  { idx: 40, key: 'electro_boots', aliases: ['电靴', 'Electro Boots'] },
  { idx: 13, key: 'rocket_spear', aliases: ['火箭长矛', '长矛', 'Rocket Spear'] },
  { idx: 50, key: 'frost_flake', aliases: ['冰霜薄片', 'Frost Flake'] },
  { idx: 22, key: 'fireball', aliases: ['火球', 'Fireball'] },
  { idx: 19, key: 'heroic_torch', aliases: ['英雄火炬', 'Heroic Torch'] },
  { idx: 14, key: 'spiky_ball', aliases: ['尖刺足球', '足球', 'Spiky Ball'] },
  { idx: 10, key: 'giant_gauntlet', aliases: ['巨型手套', 'Giant Gauntlet'] },
  { idx: 32, key: 'snake_bracelet', aliases: ['蛇形手环', 'Snake Bracelet'] },
  { idx: 51, key: 'stick_horse', aliases: ['木马', 'Stick Horse'] },
  { idx: 39, key: 'magic_mirror', aliases: ['魔镜', 'Magic Mirror'] },
  { idx: 48, key: 'action_figure', aliases: ['动作人偶', 'Action Figure'] },
  { idx: 15, key: 'frozen_arrow', aliases: ['冰冻之箭', '冰箭', 'Frozen Arrow'] },
  { idx: 35, key: 'dark_crown', aliases: ['暗黑皇冠', 'Dark Crown'] },
  { idx: 49, key: 'meteor_staff', aliases: ['流星法杖', 'Meteor Staff'] },
  { idx: 53, key: 'rocket_backpack', aliases: ['火箭背包', 'Rocket Backpack'] },
  { idx: 60, key: 'revenge_deck', aliases: ['复仇牌组', 'Revenge Deck'] },

  // 神话 / 2026 新装备
  { idx: 63, key: 'blizzard_axe', aliases: ['暴风雪战斧', '暴雪战斧', 'Blizzard Axe'] },
  { idx: 16, key: 'monolith_arrow', aliases: ['巨石箭', 'Monolith Arrow'] },
  { idx: 61, key: 'portal_pendant', aliases: ['传送吊坠', 'Portal Pendant'] },
  { idx: 41, key: 'lavaloon_puppet', aliases: ['熔岩气球人偶', 'Lavaloon Puppet'] },

  // 全部 24 件普通装备（覆盖磁盘全部 44 张 e_*.png）
  { idx: 0, key: 'barbarian_puppet', aliases: ['野蛮人人偶', 'Barbarian Puppet'] },
  { idx: 1, key: 'rage_vial', aliases: ['狂暴药水瓶', '狂暴瓶', 'Rage Vial'] },
  { idx: 2, key: 'archer_puppet', aliases: ['弓箭手人偶', 'Archer Puppet'] },
  { idx: 3, key: 'invisibility_vial', aliases: ['隐身药水瓶', '隐身瓶', 'Invisibility Vial'] },
  { idx: 4, key: 'eternal_tome', aliases: ['永恒书卷', '永生书', '永生', 'Eternal Tome'] },
  { idx: 5, key: 'life_gem', aliases: ['生命宝石', 'Life Gem'] },
  { idx: 6, key: 'seeking_shield', aliases: ['追踪飞盾', 'Seeking Shield'] },
  { idx: 7, key: 'royal_gem', aliases: ['皇家宝石', 'Royal Gem'] },
  { idx: 8, key: 'earthquake_boots', aliases: ['地震靴', 'Earthquake Boots'] },
  { idx: 9, key: 'hog_rider_puppet', aliases: ['野猪骑士人偶', 'Hog Rider Puppet'] },
  { idx: 11, key: 'vampstache', aliases: ['嗜血胡须', 'Vampstache'] },
  { idx: 12, key: 'haste_vial', aliases: ['急速药水瓶', '急速瓶', 'Haste Vial'] },
  { idx: 17, key: 'giant_arrow', aliases: ['巨箭', 'Giant Arrow'] },
  { idx: 20, key: 'healer_puppet', aliases: ['天使人偶', 'Healer Puppet'] },
  { idx: 24, key: 'rage_gem', aliases: ['狂暴宝石', 'Rage Gem'] },
  { idx: 34, key: 'healing_tome', aliases: ['治疗书卷', '治疗书', 'Healing Tome'] },
  { idx: 42, key: 'henchmen_puppet', aliases: ['跟班人偶', 'Henchmen Puppet'] },
  { idx: 43, key: 'dark_orb', aliases: ['暗黑宝珠', 'Dark Orb'] },
  { idx: 44, key: 'metal_pants', aliases: ['金属裤', 'Metal Pants'] },
  { idx: 47, key: 'noble_iron', aliases: ['高贵铁拳', 'Noble Iron'] },
  { idx: 52, key: 'fire_heart', aliases: ['火焰之心', 'Fire Heart'] },
  { idx: 56, key: 'stun_blaster', aliases: ['震荡冲击波', 'Stun Blaster'] },
  { idx: 57, key: 'flame_blower', aliases: ['烈焰喷射器', 'Flame Blower'] },
  { idx: 59, key: 'electro_fangs', aliases: ['雷电獠牙', 'Electro Fangs'] }
];

export const KNOWN_EQUIPMENT_INDICES = new Set(EQUIPMENT_SPECS.map((item) => item.idx));

export const EQUIPMENT_ICON_BY_KEY = Object.freeze(
  Object.fromEntries(EQUIPMENT_SPECS.map((item) => [item.key, `./assets/equipment/e_${item.idx}.png`]))
);

const EQUIPMENT_ALIAS_TO_ICON = new Map();
for (const item of EQUIPMENT_SPECS) {
  const iconPath = `./assets/equipment/e_${item.idx}.png`;
  EQUIPMENT_ALIAS_TO_ICON.set(item.key, iconPath);
  for (const alias of item.aliases) {
    EQUIPMENT_ALIAS_TO_ICON.set(alias, iconPath);
    EQUIPMENT_ALIAS_TO_ICON.set(normalizeAsciiToken(alias), iconPath);
  }
}

function equipmentIconByGameId(rawId) {
  const num = parseStrictNonNegInt(rawId);
  if (num === null || num < 90000000) return '';
  const idx = num - 90000000;
  return KNOWN_EQUIPMENT_INDICES.has(idx) ? `./assets/equipment/e_${idx}.png` : '';
}

function lookupEquipmentString(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  const candidates = [trimmed];
  const noParens = stripParens(trimmed);
  if (noParens && noParens !== trimmed) candidates.push(noParens);

  // 处理带英雄前缀的文案，如「闰土 · 电靴」「蛮王 · 暴雪战斧（神话）」「女王: 魔镜」
  for (const base of [trimmed, noParens]) {
    if (!base) continue;
    const parts = base.split(/[·:：]/);
    if (parts.length > 1) {
      const tail = parts[parts.length - 1].trim();
      if (tail) {
        candidates.push(tail);
        const tailNoParens = stripParens(tail);
        if (tailNoParens && tailNoParens !== tail) candidates.push(tailNoParens);
      }
    }
  }

  for (const cand of candidates) {
    const hit = EQUIPMENT_ALIAS_TO_ICON.get(cand) || EQUIPMENT_ALIAS_TO_ICON.get(normalizeAsciiToken(cand));
    if (hit) return hit;
  }

  return equipmentIconByGameId(trimmed);
}

/**
 * 获取官方英雄装备本地图标路径。
 * 支持 equipObj（含 key/gameId/data/id/label/name）、字符串 key/中英文名、或 900000xx gameId。
 * 严格校验目标索引位于磁盘已知存在的 44 张 e_*.png 中，未命中或越界返回 ''。
 */
export function getEquipmentIcon(input) {
  if (input === null || input === undefined || typeof input === 'boolean') {
    return '';
  }

  if (typeof input === 'number') {
    return equipmentIconByGameId(input);
  }

  if (typeof input === 'string') {
    return lookupEquipmentString(input);
  }

  if (typeof input === 'object') {
    // 优先按 key / 中文名 / 英文名 / label 匹配
    for (const field of [input.key, input.name, input.label]) {
      if (typeof field === 'string' && field.trim()) {
        const hit = lookupEquipmentString(field);
        if (hit) return hit;
      }
    }
    // 其次按 >= 90000000 的 gameId / data / id 计算并校验已知存在集合
    for (const idField of [input.gameId, input.data, input.id]) {
      const hit = equipmentIconByGameId(idField);
      if (hit) return hit;
    }
  }

  return '';
}

// 磁盘 web/assets/pets/ 实际存在的全部 12 只官方战宠图标索引
export const KNOWN_PET_INDICES = new Set([0, 1, 2, 3, 4, 7, 8, 9, 10, 11, 16, 17]);

export const PET_ICON_BY_ID = Object.freeze(
  Object.fromEntries(Array.from(KNOWN_PET_INDICES, (idx) => [idx, `./assets/pets/p_${idx}.png`]))
);

const PET_ALIAS_TO_INDEX = new Map([
  ['莱希', 0],
  ['l.a.s.s.i', 0],
  ['lassi', 0],
  ['大牦', 1],
  ['mighty_yak', 1],
  ['闪枭', 2],
  ['electro_owl', 2],
  ['独角', 3],
  ['unicorn', 3],
  ['凤凰', 4],
  ['phoenix', 4],
  ['剧毒蜥蜴', 7],
  ['poison_lizard', 7],
  ['地兽', 8],
  ['diggy', 8],
  ['冰牙', 9],
  ['frosty', 9],
  ['灵狐', 10],
  ['spirit_fox', 10],
  ['愤怒水母', 11],
  ['angry_jelly', 11],
  ['喷嚏精', 16],
  ['sneezy', 16],
  ['贪婪渡鸦', 17],
  ['greedy_raven', 17]
]);

function petIconFromNumber(num) {
  if (num === null) return '';
  const idx = num >= 73000000 ? num - 73000000 : num;
  return KNOWN_PET_INDICES.has(idx) ? `./assets/pets/p_${idx}.png` : '';
}

/**
 * 获取官方战宠本地头像路径。
 * 校验索引在磁盘存在的 12 个战宠集合 {0,1,2,3,4,7,8,9,10,11,16,17} 中，支持短索引、730000xx ID、中英文名或对象。
 */
export function getPetIcon(petId) {
  if (petId === null || petId === undefined || typeof petId === 'boolean') {
    return '';
  }

  if (typeof petId === 'number') {
    return petIconFromNumber(parseStrictNonNegInt(petId));
  }

  if (typeof petId === 'string') {
    const trimmed = petId.trim();
    if (!trimmed) return '';
    const num = parseStrictNonNegInt(trimmed);
    if (num !== null) return petIconFromNumber(num);
    const idx = PET_ALIAS_TO_INDEX.get(trimmed) ?? PET_ALIAS_TO_INDEX.get(normalizeAsciiToken(trimmed));
    return idx !== undefined && KNOWN_PET_INDICES.has(idx) ? `./assets/pets/p_${idx}.png` : '';
  }

  if (typeof petId === 'object') {
    for (const idField of [petId.petId, petId.id, petId.data]) {
      const hit = petIconFromNumber(parseStrictNonNegInt(idField));
      if (hit) return hit;
    }
    for (const nameField of [petId.petName, petId.name]) {
      if (typeof nameField === 'string' && nameField.trim()) {
        const hit = getPetIcon(nameField);
        if (hit) return hit;
      }
    }
  }

  return '';
}

const SWORDS_PATHS =
  '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" y1="14" x2="9" y2="18"/><line x1="7" y1="17" x2="4" y2="20"/><line x1="3" y1="19" x2="5" y2="21"/>';

/**
 * 全站极简线性 SVG 图标库（统一 24x24 viewBox / stroke-width=2 / round cap & join）
 */
export const UI_ICONS = Object.freeze({
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/><path d="M9 21v-6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  starFilled: '<polygon fill="currentColor" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  sync: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  spy: '<path d="M2 11h20"/><path d="M5 11l1.5-5a2 2 0 0 1 1.9-1.4h7.2a2 2 0 0 1 1.9 1.4L19 11"/><circle cx="8" cy="16.5" r="2.5"/><circle cx="16" cy="16.5" r="2.5"/><path d="M10.5 16.5h3"/>',
  castle: '<path d="M4 21V5h3v3h3V5h4v3h3V5h3v16Z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  hammer: '<path d="m15 12-8.5 8.5a2.12 2.12 0 0 1-3-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 11.7-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5Z"/>',
  arrowUp: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  medal: '<path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15"/><path d="M11 12 5.12 2.2"/><path d="m13 12 5.88-9.8"/><path d="M8 7h8"/><circle cx="12" cy="17" r="5"/><path d="M12 18v-2h-.5"/>',
  excel: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
  clear: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  war: SWORDS_PATHS,
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  swords: SWORDS_PATHS
});

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * 渲染统一极简线性 SVG 图标字符串。
 * @param {string} name UI_ICONS 键名
 * @param {number} [size=15] 图标宽高（px）
 * @param {string} [extraClass=''] 附加 CSS 类名
 * @returns {string}
 */
export function uiIcon(name, size = 15, extraClass = '') {
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(UI_ICONS, name)) {
    return '';
  }
  const body = UI_ICONS[name];
  const parsedSize = Number(size);
  const px = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 15;
  const trimmedExtra = String(extraClass || '').trim();
  const className = trimmedExtra ? `ui-icon ${escapeAttr(trimmedExtra)}` : 'ui-icon';
  return `<svg class="${className}" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
