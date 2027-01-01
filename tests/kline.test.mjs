// 人生K线：拼页面、挑要写的柱子、查解读、命令行出文件
// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, statSync, openSync, writeSync, closeSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packKline, checkKline, packCore, assets } from '../scripts/kline_pack.mjs';
import { pickBars, pageContext } from '../scripts/kline_vm.mjs';
import { checkEntry, mend, singles } from '../scripts/kline_rules.mjs';
import { briefOf, PARTS } from '../scripts/kline_brief.mjs';
import { main as build, readParts } from '../scripts/kline_build.mjs';
import { validate, callAPI } from '../scripts/client.mjs';
import { found, main as checkReport } from '../scripts/check_report.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const J0 = JSON.parse(readFileSync(join(HERE, 'fixtures/kline_fict.json'), 'utf8'));   // 编的盘（虚构）裁短的回包
const REQ = { date: '1996-05-20', time: '10:55', city: '浙江省杭州市西湖区', gender: 'female', time_source: 'family_clear', tz: 'Asia/Shanghai' };
const NOW = Date.UTC(2026, 11, 3, 4, 0, 0) / 1000;   // 2026-12-03 中午（上海）
const J = () => JSON.parse(JSON.stringify(J0));
const priv = (p, text) => { const fd = openSync(p, 'wx', 0o600); writeSync(fd, text); closeSync(fd); };

test('回包查一遍：缺东西、没时辰、schema 不对都拦下', () => {
  assert.equal(checkKline(J()), null);
  assert.equal(checkKline({ ...J(), schema: 'xuanji.kline/0.1' }), 'KLINE_INVALID');
  assert.equal(checkKline({ schema: 'xuanji.kline/0.2', status: 'time_unknown' }), 'KLINE_TIME_UNKNOWN');
  const j = J(); j.fine.bars.D = []; assert.equal(checkKline(j), 'KLINE_INVALID');
});

test('拼出来的页面：占位都换掉、库内联、上锁照给的、不带生辰', () => {
  const { html, DATA } = packKline(J(), { lockFine: true, symbol: '我的人生' });
  assert.ok(!/%%(TITLE|SYMBOL|SUB|FOOT|FUND|LIB|DATA|APP)%%/.test(html));
  assert.match(html, /LightweightCharts/);
  assert.equal(DATA.lockFine, true); assert.equal(DATA.lockSec, true); assert.equal(DATA.edge, false); assert.equal(DATA.LUCK, null);
  assert.deepEqual(found(html, REQ), []);
  assert.ok(!/她：/.test(html), '页面里不带内部注释');
  const open = packKline(J(), {}).DATA; assert.equal(open.lockFine, false);
});

test('手气：出给用户的页面默认带着，四种状态、每一档都有句子，点开柱子看得到', async () => {
  const L = assets().luck;
  for (const s of ['在线', '来去', '漏', '平']) for (const c of ['年', '月', '日', '时辰', '刻']) assert.ok((L[s]?.[c] || []).length >= 1, `${s}·${c} 没有句子`);
  const dir = mkdtempSync(join(tmpdir(), 'kl-luck-')), f = join(dir, 'k.json'), out = join(dir, 'o.html');
  try {
    priv(f, JSON.stringify(J()));
    await build(['--kline', f, '--out', out], { now: NOW });
    const D = JSON.parse(readFileSync(out, 'utf8').match(/"LUCK":(\{.*?\}),"KP"/s)[1]);
    assert.ok(D.在线 && D.提醒 && D.免责, '出的页面里没有手气的句子');
    assert.ok(!Object.keys(D).some((k) => k.startsWith('_') || k.endsWith('_旧')), '备注和旧句子进了页面');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('挑要写的柱子：大运、前 3 后 7 年、6 个月、7 天，状态按今天算', () => {
  const { DATA } = packKline(J(), {});
  const { today, out } = pickBars(DATA, { now: NOW });
  assert.equal(today, '2026-12-03');
  assert.ok(out.DY.length >= 5);
  assert.deepEqual(out.Y.map((x) => x.key), Array.from({ length: 11 }, (_, i) => 'Y' + (2023 + i)));
  assert.deepEqual(out.Y.map((x) => x.状态).slice(0, 5), ['已过', '已过', '已过', '正在走', '往后']);
  assert.equal(out.M.length, 6); assert.equal(out.M[0].状态, '正在走');
  assert.equal(out.D.length, 7); assert.equal(out.D[0].key, 'D2026-12-03');
  for (const lv of ['DY', 'Y', 'M', 'D']) for (const it of out[lv]) { assert.ok(it.key && it.label && it.状态); assert.ok(lv === 'DY' ? it.大运因素 : it.因素); }
  const txt = JSON.stringify(out);
  assert.ok(!txt.includes('1996-05-20') && !txt.includes('10:55') && !txt.includes('西湖'), '不带生辰');
  assert.ok(!/ · \d+ 岁/.test(txt), '不带岁数');
});

// 照因素写一根合格的（测试用）
function good(lv, it) {
  const past = it.状态 === '已过', f = (it.因素 && it.因素.印占 || []).join('；');
  const hard = lv === 'D' && f.includes('杀宿'), tired = lv === 'D' && /过境月亮在本命月亮起第8宫/.test(f);
  const n = { DY: 3, Y: 3, M: 2, D: 2 }[lv];
  const e = { 主线: hard ? '这天【阻力大】，事情办得费劲' : tired ? '这天【容易累】，早点收工' : '这段【事情多】，手上的活一件接一件',
    事: Array.from({ length: n }, (_, i) => ({ 标签: ['工作', '进账', '朋友'][i], 结论: ['工作上【机会多】，事情排得满', '进账有来有去，开销也跟着多', '朋友往来多，聊得投机'][i], 适合: past ? '' : '先把要紧的排前面', 留意: past ? '' : '别一口气全答应', 印证: past ? '那阵子换过一次工作' : '',
      依据: { 八字: '流年见财星', 紫微: '', 西洋: '', 印占: hard && i === 0 ? '星宿九分杀宿' : '' } })),
    各套: { 八字: { 白话: '工作上机会多', 术语: '流年财星透出' }, 紫微: { 白话: '人际往来多', 术语: '流年命宫在交友宫' }, 西洋: { 白话: '心思放在事业', 术语: '过境木星拱太阳' }, 印占: { 白话: '花钱的地方多', 术语: '分运主星坐第12宫' } } };
  const pick = (who, src) => [{ [who]: src, 结论: '这段事情办得开', 依据: '八字流年见财星' }];
  if (lv === 'DY') { e.好的年份 = pick('年', it.各年[0].年); e.费劲的年份 = pick('年', it.各年[1].年); }
  if (lv === 'Y' && it.这一年里的月份) { const c = it.这一年里的月份; e.好的月份 = pick('月', c.好的候选[0].label); e.费劲的月份 = pick('月', c.费劲的候选[0].label); }
  if (lv === 'M' && it.这个月里的日子) { const c = it.这个月里的日子; e.好的日子 = pick('日', c.好的候选[0].label); e.费劲的日子 = pick('日', c.费劲的候选[0].label); }
  return e;
}

test('查解读：合格的放行；单字、管、吉凶、术语进白话、超字数、已过写建议、交易字眼、默认有伴都拦下', () => {
  const { out } = briefOf(J(), { now: NOW });
  const y = out.Y.find((x) => x.状态 === '往后'), past = out.Y.find((x) => x.状态 === '已过');
  assert.deepEqual(checkEntry('Y', good('Y', y), y), []);
  assert.deepEqual(checkEntry('Y', good('Y', past), past), []);
  const bad = (patch, it = y) => { const e = good('Y', it); patch(e); return checkEntry('Y', e, it).join('\n'); };
  assert.match(bad((e) => { e.主线 = '今年心里有一股劲'; }), /一股劲/);
  assert.match(bad((e) => { e.事[0].结论 = '这一年工作更稳'; }), /单独用了/);
  assert.match(bad((e) => { e.事[0].结论 = '凡事少管闲事'; }), /不写「管」字/);
  assert.match(bad((e) => { e.主线 = '这一年大吉'; }), /吉凶字眼/);
  assert.match(bad((e) => { e.事[0].结论 = '木星照着事业宫'; }), /术语/);
  assert.match(bad((e) => { e.事[0].结论 = '一二三四五六七八九十一二三四五六七八九十一二三四五六七八九'; }), /超过 28 字/);
  assert.match(bad((e) => { e.事[0].适合 = '多出去走走'; }, past), /已过，不写建议/);
  assert.match(bad((e) => { e.事[0].印证 = ''; }, past), /要写一句「印证」/);
  assert.match(bad((e) => { e.事[1].结论 = '适合加仓，别错过行情'; }), /交易字眼/);
  assert.match(bad((e) => { e.事[2].结论 = '跟老公一起规划家里的事'; }), /默认了有伴/);
  assert.match(bad((e) => { delete e.各套.紫微; }), /各套/);
  assert.match(bad((e) => { e.事 = e.事.slice(0, 1); }), /事」要写 3～4 条/);
});

test('机械修补：常见单字补成词、KP 的「主」收成「带着」，修完再查', () => {
  assert.deepEqual(singles('手头一度紧过'), ['手头一度紧过']);
  const e = { 主线: '钱上紧过一阵', 事: [{ 结论: '事情办得较顺', 依据: { 印占: '分运月亮坐第12宫，主第1宫' } }], 各套: { 印占: { 白话: '', 术语: '主第6宫' } } };
  mend(e, { kp: true });
  assert.equal(e.主线, '钱上拮据过一阵');
  assert.equal(e.事[0].结论, '事情办得较顺利');
  assert.equal(e.事[0].依据.印占, '分运月亮坐第12宫，带着第1宫');
  assert.equal(e.各套.印占.术语, '带着第6宫');
});

test('接口请求：生辰＋现在住的地方，不带年份；回包要 xuanji.kline/0.2，上限放到 32MB', async () => {
  assert.doesNotThrow(() => validate('kline', REQ));
  assert.throws(() => validate('kline', { ...REQ, year: 2026 }), /INPUT_INVALID/);
  assert.doesNotThrow(() => validate('kline', { ...REQ, time: '10:55:07', time_precision: 'second' }));   // 人生K线收到秒
  assert.throws(() => validate('kline', { ...REQ, time: '10:55', time_precision: 'second' }), /INPUT_INVALID/);
  assert.throws(() => validate('profile', { ...REQ, time: '10:55:07' }), /INPUT_INVALID/);   // 别的接口照旧只收到分钟
  assert.throws(() => validate('kline', { ...REQ, now_city: '杭州', now_place: { lat: 30, lon: 120 } }), /INPUT_INVALID/);
  const ok = await callAPI('kline', REQ, { fetchImpl: async () => new Response(JSON.stringify({ schema: 'xuanji.kline/0.2', status: 'ok', kline: {}, fine: {}, pad: 'x'.repeat(3 * 1024 * 1024) })) });
  assert.equal(ok.schema, 'xuanji.kline/0.2');
  await assert.rejects(callAPI('kline', REQ, { fetchImpl: async () => new Response(JSON.stringify({ schema: 'xuanji.kline/0.1', status: 'ok', kline: {}, fine: {} })) }), /RESPONSE_INVALID/);
});

test('命令行：只新建、只给本人读写；解读查不过什么都不出；写 null 的那根用程序拼的', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kline-'));
  try {
    const kf = join(dir, 'kline.json'), pd = join(dir, 'kline-parts'), out = join(dir, '人生K线.html');
    priv(kf, JSON.stringify(J())); mkdirSync(pd);
    const { out: items } = briefOf(J(), { now: NOW });
    const write = (patch) => { for (const p of PARTS) { const o = {}; for (const it of items[p.lv]) o[it.key] = good(p.lv, it); if (patch) patch(p, o); const f = join(pd, p.file); if (existsSync(f)) rmSync(f); priv(f, JSON.stringify(o)); } };
    // 一根写坏：不出文件
    write((p, o) => { if (p.lv === 'Y') o[items.Y[5].key].主线 = '今年大吉大利'; });
    const err = []; const orig = console.error; console.error = (s) => err.push(String(s));
    try { await assert.rejects(build(['--kline', kf, '--parts', pd, '--out', out], { now: NOW }), /REPORT_RULES_FAILED/); } finally { console.error = orig; }
    assert.ok(err.some((l) => l.startsWith('PART_INVALID 02-years.json ' + items.Y[5].key)));
    assert.ok(!existsSync(out));
    // 写坏的那根改成 null：放行，其他根都并进去
    write((p, o) => { if (p.lv === 'Y') o[items.Y[5].key] = null; });
    const logs = []; const ol = console.log; console.log = (s) => logs.push(String(s));
    try { await build(['--kline', kf, '--parts', pd, '--out', out], { now: NOW }); } finally { console.log = ol; }
    assert.deepEqual(logs[0], 'REPORT_SAVED');
    const total = PARTS.reduce((a, p) => a + items[p.lv].length, 0);
    assert.equal(logs[1], 'READINGS ' + (total - 1));
    // 画完人生K线就在 kline.json 旁边放好看盘文件夹的说明：没这份说明，第一次说「每天记一下」不一定挑得中玄玑
    for (const n of ['AGENTS.md', 'CLAUDE.md']) assert.match(readFileSync(join(dirname(kf), n), 'utf8'), /^# 这个文件夹是玄玑的看盘文件夹/, n);
    assert.match(logs[2] || '', /^FOLDER_NOTE /);
    const note = readFileSync(join(dirname(kf), 'AGENTS.md'), 'utf8');
    assert.match(note, /`人生日志\/` 里的文件/, '日志文件夹只写名字'); assert.doesNotMatch(note, /\.\.\//, 'Skill 装在文件夹外面就写绝对路径');
    assert.equal(statSync(out).mode & 0o777, 0o600);
    const html = readFileSync(out, 'utf8');
    assert.deepEqual(found(html, REQ), []);
    assert.match(html, /内容由 AI 生成/);
    await assert.rejects(build(['--kline', kf, '--out', out], { now: NOW }), /OUTPUT_EXISTS/);
    // 不带解读也能出（每根都用程序拼的）
    const out2 = join(dir, '人生K线-2.html');
    const l2 = []; console.log = (s) => l2.push(String(s));
    try { await build(['--kline', kf, '--out', out2], { now: NOW }); } finally { console.log = ol; }
    assert.deepEqual(l2.slice(0, 2), ['REPORT_SAVED', 'READINGS 0']); assert.match(l2[2] || '', /已有，没动/, '说明已经有了就不动');
    await assert.rejects(build(['--kline', kf, '--out', join(dir, 'x.txt')]), /REPORT_CONFIG_INVALID/);
    // 网站校准过（到分钟）：一刻、五分钟、一分钟解开，秒级照旧锁着
    const out3 = join(dir, '人生K线-3.html');
    console.log = () => {};
    try { await build(['--kline', kf, '--out', out3, '--calibrated', 'minute'], { now: NOW }); } finally { console.log = ol; }
    const d3 = readFileSync(out3, 'utf8');
    assert.match(d3, /"lockSec":true/); assert.match(d3, /"lockFine":false/);
    assert.match(readFileSync(out2, 'utf8'), /"lockFine":true/);
    // 校到秒：秒级也解开
    const out4 = join(dir, '人生K线-4.html');
    console.log = () => {};
    try { await build(['--kline', kf, '--out', out4, '--calibrated', 'second'], { now: NOW }); } finally { console.log = ol; }
    const d4 = readFileSync(out4, 'utf8'); assert.match(d4, /"lockSec":false/); assert.match(d4, /"lockFine":false/);
    await assert.rejects(build(['--kline', kf, '--out', join(dir, 'y.html'), '--calibrated', 'hour']), /REPORT_CONFIG_INVALID/);
    // K线日记（12-08）：带上人生日志，记过的那天连同他记的事、决定、对过的句子进页面；不带就没有；日志文件夹不对报错
    const { addEntry, addCheck } = await import('../scripts/life_log.mjs');
    const ld = join(dir, '人生日志'), dn = Date.parse('2026-11-20T00:00:00Z') / 864e5;
    await addEntry(ld, { 日期: '2026-11-20', 发生了什么: '谈下一单', 我的决定: '先签小单', 方面: '事业', 来源: '他说的' });
    await addCheck(ld, { 日期: '2026-11-20', 盘上说: '好沟通的一天', 套: '八字', 方面: '事业', 他说: '像', 他补的: '客户很爽快' });
    const out5 = join(dir, '人生K线-5.html');
    console.log = () => {};
    try { await build(['--kline', kf, '--out', out5, '--log', ld], { now: NOW }); } finally { console.log = ol; }
    const d5 = readFileSync(out5, 'utf8');
    assert.match(d5, new RegExp(`"LOG":\\{"${dn}":\\{"事":\\[\\{"w":"谈下一单","d":"先签小单"\\}\\],"对":\\[\\{"s":"好沟通的一天","sys":"八字","v":"像","n":"客户很爽快"\\}\\]\\}\\}`));
    assert.match(readFileSync(out2, 'utf8'), /"LOG":null/, '不带 --log 就没有日记');
    await assert.rejects(build(['--kline', kf, '--out', join(dir, 'z.html'), '--log', join(dir, '没有这个文件夹')]), /LOG_DIR_INVALID/);
    // 缺一份
    rmSync(join(pd, '04-days.json'));
    const r = await readParts(pd, J(), { now: NOW });
    assert.ok(r.problems.includes('PART_MISSING_OR_PRIVATE 04-days.json'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('生辰自查读得动几 MB 的 K 线页（原来 2MB 上限会报 PRIVATE_FILE_INVALID）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kline-chk-'));
  try {
    const rq = join(dir, 'kline_request.json'), big = join(dir, '人生K线.html');
    priv(rq, JSON.stringify(REQ)); priv(big, '<html>' + 'x'.repeat(5 * 1024 * 1024) + '</html>');
    const err = []; const orig = console.error; console.error = (s) => err.push(String(s));
    try { await checkReport(['--request', rq, '--report', big]); } finally { console.error = orig; }
    assert.deepEqual(err, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// 一辈子料：编的盘切的一段（sec 260 天，带引擎算好的几天时辰／一刻／五分／一分）
const L0 = JSON.parse(readFileSync(join(HERE, 'fixtures/kline_life_slice.json'), 'utf8'));
const LNOW = L0.fine.today * 86400 + 4 * 3600;   // 那天中午（上海）

test('一辈子料：压成 base64 再在页面里解开，底分两位小数一分不差', () => {
  const { DATA } = packKline(JSON.parse(JSON.stringify(L0)), {});
  assert.equal(DATA.SEC.enc, 1); assert.equal(typeof DATA.SEC.sh.印占, 'string');
  const c = pageContext(DATA, { now: LNOW });
  const raw = L0.fine.sec;
  const got = JSON.parse(c.run(`JSON.stringify({sh:Array.from(SECD.sh.印占.slice(0,600)),gast:Array.from(SECD.gast.slice(0,5)),moon:Array.from(SECD.moon.slice(0,6)),life:SECLIFE})`));
  assert.equal(got.life, true);
  raw.sh.印占.slice(0, 600).forEach((v, i) => { if (v == null) assert.ok(got.sh[i] === null); else assert.ok(Math.abs(got.sh[i] - v) < 1e-5, `sh[${i}] ${got.sh[i]} vs ${v}`); });
  raw.gast.slice(0, 5).forEach((v, i) => assert.equal(got.gast[i], v));
  raw.moon.slice(0, 6).forEach((v, i) => assert.ok(Math.abs(got.moon[i] - v) < 1e-4));
});

test('一辈子料：页面现算的时辰、一刻、五分、一分跟引擎逐根一样（价、四套分、事多不多、说法字段）', () => {
  const { DATA } = packKline(JSON.parse(JSON.stringify(L0)), {});
  const c = pageContext(DATA, { now: LNOW });
  const SYS = ['八字', '西洋', '印占', '紫微'];
  for (const iv of ['N', 'F', 'Q', 'H']) {
    const eng = L0.fine.bars[iv].slice(1, -1);
    const ta = c.run(`secL(${eng[0].t})`), tb = c.run(`secL(${eng[eng.length - 1].t})`) + 3 * 3600;
    const gen = new Map(JSON.parse(c.run(`JSON.stringify(fineBars('${iv}',${ta},${tb}))`)).map((b) => [b.t, b]));
    let n = 0;
    for (const e of eng) {
      const g = gen.get(c.run(`secL(${e.t})`)); assert.ok(g, `${iv} ${new Date(e.t).toISOString()} 没现算出来`); n++;
      assert.deepEqual([g.o, g.h, g.l, g.c], [e.o, e.h, e.l, e.c], `${iv} ${new Date(e.t).toISOString()} 价`);
      for (const k of SYS) assert.equal(g.s[k] ?? null, e.s[k] ?? null, `${iv} ${k}`);
      assert.equal(g.v, e.v, `${iv} 事多不多`);
      for (const k of iv === 'H' ? ['z', 'ph', 'lg', 'vl', 'mx', 'ha'] : ['k', 'ph', 'lg', 'nv', 'as', 'sl', 'ss', 'ha']) assert.deepEqual(g.info[k], e.info[k], `${iv} info.${k}`);
    }
    assert.ok(n >= 50, `${iv} 只核了 ${n} 根`);
  }
});

test('一辈子料：切到别的日子用现算的一段、点「今天」换回引擎那段；顶上写正在看哪天', () => {
  const { DATA } = packKline(JSON.parse(JSON.stringify(L0)), {});
  const c = pageContext(DATA, { now: LNOW });
  const far = LNOW + 90 * 86400;
  // 一分钟一次摆两天：摆到三个月后那天，不含现在（时辰一次摆 150 天，这份样只切了 260 天，会把今天也包进去）
  const r = JSON.parse(c.run(`(()=>{setIv('N',${far}-3600,${far}+3600);const a=[B.N===B0.N,B.N.length,B.N[0].t<=${far}&&${far}<=B.N[B.N.length-1].t];header();const hdr=document.getElementById('px').innerHTML;setIv('N');return JSON.stringify([...a,hdr,B.N[0].t<=NOW&&NOW<=B.N[B.N.length-1].t])})()`));   // 回到今天：这一段包含现在（样里引擎的一分钟只留了 6 小时，所以不核是不是引擎那段）
  assert.equal(r[0], false); assert.ok(r[1] > 2000); assert.equal(r[2], true);
  assert.match(r[3], /正在看 \d{4}-\d{2}-\d{2}/);
  assert.equal(r[4], true);
});

test('锁上的按钮只带去网站校准，下一步是把那句话粘回来：网页不等、不取、不联网', () => {
  const { html, DATA } = packKline(JSON.parse(JSON.stringify(L0)), { lockFine: true });
  assert.match(html, /dangan\.html\?cal=kline/); assert.match(html, /复制给你的 AI/); assert.match(html, /QRC/);
  assert.ok(!/送回|xjpair|\/v1\/kline/.test(html), '网站没有「送回」这颗键，页面上不许再提');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(html.replace(/[\s\S]*?<script>const DATA=/, '')), '画好的网页离线用，不往外发任何东西');
  assert.ok(!('PAIR_API' in DATA) && !('CAL' in DATA));
});

// 第二页「基本面」：七张编的盘，每种席位至少一张；大运干支一步一步往下排，跟引擎的 cycles 同一个样子
const ME_CASES = [
  // 四柱，头一步大运和起运年、顺排 1 逆排 -1，身旺分，席位（0＝A10 … 4＝A6），哪年升座，名号，带不带财库，下一回
  ['乙巳 戊子 甲辰 戊辰', '丁亥', 1966, -1, 48, 0, null, '重仓魔王', true, 2030],
  ['乙丑 丁亥 壬戌 辛亥', '戊子', 1995, 1, 67, 1, 2055, '帝国底座', true, 2036],
  ['戊辰 乙卯 甲申 癸酉', '丙辰', 1993, 1, 64, 1, null, '帝国底座', true, 2030],
  ['戊辰 甲寅 乙卯 乙酉', '癸丑', 1990, -1, 79, 2, null, '社群图腾', true, 2030],
  ['丁亥 辛亥 壬子 癸卯', '壬子', 2011, 1, 83, 3, null, '社群图腾', false, 2027],
  ['庚戌 庚辰 甲申 癸酉', '辛巳', 1975, 1, 12, 3, null, '大场怪物', true, 2030],
  ['癸未 乙丑 甲午 己巳', '甲子', 2005, -1, 20, 4, null, '流量核弹', false, 2030],
];
const step = (gz, n) => { const G = '甲乙丙丁戊己庚辛壬癸', Z = '子丑寅卯辰巳午未申酉戌亥'; return G[((G.indexOf(gz[0]) + n) % 10 + 10) % 10] + Z[((Z.indexOf(gz[1]) + n) % 12 + 12) % 12]; };
test('第二页「基本面」：哪种人、席位、哪年升座、财库哪一年，照盘算对；强弱跟着引擎走', () => {
  const { html, DATA } = packKline(J(), {});
  assert.equal(DATA.ST, '身强');
  assert.match(html, /data-tab="me"/); assert.match(html, /财富席位/); assert.match(html, /财库周期/);
  const c = pageContext(DATA, { now: NOW }), run = (p, cyc, st) => JSON.parse(c.run(`JSON.stringify(meCalc({pillars:${JSON.stringify(p.split(' '))}},${JSON.stringify(cyc)},2026,${JSON.stringify(st ?? null)},2080))`));
  for (const [p, g0, y0, dir, sc, seat, up, hao, any, next] of ME_CASES) {
    const cyc = Array.from({ length: 8 }, (_, i) => ({ gan_zhi: step(g0, i * dir), start_year: y0 + i * 10 })), r = run(p, cyc);
    assert.deepEqual([r.sc, r.seat, r.up && r.up.y, r.hao, r.any, r.next], [sc, seat, up, hao, any, next], p);
    if (r.up) assert.ok(r.up.seat < r.seat, '升座只会往上');
  }
  // 引擎判的强弱说了算：同一张盘给身弱、给身强，人就归到两边去；跟打分说反时不写分，中和才看打分
  const [p] = ME_CASES[4], w = run(p, [], '身弱'), s = run(p, [], '偏强'), z = run(p, [], '中和');
  assert.deepEqual([w.wang, w.show, w.hao], [false, false, '超级节点']); assert.deepEqual([s.wang, s.show], [true, true]); assert.equal(z.wang, true);
});

test('第二页「主营业务」：从对他有用的几样里挑最重的；一样都没有就看全盘；十碗饭整句好话', () => {
  const { DATA, html } = packKline(J(), {}); assert.deepEqual(DATA.FAV, J().kline.basics.八字.favorable); assert.match(html, /主营业务/); assert.ok(!/}%<|百分数/.test(readFileSync(join(HERE, '../template/kline/me.js'), 'utf8')), '这一块不写百分数');
  const c = pageContext(DATA, { now: NOW }), fan = JSON.parse(c.run('JSON.stringify(ME_FAN)'));
  const run = (p, fav) => JSON.parse(c.run(`JSON.stringify(meCalc({pillars:${JSON.stringify(p.split(' '))}},[],2026,null,2080,${JSON.stringify(fav)}).biz)`)).map((x) => [fan[x.k][0], x.n]);
  // 甲木日主：庚七杀 8、庚七杀 12、癸正印 12；戌戊偏财 4、辰戊偏财 40、申庚七杀 15、酉辛正官 15
  const p = '庚戌 庚辰 甲申 癸酉';
  assert.deepEqual(run(p, ['水', '木']), [['投研', 12]], '最重的是偏财，对他没用就不挑它');
  assert.deepEqual(run(p, ['土', '金']), [['打狗', 44], ['合约', 35], ['项目方', 15]]);
  assert.deepEqual(run(p, ['火']), run(p, []), '盘上一样有用的都没有，就看全盘'); assert.equal(run(p, [])[0][0], '打狗');
  // 一样重的，引擎排在前头的那一行先
  const q = '甲子 丙寅 戊申 庚申'; const a = run(q, ['金', '火']); assert.equal(a[0][0], 'KOL');
  assert.equal(fan.length, 10); assert.equal(new Set(fan.map((x) => x[0])).size, 10);
  for (const [n, d, t] of fan) { assert.ok(n && d.length <= 14, n); assert.match(t, /。$/); assert.ok(t.includes('你') && t.length <= 28, n); }
});

test('第二页「牛熊周期」：涨满一截算牛市，高处回落算震荡，跌破平均算熊市；下一轮只往后看', () => {
  const { DATA } = packKline(J(), {}), c = pageContext(DATA, { now: NOW });
  const run = (cl, y) => JSON.parse(c.run(`JSON.stringify(meBull(${JSON.stringify(cl.map((v, i) => ({ y: 2000 + i, c: v })))},${y}))`));
  // 编的线：涨到 80，回落到 60（还在平均线上面），再跌到 20，再涨到 90
  const L = [30, 50, 80, 70, 60, 40, 20, 40, 60, 90];
  assert.deepEqual(run(L, 2001).segs, [{ t: '牛', a: 2001, b: 2002 }, { t: '荡', a: 2003, b: 2004 }, { t: '熊', a: 2005, b: 2006 }, { t: '牛', a: 2007, b: 2009 }]);
  assert.deepEqual([2001, 2002, 2003, 2005, 2006].map((y) => run(L, y).k), [0, 1, 2, 3, 4], '五种情况各对一种');
  assert.deepEqual(run(L, 2005).next, { t: '牛', a: 2007, b: 2009 }); assert.equal(run(L, 2005).big, null, '下一轮就是最大一轮，只列一行');
  assert.equal(run(L, 2008).next, null, '后面没有了就不编'); assert.equal(run(L, 1990), null, '年份不在线上就不画这一块');
  const n = JSON.parse(c.run('JSON.stringify(ME_NIU)')); assert.deepEqual(n.map((x) => x[0]), ['牛市初期', '牛市后期', '高位震荡', '熊市初期', '熊市末期']);
  for (const [, t] of n) { assert.match(t, /。$/); assert.ok(t.length <= 28, t); }   // 「牛市后期」那句没有「你」，是定过的，不强求
});

test('第二页「基本面」：十句整句好话，页面上不写有多少人、有多少钱；教程、说明书都带上这一页', () => {
  const me = readFileSync(join(HERE, '../template/kline/me.js'), 'utf8'), c = pageContext(packKline(J(), {}).DATA, { now: NOW });
  const zha = JSON.parse(c.run('JSON.stringify(ME_ZHA)')).flat();
  assert.equal(zha.length, 10); assert.equal(new Set(zha.map((x) => x[0])).size, 10);
  for (const [n, t] of zha) { assert.equal(n.length, 4); assert.match(t, /。$/); assert.ok(t.includes('你'), n); }
  assert.ok(!/每\s*100|百分之|人里有|概率|\d%\s*的人|稳赚|保证|亿元|身家/.test(me.replace(/window\.CMP_RAW=\[[\s\S]*?\];\n/, '').split('RP_LIB')[0]), '不写占比、不写有多少钱、不保证');
  assert.ok(!/她：|深潮/.test(me), '页面里不带内部注释');
  assert.ok(c.run('ME_STEPS.length') === 8 && /ME_STEPS/.test(readFileSync(join(HERE, '../template/kline/toolbox.js'), 'utf8')), '教程第四关接上这一页');
  assert.match(me, /hpMe/);
  assert.ok(/pageShot/.test(me) && !/class="k3"/.test(me), '相机只截整页，不弹卡');
  assert.ok(c.run('ME_CARDS.length') === 5 && c.run('YB_CARDS.length') === 9 && c.run('KA_STEPS.length') === 2 && /KA_STEPS/.test(readFileSync(join(HERE, '../template/kline/toolbox.js'), 'utf8')) && /hpKa/.test(me), '第四页「我的卡」：十四张，教程、说明书都接上');
  assert.ok(!/你的线是哪一型/.test(me), '「哪一型」已经拿掉');
  assert.ok(/ny-12/.test(me) && /ring\(false\)/.test(me), '发出去的图不带四柱，线也不从出生那年画起');
});

test('第三页「研报」：九张卡都拼得出，不缺字、不许诺赚钱、不写吓人的话；教程、说明书、相机都带上这一页', () => {
  const me = readFileSync(join(HERE, '../template/kline/me.js'), 'utf8'), D = packKline(J(), {}).DATA, c = pageContext(D, { now: NOW });
  const L = { basics: { 八字: { pillars: D.natal.八字.pillars, strength: D.ST, favorable: D.FAV, unfavorable: D.UNF } }, cycles: D.cycles, natal: D.natal };
  const out = JSON.parse(c.run(`JSON.stringify((()=>{const L=${JSON.stringify(L)};L.niu=meBull(DATA.Y,2026);L.dy=B.DY.map(d=>({y:d.y,avg:+DYAVG.get(d)}));L.by=B.Y[0].y;L.ny=2026;L.mo=12;return Object.entries(RP_SPELL).map(([k,f])=>[k,f(L)])})())`));
  assert.equal(out.length, 9);
  for (const [k, r] of out) { assert.ok(r.字.length > 60, k); assert.ok(!/undefined|NaN|null|（）|「」/.test(JSON.stringify(r)), k + ' 缺字'); assert.ok(!/稳赚|保证|百分之|概率|亿元|爆仓|归零|翻倍|暴富|加仓|杠杆|买入/.test(r.字), k + ' 有不该写的'); }
  assert.ok(out.find(([k]) => k === '币圈')[1].签.length === 2, '币圈那张有两个标签');
  assert.ok(/YB_STEPS/.test(me) && /YB_STEPS/.test(readFileSync(join(HERE, '../template/kline/toolbox.js'), 'utf8')), '教程接上这一页');
  assert.match(me, /hpYb/); assert.ok(/xjkl\.yb\.star/.test(me), '星星记得住'); assert.ok(!/她：/.test(me), '页面里不带内部注释');
});

test('日K、两小时K、年K 的刻度至少画到 20～80（手机 30～70），超出再撑开；别的几档照旧，分数不动', () => {
  const src = readFileSync(join(HERE, '../template/kline/page.js'), 'utf8'), m = src.match(/wideS=(\w+)=>[\s\S]*?return \w+\}\}\)/); assert.ok(m, '找得到 wideS');
  const mk = (small) => new Function('narrow', `const ${m[0]};return wideS`)(() => small), go = (w, iv, a, b) => { const r = w(() => iv).autoscaleInfoProvider(() => ({ priceRange: { minValue: a, maxValue: b } })).priceRange; return [r.minValue, r.maxValue]; };
  assert.deepEqual(go(mk(false), 'D', 37, 60), [20, 80]); assert.deepEqual(go(mk(false), 'H', 37, 60), [20, 80]); assert.deepEqual(go(mk(false), 'Y', 37, 60), [20, 80]); assert.deepEqual(go(mk(true), 'D', 37, 60), [30, 70]);
  assert.deepEqual(go(mk(false), 'D', 14, 90), [14, 90], '超出的照样撑开'); assert.deepEqual(go(mk(false), 'W', 37, 60), [37, 60]);
  assert.equal(mk(false)(() => 'D').autoscaleInfoProvider(() => null), null);
});

test('年K 跟别的档一个画法：细线顶到这一年最好、最费劲的那个月，不再是四套里最高最低的那套；大运K 顶到那一年；开和收不动', () => {
  const D = packKline(J(), {}).DATA, c = pageContext(D, { now: NOW }), r = JSON.parse(c.run('JSON.stringify({Y:B.Y.map(b=>[b.y,b.o,b.h,b.l,b.c,b.bm&&b.bm.t,b.wm&&b.wm.t]),M:B.M.map(b=>[b.t,b.c]),DY:B.DY.map(b=>[b.y,b.e,b.h,b.l]),pin:[...PIN.pin],tdz:[...PIN.tdz]})'));
  const G = new Map(); for (const [t, v] of r.M) { const y = new Date(t * 1000).getUTCFullYear(); G.set(y, [...(G.get(y) || []), v]); }
  let n = 0;
  r.Y.forEach(([y, o, h, l, cl], i) => { const m = G.get(y) || []; if (m.length) n++; assert.equal(h, Math.max(o, cl, ...m), y + ' 高'); assert.equal(l, Math.min(o, cl, ...m), y + ' 低'); assert.deepEqual([o, cl], [D.Y[i].o, D.Y[i].c], y + ' 开收'); });
  assert.ok(n >= 1, '样里总得有几年有月份'); for (const [a, b, h, l] of r.DY) { const ys = r.Y.filter((x) => x[0] >= a && x[0] <= b); assert.equal(h, Math.max(...ys.map((x) => x[2]))); assert.equal(l, Math.min(...ys.map((x) => x[3]))); }
  for (const [y] of r.pin) assert.ok(G.has(y), y + ' 没有月份的年不该标插针'); for (const y of r.tdz) assert.ok(G.has(y));
  const pg = readFileSync(join(HERE, '../template/kline/page.js'), 'utf8'), me = readFileSync(join(HERE, '../template/kline/me.js'), 'utf8'), html = readFileSync(join(HERE, '../template/kline/page.html'), 'utf8');
  assert.ok(!/四套里(打分)?最高|只有一套(说得)?特别极端/.test(pg + me), '旧说法清干净'); assert.ok(!/id="optBb" checked/.test(html), '布林带几档一样，默认都不画');
});

test('比较的时候图上只留柱子和叠上来的线：气泡不画、那句挪到图上面一行、旁边有去看卡的键，右边收起后有把手', () => {
  const tb = readFileSync(join(HERE, '../template/kline/toolbox.js'), 'utf8'), me = readFileSync(join(HERE, '../template/kline/me.js'), 'utf8');
  assert.ok(/id=['"]cbar['"]/.test(tb) && /class="ck" data-ka/.test(tb) && /id="sbTab"/.test(tb)); assert.ok(!/class=\\?"cmpl/.test(tb), '不再压在柱子上'); assert.ok(!/wickVisible/.test(tb), '影线照留，柱子的画法不动');
  assert.ok(/className=['"]kb['"]/.test(me) && /nd\.querySelectorAll\(['"`]b svg,\.kb['"`]\)/.test(me), '回 K 线那条不进整页截图');
});

test('教程点进去自动开：一进来第一关、头一回点基本面、点问号；每样只自动开一次，每一步都关得掉', () => {
  const tb = readFileSync(join(HERE, '../template/kline/toolbox.js'), 'utf8');
  assert.ok(/xjkl\.guide\.v3/.test(tb) && !/xjkl\.guide\.v[12]/.test(tb), '看过旧版的也重新开一次');
  assert.ok(/先自己玩/.test(tb) && /contains\(['"`]gd-play['"`]\)\)\s*return (void )?playFirst\w*\(\)/.test(tb), '开场卡能一下全跳过，跳过以后问号旁边挂「教程在这里」');
  assert.ok(/data-tab=me/.test(tb) && /startMe\w*\(\)/.test(tb), '点基本面自动带');
  assert.ok(/gd-cx/.test(tb) && /contains\(['"`]gd-cx['"`]\)\)\s*return (void )?end\w*\(\)/.test(tb), '右上角能关');
});

test('术语小卡：图上写得出的标记都有卡，每张三句话讲全；点气泡先弹卡，换档位、点别处会收', () => {
  const me = readFileSync(join(HERE, '../template/kline/me.js'), 'utf8'), pg = readFileSync(join(HERE, '../template/kline/page.js'), 'utf8');
  const m = me.match(/const T=(\{[\s\S]*?\});/); assert.ok(m, '找得到字库'); const T = new Function(`return ${m[1]}`)();
  for (const [k, v] of Object.entries(T)) { assert.equal(v.length, 3, k); assert.ok(v.every((x) => x.length >= 12 && x.length <= 48), k + ' 每句长短'); }
  const km = me.match(/const key=(t=>\{[\s\S]*?\});\s*const (?:sh|tx)\b/); assert.ok(km, '找得到 key'); const key = new Function(`return ${km[1]}`)();
  const seen = ['大阳线·四套共振', '四套共振', '共振', '天地针', '插针·8月', '牛回速归', '本命年', '冲太岁', '土星回归', '七年半起', '三套同换运', '四套同换运', 'ATH', 'ATH·人生最高', '启明星', '长庚星', '红三兵', '三只乌鸦', '十字星', '双底', '双顶', '金叉', '死叉', '立春·换流年', '立春', '生日·换小限', '生日', '印占换分运', '印占换大运', '八字交运', '水逆开始', '水逆结束', '月亮合金星', '上升碰木星', '天顶碰土星'];
  for (const t of seen) assert.ok(T[key(t)], t + ' 没有卡');
  const sm = me.match(/const STK=(\[[^\]]*\])/); assert.ok(sm, '说明书里有「股票里的词」那一排');
  for (const t of new Function(`return ${sm[1]}`)()) assert.ok(T[t], t + ' 在那一排里，没有卡');
  assert.ok(!/'初一'/.test(pg) && !T['初一'], '初一不标在图上');
  assert.ok(/termHook\s*&&\s*termHook\(/.test(pg) && /termHook\s*=\s*p\s*=>/.test(me), '点图先问有没有点到标记');
});

test('比较：比特币按同一年、名人按同岁数；三档都有话，不许诺不劝买，说清不是价格', () => {
  const me = readFileSync(join(HERE, '../template/kline/me.js'), 'utf8'), tb = readFileSync(join(HERE, '../template/kline/toolbox.js'), 'utf8');
  const raw = JSON.parse(me.match(/window\.CMP_RAW=(\[[\s\S]*?\]);\n/)[1]), T = new Function(`return ${me.match(/const CMP_TXT=(\{[\s\S]*?\});/)[1]}`)();
  assert.equal(raw[0].name, '比特币'); assert.equal(raw[0].al, 'year'); assert.equal(raw[0].Y[0], 2009);
  assert.ok(raw.slice(1).length >= 150 && raw.slice(1).every((r) => r.al === 'age' && r.Y[0] === 0 && r.Y[1].length > 15 && !r.D), '名人只放年K');
  assert.equal(new Set(raw.map((r) => r.id)).size, raw.length, '没有两个一样的'); assert.equal(new Set(raw.map((r) => r.name)).size, raw.length, '没有重名');
  const timed = ['Audrey Hepburn', 'Frida Kahlo', 'Leonard Cohen', 'Salvador Dalí', 'jobs', 'musk'];   // 有公开时辰的只有这六位，其余只比八字
  for (const r of raw.slice(1)) assert.equal(r.sys, timed.includes(r.id) ? undefined : '八字', r.name + ' 没公开时辰的只比八字'); assert.deepEqual(Object.keys(T.说明_单独).sort(), ['cz', 'jobs', 'musk', 'sun']);
  for (const r of raw) assert.ok(r.Y[1].every((v) => v > 0 && v < 1000) && !/\d{4}-\d\d-\d\d|pillars|born/.test(JSON.stringify(r)), r.name + ' 只带线，不带生辰');
  // 名人的事：真事，好坏都写；岁数跟年份对得上；80 岁前一年最多两句（多了手机放不下）；不许替人许诺、不写自杀
  for (const r of raw.slice(1)) {
    const n = {}; for (const [y, a] of r.ev) if (a < 80) n[y] = (n[y] || 0) + 1;
    assert.ok(r.ev.length >= 7 && r.ev.every(([y, a, t]) => Math.abs(y - r.by - a) <= 1 && t.length >= 6 && t.length <= 62), r.name + ' 大事的岁数、长短');
    assert.ok(!Object.values(n).some((x) => x > 2), r.name + ' 一年超过两句');
    assert.ok(!/注定|稳赚|必涨|自杀|undefined|——/.test(JSON.stringify(r.ev)), r.name + ' 大事的字'); assert.ok(new Set(r.ev.map((e) => e[2].slice(0, 2))).size > r.ev.length / 2, r.name + ' 开头太像');
  }
  for (const w of ['比特币']) for (const k of ['像', '一半', '反']) assert.ok(T[`${w}_${k}`].length >= 2 && T[`${w}_${k}`].every((x) => x.includes('你')), w + k);
  const all = JSON.stringify(T); assert.ok(!/赚|买入|卖出|稳赚|注定|必涨|必跌|%|管/.test(all) && !/他/.test(JSON.stringify({ ...T, 说明_单独: 0 }))); assert.ok(T.说明_比特币[0].includes('不是价格'));
  assert.ok(/CMP_RAW/.test(tb) && !/相关系数/.test(tb));
});

test('你和这位名人：随便挑谁都凑得出三格，一样的最多两处，句子对得上；不带生年、不带四柱', () => {
  const me = readFileSync(join(HERE, '../template/kline/me.js'), 'utf8'), raw = JSON.parse(me.match(/window\.CMP_RAW=(\[[\s\S]*?\]);\n/)[1]).slice(1), ctx = pageContext(packKline(J(), {}).DATA, { now: NOW }), T = JSON.parse(ctx.run('JSON.stringify(CMP_LIKE)'));
  const like = ctx.run('(...a)=>JSON.parse(JSON.stringify(meLike(...a)))'), O = (k) => ({ d: k[0], q: k[1], h: k[2], w: k[3], a: k[4], s: k[5] });
  const all = Object.values(T).flat().join(''); assert.ok(!/赚|注定|必涨|%|管|他|她|属相/.test(all), '字'); let two = 0, none = 0, n = 0;
  for (const u of raw) for (const c of raw) { if (u === c) continue; n++;
    const me1 = { ...O(u.k), y: u.k[4] ? 2030 : 0, near: true }, r = like(me1, O(c.k), -1, 157, T, 3), same = r.C.filter((x) => x[0] === '一样').length;
    assert.ok(r.C.length >= 2 && r.C.length <= 3 && r.line && !/undefined|NaN|null/.test(JSON.stringify(r)), u.name + c.name); assert.ok(same <= 2 || !r.C.some((x) => x[0] === '不一样')); assert.equal(new Set(r.C.map((x) => x[1])).size, r.C.length, u.name + c.name + ' 两格写重了');
    if (same >= 2) two++; if (!same) none++; }
  assert.ok(two / n > .3 && none / n < .15, `两处以上 ${two / n}，一处都没有 ${none / n}`);
  const g = like({ ...O(raw.find((r) => r.name === 'CZ').k), y: 2030 }, O(raw.find((r) => r.name === '黄仁勋').k), 0, 157, T, 0); assert.deepEqual(g.C[0], ['一样', '走势', '157 位里最像你']);
});

test('正在走的年和月：材料里列出已经过去的月、日；「适合」「留意」点到过去的日子就退回；写得像日子到头也退回', async () => {
  const { goneDate, checkEntry } = await import('../scripts/kline_rules.mjs');
  const { out } = briefOf(J(), { now: NOW });
  const y = out.Y.find((x) => x.状态 === '正在走'), m = out.M[0];
  assert.ok(Array.isArray(y.已经过去的月份)); assert.ok(Array.isArray(m.已经过去的日子)); assert.equal(out.Y.at(-1).已经过去的月份, undefined);
  if (y.这一年里的月份) for (const c of [...y.这一年里的月份.好的候选, ...y.这一年里的月份.费劲的候选]) assert.ok(['已过', '正在走', '往后'].includes(c.状态));
  const Y = { 已经过去的月份: [2, 3, 8, 9, 10, 11] }, M = { 已经过去的日子: ['12/7', '12/9', '12/10'] }, D = { 这十年里已过的年份: [2025] };
  assert.equal(goneDate('Y', '8月、12月别跟上级顶', Y), '8 月'); assert.equal(goneDate('Y', '12月把账清一清', Y), null); assert.equal(goneDate('Y', '双十一大额先缓', Y), '双十一'); assert.equal(goneDate('Y', '明年3月再谈', Y), null);
  assert.equal(goneDate('M', '12月9日、10日前后别顶嘴', M), '12 月 9 日'); assert.equal(goneDate('M', '28日前后别排满', M), null); assert.equal(goneDate('DY', '2025别硬撑', D), '2025 年'); assert.equal(goneDate('DY', '2031签约看细', D), null);
  const last = out.DY.at(-1); if (last.在一辈子几步大运里从低往高排第 == null) assert.ok(Object.keys(last).some((k) => k.startsWith('这一步只画出几年')));
  const set = Object.fromEntries(['八字', '紫微', '西洋', '印占'].map((k) => [k, { 白话: '', 术语: '' }]));
  const e = (结论) => ({ 主线: '往后这一天事情不多', 事: [{ 标签: '家里', 结论, 适合: '', 留意: '', 印证: '', 依据: { 八字: '流日' } }, { 标签: '工作', 结论: '手上的事一件件来', 依据: { 八字: '流日' } }], 各套: set });
  assert.ok(checkEntry('D', e('早点交代，省得后人麻烦'), { 状态: '往后' }).some((h) => h.includes('到头')));
  assert.deepEqual(checkEntry('D', e('别在背后人多的地方说'), { 状态: '往后' }), []);
});

test('取人生K线数据：电脑时区跟请求对不上、或没写时区，先停下来问现在住哪', async () => {
  const { tzToAsk } = await import('../scripts/client.mjs');
  const at = new Date('2026-12-26T00:00:00Z');
  assert.match(tzToAsk('Asia/Shanghai', 'America/Los_Angeles', at), /--tz-asked yes/);
  assert.match(tzToAsk(undefined, 'Asia/Shanghai', at), /--tz-asked yes/);
  assert.equal(tzToAsk('Asia/Shanghai', 'Asia/Shanghai', at), null);
  assert.equal(tzToAsk('Asia/Shanghai', 'Asia/Singapore', at), null);   // 钟点一样
  assert.equal(tzToAsk('Asia/Shanghai', 'UTC', at), null);              // 云端电脑
});

test('材料太长：--out 存成只有自己能读的文件，不覆盖已有的', { skip: process.platform === 'win32' }, async () => {
  const fs = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
  const { writePrivateText } = await import('../scripts/private_files.mjs');
  const { main } = await import('../scripts/kline_brief.mjs');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'xj-brief-')), k = path.join(dir, 'kline.json'), o = path.join(dir, '料-02.json');
  await writePrivateText(k, JSON.stringify(J()));
  await main([k, '--part', '02-years.json', '--out', o]);
  assert.equal((await fs.stat(o)).mode & 0o777, 0o600);
  const p = JSON.parse(await fs.readFile(o, 'utf8')); assert.equal(p.file, '02-years.json'); assert.ok(p.items.length > 5);
  await assert.rejects(main([k, '--part', '02-years.json', '--out', o]));
});
