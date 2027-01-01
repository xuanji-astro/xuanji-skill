// 交易对账 · 用户的 AI 写的复盘结论怎么查：五段、不写买卖行情品种、不说哪段时间适合交易、不提手气星盘运势、不承诺收益、单字照全 Skill 的规矩。
// 交易对账只是对账（12-04 定）：手气、K 线分、当家的星都不进来。
// SPDX-License-Identifier: Apache-2.0
import { singles } from './kline_rules.mjs';

export const PARAS = 5;   // 做得好的一件事／最费钱的习惯／一条只关于自己行为的规矩／我的规矩和守规矩的你／笔数够不够
export const LIM = 220;   // 每段最多几个字（样张第 4 段要讲规矩、守规矩的你、自由写的那条，182 字；再放宽一点）
const BAD = [
  [/手气|星盘|运势|运气|K ?线分|当家的星|上升分主|八字|紫微|印占|西洋占星|大运|流年/, '交易对账只是对账：不提手气、星盘、运势这些'],
  [/买入|卖出|抄底|逃顶|加仓|减仓|补仓|梭哈|满仓|入场|出场时机|建仓|止盈点|目标价/, '不说买卖、加减仓、进出场：只说自己的行为（停多久、开几笔、用多少钱）'],
  [/行情|会涨|会跌|涨势|跌势|看涨|看跌|牛市|熊市|大盘|走势/, '不说行情和走势'],
  [/适合交易|不适合交易|适合下单|不适合下单|该出手|出手的时机|最佳时段|黄金时段/, '不说哪段时间适合或不适合交易'],
  [/比特币|以太坊|狗狗币|\b(?:BTC|ETH|SOL|DOGE|XRP|BNB)\b|\b\d{6}\b|股票代码/, '不点名任何品种'],
  [/稳赚|包赚|保本|保证|一定能赚|翻倍|暴富|稳定盈利|年化/, '不承诺收益：只说跟自己这段记录比'],
  [/准确|很准|算准|玄学/, '不说准不准、不扯玄学'],
  [/——|—/, '不用破折号'],
];

export function checkConclusions(paras) {
  const hits = [];
  if (!Array.isArray(paras) || paras.length !== PARAS) hits.push(`要正好 ${PARAS} 段（现在 ${Array.isArray(paras) ? paras.length : 0} 段）`);
  (Array.isArray(paras) ? paras : []).forEach((p, i) => {
    const t = String(p || '').trim();
    if (!t) { hits.push(`第 ${i + 1} 段是空的`); return; }
    const n = [...t.replace(/[【】]/g, '')].length;
    if (n > LIM) hits.push(`第 ${i + 1} 段 ${n} 字，超过 ${LIM}`);
    for (const [re, why] of BAD) { const m = t.match(re); if (m) hits.push(`第 ${i + 1} 段「${m[0]}」：${why}`); }
    for (const s of singles(t)) hits.push(`第 ${i + 1} 段单字「${s}」：换成两个字以上的说法`);
  });
  return hits;
}

// AI 交回来的文字 → 一段一段（空行隔开；去掉编号、标题、代码块）
export function splitConclusions(text) {
  return String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map((x) => x.trim())
    .filter((x) => x && !x.startsWith('```') && !/^#{1,6}\s/.test(x)).map((x) => x.replace(/^\s*(?:\d+[.、）)]|[-*•])\s*/, ''));
}
