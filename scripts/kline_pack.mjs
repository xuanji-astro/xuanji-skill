// 人生K线：把接口回包（kline.json：年K＋分时）压成页面要的数组，拼成一个离线能开的 HTML。
// 页面照交易软件的样子：大运、年、月、周、日、时辰、一刻、五分钟、一分钟，再往下秒级在页面里按盘每一秒现算。
// 图表库 TradingView Lightweight Charts 4.2.3 整段内联（Apache-2.0，页尾写出处）。页面不放出生年月日时和出生地，只放盘面和算出来的分。
// Copyright 2026 杭州强势播传文化影视传媒有限公司
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TPL = join(dirname(fileURLToPath(import.meta.url)), '..', 'template', 'kline');
export const tplPath = (f) => join(TPL, f);
let ASSETS = null;
export function assets() {
  if (ASSETS) return ASSETS;
  const r = (f) => readFileSync(join(TPL, f), 'utf8');
  ASSETS = { page: r('page.html'), app: r('page.js') + '\n' + r('me.js') + '\n' + r('toolbox.js') + '\n' + r('sec.js') + '\n' + r('qrcode.min.js') + '\n' + r('pair.js'), lib: r('lightweight-charts.js'), lex: JSON.parse(r('lexicon.json')), lexs: JSON.parse(r('lexicon_short.json')), luck: JSON.parse(r('luck.json')) };
  if (/<\/script/i.test(ASSETS.lib) || /<\/script/i.test(ASSETS.app)) throw Error('TEMPLATE_INVALID');
  return ASSETS;
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 接口回包查一遍：缺东西就不画
export function checkKline(J) {
  if (!isObj(J) || J.schema !== 'xuanji.kline/0.2') return 'KLINE_INVALID';
  if (J.status === 'time_unknown') return 'KLINE_TIME_UNKNOWN';
  const K = J.kline, F = J.fine;
  if (J.status !== 'ok' || !isObj(K) || !isObj(F) || !Array.isArray(K.rows) || K.rows.length < 20 || !isObj(F.bars) || !isObj(F.natal) || typeof F.tz !== 'string' || !Number.isInteger(F.today)) return 'KLINE_INVALID';
  for (const k of ['M', 'W', 'D', 'H', 'Q', 'F']) if (!Array.isArray(F.bars[k]) || !F.bars[k].length) return 'KLINE_INVALID';
  if (!Array.isArray(F.jie)) return 'KLINE_INVALID';
  return null;
}

// 秒级的料压成紧凑格式（一辈子的料四套十几 MB → 几 MB）：恒星时、岁差、日出日落 Float64，月亮 Float32，行星时日主 Uint8，时辰底分 Int16×100（没有的写 -32768）；页面 decSec() 解开
const b64 = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64');
export function encSec(S) {
  if (!S || S.enc) return S || null;
  const o = { ...S, enc: 1 };
  for (const k of ['gast', 'ayan', 'sr', 'ss']) o[k] = b64(Float64Array.from(S[k]));
  o.dr = b64(Uint8Array.from(S.dr));
  if (Array.isArray(S.moon)) o.moon = b64(Float32Array.from(S.moon));
  o.sh = {};
  for (const k of Object.keys(S.sh || {})) { const a = new Int16Array(S.sh[k].length); S.sh[k].forEach((v, i) => { a[i] = v == null || !Number.isFinite(v) ? -32768 : Math.round(v * 100); }); o.sh[k] = b64(a); }
  return o;
}

// cfg：{ title, symbol, subtitle, foot, lockFine, lockSec, edge, luck, txt }
//   lockFine：一刻、五分钟、一分钟上锁（出生时间没校准到分钟，这几档的分不作数），lockSec 秒级上锁（默认跟 lockFine）
//   edge／luck：手气那一行（kline_build.mjs 默认带上，句子在 template/kline/luck.json）；txt：AI 写的解读，键是柱子的编号
// packCore：回包 → 页面的 DATA（不含词库）和基本面那段 HTML。整段原样塞进页面（Function.toString），页面「直接连上」收到新数据时用同一段代码重拼；
// 所以里面不许用外面的变量，秒级的料要先压好（enc:1）
export function packCore(J, cfg = {}) {
  const SYS = ['八字', '西洋', '印占', '紫微'];
  const GAN = '甲乙丙丁戊己庚辛壬癸', ZHI = '子丑寅卯辰巳午未申酉戌亥';
  const gzOf = (y) => GAN[((y - 4) % 10 + 10) % 10] + ZHI[((y - 4) % 12 + 12) % 12];
  const chong = (a, b) => (ZHI.indexOf(a) - ZHI.indexOf(b) + 12) % 12 === 6;
  const b36 = (n) => n.toString(36);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const K = J.kline, F = J.fine;
  const birthY = K.birth_year;
  const yb = K.basics && K.basics.八字 && K.basics.八字.pillars[0] ? K.basics.八字.pillars[0][1] : gzOf(birthY)[1];

  // ── 年K ──
  const Y = K.rows.map((r) => {
    const sc = SYS.map((k) => r.scores[k]).filter((x) => x != null), m = sc.reduce((a, b) => a + b, 0) / sc.length;
    const g = gzOf(r.year), br = g[1], w = r.why || {};
    return { y: r.year, a: r.age, o: r.open, h: r.high, l: r.low, c: r.close, hb: r.high_by, lb: r.low_by, s: r.scores, res: r.resonance, v: r.activity || 0, why: w,
      per: { 八字: w.八字 && w.八字.luck ? w.八字.luck.gan_zhi : '', 紫微: w.紫微 ? w.紫微.decadal : '', 印占: w.印占 ? w.印占.maha : '', 西洋: w.西洋 ? w.西洋.firdaria.major : '' },
      nd: { bm: br === yb && r.year - birthY >= 12, ct: chong(br, yb), sr: !!(w.西洋 && (w.西洋.transits || []).some((t) => t.mover === '土星' && t.aspect === '回归')), ss: !!(w.印占 && w.印占.sade_sati) }, _m: m };
  });
  Y.forEach((r, i) => { r.nd.ss0 = r.nd.ss && !(i > 0 && Y[i - 1].nd.ss); delete r._m; });
  // 同换运：三套以上在前后一年里一起换大周期
  const chg = {};
  SYS.forEach((k) => { chg[k] = new Set(); Y.forEach((r, i) => { if (i > 0 && r.per[k] && r.per[k] !== Y[i - 1].per[k]) chg[k].add(r.y); }); });
  const near = (k, y) => [y - 1, y, y + 1].some((z) => chg[k].has(z)), exact = (y) => SYS.filter((k) => chg[k].has(y)).length;
  const cand = Y.map((r) => ({ y: r.y, who: SYS.filter((k) => near(k, r.y)) })).filter((c) => c.who.length >= 3);
  const SW = [];
  for (const c of cand) { const nb = cand.filter((d) => Math.abs(d.y - c.y) <= 2).sort((a, b) => b.who.length - a.who.length || exact(b.y) - exact(a.y) || a.y - b.y); if (nb[0].y === c.y && !SW.some((s) => Math.abs(s.y - c.y) <= 2)) SW.push(c); }

  // ── 细的柱子：压成数组（时间换成现居地的钟点当成 UTC 秒，图上直接显示当地时间） ──
  const fmtTZ = new Intl.DateTimeFormat('en-US', { timeZone: F.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const offCache = new Map();
  const offMin = (ms) => { const key = Math.floor(ms / 36e5); if (offCache.has(key)) return offCache.get(key); const p = Object.fromEntries(fmtTZ.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); const o = (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(ms / 6e4) * 6e4) / 6e4; offCache.set(key, o); return o; };
  const loc = (ms) => Math.round((ms + offMin(ms) * 6e4) / 1000);
  const mono = (arr) => { let last = -Infinity; return arr.filter((x) => { if (x[0] <= last) return false; last = x[0]; return true; }); };   // 夏令时结束那一小时本地钟点重一遍：时间不往前走的去掉
  const sc4 = (s) => SYS.map((k) => (s[k] == null ? null : s[k]));
  const pairs = (arr) => arr.map((x) => x.map(b36).join('')).join('');
  const M = F.bars.M.map((b) => [b.dn, b.o, b.h, b.l, b.c, ...sc4(b.s), b.v, b.best, b.worst,
    [b36(b.info.mg).padStart(2, '0'), b36(b.info.zm), b36(b.info.zms), b36(b.info.zys), b36(b.info.pf[0]), b36(['土星', '木星', '火星', '太阳', '金星', '水星', '月亮'].indexOf(b.info.pf[1])), b36(b.info.pf[2]), ...b.info.vl.slice(0, 3).map(b36), b36(b.info.sunH), b36(b.info.marsH)].join(''), Math.round(loc(b.info.jie) / 60)]);
  const W = F.bars.W.map((b) => [b.dn, b.o, b.h, b.l, b.c, ...sc4(b.s), b.v, b.best, b.worst]);
  const Dd = F.bars.D.map((b) => { const i = b.info; return [b.dn, b.o, b.h, b.l, b.c, ...sc4(b.s), b.v, b.hk, b.lk,
    [b36(i.z), b36(i.zld), b36(i.mh), ...i.vl.map(b36), b36(i.tara), b36(i.chH), b36(i.sunH), b36(i.marsH), String(i.rx), String(i.bd)].join('') + '|' + pairs(i.hits) + '|' + pairs(i.fa)]; });
  const H = mono(F.bars.H.map((b) => { const i = b.info; return [loc(b.t), b.o, b.h, b.l, b.c, ...sc4(b.s), b.v, b.dn, b.k, [b36(i.z), b36(i.ph), ...i.vl.map(b36), b36(i.lg)].join('') + '|' + pairs(i.mx) + '|' + pairs(i.ha)]; }));
  const hIdx = F.bars.H.map((h) => h.t);
  const dnAt = (t) => { let lo = 0, hi = hIdx.length - 1, a = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (hIdx[m] <= t) { a = m; lo = m + 1; } else hi = m - 1; } return a >= 0 ? F.bars.H[a].dn : null; };
  const QF = (arr) => arr.map((b) => { const i = b.info; return [loc(b.t), b.o, b.h, b.l, b.c, ...sc4(b.s), b.v, dnAt(b.t + 60e3), [b36(i.k), b36(i.ph), b36(i.lg), b36(i.nv), b36(i.as), b36(i.sl ?? 9), b36(i.ss ?? 9)].join('') + '|' + pairs(i.ha)]; });
  const Q = mono(QF(F.bars.Q)), Fv = mono(QF(F.bars.F)), Nv = mono(QF(F.bars.N || []));

  // ── 基本面 ──
  const NAK = { Ashwini: '娄', Bharani: '胃', Krittika: '昴', Rohini: '毕', Mrigashirsha: '觜', Ardra: '参', Punarvasu: '井', Pushya: '鬼', Ashlesha: '柳', Magha: '星', Purva_Phalguni: '张', Uttara_Phalguni: '翼', Hasta: '轸', Chitra: '角', Swati: '亢', Vishakha: '氐', Anuradha: '房', Jyeshtha: '心', Mula: '尾', Purva_Ashadha: '箕', Uttara_Ashadha: '斗', Shravana: '女', Dhanishta: '虚', Shatabhisha: '危', Purva_Bhadrapada: '室', Uttara_Bhadrapada: '壁', Revati: '奎' };
  const bx = K.basics || {};
  const fundRows = [
    bx.八字 && ['八字', `四柱 ${bx.八字.pillars.join(' ')}`, `日主 ${bx.八字.day_master.gan}${bx.八字.day_master.element}（${bx.八字.day_master.yin_yang}）`, bx.八字.strength, bx.八字.pattern, bx.八字.favorable.length ? `喜 ${bx.八字.favorable.join('')}` : '', bx.八字.unfavorable.length ? `忌 ${bx.八字.unfavorable.join('')}` : ''],
    bx.西洋 && ['西洋', `太阳${bx.西洋.sun}`, `月亮${bx.西洋.moon}`, `上升${bx.西洋.asc}`, `天顶${bx.西洋.mc}`, bx.西洋.sect ? `${bx.西洋.sect}生` : ''],
    bx.印占 && ['印占', `上升${bx.印占.asc}`, `月亮${bx.印占.moon}`, `月宿 ${(NAK[String(bx.印占.nakshatra).replace(/ /g, '_')] || '') + '宿'}（${bx.印占.nakshatra}）`, bx.印占.yogakaraka ? `王者星 ${bx.印占.yogakaraka}` : ''],
    bx.紫微 && ['紫微', `命宫在${bx.紫微.ming_branch}${bx.紫微.ming_stars.length ? '（' + bx.紫微.ming_stars.join('、') + '）' : '（空宫）'}`, `身宫在${bx.紫微.shen_branch}`, bx.紫微.five_elements, `命主${bx.紫微.soul}`, `身主${bx.紫微.body}`],
  ].filter(Boolean);
  const COL = { 八字: '#f0b43a', 西洋: '#2962ff', 印占: '#00bcd4', 紫微: '#b388ff' };
  const fundHtml = fundRows.map(([k, ...v]) => `<div class="fd"><b style="color:${COL[k]}">${k}</b>${v.filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</div>`).join('');

  // KP 时间线（接口带了才有）：起止是真 UTC 秒，换成跟柱子一样的「当地钟点当成 UTC 秒」
  let KP = null;
  const kpSrc = cfg.kp || J.kp;
  if (isObj(kpSrc) && Array.isArray(kpSrc.三级运)) { KP = JSON.parse(JSON.stringify(kpSrc)); KP.三级运 = KP.三级运.map(([s, e, ...r]) => [loc(s * 1000), loc(e * 1000), ...r]); KP.钟点 = '当地'; }

  const txt = {};
  for (const [k, v] of Object.entries(cfg.txt || {})) { if (!isObj(v)) continue; const { _还撞着, ...e } = v; txt[k] = e; }
  const lockFine = !!cfg.lockFine;
  const DATA = { Y, M, W, D: Dd, H, Q, F: Fv, N: Nv, SEC: F.sec || null, lockSec: cfg.lockSec ?? lockFine, sw: SW.map((s) => ({ y: s.y, n: s.who.length, who: s.who })), cycles: K.cycles || [], natal: F.natal, tz: F.tz, today: F.today,
    jie: F.jie.map((t) => Math.round(t / 6e4)), symbol: cfg.symbol || '我的人生', lockFine, edge: !!(cfg.edge && cfg.luck), LUCK: cfg.edge && cfg.luck ? Object.fromEntries(Object.entries(cfg.luck).filter(([k]) => !k.startsWith('_') && !k.endsWith('_旧'))) : null, KP, CMP: [],
    TXT: txt, LOG: cfg.log || null, ...(cfg.logY ? { LOGY: cfg.logY } : {}), ST: (bx.八字 && bx.八字.strength) || null, FAV: (bx.八字 && bx.八字.favorable) || [], UNF: (bx.八字 && bx.八字.unfavorable) || [], FUND: fundHtml };
  return { DATA, fundHtml, counts: { 年: Y.length, 月: M.length, 周: W.length, 日: Dd.length, 时辰: H.length, 刻: Q.length, 五分: Fv.length, 一分: Nv.length } };
}

export function packKline(J, cfg = {}) {
  const A = assets();
  const J2 = { ...J, fine: { ...J.fine, sec: encSec(J.fine.sec) } };
  const { DATA, fundHtml, counts } = packCore(J2, cfg);
  DATA.LEX = A.lex; DATA.LEXS = A.lexs;
  // 页面里的 JSON 不许提前收掉 <script>：把 < 写成 \\u003c
  const data = JSON.stringify(DATA).replace(/</g, '\\u003c');
  const html = A.page.replace('%%TITLE%%', () => esc(cfg.title || '人生K线')).replace('%%SYMBOL%%', () => esc(cfg.symbol || '我的人生')).replace('%%SUB%%', () => esc(cfg.subtitle || '')).replace('%%FOOT%%', () => esc(cfg.foot || ''))
    .replace('%%FUND%%', () => fundHtml).replace('%%LIB%%', () => A.lib).replace('%%DATA%%', () => data).replace('%%APP%%', () => A.app);
  return { html, DATA, counts };
}
