import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HERO_ICON_BY_KEY,
  HERO_FULL_ICON_BY_KEY,
  EQUIPMENT_ICON_BY_KEY,
  PET_ICON_BY_ID,
  KNOWN_EQUIPMENT_INDICES,
  KNOWN_PET_INDICES,
  UI_ICONS,
  getHeroIcon,
  getHeroFullIcon,
  getEquipmentIcon,
  getPetIcon,
  uiIcon
} from '../web/js/data/game-icons.js';
import { HERO_CATALOG, HERO_EQUIPMENTS, ALL_EQUIPMENT_ID_MAP } from '../web/js/data/game-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '../web');

function assertValidImageOnDisk(relPath) {
  assert.match(relPath, /^\.\/assets\/(heroes|equipment|pets)\/[hep]_\d+\.png$/, `非法路径格式: ${relPath}`);
  const absPath = path.resolve(WEB_DIR, relPath);
  assert.ok(fs.existsSync(absPath), `磁盘缺失图标文件: ${relPath} (${absPath})`);
  const stat = fs.statSync(absPath);
  assert.ok(stat.isFile() && stat.size > 0, `图标文件为空: ${relPath}`);
  const buf = fs.readFileSync(absPath);
  const isPng = buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp = buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  assert.ok(isPng || isWebp, `文件非有效 PNG/WebP 图像: ${relPath}`);
}

test('disk asset integrity: every mapped hero, equipment, and pet PNG exists on disk and covers 100% of assets', () => {
  // 1. 英雄图标（6 张）
  const heroDiskFiles = fs
    .readdirSync(path.join(WEB_DIR, 'assets/heroes'))
    .filter((f) => /^h_\d+\.png$/.test(f))
    .sort();
  const heroMappedFiles = Object.values(HERO_ICON_BY_KEY)
    .map((p) => path.basename(p))
    .sort();
  assert.equal(heroDiskFiles.length, 6);
  assert.deepEqual(heroMappedFiles, heroDiskFiles);
  for (const relPath of Object.values(HERO_ICON_BY_KEY)) {
    assertValidImageOnDisk(relPath);
  }

  // 1b. 英雄全身透明立绘（全部 6 张）
  for (const [key, relPath] of Object.entries(HERO_FULL_ICON_BY_KEY)) {
    assert.equal(getHeroFullIcon(key), relPath);
    const absPath = path.resolve(WEB_DIR, relPath);
    assert.ok(fs.existsSync(absPath), `磁盘缺失全身立绘: ${relPath}`);
    assert.ok(fs.statSync(absPath).size > 10000, `全身立绘过小: ${relPath}`);
  }

  // 2. 装备图标（全部 44 张）
  const equipDiskFiles = fs
    .readdirSync(path.join(WEB_DIR, 'assets/equipment'))
    .filter((f) => /^e_\d+\.png$/.test(f))
    .sort();
  const equipMappedFiles = Object.values(EQUIPMENT_ICON_BY_KEY)
    .map((p) => path.basename(p))
    .sort();
  assert.equal(equipDiskFiles.length, 44);
  assert.equal(KNOWN_EQUIPMENT_INDICES.size, 44);
  assert.deepEqual(equipMappedFiles, equipDiskFiles);
  for (const relPath of Object.values(EQUIPMENT_ICON_BY_KEY)) {
    assertValidImageOnDisk(relPath);
  }

  // 3. 战宠图标（全部 12 张）
  const petDiskFiles = fs
    .readdirSync(path.join(WEB_DIR, 'assets/pets'))
    .filter((f) => /^p_\d+\.png$/.test(f))
    .sort();
  const petMappedFiles = Object.values(PET_ICON_BY_ID)
    .map((p) => path.basename(p))
    .sort();
  assert.equal(petDiskFiles.length, 12);
  assert.equal(KNOWN_PET_INDICES.size, 12);
  assert.deepEqual(petMappedFiles, petDiskFiles);
  for (const relPath of Object.values(PET_ICON_BY_ID)) {
    assertValidImageOnDisk(relPath);
  }
});

test('getHeroIcon: supports keys, numeric IDs, Chinese short/full names, English names, objects, and rejects invalid inputs', () => {
  const cases = [
    ['bk', './assets/heroes/h_0.png'],
    ['BK', './assets/heroes/h_0.png'],
    [28000000, './assets/heroes/h_0.png'],
    ['28000000', './assets/heroes/h_0.png'],
    [0, './assets/heroes/h_0.png'],
    ['蛮王', './assets/heroes/h_0.png'],
    ['野蛮人之王', './assets/heroes/h_0.png'],
    ['Barbarian King', './assets/heroes/h_0.png'],
    ['aq', './assets/heroes/h_1.png'],
    [28000001, './assets/heroes/h_1.png'],
    ['女王', './assets/heroes/h_1.png'],
    ['弓箭女皇', './assets/heroes/h_1.png'],
    ['archer queen', './assets/heroes/h_1.png'],
    ['gw', './assets/heroes/h_2.png'],
    [28000002, './assets/heroes/h_2.png'],
    ['咏王', './assets/heroes/h_2.png'],
    ['大守护者', './assets/heroes/h_2.png'],
    ['Grand Warden', './assets/heroes/h_2.png'],
    ['rc', './assets/heroes/h_4.png'],
    [28000004, './assets/heroes/h_4.png'],
    ['闰土', './assets/heroes/h_4.png'],
    ['飞盾战神', './assets/heroes/h_4.png'],
    ['Royal Champion', './assets/heroes/h_4.png'],
    ['mp', './assets/heroes/h_6.png'],
    [28000006, './assets/heroes/h_6.png'],
    ['亡灵王', './assets/heroes/h_6.png'],
    ['亡灵王子', './assets/heroes/h_6.png'],
    ['Minion Prince', './assets/heroes/h_6.png'],
    ['dd', './assets/heroes/h_7.png'],
    [28000007, './assets/heroes/h_7.png'],
    ['龙爵', './assets/heroes/h_7.png'],
    ['飞龙公爵', './assets/heroes/h_7.png'],
    ['Dragon Duke', './assets/heroes/h_7.png'],
    [{ key: 'rc', id: 28000004, short: '闰土' }, './assets/heroes/h_4.png'],
    [{ name: 'Dragon Duke', level: 24 }, './assets/heroes/h_7.png']
  ];

  for (const [input, expected] of cases) {
    assert.equal(getHeroIcon(input), expected, `getHeroIcon(${JSON.stringify(input)})`);
  }

  for (const [idStr, meta] of Object.entries(HERO_CATALOG)) {
    const expected = HERO_ICON_BY_KEY[meta.key];
    assert.equal(getHeroIcon(Number(idStr)), expected);
    assert.equal(getHeroIcon(meta.short), expected);
    assert.equal(getHeroIcon(meta.name), expected);
  }

  // 非法值与不存在英雄（如夜世界英雄、空洞 ID 3/5）必须返回 ''
  const invalidInputs = [
    null,
    undefined,
    '',
    '   ',
    false,
    true,
    NaN,
    -1,
    3,
    5,
    8,
    28000003,
    28000005,
    28000099,
    'Battle Machine',
    'Battle Copter',
    'unknown_hero',
    {}
  ];
  for (const bad of invalidInputs) {
    assert.equal(getHeroIcon(bad), '', `非法输入应返回空字符串: ${String(bad)}`);
  }
});

test('getEquipmentIcon: maps all 16 epics, 4 mythic/2026 items, all 44 gameIds/names, objects, and never returns missing paths', () => {
  const requiredKeyMap = {
    electro_boots: './assets/equipment/e_40.png',
    rocket_spear: './assets/equipment/e_13.png',
    frost_flake: './assets/equipment/e_50.png',
    fireball: './assets/equipment/e_22.png',
    heroic_torch: './assets/equipment/e_19.png',
    spiky_ball: './assets/equipment/e_14.png',
    giant_gauntlet: './assets/equipment/e_10.png',
    snake_bracelet: './assets/equipment/e_32.png',
    stick_horse: './assets/equipment/e_51.png',
    magic_mirror: './assets/equipment/e_39.png',
    action_figure: './assets/equipment/e_48.png',
    frozen_arrow: './assets/equipment/e_15.png',
    dark_crown: './assets/equipment/e_35.png',
    meteor_staff: './assets/equipment/e_49.png',
    rocket_backpack: './assets/equipment/e_53.png',
    revenge_deck: './assets/equipment/e_60.png',
    blizzard_axe: './assets/equipment/e_63.png',
    monolith_arrow: './assets/equipment/e_16.png',
    portal_pendant: './assets/equipment/e_61.png',
    lavaloon_puppet: './assets/equipment/e_41.png'
  };

  for (const [key, expected] of Object.entries(requiredKeyMap)) {
    assert.equal(EQUIPMENT_ICON_BY_KEY[key], expected);
    assert.equal(getEquipmentIcon(key), expected);
    assertValidImageOnDisk(expected);
  }

  // 验证 game-data.js 中全部 44 条 ALL_EQUIPMENT_ID_MAP（按 gameId 与中文名双向一致）
  for (const [idStr, meta] of Object.entries(ALL_EQUIPMENT_ID_MAP)) {
    const gameId = Number(idStr);
    const expected = `./assets/equipment/e_${gameId - 90000000}.png`;
    assert.equal(getEquipmentIcon(gameId), expected);
    assert.equal(getEquipmentIcon(String(gameId)), expected);
    assert.equal(getEquipmentIcon(meta.name), expected);
    if (meta.key) {
      assert.equal(getEquipmentIcon(meta.key), expected);
    }
    assertValidImageOnDisk(expected);
  }

  // 验证 HERO_EQUIPMENTS：史诗装备对象正常出图，条件项返回 ''
  for (const eq of HERO_EQUIPMENTS) {
    if (eq.rarity === 'condition') {
      assert.equal(getEquipmentIcon(eq), '');
      assert.equal(getEquipmentIcon(eq.key), '');
    } else {
      const icon = getEquipmentIcon(eq);
      assert.equal(icon, `./assets/equipment/e_${eq.gameId - 90000000}.png`);
      assertValidImageOnDisk(icon);
    }
  }

  // 验证英文名、带英雄前缀/括号标注的标签、及 village-parser 官方同步对象（含 id:0）
  assert.equal(getEquipmentIcon('Electro Boots'), './assets/equipment/e_40.png');
  assert.equal(getEquipmentIcon('electro boots'), './assets/equipment/e_40.png');
  assert.equal(getEquipmentIcon('Blizzard Axe'), './assets/equipment/e_63.png');
  assert.equal(getEquipmentIcon('Monolith Arrow'), './assets/equipment/e_16.png');
  assert.equal(getEquipmentIcon('Portal Pendant'), './assets/equipment/e_61.png');
  assert.equal(getEquipmentIcon('Lavaloon Puppet'), './assets/equipment/e_41.png');
  assert.equal(getEquipmentIcon('Fire Heart'), './assets/equipment/e_52.png');
  assert.equal(getEquipmentIcon('Stun Blaster'), './assets/equipment/e_56.png');
  assert.equal(getEquipmentIcon('Flame Blower'), './assets/equipment/e_57.png');
  assert.equal(getEquipmentIcon('Electro Fangs'), './assets/equipment/e_59.png');
  assert.equal(getEquipmentIcon('闰土 · 电靴'), './assets/equipment/e_40.png');
  assert.equal(getEquipmentIcon('蛮王 · 暴雪战斧（神话）'), './assets/equipment/e_63.png');
  assert.equal(getEquipmentIcon({ id: 0, label: '蛮王 · 暴雪战斧（神话）', level: 27 }), './assets/equipment/e_63.png');
  assert.equal(getEquipmentIcon({ id: 90000063, label: '未知自定义名称' }), './assets/equipment/e_63.png');
  assert.equal(getEquipmentIcon({ name: 'Giant Arrow' }), './assets/equipment/e_17.png');

  // 严禁返回磁盘不存在的破图路径
  const invalidEquipInputs = [
    null,
    undefined,
    '',
    '   ',
    false,
    NaN,
    -1,
    0,
    40,
    90000018,
    90000021,
    90000062,
    90000064,
    90000099,
    '90000099',
    'super_troop',
    'heroes_required',
    '未知装备',
    { id: 0, label: '未知未来装备（神话）' },
    { gameId: 90000099, name: 'Future Equipment' },
    {}
  ];
  for (const bad of invalidEquipInputs) {
    assert.equal(getEquipmentIcon(bad), '', `非法/不存在装备应返回空字符串: ${JSON.stringify(bad)}`);
  }
});

test('getPetIcon: validates the exact 12 on-disk pets and rejects missing indices/invalid inputs', () => {
  const validIndices = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11, 16, 17];
  for (const idx of validIndices) {
    const expected = `./assets/pets/p_${idx}.png`;
    assert.equal(getPetIcon(idx), expected);
    assert.equal(getPetIcon(String(idx)), expected);
    assert.equal(getPetIcon(73000000 + idx), expected);
    assert.equal(getPetIcon({ petId: idx }), expected);
    assertValidImageOnDisk(expected);
  }

  assert.equal(getPetIcon('灵狐'), './assets/pets/p_10.png');
  assert.equal(getPetIcon('Spirit Fox'), './assets/pets/p_10.png');
  assert.equal(getPetIcon('贪婪渡鸦'), './assets/pets/p_17.png');
  assert.equal(getPetIcon('L.A.S.S.I'), './assets/pets/p_0.png');

  const invalidPets = [null, undefined, '', '   ', false, NaN, -1, 5, 6, 12, 13, 14, 15, 18, 99, 73000005, 'unknown_pet', {}];
  for (const bad of invalidPets) {
    assert.equal(getPetIcon(bad), '', `非法/不存在战宠应返回空字符串: ${JSON.stringify(bad)}`);
  }
});

test('UI_ICONS & uiIcon: exposes all 24 required + 4 extra icons with valid, safe SVG markup', () => {
  const requiredNames = [
    'bell',
    'home',
    'search',
    'copy',
    'trash',
    'star',
    'starFilled',
    'sync',
    'external',
    'chart',
    'spy',
    'castle',
    'help',
    'clock',
    'hammer',
    'trophy',
    'flame',
    'arrowUp',
    'arrowDown',
    'medal',
    'excel',
    'clear',
    'check',
    'plus',
    'war',
    'bolt',
    'users',
    'swords'
  ];

  for (const name of requiredNames) {
    assert.ok(Object.prototype.hasOwnProperty.call(UI_ICONS, name), `缺少 UI_ICONS.${name}`);
    const svg = uiIcon(name);
    assert.ok(svg.startsWith('<svg '), `${name} 应以 <svg 开头`);
    assert.ok(svg.endsWith('</svg>'), `${name} 应以 </svg> 结尾`);
    assert.ok(svg.includes('viewBox="0 0 24 24"'), `${name} 缺少 viewBox="0 0 24 24"`);
    assert.ok(svg.includes('stroke="currentColor"'), `${name} 缺少 stroke="currentColor"`);
    assert.ok(svg.includes('stroke-width="2"'), `${name} 缺少 stroke-width="2"`);
    assert.ok(svg.includes('stroke-linecap="round"'), `${name} 缺少 stroke-linecap="round"`);
    assert.ok(svg.includes('stroke-linejoin="round"'), `${name} 缺少 stroke-linejoin="round"`);
    assert.ok(svg.includes('aria-hidden="true"'), `${name} 缺少 aria-hidden="true"`);
    assert.ok(svg.includes('width="15" height="15"'), `${name} 默认尺寸应为 15`);

    // 校验内部 SVG 图元标签全部合法自闭合且无非法残留字符
    const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
    assert.ok(inner.length > 0, `${name} 图标体不能为空`);
    const stripped = inner.replace(/<(path|circle|rect|line|polyline|polygon)(\s+[a-zA-Z0-9-]+="[^"&<>]*")+\s*\/>/g, '');
    assert.equal(stripped, '', `${name} 包含未闭合或非法 SVG 片段: ${stripped}`);
  }

  // starFilled 含实心填充
  assert.ok(uiIcon('starFilled').includes('fill="currentColor"'));

  // 自定义尺寸与 extraClass 转义安全
  const custom = uiIcon('search', 20, 'nav-ico " onclick="alert(1)<script>');
  assert.ok(custom.includes('width="20" height="20"'));
  assert.ok(!custom.includes('<script>'));
  assert.ok(!custom.includes('" onclick="'));
  assert.ok(custom.includes('&quot;'));
  assert.ok(custom.includes('&lt;script&gt;'));

  // 非法尺寸回退默认值 15；未知图标名或原型属性名返回 ''
  assert.ok(uiIcon('bell', -5).includes('width="15" height="15"'));
  assert.ok(uiIcon('bell', NaN).includes('width="15" height="15"'));
  assert.equal(uiIcon('nonexistent_icon'), '');
  assert.equal(uiIcon(''), '');
  assert.equal(uiIcon(null), '');
  assert.equal(uiIcon('toString'), '');
  assert.equal(uiIcon('__proto__'), '');
});
