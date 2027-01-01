#!/usr/bin/env node
// 人生复盘 · 出一张离线网页（跟人生K线网页的基本面、研报同一套排版，底色跟着手机走，也能自己换）。
// 从上往下：一句话（大字）＋这段日子的走势（他过出来的柱子、生辰算的蓝线）＋三个数 → 破局 → 下一段怎么过 → 你的规律 → 天气和你自己 → 这段你调了什么
//   → 你记下的事 → 盘上哪几方面跟你最贴 → K 线挑的那几天 → 你自己的规矩 → 日记的厚度 → 交给你的 AI → 免责。没写到的块整块不出，不留空位。
// 用户的 AI 写的复盘（--conclusions，六段、空行隔开）先照 life_rules.mjs 查，查不过打 REPORT_RULES_FAILED、什么文件都不出。
// 用法：node life_page.mjs --review life_review.json [--conclusions 复盘.txt | --conclusions -] --out 人生复盘.html
//   --conclusions - ：六段从标准输入直接收，不用另存文件。
// SPDX-License-Identifier: Apache-2.0
import { existsSync, readFileSync } from 'node:fs';
import { lstat, chmod } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { readPrivateJSON, readPrivateText, writePrivateText } from './private_files.mjs';
import { lifeBriefOf } from './life_brief.mjs';
import { checkLifeConclusions } from './life_rules.mjs';
import { splitConclusions } from './trade_rules.mjs';
import { REVIEW_SCHEMA } from './life_review.mjs';

// 免责照网站统一那句，第二行是人生复盘自己的
export const LIFE_FOOT = ['内容由 AI 生成，供你在娱乐中了解自己，不作为现实中做决定的依据。', '天气是从你的盘上算的，跟你后来怎样无关；只拿你自己记下的事来比，不代表以后。'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOGO = (() => { try { return /--logo:(url\(data:image\/png;base64,[A-Za-z0-9+/=]+\))/.exec(readFileSync(new URL('../template/kline/page.html', import.meta.url), 'utf8'))[1]; } catch { return 'none'; } })();   // 商标只有一份，在人生K线网页里
// 排版跟人生K线网页的「基本面」「研报」同一套：
// 顶上一屏像基本面（大字、图、三个数），下面像研报（圆角卡、宋体彩色标题、小图标）。改样子先看 出交互图v3_研报.js 和 出交互图v3_基本面.js 的样式。
const TONE = { pj: ['#D97706', '#F6B14A'], xy: ['#2563EB', '#7AA5FF'], gl: ['#0D9488', '#3CC7B9'], tq: ['#0E7490', '#4DB9D3'], td: ['#9333EA', '#C28CFF'], tie: ['#DB2777', '#FF7DB6'], ji: ['#312E81', '#C3C8FF'], wen: ['#2563EB', '#7AA5FF'], gj: ['#059669', '#45C99A'], hd: ['#D97706', '#F6B14A'], ai: ['#6B7280', '#A6ADBA'] };
const ICON = {
  pj: '<circle cx="8" cy="15" r="4.500"/><path d="M11.300 11.700 20 3M16 7l3 3M13.500 9.500l2 2"/>', xy: '<circle cx="12" cy="12" r="9"/><path d="M15.900 8.100l-2.100 5.700-5.700 2.100 2.100-5.700z"/>',
  gl: '<path d="M12 5a3 3 0 0 0-5.900-.6A3.500 3.500 0 0 0 4 10a4 4 0 0 0 .8 6.500A3.600 3.600 0 0 0 12 18zM12 5a3 3 0 0 1 5.900-.6A3.500 3.500 0 0 1 20 10a4 4 0 0 1-.8 6.500A3.600 3.600 0 0 1 12 18z"/>',
  tq: '<circle cx="8.500" cy="8.500" r="3.200"/><path d="M8.500 2v1.300M2 8.500h1.300M3.900 3.900l.9.9M13.100 3.900l-.9.9M10 20h7.500a3.500 3.500 0 0 0 .5-7 5 5 0 0 0-9.500 1A3 3 0 0 0 10 20z"/>', td: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.200"/><circle cx="9" cy="17" r="2.200"/>',
  tie: '<path d="M12 20.500S3.500 15.500 3.500 9.300A4.600 4.600 0 0 1 12 6.700a4.600 4.600 0 0 1 8.500 2.600C20.500 15.500 12 20.500 12 20.500z"/>', ji: '<path d="M6 3h12a1.500 1.500 0 0 1 1.500 1.500v15A1.500 1.500 0 0 1 18 21H6zM6 3v18M3.500 8H6M3.500 12H6M3.500 16H6M10 8h6M10 12h6"/>',
  wen: '<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 3v4M16 3v4M9 15.500l2 2 4-4"/>', gj: '<path d="M12 3l7.500 2.800v5.400c0 4.700-3.100 8.200-7.500 9.800-4.400-1.600-7.500-5.100-7.500-9.800V5.800z"/><path d="M9 12l2.200 2.200L15.300 10"/>',
  hd: '<path d="M12 3l9 4.800-9 4.800-9-4.800zM3 12.200l9 4.800 9-4.800M3 16.500l9 4.800 9-4.800"/>', ai: '<path d="M20 12a8 8 0 0 1-11.800 7L4 20l1-4.200A8 8 0 1 1 20 12z"/>' };
const CSS = `:root{--logo:${LOGO};--bg:#fff;--soft:#F9FAFB;--c:#fff;--b:#F1F3F5;--h:#111827;--p:#4B5563;--g:#8B929C;--tr:#EEF0F3;--up:#089981;--dn:#F23645;--blue:#2962FF;--gold:#F0B323;--dash:#B8BEC8}
:root[data-th=dark]{--bg:#0B0D12;--soft:#0B0D12;--c:#14171E;--b:#232833;--h:#EDEFF3;--p:#B4BAC4;--g:#8A92A0;--tr:#262B36;--blue:#5B8CFF;--dash:#4A5160}
*{box-sizing:border-box}html{background:var(--soft)}body{margin:0;background:var(--soft);color:var(--p);font:15px/25.5px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-text-size-adjust:100%;-webkit-font-smoothing:antialiased}
.top{background:var(--bg);display:flex;align-items:center;gap:8px;height:56px;padding:0 14px}.top i{width:28px;height:28px;border-radius:50%;background:var(--logo) center/cover;flex:none}.top b{font-size:15px;font-weight:500;color:var(--h);background:var(--tr);border-radius:20px;line-height:30px;padding:0 14px}
.top button{margin-left:auto;width:44px;height:44px;margin-right:-10px;border:0;background:none;color:var(--h);display:flex;align-items:center;justify-content:center;cursor:pointer}.top svg{width:22px;height:22px}
.hero{background:var(--bg);padding:26px 18px 24px;text-align:center}.hero .d{font-size:13px;line-height:18px;color:var(--g)}.hero h1{margin:12px 0 0;font-size:40px;line-height:1.2;font-weight:700;letter-spacing:.01em;color:var(--h);text-wrap:balance}.hero h1.m{font-size:31px}
.hero .say{margin:14px auto 0;max-width:30em;font-size:17px;line-height:28px;font-weight:500;color:var(--h);text-wrap:pretty}
.hero svg.k{display:block;width:100%;height:182px;margin:22px 0 0}.k *{vector-effect:non-scaling-stroke}.dt{display:flex;justify-content:space-between;font-size:12px;line-height:18px;color:var(--g);margin-top:4px}.lg{display:flex;justify-content:center;gap:20px;margin-top:8px;font-size:12.5px;line-height:18px;color:var(--g)}.lg span{display:flex;align-items:center;gap:6px}.lg i{width:8px;height:8px;border-radius:50%}
.n3{display:grid;grid-template-columns:repeat(3,1fr);margin-top:26px;padding-top:22px;border-top:1px solid var(--b)}.n3 div+div{border-left:1px solid var(--b)}.n3 span{display:block;font-size:12.5px;line-height:18px;color:var(--g)}.n3 b{display:block;margin-top:5px;font-size:21px;line-height:28px;font-weight:700;color:var(--h);font-variant-numeric:tabular-nums}
.in{padding:14px 14px 30px}.c{background:var(--c);border:1px solid var(--b);border-radius:12px;padding:20px 18px 18px;margin-bottom:14px;box-shadow:0 1px 3px rgba(16,24,40,.07)}:root[data-th=dark] .c{box-shadow:none}
.c.z{background:linear-gradient(135deg,#FFF7E8,#fff 75%);border-color:#FBE7C2}:root[data-th=dark] .c.z{background:linear-gradient(135deg,#2B2110,#14171E 75%);border-color:#4A3818}
h3{font-family:"Songti SC","Noto Serif SC","Source Han Serif SC",serif;font-weight:900;font-size:19px;line-height:26px;margin:0 0 12px;display:flex;align-items:center;gap:8px;color:var(--k)}h3 svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
.c p{margin:0;text-align:justify}.c p b{color:var(--h);font-weight:600}.c .m{font-size:13px;line-height:21px;color:var(--g);text-align:left}.c p+.m{margin-top:12px;padding-top:12px;border-top:1px solid var(--b)}
.tg{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.tg span{padding:0 8px;height:25px;line-height:23px;border-radius:4px;font-size:12px;font-weight:700;border:1px solid;white-space:nowrap}.tg .a{background:#E9F7F4;color:#067A67;border-color:#B8E3DA}.tg .b{background:#FEF0F1;color:#C6283A;border-color:#FBCBD0}
:root[data-th=dark] .tg .a{background:#0F2622;color:#57CBB6;border-color:#1E4A41}:root[data-th=dark] .tg .b{background:#2C1519;color:#FF8F9B;border-color:#5A262E}
.ev{display:grid;grid-template-columns:46px 1fr;column-gap:14px;padding:12px 0;border-bottom:1px solid var(--b)}.ev:first-of-type{padding-top:0}.ev:last-child{border:0;padding-bottom:0}.ev>b{font-size:14px;line-height:23px;font-weight:600;color:var(--h);font-variant-numeric:tabular-nums}.ev p{text-align:left;font-size:15px;line-height:23px;color:var(--h)}.ev p+p{margin-top:4px}.ev+.m{margin-top:14px!important}.c>.ev:nth-last-child(2):has(+.m){border:0;padding-bottom:0}.ev .s{font-size:13px;line-height:20px;color:var(--g)}
.ev.t p{padding-left:15px;position:relative}.ev p i{position:absolute;left:0;top:8px;width:7px;height:7px;border-radius:50%}
.ev p em{font-style:normal;font-size:12px;color:var(--g);white-space:nowrap}.ev .y{font-size:13px;line-height:20px;color:var(--blue)}.sk{position:relative;margin-top:8px;padding-left:15px;font-size:13px;line-height:21px;color:var(--p)}.sk i{position:absolute;left:0;top:7px;width:7px;height:7px;border-radius:50%;background:var(--blue)}.sk b{display:block;font-weight:500;color:var(--h)}.sk span{display:block}
.tg .n{background:var(--tr);color:var(--p);border-color:var(--tr)}.q4{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}.q4 div{background:var(--soft);border:1px solid var(--b);border-radius:8px;padding:10px 12px;min-width:0}.q4 span{display:block;font-size:12.5px;line-height:18px;color:var(--g)}.q4 b{display:block;font-size:20px;line-height:28px;color:var(--h)}.q4 em{display:block;font-style:normal;font-size:12.5px;line-height:18px;color:var(--p)}
.fit{display:grid;grid-template-columns:40px 1fr auto;gap:12px 12px;align-items:center;font-size:14px;line-height:20px;color:var(--h)}.fit u{display:block;height:8px;border-radius:9px;background:var(--tr);overflow:hidden}.fit u i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#F7A8CB,#DB2777)}.fit+.m{margin-top:14px!important}.fit em{font-style:normal;font-size:12.5px;color:var(--g);font-variant-numeric:tabular-nums}
.tk{position:relative;height:62px;margin:8px 14px 2px}.tk:before{content:"";position:absolute;left:0;right:0;top:15px;height:4px;border-radius:4px;background:var(--tr)}.tk u{position:absolute;left:0;top:15px;height:4px;border-radius:4px;background:var(--gold)}.tk span{position:absolute;top:11px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--c);border:3px solid var(--tr)}.tk span.on{background:var(--gold);border-color:var(--gold)}.tk span em{position:absolute;top:20px;left:50%;transform:translateX(-50%);font-style:normal;font-size:12.5px;line-height:18px;color:var(--g);white-space:nowrap}.tk span.on em{color:var(--h);font-weight:600}.tk>i{position:absolute;top:3px;width:28px;height:28px;margin-left:-14px;border-radius:50%;background:var(--logo) center/cover;box-shadow:0 1px 4px rgba(16,24,40,.25)}
details summary{cursor:pointer;list-style:none;font-size:14px;line-height:24px;color:var(--g);padding-top:12px}details summary::-webkit-details-marker{display:none}details summary:after{content:" ›"}details[open]>summary:after{content:" ⌄"}h3+details summary{padding-top:0}details .ev:first-of-type{padding-top:12px;border-top:0}
.pr{margin-top:12px;font-size:13px;line-height:21px;white-space:pre-wrap;color:var(--p)}ul{margin:0;padding-left:1.2em}li+li{margin-top:6px}ul+.m{margin-top:10px!important}.ft{padding:4px 18px 40px;font-size:12px;line-height:19px;color:var(--g);text-align:center;text-wrap:balance}
@media(min-width:900px){.top{padding:0 max(14px,calc(50% - 540px))}.hero{padding:34px calc(50% - 400px) 30px}.hero h1,.hero h1.m{font-size:46px}.hero svg.k{height:250px}
.in{max-width:1108px;margin:0 auto;padding:18px 14px 30px}.g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.c{margin:0;padding:22px 22px 20px}.g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin-top:18px;align-items:start}.g2 .c+.c{margin-top:18px}.g>.z{grid-column:1/-1}}
${Object.entries(TONE).map(([k, [a, b]]) => `[data-k=${k}]{--k:${a}}:root[data-th=dark] [data-k=${k}]{--k:${b}}`).join('')}`;
const JS = `(()=>{const K='xjkl.life.theme',r=document.documentElement,q=matchMedia('(prefers-color-scheme: dark)');let m='';try{m=localStorage.getItem(K)||''}catch(e){}const set=()=>{r.dataset.th=m||(q.matches?'dark':'light')};set();q.addEventListener&&q.addEventListener('change',set);document.getElementById('th').onclick=()=>{m=r.dataset.th==='dark'?'light':'dark';try{localStorage.setItem(K,m)}catch(e){}set()}})()`;

const md = (s) => `${+s.slice(5, 7)} 月 ${+s.slice(8, 10)} 日`, dot = (s) => `${+s.slice(5, 7)}.${+s.slice(8, 10)}`;
const plainS = (s) => { const t = String(s ?? ''); return t.includes('：') ? t.slice(t.indexOf('：') + 1) : t; };   // 卡上只放人话，术语那半句不上卡
const sayPlain = (list) => (list || []).map((x) => esc(plainS(x.说法))).join('<br>');
const FEELC = { 好: 'var(--up)', 坏: 'var(--dn)' };

// 顶上那张图：有「过出来的」就画他自己的柱子＋一条生辰算的蓝线（同一把尺子，虚线是平常）；老日志没贴标签的，照旧画天气的柱子＋记过的金点
function heroChart(R) {
  const W = R.天气 || []; if (!W.length) return '';
  const S = R.粒度 === '日' && R.过出来的 ? new Map(R.过出来的.每天.map((x) => [x.日期, x])) : null;
  const w = 358, h = 172, L = 4, Rr = 354, T = S ? 6 : 20, B = 166, n = W.length, val = S ? [...R.过出来的.每天.flatMap((x) => [x.高, x.低]), ...W.map((b) => b.收)] : W.flatMap((b) => [b.高, b.低]);
  let lo = Math.min(46, ...val), hi = Math.max(54, ...val); const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const X = (i) => L + (i + 0.5) * (Rr - L) / n, Y = (v) => T + (hi - v) / (hi - lo) * (B - T), bw = Math.max(2, Math.min(18, (Rr - L) / n * 0.62)), f = (v) => v.toFixed(1);
  const bar = (i, o, hh, l, c, dim) => { const col = c >= o ? 'var(--up)' : 'var(--dn)'; return `<g${dim ? ' opacity=".35"' : ''}><line x1="${f(X(i))}" x2="${f(X(i))}" y1="${f(Y(hh))}" y2="${f(Y(l))}" stroke="${col}" stroke-width="1.4"/><rect x="${f(X(i) - bw / 2)}" y="${f(Math.min(Y(o), Y(c)))}" width="${f(bw)}" height="${f(Math.max(1.6, Math.abs(Y(o) - Y(c))))}" fill="${col}"/></g>`; };
  let g = `<line x1="0" x2="${w}" y1="${f(Y(50))}" y2="${f(Y(50))}" stroke="var(--dash)" stroke-dasharray="3 3"/>`;
  if (S) {
    W.forEach((b, i) => { const s = S.get(b.起); if (s) g += bar(i, s.开, s.高, s.低, s.收); });
    g += `<path d="${W.map((b, i) => `${i ? 'L' : 'M'}${f(X(i))} ${f(Y(b.收))}`).join('')}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round"/>`;
  } else W.forEach((b, i) => { g += bar(i, b.开, b.高, b.低, b.收, b.状态 === '往后'); if (b.记了) g += `<path d="M${f(X(i))} 8h.01" stroke="var(--gold)" stroke-width="6" stroke-linecap="round"/>`; });
  const lab = (b) => (R.粒度 === '年' ? b.起.slice(0, 4) : R.粒度 === '月' ? `${+b.起.slice(5, 7)}月` : dot(b.起));
  const dt = [...new Set([0, n >> 1, n - 1])].map((i) => `<span>${lab(W[i])}</span>`).join('');
  const lg = S ? '<span><i style="background:var(--up)"></i>过出来的</span><span><i style="background:var(--blue)"></i>生辰算的</span>' : '<span><i style="background:var(--up)"></i>生辰算的</span><span><i style="background:var(--gold)"></i>你记了的</span>';
  return `<svg class="k" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="这段日子的走势">${g}</svg><div class="dt">${dt}</div><div class="lg">${lg}</div>`;
}

export function lifePageOf(R, { conclusions = null } = {}) {
  if (!R || R.schema !== REVIEW_SCHEMA || !Array.isArray(R.逐件)) throw Error('REVIEW_INVALID');
  const K = R.记录, hi = (s) => esc(s).replace(/【/g, '<b>').replace(/】/g, '</b>'), has = (i) => !!(conclusions && conclusions[i]);
  const card = (k, name, body, z) => `<section class="c${z ? ' z' : ''}" data-k="${k}"><h3><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${name}</h3>${body}</section>`;
  const para = (k, name, i, { pre = '', post = '', z = false } = {}) => has(i) ? card(k, name, `${pre}<p>${hi(conclusions[i])}</p>${post}`, z) : pre || post ? card(k, name, pre + (post || ''), z) : '';
  // 顶上一屏：第一段里括起来的那几个字放大，整句放在下面
  const first = has(0) ? conclusions[0] : '', big = (/【([^【】]{2,14})】/.exec(first) || [])[1] || `记了 ${K.记了几天} 天`, flat = first.replace(/[【】]/g, ''), rest = flat.startsWith(big) ? flat.slice(big.length).replace(/^[，。、：；！\s]+/, '') : flat, P = R.过出来的, PL = R.打算 || { 共: 0, 逐件: [] };
  const n3 = P && P.最好.日期 !== P.最难.日期 ? [['记了几天', K.记了几天], ['最好的一天', dot(P.最好.日期)], ['最难的一天', dot(P.最难.日期)]] : [['记了几天', K.记了几天], ['逆风的日子', K.逆风天数], ['打算', PL.共]];
  const A = R.往后 || {}, two = A.两周, tags = two && two.最好走 && two.最难走 ? `<div class="tg"><span class="a">最好走 ${md(two.最好走.日期)}</span><span class="b">最难走 ${md(two.最难走.日期)}</span><span class="n">${two.天数} 天里顺风 ${two.顺风几天} 天</span></div>` : '';
  const windy = K.有日柱的天数 ? `<p class="m">这 ${K.有日柱的天数} 天里逆风 ${K.逆风天数} 天、顺风 ${K.有日柱的天数 - K.逆风天数} 天；逆风的日子你记了 ${K.逆风天记了几天} 天。</p>` : '';
  const P0 = R.上一段, prev = P0 ? (P0.记了几件 ? `上一段（${md(P0.起)}到${md(P0.止)}）记了 ${P0.记了几天} 天${P0.打算 ? `，打算照了或改了 ${P0.打算照了或改了} 个` : ''}。` : '') : '';
  const done = PL.共 ? `打算 ${PL.共} 个：照了 ${PL.照了}、改了 ${PL.改了}、没照 ${PL.没照}${PL.还没说 ? `、还没说 ${PL.还没说}` : ''}${PL.认同 || PL.不认同 ? `；结果你认同 ${PL.认同}、不认同 ${PL.不认同}` : ''}。` : '';
  // 记下的事：一天一行起头，好事绿点、难事红点；多了先收着
  const tagged = R.逐件.some((x) => x.好坏), evOf = (day, body, t) => `<div class="ev${t ? ' t' : ''}"><b>${dot(day)}</b><div>${body}</div></div>`;
  const windOf = (w) => w ? `${w.天气}${w.走向 === '回升' ? '往上' : '往下'}${w.这段里 ? `，${w.这段里}` : ''}` : '';
  const sky = new Map(); for (const x of R.逐件) { const o = sky.get(x.日期) || { w: windOf(x.天气), s: new Map() }; for (const c of x.那天盘上这方面说.slice(0, 1)) if (!o.s.has(x.方面)) o.s.set(x.方面, c); sky.set(x.日期, o); }
  const skyOf = (d) => { const o = sky.get(d); return !o || !(o.w || o.s.size) ? '' : `<div class="sk"><i></i><b>盘上那天${o.w ? `：${o.w}` : ''}</b>${[...o.s].map(([a, c]) => `<span>${esc(a)}：${sayPlain([c])}</span>`).join('')}</div>`; };
  const byDay = new Map(), put = (d, h) => { if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(h); };
  for (const p of PL.逐件) put(p.日期, `<p>打算：${esc(p.打算)}</p>${p.结果 ? `<p class="s">${esc(p.照没照打算 || '结果')}：${esc(p.结果)}${p.他认同不认同 ? `（${esc(p.他认同不认同)}）` : ''}</p>` : ''}${p.建议 ? `<p class="s">当时给的建议：${esc(p.建议)}</p>` : ''}`);
  for (const x of R.逐件) put(x.日期, `<p>${x.好坏 ? `<i style="background:${FEELC[x.好坏]}"></i>` : ''}${esc(x.发生了什么)}${x.方面 ? `&ensp;<wbr><em>${esc(x.方面)}</em>` : ''}</p>${x.我的决定 ? `<p class="s">你的决定：${esc(x.我的决定)}</p>` : ''}`);
  const days = [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([d, a]) => evOf(d, a.join('') + skyOf(d), tagged));
  const evs = days.length ? days.slice(0, 7).join('') + (days.length > 7 ? `<details><summary>还有 ${days.length - 7} 天</summary>${days.slice(7).join('')}</details>` : '') : '<p class="m">这段时间还没记。跟你的 AI 说一句今天发生了什么，就从这里开始。</p>';
  const asks = R.该问的几天.map((p) => evOf(p.日期, `<p class="y">${esc(String(p.为什么挑).replace(/^这段时间/, '没记的日子里'))}${p.天气 ? `，${windOf(p.天气)}` : ''}</p><p>${sayPlain(p.盘上说)}</p>`)).join('');
  const FT = (R.贴不贴 || []).filter((x) => x.共 >= 2);
  const fit = FT.length ? `<div class="fit">${FT.map((x) => `<span>${esc(x.方面)}</span><u><i style="width:${Math.max(x.贴, 4)}%"></i></u><em>像 ${x.像}　半像 ${x.半像}　不像 ${x.不像}</em>`).join('')}</div><p class="m">只数你对过两句以上的方面${R.看过 && R.看过.看过 ? `，其中 ${R.看过.看过} 句你事先看过` : ''}。以后看天气，贴的那几块多留意。</p>` : '<p class="m">对过的还太少，看不出哪几块跟你贴。</p>';
  const nexts = PL.逐件.filter((p) => p.下次怎么调), li = (a) => `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>`;   // 他打算过完说的「下次怎么调」：还没定成规矩时放在「你自己的规矩」里
  const rules = R.规矩.length ? li(R.规矩.map(esc)) : nexts.length ? li(nexts.map((p) => esc(p.下次怎么调))) + '<p class="m">想把它定成规矩，跟你的 AI 说一句。</p>' : has(4) ? '<p>还没定。上面「下一段怎么过」提了一条，想定就跟你的 AI 说一句。</p>' : '';
  const cell = (k, name) => { const ids = R.格子[k] || [], x = R.逐件.find((e) => e.id === ids[0]); return `<div><span>${name}</span><b>${ids.length}</b>${x ? `<em>${dot(x.日期)} ${esc(x.发生了什么)}</em>` : ''}</div>`; };
  const four = R.逐件.some((x) => x.照没照) ? `<div class="q4">${cell('顺风里照了自己的规矩', '顺风里照了')}${cell('顺风里没照自己的规矩', '顺风里没照')}${cell('逆风里照了自己的规矩', '逆风里照了')}${cell('逆风里没照自己的规矩', '逆风里没照')}</div>` : '';
  const D = R.厚度, TI = [7, 30, 90, 365], at = (n) => { let i = TI.findIndex((x) => n < x); if (i < 0) return 100; const a = i ? TI[i - 1] : 0; return ((i + (n - a) / (TI[i] - a)) / TI.length) * 100; };
  const thick = D ? `<div class="tk"><u style="width:${at(D.共记了几天).toFixed(1)}%"></u>${TI.map((n, i) => `<span class="${D.共记了几天 >= n ? 'on' : ''}" style="left:${(i + 1) * 25}%"><em>${n} 天</em></span>`).join('')}<i style="left:${at(D.共记了几天).toFixed(1)}%"></i></div><p class="m">${D.下一档 ? `已经记了 ${D.共记了几天} 天。再记 ${D.下一档.还差} 天解锁：${esc(D.下一档.解锁)}` : '四档都解锁了'}</p>` : '';
  const B = lifeBriefOf(R), pex = B.slice(0, B.indexOf('\n【汇总】\n')).trim();
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><title>K线日记 · 复盘</title><style>${CSS}</style></head><body>
<header class="top"><i></i><b>K线日记 · 复盘</b><button type="button" id="th" aria-label="换底色"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg></button></header><script>${JS}</script>
<div class="hero"><div class="d">${md(R.期间.起)} – ${md(R.期间.止)}</div><h1${[...big].length > 8 ? ' class="m"' : ''}>${esc(big)}</h1>${rest ? `<p class="say">${esc(rest)}</p>` : ''}${heroChart(R)}
<div class="n3">${n3.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div></div>
<div class="in"><div class="g">${[para('pj', '破局', 3, { z: true }), para('xy', '下一段怎么过', 4, { pre: tags }), para('gl', '你的规律', 2), para('tq', '天气和你自己', 1, { post: windy }), para('td', '这段你调了什么', 5, { post: done || prev ? `<p class="m">${done}${prev}</p>` : '' }),
  ].join('\n')}</div><div class="g2"><div>${card('ji', '你记下的事', evs)}</div><div>${[R.对过 && R.对过.共 ? card('tie', '盘上哪几方面跟你最贴', fit) : '', asks ? card('wen', 'K 线挑的那几天', `${asks}<p class="m">这几天你没记。像吗？那天发生了什么，跟你的 AI 说一句就记上。</p>`) : '', rules || four ? card('gj', '你自己的规矩', rules + four) : '', thick ? card('hd', '日记的厚度', thick) : '',
    card('ai', '交给你的 AI', `<details><summary>点开看提示词</summary><div class="pr">${esc(pex)}</div></details>`)].join('\n')}</div></div></div>
<div class="ft">${LIFE_FOOT.map(esc).join('<br>')}</div>
</body></html>`;
}

// 他的 AI 写的复盘文字（12-08 样张：AI 用自己的写文件工具存了复盘.txt，权限不是只有他能读，网页拒收，它又把改权限的过程讲给他听）：
// 「-」从标准输入直接收；给的是文件，又是他自己的普通文件（不是链接），程序先把它收成只有他能读，再照私有文件读。
async function readConclusions(p) {
  if (p === '-') {
    const chunks = []; let n = 0;
    for await (const c of process.stdin) { n += c.length; if (n > 65536) throw Error('REPORT_CONFIG_INVALID'); chunks.push(c); }
    return Buffer.concat(chunks).toString('utf8');
  }
  if (process.platform !== 'win32') {
    try { const st = await lstat(p); if (st.isFile() && !st.isSymbolicLink() && st.nlink === 1 && st.uid === process.getuid() && (st.mode & 0o777) !== 0o600) await chmod(p, 0o600); } catch { /* 读不到照旧走下面的检查报错 */ }
  }
  return readPrivateText(p, 65536);
}

export async function main(argv) {
  const f = {};
  for (let i = 0; i < argv.length; i++) { if (!['--review', '--conclusions', '--out'].includes(argv[i]) || argv[i + 1] == null) throw Error('REPORT_CONFIG_INVALID'); f[argv[i]] = argv[++i]; }
  if (!f['--review'] || !f['--out']) throw Error('REPORT_CONFIG_INVALID');
  if (existsSync(f['--out'])) throw Error('OUTPUT_EXISTS');
  const R = await readPrivateJSON(f['--review'], 8 * 1048576);
  let paras = null;
  if (f['--conclusions']) {
    paras = splitConclusions(await readConclusions(f['--conclusions']));
    const hits = checkLifeConclusions(paras, R);
    if (hits.length) { for (const h of hits) console.error('RULE ' + h); throw Error('REPORT_RULES_FAILED'); }
  }
  await writePrivateText(f['--out'], lifePageOf(R, { conclusions: paras }));
  console.log('REPORT_SAVED');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch((e) => {
    const code = /^[A-Z_]+$/.test(e.message) ? e.message : 'INTERNAL';
    console.error(code);
    process.exit(code === 'INTERNAL' ? 1 : 2);
  });
}
