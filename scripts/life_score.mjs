#!/usr/bin/env node
// K线日记 · 给「过出来的」那一根打分：他随口说，他的 AI 只贴标签（好坏、大小、什么时候），分由这里固定算，不让他自己打分。
// 跟人生K线同一把尺子（0～100，平常线 50）、同一种画法：
//   一件事：好事在 50 上面、坏事在 50 下面，小 8、中 16、大 28；没有好坏的事不进分。
//   一天：收＝当天几件的平均，再垫一个 50（免得一件小事就算一整天）；最高最低＝最好、最糟的那一件；开＝上一次记下的收。
//   没记的日子空着，不拿平常线去填；说过话、但几件都没有好坏，那天就是平常 50。
// SPDX-License-Identifier: Apache-2.0
export const FEEL = ['好', '坏'];
export const SIZE = { 小: 8, 中: 16, 大: 28 };
export const WHEN = ['早上', '下午', '晚上', '一整天'];
const r1 = (v) => Math.round(v * 10) / 10;
const DAY = 864e5, dn = (s) => Date.parse(s + 'T00:00:00Z') / DAY, ymd = (n) => new Date(n * DAY).toISOString().slice(0, 10);

export const scoreItem = (x) => (x && FEEL.includes(x.好坏) && SIZE[x.大小] ? 50 + (x.好坏 === '好' ? 1 : -1) * SIZE[x.大小] : null);
export function scoreBar(items, open) {
  const v = items.map(scoreItem).filter((x) => x != null), 收 = r1((50 + v.reduce((a, b) => a + b, 0)) / (1 + v.length)), 开 = open == null ? 50 : open;
  return { 开, 高: Math.max(开, 收, ...v), 低: Math.min(开, 收, ...v), 收, 件: v.length };
}
// 日志 → 每天一根。只认贴过标签的（标签：真 就是贴过，哪怕没有好坏）；以前没贴标签的老日志不进分，也不算平常
export function scoreDays(entries, { from = null, to = null } = {}) {
  const by = new Map();
  for (const e of entries || []) {
    if (!e.标签) continue;
    const a = dn(e.日期), z = e.止 ? dn(e.止) : a;
    for (let d = a; d <= z && d - a < 31; d++) { if (!by.has(d)) by.set(d, []); by.get(d).push(e); }
  }
  const out = []; let open = null;
  for (const d of [...by.keys()].sort((x, y) => x - y)) {
    const b = scoreBar(by.get(d), open); open = b.收;
    const day = ymd(d); if ((from && day < from) || (to && day > to)) continue;
    out.push({ 日期: day, ...b });
  }
  return out;
}
// 他亲口说过的那几年：一年一个点，不画柱子；同一年说过几件就取平均，小标签用最后说的那一件
export function scoreYears(years) {
  const by = new Map();
  for (const y of years || []) { if (scoreItem(y) == null) continue; if (!by.has(y.年)) by.set(y.年, []); by.get(y.年).push(y); }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([年, L]) => ({ 年, 收: scoreBar(L, null).收, 短: L[L.length - 1].短, 说: L.map((x) => x.发生了什么) }));
}
