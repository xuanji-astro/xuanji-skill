// 人生K线客户端（12-03 接口先回任务号）：交、等（报进度）、取；没时辰直接回；繁忙、输入错、任务丢了、等太久
// Copyright 2026 杭州强势播传文化影视传媒有限公司
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callKline, KLINE_ORIGIN as ORIGIN } from '../scripts/client.mjs';

const IN = { date: '1996-05-20', time: '10:30:15', time_precision: 'second', city: '杭州', gender: 'female', time_source: 'birth_certificate', tz: 'Asia/Shanghai', now_place: { lat: 30.25, lon: 120.15 } };
const JOB = 'ab'.repeat(16);
const OK = { schema: 'xuanji.kline/0.2', status: 'ok', kline: { rows: [] }, fine: { bars: {} } };
const res = (st, obj) => new Response(obj == null ? '' : JSON.stringify(obj), { status: st, headers: { 'Content-Type': 'application/json' } });
// 照剧本回：每条 [路径, 状态码, 回包]；记下每次请求
function mock(script) {
  const calls = [];
  const f = async (url, o) => {
    calls.push({ url, method: o.method, body: o.body ? JSON.parse(o.body) : null, redirect: o.redirect });
    const step = script.shift(); if (!step) throw new Error('剧本用完了：' + url);
    assert.equal(url, ORIGIN + step[0], '第 ' + calls.length + ' 次请求的路径');
    return res(step[1], step[2]);
  };
  return { f, calls };
}
const fast = { sleep: async () => {}, now: () => 0 };

test('交上去拿号，排队→在算→算好，取回整份；进度报出去；只用 POST、不跟跳转、问进度只带任务号', async () => {
  const { f, calls } = mock([
    ['/v1/kline', 202, { schema: 'xuanji.job/0.1', job: JOB, status: 'queued', ahead: 1, eta_sec: 180, retry_after: 5 }],
    ['/v1/kline/status', 200, { schema: 'xuanji.job/0.1', job: JOB, status: 'running', ahead: 0, eta_sec: 60, retry_after: 5 }],
    ['/v1/kline/status', 200, { schema: 'xuanji.job/0.1', job: JOB, status: 'ready' }],
    ['/v1/kline/result', 200, OK],
  ]);
  const seen = [], slept = [];
  const d = await callKline(IN, { fetchImpl: f, onProgress: (p) => seen.push(p), sleep: async (ms) => slept.push(ms), now: () => 0 });
  assert.equal(d.status, 'ok');
  assert.deepEqual(seen, [{ status: 'queued', ahead: 1, eta_sec: 180 }, { status: 'running', ahead: 0, eta_sec: 60 }]);
  assert.deepEqual(slept, [5000, 5000]);
  assert.deepEqual(calls[0].body, IN);
  assert.ok(calls.every((c) => c.method === 'POST' && c.redirect === 'error' && !c.url.includes('?')));
  assert.deepEqual(calls.slice(1).map((c) => c.body), [{ job: JOB }, { job: JOB }, { job: JOB }]);
});

test('没有出生时间：接口直接回 time_unknown，不排队', async () => {
  const { f } = mock([['/v1/kline', 200, { schema: 'xuanji.kline/0.2', status: 'time_unknown' }]]);
  assert.equal((await callKline({ ...IN, time: null, time_precision: undefined }, { fetchImpl: f, ...fast })).status, 'time_unknown');
});

test('交的时候：繁忙 API_UNAVAILABLE、太勤 RATE_LIMITED、输入错 API_REJECTED、回包不像任务号 RESPONSE_INVALID', async () => {
  for (const [st, body, code] of [[503, { error: { code: 'BUSY' } }, 'API_UNAVAILABLE'], [429, null, 'RATE_LIMITED'], [400, { error: { code: 'TIME_INVALID' } }, 'API_REJECTED'], [404, { error: { code: 'NOT_FOUND' } }, 'API_UNAVAILABLE'], [202, { schema: 'xuanji.job/0.1', job: 'x' }, 'RESPONSE_INVALID']]) {
    const { f } = mock([['/v1/kline', st, body]]);
    await assert.rejects(callKline(IN, { fetchImpl: f, ...fast }), (e) => e.code === code, String(st));
  }
});

test('算失败：输入错 API_REJECTED，算超时、进程挂了 API_UNAVAILABLE', async () => {
  for (const [c, code] of [['CITY_NOT_FOUND', 'API_REJECTED'], ['COMPUTE_TIMEOUT', 'API_UNAVAILABLE'], ['UNAVAILABLE', 'API_UNAVAILABLE']]) {
    const { f } = mock([['/v1/kline', 202, { schema: 'xuanji.job/0.1', job: JOB, status: 'queued', retry_after: 5 }], ['/v1/kline/status', 200, { job: JOB, status: 'failed', error: { code: c } }]]);
    await assert.rejects(callKline(IN, { fetchImpl: f, ...fast }), (e) => e.code === code, c);
  }
});

test('服务器重启任务丢了：同一份重交一次接着等；又丢就停（KLINE_JOB_LOST）', async () => {
  const J2 = 'cd'.repeat(16);
  const { f } = mock([
    ['/v1/kline', 202, { schema: 'xuanji.job/0.1', job: JOB, status: 'queued', retry_after: 5 }],
    ['/v1/kline/status', 404, { error: { code: 'JOB_NOT_FOUND' } }],
    ['/v1/kline', 202, { schema: 'xuanji.job/0.1', job: J2, status: 'queued', retry_after: 5 }],
    ['/v1/kline/status', 200, { job: J2, status: 'ready' }],
    ['/v1/kline/result', 200, OK],
  ]);
  assert.equal((await callKline(IN, { fetchImpl: f, ...fast })).status, 'ok');
  const g = mock([['/v1/kline', 202, { schema: 'xuanji.job/0.1', job: JOB, status: 'queued', retry_after: 5 }], ['/v1/kline/status', 404, {}], ['/v1/kline', 202, { schema: 'xuanji.job/0.1', job: J2, status: 'queued', retry_after: 5 }], ['/v1/kline/status', 404, {}]]);
  await assert.rejects(callKline(IN, { fetchImpl: g.f, ...fast }), (e) => e.code === 'KLINE_JOB_LOST');
});

test('问进度一时 503／429 接着等；等满 waitMin 分钟还没好回 KLINE_STILL_RUNNING', async () => {
  let t = 0;
  const { f } = mock([
    ['/v1/kline', 202, { schema: 'xuanji.job/0.1', job: JOB, status: 'queued', retry_after: 5 }],
    ['/v1/kline/status', 503, null],
    ['/v1/kline/status', 200, { job: JOB, status: 'running', eta_sec: 30, retry_after: 5 }],
  ]);
  await assert.rejects(callKline(IN, { fetchImpl: f, waitMin: 1, sleep: async () => { t += 40e3; }, now: () => t }), (e) => e.code === 'KLINE_STILL_RUNNING');
});

test('参数：waitMin 只能 1～30', async () => {
  await assert.rejects(callKline(IN, { waitMin: 31 }), (e) => e.code === 'CONFIG_INVALID');
});

test('人生K线：不满 14 岁的先不画，一个字都不发出去；满 14 岁那天起照画', async () => {
  let sent = 0; const fetchImpl = async () => { sent++; throw new Error('no'); };
  const at = (s) => () => new Date(s).getTime(), kid = { date: '2012-12-27', time: '08:30', city: '杭州', gender: 'female', time_source: 'birth_certificate', tz: 'Asia/Shanghai' };
  await assert.rejects(callKline(kid, { fetchImpl, today: at('2026-12-26T12:00:00') }), (e) => e.code === 'CHILD_UNDER_14');
  assert.equal(sent, 0, '没满 14 岁就不许联网');
  await assert.rejects(callKline(kid, { fetchImpl, today: at('2026-12-27T12:00:00') }), (e) => e.code === 'NETWORK_UNAVAILABLE');
  assert.equal(sent, 1);
});
