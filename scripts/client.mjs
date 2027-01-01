// Copyright 2026 杭州强势播传文化影视传媒有限公司
// SPDX-License-Identifier: Apache-2.0
import {pathToFileURL} from 'node:url';
import {realpathSync} from 'node:fs';
import {readPrivateJSON,writePrivateText,writePrivateBytes} from './private_files.mjs';

export const ORIGIN = 'https://api.xuanji-astro.com';
// 人生K线单独在一台机器上算（在美国），换机器只改这一行；别的几条照旧走 ORIGIN
export const KLINE_ORIGIN = 'https://kline.xuanji-astro.com:9443';
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export class ClientError extends Error {
  constructor(code) {super(code);this.code=code;}
}
const fail = code => {throw new ClientError(code);};
export function safeData(data) {
  // The upstream bazi version envelope contains an implementation config label.
  // It is not needed by the public client; omit it instead of relaxing the guard.
  if(object(data.bazi?.version)) delete data.bazi.version.config;
  const pending=[data];
  while(pending.length){const v=pending.pop();if(!v||typeof v!=='object')continue;for(const [k,x]of Object.entries(v)){
    // Persona "stack" is a public array of cognitive functions, not an error stack.
    if((k==='stack'&&typeof x==='string')||/^(?:api[_-]?key|access[_-]?token|refresh[_-]?token|secret[_-]?key|password|authorization|service[_-]?role[_-]?key|env|config)$/i.test(k))fail('RESPONSE_INVALID');
    if(x&&typeof x==='object')pending.push(x);
  }}
}
const birthKeys = ['date','time','city','gender','time_source','time_precision'];
function birth(v,{sec=false}={}) {   // sec：人生K线可以带到秒（HH:mm:ss，网站时辰校准挑到秒的）
  if (!object(v)||Object.keys(v).some(k=>!birthKeys.includes(k))) fail('INPUT_INVALID');
  if (!v.date||!v.city||!v.gender) fail('MISSING_PARAMETER');
  if (typeof v.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) fail('INPUT_INVALID');
  const d=new Date(v.date+'T00:00:00Z');
  if (!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v.date) fail('INPUT_INVALID');
  if (typeof v.city!=='string'||!v.city.trim()||v.city.length>100||!['male','female'].includes(v.gender)) fail('INPUT_INVALID');
  if (v.time!=null&&(typeof v.time!=='string'||!(sec?/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/:/^([01]\d|2[0-3]):[0-5]\d$/).test(v.time))) fail('INPUT_INVALID');
  if(v.time!=null&&v.time_source===undefined) fail('TIME_SOURCE_MISSING');   // 缺少时间来源会让出生证时辰被后续校正覆盖；给了时间就必须说来源
  if(v.time_source!==undefined&&!['birth_certificate','family_clear','family_rough','unknown'].includes(v.time_source)) fail('INPUT_INVALID');
  if(v.time_precision!==undefined&&!['minute','within_15min','within_1h','unknown',...(sec?['second']:[])].includes(v.time_precision)) fail('INPUT_INVALID');
  if(sec&&v.time_precision==='second'&&!/:\d\d:\d\d$/.test(v.time||'')) fail('INPUT_INVALID');   // 说到秒就得写到秒
}
export const KINDS=['health','profile','pair','year','xuanji','vedic','ziwei','kline'];
// 年度报告（rc.13）：生辰＋哪一年；可选 tz（日子按用户所在时区出）、现在住的地方（中国城市 now_city，国外 now_place {lat,lon}）
function yearInput(v,{needYear=true,sec=false}={}){
  const {year,tz,now_city,now_place,...b}=v;birth(b,{sec});
  if(needYear&&(!Number.isInteger(year)||year<1950||year>2100)) fail('INPUT_INVALID');
  if(!needYear&&year!==undefined&&(!Number.isInteger(year)||year<1950||year>2100)) fail('INPUT_INVALID');
  if(tz!==undefined&&(typeof tz!=='string'||tz.length>64||!/^[A-Za-z0-9_+\-\/]+$/.test(tz))) fail('INPUT_INVALID');
  if(now_city!==undefined&&now_place!==undefined) fail('INPUT_INVALID');
  if(now_city!==undefined&&(typeof now_city!=='string'||!now_city.trim()||now_city.length>100)) fail('INPUT_INVALID');
  if(now_place!==undefined&&(!object(now_place)||Object.keys(now_place).some(k=>k!=='lat'&&k!=='lon')||typeof now_place.lat!=='number'||typeof now_place.lon!=='number'||Math.abs(now_place.lat)>66||Math.abs(now_place.lon)>180)) fail('INPUT_INVALID');
}
// 「玄玑怎么看」（rc.13）：只回结论。rc.14.1 起只给年度、分术用，一事一卜不再调
const THEMES=['year','事业认可','钱','感情','家庭','工作','迁移远方','自我'];
function xuanjiInput(v){
  if(v.kind==='yishi') fail('INPUT_INVALID');   // rc.14.1：一件事成不成不在 Skill 里问玄玑，由创始人断
  if(v.kind==='year'){const {kind,...r}=v;yearInput(r);return;}
  if(v.kind==='fenshu'){const {kind,theme,...r}=v;if(!THEMES.includes(theme)) fail('INPUT_INVALID');yearInput(r,{needYear:theme==='year'});return;}
  fail('INPUT_INVALID');
}
export function validate(kind, input) {
  if(!KINDS.includes(kind)) fail('ENDPOINT_NOT_ALLOWED');
  if(kind==='year'||kind==='xuanji'){if(!object(input)) fail('INPUT_INVALID');kind==='year'?yearInput(input):xuanjiInput(input);if(Buffer.byteLength(JSON.stringify(input),'utf8')>8192) fail('INPUT_TOO_LARGE');return;}
  if(kind==='health'){if(input!==undefined) fail('INPUT_INVALID');return;}
  if(kind==='kline'){if(!object(input)||input.year!==undefined) fail('INPUT_INVALID');yearInput(input,{needYear:false,sec:true});if(Buffer.byteLength(JSON.stringify(input),'utf8')>8192) fail('INPUT_TOO_LARGE');return;}   // 人生K线：生辰＋现在住的地方（时辰、行星时按这里算），不带年份
  if(kind==='vedic'||kind==='ziwei'){if(!object(input)) fail('INPUT_INVALID');birth(input);if(Buffer.byteLength(JSON.stringify(input),'utf8')>8192) fail('INPUT_TOO_LARGE');return;}   // 印占、紫微整盘：只收生辰，跟 profile 一样查
  if(kind==='profile'){
    // 「核一核」的回答（接口 answers）：[{year,pick}]，pick 只能是 弱／强／都沾／记不清，最多 12 条；其余照生辰字段严格查
    // 身强身弱校正（接口 calib）：traits 8 个（A–F 或 null，F＝说不准），events 最多 30 件 {year, domain?, event?, good}；
    // periods 最多 6 段 {from, to, good}（哪几年整体很难／很顺，一段不超过 15 年），turns 最多 6 个 {year, up}（哪一年开始变好／变差）；跟接口 rc.16 同一套检查
    const {answers,calib,...b}=object(input)?input:{};
    if(!object(input)) fail('INPUT_INVALID');
    birth(b);
    if(answers!==undefined&&(!Array.isArray(answers)||answers.length>12||!answers.every(x=>object(x)&&Object.keys(x).every(k=>k==='year'||k==='pick')&&Number.isInteger(x.year)&&x.year>1900&&x.year<2100&&['弱','强','都沾','记不清'].includes(x.pick)))) fail('INPUT_INVALID');
    if(calib!==undefined){
      const AREAS=['感情','事业','钱财','学业','健康','家庭','人际'],tr=calib&&calib.traits,ev=calib&&calib.events,pr=calib&&calib.periods,tn=calib&&calib.turns;
      const yr=y=>Number.isInteger(y)&&y>1900&&y<2100;
      if(!object(calib)||Object.keys(calib).some(k=>!['traits','events','periods','turns'].includes(k))) fail('INPUT_INVALID');
      if(tr!==undefined&&(!Array.isArray(tr)||tr.length>8||!tr.every(x=>x===null||(typeof x==='string'&&/^[A-F]$/.test(x))||(Number.isInteger(x)&&x>=0&&x<6)))) fail('INPUT_INVALID');
      if(ev!==undefined&&(!Array.isArray(ev)||ev.length>30||!ev.every(x=>object(x)&&Object.keys(x).every(k=>['year','domain','event','good'].includes(k))&&Number.isInteger(x.year)&&x.year>1900&&x.year<2100&&typeof x.good==='boolean'
        &&(x.domain===undefined||AREAS.includes(x.domain))&&(x.event===undefined||(typeof x.event==='string'&&x.event.length<=20))))) fail('INPUT_INVALID');
      if(pr!==undefined&&(!Array.isArray(pr)||pr.length>6||!pr.every(x=>object(x)&&Object.keys(x).every(k=>['from','to','good'].includes(k))&&yr(x.from)&&yr(x.to)&&x.to>=x.from&&x.to-x.from<=15&&typeof x.good==='boolean'))) fail('INPUT_INVALID');
      if(tn!==undefined&&(!Array.isArray(tn)||tn.length>6||!tn.every(x=>object(x)&&Object.keys(x).every(k=>k==='year'||k==='up')&&yr(x.year)&&typeof x.up==='boolean'))) fail('INPUT_INVALID');
    }
  }
  else {
    if(!object(input)||Object.keys(input).some(k=>!['a','b','relation','met_year'].includes(k))) fail('INPUT_INVALID');
    birth(input.a);birth(input.b);
    if(input.relation!==undefined&&!['恋人','暧昧','前任','家人','朋友','同事','合伙','客户','其他'].includes(input.relation)) fail('INPUT_INVALID');
    if(input.met_year!==undefined&&(!Number.isInteger(input.met_year)||input.met_year<1||input.met_year>9999)) fail('INPUT_INVALID');
  }
  if(Buffer.byteLength(JSON.stringify(input),'utf8')>8192) fail('INPUT_TOO_LARGE');
}

// 人生K线（12-03 接口改成先回任务号，服务器一次只算一个）：交上去拿号 → 每隔几秒问一次进度 → 好了取整份（gzip，解开后最多 32MB）。
// 进度只往标准输出打固定格式的一行（KLINE_QUEUED ahead=… eta_sec=…／KLINE_RUNNING eta_sec=…），不打生辰和结果；
// 等满 waitMin 分钟（默认 20，最多 30）还没好就停，回 KLINE_STILL_RUNNING：同一份再跑一次会接着等同一个任务（接口按请求指纹合并，半小时内不重算）。
const JOB_ID=/^[a-f0-9]{32}$/;
function klineData(data){
  if(!object(data)||data.error) fail('RESPONSE_INVALID');
  safeData(data);
  if(data.schema!=='xuanji.kline/0.2'||!['ok','time_unknown'].includes(data.status)||(data.status==='ok'&&(!object(data.kline)||!object(data.fine)))) fail('RESPONSE_INVALID');
  return data;
}
async function klinePost(path,body,{fetchImpl,timeoutMs,cap=65536}){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    let response;
    try{response=await fetchImpl(KLINE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:controller.signal});}
    catch{fail(controller.signal.aborted?'API_TIMEOUT':'NETWORK_UNAVAILABLE');}
    const st=response.status;
    if(![200,202,404,409].includes(st)){try{await response.body?.cancel();}catch{}return{st,data:null};}
    let data;
    try{
      const reader=response.body.getReader();let bytes=0;const chunks=[];
      while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>cap){await reader.cancel();fail('RESPONSE_TOO_LARGE');}chunks.push(value);}
      data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }catch(e){if(e instanceof ClientError)throw e;fail(controller.signal.aborted?'API_TIMEOUT':'RESPONSE_INVALID');}
    return{st,data};
  }finally{clearTimeout(timer);}
}
const INPUT_CODES=/^(INPUT|DATE|TIME|GENDER|CITY|LOCATION|TZ|NOW|AGES|CALENDAR|STRENGTH|SCHOOL|ANSWERS|CALIB)_/;
// 不满 14 岁的先不画：资料要发到境外，一个字都不发出去（满 14 岁那天起可以）
export function childGate(date,nowMs=Date.now()){
  const t=new Date(nowMs),today=[t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join('-');
  if(today<String(+date.slice(0,4)+14)+date.slice(4)) fail('CHILD_UNDER_14');
}
export async function callKline(input,{fetchImpl=globalThis.fetch,timeoutMs=90000,waitMin=20,onProgress=()=>{},sleep=ms=>new Promise(r=>setTimeout(r,ms)),now=()=>Date.now(),today=()=>Date.now()}={}){
  validate('kline',input);childGate(input.date,today());
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>90000||!Number.isInteger(waitMin)||waitMin<1||waitMin>30) fail('CONFIG_INVALID');
  if(typeof fetchImpl!=='function') fail('ENVIRONMENT_UNSUPPORTED');
  const o={fetchImpl,timeoutMs},deadline=now()+waitMin*60e3;
  const submit=async()=>{
    const {st,data}=await klinePost('/v1/kline',input,{...o,cap:32*1024*1024});   // 没时辰直接回；接口要是当场算完直接回整份，也照收
    if(st===429) fail('RATE_LIMITED');
    if(st>=500||st===404) fail('API_UNAVAILABLE');   // 404＝服务器上这一块没开：跟他填的生辰没关系，别让他去改城市
    if(st===200) return{done:klineData(data)};   // 没有出生时间回 time_unknown，不排队
    if(st!==202) fail('API_REJECTED');
    if(!object(data)||data.schema!=='xuanji.job/0.1'||!JOB_ID.test(data.job)) fail('RESPONSE_INVALID');
    return{job:data.job,v:data};
  };
  let s=await submit();if(s.done)return s.done;
  let job=s.job,v=s.v,lost=0;
  while(v.status!=='ready'){
    if(v.status==='failed'||v.status==='cancelled'){const c=String(v.error&&v.error.code||'');fail(INPUT_CODES.test(c)?'API_REJECTED':'API_UNAVAILABLE');}
    if(v.status!=='queued'&&v.status!=='running') fail('RESPONSE_INVALID');
    onProgress({status:v.status,ahead:Number.isInteger(v.ahead)?v.ahead:null,eta_sec:Number.isFinite(v.eta_sec)?Math.round(v.eta_sec):null});
    if(now()>=deadline) fail('KLINE_STILL_RUNNING');
    await sleep(Math.min(15,Math.max(3,Number(v.retry_after)||5))*1000);
    const {st,data}=await klinePost('/v1/kline/status',{job},o);
    if(st===404){if(lost++)fail('KLINE_JOB_LOST');s=await submit();if(s.done)return s.done;job=s.job;v=s.v;continue;}   // 服务器重启丢了：同一份重交一次
    if(st===429||st>=500) continue;   // 一时问不到，接着等
    if(st!==200||!object(data)||data.job!==job) fail('RESPONSE_INVALID');
    v=data;
  }
  const {st,data}=await klinePost('/v1/kline/result',{job},{...o,cap:32*1024*1024});   // 一辈子每一天、往后几天每一分钟都在里面，解开十几 MB
  if(st!==200) fail(st===404?'KLINE_JOB_LOST':st>=500?'API_UNAVAILABLE':'API_REJECTED');
  return klineData(data);
}

export async function callAPI(kind,input,{fetchImpl=globalThis.fetch,timeoutMs=90000}={}) {
  validate(kind,input);
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>90000) fail('CONFIG_INVALID');
  if(typeof fetchImpl!=='function') fail('ENVIRONMENT_UNSUPPORTED');
  if(kind==='kline') return callKline(input,{fetchImpl,timeoutMs});
  const controller=new AbortController();let timer;
  try {
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new ClientError('API_TIMEOUT'));},timeoutMs);});
    const operation=(async()=>{
      let response;
      try {response=await fetchImpl(ORIGIN+'/v1/'+kind,{method:kind==='health'?'GET':'POST',headers:{'Content-Type':'application/json'},body:kind==='health'?undefined:JSON.stringify(input),redirect:'error',signal:controller.signal});}
      catch {fail(controller.signal.aborted?'API_TIMEOUT':'NETWORK_UNAVAILABLE');}
      // Do not parse or expose raw error bodies (may include stack/config/secrets).
      if(response.status===429) fail('RATE_LIMITED');
      if(response.status>=500) fail('API_UNAVAILABLE');
      if(response.status!==200) fail('API_REJECTED');
      let data;
      try {
        const reader=response.body.getReader();let bytes=0;const chunks=[];
        const cap=kind==='kline'?32*1024*1024:2*1024*1024;   // 人生K线一辈子每一天、往后几天每一分钟都在里面，十几 MB
        while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>cap){await reader.cancel();fail('RESPONSE_TOO_LARGE');}chunks.push(value);}
        data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch(e) {if(e instanceof ClientError)throw e;fail('RESPONSE_INVALID');}
      if(!object(data)||data.error) fail('RESPONSE_INVALID');
      safeData(data);
      if(kind==='health') {if(data.ok!==true||typeof data.ready!=='boolean')fail('RESPONSE_INVALID');}
      else if(kind==='profile') {if(data.schema!=='xuanji.handoff/0.1'||!object(data.method))fail('RESPONSE_INVALID');}
      else if(kind==='year') {if(data.schema!=='xuanji.year/0.1'||!object(data.bazi))fail('RESPONSE_INVALID');}
      else if(kind==='xuanji') {if(data.schema!=='xuanji.view/0.1'||!['year','fenshu'].includes(data.kind))fail('RESPONSE_INVALID');}
      else if(kind==='vedic') {if(data.schema!=='xuanji.vedic/0.1'||!['ok','time_unknown'].includes(data.status)||(data.status==='ok'&&!object(data.chart)))fail('RESPONSE_INVALID');}
      else if(kind==='kline') {if(data.schema!=='xuanji.kline/0.2'||!['ok','time_unknown'].includes(data.status)||(data.status==='ok'&&(!object(data.kline)||!object(data.fine))))fail('RESPONSE_INVALID');}
      else if(kind==='ziwei') {if(data.schema!=='xuanji.ziwei/0.1'||!['ok','time_unknown'].includes(data.status)||(data.status==='ok'&&!object(data.chart)))fail('RESPONSE_INVALID');}
      else if(data.schema!=='xuanji.pair/0.1'||!object(data.scope))fail('RESPONSE_INVALID');
      return data;
    })();
    return await Promise.race([operation,timeout]);
  } finally {clearTimeout(timer);}
}

// 人生K线的「今天」按请求里的时区走。电脑的时区跟它对不上，多半是人不住在出生的地方、又没问过：先停下来问一句，免得图上的今天差一天。
// 云端的电脑多半是 UTC，看不出人在哪，不拦
const TZ_NOTE=(m,r)=>`这台电脑的时区是 ${m}，请求里${r?'写的是 '+r:'没写 tz'}。先问他现在住在哪，照他说的写 tz（住得跟出生地不一样，再加 now_city 或 now_place）；问过了再跑一次，命令后面加 --tz-asked yes`;
export function tzToAsk(tz,machine=Intl.DateTimeFormat().resolvedOptions().timeZone,at=new Date()){
  const off=z=>{try{return new Intl.DateTimeFormat('en-US',{timeZone:z,timeZoneName:'longOffset'}).formatToParts(at).find(p=>p.type==='timeZoneName').value;}catch{return null;}};
  if(!machine||/^(Etc\/)?(UTC|GMT|UCT|Zulu)$/.test(machine)) return null;
  const m=off(machine),r=tz?off(tz):null;
  return m===null||m===r?null:TZ_NOTE(machine,tz);
}
export async function main(args) {
  const [kind,...flags]=args;let inputPath,outputPath,timeoutMs=90000,waitMin=20,tzAsked=false;
  for(let i=0;i<flags.length;i+=2){const key=flags[i],value=flags[i+1];if(!value||value.startsWith('--'))fail('CONFIG_INVALID');if(key==='--input'&&!inputPath)inputPath=value;else if(key==='--output'&&!outputPath)outputPath=value;else if(key==='--timeout-ms')timeoutMs=Number(value);else if(key==='--tz-asked'&&kind==='kline'&&value==='yes')tzAsked=true;else if(key==='--wait-min'&&kind==='kline')waitMin=Number(value);else fail('CONFIG_INVALID');}
  if(!KINDS.includes(kind))fail('ENDPOINT_NOT_ALLOWED');
  if(kind!=='health'&&(!inputPath||!outputPath))fail('MISSING_PARAMETER');
  if(kind==='health'&&inputPath)fail('INPUT_INVALID');
  let input;
  if(inputPath){try{input=await readPrivateJSON(inputPath,8192);}catch{fail('INPUT_FILE_INVALID');}}
  if(kind==='kline'){validate('kline',input);childGate(input.date);}
  if(kind==='kline'&&!tzAsked){const note=tzToAsk(input.tz);if(note){console.error(note);fail('TZ_ASK_FIRST');}}
  let last='';const progress=p=>{const line=p.status==='queued'?`KLINE_QUEUED ahead=${p.ahead??'?'} eta_sec=${p.eta_sec??'?'}`:`KLINE_RUNNING eta_sec=${p.eta_sec??'?'}`;if(line!==last){console.log(line);last=line;}};   // 只打排队和进度，不打生辰
  const data=kind==='kline'?await callKline(input,{timeoutMs,waitMin,onProgress:progress}):await callAPI(kind,input,{timeoutMs});
  if(outputPath){try{if(kind==='kline')await writePrivateBytes(outputPath,Buffer.from(JSON.stringify(data)+'\n','utf8'));else await writePrivateText(outputPath,JSON.stringify(data,null,2)+'\n');}catch{fail('OUTPUT_FILE_UNAVAILABLE');}}
  // Never print calculated user data or local paths to tool logs.
  console.log(kind==='health'?(data.ready?'API_READY':'API_WARMING'):'RESULT_SAVED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){main(process.argv.slice(2)).catch(e=>{console.error(e instanceof ClientError?e.code:'CLIENT_FAILED');process.exitCode=1;});}
