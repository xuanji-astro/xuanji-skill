// K线日记给分：他随口说，AI 只贴标签，分由固定算法算。日志和盘都是编的。
// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scoreItem, scoreBar, scoreDays, scoreYears } from '../scripts/life_score.mjs';
import { addEntry, addYear, tagEntry, readLog, checkEntry, checkYear } from '../scripts/life_log.mjs';
import { logDays, logYears } from '../scripts/kline_build.mjs';
import { packKline } from '../scripts/kline_pack.mjs';

const T = (日期, 好坏, 大小, more = {}) => ({ 日期, 发生了什么: '编的事', 标签: true, 好坏, 大小, ...more });
const tmp = () => mkdtemp(join(tmpdir(), 'xj-score-'));

test('one event: good sits above 50, bad below, by size; nothing good or bad gives no score', () => {
  assert.deepEqual([['好', '小'], ['好', '中'], ['好', '大'], ['坏', '小'], ['坏', '中'], ['坏', '大']].map(([a, b]) => scoreItem({ 好坏: a, 大小: b })), [58, 66, 78, 42, 34, 22]);
  assert.equal(scoreItem({ 好坏: '', 大小: '' }), null);
});

test('one day: close is the average with one extra 50, high and low are the best and the worst event, open is the last logged close', () => {
  assert.deepEqual(scoreBar([T('', '好', '大'), T('', '坏', '小')], 46), { 开: 46, 高: 78, 低: 42, 收: 56.7, 件: 2 });
  const d = scoreDays([T('2026-12-01', '好', '中'), T('2026-12-04', '坏', '小'), T('2026-12-05', '', '')]);
  assert.deepEqual(d.map((x) => [x.日期, x.开, x.收]), [['2026-12-01', 50, 58], ['2026-12-04', 58, 46], ['2026-12-05', 46, 50]]);   // 12-02、12-03 没记，空着
  assert.equal(scoreDays([{ 日期: '2026-12-01', 发生了什么: '老日志，没贴标签' }]).length, 0);
  assert.equal(scoreDays([T('2026-12-01', '好', '中'), T('2026-12-04', '坏', '小')], { from: '2026-12-03' })[0].开, 58);   // 只看一段，开头也接上一次的收
});

test('labels are checked: a size without good or bad, a good day without a size, an unknown word are all refused', () => {
  for (const t of [{ 好坏: '好' }, { 好坏: '没有', 大小: '大' }, { 大小: '大' }, { 好坏: '很好', 大小: '大' }, { 好坏: '好', 大小: '大', 时段: '半夜' }])
    assert.throws(() => checkEntry({ 日期: '2026-12-01', 发生了什么: '编的事', ...t }), /LOG_ENTRY_INVALID/, JSON.stringify(t));
  assert.equal(checkEntry({ 日期: '2026-12-01', 发生了什么: '编的事' }).标签, undefined);
  for (const y of [{ 短: '七个字太长了呀', 好坏: '好', 大小: '大' }, { 短: '搬店', 好坏: '没有' }, { 短: '', 好坏: '好', 大小: '大' }])
    assert.throws(() => checkYear({ 年: 2018, 发生了什么: '编的事', ...y }), /LOG_ENTRY_INVALID/, JSON.stringify(y));
});

test('he says the label is off: tag changes that one file only, keeps his words, stays private, leaves nothing behind', async () => {
  const d = await tmp(), dir = join(d, '人生日志');
  const id = await addEntry(dir, { 日期: '2026-12-12', 发生了什么: '花赶早送到了', 好坏: '好', 大小: '大', 时段: '早上' });
  await tagEntry(dir, id, { 好坏: '好', 大小: '中' });
  const e = (await readLog(dir)).entries[0];
  assert.deepEqual([e.发生了什么, e.好坏, e.大小, e.时段], ['花赶早送到了', '好', '中', '早上']);
  assert.deepEqual(await readdir(dir), [id + '.json']);
  if (process.platform !== 'win32') assert.equal((await stat(join(dir, id + '.json'))).mode & 0o777, 0o600);
  await assert.rejects(tagEntry(dir, id, { 好坏: '好', 大小: '巨大' }), /LOG_ENTRY_INVALID/);
  assert.equal((await readLog(dir)).entries[0].大小, '中');
});

test('years he talked about become one point per year with his own short words, and reach the page only when he logged some', async () => {
  const d = await tmp(), dir = join(d, '人生日志');
  await addYear(dir, { 年: 2018, 发生了什么: '头一年亏了不少', 短: '头一年亏', 好坏: '坏', 大小: '大' });
  await addEntry(dir, { 日期: '2026-12-12', 发生了什么: '花赶早送到了', 好坏: '好', 大小: '大' });
  const L = await readLog(dir), Y = logYears(L), D = logDays(L);
  assert.deepEqual(Y, [{ 年: 2018, 收: 36, 短: '头一年亏', 说: ['头一年亏了不少'] }]);
  assert.deepEqual(Object.values(D).map((x) => [x.分, x.大]), [[[50, 78, 50, 64], 1]]);
  assert.equal(Object.values(logDays({ entries: [T('2026-12-13', '好', '中')] }))[0].大, undefined);   // 金点只给有大事的那天
  assert.equal(L.entries.length, 1);   // 按年说的不混进每天
  const src = JSON.parse(readFileSync(new URL('./fixtures/kline_life_slice.json', import.meta.url), 'utf8'));
  const cfg = { title: 't', symbol: 's', foot: 'f', lockFine: false, lockSec: false };
  assert.match(packKline(src, { ...cfg, log: D, logY: Y }).html, /"LOGY":\[\{"年":2018/);
  assert.doesNotMatch(packKline(src, cfg).html, /"LOGY":/);
  assert.equal(logYears({ years: [] }), null);
  assert.equal(scoreYears([{ 年: 2018, 发生了什么: 'x', 短: 'x', 好坏: '好', 大小: '大' }, { 年: 2018, 发生了什么: 'y', 短: 'y', 好坏: '坏', 大小: '大' }])[0].收, 50);
});
