#!/usr/bin/env node
// 人生复盘 · 交给用户自己 AI 的提示词：要求、【我的规矩】、【汇总】、【我记下的事】、【该问的几天】、【往后】。
// 只照算好的数和他记下的原话写；过去的只写判断和印证，往后的才给建议；分清盘上说的、建议、他的决定、结果。
// 用法：node life_brief.mjs --review life_review.json [--out 复盘提示词.md]
// SPDX-License-Identifier: Apache-2.0
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readPrivateJSON, writePrivateText } from './private_files.mjs';
import { PARAS } from './life_rules.mjs';
import { REVIEW_SCHEMA } from './life_review.mjs';

const csv = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const say = (list) => (list || []).map((x) => `${x.套}：${x.说法}`).join('；');

export function lifeBriefOf(R) {
  if (!R || R.schema !== REVIEW_SCHEMA || !Array.isArray(R.逐件)) throw Error('REVIEW_INVALID');
  const head = [
    '下面是我的K线日记：我记下的事、我的打算和结果、我对盘上那几句补的话，还有那几天人生K线的天气。天气是从我的盘上算的，跟我后来怎样无关。请你帮我复盘，帮我看清自己、复盘自己、规划下一段，写下面六段：',
    '',
    '1. 一句话：这段时间我过得怎么样，带上天气（几天顺风、几天逆风）。只写判断。开头用【】括四到八个字，网页会把这几个字放到最大，写我这个人这段日子最要紧的一样，别只报天气。',
    '2. 天气和我自己：哪几件是天气带来的（我扛住了，或者顺势用上了），哪几件是我自己的做法（好的坏的都算）。已经过去的只写判断和印证，不给建议。有【过出来的】就照它说：逆风里往上的那几天是我自己走出来的，顺风里往下的那几天天气没帮上忙；两边对不上就直说对不上，别硬凑，也别报分数。',
    '3. 我的规律：只拿【我记下的事】【我补的话】【打算】当证据，写出日期。一条规律要有两件以上的事撑着；只有一件就说「露头了一次，再看看」。也可以写我的长处在什么样的天里最好使。记得少就直说还看不出来。',
    '4. 破局：这段时间最卡的那一处是什么（只从我记下的事里找）；接下来最能翻过来的一步是什么：用我记下的长处或手上的资源，挑【往后】里最好走的那天去做。说清做什么、哪天做、为什么是这一步。这是建议，做不做由我，不打包票。',
    '5. 下一段怎么过：接下来两周的天气一句；最难走那天提醒一句，照我的规律说怎么防；再提议一条只关于我自己做法的规矩，定不定由我。',
    '6. 这段我调了什么：【打算】里哪些结果我认同、留下来，哪些不认同、下次怎么调；再跟【上一段】比，老毛病冒头少了没有，打算兑现了几成；上一段没记就说从下一段开始比。最后一句说这段记录够不够下结论；【该问的几天】那几天，提醒我可以补一句当时发生了什么。',
    '',
    `规矩：全部用中文大白话，只回上面 ${PARAS} 段，一段一行，段和段之间空一行；每段把最要紧的几个字用【】括起来；不要标题、编号、表格；不写「不是……而是……」这种句子。`,
    '分清四样：盘上说的、给我的建议、我自己的决定、后来的结果，不要混在一起。不说吉凶，不吓人；不说准不准，我觉得「像」的地方不当成证据。',
    '我没写的事不要编，也别默认我有伴侣或孩子。提到哪天，只能是我记过的日子或者【往后】里的日子。碰到钱，只说我自己的做法，不说买什么、什么时候买卖。',
    '',
    '【我的规矩】',
    ...(R.规矩.length ? R.规矩.map((x) => '- ' + x) : ['（没填）']),
  ].join('\n');
  const sum = { 期间: R.期间, 天气按: R.粒度 + '柱', 记录: R.记录, 打算兑现: R.打算 ? { 共: R.打算.共, 照了: R.打算.照了, 改了: R.打算.改了, 没照: R.打算.没照, 还没说: R.打算.还没说 } : null, 口径: R.口径 };
  const rows = R.逐件.map((x) => [x.日期, x.天气 ? x.天气.天气 : '', x.天气 ? x.天气.走向 : '', x.天气 && x.天气.这段里 ? x.天气.这段里 : '', x.发生了什么, x.我的决定, x.照没照 || '没说', x.格子, say(x.那天盘上这方面说)].map(csv).join(','));
  const asks = R.该问的几天.map((p) => [p.日期, p.为什么挑, p.天气.天气, say(p.盘上说)].map(csv).join(','));
  const W = R.往后 || {}, two = W.两周;
  const ahead = [
    two ? `接下来 ${two.天数} 天：顺风 ${two.顺风几天} 天${two.转风.length ? '，转风在 ' + two.转风.join('、') : ''}` : '接下来两周：没有日柱',
    two && two.最好走 ? `最好走：${two.最好走.日期}（${two.最好走.天气.天气}）${say(two.最好走.盘上说)}` : '',
    two && two.最难走 ? `最难走：${two.最难走.日期}（${two.最难走.天气.天气}）${say(two.最难走.盘上说)}` : '',
    ...(W.月 || []).map((m) => `${m.天气.期}：${m.天气.天气}。${say(m.盘上说)}`),
  ].filter(Boolean);
  const plans = (R.打算 ? R.打算.逐件 : []).map((x) => [x.日期, x.打算, x.建议, x.照没照打算 || '还没说', x.结果, x.他认同不认同 || '没说', x.下次怎么调].map(csv).join(','));
  const notes = (R.他补的 || []).map((x) => [x.日期, x.方面, x.盘上说, x.他说, x.他补的].map(csv).join(','));
  const piles = (R.按天气归堆 || []).map((g) => `${g.天气}（${g.件数} 件）：${g.事.join('；')}`);
  const S = R.过出来的, lived = S ? ['日期,天气,我自己', ...S.每天.map((x) => [x.日期, x.天气, x.自己].join(',')), `逆风里往上 ${S.四种.逆风往上.length} 天，顺风里往上 ${S.四种.顺风往上.length} 天，顺风里往下 ${S.四种.顺风往下.length} 天，逆风里往下 ${S.四种.逆风往下.length} 天`, `最好的一天 ${S.最好.日期}：${S.最好.事.join('；')}`, `最难的一天 ${S.最难.日期}：${S.最难.事.join('；')}`].join('\n') : '';
  const P0 = R.上一段 || null;
  const prev = P0 ? (P0.记了几件 ? `${P0.起}～${P0.止}：记了 ${P0.记了几天} 天、${P0.记了几件} 件；打算 ${P0.打算} 个，照了或改了 ${P0.打算照了或改了} 个\n${P0.事.join('\n')}` : `${P0.起}～${P0.止}：没记`) : '（没有）';
  return `${head}\n\n【汇总】\n${JSON.stringify(sum)}\n\n【我记下的事】\n日期,天气,走向,这段里,发生了什么,我的决定,照没照自己的规矩,落在哪个格子,那天盘上这方面说\n${rows.join('\n')}\n${lived ? `\n【过出来的】\n${lived}\n` : ''}\n【打算】\n日期,打算,当时给的建议,照没照打算,结果,我认同不认同,下次怎么调\n${plans.join('\n') || '（没有）'}\n\n【我补的话】\n日期,方面,盘上说,我说,我补的\n${notes.join('\n') || '（没有）'}\n\n【按天气归堆】\n${piles.join('\n') || '（没有）'}\n\n【该问的几天】\n日期,为什么挑,天气,盘上说\n${asks.join('\n')}\n\n【往后】\n${ahead.join('\n')}\n\n【上一段】\n${prev}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  (async () => {
    const a = process.argv.slice(2), f = {};
    for (let i = 0; i < a.length; i++) { if (!['--review', '--out'].includes(a[i]) || a[i + 1] == null) throw Error('REPORT_CONFIG_INVALID'); f[a[i]] = a[++i]; }
    if (!f['--review']) throw Error('REPORT_CONFIG_INVALID');
    if (f['--out'] && existsSync(f['--out'])) throw Error('OUTPUT_EXISTS');
    const text = lifeBriefOf(await readPrivateJSON(f['--review'], 8 * 1048576));
    if (f['--out']) { await writePrivateText(f['--out'], text); console.log('BRIEF_SAVED'); } else process.stdout.write(text);
  })().catch((e) => {
    const code = /^[A-Z_]+$/.test(e.message) ? e.message : 'INTERNAL';
    console.error(code);
    process.exit(code === 'INTERNAL' ? 1 : 2);
  });
}
