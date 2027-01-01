#!/usr/bin/env node
// 人生K线：读 client.mjs kline 存下的 kline.json（和 AI 写的解读，可选），出一个离线能开的交互网页。只新建、只给本人读写，不覆盖。
// 用法：node kline_build.mjs --kline kline.json --out 人生K线.html [--parts kline-parts] [--name 页面左上角的名字] [--calibrated minute|second] [--log 人生日志]
//   --calibrated：出生时间是在网站「时辰校准」挑好回来的。minute＝校到分钟，一刻、五分钟、一分钟解开；second＝校到秒（请求里的时间带秒），秒级也解开。
//   --parts：写解读的目录，里面四份私有 JSON（01-dayun.json、02-years.json、03-months.json、04-days.json），每份是 { "<key>": {…} 或 null }。
//   解读先修两样机械的（单字补成词、KP 用词），再逐根查；查不过打 PART_INVALID、什么文件都不出，改完再跑。
//   某一根改两回还过不了就写 null，那一根页面上用程序拼的说法。
// Copyright 2026 杭州强势播传文化影视传媒有限公司
// SPDX-License-Identifier: Apache-2.0
import { existsSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readPrivateJSON, writePrivateBytes, reasonOf } from './private_files.mjs';
import { safeData } from './client.mjs';
import { packKline, checkKline, assets } from './kline_pack.mjs';
import { briefOf, PARTS } from './kline_brief.mjs';
import { mend, checkEntry } from './kline_rules.mjs';
import { scoreDays, scoreYears } from './life_score.mjs';

export const FOOT = '内容由 AI 生成，供你在娱乐中了解自己，不作为现实中做决定的依据。流年是天气，只决定顺风还是逆风 · 执天玄玑';
const MAXK = 32 * 1024 * 1024;

// 读四份解读、逐根查。回 { txt, problems }，problems 每条是一行要打出来的提示
export async function readParts(dir, J, { now } = {}) {
  const { out } = briefOf(J, { now });
  const kp = !!J.kp, txt = {}, problems = [];
  for (const p of PARTS) {
    const f = join(dir, p.file);
    let obj;
    try { obj = await readPrivateJSON(f, 2 * 1024 * 1024); } catch { problems.push(`PART_MISSING_OR_PRIVATE ${p.file}`); continue; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { problems.push(`PART_INVALID ${p.file} 整份要是 {"<key>": {…}} 的对象`); continue; }
    const want = new Map(out[p.lv].map((x) => [x.key, x]));
    for (const k of Object.keys(obj)) if (!want.has(k)) problems.push(`PART_INVALID ${p.file} ${k} 不是这一份要写的柱子（照 kline_brief.mjs 列的 key 写）`);
    for (const [k, it] of want) {
      if (!(k in obj)) { problems.push(`PART_INVALID ${p.file} ${k} 缺这一根（实在写不好就写 null）`); continue; }
      const e = obj[k]; if (e === null) continue;
      mend(e, { kp });
      const hits = checkEntry(p.lv, e, it);
      if (hits.length) for (const h of hits) problems.push(`PART_INVALID ${p.file} ${k} ${h}`);
      else txt[k] = { ...e, _状态: it.状态 };
    }
  }
  return { txt, problems };
}

const FLAGS = ['--kline', '--out', '--parts', '--name', '--calibrated', '--log'];
// K线日记（12-08）：带上他的人生日志，有大事的那天在日柱下面点金点、点开记过的日子先看他自己记的。只读本机日志，进的是他自己的私有网页
export function logYears(L) { const y = scoreYears(L.years); return y.length ? y : null; }   // 他亲口说过的那几年：年线上一颗金点一个小标签
export function logDays(L) {
  const lg = {}, at = (d) => (lg[Date.parse(d + 'T00:00:00Z') / 864e5] ||= {}), put = (d, k, v) => (at(d)[k] ||= []).push(v);
  for (const e of L.entries || []) {
    const a = Date.parse(e.日期 + 'T00:00:00Z'), z = e.止 ? Date.parse(e.止 + 'T00:00:00Z') : a;
    for (let t = a, n = 0; t <= z && n < 31; t += 864e5, n++) put(new Date(t).toISOString().slice(0, 10), '事', { w: e.发生了什么, ...(e.我的决定 ? { d: e.我的决定 } : {}) });
  }
  for (const s of scoreDays(L.entries)) at(s.日期).分 = [s.开, s.高, s.低, s.收];   // 过出来的那一根
  for (const e of L.entries || []) if (e.大小 === '大') at(e.止 || e.日期).大 = 1;   // 有大事的那天才在日柱下面点金点（天天记的人要是每天一颗，会铺成一片）
  for (const p of L.plans || []) put(p.日期, '打算', { p: p.打算, ...(p.结果 ? { r: p.结果, did: p.照没照打算 || '', own: p.他认同不认同 || '' } : {}) });
  for (const c of L.checks || []) put(c.日期, '对', { s: c.盘上说, sys: c.套 || '', v: c.他说, ...(c.他补的 ? { n: c.他补的 } : {}) });
  return lg;
}
export async function main(args, { now } = {}) {
  const f = {};
  for (let i = 0; i < args.length; i += 2) { const k = args[i], v = args[i + 1]; if (!FLAGS.includes(k) || !v || v.startsWith('--') || f[k]) throw Error('REPORT_CONFIG_INVALID'); f[k] = v; }
  if (!f['--kline'] || !f['--out'] || !/\.html?$/i.test(f['--out'])) throw Error('REPORT_CONFIG_INVALID');
  if (f['--name'] && (f['--name'].length > 12 || /[<>&"]/.test(f['--name']))) throw Error('REPORT_CONFIG_INVALID');
  if (f['--calibrated'] && !['minute', 'second'].includes(f['--calibrated'])) throw Error('REPORT_CONFIG_INVALID');
  if (existsSync(f['--out'])) throw Error('OUTPUT_EXISTS');
  if (resolve(f['--out']) === resolve(f['--kline'])) throw Error('REPORT_CONFIG_INVALID');
  const J = await readPrivateJSON(f['--kline'], MAXK);
  try { safeData(J); } catch { throw Error('KLINE_INVALID'); }
  const bad = checkKline(J);
  if (bad) throw Error(bad);
  let txt = {};
  if (f['--parts']) {
    const r = await readParts(f['--parts'], J, { now });
    if (r.problems.length) {
      for (const l of r.problems.slice(0, 60)) console.error(l);
      if (r.problems.length > 60) console.error(`PART_INVALID_MORE 另有 ${r.problems.length - 60} 条，先改上面这些再跑`);
      throw Error('REPORT_RULES_FAILED');
    }
    txt = r.txt;
  }
  let log = null, logY = null;
  if (f['--log']) { const { readLog } = await import('./life_log.mjs'); const L = await readLog(f['--log']); log = logDays(L); logY = logYears(L); }
  const name = f['--name'] || '我的人生';
  let html;
  try { ({ html } = packKline(J, { title: '人生K线 · ' + name, symbol: name, subtitle: '八字、紫微、西洋、印占四套交叉论证', foot: FOOT, lockFine: !f['--calibrated'], lockSec: f['--calibrated'] !== 'second', edge: true, luck: assets().luck, txt, log, logY })); } catch { throw Error('REPORT_INCOMPLETE'); }
  if (html.includes('%%') && /%%(TITLE|SYMBOL|SUB|FOOT|FUND|LIB|DATA|APP)%%/.test(html)) throw Error('REPORT_INCOMPLETE');
  await writePrivateBytes(f['--out'], Buffer.from(html, 'utf8'));
  console.log('REPORT_SAVED');
  console.log('READINGS ' + Object.keys(txt).length);
  // 画完人生K线就在 kline.json 旁边放好看盘文件夹的说明：装了很多 Skill 的电脑，第一次说「每天记一下」不一定挑得中玄玑（
  // 自己建日记文件、自己推干支）。AGENTS.md／CLAUDE.md 各家 AI 开对话都会自己读，已经有就不动。
  try { const { setupFolder } = await import('./life_log.mjs'); const { dirname, resolve: rs, join: jn } = await import('node:path'); console.log('FOLDER_NOTE ' + (await setupFolder(jn(dirname(rs(f['--kline'])), '人生日志'))).join('；')); } catch { /* 放不进去不影响网页 */ }
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2)).catch((e) => {
  const allowed = ['LOG_DIR_INVALID', 'LOG_INVALID', 'REPORT_INCOMPLETE', 'REPORT_CONFIG_INVALID', 'REPORT_RULES_FAILED', 'PRIVATE_FILE_INVALID', 'OUTPUT_EXISTS', 'KLINE_INVALID', 'KLINE_TIME_UNKNOWN', 'PRIVATE_CREATE_FAILED'];
  console.error(allowed.includes(e.message) ? e.message : 'REPORT_FAILED'); const w = reasonOf(e); if (w) console.error('WINDOWS_REASON ' + w); process.exitCode = 1;
});
