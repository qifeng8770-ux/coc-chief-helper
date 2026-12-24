import test from 'node:test';
import assert from 'node:assert/strict';

import {
  POSTER_SHARE_URL,
  POSTER_THEMES,
  buildPosterViewModel,
  encodeQrMatrix,
  renderHonorPosterToDataUrl
} from '../web/js/core/honor-poster.js?v=20261224-20';
import {
  SHARE_FOOTER_LINE,
  appendShareFooter,
  formatWarReportText,
  formatWarPlanText,
  formatDonationReportText,
  formatAllianceRecruitText,
  formatInactiveRadarText
} from '../web/js/core/clan-intel.js?v=20261224-20';

const TARGET_URL = 'https://qifeng8770-ux.github.io/coc-chief-helper/';

// ---------- 独立 ISO/IEC 18004 QR 解码与 RS 校验器（测试侧反向核验） ----------

const DEC_GF_EXP = new Uint8Array(512);
const DEC_GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    DEC_GF_EXP[i] = x;
    DEC_GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) DEC_GF_EXP[i] = DEC_GF_EXP[i - 255];
})();

function decGfMul(a, b) {
  return a === 0 || b === 0 ? 0 : DEC_GF_EXP[DEC_GF_LOG[a] + DEC_GF_LOG[b]];
}

function decRsSyndromes(codewordBlock, ecCount) {
  const syndromes = [];
  for (let i = 0; i < ecCount; i += 1) {
    const root = DEC_GF_EXP[i];
    let evalVal = 0;
    for (let j = 0; j < codewordBlock.length; j += 1) {
      evalVal = decGfMul(evalVal, root) ^ codewordBlock[j];
    }
    syndromes.push(evalVal);
  }
  return syndromes;
}

const DEC_SPECS = {
  L: {
    3: { ecPerBlock: 15, blocks: [55] },
    4: { ecPerBlock: 20, blocks: [80] },
    7: { ecPerBlock: 20, blocks: [78, 78] },
    8: { ecPerBlock: 24, blocks: [97, 97] },
    9: { ecPerBlock: 30, blocks: [116, 116] },
    10: { ecPerBlock: 18, blocks: [68, 68, 69, 69] }
  },
  M: {
    3: { ecPerBlock: 26, blocks: [44] },
    4: { ecPerBlock: 18, blocks: [32, 32] },
    7: { ecPerBlock: 18, blocks: [31, 31, 31, 31] },
    8: { ecPerBlock: 22, blocks: [38, 38, 39, 39] },
    9: { ecPerBlock: 22, blocks: [36, 36, 36, 37, 37] },
    10: { ecPerBlock: 26, blocks: [43, 43, 43, 43, 44] }
  }
};

const DEC_ALIGN_CENTERS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

function decMaskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: throw new Error(`Invalid mask: ${mask}`);
  }
}

function verifyAndDecodeStandardQr(matrix) {
  assert.ok(Array.isArray(matrix) && matrix.length >= 21, 'matrix must be non-empty 2D array');
  const n = matrix.length;
  assert.equal((n - 21) % 4, 0, `size ${n} must satisfy 21 + 4*(v-1)`);
  const version = (n - 21) / 4 + 1;

  for (let r = 0; r < n; r += 1) {
    assert.equal(matrix[r].length, n, `row ${r} must have length ${n}`);
    for (let c = 0; c < n; c += 1) {
      assert.ok(matrix[r][c] === 0 || matrix[r][c] === 1, `cell (${r},${c}) must be 0 or 1`);
    }
  }

  // 1. 校验三处 7×7 Finder Pattern + 1 格分隔白边
  const checkFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        const expected = dist !== 2 && dist !== 4 ? 1 : 0;
        assert.equal(matrix[r][c], expected, `Finder/separator mismatch at (${r},${c})`);
      }
    }
  };
  checkFinder(0, 0);
  checkFinder(0, n - 7);
  checkFinder(n - 7, 0);

  // 2. 校验第 6 行 / 第 6 列 Timing Pattern
  for (let i = 8; i < n - 8; i += 1) {
    const expected = i % 2 === 0 ? 1 : 0;
    assert.equal(matrix[6][i], expected, `Horizontal timing mismatch at (6,${i})`);
    assert.equal(matrix[i][6], expected, `Vertical timing mismatch at (${i},6)`);
  }

  // 3. 校验右下角 Alignment Pattern（V2+）
  const centers = DEC_ALIGN_CENTERS[version] || [];
  if (version >= 2) {
    const cr = centers[centers.length - 1];
    const cc = centers[centers.length - 1];
    assert.equal(cr, n - 7);
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        const expected = dist !== 1 ? 1 : 0;
        assert.equal(matrix[cr + dr][cc + dc], expected, `Alignment mismatch at (${cr + dr},${cc + dc})`);
      }
    }
  }

  // 4. 校验 Dark Module
  assert.equal(matrix[4 * version + 9][8], 1, 'Dark module must be 1');

  // 5. 校验两处 15-bit Format Info 一致且通过 BCH(15,5) 检验
  const copy1Coords = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8],
    [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]
  ];
  let fmt1 = 0;
  for (let i = 0; i < 15; i += 1) {
    const [r, c] = copy1Coords[i];
    fmt1 |= (matrix[r][c] & 1) << i;
  }
  let fmt2 = 0;
  for (let i = 0; i < 8; i += 1) fmt2 |= (matrix[8][n - 1 - i] & 1) << i;
  for (let i = 8; i < 15; i += 1) fmt2 |= (matrix[n - 15 + i][8] & 1) << i;

  assert.equal(fmt1, fmt2, 'Two Format Info copies must match identically');

  const unmaskedFmt = fmt1 ^ 0x5412;
  let bchRem = unmaskedFmt;
  for (let i = 14; i >= 10; i -= 1) {
    if ((bchRem >>> i) & 1) bchRem ^= 0x537 << (i - 10);
  }
  assert.equal(bchRem, 0, 'Format Info must satisfy BCH(15,5) generator 0x537');

  const eccBits = (unmaskedFmt >>> 13) & 0b11;
  const mask = (unmaskedFmt >>> 10) & 0b111;
  const eccLevel = eccBits === 0b01 ? 'L' : eccBits === 0b00 ? 'M' : 'OTHER';
  assert.ok(eccLevel === 'L' || eccLevel === 'M', `Unexpected ECC bits: ${eccBits}`);

  // 6. 反向提取数据码字与 RS 纠错码字并完整解码原文本
  const isFunc = Array.from({ length: n }, () => new Array(n).fill(false));
  const markRect = (r1, c1, r2, c2) => {
    for (let r = Math.max(0, r1); r <= Math.min(n - 1, r2); r += 1) {
      for (let c = Math.max(0, c1); c <= Math.min(n - 1, c2); c += 1) {
        isFunc[r][c] = true;
      }
    }
  };
  markRect(0, 0, 8, 8);
  markRect(0, n - 8, 8, n - 1);
  markRect(n - 8, 0, n - 1, 8);
  for (let i = 0; i < n; i += 1) {
    isFunc[6][i] = true;
    isFunc[i][6] = true;
  }
  for (const cr of centers) {
    for (const cc of centers) {
      const overlapsFinder =
        (cr <= 8 && cc <= 8) ||
        (cr <= 8 && cc >= n - 9) ||
        (cr >= n - 9 && cc <= 8);
      if (!overlapsFinder) markRect(cr - 2, cc - 2, cr + 2, cc + 2);
    }
  }
  if (version >= 7) {
    markRect(0, n - 11, 5, n - 9);
    markRect(n - 11, 0, n - 9, 5);
  }

  const rawBits = [];
  let upward = true;
  for (let rightCol = n - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = rightCol - dx;
        if (isFunc[r][c]) continue;
        const bit = matrix[r][c] ^ (decMaskBit(mask, r, c) ? 1 : 0);
        rawBits.push(bit);
      }
    }
    upward = !upward;
  }

  const spec = DEC_SPECS[eccLevel]?.[version];
  assert.ok(spec, `Missing decoder spec for V${version}-${eccLevel}`);
  const totalDataCw = spec.blocks.reduce((a, b) => a + b, 0);
  const totalEcCw = spec.blocks.length * spec.ecPerBlock;
  const totalCw = totalDataCw + totalEcCw;

  const codewords = [];
  for (let i = 0; i < totalCw; i += 1) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) {
      byte = (byte << 1) | rawBits[i * 8 + b];
    }
    codewords.push(byte);
  }

  // 反交织数据块与 EC 块，校验 RS Syndrome 全为 0 且 EC 码非全零
  const dataBlocks = spec.blocks.map(() => []);
  const ecBlocks = spec.blocks.map(() => []);
  let ptr = 0;
  const maxDataLen = Math.max(...spec.blocks);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (let b = 0; b < spec.blocks.length; b += 1) {
      if (i < spec.blocks[b]) {
        dataBlocks[b].push(codewords[ptr++]);
      }
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks.length; b += 1) {
      ecBlocks[b].push(codewords[ptr++]);
    }
  }

  for (let b = 0; b < spec.blocks.length; b += 1) {
    assert.ok(ecBlocks[b].some((v) => v !== 0), `Block ${b} RS EC bytes must not be all zero`);
    const fullBlock = [...dataBlocks[b], ...ecBlocks[b]];
    const syndromes = decRsSyndromes(fullBlock, spec.ecPerBlock);
    assert.ok(
      syndromes.every((s) => s === 0),
      `Block ${b} RS syndromes must all be 0, got ${JSON.stringify(syndromes)}`
    );
  }

  // 解码 Byte Mode 原始 UTF-8 载荷
  const dataBits = [];
  for (const blk of dataBlocks) {
    for (const byte of blk) {
      for (let i = 7; i >= 0; i -= 1) dataBits.push((byte >>> i) & 1);
    }
  }
  const readBits = (offset, len) => {
    let v = 0;
    for (let i = 0; i < len; i += 1) v = (v << 1) | dataBits[offset + i];
    return v;
  };
  const mode = readBits(0, 4);
  assert.equal(mode, 0b0100, 'QR mode must be Byte Mode (0100)');
  const countBits = version <= 9 ? 8 : 16;
  const byteLen = readBits(4, countBits);
  const payloadBytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i += 1) {
    payloadBytes[i] = readBits(4 + countBits + i * 8, 8);
  }
  const decodedText = new TextDecoder('utf-8').decode(payloadBytes);

  return { version, size: n, eccLevel, mask, decodedText, totalDataCw, totalEcCw };
}

test('encodeQrMatrix: generates valid ISO/IEC 18004 QR matrix across V1~V10 (incl. V3-L, V4-M & V7~V10 alignment overlap)', () => {
  assert.equal(POSTER_SHARE_URL, TARGET_URL);

  // 默认 ECC Level L -> 自动选择 Version 3 (29×29)
  const matrixL = encodeQrMatrix(TARGET_URL);
  const resL = verifyAndDecodeStandardQr(matrixL);
  assert.equal(resL.version, 3);
  assert.equal(resL.size, 29);
  assert.equal(resL.eccLevel, 'L');
  assert.equal(resL.decodedText, TARGET_URL);

  // ECC Level M -> 自动选择 Version 4 (33×33, 双 RS 交织块)
  const matrixM = encodeQrMatrix(TARGET_URL, { ecc: 'M' });
  const resM = verifyAndDecodeStandardQr(matrixM);
  assert.equal(resM.version, 4);
  assert.equal(resM.size, 33);
  assert.equal(resM.eccLevel, 'M');
  assert.equal(resM.decodedText, TARGET_URL);

  // 回归 I-01：V7~V10 存在落在第 6 行/列的合法校正图案，全量解码与 RS Syndrome 必须 100% 为零
  const longSamples = [
    { ecc: 'L', len: 140, expectedVersion: 7 },
    { ecc: 'M', len: 140, expectedVersion: 8 },
    { ecc: 'L', len: 215, expectedVersion: 9 },
    { ecc: 'L', len: 260, expectedVersion: 10 }
  ];
  for (const s of longSamples) {
    const payload = `https://qifeng8770-ux.github.io/coc-chief-helper/?q=${'a'.repeat(s.len - 52)}`;
    const m = encodeQrMatrix(payload, { ecc: s.ecc });
    const decoded = verifyAndDecodeStandardQr(m);
    assert.equal(decoded.version, s.expectedVersion, `Expected V${s.expectedVersion} for ${s.ecc} len=${s.len}`);
    assert.equal(decoded.decodedText, payload);
  }
});

test('renderHonorPosterToDataUrl: renders bottom-right QR badge cleanly across all 4 poster themes without throwing', async () => {
  const origDocument = globalThis.document;
  try {
    for (const themeMeta of POSTER_THEMES) {
      const drawnTexts = [];
      const filledRects = [];
      const mockGrad = { addColorStop() {} };
      const mockCtx = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        globalAlpha: 1,
        shadowColor: '',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        lineCap: 'butt',
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        clip() {},
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        quadraticCurveTo() {},
        arc() {},
        fill() {},
        stroke() {},
        drawImage() {},
        createLinearGradient() { return mockGrad; },
        createRadialGradient() { return mockGrad; },
        measureText(t) { return { width: String(t || '').length * 14 }; },
        fillRect(x, y, w, h) {
          filledRects.push({ x, y, w, h, fill: this.fillStyle });
        },
        fillText(t, x, y) {
          drawnTexts.push({ text: String(t || ''), x, y });
        },
        strokeText() {}
      };

      globalThis.document = {
        createElement(tag) {
          assert.equal(tag, 'canvas');
          return {
            width: 0,
            height: 0,
            getContext(kind) {
              assert.equal(kind, '2d');
              return mockCtx;
            },
            toDataURL(mime) {
              assert.equal(mime, 'image/png');
              return `data:image/png;base64,MOCK_${themeMeta.id}`;
            }
          };
        }
      };

      const vm = buildPosterViewModel({
        profile: { name: '长安首领', tag: '#QCLJJRU08', townHall: 19 },
        clanName: '梦回大唐',
        now: new Date('2026-12-24T00:00:00Z')
      });
      const dataUrl = await renderHonorPosterToDataUrl(vm, { theme: themeMeta.id });
      assert.equal(dataUrl, `data:image/png;base64,MOCK_${themeMeta.id}`);

      // 验证四套主题均在底部绘制了引导文案与真实 QR 深色码点（> 200 个深色模块）
      assert.ok(
        drawnTexts.some((t) => t.text === '首领助手' && t.y >= 1290 && t.y <= 1415),
        `${themeMeta.id} should draw 「首领助手」 in bottom-right QR area`
      );
      assert.ok(
        drawnTexts.some((t) => t.text === '扫码生成同款战绩海报' && t.y >= 1290 && t.y <= 1415),
        `${themeMeta.id} should draw 「扫码生成同款战绩海报」 in bottom-right QR area`
      );
      const qrDarkModules = filledRects.filter(
        (r) => r.fill === '#0F172A' && r.x >= 900 && r.y >= 1295 && r.y <= 1415 && r.w <= 4 && r.h <= 4
      );
      assert.ok(
        qrDarkModules.length >= 250,
        `${themeMeta.id} should render real QR modules in bottom-right corner, got ${qrDarkModules.length}`
      );
    }
  } finally {
    if (origDocument === undefined) delete globalThis.document;
    else globalThis.document = origDocument;
  }
});

// ---------- 任务 2：一键复制发群清爽小尾巴测试 ----------

test('appendShareFooter: appends exact clean footer, prevents duplication, and preserves empty inputs', () => {
  assert.equal(SHARE_FOOTER_LINE, '数据生成：首领助手');

  // 正例：非空文本换行追加干净尾巴，且绝不含括号或免梯直连
  const out = appendShareFooter('【测试播报】\n全员满勤！');
  assert.equal(out, '【测试播报】\n全员满勤！\n数据生成：首领助手');
  assert.doesNotMatch(out, /免梯直连/);
  assert.doesNotMatch(out, /数据生成：首领助手[（(]/);

  // 幂等性与旧括号尾巴清洗：剥离「数据生成：首领助手（免梯直连）」并保留干净独立末行
  assert.equal(appendShareFooter(out), out);
  assert.equal(appendShareFooter(`${out}\n  \n`), out);
  assert.equal(
    appendShareFooter('【测试播报】\n数据生成：首领助手（免梯直连）'),
    '【测试播报】\n数据生成：首领助手'
  );
  assert.equal(out.split('数据生成：首领助手').length - 1, 1);

  // 反例：空字符串 / 纯空白 / null / undefined 均返回空串 ""
  assert.equal(appendShareFooter(''), '');
  assert.equal(appendShareFooter('   \n\t  '), '');
  assert.equal(appendShareFooter(null), '');
  assert.equal(appendShareFooter(undefined), '');
});

test('all 5 clan-intel format*Text functions append clean share footer without forbidden parenthetical text', () => {
  const warSummary = {
    clanName: '梦回大唐',
    warCount: 2,
    wins: 2,
    losses: 0,
    ties: 0,
    winRate: 100,
    avgStars: 88,
    avgDestruction: 96.5,
    members: [
      {
        name: '三星哥',
        th: 19,
        actualAttacks: 4,
        expectedAttacks: 4,
        missedAttacks: 0,
        triples: 3,
        tripleRate: 75,
        avgStars: 2.75,
        warsParticipated: 2
      },
      {
        name: '漏刀侠',
        th: 18,
        actualAttacks: 2,
        expectedAttacks: 4,
        missedAttacks: 2,
        triples: 1,
        tripleRate: 50,
        avgStars: 2,
        warsParticipated: 2
      }
    ]
  };

  const outputs = [
    ['formatWarReportText(missed)', formatWarReportText(warSummary, 'missed')],
    ['formatWarReportText(mvp)', formatWarReportText(warSummary, 'mvp')],
    ['formatWarReportText(empty)', formatWarReportText(null, 'missed')],
    [
      'formatWarPlanText',
      formatWarPlanText([{ pos: 1, memberName: '一号位', th: 19, targetPos: 1, status: 'pending' }], '梦回大唐')
    ],
    ['formatWarPlanText(empty)', formatWarPlanText([], '梦回大唐')],
    [
      'formatDonationReportText',
      formatDonationReportText(
        {
          totalDonated: 1200,
          totalReceived: 300,
          avgRatio: 4,
          qualifiedCount: 1,
          warningCount: 0,
          rows: [{ name: '捐兵大佬', donated: 1200, received: 300, ratioLabel: '4.00', status: 'qualified', statusLabel: '达标' }]
        },
        500
      )
    ],
    ['formatDonationReportText(empty)', formatDonationReportText(null, 500)],
    [
      'formatAllianceRecruitText',
      formatAllianceRecruitText({
        configured: true,
        updatedAt: '2026-12-24T08:00:00.000Z',
        totalMembers: 47,
        totalVacancies: 3,
        totalDonations: 120000,
        rows: [{ name: '梦回大唐', tag: '#2RUUUJ8JJ', memberCount: 47, vacancies: 3, totalDonations: 120000, warWinStreak: 5, raidMedals: 1600, isSynced: true }]
      })
    ],
    ['formatAllianceRecruitText(unsynced)', formatAllianceRecruitText({ configured: false, rows: [{ name: '梦回大唐' }] })],
    [
      'formatInactiveRadarText',
      formatInactiveRadarText('梦回大唐', {
        compareDays: 7,
        compareDate: '2026-12-17',
        suspectCount: 1,
        watchCount: 0,
        rows: [{ name: '沉睡鱼', tag: '#DEAD1', roleLabel: '成员', townHallLevel: 18, status: 'suspect', reason: '近7天零活跃' }]
      })
    ],
    ['formatInactiveRadarText(null)', formatInactiveRadarText('梦回大唐', null)]
  ];

  for (const [label, text] of outputs) {
    assert.ok(text.endsWith('\n数据生成：首领助手'), `${label} must end with 「\\n数据生成：首领助手」`);
    assert.doesNotMatch(text, /免梯直连/, `${label} must not contain 「免梯直连」`);
    assert.equal(text.split('数据生成：首领助手').length - 1, 1, `${label} must not duplicate footer`);
  }
});
