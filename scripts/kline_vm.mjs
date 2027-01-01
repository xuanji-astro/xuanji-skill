// 人生K线：在 node 里把页面脚本跑起来（DOM 和图表库都用空壳顶上），拿页面自己的函数算每根柱子的说法和因素。
// 写解读要的因素跟页面上点开那根柱子看到的是同一套算法，不另写一份。
// Copyright 2026 杭州强势播传文化影视传媒有限公司
// SPDX-License-Identifier: Apache-2.0
import vm from 'node:vm';
import { assets } from './kline_pack.mjs';

// 什么都能点、什么都能调的空壳：页面画图、绑事件那些调用都落在它身上，什么也不发生
function shell() {
  const store = Object.create(null);
  const fn = function () { return p; };
  const p = new Proxy(fn, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return (hint) => (hint === 'number' ? 0 : '');
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then' || k === 'toJSON') return undefined;
      if (k === 'length') return 0;
      if (k in store) return store[k];
      if (k === 'style' || k === 'dataset') return (store[k] = {});
      if (k === 'classList') return (store[k] = { add() {}, remove() {}, toggle() {}, contains: () => false });
      if (k === 'querySelectorAll' || k === 'getElementsByTagName' || k === 'getElementsByClassName') return () => [];
      return p;
    },
    set(t, k, v) { store[k] = v; return true; },
    apply() { return p; },
    construct() { return p; },
  });
  return p;
}

// now：秒（UTC）。不给就用这台电脑的钟；测试里给死
export function pageContext(DATA, { now } = {}) {
  const els = new Map();
  const document = shell();
  const docStore = { getElementById: (id) => { if (!els.has(id)) els.set(id, shell()); return els.get(id); }, querySelector: () => shell(), querySelectorAll: () => [], createElement: () => shell(), addEventListener() {}, body: shell(), documentElement: shell() };
  const doc = new Proxy(document, { get: (t, k) => (k in docStore ? docStore[k] : t[k]) });
  const RealDate = Date;
  const FixedDate = now == null ? Date : class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now * 1000); } static now() { return now * 1000; } };
  const noop = () => 0;
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} }, Date: FixedDate, Intl, Math, JSON, Map, Set, WeakMap, Array, Object, String, Number, Boolean, RegExp, Error, Symbol, Promise, Proxy, Reflect, parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, encodeURIComponent, decodeURIComponent,
    document: doc, navigator: { userAgent: '', maxTouchPoints: 0, clipboard: shell() }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    requestAnimationFrame: noop, cancelAnimationFrame: noop, setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop,
    performance: { now: () => 0 }, devicePixelRatio: 2, innerWidth: 1280, innerHeight: 800, getComputedStyle: () => shell(), addEventListener() {}, removeEventListener() {},
    LightweightCharts: shell(), atob, btoa,
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext('const DATA=' + JSON.stringify(DATA) + ';', ctx, { timeout: 20000 });
  vm.runInContext(assets().app, ctx, { timeout: 60000, filename: 'kline-page.js' });
  return { run: (code) => vm.runInContext(code, ctx, { timeout: 60000 }) };
}

// 要 AI 写解读的那几根：每一步大运（童年那步除外）、前 3 年到后 7 年、这个月起 6 个月、今天起 7 天。
// 不带出生年月日时地、四柱、年龄（只给粗的人生阶段）、星座度数。
const PICK = String.raw`(()=>{
  const noAge=s=>String(s).replace(/ · \d+ 岁/,'');
  const sc=b=>Object.fromEntries(SYS.filter(k=>b.s[k]!=null).map(k=>[k,b.s[k]]));
  const by0=B.Y[0].y,band=a=>a<12?'童年':a<15?'初中':a<18?'高中（18 岁前后高考）':a<22?'大学阶段（多半在读书，也可能已经工作）':a<23?'本科毕业前后（读研、出国读书或开始工作都可能）':a<26?'刚工作或在读研':a<35?'青年（工作头几年）':a<45?'壮年':a<60?'中年':a<75?'中老年':'老年',trv=b=>{const t=travelSig(b);return t.n?t.n+' 套（'+t.sig.join('、')+'）':'没有'};
  const st=b=>b.t>NOW?'往后':bEnd(b)>NOW?'正在走':'已过';
  const one=b=>{const bs=B[b.iv],p=bs[bs.indexOf(b)-1];return{key:keyOf(b),label:noAge(label(b)),状态:st(b),综合:b.c,上一根:p?p.c:null,四套分:sc(b),一致度:b.ag,迁动迹象:trv(b),因素:techOf(b)}};
  const brief=b=>({label:noAge(label(b)),状态:st(b),综合:b.c,四套分:sc(b),因素:techOf(b)});
  const pick=(arr,n)=>{const s=arr.slice().sort((a,b)=>b.c-a.c);return{好的候选:s.slice(0,n).map(brief),费劲的候选:s.slice(-n).reverse().map(brief)}};
  let jy=null;const mYear=new Map();B.M.forEach(m=>{if(m.info.mg%12===2)jy=ud(m.t).getUTCFullYear();mYear.set(m,jy)});
  // 正在走的年和月里哪几段已经过去：写建议的时候别拿过去的日子来提醒
  const mdOf=t=>[ud(t).getUTCMonth()+1,ud(t).getUTCDate()],goneM=ms=>ms.filter(m=>st(m)==='已过').map(m=>mdOf(m.t)[0]).filter(x=>x!==mdOf(NOW)[0]),goneD=ds=>ds.filter(d=>d.dn<Math.floor(NOW/DAY)).map(d=>mdOf(d.t).join('/'));
  const out={DY:[],Y:[],M:[],D:[]};
  const nowY=ud(NOW).getUTCFullYear();
  B.DY.slice(1).forEach(dy=>{const ys=B.Y.filter(r=>r.y>=dy.y&&r.y<=dy.e),w=(ys[0]||{}).why||{},s=nowY<dy.y?'往后':nowY>dy.e?'已过':'正在走';
    out.DY.push({key:keyOf(dy),label:dy.y+'–'+dy.e+' 这步大运',状态:s,...(s==='正在走'?{这十年里已过的年份:ys.filter(r=>r.y<nowY).map(r=>r.y)}:{}),十年平均:+DYAVG.get(dy).toFixed(1),...(DYRANK(dy)?{在一辈子几步大运里从低往高排第:DYRANK(dy)}:{'这一步只画出几年（图画到这儿为止，日子照常往后过；年数不够，不跟别的大运排高低）':DYLEN(dy)}),一辈子共几步大运:DYFULL.length,注意:'50＝平常线（这个人一辈子的平常水平）；十年平均在 50 下面就是逆风的十年，柱子是阳线也只说明后面比开头回升',人生阶段:band((dy.y+dy.e)/2-by0),综合:dy.c,
      大运因素:{八字:'大运'+dy.lk+'：天干'+SS(N8.dm,dy.lk[0])+'、地支本气'+SS(N8.dm,MAINQI[dy.lk[1]]),紫微:w.紫微?'大限在本命'+w.紫微.decadal:'',印占:KP?kpADsIn(Date.UTC(dy.y,0,1)/1000,Date.UTC(dy.e+1,0,1)/1000).map(x=>x[2]).filter((x,i,a)=>a.indexOf(x)===i).map(n=>'KP 大运'+kpTxt(n)).join('；'):(w.印占?'大运主星'+w.印占.maha:''),西洋:w.西洋?'法达主星'+w.西洋.firdaria.major:''},
      各年:ys.map(r=>({年:r.y,流年:gzY(r.y),人生阶段:band(r.a),迁动迹象:trv(r),综合:r.c,四套分:sc(r),共振:r.res?(r.res.side==='顺'?'顺风共振（':'逆风共振（')+r.res.by.join('、')+'）':null,因素:techOf(r)}))})});
  B.Y.filter(r=>r.a>=12&&r.y>=nowY-3&&r.y<=nowY+7).forEach(r=>{const ms=B.M.filter(m=>mYear.get(m)===r.y);out.Y.push({...one(r),人生阶段:band(r.a),共振:r.res?(r.res.side==='顺'?'顺风共振（':'逆风共振（')+r.res.by.join('、')+'）':null,...(st(r)==='正在走'?{已经过去的月份:goneM(ms)}:{}),...(ms.length>=6?{这一年里的月份:pick(ms,3)}:{})})});
  const i0=B.M.findIndex((m,i)=>m.t<=NOW&&(!B.M[i+1]||B.M[i+1].t>NOW));
  if(i0>=0)B.M.slice(i0,i0+6).forEach(m=>{const nx=B.M[B.M.indexOf(m)+1],ds=B.D.filter(d=>d.dn>=m.dn&&(!nx||d.dn<nx.dn));out.M.push({...one(m),人生阶段:band(ud(m.t).getUTCFullYear()-by0),...(st(m)==='正在走'?{已经过去的日子:goneD(ds)}:{}),...(ds.length?{这个月里的日子:pick(ds,3)}:{})})});
  const d0=Math.floor(NOW/DAY),bandNow=band(nowY-by0);
  B.D.filter(d=>d.dn>=d0&&d.dn<d0+7).forEach(d=>out.D.push({...one(d),人生阶段:bandNow}));
  return JSON.stringify({today:ymd(NOW),out});
})()`;

export function pickBars(DATA, opt) {
  const r = JSON.parse(pageContext(DATA, opt).run(PICK));
  return r;
}
