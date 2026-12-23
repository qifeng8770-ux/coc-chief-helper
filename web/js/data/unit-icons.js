/**
 * 中文兵种/法术/攻城机器名 -> 本地缓存图标路径映射（./assets/units/）
 */

export const TROOP_ICON_BY_CN = {
  野蛮人: './assets/units/u_0.png',
  弓箭手: './assets/units/u_1.png',
  哥布林: './assets/units/u_2.png',
  巨人: './assets/units/u_3.png',
  炸弹人: './assets/units/u_4.png',
  气球兵: './assets/units/u_5.png',
  法师: './assets/units/u_6.png',
  天使: './assets/units/u_7.png',
  飞龙: './assets/units/u_8.png',
  皮卡超人: './assets/units/u_9.png',
  亡灵: './assets/units/u_10.png',
  野猪骑士: './assets/units/u_11.png',
  瓦基丽武神: './assets/units/u_12.png',
  戈仑石人: './assets/units/u_13.png',
  女巫: './assets/units/u_15.png',
  熔岩猎犬: './assets/units/u_17.png',
  巨石投手: './assets/units/u_22.png',
  飞龙宝宝: './assets/units/u_23.png',
  龙宝: './assets/units/u_23.png',
  掘地矿工: './assets/units/u_24.png',
  超级野蛮人: './assets/units/u_26.png',
  超级弓箭手: './assets/units/u_27.png',
  超级炸弹人: './assets/units/u_28.png',
  雪怪: './assets/units/u_53.png',
  隐秘哥布林: './assets/units/u_55.png',
  超级矿工: './assets/units/u_56.png',
  超级武神: './assets/units/u_57.png',
  冰人: './assets/units/u_58.png',
  雷电飞龙: './assets/units/u_59.png',
  超级法师: './assets/units/u_63.png',
  超级亡灵: './assets/units/u_64.png',
  龙骑士: './assets/units/u_65.png',
  超级女巫: './assets/units/u_66.png',
  超级巨石投手: './assets/units/u_80.png',
  超级飞龙: './assets/units/u_81.png',
  猎头英雄: './assets/units/u_82.png',
  超级野猪: './assets/units/u_83.png',
  雷电泰坦: './assets/units/u_95.png',
  学徒守护者: './assets/units/u_97.png',
  根蔓骑士: './assets/units/u_110.png',
  德鲁伊: './assets/units/u_123.png',
  投矛手: './assets/units/u_132.png',
  超级雪怪: './assets/units/u_147.png',
  熔炉: './assets/units/u_150.png',
  // 攻城机器
  攻城战车: './assets/units/u_51.png',
  攻城飞艇: './assets/units/u_52.png',
  攻城大气球: './assets/units/u_62.png',
  攻城训练营: './assets/units/u_75.png',
  攻城滚木车: './assets/units/u_87.png',
  滚木车: './assets/units/u_87.png',
  烈焰战车: './assets/units/u_91.png',
  攻城钻机: './assets/units/u_92.png',
  部队发射器: './assets/units/u_135.png'
};

export const SPELL_ICON_BY_CN = {
  闪电法术: './assets/units/s_0.png',
  治疗法术: './assets/units/s_1.png',
  狂暴法术: './assets/units/s_2.png',
  弹跳法术: './assets/units/s_3.png',
  冰冻法术: './assets/units/s_5.png',
  毒药法术: './assets/units/s_9.png',
  地震法术: './assets/units/s_10.png',
  急速法术: './assets/units/s_11.png',
  镜像法术: './assets/units/s_16.png',
  骷髅法术: './assets/units/s_17.png',
  蝙蝠法术: './assets/units/s_28.png',
  隐身法术: './assets/units/s_35.png',
  召回法术: './assets/units/s_53.png',
  根蔓覆地法术: './assets/units/s_70.png',
  复活法术: './assets/units/s_98.png',
  冰块法术: './assets/units/s_109.png',
  图腾法术: './assets/units/s_120.png',
  狂怒法术: './assets/units/s_123.png',
  英勇法术: './assets/units/s_153.png'
};

export function getTroopIcon(name = '') {
  if (TROOP_ICON_BY_CN[name]) return TROOP_ICON_BY_CN[name];
  for (const [k, v] of Object.entries(TROOP_ICON_BY_CN)) {
    if (name.includes(k)) return v;
  }
  return '';
}

export function getSpellIcon(name = '') {
  if (SPELL_ICON_BY_CN[name]) return SPELL_ICON_BY_CN[name];
  for (const [k, v] of Object.entries(SPELL_ICON_BY_CN)) {
    if (name.includes(k)) return v;
  }
  return '';
}
