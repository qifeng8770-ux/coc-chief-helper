/**
 * 国际服部落冲突 TH11–TH19 真实静态数据（对齐 assets.clashk.ing/static_data.json）
 * 阵型每日由 GitHub Actions 云端同步至 web/data/reddit-layouts.json 并与此处精选合并
 */

export const HERO_CATALOG = {
  28000000: { key: 'bk', name: '野蛮人之王', short: '蛮王' },
  28000001: { key: 'aq', name: '弓箭女皇', short: '女王' },
  28000002: { key: 'gw', name: '大守护者', short: '咏王' },
  28000004: { key: 'rc', name: '飞盾战神', short: '闰土' },
  28000006: { key: 'mp', name: '亡灵王子', short: '亡灵王' },
  28000007: { key: 'dd', name: '龙爵', short: '龙爵' }
};

export const BUILDING_NAME_MAP = {
  1000000: '兵营',
  1000001: '大本营',
  1000006: '训练营',
  1000007: '实验室',
  1000009: '箭塔',
  1000010: '城墙',
  1000011: '法师塔',
  1000012: '防空火箭',
  1000013: '迫击炮',
  1000014: '部落城堡',
  1000015: '建筑工人小屋',
  1000019: '隐形电磁塔',
  1000020: '法术工厂',
  1000021: 'X 连弩',
  1000023: '暗黑重油钻井',
  1000026: '暗黑训练营',
  1000027: '地狱之塔',
  1000028: '空气炮',
  1000029: '暗黑法术工厂',
  1000032: '炸弹塔',
  1000059: '攻城机器工坊',
  1000067: '投石炮',
  1000068: '战宠小屋',
  1000070: '铁匠铺',
  1000071: '英雄大厅',
  1000072: '法术塔',
  1000077: '巨石碑',
  1000079: '多功能改装塔',
  1000084: '合并多头箭塔',
  1000085: '合并弹跳加农炮',
  1000086: '复仇之塔',
  1000089: '炎狱喷火器',
  1000093: '帮手小屋',
  1000097: '工坊防御站',
  1000102: '超级法师塔',
  1000105: '守护神龛',
  1000106: '军团兵营',
  1000107: '尖刺之塔',
  1000108: '爆竹之塔'
};

export const UNIT_NAME_MAP = {
  4000000: '野蛮人',
  4000001: '弓箭手',
  4000002: '巨人',
  4000003: '哥布林',
  4000004: '炸弹人',
  4000005: '气球兵',
  4000006: '法师',
  4000007: '天使',
  4000008: '飞龙',
  4000009: '皮卡超人',
  4000012: '瓦基丽武神',
  4000015: '女巫',
  4000023: '飞龙宝宝',
  4000059: '雷电飞龙',
  4000065: '龙骑士',
  4000110: '根蔓骑士',
  4000123: '德鲁伊',
  4000150: '投矛手'
};

/**
 * 真实 Supercell 900000xx 英雄装备目录（重点列出全部史诗/核心装备 + 配兵限制条件）
 */
export const HERO_EQUIPMENTS = [
  { key: 'electro_boots', label: '闰土 · 电靴', hero: '闰土', rarity: 'epic', gameId: 90000040 },
  { key: 'rocket_spear', label: '闰土 · 火箭长矛', hero: '闰土', rarity: 'epic', gameId: 90000013 },
  { key: 'frost_flake', label: '闰土 · 冰霜薄片', hero: '闰土', rarity: 'epic', gameId: 90000050 },
  { key: 'fireball', label: '咏王 · 火球', hero: '咏王', rarity: 'epic', gameId: 90000022 },
  { key: 'heroic_torch', label: '咏王 · 英雄火炬', hero: '咏王', rarity: 'epic', gameId: 90000019 },
  { key: 'spiky_ball', label: '蛮王 · 尖刺足球', hero: '蛮王', rarity: 'epic', gameId: 90000014 },
  { key: 'giant_gauntlet', label: '蛮王 · 巨型手套', hero: '蛮王', rarity: 'epic', gameId: 90000010 },
  { key: 'snake_bracelet', label: '蛮王 · 蛇形手环', hero: '蛮王', rarity: 'epic', gameId: 90000032 },
  { key: 'stick_horse', label: '蛮王 · 木马', hero: '蛮王', rarity: 'epic', gameId: 90000051 },
  { key: 'magic_mirror', label: '女王 · 魔镜', hero: '女王', rarity: 'epic', gameId: 90000039 },
  { key: 'action_figure', label: '女王 · 动作人偶', hero: '女王', rarity: 'epic', gameId: 90000048 },
  { key: 'frozen_arrow', label: '女王 · 冰冻之箭', hero: '女王', rarity: 'epic', gameId: 90000015 },
  { key: 'dark_crown', label: '亡灵王 · 暗黑皇冠', hero: '亡灵王', rarity: 'epic', gameId: 90000035 },
  { key: 'meteor_staff', label: '亡灵王 · 流星法杖', hero: '亡灵王', rarity: 'epic', gameId: 90000049 },
  { key: 'rocket_backpack', label: '龙爵 · 火箭背包', hero: '龙爵', rarity: 'epic', gameId: 90000053 },
  { key: 'revenge_deck', label: '龙爵 · 复仇牌组', hero: '龙爵', rarity: 'epic', gameId: 90000060 },
  { key: 'super_troop', label: '需要超级兵', hero: '兵营条件', rarity: 'condition' },
  { key: 'heroes_required', label: '不能躺王（需主力王参战）', hero: '英雄状态', rarity: 'condition' }
];

// 全部 900000xx 已知装备名称表（用于展示普通+史诗装备清单）
export const ALL_EQUIPMENT_ID_MAP = {
  90000000: { name: '野蛮人人偶', hero: '蛮王', rarity: 'common' },
  90000001: { name: '狂暴药水瓶', hero: '蛮王', rarity: 'common' },
  90000002: { name: '弓箭手人偶', hero: '女王', rarity: 'common' },
  90000003: { name: '隐身药水瓶', hero: '女王', rarity: 'common' },
  90000004: { name: '永恒书卷', hero: '咏王', rarity: 'common' },
  90000005: { name: '生命宝石', hero: '咏王', rarity: 'common' },
  90000006: { name: '追踪飞盾', hero: '闰土', rarity: 'common' },
  90000007: { name: '皇家宝石', hero: '闰土', rarity: 'common' },
  90000008: { name: '地震靴', hero: '蛮王', rarity: 'common' },
  90000009: { name: '野猪骑士人偶', hero: '闰土', rarity: 'common' },
  90000010: { name: '巨型手套', hero: '蛮王', rarity: 'epic', key: 'giant_gauntlet' },
  90000011: { name: '嗜血胡须', hero: '蛮王', rarity: 'common' },
  90000012: { name: '急速药水瓶', hero: '闰土', rarity: 'common' },
  90000013: { name: '火箭长矛', hero: '闰土', rarity: 'epic', key: 'rocket_spear' },
  90000014: { name: '尖刺足球', hero: '蛮王', rarity: 'epic', key: 'spiky_ball' },
  90000015: { name: '冰冻之箭', hero: '女王', rarity: 'epic', key: 'frozen_arrow' },
  90000016: { name: '巨石箭', hero: '女王', rarity: 'common' },
  90000017: { name: '巨箭', hero: '女王', rarity: 'common' },
  90000019: { name: '英雄火炬', hero: '咏王', rarity: 'epic', key: 'heroic_torch' },
  90000020: { name: '天使人偶', hero: '女王', rarity: 'common' },
  90000022: { name: '火球', hero: '咏王', rarity: 'epic', key: 'fireball' },
  90000024: { name: '狂暴宝石', hero: '咏王', rarity: 'common' },
  90000032: { name: '蛇形手环', hero: '蛮王', rarity: 'epic', key: 'snake_bracelet' },
  90000034: { name: '治疗书卷', hero: '咏王', rarity: 'common' },
  90000035: { name: '暗黑皇冠', hero: '亡灵王', rarity: 'epic', key: 'dark_crown' },
  90000039: { name: '魔镜', hero: '女王', rarity: 'epic', key: 'magic_mirror' },
  90000040: { name: '电靴', hero: '闰土', rarity: 'epic', key: 'electro_boots' },
  90000041: { name: '熔岩气球人偶', hero: '咏王', rarity: 'epic' },
  90000042: { name: '跟班人偶', hero: '亡灵王', rarity: 'common' },
  90000043: { name: '暗黑宝珠', hero: '亡灵王', rarity: 'common' },
  90000044: { name: '金属裤', hero: '亡灵王', rarity: 'common' },
  90000047: { name: '高贵铁拳', hero: '亡灵王', rarity: 'common' },
  90000048: { name: '动作人偶', hero: '女王', rarity: 'epic', key: 'action_figure' },
  90000049: { name: '流星法杖', hero: '亡灵王', rarity: 'epic', key: 'meteor_staff' },
  90000050: { name: '冰霜薄片', hero: '闰土', rarity: 'epic', key: 'frost_flake' },
  90000051: { name: '木马', hero: '蛮王', rarity: 'epic', key: 'stick_horse' },
  90000052: { name: '火焰之心', hero: '龙爵', rarity: 'common' },
  90000053: { name: '火箭背包', hero: '龙爵', rarity: 'epic', key: 'rocket_backpack' },
  90000056: { name: '震荡冲击波', hero: '龙爵', rarity: 'common' },
  90000057: { name: '烈焰喷射器', hero: '龙爵', rarity: 'common' },
  90000059: { name: '雷电獠牙', hero: '龙爵', rarity: 'common' },
  90000060: { name: '复仇牌组', hero: '龙爵', rarity: 'epic', key: 'revenge_deck' },
  90000061: { name: '传送吊坠', hero: '亡灵王', rarity: 'common' }
};

/**
 * 真实 TH15–TH19 关键新建/合并防御清单（gameId 全部对齐 static_data.json）
 */
export const KEY_DEFENSES = [
  { key: 'spiky_tower', label: 'TH19 尖刺之塔', minTh: 19, gameId: 1000107 },
  { key: 'guardian_shrine', label: 'TH19 守护神龛', minTh: 19, gameId: 1000105 },
  { key: 'firecracker_tower', label: 'TH19 爆竹之塔', minTh: 19, gameId: 1000108 },
  { key: 'super_wizard_tower', label: 'TH18 超级法师塔', minTh: 18, gameId: 1000102 },
  { key: 'revenge_tower', label: 'TH18 复仇之塔', minTh: 18, gameId: 1000086 },
  { key: 'firespitter', label: 'TH17 炎狱喷火器', minTh: 17, gameId: 1000089 },
  { key: 'multi_gear_tower', label: 'TH17 多功能改装塔', minTh: 17, gameId: 1000079 },
  { key: 'merged_archer', label: 'TH16 合并多头箭塔', minTh: 16, gameId: 1000084 },
  { key: 'ricochet_cannon', label: 'TH16 合并弹跳加农炮', minTh: 16, gameId: 1000085 },
  { key: 'monolith', label: 'TH15 巨石碑', minTh: 15, gameId: 1000077 },
  { key: 'spell_tower', label: 'TH15 法术塔', minTh: 15, gameId: 1000072 }
];

export const FALLBACK_LAYOUTS = [
  {
    id: 'global_th19_cwl_01',
    village: 'home',
    townHall: 19,
    category: 'cwl',
    title: 'TH19 冠军联赛双尖刺塔 + 守护神龛防三星盒子阵',
    author: 'r/COCBaseLayouts · Kael',
    source: 'curated',
    tags: ['TH19', '防龙爵空军', '防电靴前戏'],
    description: '围绕双尖刺之塔、复仇之塔与双超法塔布置交叉火力，大本守卫推荐配远程法师群，反三星极稳。',
    copyUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH19%3AWB%3AAAAADwAAAAKDemoTH19CWL01',
    previewImage: './assets/layouts/war-grid.png',
    requiredDefenses: ['spiky_tower', 'guardian_shrine', 'super_wizard_tower', 'revenge_tower', 'firespitter'],
    upvotes: 512,
    updatedAt: '2026-12-23'
  },
  {
    id: 'global_th19_newth_02',
    village: 'home',
    townHall: 19,
    category: 'trophy',
    title: 'TH19 刚升本过渡阵（无需爆竹塔 · 防电靴防根蔓）',
    author: 'Chief · Atlas',
    source: 'curated',
    tags: ['TH19过渡', '无需爆竹塔', '传奇冲杯'],
    description: '已适配双尖刺之塔与守护神龛，不依赖爆竹塔，刚升 19 本未满防阶段也能直接完整导入。',
    copyUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH19%3AHV%3AAAAADwAAAAKDemoTH19NEW02',
    previewImage: './assets/layouts/trophy-ring.png',
    requiredDefenses: ['spiky_tower', 'guardian_shrine', 'super_wizard_tower', 'revenge_tower'],
    upvotes: 388,
    updatedAt: '2026-12-22'
  },
  {
    id: 'global_th18_war_03',
    village: 'home',
    townHall: 18,
    category: 'war',
    title: 'TH18 双超级法师塔 + 复仇塔反三星菱形阵',
    author: 'r/COCBaseLayouts · Nova',
    source: 'curated',
    tags: ['TH18', '防咏王火球', '部落战'],
    description: '超法塔与复仇塔斜角牵制，核心高血建筑严格保持 5 格间距，克制火球与龙爵快攻。',
    copyUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH18%3AWB%3AAAAADwAAAAKDemoTH18WAR03',
    previewImage: './assets/layouts/diamond-war.png',
    requiredDefenses: ['super_wizard_tower', 'revenge_tower', 'firespitter', 'multi_gear_tower'],
    upvotes: 342,
    updatedAt: '2026-12-21'
  },
  {
    id: 'global_th17_war_04',
    village: 'home',
    townHall: 17,
    category: 'war',
    title: 'TH17 双喷火器防飞艇防根蔓经典部落战阵',
    author: 'Chief · Vex',
    source: 'curated',
    tags: ['TH17', '防根蔓', '防飞艇'],
    description: '双炎狱喷火器封锁 3/9 点中轴，黑雷精准拦截飞艇路线。',
    copyUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH17%3AWB%3AAAAADwAAAAKDemoTH17WAR04',
    previewImage: './assets/layouts/war-grid.png',
    requiredDefenses: ['firespitter', 'multi_gear_tower', 'merged_archer', 'ricochet_cannon'],
    upvotes: 276,
    updatedAt: '2026-12-20'
  },
  {
    id: 'global_th16_farming_05',
    village: 'home',
    townHall: 16,
    category: 'farming',
    title: 'TH16 护黑油日常发育过渡阵（不吃合并防御）',
    author: 'Chief · Milo',
    source: 'curated',
    tags: ['TH16', '护黑油', '刚升本友好'],
    description: '资源库分散防隐秘哥布林，适合四王轮流升级期间安心攒黑。',
    copyUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH16%3AHV%3AAAAADwAAAAKDemoTH16FARM05',
    previewImage: './assets/layouts/farming-core.png',
    requiredDefenses: ['monolith', 'spell_tower'],
    upvotes: 210,
    updatedAt: '2026-12-19'
  },
  {
    id: 'global_bh10_trophy_06',
    village: 'builder',
    townHall: 10,
    category: 'trophy',
    title: 'BH10 夜世界双阶段防六星冲杯阵',
    author: 'Chief · Shadow',
    source: 'curated',
    tags: ['夜世界', '防女巫蝙蝠'],
    description: '一阶段压制地面入口，二阶段奥仔小屋四周密集弹跳防六星。',
    copyUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=BH10%3ABB%3AAAAADwAAAAKDemoBH1006',
    previewImage: './assets/layouts/builder-base.png',
    requiredDefenses: [],
    upvotes: 142,
    updatedAt: '2026-12-17'
  },
  {
    id: 'global_ch10_capital_07',
    village: 'capital',
    townHall: 10,
    category: 'war',
    title: 'CH10 部落都城之巅防两刀神阵',
    author: 'Chief · Forge',
    source: 'curated',
    tags: ['突袭周末', '高突袭币'],
    description: '重炮与炸弹塔分散并配冰冻区，稳逼对手 3~4 刀。',
    copyUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=CH10%3ACC%3AAAAADwAAAAKDemoCH1007',
    previewImage: './assets/layouts/capital-peak.png',
    requiredDefenses: [],
    upvotes: 129,
    updatedAt: '2026-12-16'
  }
];

export const GLOBAL_ARMIES = [
  {
    id: 'army_th19_rc_dragon_duke_01',
    townHall: 19,
    style: 'air',
    difficulty: '中等',
    title: 'TH19 闰土电靴火箭长矛 + 龙爵火箭背包空军平推',
    summary: '完美避开蛮王躺王！闰土电靴隐身前戏吃掉一片尖刺塔/喷火器，随后飞龙 + 龙爵(火箭背包+复仇牌组) + 亡灵王(流星法杖)一字推平。',
    housingSpace: 340,
    spellSpace: 11,
    requiredEquipments: ['electro_boots', 'rocket_spear', 'rocket_backpack', 'meteor_staff'],
    requiredConditions: [],
    alternativeTip: '6 选 4 英雄机制下，哪怕蛮王正在躺王升级也能满编四英雄直接开打！',
    troops: [
      { name: '飞龙', count: 12 },
      { name: '气球兵', count: 10 },
      { name: '龙骑士', count: 2 },
      { name: '龙宝', count: 2 }
    ],
    spells: [
      { name: '隐身法术', count: 7 },
      { name: '狂暴法术', count: 1 },
      { name: '冰冻法术', count: 2 }
    ],
    siegeMachine: '攻城飞艇 / 攻城滚木车',
    heroesHint: '闰土(电靴+火箭长矛) · 龙爵(火箭背包+复仇牌组) · 亡灵王(暗黑宝珠+流星法杖) · 咏王(永生+狂暴)',
    copyUrl: 'https://link.clashofclans.com/en?action=CopyArmy&army=u12x8-10x5-2x65-2x23s7x35-1x2-2x5'
  },
  {
    id: 'army_th19_root_action_02',
    townHall: 19,
    style: 'ground',
    difficulty: '简单',
    title: 'TH19 根蔓女武神 + 女王动作人偶稳健平推流',
    summary: '无需女王魔镜和咏王火球！女王配动作人偶+巨箭清边，根蔓+女武神+德鲁伊中路硬拆双尖刺塔与复仇塔。',
    housingSpace: 340,
    spellSpace: 11,
    requiredEquipments: ['spiky_ball', 'action_figure', 'electro_boots'],
    requiredConditions: ['heroes_required'],
    alternativeTip: '如果蛮王正在躺升，可直接换龙爵或亡灵王补位出战。',
    troops: [
      { name: '根蔓骑士', count: 8 },
      { name: '瓦基丽武神', count: 10 },
      { name: '德鲁伊', count: 4 },
      { name: '学徒守护者', count: 1 }
    ],
    spells: [
      { name: '根蔓覆地法术', count: 2 },
      { name: '狂暴法术', count: 2 },
      { name: '冰冻法术', count: 3 }
    ],
    siegeMachine: '攻城训练营',
    heroesHint: '蛮王(尖刺足球+蛇形手环) · 女王(动作人偶+巨箭) · 咏王(永生+治疗书) · 闰土(电靴+长矛)',
    copyUrl: 'https://link.clashofclans.com/en?action=CopyArmy&army=u8x110-10x12-4x123-1x97s2x70-2x2-3x5'
  },
  {
    id: 'army_th19_fireball_mirror_03',
    townHall: 19,
    style: 'hybrid',
    difficulty: '进阶',
    title: 'TH19 咏王满级火球 + 女王魔镜超女巫慢推',
    summary: '高门槛职业体系：强依赖 21+ 级火球与高阶魔镜精准爆核心，不适合火球/魔镜未成型账号。',
    housingSpace: 340,
    spellSpace: 11,
    requiredEquipments: ['fireball', 'magic_mirror', 'spiky_ball'],
    requiredConditions: ['super_troop', 'heroes_required'],
    alternativeTip: '若火球低于 21 级或魔镜仅 1 级，建议先用上方「电靴龙爵流」或「根蔓动作人偶流」。',
    troops: [
      { name: '超级女巫', count: 4 },
      { name: '天使', count: 5 },
      { name: '超级炸弹人', count: 3 },
      { name: '气球兵', count: 6 }
    ],
    spells: [
      { name: '地震法术', count: 2 },
      { name: '隐身法术', count: 4 },
      { name: '狂暴法术', count: 2 },
      { name: '毒药法术', count: 1 }
    ],
    siegeMachine: '烈焰战车',
    heroesHint: '刚需满级咏王火球 + 女王魔镜，火球接地震直接蒸发超法塔群',
    copyUrl: 'https://link.clashofclans.com/en?action=CopyArmy&army=u4x66-5x7-3x28-6x5s2x10-4x35-2x2-1x9'
  },
  {
    id: 'army_th18_noepic_dragon_04',
    townHall: 18,
    style: 'air',
    difficulty: '简单',
    title: 'TH18/19 零史诗装备 · 巨箭克隆双龙保星流',
    summary: '零史诗装备也能打高本！女王巨箭+天使人偶开局扫防空，克隆飞艇爆核心，飞龙+龙骑稳推。',
    housingSpace: 320,
    spellSpace: 11,
    requiredEquipments: [],
    requiredConditions: [],
    alternativeTip: '对史诗装备零要求，哪怕有英雄在升级也能靠 6 选 4 轻松出战。',
    troops: [
      { name: '飞龙', count: 12 },
      { name: '气球兵', count: 10 },
      { name: '龙骑士', count: 1 }
    ],
    spells: [
      { name: '镜像法术', count: 2 },
      { name: '狂暴法术', count: 1 },
      { name: '冰冻法术', count: 3 }
    ],
    siegeMachine: '攻城飞艇（满气球）',
    heroesHint: '全普通装备：女王(巨箭+天使人偶) · 咏王(永生书+狂暴宝石) · 亡灵王(暗黑宝珠+金属裤)',
    copyUrl: 'https://link.clashofclans.com/en?action=CopyArmy&army=u12x8-10x5-1x65s2x16-1x2-3x5'
  },
  {
    id: 'army_all_sneaky_goblin_05',
    townHall: 16,
    style: 'farming',
    difficulty: '简单',
    title: '全高本通用 · 隐秘哥布林极速打鱼刷墙流',
    summary: '刷 19 本新墙与攒黑油天花板！不吃任何史诗装备，英雄随便躺升照样半小时爆库。',
    housingSpace: 320,
    spellSpace: 11,
    requiredEquipments: [],
    requiredConditions: ['super_troop'],
    alternativeTip: '只需开启隐秘哥布林，四王全躺照样全天候稳吃资源。',
    troops: [
      { name: '隐秘哥布林', count: 94 },
      { name: '超级炸弹人', count: 4 }
    ],
    spells: [
      { name: '弹跳法术', count: 3 },
      { name: '隐身法术', count: 3 },
      { name: '急速法术', count: 2 }
    ],
    siegeMachine: '攻城训练营（备用）',
    heroesHint: '零装备门槛，刷满那 25 块 1 级新墙的神器',
    copyUrl: 'https://link.clashofclans.com/en?action=CopyArmy&army=u94x55-4x28s3x3-3x35-2x11'
  }
];
