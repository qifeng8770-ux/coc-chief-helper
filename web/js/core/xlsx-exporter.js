/**
 * 零第三方依赖纯 JS 标准 .xlsx 工作簿生成器（OpenXML + STORE ZIP + CRC32）
 * - 同时兼容 Node.js 与现代浏览器
 * - 生成 8 张专业工作表：
 *   1. 说明
 *   2. 部落概览
 *   3. CWL上场人员
 *   4. 当前成员
 *   5. 普通战统计
 *   6. 联赛战统计
 *   7. 综合对比
 *   8. 普通战上场人员
 */

const textEncoder = new TextEncoder();

// 预计算 IEEE 802.3 CRC32 查找表
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.max(1980, Math.min(2107, d.getFullYear()));
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);

  const dosTime = ((hours & 0x1F) << 11) | ((minutes & 0x3F) << 5) | (seconds & 0x1F);
  const dosDate = (((year - 1980) & 0x7F) << 9) | ((month & 0x0F) << 5) | (day & 0x1F);
  return { dosTime, dosDate };
}

/**
 * 将一组 { name, data: string | Uint8Array } 打包为标准无压缩（STORE, method 0）ZIP 字节流。
 */
function buildZipBytes(files, nowDate = new Date()) {
  const { dosTime, dosDate } = getDosDateTime(nowDate);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = textEncoder.encode(file.name);
    const dataBytes =
      file.data instanceof Uint8Array
        ? file.data
        : textEncoder.encode(String(file.data ?? ''));
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 + nameBytes.length)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034B50, true); // PK\x03\x04
    lv.setUint16(4, 20, true);         // version needed 2.0
    lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
    lv.setUint16(8, 0, true);          // method 0 (STORE)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);         // extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory File Header (46 + nameBytes.length)
    const cdHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdHeader.buffer);
    cv.setUint32(0, 0x02014B50, true); // PK\x01\x02
    cv.setUint16(4, 20, true);         // version made by
    cv.setUint16(6, 20, true);         // version needed
    cv.setUint16(8, 0x0800, true);     // UTF-8 flag
    cv.setUint16(10, 0, true);         // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);         // extra length
    cv.setUint16(32, 0, true);         // comment length
    cv.setUint16(34, 0, true);         // disk number start
    cv.setUint16(36, 0, true);         // internal attrs
    cv.setUint32(38, 0, true);         // external attrs
    cv.setUint32(42, offset, true);    // local header offset
    cdHeader.set(nameBytes, 46);

    centralParts.push(cdHeader);
    offset += localHeader.length + size;
  }

  const cdOffset = offset;
  let cdSize = 0;
  for (const part of centralParts) cdSize += part.length;

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054B50, true); // PK\x05\x06
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);
  ev.setUint16(20, 0, true);

  const totalLen = cdOffset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

/**
 * 过滤 XML 1.0 非法控制字符并做实体转义。
 */
function escapeXml(raw) {
  const cleaned = String(raw ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * 0-based 列号转 Excel 列字母（0 -> A, 25 -> Z, 26 -> AA）。
 */
function colIndexToLetter(colIdx) {
  let n = colIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/**
 * 估算文本在 Excel 中的显示宽度（中文/全角按 2 格计）。
 */
function estimateDisplayWidth(text) {
  const str = String(text ?? '');
  let width = 0;
  for (const ch of str) {
    const code = ch.codePointAt(0) || 0;
    if (
      (code >= 0x2E80 && code <= 0x9FFF) ||
      (code >= 0xAC00 && code <= 0xD7AF) ||
      (code >= 0xF900 && code <= 0xFAFF) ||
      (code >= 0xFF00 && code <= 0xFFEF) ||
      code > 0xFFFF
    ) {
      width += 2.1;
    } else {
      width += 1.05;
    }
  }
  return width;
}

/**
 * 样式索引常量（对应 xl/styles.xml 的 cellXfs 下标）：
 * 0: 默认
 * 1: 表头（深蓝灰底 #1F4E78，白色加粗居中）
 * 2: 正文左对齐文本
 * 3: 正文居中文本
 * 4: 正文整数（0）
 * 5: 正文两位小数（0.00）
 * 6: 正文百分比 1 位小数（0.0%）
 * 7: 正向星差（翠绿加粗 +0.00;-0.00;0.00）
 * 8: 负向星差（绯红加粗 +0.00;-0.00;0.00）
 * 9: 零值星差（+0.00;-0.00;0.00）
 * 10: 漏刀警示（红浅底红字加粗 0）
 * 11: 高亮真实均星（绿浅底绿字加粗 0.00）
 * 12: 章节小标题（浅灰蓝底加粗左对齐）
 * 13: 正文百分比 2 位小数（0.00%）
 */
const STYLE = {
  DEFAULT: 0,
  HEADER: 1,
  TEXT_LEFT: 2,
  TEXT_CENTER: 3,
  INT: 4,
  DEC2: 5,
  PCT1: 6,
  DIFF_POS: 7,
  DIFF_NEG: 8,
  DIFF_ZERO: 9,
  WARN_INT: 10,
  GOOD_DEC2: 11,
  SECTION: 12,
  PCT2: 13
};

function cellText(value, style = STYLE.TEXT_LEFT) {
  return { t: 's', v: String(value ?? ''), s: style };
}

function cellCenter(value) {
  return { t: 's', v: String(value ?? ''), s: STYLE.TEXT_CENTER };
}

function cellInt(value, style = STYLE.INT) {
  const n = Number(value);
  return { t: 'n', v: Number.isFinite(n) ? Math.round(n) : 0, s: style };
}

function cellDec2(value, style = STYLE.DEC2) {
  const n = Number(value);
  return { t: 'n', v: Number.isFinite(n) ? n : 0, s: style };
}

/**
 * 传入 0~100 的百分比数值（如 95.2），存入 Excel 标准小数 0.952 并套用百分比格式。
 */
function cellPct1(pctValue) {
  const n = Number(pctValue);
  const ratio = Number.isFinite(n) ? Math.round(n * 1000) / 100000 : 0;
  return { t: 'n', v: ratio, s: STYLE.PCT1 };
}

function cellPct2(pctValue) {
  const n = Number(pctValue);
  const ratio = Number.isFinite(n) ? Math.round(n * 10000) / 1000000 : 0;
  return { t: 'n', v: ratio, s: STYLE.PCT2 };
}

function cellDiff(value) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? n : 0;
  const s = safe > 0 ? STYLE.DIFF_POS : (safe < 0 ? STYLE.DIFF_NEG : STYLE.DIFF_ZERO);
  return { t: 'n', v: safe, s };
}

function cellMissed(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return { t: 'n', v: n, s: n > 0 ? STYLE.WARN_INT : STYLE.INT };
}

function cellTrueAvg(value) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? n : 0;
  return { t: 'n', v: safe, s: safe >= 2.7 ? STYLE.GOOD_DEC2 : STYLE.DEC2 };
}

function normalizeCell(raw) {
  if (raw && typeof raw === 'object' && ('t' in raw) && ('v' in raw)) {
    return raw;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { t: 'n', v: raw, s: Number.isInteger(raw) ? STYLE.INT : STYLE.DEC2 };
  }
  return { t: 's', v: String(raw ?? ''), s: STYLE.TEXT_LEFT };
}

function buildWorksheetXml({ headers = [], rows = [], freezeHeader = true, enableAutoFilter = false, colMinWidths = [] }) {
  const colCount = Math.max(
    headers.length,
    ...rows.map((r) => (Array.isArray(r) ? r.length : 0)),
    1
  );

  // 自动估算列宽
  const colWidths = new Array(colCount).fill(8);
  for (let c = 0; c < colCount; c += 1) {
    if (colMinWidths[c]) colWidths[c] = Math.max(colWidths[c], colMinWidths[c]);
    if (headers[c] !== undefined) {
      colWidths[c] = Math.max(colWidths[c], estimateDisplayWidth(headers[c]) + 3.5);
    }
  }
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < row.length; c += 1) {
      const cell = normalizeCell(row[c]);
      const sampleText =
        cell.t === 'n'
          ? (cell.s === STYLE.PCT1 || cell.s === STYLE.PCT2 ? '100.00%' : String(cell.v))
          : cell.v;
      const w = estimateDisplayWidth(sampleText) + 2.5;
      if (w > colWidths[c]) colWidths[c] = w;
    }
  }

  const colsXml = colWidths
    .map((w, idx) => {
      const clamped = Math.max(8, Math.min(54, Math.round(w * 10) / 10));
      return `<col min="${idx + 1}" max="${idx + 1}" width="${clamped}" customWidth="1"/>`;
    })
    .join('');

  const allRowXml = [];
  let rowIndex = 1;

  if (headers.length > 0) {
    const cellsXml = headers
      .map((h, cIdx) => {
        const ref = `${colIndexToLetter(cIdx)}${rowIndex}`;
        const text = escapeXml(h);
        return `<c r="${ref}" t="inlineStr" s="${STYLE.HEADER}"><is><t xml:space="preserve">${text}</t></is></c>`;
      })
      .join('');
    allRowXml.push(`<row r="${rowIndex}" ht="24" customHeight="1">${cellsXml}</row>`);
    rowIndex += 1;
  }

  for (const row of rows) {
    const arr = Array.isArray(row) ? row : [];
    const cellsXml = arr
      .map((rawCell, cIdx) => {
        const cell = normalizeCell(rawCell);
        const ref = `${colIndexToLetter(cIdx)}${rowIndex}`;
        const styleAttr = cell.s !== undefined ? ` s="${cell.s}"` : '';
        if (cell.t === 'n' && Number.isFinite(Number(cell.v))) {
          return `<c r="${ref}" t="n"${styleAttr}><v>${Number(cell.v)}</v></c>`;
        }
        const escaped = escapeXml(cell.v);
        return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escaped}</t></is></c>`;
      })
      .join('');
    allRowXml.push(`<row r="${rowIndex}">${cellsXml}</row>`);
    rowIndex += 1;
  }

  const totalRows = Math.max(1, rowIndex - 1);
  const lastColLetter = colIndexToLetter(colCount - 1);
  const dimensionRef = `A1:${lastColLetter}${totalRows}`;

  const sheetViewsXml = freezeHeader
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';

  const autoFilterXml =
    enableAutoFilter && headers.length > 0
      ? `<autoFilter ref="A1:${lastColLetter}${totalRows}"/>`
      : '';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<dimension ref="${dimensionRef}"/>` +
    sheetViewsXml +
    '<sheetFormatPr defaultRowHeight="20"/>' +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${allRowXml.join('')}</sheetData>` +
    autoFilterXml +
    '</worksheet>'
  );
}

function buildStylesXml() {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3">' +
    '<numFmt numFmtId="164" formatCode="0.00"/>' +
    '<numFmt numFmtId="165" formatCode="0.0%"/>' +
    '<numFmt numFmtId="166" formatCode="+0.00;-0.00;0.00"/>' +
    '</numFmts>' +
    '<fonts count="5">' +
    '<font><sz val="10"/><color rgb="FF1E293B"/><name val="Microsoft YaHei"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Microsoft YaHei"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FF0D8A4E"/><name val="Microsoft YaHei"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFC81E1E"/><name val="Microsoft YaHei"/></font>' +
    '</fonts>' +
    '<fills count="6">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1F4E78"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF1F8"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFDECEA"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F7EE"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border>' +
    '<left style="thin"><color rgb="FFD6DEE8"/></left>' +
    '<right style="thin"><color rgb="FFD6DEE8"/></right>' +
    '<top style="thin"><color rgb="FFD6DEE8"/></top>' +
    '<bottom style="thin"><color rgb="FFD6DEE8"/></bottom>' +
    '<diagonal/>' +
    '</border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="14">' +
    // 0: DEFAULT
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    // 1: HEADER
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    // 2: TEXT_LEFT
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    // 3: TEXT_CENTER
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
    // 4: INT
    '<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 5: DEC2
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 6: PCT1
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 7: DIFF_POS
    '<xf numFmtId="166" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 8: DIFF_NEG
    '<xf numFmtId="166" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 9: DIFF_ZERO
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 10: WARN_INT
    '<xf numFmtId="1" fontId="4" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 11: GOOD_DEC2
    '<xf numFmtId="164" fontId="3" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    // 12: SECTION
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
    // 13: PCT2
    '<xf numFmtId="10" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  );
}

function extractRecordMetric(value) {
  if (value === null || value === undefined) return '暂无记录';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  if (typeof value === 'object') {
    const main = value.value ?? value.record ?? value.max ?? value.count ?? value.points ?? value.streak;
    const date = value.date || value.timestamp || value.observedAt || '';
    if (main !== undefined && main !== null) {
      return date ? `${main}（${String(date).slice(0, 10)}）` : String(main);
    }
  }
  return '暂无记录';
}

function buildFullStatsRows(members = []) {
  return members.map((m) => [
    cellCenter(m.clanTag || ''),
    cellText(m.name || ''),
    cellCenter(m.tag || ''),
    cellInt(m.th || 0),
    cellInt(m.latestRounds || 0),
    cellInt(m.warsParticipated || 0),
    cellInt(m.actualAttacks || 0),
    cellMissed(m.missedAttacks || 0),
    cellInt(m.triples || 0),
    cellPct1(m.tripleRate || 0),
    cellInt(m.twoStars || 0),
    cellPct1(m.twoStarRate || 0),
    cellInt(m.oneStars || 0),
    cellPct1(m.oneStarRate || 0),
    cellInt(m.zeroStars || 0),
    cellPct1(m.zeroStarRate || 0),
    cellDec2(m.avgStars || 0),
    cellTrueAvg(m.trueAvgStars || 0),
    cellDec2(m.avgDefenseStars || 0),
    cellDiff(m.netStarDiff || 0),
    cellPct2(m.avgDestruction || 0),
    cellText(m.note || '')
  ]);
}

function formatInClanStatus(inClan) {
  return inClan === true ? '在部' : (inClan === false ? '已离部' : '未核实');
}

function buildActiveLineupRows(members = []) {
  return members.map((m) => [
    cellText(m.name || ''),
    cellCenter(m.tag || ''),
    cellInt(m.th || 0),
    cellCenter(formatInClanStatus(m.inClan)),
    cellInt(m.latestRounds || 0),
    cellInt(m.warsParticipated || 0),
    cellInt(m.actualAttacks || 0),
    cellMissed(m.missedAttacks || 0),
    cellInt(m.triples || 0),
    cellPct1(m.tripleRate || 0),
    cellDec2(m.avgStars || 0),
    cellTrueAvg(m.trueAvgStars || 0),
    cellDec2(m.avgDefenseStars || 0),
    cellDiff(m.netStarDiff || 0),
    cellPct2(m.avgDestruction || 0),
    cellText(m.note || '')
  ]);
}

export const SHEET_NAMES = [
  '说明',
  '部落概览',
  'CWL上场人员',
  '当前成员',
  '普通战统计',
  '联赛战统计',
  '综合对比',
  '普通战上场人员'
];

/**
 * 构建 8 工作表标准 .xlsx 文件二进制字节流（Uint8Array）。
 */
export function buildWarReportXlsxBytes(report = {}) {
  const safeReport = report && typeof report === 'object' ? report : {};
  const regular = safeReport.regular || { warCount: 0, wins: 0, losses: 0, ties: 0, winRate: 0, streak: 0, avgStars: 0, avgDestruction: 0, members: [], warCards: [] };
  const cwl = safeReport.cwl || { warCount: 0, wins: 0, losses: 0, ties: 0, winRate: 0, streak: 0, avgStars: 0, avgDestruction: 0, members: [], warCards: [] };
  const combined = Array.isArray(safeReport.combined) ? safeReport.combined : [];
  const currentRoster = Array.isArray(safeReport.currentRoster) ? safeReport.currentRoster : [];
  const cwlSeasons = Array.isArray(safeReport.cwlSeasons) ? safeReport.cwlSeasons : [];
  const records = safeReport.records || null;

  const clanName = safeReport.clanName || regular.clanName || cwl.clanName || '未命名部落';
  const clanTag = safeReport.clanTag || regular.clanTag || cwl.clanTag || '';
  const generatedAt = safeReport.generatedAt || new Date().toISOString();
  const totalFetched = Number(safeReport.totalFetched ?? (regular.warCount + cwl.warCount)) || 0;

  // Sheet 1: 说明
  const sheet1Xml = buildWorksheetXml({
    headers: ['指标 / 规则项', '计算口径与说明'],
    colMinWidths: [24, 60],
    rows: [
      [cellText('报表名称', STYLE.SECTION), cellText(`${clanName}${clanTag ? ` (${clanTag})` : ''} 部落战与 CWL 联赛多维统计报表`, STYLE.SECTION)],
      [cellText('生成时间'), cellText(generatedAt)],
      [cellText('数据来源'), cellText('ClashKing 公开零鉴权接口（历史战报 / CWL 赛季 / 成员入部记录 / 部落历史纪录）')],
      [cellText('普通战与 CWL 切分规则'), cellText('带联赛轮次 tag、warStartTime 或 attacksPerMember=1 的对局归入「联赛战统计（1刀/轮）」；其余常规对局归入「普通战统计（2刀/场）」，彻底避免联赛轮次混入普通战或误算漏刀。')],
      [cellText('平均星数'), cellText('实际出刀总星数 ÷ 历史进攻数（仅统计已出手刀次的质量）。')],
      [cellText('真实平均星'), cellText('实际出刀总星数 ÷ 应出总刀数（计入漏刀惩罚；例如 18 场应出 18 刀、实出 17 刀全三星，平均星=3.00，真实平均星=2.83）。')],
      [cellText('平均防守星'), cellText('每场参战敌方对己方打出的最高星数（bestOpponentAttack.stars，未被打记 0）之和 ÷ 历史战争数，越低说明阵型越能抗。')],
      [cellText('攻防平均星差'), cellText('真实平均星 − 平均防守星；正数代表每场净赚星（绿色），负数代表净亏星（红色）。')],
      [cellText('三星率 / 二星率 / 一星率 / 零星率'), cellText('对应星级刀数 ÷ 历史进攻数（保留 1 位小数百分比；0 刀时记 0.0%）。')],
      [cellText('平均摧毁率'), cellText('实际出刀摧毁率之和 ÷ 历史进攻数（保留 2 位小数百分比）。')],
      [cellText('近5场上场 / 当季上场轮数'), cellText('普通战表统计最近 5 场普通部落战中的上场次数；联赛战表统计最新一届 CWL 月份内的上场轮数（0~7）。')],
      [cellText('在部状态与备注'), cellText('结合实时在部成员列表三态标注「在部 / 已离部 / 未核实」与累计「漏N刀」提醒，方便管理层赛后复盘与发奖。')]
    ]
  });

  // Sheet 2: 部落概览
  const regTotalMissed = (regular.members || []).reduce((acc, m) => acc + (m.missedAttacks || 0), 0);
  const cwlTotalMissed = (cwl.members || []).reduce((acc, m) => acc + (m.missedAttacks || 0), 0);
  const overviewRows = [
    [cellText('基础档案', STYLE.SECTION), cellText('', STYLE.SECTION), cellText('', STYLE.SECTION), cellText('', STYLE.SECTION)],
    [cellText('部落名称'), cellText(clanName), cellText('部落标签'), cellCenter(clanTag || '-')],
    [cellText('导出时间'), cellText(generatedAt), cellText('样本总场数'), cellInt(totalFetched)],
    [cellText('当前统计人数'), cellInt(safeReport.currentMemberCount ?? currentRoster.length), cellText('实时在部名单'), cellCenter(safeReport.hasLiveRoster ? '已接入实时名单' : '按最近战报回退')],
    [cellText('历史最高连胜'), cellText(extractRecordMetric(records?.warWinStreak)), cellText('部落积分纪录'), cellText(extractRecordMetric(records?.clanPoints))],
    [cellText('普通部落战概览（2刀/场）', STYLE.SECTION), cellText('', STYLE.SECTION), cellText('', STYLE.SECTION), cellText('', STYLE.SECTION)],
    [cellText('统计场数'), cellInt(regular.warCount || 0), cellText('胜 / 负 / 平'), cellCenter(`${regular.wins || 0} 胜 / ${regular.losses || 0} 负 / ${regular.ties || 0} 平`)],
    [cellText('胜率'), cellPct1(regular.winRate || 0), cellText('当前连胜'), cellInt(regular.streak || 0)],
    [cellText('场均星数'), cellDec2(regular.avgStars || 0), cellText('场均摧毁率'), cellPct2(regular.avgDestruction || 0)],
    [cellText('参战人数'), cellInt((regular.members || []).length), cellText('累计漏刀总数'), cellMissed(regTotalMissed)],
    [cellText('CWL 联赛战概览（1刀/轮）', STYLE.SECTION), cellText('', STYLE.SECTION), cellText('', STYLE.SECTION), cellText('', STYLE.SECTION)],
    [cellText('统计轮数'), cellInt(cwl.warCount || 0), cellText('胜 / 负 / 平'), cellCenter(`${cwl.wins || 0} 胜 / ${cwl.losses || 0} 负 / ${cwl.ties || 0} 平`)],
    [cellText('胜率'), cellPct1(cwl.winRate || 0), cellText('最近赛季月份'), cellCenter(cwl.latestSeasonMonth || '-')],
    [cellText('场均星数'), cellDec2(cwl.avgStars || 0), cellText('场均摧毁率'), cellPct2(cwl.avgDestruction || 0)],
    [cellText('参战人数'), cellInt((cwl.members || []).length), cellText('累计漏刀总数'), cellMissed(cwlTotalMissed)]
  ];

  if (cwlSeasons.length > 0) {
    overviewRows.push([
      cellText('历届 CWL 联赛赛季战绩', STYLE.SECTION),
      cellText('段位', STYLE.SECTION),
      cellText('排名 / 规模', STYLE.SECTION),
      cellText('胜-平-负 / 总星', STYLE.SECTION)
    ]);
    for (const s of cwlSeasons.slice(0, 12)) {
      const leagueName = s?.warLeague?.name || s?.leagueName || '未知联赛';
      const rankText = s?.rank ? `第 ${s.rank} 名` : '-';
      const sizeText = s?.warSize ? `${s.warSize}v${s.warSize}` : '-';
      const rounds = s?.rounds || {};
      overviewRows.push([
        cellCenter(String(s?.season || '').slice(0, 7) || '-'),
        cellText(leagueName),
        cellCenter(`${rankText} · ${sizeText}`),
        cellCenter(`${rounds.won || 0}胜 ${rounds.tied || 0}平 ${rounds.lost || 0}负 · ${Number(s?.stars) || 0}星`)
      ]);
    }
  }

  const sheet2Xml = buildWorksheetXml({
    headers: ['指标项', '数值 / 内容', '关联指标', '数值 / 内容'],
    colMinWidths: [24, 24, 20, 26],
    rows: overviewRows
  });

  // Sheet 3: CWL上场人员（当季上场轮数 > 0）
  const cwlActiveMembers = (cwl.members || []).filter((m) => (m.latestRounds || 0) > 0);
  const sheet3Xml = buildWorksheetXml({
    headers: [
      '玩家', '玩家标签', '大本', '在部状态', '当季上场轮数', '历史联赛轮数',
      '历史进攻数', '漏刀数', '三星次数', '三星率', '平均星数', '真实平均星',
      '平均防守星', '攻防平均星差', '平均摧毁率', '备注'
    ],
    enableAutoFilter: true,
    rows: buildActiveLineupRows(cwlActiveMembers)
  });

  // Sheet 4: 当前成员
  const sheet4Xml = buildWorksheetXml({
    headers: [
      '部落标签', '玩家', '玩家标签', '大本', '入部日期', '在部状态',
      '普通战场数', '普通战漏刀', '普通战三星率', '普通战真实均星',
      '联赛轮数', '当季联赛上场', '联赛漏刀', '联赛三星率', '联赛真实均星',
      '总参战场数', '综合真实均星', '综合攻防星差'
    ],
    enableAutoFilter: true,
    rows: currentRoster.map((m) => [
      cellCenter(m.clanTag || clanTag),
      cellText(m.name || ''),
      cellCenter(m.tag || ''),
      cellInt(m.th || 0),
      cellCenter(m.joinedAt || '-'),
      cellCenter(!safeReport.hasLiveRoster ? '未核实（回退最近战表）' : formatInClanStatus(m.inClan)),
      cellInt(m.regWars || 0),
      cellMissed(m.regMissed || 0),
      cellPct1(m.regTripleRate || 0),
      cellTrueAvg(m.regTrueAvgStars || 0),
      cellInt(m.cwlWars || 0),
      cellInt(m.cwlLatestRounds || 0),
      cellMissed(m.cwlMissed || 0),
      cellPct1(m.cwlTripleRate || 0),
      cellTrueAvg(m.cwlTrueAvgStars || 0),
      cellInt(m.totalWars || 0),
      cellTrueAvg(m.overallTrueAvgStars || 0),
      cellDiff(m.overallNetDiff || 0)
    ])
  });

  // Sheet 5: 普通战统计（完整大表）
  const sheet5Xml = buildWorksheetXml({
    headers: [
      '部落标签', '玩家', '玩家标签', '大本', '近5场上场',
      '历史战争数', '历史进攻数', '漏刀数',
      '三星次数', '三星率', '二星次数', '二星率',
      '一星次数', '一星率', '零星次数', '零星率',
      '平均星数', '真实平均星', '平均防守星', '攻防平均星差',
      '平均摧毁率', '备注'
    ],
    enableAutoFilter: true,
    rows: buildFullStatsRows(regular.members || [])
  });

  // Sheet 6: 联赛战统计（完整大表，第 5 列为当季上场轮数）
  const sheet6Xml = buildWorksheetXml({
    headers: [
      '部落标签', '玩家', '玩家标签', '大本', '当季上场轮数',
      '历史战争数', '历史进攻数', '漏刀数',
      '三星次数', '三星率', '二星次数', '二星率',
      '一星次数', '一星率', '零星次数', '零星率',
      '平均星数', '真实平均星', '平均防守星', '攻防平均星差',
      '平均摧毁率', '备注'
    ],
    enableAutoFilter: true,
    rows: buildFullStatsRows(cwl.members || [])
  });

  // Sheet 7: 综合对比
  const sheet7Xml = buildWorksheetXml({
    headers: [
      '部落标签', '玩家', '玩家标签', '大本', '在部状态', '入部日期',
      '普通战场数', '普通战进攻', '普通战漏刀', '普通战三星率', '普通战真实均星', '普通战星差',
      '联赛轮数', '当季联赛上场', '联赛进攻', '联赛漏刀', '联赛三星率', '联赛真实均星', '联赛星差',
      '总参战场数', '综合真实均星', '综合攻防星差'
    ],
    enableAutoFilter: true,
    rows: combined.map((m) => [
      cellCenter(m.clanTag || clanTag),
      cellText(m.name || ''),
      cellCenter(m.tag || ''),
      cellInt(m.th || 0),
      cellCenter(formatInClanStatus(m.inClan)),
      cellCenter(m.joinedAt || '-'),
      cellInt(m.regWars || 0),
      cellInt(m.regAttacks || 0),
      cellMissed(m.regMissed || 0),
      cellPct1(m.regTripleRate || 0),
      cellTrueAvg(m.regTrueAvgStars || 0),
      cellDiff(m.regNetDiff || 0),
      cellInt(m.cwlWars || 0),
      cellInt(m.cwlLatestRounds || 0),
      cellInt(m.cwlAttacks || 0),
      cellMissed(m.cwlMissed || 0),
      cellPct1(m.cwlTripleRate || 0),
      cellTrueAvg(m.cwlTrueAvgStars || 0),
      cellDiff(m.cwlNetDiff || 0),
      cellInt(m.totalWars || 0),
      cellTrueAvg(m.overallTrueAvgStars || 0),
      cellDiff(m.overallNetDiff || 0)
    ])
  });

  // Sheet 8: 普通战上场人员（近 5 场上场 > 0）
  const regActiveMembers = (regular.members || []).filter((m) => (m.latestRounds || 0) > 0);
  const sheet8Xml = buildWorksheetXml({
    headers: [
      '玩家', '玩家标签', '大本', '在部状态', '近5场上场', '历史战争数',
      '历史进攻数', '漏刀数', '三星次数', '三星率', '平均星数', '真实平均星',
      '平均防守星', '攻防平均星差', '平均摧毁率', '备注'
    ],
    enableAutoFilter: true,
    rows: buildActiveLineupRows(regActiveMembers)
  });

  const sheetsXml = [
    sheet1Xml,
    sheet2Xml,
    sheet3Xml,
    sheet4Xml,
    sheet5Xml,
    sheet6Xml,
    sheet7Xml,
    sheet8Xml
  ];

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    SHEET_NAMES.map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    ).join('') +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets>' +
    SHEET_NAMES.map(
      (name, idx) =>
        `<sheet name="${escapeXml(name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    ).join('') +
    '</sheets>' +
    '</workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    SHEET_NAMES.map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    ).join('') +
    `<Relationship Id="rId${SHEET_NAMES.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const entries = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: buildStylesXml() },
    ...sheetsXml.map((xml, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      data: xml
    }))
  ];

  return buildZipBytes(entries, new Date(generatedAt));
}

/**
 * 浏览器端触发下载 .xlsx 标准工作簿。
 */
export function downloadWarReportXlsx(report, filename) {
  const bytes = buildWarReportXlsxBytes(report);
  const safeName =
    filename && String(filename).trim()
      ? (String(filename).trim().endsWith('.xlsx') ? String(filename).trim() : `${String(filename).trim()}.xlsx`)
      : `部落战报_${(report?.clanName || report?.clanTag || 'clan').replace(/[\\/:*?"<>|#]/g, '')}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  if (typeof Blob === 'function' && typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }
  return bytes;
}
