#!/usr/bin/env node
// 人生复盘 · 拿他自己记下的事（人生日志）对他的人生K线，分清哪部分是天气、哪部分是自己。
// 天气＝人生K线那一根，跟网页同一段代码：收在平常线 50 以上顺风、以下逆风；收得比开头高是回升、低是回落；几套说法一致不一致照网页。
// 天气是从盘上算的，跟他后来怎样无关，所以能拿来当复盘的参照。
// 三条线：天气、决定（他当时做了什么）、结果（他自己回头看照没照自己的规矩）。
// 四个格子：顺风／逆风 × 照了／没照自己的规矩；他说不上的不硬分。看的是决定本身，不看结果。
// K 线挑问哪几天：这段时间里他没记的、回落最多的、最逆风的、转风的那几天；先说盘上那天是什么样，他点像不像再补一句（过去的事只反证，不直接问）。
// 往后：接下来两周和下一个月的天气，往后的才给建议。
// 用法：node life_review.mjs --kline kline.json --log 人生日志 --from 2026-11-01 --to 2026-11-30 --out life_review.json
//       node life_review.mjs --kline kline.json --day 2026-12-05   （今天盘上说的两三句：他先说完今天的事，再拿出来问像不像）
// 今天那几句由程序照固定的规矩挑（顺风回升挑好走的、逆风回落挑费劲的，每个方面一句，最多三句），不照他说的事去挑，像不像才算数。
// SPDX-License-Identifier: Apache-2.0
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkKline, packKline } from './kline_pack.mjs';
import { pageContext } from './kline_vm.mjs';
import { readPrivateJSON, writePrivateText } from './private_files.mjs';
import { readLog, isDate } from './life_log.mjs';
import { scoreDays, scoreItem } from './life_score.mjs';

export const REVIEW_SCHEMA = 'xuanji.life_review/0.1';
const IVN = { D: '日', W: '周', M: '月', Y: '年' };
const dnOf = (s) => Date.parse(s + 'T00:00:00Z') / 864e5;
const ymdOf = (dn) => new Date(dn * 864e5).toISOString().slice(0, 10);
const r1 = (v) => Math.round(v * 10) / 10;
const agTxt = (ag) => (ag == null ? '' : ag >= 70 ? '几套说法一致' : ag >= 40 ? '几套说法有分歧' : '几套各说各的');
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

// 从 K 线里取柱子：日、周、月、年（页面里的 B），每根带起止日、开收高低、一致度、标题、已过／正在走／往后
export function chartOf(J, { now, pack = {} } = {}) {
  if (checkKline(J)) throw Error('KLINE_INVALID');
  const { DATA } = packKline(J, { lockFine: true, lockSec: true, ...pack });   // pack：拼页面时的额外输入（比如本机自己的盘带的 KP 时间线），跟出那张网页时一样
  const ctx = pageContext(DATA, { now });
  const raw = JSON.parse(ctx.run(`JSON.stringify((()=>{const pick=b=>({dn:b.dn==null?null:b.dn,y:b.y==null?null:b.y,o:b.o,h:b.h,l:b.l,c:b.c,ag:b.ag==null?null:b.ag,lb:label(b),st:stOf(b)});
    return {now:Math.floor(NOW/DAY),D:B.D.map(pick),W:B.W.map(pick),M:B.M.map(pick),Y:B.Y.map(pick)}})())`));
  const span = (iv, b, i, list) => iv === 'D' ? [b.dn, b.dn] : iv === 'W' ? [b.dn, b.dn + 6] : iv === 'M' ? [b.dn, list[i + 1] ? list[i + 1].dn - 1 : b.dn + 30] : [dnOf(`${b.y}-01-01`), dnOf(`${b.y}-12-31`)];
  for (const iv of ['D', 'W', 'M', 'Y']) raw[iv] = raw[iv].map((b, i, list) => { const [a, z] = span(iv, b, i, list); return { ...b, iv, a, z }; });
  // 盘上那一根说了什么（跟网页详情里同一份说法）：套、方面、向（1 好走、0 平、-1 费劲）、说法
  const items = (b) => JSON.parse(ctx.run(`JSON.stringify((()=>{const b=${b.iv === 'Y' ? `B.Y.find(x=>x.y===${+b.y})` : `B.${b.iv}.find(x=>x.dn===${+b.dn})`};return b?itemsOf(b).map(x=>({套:x.sys,方面:x.d,向:x.t,说法:x.txt})):[]})())`));
  return { ...raw, items };
}

const zoneOf = (b) => (b.c >= 50 ? '顺风' : '逆风');
function wx(b, ref = null) {
  return { 粒度: IVN[b.iv], 期: b.lb, 起: ymdOf(b.a), 止: ymdOf(b.z), 开: b.o, 收: b.c, 高: b.h, 低: b.l, 天气: zoneOf(b), 离平常线: r1(Math.abs(b.c - 50)), 走向: b.c >= b.o ? '回升' : '回落',
    一致度: b.ag, 一致: agTxt(b.ag), 状态: b.st, ...(ref == null ? {} : { 这段里: b.c >= ref ? '偏好走' : '偏难走' }) };
}
// 某一天的天气：有日柱用日柱，没有就退到那一周、那个月、那一年
function barOn(C, dn) {
  return C.D.find((b) => b.dn === dn) || C.W.find((b) => b.a <= dn && dn <= b.z) || C.M.find((b) => b.a <= dn && dn <= b.z) || C.Y.find((b) => b.a <= dn && dn <= b.z) || null;
}
// 一段日子的天气：那几根日柱合起来看，收取平均、开取第一天、高低取最高最低；没有日柱就退回第一天那一周或那个月
function spanWx(C, a, z, ref) {
  const bs = C.D.filter((b) => b.dn >= a && b.dn <= z); if (!bs.length) { const b = barOn(C, a); return b ? wx(b) : null; }
  const avg = bs.reduce((s, b) => s + b.c, 0) / bs.length;
  const w = wx({ ...bs[0], iv: 'D', a, z, o: bs[0].o, c: r1(avg), h: Math.max(...bs.map((b) => b.h)), l: Math.min(...bs.map((b) => b.l)), ag: null, lb: `${ymdOf(a)}～${ymdOf(z)}` }, ref);
  return { ...w, 粒度: '几天', 天数: bs.length, 回落几天: bs.filter((b) => b.c < b.o).length, 逆风几天: bs.filter((b) => b.c < 50).length };
}
const pickItems = (list, want, n = 2) => [...list].sort((a, b) => (want < 0 ? a.向 - b.向 : b.向 - a.向)).filter((x) => (want < 0 ? x.向 <= 0 : x.向 >= 0)).slice(0, n);

// 某一天盘上说的两三句（白话：去掉冒号前的术语头；还没翻成人话的、带「管」的先不挑，词库待修）
const plain = (t) => (t.includes('：') ? t.slice(t.indexOf('：') + 1) : t);
export function linesOf(C, b, n = 3, skip = null) {
  const hard = b.c < 50 || b.c < b.o, out = [], seen = new Set();
  for (const x of [...C.items(b)].sort((p, q) => (hard ? p.向 - q.向 : q.向 - p.向))) {
    const t = plain(x.说法); if (seen.has(x.方面) || /宫的事|第\d+、|管/.test(t) || (skip && skip.has(t))) continue;
    seen.add(x.方面); out.push({ ...x, 白话: t }); if (out.length >= n) break;
  }
  return out;
}
// 连着几天别给同一句（12-08 样张：开花店第 1、2 天都是八字·钱那句，他说「怎么又是这句」）：前两天给过的句子跳过。
// 只照盘算，跟他说了什么无关：从这份 K 线最早那根日柱一路往后算，同一份 K 线哪天算、算几遍都一样；跳完一句不剩就照旧不跳。
function linesChain(C, dn) {
  const got = new Map();
  for (const b of C.D) {
    if (b.dn > dn) break;
    const skip = new Set([...(got.get(b.dn - 1) || []), ...(got.get(b.dn - 2) || [])]);
    let ls = linesOf(C, b, 3, skip); if (!ls.length) ls = linesOf(C, b);
    got.set(b.dn, ls.map((x) => x.白话));
    if (b.dn === dn) return ls;
  }
  return null;
}
export function dayLines(J, date, { now, pack } = {}) {
  if (!isDate(date)) throw Error('REPORT_CONFIG_INVALID');
  const C = chartOf(J, { now, pack }), b = C.D.find((x) => x.dn === dnOf(date));
  if (!b) throw Error('DAY_NOT_IN_KLINE');
  return { 日期: date, 天气: wx(b), 盘上说: linesChain(C, b.dn).map((x) => ({ 套: x.套, 方面: x.方面, 白话: x.白话 })) };
}

export function lifeReview(J, log, { from, to, now, pack } = {}) {
  if (!isDate(from) || !isDate(to) || from > to) throw Error('REPORT_CONFIG_INVALID');
  if (!log || !Array.isArray(log.entries) || !Array.isArray(log.rules)) throw Error('LOG_INVALID');
  const C = chartOf(J, { now, pack });
  const A = dnOf(from), Z = dnOf(to), T = C.now, Zp = Math.min(Z, T);   // Zp：已经过去（含今天）的那一段
  if (Z - A > 3 * 366) throw Error('REPORT_CONFIG_INVALID');
  // 天气这一段：三个月以内、有日柱就用日柱；两年以内用月柱；再长用年柱
  const dIn = C.D.filter((b) => b.dn >= A && b.dn <= Z);
  const iv = Z - A <= 92 && dIn.length ? 'D' : Z - A <= 731 ? 'M' : 'Y';
  const strip = iv === 'D' ? dIn : C[iv].filter((b) => b.z >= A && b.a <= Z);
  const ref = median(strip.filter((b) => b.a <= T).map((b) => b.c));
  const entries = log.entries.filter((e) => (e.止 || e.日期) >= from && e.日期 <= to);
  // 记了的日子：一段日子（他说「这几天」）里每一天都算记过，K 线不再挑那几天来问
  const logged = new Set(entries.flatMap((e) => { const a = dnOf(e.日期), z = e.止 ? dnOf(e.止) : a, out = []; for (let d = a; d <= z; d++) out.push(d); return out; }));
  // 每一件：那天的天气、落在哪个格子、那天盘上同一方面说了什么
  const 逐件 = entries.map((e) => {
    const dn = dnOf(e.日期), b = barOn(C, dn), w = e.止 ? spanWx(C, dn, dnOf(e.止), ref) : b ? wx(b, b.iv === 'D' ? ref : null) : null;
    const cell = !w || !e.照没照 || e.照没照 === '说不上' ? '没分' : `${w.天气}里${e.照没照 === '照了' ? '照了' : '没照'}自己的规矩`;
    const same = !e.止 && b && b.iv === 'D' && e.方面 ? C.items(b).filter((x) => x.方面 === e.方面).slice(0, 2) : [];
    return { id: e.id, 日期: e.日期, ...(e.止 ? { 止: e.止 } : {}), 发生了什么: e.发生了什么, 我的决定: e.我的决定 || '', 照没照: e.照没照 || '', 方面: e.方面 || '', 来源: e.来源, ...(e.标签 ? { 好坏: e.好坏, 大小: e.大小, 时段: e.时段 } : {}), 天气: w, 格子: cell, 那天盘上这方面说: same };
  });
  const 格子 = { 顺风里照了自己的规矩: [], 顺风里没照自己的规矩: [], 逆风里照了自己的规矩: [], 逆风里没照自己的规矩: [], 没分: [] };
  for (const x of 逐件) 格子[x.格子].push(x.id);
  // 记了多少：已经过去的天数、记了几天；逆风的日子里记了几天
  const pastD = C.D.filter((b) => b.dn >= A && b.dn <= Zp), head = pastD.filter((b) => b.c < 50);
  const 记录 = { 天数: Math.max(0, Zp - A + 1), 记了几天: new Set([...logged].filter((d) => d <= Zp)).size, 有日柱的天数: pastD.length, 逆风天数: head.length, 逆风天记了几天: head.filter((b) => logged.has(b.dn)).length };
  // 算好的规律（AI 只照这些数说，不自己另算）
  const isHead = (x) => x.天气 && x.天气.天气 === '逆风';
  const dec = 逐件.filter((x) => x.我的决定), no = 逐件.filter((x) => x.照没照 === '没照'), yes = 逐件.filter((x) => x.照没照 === '照了');
  const 规律 = { 记下的决定: { 共: dec.length, 落在逆风: dec.filter(isHead).length, 落在回落: dec.filter((x) => x.天气 && x.天气.走向 === '回落').length },
    没照规矩: { 共: no.length, 落在逆风: no.filter(isHead).length }, 照了规矩: { 共: yes.length, 落在逆风: yes.filter(isHead).length },
    逆风天占: pastD.length ? Math.round(head.length / pastD.length * 100) : null };
  // K 线挑问哪几天：没记的、已经过去的日子里，回落最多、最逆风、转风的那几天
  const cand = pastD.filter((b) => !logged.has(b.dn)), picks = [], seen = new Set();
  const add = (b, why) => { if (!b || seen.has(b.dn) || picks.length >= 3) return; seen.add(b.dn); const w = wx(b, ref), hard = w.天气 === '逆风' || w.走向 === '回落'; picks.push({ 日期: ymdOf(b.dn), 为什么挑: why, 天气: w, 盘上说: pickItems(C.items(b), hard ? -1 : 1) }); };
  const drop = [...cand].filter((b) => b.o - b.c > 0).sort((x, y) => (y.o - y.c) - (x.o - x.c))[0];
  add(drop, '这段时间回落最多的一天');
  const deep = [...cand].sort((x, y) => x.c - y.c).find((b) => !seen.has(b.dn));   // 跟回落最多那天是同一天的话，取下一天
  add(deep, deep && deep.c < 50 ? '这段时间最逆风的一天' : '这段时间收得最低的一天');
  const prev = (b) => C.D.find((x) => x.dn === b.dn - 1);
  const turn = cand.find((b) => { const p = prev(b); return p && zoneOf(p) !== zoneOf(b); });
  add(turn, turn ? (zoneOf(turn) === '顺风' ? '从逆风转顺风的那天' : '从顺风转逆风的那天') : '');
  // 往后：接下来两周（日柱）＋接下来两个月（月柱）
  const nextD = C.D.filter((b) => b.dn > T && b.dn <= T + 14);
  const best = [...nextD].sort((x, y) => y.c - x.c)[0], worst = [...nextD].sort((x, y) => x.c - y.c)[0];
  const nextM = C.M.filter((b) => b.a > T).slice(0, 2);   // 从下一个月起，正在走的这个月不算往后
  const 往后 = { 两周: nextD.length ? { 天数: nextD.length, 顺风几天: nextD.filter((b) => b.c >= 50).length, 转风: nextD.filter((b) => { const p = prev(b); return p && zoneOf(p) !== zoneOf(b); }).map((b) => ymdOf(b.dn)),
      最好走: best ? { 日期: ymdOf(best.dn), 天气: wx(best), 盘上说: pickItems(C.items(best), 1) } : null, 最难走: worst ? { 日期: ymdOf(worst.dn), 天气: wx(worst), 盘上说: pickItems(C.items(worst), -1) } : null } : null,
    月: nextM.map((b) => ({ 天气: wx(b), 盘上说: pickItems(C.items(b), b.c >= 50 ? 1 : -1) })) };
  // 他对过的盘上的话：像、半像、不像各几句，按套分开（只记他说的；他觉得像不当成准的证据）
  const CK = (log.checks || []).filter((c) => c.日期 >= from && c.日期 <= to), tally = (a) => ({ 共: a.length, 像: a.filter((c) => c.他说 === '像').length, 半像: a.filter((c) => c.他说 === '半像').length, 不像: a.filter((c) => c.他说 === '不像').length });
  const 对过 = { ...tally(CK), 按套: Object.fromEntries([...new Set(CK.map((c) => c.套 || '没写'))].map((k) => [k, tally(CK.filter((c) => (c.套 || '没写') === k))])) };
  // ── 样张新加：打算兑现、盘上哪几方面跟你最贴、他补的话、按天气归堆、上一段 ──
  const PL = (log.plans || []).filter((p) => p.日期 >= from && p.日期 <= to);
  const 打算 = { 共: PL.length, 照了: PL.filter((p) => p.照没照打算 === '照了').length, 改了: PL.filter((p) => p.照没照打算 === '改了').length, 没照: PL.filter((p) => p.照没照打算 === '没照').length, 还没说: PL.filter((p) => !p.结果).length, 认同: PL.filter((p) => p.他认同不认同 === '认同').length, 不认同: PL.filter((p) => p.他认同不认同 === '不认同').length,
    逐件: PL.map((p) => ({ 日期: p.日期, 打算: p.打算, 建议: p.建议 || '', 照没照打算: p.照没照打算 || '', 结果: p.结果 || '', 他认同不认同: p.他认同不认同 || '', 下次怎么调: p.下次怎么调 || '' })) };
  // 日记的厚度：一共记了几天（不只这一段），攒到 7／30／90／365 天各解锁一样
  const allDays = new Set((log.entries || []).filter((e) => e.日期 <= ymdOf(T)).map((e) => e.日期)).size;
  const TIERS = [[7, '第一份周复盘、第一次破局'], [30, '规律坐实，看出盘上哪几块跟你最贴'], [90, '你的天气预报：照你的规律提前提醒'], [365, '你的年册：这一年你跟世界相处的方式']];
  const nextT = TIERS.find(([n]) => allDays < n) || null;
  const 厚度 = { 共记了几天: allDays, 已解锁: TIERS.filter(([n]) => allDays >= n).map(([n, s]) => ({ 天: n, 解锁: s })), 下一档: nextT ? { 天: nextT[0], 解锁: nextT[1], 还差: nextT[0] - allDays } : null };
  const byArea = {}; for (const c of CK) { const k = c.方面 || '没写'; (byArea[k] = byArea[k] || []).push(c); }
  const 贴不贴 = Object.entries(byArea).map(([k, a]) => ({ 方面: k, ...tally(a), 贴: Math.round((a.filter((c) => c.他说 === '像').length + 0.5 * a.filter((c) => c.他说 === '半像').length) / a.length * 100) })).sort((x, y) => y.贴 - x.贴 || y.共 - x.共);
  const 看过 = { 看过: CK.filter((c) => c.看过).length, 没看过: CK.filter((c) => !c.看过).length };
  const 他补的 = CK.filter((c) => c.他补的).map((c) => ({ 日期: c.日期, 方面: c.方面 || '', 盘上说: plain(c.盘上说), 他说: c.他说, 他补的: c.他补的 }));
  const pile = {}; for (const x of 逐件) { if (!x.天气) continue; const k = `${x.天气.天气}·${x.天气.走向}`; (pile[k] = pile[k] || []).push(`${x.日期} ${x.方面 || ''}：${x.发生了什么}${x.我的决定 ? '（决定：' + x.我的决定 + '）' : ''}`); }
  const 按天气归堆 = Object.entries(pile).map(([k, a]) => ({ 天气: k, 件数: a.length, 事: a }));
  const span = Z - A + 1, pf = ymdOf(A - span), pt = ymdOf(A - 1);
  const PE = (log.entries || []).filter((e) => e.日期 >= pf && e.日期 <= pt), PP = (log.plans || []).filter((p) => p.日期 >= pf && p.日期 <= pt);
  const 上一段 = { 起: pf, 止: pt, 记了几天: new Set(PE.map((e) => e.日期)).size, 记了几件: PE.length, 打算: PP.length, 打算照了或改了: PP.filter((p) => p.照没照打算 === '照了' || p.照没照打算 === '改了').length, 事: PE.map((e) => `${e.日期} ${e.方面 || ''}：${e.发生了什么}${e.我的决定 ? '（决定：' + e.我的决定 + '）' : ''}`) };
  // 过出来的那一根（12-25）：他说的事贴了标签，分由 life_score.mjs 算，跟天气同一把尺子摆在一起。四种日子各有几天、哪几天，好让他看见哪些是自己走出来的
  const SD = scoreDays(log.entries, { from, to: ymdOf(Zp) }), byDn = new Map(C.D.map((b) => [b.dn, b]));
  const 过 = SD.map((s) => { const b = byDn.get(dnOf(s.日期)); const w = b ? (b.c >= 50 ? '顺风' : '逆风') : '', me = s.收 > 50 ? '往上' : s.收 < 50 ? '往下' : '平常'; return { ...s, 天气收: b ? b.c : null, 天气: w, 自己: me, 哪种: w && me !== '平常' ? `${w}${me}` : '' }; });
  const 种 = Object.fromEntries(['逆风往上', '顺风往上', '顺风往下', '逆风往下'].map((k) => [k, 过.filter((x) => x.哪种 === k).map((x) => x.日期)]));
  const top = 过.length ? [...过].sort((a, b) => b.收 - a.收 || a.日期.localeCompare(b.日期)) : [], itemsOn = (day) => 逐件.filter((x) => x.日期 <= day && (x.止 || x.日期) >= day && scoreItem(x) != null).map((x) => x.发生了什么);
  const 过出来的 = 过.length ? { 天数: 过.length, 每天: 过, 四种: 种, 平均: r1(过.reduce((a, x) => a + x.收, 0) / 过.length), 天气平均: (() => { const a = 过.filter((x) => x.天气收 != null); return a.length ? r1(a.reduce((s, x) => s + x.天气收, 0) / a.length) : null; })(),
    最好: { 日期: top[0].日期, 收: top[0].收, 事: itemsOn(top[0].日期) }, 最难: { 日期: top[top.length - 1].日期, 收: top[top.length - 1].收, 事: itemsOn(top[top.length - 1].日期) } } : null;
  return { schema: REVIEW_SCHEMA, 过出来的, 期间: { 起: from, 止: to, 今天: ymdOf(T) }, 对过, 打算, 厚度, 贴不贴, 看过, 他补的, 按天气归堆, 上一段, 粒度: IVN[iv], 天气: strip.map((b) => ({ ...wx(b, b.a <= T ? ref : null), 记了: [...logged].some((d) => d >= b.a && d <= b.z) })),
    逐件, 格子, 记录, 规律, 该问的几天: picks, 往后, 规矩: log.rules.map((r) => r.规矩),
    口径: { 天气: '人生K线那一根收在平常线 50 以上是顺风、以下是逆风（跟网页一样）；收得比开头高是回升、低是回落', 这段里: '跟这段时间已经过去那几根的中间数比，偏好走还是偏难走', 格子: '顺风／逆风 × 他自己说照没照自己的规矩；他说不上的不硬分', 该问的几天: '这段时间里他没记的、回落最多、最逆风、转风的那几天' } };
}

export async function main(argv) {
  const f = {};
  for (let i = 0; i < argv.length; i++) { if (!['--kline', '--log', '--from', '--to', '--out', '--day'].includes(argv[i]) || argv[i + 1] == null) throw Error('REPORT_CONFIG_INVALID'); f[argv[i]] = argv[++i]; }
  const NOW = process.env.XJ_NOW ? +process.env.XJ_NOW : undefined;   // 演示用
  if (f['--day']) { if (!f['--kline']) throw Error('REPORT_CONFIG_INVALID'); process.stdout.write(JSON.stringify(dayLines(await readPrivateJSON(f['--kline'], 32 * 1048576), f['--day'], { now: NOW })) + '\n'); return; }
  if (!f['--kline'] || !f['--log'] || !f['--from'] || !f['--to'] || !f['--out']) throw Error('REPORT_CONFIG_INVALID');
  if (existsSync(f['--out'])) throw Error('OUTPUT_EXISTS');
  const J = await readPrivateJSON(f['--kline'], 32 * 1048576);
  const log = await readLog(f['--log']);
  const R = lifeReview(J, log, { from: f['--from'], to: f['--to'], now: NOW });
  await writePrivateText(f['--out'], JSON.stringify(R));
  console.log('LIFE_REVIEW_SAVED');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch((e) => {
    const code = /^[A-Z_]+$/.test(e.message) ? e.message : 'INTERNAL';
    console.error(code);
    process.exit(code === 'INTERNAL' ? 1 : 2);
  });
}
