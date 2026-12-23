/**
 * 国际服（兼容国服文本）阵型与配兵链接提取与解析器
 */

const URL_REGEX = /https?:\/\/[^\s"'<>，。！？、；）】》]+/i;

export function extractUrl(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  const match = rawText.trim().match(URL_REGEX);
  return match ? match[0].replace(/[)\]}.,;!?]+$/, '') : '';
}

export function parseShareLink(rawText) {
  const url = extractUrl(rawText);
  if (!url) {
    return { valid: false, reason: '未检测到有效链接，请粘贴游戏分享链接或群聊文本', url: '' };
  }

  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch (err) {
    // 忽略异常编码
  }

  const lower = `${decoded} ${rawText}`.toLowerCase();
  const kind = lower.includes('copyarmy') || lower.includes('army=') ? 'army' : 'layout';

  let village = 'home';
  let townHall = null;

  const th = /\bth(\d{1,2})\b/i.exec(decoded) || /(\d{1,2})\s*本/.exec(rawText);
  const bh = /\bbh(\d{1,2})\b/i.exec(decoded) || /夜世界\s*(\d{1,2})\s*本/.exec(rawText);
  const ch = /\bch(\d{1,2})\b/i.exec(decoded) || /都城\s*(\d{1,2})\s*本/.exec(rawText);

  if (bh) {
    village = 'builder';
    townHall = Number(bh[1]);
  } else if (ch) {
    village = 'capital';
    townHall = Number(ch[1]);
  } else if (th) {
    village = 'home';
    townHall = Number(th[1]);
  }

  return {
    valid: true,
    url,
    kind,
    village,
    townHall
  };
}
