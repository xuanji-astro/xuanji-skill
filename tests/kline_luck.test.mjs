// 人生K线 · 手气查询（交易对账用）：给时间点回当天、两小时、几分钟的手气档；没校准不给几分钟那几档；时区换算；命令行
// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { luckAt, parseTime } from '../scripts/kline_luck.mjs';
import { packKline } from '../scripts/kline_pack.mjs';
import { pageContext } from '../scripts/kline_vm.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const J0 = JSON.parse(readFileSync(join(HERE, 'fixtures/kline_fict.json'), 'utf8'));   // 编的盘（虚构）裁短的回包
const NOW = Date.UTC(2026, 11, 3, 4, 0, 0) / 1000;
const TIERS = ['在线', '来得快去得快', '容易拿不住', '平平'];
const isTier = (x) => x && TIERS.includes(x.档) && Array.isArray(x.说到) && Array.isArray(x.原因);

test('day and double-hour tiers; minute tiers locked without calibration', () => {
  const [r] = luckAt(J0, ['2026-12-03 09:07'], { now: NOW });
  assert.equal(r.当地, '2026-12-03 09:07');
  assert.ok(isTier(r.日) && isTier(r.两小时));
  for (const k of ['十五分钟', '五分钟', '一分钟']) assert.equal(r[k], '未校准');
  for (const x of [r.日, r.两小时]) for (const w of x.原因) assert.match(w, /^(八字|紫微|西洋|印占)：/);
});

test('calibrated to the minute unlocks the 15-, 5- and 1-minute tiers', () => {
  const [r] = luckAt(J0, ['2026-12-03 09:07'], { calibrated: 'minute', now: NOW });
  for (const k of ['十五分钟', '五分钟', '一分钟']) assert.ok(isTier(r[k]), k);
});

test('same tiers as the page itself (luckOf on the same bars)', () => {
  const [r] = luckAt(J0, ['2026-12-03 09:07'], { now: NOW });
  const { DATA } = packKline(J0, { edge: true, luck: {}, lockFine: true, lockSec: true });
  const t = Date.UTC(2026, 11, 3, 9, 7) / 1000;
  const page = JSON.parse(pageContext(DATA, { now: NOW }).run(`JSON.stringify([luckOf(B.D.find(x=>x.dn===Math.floor(${t}/DAY))).s, luckOf(B.H.find(x=>x.t<=${t}&&${t}<x.t+7200)).s])`));
  const NAME = { 在线: '在线', 来去: '来得快去得快', 漏: '容易拿不住', 平: '平平' };
  assert.deepEqual([r.日.档, r.两小时.档], page.map((s) => NAME[s]));
});

test('time zones: offsets as given, naive times in --tz, local clock of where the person lives', () => {
  const [a] = luckAt(J0, ['2026-12-03T01:05:00Z'], { now: NOW });
  assert.equal(a.当地, '2026-12-03 09:05');
  const [b] = luckAt(J0, ['2026-12-02 17:05'], { tz: 'America/Los_Angeles', now: NOW });   // 洛杉矶 12-02 17:05 ＝ 上海 12-03 09:05
  assert.equal(b.当地, '2026-12-03 09:05');
  assert.deepEqual(b.两小时, a.两小时);
  assert.equal(parseTime('2026-12-03T09:05:00+08:00', 'UTC'), Date.UTC(2026, 11, 3, 1, 5));
  assert.equal(parseTime('2026-12-03 09:05', 'Asia/Shanghai'), Date.UTC(2026, 11, 3, 1, 5));
});

test('bad input: TIME_INVALID, REPORT_CONFIG_INVALID, KLINE_INVALID; outside the data gives null, not a guess', () => {
  assert.throws(() => luckAt(J0, ['2026-13-01 10:00']), /TIME_INVALID/);
  assert.throws(() => luckAt(J0, ['yesterday']), /TIME_INVALID/);
  assert.throws(() => luckAt(J0, ['2026-12-03 09:07'], { calibrated: 'hour' }), /REPORT_CONFIG_INVALID/);
  assert.throws(() => luckAt(J0, ['2026-12-03 09:07'], { tz: 'Mars/Olympus' }), /REPORT_CONFIG_INVALID/);
  assert.throws(() => luckAt({ schema: 'x' }, ['2026-12-03 09:07']), /KLINE_INVALID/);
  const [r] = luckAt(J0, ['2001-01-01 10:00'], { now: NOW });   // 裁短的回包里没有这一天
  assert.equal(r.日, null);
  assert.equal(r.两小时, null);
});

test('CLI prints one JSON line per time and fixed error codes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kl-luck-'));
  try {
    const f = join(dir, 'kline.json');
    writeFileSync(f, JSON.stringify(J0));
    const out = execFileSync(process.execPath, [join(HERE, '../scripts/kline_luck.mjs'), '--kline', f, '2026-12-03 09:07', '2026-12-03T01:05:00Z'], { encoding: 'utf8' }).trim().split('\n');
    assert.equal(out.length, 2);
    assert.ok(out.every((l) => isTier(JSON.parse(l).日)));
    writeFileSync(join(dir, 'bad.json'), '{');
    let err = null;
    try { execFileSync(process.execPath, [join(HERE, '../scripts/kline_luck.mjs'), '--kline', join(dir, 'bad.json'), '2026-12-03 09:07'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { err = e; }
    assert.ok(err && err.status === 2 && /KLINE_INVALID/.test(err.stderr));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
