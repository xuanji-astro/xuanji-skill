// 人生K线：AI 写的每根柱子的解读，出页面前程序逐条查。查不过的列出来退回去改，改不动的那几根写 null，页面用程序拼的说法。
// 先做两样机械的修补（单字补成词、KP 用词收口），修完再查：便宜的模型守不住的规矩由程序兜着。
// Copyright 2026 杭州强势播传文化影视传媒有限公司
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { tplPath } from './kline_pack.mjs';

const { T, OK } = JSON.parse(readFileSync(tplPath('single_ok.json'), 'utf8'));
// 单独用的 松 紧 轻 沉 歇 睡 劲 认 稳 顺 暖 熟 亮 隔 算毛病，成词的放行；「一股劲」点名不许；宫位不写「管」
function singleAt(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]; if (!T.includes(c)) continue;
    if (OK.some((w) => { for (let k = w.indexOf(c); k >= 0; k = w.indexOf(c, k + 1)) if (s.substr(i - k, w.length) === w) return true; return false; })) continue;
    out.push({ c, ctx: s.slice(Math.max(0, i - 4), i + 3) });
  }
  if (s.includes('一股劲')) out.push({ c: '一股劲', ctx: '一股劲' });
  return out;
}
export const singles = (s) => singleAt(s).map((x) => x.ctx);
const SENT = /[^。！？\n]+[。！？]*/g;

// ── 机械修补 ──
const DEG = '较|更|变|不大|不太|不|很|挺|都|还|算|偏|渐|会|能|太|最|越来越|比较|相对|也|才|就';
const FIX = [
  [/回稳/g, '回到平稳'], [/发紧/g, '紧绷'], [/发沉/g, '沉重'], [/催得紧/g, '催得急'], [/早点睡/g, '早点休息'], [/隔一晚/g, '等一晚'],
  [/(钱事|钱|开销|资金)紧(?![张凑急迫巴绷])/g, '$1吃紧'], [/先稳后(变|动)/g, '先求稳妥再$1'], [/以稳为主/g, '以稳妥为主'], [/(先|要)?稳钱/g, '守住钱'],
  [/先多后顺(?![利畅])/g, '先多后顺利'],
  [/(?<![平通温和孝柔笔手风])顺(?=】?(?:[，。；！、]|$))/g, '顺利'],
  [new RegExp('(钱上|手头|手里|资金|周转)(曾|一度)?紧(过|了|张)?', 'g'), (m, a, b, c) => a + (b || '') + (c === '张' ? '紧张' : '拮据') + (c && c !== '张' ? c : '')],
  [new RegExp(`(${DEG})顺(?![利畅手心便路眼风从序着遂带嘴])`, 'g'), '$1顺利'],
  [new RegExp(`(${DEG}|难|求不)稳(?![定当妥健住重步固扎])`, 'g'), '$1稳定'],
  [new RegExp(`(${DEG})紧(?![张凑急迫巴绷])`, 'g'), '$1紧张'],
  [new RegExp(`(${DEG})松(?![动散懈弛口手绑开])`, 'g'), '$1宽松'],
  [new RegExp(`(${DEG})轻(?![松快微易巧视])`, 'g'), '$1轻松'],
  [new RegExp(`(${DEG})亮(?![眼丽堂相点光])`, 'g'), '$1亮眼'],
  [new RegExp(`(${DEG})暖(?![和心意乎])`, 'g'), '$1温暖'],
  [new RegExp(`(${DEG})熟(?![悉练络识])`, 'g'), '$1熟悉'],
  [new RegExp(`(${DEG})沉(?![稳着重闷淀默迷浸])`, 'g'), '$1沉闷'],
];
const fixStr = (s) => { if (typeof s !== 'string' || !singles(s).length) return s; let t = s; for (const [re, to] of FIX) t = t.replace(re, to); return singles(t).length < singles(s).length ? t : s; };
const ZHU = /主(?=第?[0-9一二三四五六七八九十]|多宫|多个宫)/g;
const fixKPseg = (s) => s.replace(ZHU, '带着').replace(/带着多个宫/g, '带着多宫');
const EMPTY = /^(.{0,6})(无明显|没有明显|无直接|没有直接|暂无|无相关|没有相关).{0,12}$/;
const PICKS = ['好的年份', '费劲的年份', '好的月份', '费劲的月份', '好的日子', '费劲的日子'];
export function mend(e, { kp = false } = {}) {
  if (!e || typeof e !== 'object') return e;
  const set = (o, k) => { if (o && typeof o[k] === 'string') o[k] = fixStr(o[k]); };
  set(e, '主线');
  for (const x of e.事 || []) { if (!x || typeof x !== 'object') continue; for (const k of ['结论', '适合', '留意', '印证']) set(x, k);
    const y = x.依据; if (y && typeof y === 'object') { if (kp && typeof y.印占 === 'string') y.印占 = fixKPseg(y.印占); for (const k of Object.keys(y)) if (typeof y[k] === 'string' && EMPTY.test(y[k])) y[k] = ''; } }
  for (const x of Object.values(e.各套 || {})) { set(x, '白话'); }
  if (kp && e.各套 && e.各套.印占 && typeof e.各套.印占.术语 === 'string') e.各套.印占.术语 = fixKPseg(e.各套.印占.术语);
  for (const k of PICKS) for (const x of e[k] || []) { set(x, '结论'); if (kp && x && typeof x.依据 === 'string') x.依据 = x.依据.replace(/(KP[^，,；;]*)/g, (seg) => fixKPseg(seg)); }
  return e;
}

// ── 查 ──
const RX = [[/吉|凶|破财|血光|灾/, '吉凶字眼，不说吉凶'], [/不是[^，。；]{1,14}，?而是/, '「不是……而是……」对比句，换个说法'], [/一体两面/, '不要把「一体两面」写出来'], [/一定会|必定|注定|躲不开|躲不掉|逃不掉|跑不掉/, '说死了，用「容易」「可能」'], [/癌|病变|手术|住院|死亡|去世|绝症/, '吓人，健康只当温和的提醒、不说病名'], [/玄学|精准|准确|代理/, '不写这个词'],
  [/收梢|后事|(?<![背以今之然此往最])后人|遗嘱|遗产|临终|余生|寿命|折寿|阳寿|遵医嘱|最后[一两二三几]年/, '写得像日子到头了，吓人；图只是画到这一年为止，换个说法'],
  [/股票|基金|期货|比特币|加密货币|币圈|炒股|炒币|梭哈|抄底|加仓|减仓|建仓|平仓|止损|止盈|仓位|做多|做空|涨停|跌停|大盘|稳赚|买入/, '交易字眼：K 线只是借交易软件的样子讲日子，不写品种、买卖、仓位、行情和收益']];
const MOVE = /外地|远方|搬家|出远门|换城市|异地|远行|出国/;
const ADVICE = /适合|最宜|别押|记得|千万|建议/, HEDGE2 = /的话[^。]*[，,；;][^。]*的话|(读书|念书|在读)[^；;]*[；;]\s*(工作|上班)/, FACT_PAST = /读研|研究生|读博|博士|导师/;
const JARGON = /七年半|土星回归|八字|紫微|西洋|印占|正官|七杀|正财|偏财|食神|伤官|正印|偏印|比肩|劫财|化禄|化权|化科|化忌|大运|分运|流年|流月|流日|流时|小限|大限|法达|行星时|时主|星宿|命宫|官禄|财帛|迁移宫|田宅|福德|疾厄|交友宫|父母宫|兄弟宫|子女宫|夫妻宫|木星|土星|金星|火星|水星|天王|海王|冥王|天顶|上升点|过境|伏吟|天克地冲|相位|三方四正|第[0-9一二三四五六七八九十]+宫/;
export const LIM = { 主线: 30, 结论: 28, 适合: 18, 留意: 18, 印证: 22, 白话: 30 };
const ASSUME = /老公|老婆|丈夫|妻子|婚姻|另一半|伴侣|育儿|带娃|宝宝|亲子/, KID = /孩子|小孩|子女|儿女/, KID_OK = /有孩子的话|家里有孩子|有娃的话/;
const WORK_BAND = /青年|壮年|中年|老年/, STUDENT_BAND = /初中|高中/, UNI_BAND = /大学阶段|本科毕业前后/;
const JOBSEEK = /投简历|投递|校招|应届|求职/, WORKLIFE = /上班|职场|同事|老板|领导|工资|入职|求职/;
const MIXED = /(学业|读书|课程|考试|上课)[^。；;]*(求职|找工作|投简历|入职|上班)|(求职|找工作|投简历|入职|上班)[^。；;]*(学业|读书|课程|考试|上课)/;

function plainOf(e) {
  const o = []; const push = (k, p, v) => { if (typeof v === 'string' && v) o.push([k, p, v]); };
  push('主线', '主线', e.主线);
  (e.事 || []).forEach((x, i) => { if (!x) return; push('结论', `事[${i}].结论`, x.结论); push('适合', `事[${i}].适合`, x.适合); push('留意', `事[${i}].留意`, x.留意); push('印证', `事[${i}].印证`, x.印证); });
  Object.entries(e.各套 || {}).forEach(([s, x]) => push('白话', `各套.${s}.白话`, x && x.白话));
  PICKS.forEach((k) => (e[k] || []).forEach((x, i) => push('结论', `${k}[${i}].结论`, x && x.结论)));
  return o;
}
const SHAPE = { DY: { min: 3, max: 4, picks: ['好的年份', '费劲的年份'], who: '年' }, Y: { min: 3, max: 4, picks: ['好的月份', '费劲的月份'], who: '月' }, M: { min: 2, max: 3, picks: ['好的日子', '费劲的日子'], who: '日' }, D: { min: 2, max: 3, picks: [] } };
const SYS = ['八字', '紫微', '西洋', '印占'];
function shapeHits(lv, e, it) {
  const h = [], sp = SHAPE[lv];
  const cand = lv === 'Y' ? it && it.这一年里的月份 : lv === 'M' ? it && it.这个月里的日子 : true;   // 给了候选才要挑好坏月份、日子
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['整根要是一个对象（写不好这一根就整根写 null）'];
  if (typeof e.主线 !== 'string' || !e.主线.trim()) h.push('缺「主线」');
  if (!Array.isArray(e.事) || e.事.length < sp.min || e.事.length > sp.max) h.push(`「事」要写 ${sp.min}～${sp.max} 条`);
  else e.事.forEach((x, i) => { if (!x || typeof x.结论 !== 'string' || !x.结论.trim()) h.push(`事[${i}] 缺「结论」`); if (!x || typeof x.标签 !== 'string' || !x.标签.trim()) h.push(`事[${i}] 缺「标签」`); if (!x || !x.依据 || typeof x.依据 !== 'object' || !Object.values(x.依据).some((v) => typeof v === 'string' && v.trim())) h.push(`事[${i}] 的「依据」至少写一套`); });
  if (!e.各套 || typeof e.各套 !== 'object' || !SYS.every((s) => e.各套[s] && typeof e.各套[s].白话 === 'string' && typeof e.各套[s].术语 === 'string')) h.push('「各套」要有八字、紫微、西洋、印占四套，每套「白话」「术语」');
  if (cand) for (const k of sp.picks) if (!Array.isArray(e[k]) || e[k].length < 1 || e[k].length > 3 || e[k].some((x) => !x || typeof x.结论 !== 'string' || x[sp.who] == null)) h.push(`「${k}」要写 1～3 条，每条有「${sp.who}」「结论」「依据」`);
  return h;
}
function changeDates(lv, it) {
  const f = ((it && it.因素 && it.因素.印占) || []).join('；'), out = [];
  if (lv === 'Y') { const y = String(it.key).slice(1); for (const m of f.matchAll(/（(\d{4})-(\d{2})-(\d{2}) 起）/g)) if (m[1] === y) out.push({ m: +m[2], d: +m[3] }); }
  else for (const m of f.matchAll(/(?:(\d{4})-(\d{2})-(\d{2}) ?)?(\d{2}:\d{2})? 起换成这个/g)) out.push({ m: m[2] ? +m[2] : null, d: m[3] ? +m[3] : null, hm: m[4] || null });
  return out;
}
function saysDate(txt, x, lv) {
  const t = txt.replace(/[【】\s]/g, ''); if (x.hm && (lv === 'H' || lv === 'D') && t.includes(x.hm)) return true; if (x.m == null) return false;
  const mm = String(x.m).padStart(2, '0'), dd = String(x.d).padStart(2, '0');
  return [`${x.m}月${x.d}日`, `${x.m}月${x.d}号`, `${mm}-${dd}`, `${x.m}/${x.d}`].some((f) => t.includes(f)) || ((lv === 'D' || lv === 'M') && (t.includes(`${x.d}号`) || t.includes(`${x.d}日`)));
}
// 正在走的柱子：「适合」「留意」里点了已经过去的年、月、日（材料里列着哪些过去了）。回点到的那个日子，没有回 null
const HOLIDAY = [[/五一|劳动节/, 5], [/六一八|618/, 6], [/暑假/, 8], [/国庆/, 10], [/双十一|双11/, 11]];
const nums = (s) => (s.match(/\d{1,2}/g) || []).map(Number), LIST = '((?:\\d{1,2}[、，,和到至～~—-]\\s*)*\\d{1,2})';
export function goneDate(lv, v, it) {
  const s = v.replace(/[【】\s]/g, '').replace(/(明年|来年|往后每年)[^，。；]*/g, '');
  if (lv === 'DY') { const g = it.这十年里已过的年份 || []; const h = (s.match(/20\d\d/g) || []).find((y) => g.includes(+y)); return h ? h + ' 年' : null; }
  if (lv === 'Y') { const g = it.已经过去的月份 || [];
    for (const m of s.matchAll(new RegExp(LIST + '月(?!内)', 'g'))) { const h = nums(m[1]).find((n) => g.includes(n)); if (h) return h + ' 月'; }
    const d = HOLIDAY.find(([re, n]) => re.test(s) && g.includes(n)); return d ? s.match(d[0])[0] : null; }
  if (lv === 'M') { const g = it.已经过去的日子 || [];
    for (const m of s.matchAll(new RegExp('(?:(\\d{1,2})月)?' + LIST + '[日号]', 'g'))) { const h = nums(m[2]).find((n) => g.some((x) => (m[1] ? x === m[1] + '/' + n : x.endsWith('/' + n)))); if (h) return (m[1] ? m[1] + ' 月 ' : '') + h + ' 日'; } }
  return null;
}
// it：brief 里这一根（带 状态、迁动迹象、人生阶段、因素）
export function checkEntry(lv, e, it) {
  const hits = shapeHits(lv, e, it);
  if (hits.length) return hits;
  const st = it.状态, plain = plainOf(e), mv = +((String(it.迁动迹象 || '').match(/^(\d+) 套/) || [])[1] || 0);
  if (st === '已过') {
    e.事.forEach((x, i) => { if (x.适合 || x.留意) hits.push(`事[${i}]：这根柱子已过，不写建议，「适合」「留意」留空，改写一句「印证」`); if (!x.印证) hits.push(`事[${i}]：这根柱子已过，要写一句「印证」（他能对得上的样子，只到毕业、换城市、换工作这一级）`);
      if (x.印证 && MOVE.test(x.印证) && mv < 3) hits.push(`事[${i}].印证「${x.印证}」：这一段迁动迹象只有 ${mv} 套，印证别写外地、搬家这类，换成两套以上一起指向的事`); });
    for (const [k, p, v] of plain) { if (k !== '适合' && k !== '留意' && ADVICE.test(v)) hits.push(`${p}「${v}」：这根柱子已过，只写判断，不写劝人的话`); if (HEDGE2.test(v)) hits.push(`${p}「${v}」：已过的柱子挑一种直接下判断，不两头都写`); const f = v.match(FACT_PAST); if (f) hits.push(`${p}「${v}」：写了因素里没有的细节「${f[0]}」，样子只到毕业、换城市、换工作这一级`); }
  }
  if (st === '正在走') for (const [k, p, v] of plain) { const g = (k === '适合' || k === '留意') && goneDate(lv, v, it); if (g) hits.push(`${p}「${v}」：${g}已经过去了，「适合」「留意」只写从今天往后的日子`); }
  for (const [k, p, v] of plain) {
    if (v.includes('管')) hits.push(`${p}「${v}」：不写「管」字`);
    const a = v.match(ASSUME); if (a) hits.push(`${p}「${v}」：默认了有伴或有孩子（「${a[0]}」），换成人人都适用的说法（感情、亲近的人、在意的人）`);
    if (KID.test(v) && !KID_OK.test(v)) hits.push(`${p}「${v}」：直接说了孩子，先写作品、带的人、桃花这类；真要提孩子用「家里有孩子的话」`);
    const m = v.match(JARGON); if (m) hits.push(`${p}「${v}」：带了术语「${m[0]}」，术语只写进依据和术语`);
    const n = v.replace(/[【】]/g, '').length; if (n > LIM[k]) hits.push(`${p}「${v}」：${n} 字，超过 ${LIM[k]} 字，压短`);
  }
  const strs = []; const walk = (o, p) => { if (typeof o === 'string') strs.push([p, o]); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, p ? p + '.' + k : k); }; walk(e, '');
  for (const [p, s0] of strs) for (const s of (s0.match(SENT) || [])) { const h = singleAt(s); if (h.length) hits.push(`${p}「${s.trim()}」：${h.map((x) => `「${x.c}」单独用了（…${x.ctx}…）`).join('、')}，写成词（比如「稳」写「稳当」「稳定」，「顺」写「顺利」，「紧」写「紧凑」「紧张」，「轻」写「轻松」）`); }
  for (const [p, s] of strs) for (const [re, n] of RX) if (re.test(s)) hits.push(`${p}「${s.slice(0, 60)}」：${n}`);
  // 换运那天要写出来
  const main = [e.主线, ...e.事.map((x) => x.结论)].filter((v) => typeof v === 'string');
  for (const x of changeDates(lv, it)) if (!main.some((v) => saysDate(v, x, lv))) { const w = x.m != null ? `${x.m}月${x.d}日${x.hm ? ' ' + x.hm : ''}` : x.hm; hits.push(`这根柱子里 ${w} 换运（因素里写了），「主线」或某条「结论」里写出这一天（比如「${w}起……」），说清前后有什么不同`); }
  const band = String(it.人生阶段 || '');
  if (st === '已过' && (lv === 'Y' || lv === 'DY' || lv === 'M')) for (const [, p, v] of plain) {
    if (WORK_BAND.test(band) && JOBSEEK.test(v)) hits.push(`${p}「${v}」：这段人生阶段是「${band}」，已经在工作了，别写求职、投简历这类刚毕业的事（换工作可以写）`);
    if (STUDENT_BAND.test(band) && WORKLIFE.test(v)) hits.push(`${p}「${v}」：这段人生阶段是「${band}」，还在上学，写学业、考试、老师同学，别写上班、同事、工资`);
    if (/若已(经)?工作|若(还)?在读|如果已(经)?工作|如果(还)?在读|已经工作的话|在读书的话|若已上班|如已工作/.test(v)) hits.push(`${p}「${v}」：已过的柱子挑因素最指向的那一种直接下判断，别两头照顾`);
    if (UNI_BAND.test(band) && MIXED.test(v)) hits.push(`${p}「${v}」：已过的柱子挑一种直接下判断，别一句里又写读书又写求职`);
  }
  if (lv === 'D') { const f = ((it.因素 && it.因素.印占) || []).join('；'), all = JSON.stringify(e);
    if (f.includes('杀宿') && !(all.includes('杀宿') && plain.some(([, , v]) => /费劲|阻力|吃力|难办|卡|耗神|不顺手|受阻/.test(v)))) hits.push('这一天按星宿是杀宿（星宿九分里最费劲的一天）：印占的依据里写「杀宿」，「主线」或某条「结论」里带出这天阻力大、费劲');
    if (/过境月亮在本命月亮起第8宫/.test(f) && !plain.some(([, , v]) => /累|疲|低落|休息|乏/.test(v))) hits.push('这一天过境月亮走到本命月亮起第 8 宫：「主线」或某条「结论」里带出容易累、情绪低，早点休息'); }
  return hits;
}
