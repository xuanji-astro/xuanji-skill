#!/usr/bin/env node
// 人生K线：写解读前读一次。不带 --part：打写法、格式和要写哪几根；带 --part 01-dayun.json：只打这一份要写的柱子和因素。
// 用法：node kline_brief.mjs kline.json [--part 01-dayun.json|02-years.json|03-months.json|04-days.json [--out 料-02-years.json]]
// 不输出出生年月日时地；因素是脱敏的盘面（术语原样），人生阶段只给粗的一段。
// Copyright 2026 杭州强势播传文化影视传媒有限公司
// SPDX-License-Identifier: Apache-2.0
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readPrivateJSON, writePrivateText, reasonOf } from './private_files.mjs';
import { packKline, checkKline } from './kline_pack.mjs';
import { pickBars } from './kline_vm.mjs';
import { LIM } from './kline_rules.mjs';

export const PARTS = [
  { file: '01-dayun.json', lv: 'DY', name: '每一步大运（十年一根）' },
  { file: '02-years.json', lv: 'Y', name: '前 3 年到后 7 年，一年一根' },
  { file: '03-months.json', lv: 'M', name: '这个月起 6 个月，一个节气月一根' },
  { file: '04-days.json', lv: 'D', name: '今天起 7 天，一天一根' },
];
const ITEM = '{"标签": "2～4 字，比如 工作、进账、感情、家里、身体、学习、朋友、出门、外地、搬家、说话、心情", "结论": "≤22 字", "适合": "≤14 字，没有就空着；已过的柱子空着", "留意": "≤14 字，没有就空着；已过的柱子空着", "印证": "≤18 字，只有已过的柱子写，其他空着", "依据": {"八字": "≤26 字，术语原样，这一套没指向这件事就空着", "紫微": "", "西洋": "", "印占": ""}}';
const SETS = '"各套": {"八字": {"白话": "≤22 字", "术语": "≤28 字"}, "紫微": {"白话": "", "术语": ""}, "西洋": {"白话": "", "术语": ""}, "印占": {"白话": "", "术语": ""}}';
const PICK = (a, b, who, src) => `"${a}": [{"${who}": ${src}, "结论": "≤18 字", "依据": "≤28 字，术语原样"}], "${b}": [同上]`;
export const FORMATS = {
  DY: { 写什么: '主线（先说这十年整体在平常线上方还是下方、在一辈子几步大运里排第几，再说走势：开头怎样、后来怎样）；事 3～4 条；这十年里最好的 2～3 年、最费劲的 2～3 年（只依据那一年的因素和分数）；四套各一句白话加一句术语。', 格式: `{"<key>": {"主线": "≤24 字", "事": [${ITEM}], ${SETS}, ${PICK('好的年份', '费劲的年份', '年', '2031')}}}` },
  Y: { 写什么: '主线；事 3～4 条；从给的候选里挑这一年最好的 2～3 个月、最费劲的 2～3 个月（「月」照候选的 label 抄）；四套各一句白话加一句术语。', 格式: `{"<key>": {"主线": "≤24 字", "事": [${ITEM}], ${SETS}, ${PICK('好的月份', '费劲的月份', '月', '"<候选 label>"')}}}` },
  M: { 写什么: '主线；事 2～3 条；从给的候选里挑这个月最好的 2～3 天、最费劲的 2～3 天（「日」照候选的 label 抄）；四套各一句白话加一句术语。', 格式: `{"<key>": {"主线": "≤24 字", "事": [${ITEM}], ${SETS}, ${PICK('好的日子', '费劲的日子', '日', '"<候选 label>"')}}}` },
  D: { 写什么: '主线；事 2～3 条；四套各一句白话加一句术语。周几、农历几号可以用上。', 格式: `{"<key>": {"主线": "≤24 字", "事": [${ITEM}], ${SETS}}}` },
};

export function briefOf(J, { now } = {}) {
  const bad = checkKline(J); if (bad) throw Error(bad);
  const { DATA } = packKline(J, {});
  return pickBars(DATA, { now });
}

export async function main(args) {
  let file = null, part = null, save = null;
  for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '--part' && !part && args[i + 1]) part = args[++i]; else if (a === '--out' && !save && args[i + 1]) save = args[++i]; else if (!a.startsWith('--') && !file) file = a; else throw Error('BRIEF_CONFIG_INVALID'); }
  if (!file || (part && !PARTS.some((p) => p.file === part))) throw Error('BRIEF_CONFIG_INVALID');
  const J = await readPrivateJSON(file, 32 * 1024 * 1024);
  const { today, out } = briefOf(J);
  if (part) {
    const p = PARTS.find((x) => x.file === part);
    const text = JSON.stringify({ schema: 'xuanji.kline-part/0.1', today, file: p.file, level: p.lv, 写什么: FORMATS[p.lv].写什么, 格式: FORMATS[p.lv].格式, 字数上限: LIM, items: out[p.lv] }, null, save ? 1 : 0) + '\n';
    if (save) { await writePrivateText(save, text); console.log('BRIEF_SAVED ' + p.file); return; }
    process.stdout.write(text);
    if (text.length > 20000) console.error('BRIEF_LONG 太长、一次读不完，就加 --out 料-' + p.file + ' 存在当前文件夹里再分段读；别往 /tmp 这类共用的文件夹放');
    return;
  }
  process.stdout.write(JSON.stringify({ schema: 'xuanji.kline-brief/0.1', today, 字数上限: LIM,
    parts: PARTS.map((p) => ({ file: p.file, level: p.lv, 是什么: p.name, 写什么: FORMATS[p.lv].写什么, 要写的柱子: out[p.lv].map((x) => ({ key: x.key, label: x.label, 状态: x.状态 })) })) }) + '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2)).catch((e) => {
  console.error(['BRIEF_CONFIG_INVALID', 'KLINE_INVALID', 'KLINE_TIME_UNKNOWN', 'PRIVATE_FILE_INVALID'].includes(e.message) ? e.message : 'BRIEF_FAILED');
  const w = reasonOf(e); if (w) console.error('WINDOWS_REASON ' + w); process.exitCode = 1;
});
