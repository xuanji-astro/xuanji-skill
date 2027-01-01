// 人生复盘 · 用户的 AI 写的复盘怎么查：六段、每段不太长、单字照全 Skill 的规矩、不说吉凶、不说准不准、往后不打包票。
// 「过去的事只写判断和印证、不给建议」「分清盘上说的、建议、他的决定、结果」程序查不全，写在提示词里。
// SPDX-License-Identifier: Apache-2.0
import { singles } from './kline_rules.mjs';

export const PARAS = 6;   // 一句话／天气和你自己／你的规律／破局／下一段怎么过／有没有变好（K线日记样张）
export const LIM = 240;
const BAD = [
  [/吉|(?<![得很太])凶|注定|劫数|犯太岁|破财|血光|灾/, '不说吉凶、不吓人：顺风逆风是天气，只说好走难走'],   // 「砍价砍得凶」「吵得很凶」是他自己的话，放行
  [/准确|很准|算准|玄学|应验|果然/, '不说准不准：他觉得「像」的地方不当证据'],
  [/一定会|必然|肯定会|绝对会/, '往后的只说天气和提醒，不打包票'],
  [/——|—/, '不用破折号'],
  [/不是[^。；！？\n]{0,30}而是/, '不写「不是……而是……」这种对比句'],
];

// 提到的日子只能是他记过的（第 2、3 段讲过去）或者往后两个月里的（第 4、5 段讲往后）：程序核，不许编
const DAY_RE = /(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*(?:日|号)/g;
const ISO_RE = /20\d{2}-(\d{1,2})-(\d{1,2})/g;   // 写成 2026-12-16 的也要核（12-08 英文版 Claude Code 这样写，漏过了日子核对）
function dateHits(paras, R) {
  if (!R || !R.期间) return [];
  const md = (s) => [+s.slice(5, 7), +s.slice(8, 10)];
  const logged = [...(R.逐件 || []).map((x) => x.日期), ...((R.打算 && R.打算.逐件) || []).map((x) => x.日期)].map(md);
  const t0 = Date.parse(R.期间.今天 + 'T00:00:00Z'), future = []; for (let i = 1; i <= 62; i++) future.push(md(new Date(t0 + i * 864e5).toISOString().slice(0, 10)));
  const ok = (list, m, d) => list.some(([mm, dd]) => dd === d && (!m || mm === m));
  const out = [];
  [[1, logged, '那天你没记，不能拿来当证据'], [2, logged, '那天你没记，不能拿来当证据'], [3, [...logged, ...future], '不在你记过的日子、也不在往后两个月里'], [4, [...logged, ...future], '不在你记过的日子、也不在往后两个月里']].forEach(([i, list, why]) => {
    const t = String(paras[i] || ''); for (const m of t.replace(ISO_RE, ' ').matchAll(DAY_RE)) { const mo = m[1] ? +m[1] : 0, d = +m[2]; if (!ok(list, mo, d)) out.push(`第 ${i + 1} 段提到「${m[0]}」：${why}`); }
    for (const m of t.matchAll(ISO_RE)) if (!ok(list, +m[1], +m[2])) out.push(`第 ${i + 1} 段提到「${m[0]}」：${why}`);
  });
  return out;
}

export function checkLifeConclusions(paras, R = null) {
  const hits = [];
  if (!Array.isArray(paras) || paras.length !== PARAS) hits.push(`要正好 ${PARAS} 段（现在 ${Array.isArray(paras) ? paras.length : 0} 段）`);
  (Array.isArray(paras) ? paras : []).forEach((p, i) => {
    const t = String(p || '').trim();
    if (!t) { hits.push(`第 ${i + 1} 段是空的`); return; }
    const n = [...t.replace(/[【】]/g, '')].length;
    if (n > LIM) hits.push(`第 ${i + 1} 段 ${n} 字，超过 ${LIM}`);
    for (const [re, why] of BAD) { const m = t.match(re); if (m) hits.push(`第 ${i + 1} 段「${m[0]}」：${why}`); }
    for (const s of singles(t)) hits.push(`第 ${i + 1} 段单字「${s}」：换成两个字以上的说法`);
    const g = t.match(/(?:分盘|这张盘|盘里|宫位|宫)管/); if (g) hits.push(`第 ${i + 1} 段「${g[0]}」：盘和宫位不写「管」，照它说的事直接讲`);   // 跟 _单字检/扫稿.js 同一条
  });
  if (Array.isArray(paras) && paras.length === PARAS) hits.push(...dateHits(paras, R));
  return hits;
}
