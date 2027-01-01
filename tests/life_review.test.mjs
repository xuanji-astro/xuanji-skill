// 人生复盘：人生日志（一件事一个私有小文件、「这段别记」删得干净）、对人生K线的天气、四个格子、K 线挑的那几天、往后、提示词、网页、复盘查规矩。
// 盘和日志都是虚构的（kline_fict.json、life/log_sample.json）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, stat, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addEntry, addRule, addCheck, addReminder, readLog, removeItem, checkEntry, markSeen } from '../scripts/life_log.mjs';
import { lifeReview, dayLines } from '../scripts/life_review.mjs';
import { lifeBriefOf } from '../scripts/life_brief.mjs';
import { lifePageOf } from '../scripts/life_page.mjs';
import { checkLifeConclusions } from '../scripts/life_rules.mjs';

const J = JSON.parse(readFileSync(new URL('./fixtures/kline_fict.json', import.meta.url), 'utf8'));
const LOG = JSON.parse(readFileSync(new URL('./fixtures/life/log_sample.json', import.meta.url), 'utf8'));
const NOW = Date.UTC(2026, 11, 5, 4) / 1000;
const R = lifeReview(J, LOG, { from: '2026-11-01', to: '2026-11-30', now: NOW });

test('the life log keeps one private file per entry, lists them back, and "don\'t keep this" really deletes the file', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'xj-life-')), '人生日志');
  const id = await addEntry(dir, { 日期: '2026-12-02', 发生了什么: '亏完又开了一笔大的', 方面: '钱', 来源: '他说的' }, { now: new Date('2026-12-02T13:40:00Z') });
  const rid = await addRule(dir, '受挫以后三天内不做大决定');
  const files = await readdir(dir);
  assert.equal(files.length, 2);
  for (const f of files) assert.equal((await stat(join(dir, f))).mode & 0o777, 0o600, '只给本人读写');
  let L = await readLog(dir);
  assert.deepEqual(L.entries.map((e) => [e.id, e.日期, e.发生了什么, e.方面]), [[id, '2026-12-02', '亏完又开了一笔大的', '钱']]);
  assert.deepEqual(L.rules.map((r) => r.规矩), ['受挫以后三天内不做大决定']);
  // 不是本人私有的文件不读，只数个数
  await writeFile(join(dir, '事_2026-12-03_100000_zzzz.json'), JSON.stringify({ schema: 'xuanji.life_log/0.1', 类: '事', 日期: '2026-12-03', 发生了什么: '别人放进来的', 来源: '他说的' }));
  await chmod(join(dir, '事_2026-12-03_100000_zzzz.json'), 0o644);
  L = await readLog(dir);
  assert.equal(L.entries.length, 1); assert.equal(L.skipped, 1);
  await removeItem(dir, id);
  assert.ok(!(await readdir(dir)).includes(id + '.json'), '删掉的那件不留底');
  assert.equal((await readLog(dir)).entries.length, 0);
  await assert.rejects(removeItem(dir, '../规矩_x'), /LOG_ID_INVALID/);
  await assert.rejects(removeItem(dir, '事_2026-12-09_000000_none'), /LOG_ID_INVALID/);
  assert.ok(rid.startsWith('规矩_'));
});

test('bad entries are refused: impossible date, unknown area, unknown kept value, empty or over-long text', () => {
  for (const e of [{ 日期: '2026-02-30', 发生了什么: 'x' }, { 日期: '2026-12-01', 发生了什么: 'x', 方面: '运气' }, { 日期: '2026-12-01', 发生了什么: 'x', 照没照: '算是吧' }, { 日期: '2026-12-01', 发生了什么: '  ' }, { 日期: '2026-12-01', 发生了什么: '长'.repeat(301) }])
    assert.throws(() => checkEntry(e), /LOG_ENTRY_INVALID/);
  assert.equal(checkEntry({ 日期: '2026-12-01', 发生了什么: ' 吵了\n一架 ' }).发生了什么, '吵了 一架');
});

test('weather follows the K-line page: above the 50 line is tailwind, below is headwind; rising or falling is close against open', () => {
  assert.equal(R.粒度, '日');
  assert.equal(R.天气.length, 30);
  for (const b of R.天气) { assert.equal(b.天气, b.收 >= 50 ? '顺风' : '逆风'); assert.equal(b.走向, b.收 >= b.开 ? '回升' : '回落'); }
  assert.deepEqual(R.天气.filter((b) => b.记了).map((b) => b.起), ['2026-11-03', '2026-11-09', '2026-11-10', '2026-11-17', '2026-11-22', '2026-11-26']);
  assert.deepEqual(R.记录, { 天数: 30, 记了几天: 6, 有日柱的天数: 30, 逆风天数: R.天气.filter((b) => b.天气 === '逆风').length, 逆风天记了几天: R.逐件.filter((x) => x.天气.天气 === '逆风').length });
});

test('four boxes come from the day\'s weather and his own "kept my rule or not"; "can\'t say" is left out, never forced', () => {
  for (const x of R.逐件) {
    if (!x.照没照 || x.照没照 === '说不上') assert.equal(x.格子, '没分');
    else assert.equal(x.格子, `${x.天气.天气}里${x.照没照}自己的规矩`);
  }
  const n = Object.values(R.格子).reduce((s, v) => s + v.length, 0);
  assert.equal(n, R.逐件.length);
  assert.deepEqual(R.格子.没分, ['事_2026-11-22_120000_a005']);
  assert.equal(R.规律.记下的决定.共, 5);
  // 每件带上那天盘上同一方面的说法
  const fight = R.逐件.find((x) => x.日期 === '2026-11-09');
  assert.ok(fight.那天盘上这方面说.length && fight.那天盘上这方面说.every((i) => i.方面 === '人际'));
});

test('the K-line picks up to three past days he did not log (biggest drop, deepest headwind, turn), each with what the chart said', () => {
  const logged = new Set(LOG.entries.map((e) => e.日期));
  assert.ok(R.该问的几天.length >= 1 && R.该问的几天.length <= 3);
  for (const p of R.该问的几天) {
    assert.ok(!logged.has(p.日期), '记了的那天不再问');
    assert.ok(p.日期 >= '2026-11-01' && p.日期 <= '2026-11-30');
    assert.ok(p.盘上说.length >= 1 && p.盘上说.length <= 2);
  }
  assert.equal(new Set(R.该问的几天.map((p) => p.日期)).size, R.该问的几天.length, '同一天不挑两次');
  assert.equal(R.该问的几天[0].为什么挑, '这段时间回落最多的一天');
});

test('looking ahead starts after today: the next two weeks of day bars and the next two months', () => {
  assert.equal(R.期间.今天, '2026-12-05');
  assert.ok(R.往后.两周.天数 > 0 && R.往后.两周.天数 <= 14);
  assert.ok(R.往后.两周.最好走.日期 > '2026-12-05' && R.往后.两周.最难走.日期 > '2026-12-05');
  assert.equal(R.往后.月.length, 2);
  for (const m of R.往后.月) assert.ok(m.天气.起 > '2026-12-05', '正在走的这个月不算往后');
});

test('the brief keeps his rules and words, and the page renders with or without the AI conclusions', () => {
  const B = lifeBriefOf(R);
  assert.match(B, /受挫以后三天内不做大决定/);
  assert.match(B, /跟合伙人为分成吵了一架/);
  assert.match(B, /已经过去的只写判断和印证，不给建议/);
  const H0 = lifePageOf(R);
  assert.match(H0, /K线日记/); assert.match(H0, /K 线挑的那几天/); assert.match(H0, /内容由 AI 生成/);
  const H1 = lifePageOf(R, { conclusions: ['第一段【天气】在这里', '二【自己】', '三', '四', '五', '六'] });
  assert.match(H1, /<h1>天气<\/h1>/, '第一段括起来的几个字放大'); assert.match(H1, /第一段天气在这里/);
  assert.match(lifePageOf(R, { conclusions: ['【几乎都逆风】，你还是走完了', '二', '三', '四', '五', '六'] }), /<h1>几乎都逆风<\/h1><p class="say">你还是走完了<\/p>/, '放大过的几个字下面不再说一遍'); assert.match(H1, /<b>自己<\/b>/);
  assert.match(H1, /--logo:url\(data:image\/png/, '商标从人生K线网页里取，只有一份');
  assert.throws(() => lifePageOf({ schema: 'x' }), /REVIEW_INVALID/);
});

test('the AI-written review is checked: six paragraphs, no good-or-bad-luck words, no "so accurate", no single-character words', () => {
  const ok = ['这个月几乎天天逆风，【照了规矩的三件】都在逆风里。', '十一月九日那件落在逆风天。', '逆风里照了规矩三件，没照两件。', '你记下的五个决定都落在逆风天，可以定一条：受挫以后三天内不做大决定。', '接下来两周顺风两天，十二月十四日最难走，签字别太匆忙。', '记了六天，还不够下结论，十一月十五日可以补一句。'];
  assert.deepEqual(checkLifeConclusions(ok), []);
  const bad = checkLifeConclusions(['今天大凶。', '算得很准。', '一定会好起来。', '二', '三']);
  assert.ok(bad.some((h) => /要正好 6 段/.test(h)));
  assert.ok(bad.some((h) => /「凶」/.test(h)) && bad.some((h) => /很准/.test(h)) && bad.some((h) => /一定会/.test(h)));
});

test('a span of days ("these few days") can be logged: weather is read across those day bars and those days are not asked about again', () => {
  assert.equal(checkEntry({ 日期: '2026-11-24', 止: '2026-11-27', 发生了什么: '这几天一直在跟人别扭' }).止, '2026-11-27');
  assert.equal(checkEntry({ 日期: '2026-11-24', 止: '2026-11-24', 发生了什么: 'x' }).止, '', '起止同一天就是一天');
  assert.throws(() => checkEntry({ 日期: '2026-11-24', 止: '2026-11-20', 发生了什么: 'x' }), /LOG_ENTRY_INVALID/);
  assert.throws(() => checkEntry({ 日期: '2026-11-01', 止: '2026-12-15', 发生了什么: 'x' }), /LOG_ENTRY_INVALID/);
  const log = { entries: [...LOG.entries, { id: '事_2026-11-12_200000_span', 日期: '2026-11-12', 止: '2026-11-15', 发生了什么: '这几天一直在跟人别扭', 我的决定: '不在明面上起冲突', 照没照: '', 方面: '人际', 来源: '他说的' }], rules: LOG.rules };
  const R2 = lifeReview(J, log, { from: '2026-11-01', to: '2026-11-30', now: NOW });
  const x = R2.逐件.find((e) => e.id === '事_2026-11-12_200000_span');
  assert.equal(x.止, '2026-11-15'); assert.equal(x.天气.粒度, '几天'); assert.equal(x.天气.天数, 4);
  const days = R2.天气.filter((b) => b.起 >= '2026-11-12' && b.起 <= '2026-11-15');
  assert.equal(x.天气.收, Math.round(days.reduce((s, b) => s + b.收, 0) / 4 * 10) / 10);
  assert.ok(days.every((b) => b.记了));
  for (const p of R2.该问的几天) assert.ok(p.日期 < '2026-11-12' || p.日期 > '2026-11-15', '说过「这几天」的那几天不再挑来问');
});

test('every day: he tells his day first, then today\'s chart lines (picked by a fixed rule) are asked "like or not", and his answers are kept and tallied', async () => {
  const a = dayLines(J, '2026-11-09', { now: NOW }), b = dayLines(J, '2026-11-09', { now: NOW });
  assert.deepEqual(a, b, '同一天挑出来的句子每次都一样，不照他说的事去挑');
  assert.ok(a.盘上说.length >= 1 && a.盘上说.length <= 3);
  assert.equal(new Set(a.盘上说.map((x) => x.方面)).size, a.盘上说.length, '每个方面一句');
  for (const x of a.盘上说) { assert.doesNotMatch(x.白话, /宫的事|管/); assert.doesNotMatch(x.白话, /^[^：]{2,14}：/, '去掉了冒号前的术语头'); }
  assert.throws(() => dayLines(J, '2031-01-01', { now: NOW }), /DAY_NOT_IN_KLINE/);
  const dir = join(await mkdtemp(join(tmpdir(), 'xj-life-')), '人生日志');
  await addCheck(dir, { 日期: '2026-11-09', 盘上说: a.盘上说[0].白话, 套: a.盘上说[0].套, 方面: a.盘上说[0].方面, 他说: '像' });
  await addCheck(dir, { 日期: '2026-11-09', 盘上说: '另一句', 套: '西洋', 他说: '不像' });
  await assert.rejects(addCheck(dir, { 日期: '2026-11-09', 盘上说: 'x', 他说: '挺准' }), /LOG_ENTRY_INVALID/);
  const L = await readLog(dir);
  assert.equal(L.checks.length, 2);
  const R3 = lifeReview(J, { entries: LOG.entries, rules: LOG.rules, checks: L.checks }, { from: '2026-11-01', to: '2026-11-30', now: NOW });
  assert.equal(R3.对过.共, 2); assert.equal(R3.对过.像, 1); assert.equal(R3.对过.不像, 1);
  assert.match(lifePageOf(R3), /盘上哪几方面跟你最贴/);
  assert.doesNotMatch(lifePageOf(R), /盘上哪几方面跟你最贴/, '没对过就不出这一块');
});

test('the daily reminder is a calendar file he double-clicks into his own calendar; it is never overwritten', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'xj-life-')), '人生日志');
  const p = await addReminder(dir, { time: '21:00', every: 'day' });
  const t = readFileSync(p, 'utf8');
  assert.match(t, /BEGIN:VCALENDAR/); assert.match(t, /RRULE:FREQ=DAILY/); assert.match(t, /T210000/);
  assert.ok(t.split('\r\n').every((l) => Buffer.byteLength(l) <= 75), '日历文件一行不超过 75 个字节');
  assert.equal((await stat(p)).mode & 0o777, 0o600);
  await assert.rejects(addReminder(dir, { time: '21:00', every: 'day' }), /OUTPUT_EXISTS/);
  await assert.rejects(addReminder(dir, { time: '25:00', every: 'day' }), /REPORT_CONFIG_INVALID/);
});

// 12-08 K线日记样张查出的三处（修前这三条都挂）
test('a line given on either of the two days before is not given again (picked from the chart alone, same answer every time)', () => {
  const days = []; for (let d = 1; d <= 30; d++) days.push(`2026-11-${String(d).padStart(2, '0')}`);
  const got = days.map((d) => { try { return dayLines(J, d, { now: NOW }); } catch { return null; } });
  let n = 0;
  got.forEach((g, i) => {
    if (!g) return;
    const before = [got[i - 1], got[i - 2]].filter(Boolean).flatMap((x) => x.盘上说.map((y) => y.白话));
    for (const x of g.盘上说) { n++; assert.ok(!before.includes(x.白话), `${g.日期} 又给了前两天给过的「${x.白话}」`); }
    assert.ok(g.盘上说.length >= 1);
  });
  assert.ok(n > 20, '这一个月真挑出了句子');
  assert.deepEqual(dayLines(J, '2026-11-20', { now: NOW }), dayLines(J, '2026-11-20', { now: NOW }), '同一天每次都一样');
});

test('the page takes his AI\'s text from stdin, or from a file it wrote with loose permissions (the program tightens them), and still checks it', async () => {
  const { spawnSync } = await import('node:child_process');
  const dir = await mkdtemp(join(tmpdir(), 'xj-life-'));
  const rv = join(dir, 'life_review.json'); await writeFile(rv, JSON.stringify(R)); await chmod(rv, 0o600);
  const { fileURLToPath } = await import('node:url'); const page = fileURLToPath(new URL('../scripts/life_page.mjs', import.meta.url));
  const six = ['一句话说这段。', '天气和你自己。', '你的规律。', '破局这一步。', '下一段怎么过。', '这段你调了什么。'].join('\n\n');
  const run = (args, input) => spawnSync(process.execPath, [page, '--review', rv, ...args], { input, encoding: 'utf8' });
  let r = run(['--conclusions', '-', '--out', join(dir, 'a.html')], six);
  assert.equal(r.status, 0, r.stderr); assert.match(readFileSync(join(dir, 'a.html'), 'utf8'), /破局这一步/);
  const txt = join(dir, '复盘.txt'); await writeFile(txt, six); await chmod(txt, 0o644);
  r = run(['--conclusions', txt, '--out', join(dir, 'b.html')]);
  assert.equal(r.status, 0, r.stderr); assert.equal((await stat(txt)).mode & 0o777, 0o600, '收成只有他能读');
  r = run(['--conclusions', '-', '--out', join(dir, 'c.html')], six.replace('你的规律。', '你的规律：命宫管钱。'));
  assert.equal(r.status, 2); assert.match(r.stderr, /RULE 第 3 段「宫管」/); assert.match(r.stderr, /REPORT_RULES_FAILED/);
  await assert.rejects(stat(join(dir, 'c.html')), '撞了规矩什么都不出');
});

test('only the line he was shown the night before counts as seen, not the whole day', async () => {
  const dir = join(await mkdtemp(join(tmpdir(), 'xj-life-')), '人生日志');
  const a = dayLines(J, '2026-11-10', { now: NOW });
  assert.ok(a.盘上说.length >= 2);
  await markSeen(dir, '2026-11-10', { said: a.盘上说[0].白话 });
  assert.equal(await markSeen(dir, '2026-11-10', { said: a.盘上说[0].白话 }), null, '同一句不重记');
  for (const x of a.盘上说) await addCheck(dir, { 日期: '2026-11-10', 盘上说: x.白话, 套: x.套, 方面: x.方面, 他说: '半像' });
  const L = await readLog(dir);
  assert.deepEqual(L.checks.map((c) => c.看过).sort(), [true, ...a.盘上说.slice(1).map(() => false)].sort(), '只有给他看过的那一句算看过');
  const R4 = lifeReview(J, { entries: LOG.entries, rules: LOG.rules, checks: L.checks }, { from: '2026-11-01', to: '2026-11-30', now: NOW });
  assert.equal(R4.看过.看过, 1);
});

test('his own words like 砍价砍得凶 are not taken for 吉凶; 大凶 still is', () => {
  const six = (p3) => ['一句话说这段。', '天气和你自己。', p3, '破局这一步。', '下一段怎么过。', '这段你调了什么。'];
  assert.deepEqual(checkLifeConclusions(six('客人砍价砍得凶，你没接招。')).filter((h) => h.includes('凶')), []);
  assert.deepEqual(checkLifeConclusions(six('两个人吵得很凶。')).filter((h) => h.includes('凶')), []);
  assert.ok(checkLifeConclusions(six('这天大凶。')).some((h) => h.includes('「凶」')));
});

test('dates written as 2026-12-16 are checked too, not only 12月16日', () => {
  const day = R.逐件[0].日期, six = (p4) => ['一句话说这段。', '天气和你自己。', '你的规律。', p4, '下一段怎么过。', '这段你调了什么。'];
  assert.ok(checkLifeConclusions(six('破局放在 2027-06-01 这一天。'), R).some((h) => h.includes('2027-06-01')));
  assert.deepEqual(checkLifeConclusions(six(`接着 ${day} 那天的事往下做。`), R).filter((h) => h.includes(day)), []);
});

test('复盘页不许丢块：每天的盘上那天、逆风几天、最贴几句像、四个格子、决定都在（换排版时丢过一次）', () => {
  const X = JSON.parse(JSON.stringify(R)); const a = X.逐件.find((x) => x.天气 && x.那天盘上这方面说.length); assert.ok(a, '样本里要有一件带盘上原句的');
  a.我的决定 = '先不答应'; a.照没照 = '照了'; X.格子.逆风里照了自己的规矩 = [a.id]; X.贴不贴 = [{ 方面: '钱', 共: 3, 像: 2, 半像: 1, 不像: 0, 贴: 83 }]; X.对过 = { ...X.对过, 共: 3 };
  const h = lifePageOf(X);
  for (const t of ['盘上那天：', '你的决定：先不答应', '像 2　半像 1　不像 0', '逆风里照了', '天里逆风']) assert.ok(h.includes(t), t);
});
