#!/usr/bin/env node
/**
 * 从 Supercell 官方静态图床（api-assets.clashofclans.com）下载全部家乡兵种、法术与攻城机器高清图标
 * 存入 web/assets/units/（若本机有 macOS sips 则顺手压缩为 108×108 视网膜轻图 ~10KB/张）
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../web/assets/units');
fs.mkdirSync(OUT_DIR, { recursive: true });

const STATIC_DATA_URL = 'https://assets.clashk.ing/static_data.json';

function hasSips() {
  try {
    execFileSync('which', ['sips'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function downloadIcon(url, outFile, useSips) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return 'missing';
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('image')) return 'missing';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 300) return 'missing';
    fs.writeFileSync(outFile, buf);
    if (useSips) {
      try {
        execFileSync('sips', ['-Z', '108', outFile], { stdio: 'ignore' });
      } catch {
        // 忽略缩放异常，保留原图
      }
    }
    return 'downloaded';
  } catch {
    return 'error';
  }
}

async function main() {
  const res = await fetch(STATIC_DATA_URL, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} static_data.json`);
  const staticJson = await res.json();
  const useSips = hasSips();

  const tasks = [];
  const seen = new Set();

  for (const t of staticJson.troops || []) {
    if (t.village !== 'home') continue;
    const shortId = Number(t._id) - 4000000;
    if (shortId < 0 || !t.name || seen.has(`u_${shortId}`)) continue;
    seen.add(`u_${shortId}`);
    const outFile = path.join(OUT_DIR, `u_${shortId}.png`);
    const url = `https://api-assets.clashofclans.com/troops/${encodeURIComponent(t.name)}.png`;
    tasks.push(async () => {
      if (fs.existsSync(outFile) && fs.statSync(outFile).size > 500) return 'cached';
      return downloadIcon(url, outFile, useSips);
    });
  }

  for (const s of staticJson.spells || []) {
    const shortId = Number(s._id) - 26000000;
    if (shortId < 0 || !s.name || seen.has(`s_${shortId}`)) continue;
    seen.add(`s_${shortId}`);
    const outFile = path.join(OUT_DIR, `s_${shortId}.png`);
    const url = `https://api-assets.clashofclans.com/spells/${encodeURIComponent(s.name)}.png`;
    tasks.push(async () => {
      if (fs.existsSync(outFile) && fs.statSync(outFile).size > 500) return 'cached';
      return downloadIcon(url, outFile, useSips);
    });
  }

  let downloaded = 0;
  let cached = 0;
  let missing = 0;
  let cursor = 0;

  await Promise.all(
    Array.from({ length: 10 }, async () => {
      while (cursor < tasks.length) {
        const idx = cursor;
        cursor += 1;
        const r = await tasks[idx]();
        if (r === 'downloaded') downloaded += 1;
        else if (r === 'cached') cached += 1;
        else missing += 1;
      }
    })
  );

  console.log(`Supercell official unit icons ready -> downloaded: ${downloaded}, cached: ${cached}, missing: ${missing}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
