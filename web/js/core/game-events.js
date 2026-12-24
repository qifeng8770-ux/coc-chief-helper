/**
 * 《部落冲突》固定周期游戏内活动实时倒计时计算（纯 UTC 规则，零外部依赖）
 * - 部落竞赛：每月 UTC 22日 08:00 ~ 28日 08:00（北京时间 22日 16:00 ~ 28日 16:00）
 * - 周末都城突袭：每周五 UTC 07:00 ~ 周一 UTC 07:00（北京时间周五 15:00 ~ 周一 15:00）
 * - 部落对战联赛（CWL）：每月 UTC 1日 08:00 ~ 11日 08:00（北京时间 1日 16:00 ~ 11日 16:00）
 * - 赛季月卡结算：每月 1日 UTC 08:00（最后 7 天进入提醒状态）
 * - 商人每周刷新：每周二 UTC 08:00（北京时间周二 16:00）
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function formatEventCountdown(ms) {
  const safe = Math.max(0, Number(ms) || 0);
  if (safe < MINUTE_MS) return '不足1分钟';
  const days = Math.floor(safe / DAY_MS);
  const hours = Math.floor((safe % DAY_MS) / HOUR_MS);
  const mins = Math.floor((safe % HOUR_MS) / MINUTE_MS);
  if (days > 0) {
    return `${days}天 ${hours}小时`;
  }
  if (hours > 0) {
    return `${hours}小时 ${mins}分`;
  }
  return `${mins}分钟`;
}

function utcDate(year, monthIndex, day, hour = 8, minute = 0) {
  return Date.UTC(year, monthIndex, day, hour, minute, 0, 0);
}

function computeMonthlyWindow(nowMs, startDay, endDay, hourUtc = 8) {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();

  const startThis = utcDate(y, m, startDay, hourUtc);
  const endThis = utcDate(y, m, endDay, hourUtc);

  if (nowMs >= startThis && nowMs < endThis) {
    return { active: true, remainingMs: endThis - nowMs, startMs: startThis, endMs: endThis };
  }
  if (nowMs < startThis) {
    return { active: false, startsInMs: startThis - nowMs, startMs: startThis, endMs: endThis };
  }
  const startNext = utcDate(y, m + 1, startDay, hourUtc);
  const endNext = utcDate(y, m + 1, endDay, hourUtc);
  return { active: false, startsInMs: startNext - nowMs, startMs: startNext, endMs: endNext };
}

function computeRaidWeekendWindow(nowMs) {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat

  // 计算距离最近一个周五（含当天）的天数差
  const daysSinceFri = (dow - 5 + 7) % 7;
  const friStart = utcDate(y, m, day - daysSinceFri, 7, 0);
  const monEnd = friStart + 3 * DAY_MS;

  if (nowMs >= friStart && nowMs < monEnd) {
    return { active: true, remainingMs: monEnd - nowMs, startMs: friStart, endMs: monEnd };
  }
  const nextFriStart = nowMs < friStart ? friStart : friStart + 7 * DAY_MS;
  return { active: false, startsInMs: nextFriStart - nowMs, startMs: nextFriStart, endMs: nextFriStart + 3 * DAY_MS };
}

function computeNextSeasonEnd(nowMs) {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const thisFirst = utcDate(y, m, 1, 8, 0);
  const target = nowMs < thisFirst ? thisFirst : utcDate(y, m + 1, 1, 8, 0);
  const remainingMs = target - nowMs;
  return {
    active: remainingMs <= 7 * DAY_MS,
    remainingMs,
    startsInMs: remainingMs,
    endMs: target
  };
}

function computeNextTraderRefresh(nowMs) {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const dow = d.getUTCDay(); // 2=Tue
  const daysUntilTue = (2 - dow + 7) % 7;
  let target = utcDate(y, m, day + daysUntilTue, 8, 0);
  if (target <= nowMs) {
    target += 7 * DAY_MS;
  }
  return {
    active: false,
    startsInMs: target - nowMs,
    endMs: target
  };
}

/**
 * 返回 5 项固定周期活动（已按“进行中优先 -> 剩余时间升序 -> 即将开启升序”排好序）
 */
export function getRecurringGameEvents(nowMs = Date.now()) {
  const clanGames = computeMonthlyWindow(nowMs, 22, 28, 8);
  const cwl = computeMonthlyWindow(nowMs, 1, 11, 8);
  const raid = computeRaidWeekendWindow(nowMs);
  const season = computeNextSeasonEnd(nowMs);
  const trader = computeNextTraderRefresh(nowMs);

  const items = [
    {
      id: 'recurring_clan_games',
      title: '部落竞赛',
      summary: '做任务冲 50,000 积分领魔法书与宝石，单人做满 4000 分可多领 1 项额外奖励。',
      category: '周期活动',
      tone: 'gold',
      status: clanGames.active ? 'active' : 'upcoming',
      countdownLabel: clanGames.active ? `剩 ${formatEventCountdown(clanGames.remainingMs)}` : `${formatEventCountdown(clanGames.startsInMs)}后开启`,
      sortMs: clanGames.active ? clanGames.remainingMs : clanGames.startsInMs
    },
    {
      id: 'recurring_raid_weekend',
      title: '周末都城突袭',
      summary: '每周五 15:00 至周一 15:00 开放，每人 6 刀赢取突袭奖章换矿石与研究药水。',
      category: '周期活动',
      tone: 'sapphire',
      status: raid.active ? 'active' : 'upcoming',
      countdownLabel: raid.active ? `剩 ${formatEventCountdown(raid.remainingMs)}` : `${formatEventCountdown(raid.startsInMs)}后开启`,
      sortMs: raid.active ? raid.remainingMs : raid.startsInMs
    },
    {
      id: 'recurring_cwl',
      title: '部落对战联赛（CWL）',
      summary: '每月 1~2 日报名、连续 7 轮单刀对决，赢取联赛奖章兑换英雄之锤与皮肤。',
      category: '周期活动',
      tone: 'crimson',
      status: cwl.active ? 'active' : 'upcoming',
      countdownLabel: cwl.active ? `剩 ${formatEventCountdown(cwl.remainingMs)}` : `${formatEventCountdown(cwl.startsInMs)}后开启`,
      sortMs: cwl.active ? cwl.remainingMs : cwl.startsInMs
    },
    {
      id: 'recurring_season_end',
      title: '月卡 / 赛季银行结算',
      summary: '每月 1 日 16:00 结算月度挑战奖励与赛季银行资源，记得提前领完皮肤与魔法物品。',
      category: '赛季节点',
      tone: 'elixir',
      status: season.active ? 'active' : 'upcoming',
      countdownLabel: `剩 ${formatEventCountdown(season.remainingMs)}`,
      sortMs: season.remainingMs
    },
    {
      id: 'recurring_trader_refresh',
      title: '商人每周刷新',
      summary: '每周二 16:00 刷新突袭奖章商店（星辉/闪耀矿石、研究药水、训练药水补货）。',
      category: '周期节点',
      tone: 'emerald',
      status: 'upcoming',
      countdownLabel: `${formatEventCountdown(trader.startsInMs)}后刷新`,
      sortMs: trader.startsInMs
    }
  ];

  return items.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.sortMs - b.sortMs;
  });
}

/**
 * 过滤并整理来自 official-news.json 的近期限时特殊活动（自动过滤已过期条目）
 */
export function filterLiveSpecialEvents(rawEvents = [], nowMs = Date.now()) {
  if (!Array.isArray(rawEvents)) return [];
  const out = [];
  for (const ev of rawEvents) {
    if (!ev || typeof ev !== 'object') continue;
    const title = String(ev.title || '').trim();
    if (!title) continue;
    const endsAtMs = ev.endsAt ? Date.parse(ev.endsAt) : NaN;
    if (Number.isFinite(endsAtMs) && endsAtMs <= nowMs) continue;
    out.push({
      id: String(ev.id || title),
      title,
      summary: String(ev.summary || '').trim(),
      tag: String(ev.tag || '限时活动').trim(),
      tone: String(ev.tone || 'elixir').trim(),
      publishDate: String(ev.publishDate || '').trim(),
      endsAt: String(ev.endsAt || '').trim(),
      countdownLabel: Number.isFinite(endsAtMs) ? `剩 ${formatEventCountdown(endsAtMs - nowMs)}` : (ev.publishDate ? `${ev.publishDate} 发布` : '近期热推'),
      url: String(ev.url || '').trim()
    });
  }
  return out;
}
