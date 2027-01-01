#!/usr/bin/env node
// 人生复盘 · 人生日志：一件事一个小文件，放在他这次授权的目录里的「人生日志」文件夹，只新建、只给本人读写。
// 记一笔：AI 先把要记的那一句原样给他看，他说「记」才写；「这段别记」就删掉那一个文件，删得干净，不留底。
// 他自己定的规矩也一条一个文件，跟交易对账一样，我们不给默认值。
// 用法：
//   node life_log.mjs add --dir 人生日志 --date 2026-12-05 [--until 2026-12-08] --what "……" [--decision "……"] [--kept 照了|没照|说不上] [--area 事业] [--source 他说的|AI整理|交易对账]
//   （过了三四天，人常常说不出哪天做了什么，只记得「这几天」。--until 记一段日子，最长 31 天）
//   贴标签（12-25）：add 后面带 [--feel 好|坏|没有] [--size 小|中|大] [--when 早上|下午|晚上|一整天]，分由 life_score.mjs 算；记偏了用 tag 改
//   node life_log.mjs tag --dir 人生日志 --id 事_… --feel 好|坏|没有 [--size 小|中|大] [--when 晚上]
//   node life_log.mjs year --dir 人生日志 --year 2018 --what "头一年亏了不少" --short 头一年亏 --feel 坏 --size 大   （他说起以前的哪一年）
//   node life_log.mjs rule --dir 人生日志 --text "受挫以后三天内不做大决定"
//   node life_log.mjs list --dir 人生日志 [--from 2026-11-01] [--to 2026-11-30]
//   node life_log.mjs remove --dir 人生日志 --id 事_2026-12-05_214001_a1b2
//   node life_log.mjs check --dir 人生日志 --date 2026-12-05 --said "盘上那句原话" [--sys 八字] [--area 人际] --verdict 像|半像|不像
//   node life_log.mjs remind --dir 人生日志 [--time 21:00] [--every day|week|month]
// 每天跟自己的 AI 说两句，一天一天攒起来：
//   check 记他对盘上那句话说像不像（当天说完当天对，过了三四天就记不清了）；remind 出一个日历文件，每天到点提醒他跟 AI 说两句。
// SPDX-License-Identifier: Apache-2.0
import { mkdir, lstat, readdir, rename, unlink } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { assertPrivateFile, readPrivateJSON, writePrivateText } from './private_files.mjs';
import { FEEL, SIZE, WHEN } from './life_score.mjs';

// 方面跟人生K线每根柱子上的说法同一套，记下的事能对上那天盘上同一方面说了什么
export const AREAS = ['事业', '钱', '感情', '人际', '家', '身体', '心情', '学习', '出行', '表达', '其他'];
export const KEPT = ['照了', '没照', '说不上'];
export const SOURCES = ['他说的', 'AI整理', '交易对账'];
export const LOG_SCHEMA = 'xuanji.life_log/0.1';
export const VERDICTS = ['像', '半像', '不像'];
const ID = /^(事|年|规矩|对|预|看)_[0-9A-Za-z_-]{6,60}$/, MAXN = 5000, LIM = { what: 300, decision: 300, rule: 120 };

export const isDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
const len = (s) => [...String(s ?? '')].length;
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const stamp = (d = new Date()) => { const p = (n) => String(n).padStart(2, '0'); return `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

// 文件夹：不存在就建一层（只给本人），存在就得是真文件夹（符号链接不算）
async function ensureDir(dir) {
  try { const st = await lstat(dir); if (!st.isDirectory() || st.isSymbolicLink()) throw Error(); return; } catch (e) { if (e && e.code !== 'ENOENT') throw Error('LOG_DIR_INVALID'); }
  try { await mkdir(dir, { mode: 0o700 }); } catch { throw Error('LOG_DIR_INVALID'); }
}

// 标签：好坏（没有好坏就空着）、大小、什么时候。贴过才有「标签」，老日志没有，不进分
export function checkTag(e, { need = false } = {}) {
  const feel = e.好坏 == null ? '' : String(e.好坏), size = e.大小 == null ? '' : String(e.大小), when = e.时段 == null ? '' : String(e.时段);
  if (!feel && !size && !when && !e.标签 && !need) return {};
  const none = feel === '没有' || (e.标签 === true && !feel);
  if ((!none && (!FEEL.includes(feel) || !SIZE[size])) || (none && size) || (when && !WHEN.includes(when))) throw Error('LOG_ENTRY_INVALID');
  return { 标签: true, 好坏: none ? '' : feel, 大小: size, 时段: when };
}
export function checkEntry(e) {
  const x = { 日期: String(e.日期 || ''), 止: e.止 == null || e.止 === '' ? '' : String(e.止), 发生了什么: clean(e.发生了什么), 我的决定: clean(e.我的决定), 照没照: e.照没照 == null || e.照没照 === '' ? '' : String(e.照没照), 方面: e.方面 == null || e.方面 === '' ? '' : String(e.方面), 来源: String(e.来源 || '他说的') };
  if (!isDate(x.日期) || !x.发生了什么 || len(x.发生了什么) > LIM.what || len(x.我的决定) > LIM.decision) throw Error('LOG_ENTRY_INVALID');
  if (x.止 && (!isDate(x.止) || x.止 < x.日期 || (Date.parse(x.止) - Date.parse(x.日期)) / 864e5 > 30)) throw Error('LOG_ENTRY_INVALID');
  if (x.止 === x.日期) x.止 = '';
  if ((x.照没照 && !KEPT.includes(x.照没照)) || (x.方面 && !AREAS.includes(x.方面)) || !SOURCES.includes(x.来源)) throw Error('LOG_ENTRY_INVALID');
  return { ...x, ...checkTag(e) };
}

export async function addEntry(dir, e, { now = new Date() } = {}) {
  const x = checkEntry(e); await ensureDir(dir);
  const id = `事_${x.日期}_${stamp(now)}_${randomBytes(2).toString('hex')}`;
  await writePrivateText(join(dir, id + '.json'), JSON.stringify({ schema: LOG_SCHEMA, 类: '事', ...x, 记于: now.toISOString() }));
  return id;
}

// 记偏了就改标签：只动好坏、大小、什么时候，他说的话一个字不碰
export async function tagEntry(dir, id, tag) {
  if (!/^(事|年)_/.test(String(id || '')) || !ID.test(id)) throw Error('LOG_ID_INVALID');
  const p = join(dir, id + '.json'); let j;
  try { await assertPrivateFile(p); j = await readPrivateJSON(p, 65536); } catch { throw Error('LOG_ID_INVALID'); }
  const t = checkTag({ ...(j.时段 && tag.时段 == null ? { 时段: j.时段 } : {}), ...tag }, { need: true });
  if (j.类 === '年' && !t.好坏) throw Error('LOG_ENTRY_INVALID');
  const q = p + '.改'; await unlink(q).catch(() => {}); await writePrivateText(q, JSON.stringify({ ...j, ...t })); await rename(q, p);   // 先写好新的再顶上去，写坏了旧的还在
  return id;
}
// 他说起以前的哪一年：一年一笔，短短一个小标签（最多 6 个字）标在年线上
export function checkYear(e) {
  const x = { 年: +e.年, 发生了什么: clean(e.发生了什么), 短: clean(e.短) }, t = checkTag({ 好坏: e.好坏, 大小: e.大小 }, { need: true });
  if (!Number.isInteger(x.年) || x.年 < 1900 || x.年 > 2100 || !x.发生了什么 || len(x.发生了什么) > LIM.what || !x.短 || len(x.短) > 6 || !t.好坏) throw Error('LOG_ENTRY_INVALID');
  return { ...x, 标签: true, 好坏: t.好坏, 大小: t.大小 };
}
export async function addYear(dir, e, { now = new Date() } = {}) {
  const x = checkYear(e); await ensureDir(dir);
  const id = `年_${x.年}_${stamp(now)}_${randomBytes(2).toString('hex')}`;
  await writePrivateText(join(dir, id + '.json'), JSON.stringify({ schema: LOG_SCHEMA, 类: '年', ...x, 记于: now.toISOString() }));
  return id;
}

export async function addRule(dir, text, { now = new Date() } = {}) {
  const t = clean(text); if (!t || len(t) > LIM.rule) throw Error('LOG_ENTRY_INVALID');
  await ensureDir(dir);
  const d = now.toISOString().slice(0, 10).replace(/-/g, '');
  const id = `规矩_${d}_${stamp(now)}_${randomBytes(2).toString('hex')}`;
  await writePrivateText(join(dir, id + '.json'), JSON.stringify({ schema: LOG_SCHEMA, 类: '规矩', 规矩: t, 记于: now.toISOString() }));
  return id;
}

// 对一句：盘上那天说的一句原话，他说像、半像还是不像（只记他说的，不替他判）
export async function addCheck(dir, c, { now = new Date() } = {}) {
  const x = { 日期: String(c.日期 || ''), 盘上说: clean(c.盘上说), 套: clean(c.套), 方面: c.方面 == null || c.方面 === '' ? '' : String(c.方面), 他说: String(c.他说 || ''), 他补的: clean(c.他补的) };
  if (!isDate(x.日期) || !x.盘上说 || len(x.盘上说) > 200 || len(x.套) > 8 || (x.方面 && !AREAS.includes(x.方面)) || !VERDICTS.includes(x.他说) || len(x.他补的) > 200) throw Error('LOG_ENTRY_INVALID');
  if (!x.他补的) delete x.他补的;
  await ensureDir(dir);
  // 他事先看过的记成看过，跟没看过的分开算：头一晚问过「明天怎么样」（有预测那一笔），那天存下的几句都算；
  // 收尾只给了明天一句（seen --said），就只算那一句（12-08 样张：每晚给一句，第二天三句全算看过，复盘页报成 18 句看过）
  const sameLine = (a, b) => clean(a) === clean(b);
  const seen = (await readPlans(dir)).some((p) => p.日期 === x.日期 && (!Array.isArray(p.盘上说) || !p.盘上说.length || p.盘上说.some((l) => sameLine(l && l.白话, x.盘上说))))
    || (await readSeen(dir)).some((v) => v.日期 === x.日期 && (!v.盘上说 || sameLine(v.盘上说, x.盘上说)));
  const id = `对_${x.日期}_${stamp(now)}_${randomBytes(2).toString('hex')}`;
  await writePrivateText(join(dir, id + '.json'), JSON.stringify({ schema: LOG_SCHEMA, 类: '对', ...x, 看过: seen, 记于: now.toISOString() }));
  return id;
}

// ── 样张新加（K线日记）：预测那一笔、关于我、回访 ──
const NOW_ENV = () => (process.env.XJ_NOW ? +process.env.XJ_NOW : undefined);   // 演示用：把「现在」定在某天（秒）
export const DID = ['照了', '没照', '改了'];
async function readSeen(dir) {
  let names; try { names = await readdir(dir); } catch { return []; }
  const out = [];
  for (const n of names.filter((n) => /^看_.+\.json$/.test(n))) { try { const j = await readPrivateJSON(join(dir, n), 4096); if (j && j.类 === '看' && isDate(j.日期)) out.push({ 日期: j.日期, 盘上说: typeof j.盘上说 === 'string' ? j.盘上说 : '' }); } catch {} }
  return out;
}
// 他事先看了某天盘上的话（收尾时给了明天那一句）：记个标记，那天对到这一句时算「看过」；不带那句原话就整天都算（旧的写法）
export async function markSeen(dir, date, { said = '', now = new Date() } = {}) {
  const line = clean(said);
  if (!isDate(date) || len(line) > 200) throw Error('LOG_ENTRY_INVALID'); await ensureDir(dir);
  if ((await readSeen(dir)).some((v) => v.日期 === date && (v.盘上说 === line || !v.盘上说))) return null;
  const id = `看_${date}_${stamp(now)}_${randomBytes(2).toString('hex')}`;
  await writePrivateText(join(dir, id + '.json'), JSON.stringify({ schema: LOG_SCHEMA, 类: '看', 日期: date, ...(line ? { 盘上说: line } : {}), 记于: now.toISOString() }));
  return id;
}
async function readPlans(dir) {
  let names; try { names = await readdir(dir); } catch { return []; }
  const out = [];
  for (const n of names.filter((n) => /^预_.+\.json$/.test(n)).sort()) { try { const j = await readPrivateJSON(join(dir, n), 65536); if (j && j.类 === '预' && isDate(j.日期)) out.push({ id: n.slice(0, -5), ...j }); } catch {} }
  return out;
}
// 他问「明天怎么样」：盘上那天的几句（程序挑的，记下就不改）、你给的建议、他自己的打算，三样分开记
export async function addPlan(dir, { 日期, 打算, 建议, kline }, { now = new Date() } = {}) {
  const x = { 日期: String(日期 || ''), 打算: clean(打算), 建议: clean(建议) };
  if (!isDate(x.日期) || !x.打算 || len(x.打算) > LIM.decision || len(x.建议) > LIM.decision) throw Error('LOG_ENTRY_INVALID');
  let 盘上说 = [], 天气 = null;
  if (kline) { const { dayLines } = await import('./life_review.mjs'); const r = dayLines(await readPrivateJSON(kline, 32 * 1048576), x.日期, { now: NOW_ENV() }); 盘上说 = r.盘上说; 天气 = r.天气; }
  await ensureDir(dir);
  const id = `预_${x.日期}_${stamp(now)}_${randomBytes(2).toString('hex')}`;
  await writePrivateText(join(dir, id + '.json'), JSON.stringify({ schema: LOG_SCHEMA, 类: '预', ...x, 盘上说, 天气, 记于: now.toISOString() }));
  return id;
}
// 那天过完：照没照打算、结果一句（只改这两样，盘上说的和建议不动）
export const OWN = ['认同', '不认同', '说不上'];
export async function closePlan(dir, id, { 照没照, 结果, 认同, 下次 }, { now = new Date() } = {}) {
  if (!/^预_/.test(String(id || '')) || !ID.test(id)) throw Error('LOG_ID_INVALID');
  const p = join(dir, id + '.json'); let j;
  try { await assertPrivateFile(p); j = await readPrivateJSON(p, 65536); } catch { throw Error('LOG_ID_INVALID'); }
  const r = clean(结果), nx = clean(下次); if (!DID.includes(照没照) || !r || len(r) > LIM.what || (认同 && !OWN.includes(认同)) || len(nx) > LIM.decision) throw Error('LOG_ENTRY_INVALID');
  await unlink(p);
  await writePrivateText(p, JSON.stringify({ ...j, 照没照打算: 照没照, 结果: r, ...(认同 ? { 他认同不认同: 认同 } : {}), ...(nx ? { 下次怎么调: nx } : {}), 对于: now.toISOString() }));
  return id;
}
// 第一次设置完：在这个文件夹放一份 AGENTS.md／CLAUDE.md（已经有就不动），新开对话时他的 AI 一看就知道怎么接着记
export async function setupFolder(dir) {
  const { fileURLToPath } = await import('node:url'); const { dirname, relative } = await import('node:path'); const { writeFile } = await import('node:fs/promises');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), base = resolve(dir, '..');
  // Skill 装在这个文件夹里面写相对路径，装在外面（~/.codex/skills 这类）写绝对路径；日志文件夹只写名字（12-08 画完K线就放说明时，写出了一长串 ../../ 和临时目录）
  const r0 = relative(base, root), rel = (!r0 ? '.' : r0.startsWith('..') ? root : r0).split('\\').join('/');
  dir = relative(base, resolve(dir)).split('\\').join('/') || dir;
  const text = `# 这个文件夹是玄玑的看盘文件夹\n\n- 用户说今天的事、「记一下」「对一下今天」「明天怎么样」「复盘」时：先读 \`${rel}/reference/K线日记.md\`，照里面做（每次开口先跑 about 和 open）。\n- \`${dir}/\` 里的文件只用 \`node ${rel}/scripts/life_log.mjs\` 写和删，不要手写或改里面的 JSON。\n- 盘只认程序算的（\`${rel}/scripts/life_review.mjs\`、kline.json），不自己推算。\n- 说话照 \`${rel}/SKILL.md\`。\n- 这份说明是K线日记自己放的，不算别的项目说明书：别提醒他新建空文件夹。\n`;
  const out = [];
  for (const n of ['AGENTS.md', 'CLAUDE.md']) { const p = join(base, n); if (existsSync(p)) { out.push(n + ' 已有，没动'); continue; } await writeFile(p, text, { flag: 'wx' }); out.push(n + ' 已放'); }
  return out;
}
// 回访：日子到了（今天或以前）、还没说结果的打算
export async function openPlans(dir, today) { return (await readPlans(dir)).filter((p) => p.日期 <= today && !p.结果).map(({ id, 日期, 打算, 建议 }) => ({ id, 日期, 打算, 建议 })); }
// 关于我：他做什么的、最近在忙什么、常打交道的人（只按身份）、记的方式、提醒；只记他说过的，能看能改能删
export const ABOUT_KEYS = ['做什么的', '最近在忙', '常打交道的人', '记的方式', '提醒'];
export const RECORD_WAYS = ['聊到就记', '每笔问我', '不记'];
export async function about(dir, { set, clear } = {}) {
  await ensureDir(dir); const p = join(dir, '关于我.json'); let j = {};
  if (existsSync(p)) { try { await assertPrivateFile(p); j = (await readPrivateJSON(p, 65536)).关于我 || {}; } catch { throw Error('LOG_INVALID'); } }
  if (!set && !clear) return j;
  if (set) { const m = /^([^=]+)=(.+)$/.exec(String(set)); if (!m || !ABOUT_KEYS.includes(m[1].trim())) throw Error('REPORT_CONFIG_INVALID'); const k = m[1].trim(), v = clean(m[2]); if (!v || len(v) > 120 || (k === '记的方式' && !RECORD_WAYS.includes(v))) throw Error('LOG_ENTRY_INVALID'); j[k] = v; }
  if (clear) { if (!ABOUT_KEYS.includes(String(clear))) throw Error('REPORT_CONFIG_INVALID'); delete j[clear]; }
  if (existsSync(p)) await unlink(p);
  await writePrivateText(p, JSON.stringify({ schema: LOG_SCHEMA, 类: '关于我', 关于我: j }));
  return j;
}

// 每天（每周、每月）到点提醒他跟 AI 说两句：本机出一个日历文件，双击加进他自己的日历；我们不发推送、不收联系方式
const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {   // 一行超过 75 个字节就折行（日历文件的规矩），中文按字切，不切坏
  const out = []; let cur = '', n = 0;
  for (const ch of line) { const b = Buffer.byteLength(ch); if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n ');
}
export function reminderIcs({ time = '21:00', every = 'day', dir = '人生日志', now = new Date() } = {}) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time)); const FREQ = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY' }[every];
  if (!m || !FREQ) throw Error('REPORT_CONFIG_INVALID');
  const p = (v) => String(v).padStart(2, '0'), d = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
  const stampUtc = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const title = every === 'day' ? '跟你的 AI 说两句今天' : every === 'week' ? '跟你的 AI 说说这一周' : '跟你的 AI 说说这个月';
  const desc = `说说发生了什么、你做了什么决定，AI 帮你记进人生日志（${dir}）。想复盘的时候，拿记下的事对你的人生K线。`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//xuanji//life-log//ZH', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:${randomBytes(8).toString('hex')}@xuanji-life-log`, `DTSTAMP:${stampUtc}`,
    `DTSTART:${d}T${m[1]}${m[2]}00`, 'DURATION:PT10M', `RRULE:FREQ=${FREQ}`, `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(desc)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
export async function addReminder(dir, opt = {}) {
  await ensureDir(dir);
  const name = `提醒_${{ day: '每天', week: '每周', month: '每月' }[opt.every || 'day'] || 'x'}.ics`;
  const text = reminderIcs({ ...opt, dir: resolve(dir) });
  try { await writePrivateText(join(dir, name), text); } catch (e) { if (existsSync(join(dir, name))) throw Error('OUTPUT_EXISTS'); throw e; }
  return join(dir, name);
}

// 读整个日志：事按日期排；不是本人私有的、格式不对的文件跳过，只数个数（不读它的内容）
export async function readLog(dir, { from = null, to = null } = {}) {
  let names;
  try { const st = await lstat(dir); if (!st.isDirectory() || st.isSymbolicLink()) throw Error(); names = await readdir(dir); } catch { throw Error('LOG_DIR_INVALID'); }
  const ids = names.filter((n) => n.endsWith('.json') && ID.test(n.slice(0, -5))).sort().slice(0, MAXN);
  const entries = [], years = [], rules = [], checks = [], plans = [], seen = []; let skipped = 0;
  for (const n of ids) {
    let j; try { j = await readPrivateJSON(join(dir, n), 65536); } catch { skipped++; continue; }
    const id = n.slice(0, -5);
    if (j && j.schema === LOG_SCHEMA && j.类 === '规矩' && typeof j.规矩 === 'string') { rules.push({ id, 规矩: clean(j.规矩), 记于: j.记于 || '' }); continue; }
    if (j && j.schema === LOG_SCHEMA && j.类 === '对' && isDate(j.日期) && VERDICTS.includes(j.他说) && typeof j.盘上说 === 'string') { if ((!from || j.日期 >= from) && (!to || j.日期 <= to)) checks.push({ id, 日期: j.日期, 盘上说: clean(j.盘上说), 套: clean(j.套 || ''), 方面: j.方面 || '', 他说: j.他说, 看过: !!j.看过, 他补的: clean(j.他补的 || ''), 记于: j.记于 || '' }); continue; }
    if (j && j.schema === LOG_SCHEMA && j.类 === '预' && isDate(j.日期)) { if ((!from || j.日期 >= from) && (!to || j.日期 <= to)) plans.push({ id, 日期: j.日期, 打算: clean(j.打算), 建议: clean(j.建议 || ''), 照没照打算: j.照没照打算 || '', 结果: clean(j.结果 || ''), 他认同不认同: j.他认同不认同 || '', 下次怎么调: clean(j.下次怎么调 || '') }); continue; }
    if (j && j.schema === LOG_SCHEMA && j.类 === '看' && isDate(j.日期)) { seen.push(j.日期); continue; }
    if (j && j.schema === LOG_SCHEMA && j.类 === '年') { try { years.push({ id, ...checkYear(j), 记于: j.记于 || '' }); } catch { skipped++; } continue; }
    if (!j || j.schema !== LOG_SCHEMA || j.类 !== '事') { skipped++; continue; }
    let x; try { x = checkEntry(j); } catch { skipped++; continue; }
    if ((from && (x.止 || x.日期) < from) || (to && x.日期 > to)) continue;
    entries.push({ id, ...x, 记于: j.记于 || '' });
  }
  entries.sort((a, b) => a.日期.localeCompare(b.日期) || a.id.localeCompare(b.id));
  checks.sort((a, b) => a.日期.localeCompare(b.日期) || a.id.localeCompare(b.id));
  plans.sort((a, b) => a.日期.localeCompare(b.日期));
  years.sort((a, b) => a.年 - b.年 || String(a.记于).localeCompare(String(b.记于)));
  return { schema: LOG_SCHEMA, entries, years, rules, checks, plans, seen, skipped };
}

// 「这段别记」：只删日志文件夹里那一个本人私有的文件
export async function removeItem(dir, id) {
  if (!ID.test(String(id || ''))) throw Error('LOG_ID_INVALID');
  const p = join(dir, id + '.json');
  try { await assertPrivateFile(p); } catch { throw Error('LOG_ID_INVALID'); }
  await unlink(p);
}

export async function main(argv) {
  const cmd = argv[0], f = {};
  const allow = { add: ['--dir', '--date', '--until', '--what', '--decision', '--kept', '--area', '--source', '--feel', '--size', '--when'], tag: ['--dir', '--id', '--feel', '--size', '--when'], year: ['--dir', '--year', '--what', '--short', '--feel', '--size'], rule: ['--dir', '--text'], check: ['--dir', '--date', '--said', '--sys', '--area', '--verdict', '--note'], remind: ['--dir', '--time', '--every'], list: ['--dir', '--from', '--to'], remove: ['--dir', '--id'], plan: ['--dir', '--date', '--plan', '--advice', '--kline', '--id', '--did', '--result', '--own', '--next'], open: ['--dir', '--today'], about: ['--dir', '--set', '--clear'], setup: ['--dir'], seen: ['--dir', '--date', '--said'] }[cmd];
  if (!allow) throw Error('REPORT_CONFIG_INVALID');
  for (let i = 1; i < argv.length; i++) { if (!allow.includes(argv[i]) || argv[i + 1] == null) throw Error('REPORT_CONFIG_INVALID'); f[argv[i]] = argv[++i]; }
  if (!f['--dir']) throw Error('REPORT_CONFIG_INVALID');
  if (cmd === 'add') { const id = await addEntry(f['--dir'], { 日期: f['--date'], 止: f['--until'], 发生了什么: f['--what'], 我的决定: f['--decision'], 照没照: f['--kept'], 方面: f['--area'], 来源: f['--source'], 好坏: f['--feel'], 大小: f['--size'], 时段: f['--when'] }); console.log('LOG_SAVED ' + id); return; }
  if (cmd === 'tag') { await tagEntry(f['--dir'], f['--id'], { 好坏: f['--feel'], 大小: f['--size'], 时段: f['--when'] }); console.log('TAG_SAVED ' + f['--id']); return; }
  if (cmd === 'year') { const id = await addYear(f['--dir'], { 年: f['--year'], 发生了什么: f['--what'], 短: f['--short'], 好坏: f['--feel'], 大小: f['--size'] }); console.log('YEAR_SAVED ' + id); return; }
  if (cmd === 'rule') { const id = await addRule(f['--dir'], f['--text']); console.log('RULE_SAVED ' + id); return; }
  if (cmd === 'check') { const id = await addCheck(f['--dir'], { 日期: f['--date'], 盘上说: f['--said'], 套: f['--sys'], 方面: f['--area'], 他说: f['--verdict'], 他补的: f['--note'] }); console.log('CHECK_SAVED ' + id); return; }
  if (cmd === 'remind') { const p = await addReminder(f['--dir'], { time: f['--time'] || '21:00', every: f['--every'] || 'day' }); console.log('REMINDER_SAVED ' + p); return; }
  if (cmd === 'remove') { await removeItem(f['--dir'], f['--id']); console.log('LOG_REMOVED'); return; }
  if (cmd === 'plan') { if (f['--id']) { await closePlan(f['--dir'], f['--id'], { 照没照: f['--did'], 结果: f['--result'], 认同: f['--own'], 下次: f['--next'] }); console.log('PLAN_CLOSED ' + f['--id']); return; } const id = await addPlan(f['--dir'], { 日期: f['--date'], 打算: f['--plan'], 建议: f['--advice'], kline: f['--kline'] }); console.log('PLAN_SAVED ' + id); return; }
  if (cmd === 'open') { if (!isDate(f['--today'])) throw Error('REPORT_CONFIG_INVALID'); process.stdout.write(JSON.stringify({ 该回访的打算: await openPlans(f['--dir'], f['--today']) }) + '\n'); return; }
  if (cmd === 'seen') { const id = await markSeen(f['--dir'], f['--date'], { said: f['--said'] || '' }); console.log(id ? 'SEEN_SAVED ' + id : 'SEEN_ALREADY'); return; }
  if (cmd === 'setup') { await ensureDir(f['--dir']); console.log('SETUP ' + (await setupFolder(f['--dir'])).join('；')); return; }
  if (cmd === 'about') { process.stdout.write(JSON.stringify({ 关于我: await about(f['--dir'], { set: f['--set'], clear: f['--clear'] }) }) + '\n'); return; }
  for (const k of ['--from', '--to']) if (f[k] && !isDate(f[k])) throw Error('REPORT_CONFIG_INVALID');
  process.stdout.write(JSON.stringify(await readLog(f['--dir'], { from: f['--from'] || null, to: f['--to'] || null })) + '\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch((e) => {
    const code = /^[A-Z_]+$/.test(e.message) ? e.message : 'INTERNAL';
    console.error(code);
    process.exit(code === 'INTERNAL' ? 1 : 2);
  });
}
