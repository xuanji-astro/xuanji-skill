#!/usr/bin/env node
// 人生K线 · 手气查询（交易对账用）：给几个时间点，回每个时间点那一天、那两小时、那几分钟的手气档和原因。
// 四套各投一票，跟网页上手气那一行同一份代码（页面里的 luckOf）：两套以上说进账、没有一套说出账＝在线；
// 两套以上说出账、没有一套说进账＝容易拿不住；进出都有＝来得快去得快；其余平平。
// 只用本机已经拿到的整份 K 线（kline.json），不调接口；成交记录也不用交给这个脚本，只给时间。
// 几分钟那几档照网页的锁：出生时间在网站校准到分钟才给（--calibrated minute｜second），没校准写「未校准」。
//
// 用法：node kline_luck.mjs --kline kline.json [--calibrated minute|second] [--tz 时区] 时间 [时间…]
//   时间：ISO 写法。带时区的（2026-11-20T10:31:00+08:00、…Z）照原样；不带时区的（2026-11-20 10:31）按 --tz，
//   不给 --tz 就按 K 线里现在住的地方的时区。
// 输出：每个时间一行 JSON，{"时间","当地","日","两小时","十五分钟","五分钟","一分钟"}；
//   每一档是 {"档":"在线|来得快去得快|容易拿不住|平平","说到":[几套],"原因":[每套一句]}，没有那根柱子就是 null。
// 失败：KLINE_INVALID（kline.json 不对）、TIME_INVALID（时间写法不对）、REPORT_CONFIG_INVALID（参数不对）。
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkKline, packKline } from './kline_pack.mjs';
import { pageContext } from './kline_vm.mjs';

const NAME = { 在线: '在线', 来去: '来得快去得快', 漏: '容易拿不住', 平: '平平' };

// 某个时区在某一刻比 UTC 快多少分钟
function offsetMin(tz, ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 6e4);
}

// 时间字符串 → 绝对时刻（毫秒）。不带时区的按 tz 的墙上钟点算（夏令时那一小时取前一个）
export function parseTime(s, tz) {
  const str = String(s).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) throw Error('TIME_INVALID');
  const [, y, mo, d, h, mi, se = '0', z] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +h > 23 || +mi > 59 || +se > 59) throw Error('TIME_INVALID');
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  if (z) {
    const off = z === 'Z' ? 0 : (z[0] === '-' ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(-2));
    return wall - off * 6e4;
  }
  let ms = wall - offsetMin(tz, wall) * 6e4;
  ms = wall - offsetMin(tz, ms) * 6e4;
  return ms;
}

// 主函数：J＝整份 K 线回包；times＝时间字符串；回每个时间点的手气
export function luckAt(J, times, { calibrated = null, tz = null, now } = {}) {
  const bad = checkKline(J); if (bad) throw Error('KLINE_INVALID');
  if (calibrated != null && !['minute', 'second'].includes(calibrated)) throw Error('REPORT_CONFIG_INVALID');
  const zone = tz || J.fine.tz;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { throw Error('REPORT_CONFIG_INVALID'); }
  const abs = times.map((s) => parseTime(s, zone));
  // 页面里的柱子用「现在住的地方的钟点当成 UTC 秒」
  const local = abs.map((ms) => Math.round((ms + offsetMin(J.fine.tz, ms) * 6e4) / 1000));
  // luck 给空对象就够算档（档、说到、原因不靠词库；词库里的话只在网页上显示）
  const { DATA } = packKline(J, { edge: true, luck: {}, lockFine: !calibrated, lockSec: calibrated !== 'second' });
  const ctx = pageContext(DATA, { now });
  const code = `(()=>{const LK=b=>{if(!b)return null;const L=luckOf(b);return L?{档:L.s,说到:L.who,原因:L.why}:null};
    const at=(iv,t,dur)=>{const bs=typeof fineIn==='function'?fineIn(iv,t-dur,t+dur):(B[iv]||[]);return bs.find(x=>x.t<=t&&t<x.t+dur)||null};
    return JSON.stringify(${JSON.stringify(local)}.map(t=>{const r={};r.日=LK(B.D.find(x=>x.dn===Math.floor(t/DAY)));r.两小时=LK(at('H',t,7200));
      for(const [iv,dur,nm] of [['Q',900,'十五分钟'],['F',300,'五分钟'],['N',60,'一分钟']])r[nm]=LOCKED(iv)?'未校准':LK(at(iv,t,dur));
      return r}))})()`;
  const rows = JSON.parse(ctx.run(code));
  const pad = (n) => String(n).padStart(2, '0');
  return rows.map((r, i) => {
    const d = new Date(local[i] * 1000);
    const name = (x) => (x && typeof x === 'object' ? { ...x, 档: NAME[x.档] || x.档 } : x);
    return { 时间: String(times[i]), 当地: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
      日: name(r.日), 两小时: name(r.两小时), 十五分钟: name(r.十五分钟), 五分钟: name(r.五分钟), 一分钟: name(r.一分钟) };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    const a = process.argv.slice(2), f = {}, times = [];
    for (let i = 0; i < a.length; i++) {
      if (['--kline', '--calibrated', '--tz'].includes(a[i])) { if (a[i + 1] == null) throw Error('REPORT_CONFIG_INVALID'); f[a[i]] = a[++i]; }
      else if (a[i].startsWith('--')) throw Error('REPORT_CONFIG_INVALID');
      else times.push(a[i]);
    }
    if (!f['--kline'] || !times.length) throw Error('REPORT_CONFIG_INVALID');
    let J;
    try { J = JSON.parse(readFileSync(f['--kline'], 'utf8')); } catch { throw Error('KLINE_INVALID'); }
    for (const r of luckAt(J, times, { calibrated: f['--calibrated'] || null, tz: f['--tz'] || null })) console.log(JSON.stringify(r));
  } catch (e) {
    const code = /^[A-Z_]+$/.test(e.message) ? e.message : 'INTERNAL';
    console.error(code);
    process.exit(code === 'INTERNAL' ? 1 : 2);
  }
}
