/**
 * 部落冲突 TH11–TH19 升本与英雄装备矿石优先级推荐引擎
 * 支持结合玩家真实导出的缺失防御、落后短板防御、未成型史诗装备动态生成 T0 -> T2 方案
 */

import { KEY_DEFENSES } from '../data/game-data.js?v=20261224-17';

export const STAGE_OPTIONS = [
  { key: 'fresh_th', label: '刚升本（0~14天）' },
  { key: 'mid_th', label: '本中发育期' },
  { key: 'late_th', label: '冲满本收尾' }
];

export const PLAYSTYLE_OPTIONS = [
  { key: 'war', label: '部落战 / 联赛三星' },
  { key: 'farming', label: '极速打鱼 / 刷墙' },
  { key: 'casual', label: '低操作稳推' }
];

const DEFENSE_NAME_MAP = Object.fromEntries(KEY_DEFENSES.map((d) => [d.key, d.label]));

export function getUpgradeAdvice({
  townHall = 19,
  stage = 'fresh_th',
  playstyle = 'war',
  missingItems = [],
  missingDefenses = [],
  underleveledDefenses = [],
  lowLevelEpics = []
} = {}) {
  const missingSet = new Set(missingItems || []);
  const defMissingNames = (missingDefenses || []).map((k) => DEFENSE_NAME_MAP[k] || k).slice(0, 4);

  const tiers = [];

  // T0: 立刻先升
  const t0Items = [];
  if (stage === 'fresh_th') {
    t0Items.push(
      {
        name: '进攻基建（部落城堡 / 英雄大厅 / 实验室 / 军团兵营）',
        reason: `刚升 TH${townHall} 先把进攻容量、援军上限与新兵种/军团等级拉起来，直接决定部落战与联赛星数`
      },
      {
        name: '兵营与法术工厂（如未满级）',
        reason: '人口与法术位是所有流派最硬的战斗力，零防御匹配负担'
      }
    );
  } else if (stage === 'mid_th') {
    t0Items.push(
      {
        name: '核心大防御（尖刺之塔 / 超级法师塔 / 复仇之塔 / 投石炮）',
        reason: '单座群伤或高血核心性价比远高于单体小塔，最快提升防三星能力'
      },
      {
        name: '主力英雄轮升（6 选 4 机制下保持 1 位英雄常驻升级）',
        reason: '有 6 位英雄可随时轮换出战 4 位，躺 1 位完全不影响部落战满编出击'
      }
    );
  } else {
    t0Items.push(
      {
        name: '收尾补齐合并前置与高阶黑雷/隐形电塔',
        reason: '高本三星成败往往取决于关键位置的黑雷与防空细节'
      }
    );
  }

  // 若导出 JSON 揪出了严重落后的新建短板防御（如 7 级防空配 16 级防空），直接置顶 T0！
  if (Array.isArray(underleveledDefenses) && underleveledDefenses.length > 0) {
    const worst = [...underleveledDefenses].sort((a, b) => (b.maxLevel - b.minLevel) - (a.maxLevel - a.minLevel))[0];
    t0Items.unshift({
      name: `补短板：先把 ${worst.count} 座 Lv.${worst.minLevel} ${worst.name} 追平（同村最高已 Lv.${worst.maxLevel}）`,
      reason: '低级新建筑升级耗时短、性价比极高，能立刻消除阵型里的薄弱突破口'
    });
  }

  tiers.push({
    tier: 'T0',
    title: '立刻优先（高回报 / 消除明显短板）',
    items: t0Items
  });

  // T1: 紧接着升（新防御、科技与装备矿石分配）
  const t1Items = [];

  if (defMissingNames.length > 0) {
    t1Items.push({
      name: `补建本级缺失新防御：${defMissingNames.join('、')}`,
      reason: '把本级新防御建齐后，TH19 阵型库里的所有高胜率阵型都能 100% 完整导入不缺位'
    });
  }

  if (playstyle === 'farming') {
    t1Items.push({
      name: '资源罐 + 隐秘哥布林 / 弹跳 / 隐身法术',
      reason: '刷墙攒黑不吃任何史诗装备，英雄随便轮躺照样半小时爆库'
    });
  } else if (playstyle === 'casual') {
    t1Items.push({
      name: '飞龙 / 根蔓骑士 / 德鲁伊 + 冰冻 / 狂暴',
      reason: '操作容错高、跨大本保值，联赛保二争三最省心'
    });
  } else {
    t1Items.push({
      name: '核心法术（隐身 / 冰冻 / 闪电）+ 攻城飞艇 / 滚木车',
      reason: '高阶法术跨流派通用，尤其是闪震达标后能为前戏省下 1~2 格法术空间'
    });
  }

  // 针对未成型史诗装备给出精准矿石建议
  const nearBreakpoint = (lowLevelEpics || []).filter((e) => e.level >= 15 && e.level < 21);
  if (nearBreakpoint.length > 0) {
    t1Items.push({
      name: `星辉矿石冲档建议：优先把 ${nearBreakpoint.slice(0, 2).map((e) => `${e.label}(Lv.${e.level})`).join('、')} 冲到 21/24 级质变档`,
      reason: '这几件史诗离关键质变档只差临门一脚，先集中砸满 1 件再练 1 级库存装备，避免矿石分散'
    });
  } else if (missingSet.has('electro_boots') || missingSet.has('fireball')) {
    t1Items.push({
      name: '矿石优先砸免费神装：永生书 / 治疗书 / 巨箭 / 暗黑宝珠（先拉满 18 级）',
      reason: '普通装备不消耗稀缺星辉矿石，成型速度最快，可无缝衔接高本空军/地面体系'
    });
  } else {
    t1Items.push({
      name: '星辉矿石集中突破 1~2 件版本核心史诗至 24/27 级',
      reason: '你的主力史诗已基本成型，剩余星辉矿石优先留给龙爵或下一件版本强势核心装备'
    });
  }

  tiers.push({
    tier: 'T1',
    title: '紧接着升（新防御补齐、流派科技与矿石分配）',
    items: t1Items
  });

  // T2: 靠后补齐
  tiers.push({
    tier: 'T2',
    title: '靠后补齐（建筑工人空档期穿插）',
    items: [
      {
        name: '迫击炮 / 小炸弹 / 资源采集器',
        reason: '升级周期长且对 19 本主力部队威胁较小，留到中后期补齐'
      },
      {
        name: '1 级新墙 & 溢出的城墙升级',
        reason: '每次工人刚好空闲前把溢出金币/圣水顺手刷掉几块新墙即可，绝不空置工人'
      }
    ]
  });

  return {
    summary:
      defMissingNames.length > 0
        ? `当前 TH${townHall} 缺 ${defMissingNames.length} 类新防御（${defMissingNames.join('、')}）：先清进攻基建与低级短板防御，再补齐新塔即可通抄全部 TH${townHall} 神阵。`
        : `当前 TH${townHall} 防御框架已齐备：保持 6 选 4 轮躺英雄不停工，星辉矿石集中冲 21/24 级质变档收益最高。`,
    tiers
  };
}
