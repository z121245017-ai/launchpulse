import { ages,DAY,median,amount,ratio,standard,verifyThresholds } from './schema.ts';
import type { Pool,Snapshot,Thresholds,Observation,Sector } from './schema.ts';
export type State='passing'|'below'|'young'|'followup'|'missing_bar'|'missing_reserve'|'missing_peak';
export const stateLabel:Record<State,string>={passing:'Meets thresholds',below:'Below thresholds',young:'Right-censored · insufficient age',followup:'Right-censored · follow-up ended',missing_bar:'Unobserved · daily candle missing',missing_reserve:'Unobserved · reserve missing',missing_peak:'Unobserved · peak history missing'};
export function series(p:Pool):Observation[]{
  const items=p.reserves.filter(o=>o.t>=p.born&&o.t<=p.at&&amount(o.v));
  if(amount(p.reserve))items.push({t:p.at,v:p.reserve,ref:p.meta+'/attributes/reserve_in_usd'});
  return items.sort((x,y)=>x.t-y.t);
}
export function drawdownAt(history:Observation[],at:Observation){
  const past=history.filter(o=>o.t<=at.t);
  if(new Set(past.map(o=>Math.floor(o.t/DAY))).size<2)return {peak:null,decay:null,ref:null};
  const peak=past.reduce((a,b)=>a.v>=b.v?a:b);
  return {peak:peak.v,decay:peak.v>0?1-at.v/peak.v:null,ref:peak.ref};
}
export function landmark(p:Pool,day:number,limits:Thresholds=standard){
  verifyThresholds(limits);
  if(!Number.isInteger(day)||day<1||day>3650)throw new Error('Invalid landmark day');
  const lo=p.born+day*DAY,hi=lo+DAY,hist=series(p);
  const obs=hist.filter(o=>o.t>=lo&&o.t<hi&&o.t<=p.at).at(-1);
  const bar=obs?p.bars.find(b=>b[0]+DAY===Math.floor(obs.t/DAY)*DAY):undefined;
  // A native TVL point can share the capture second without being a spot observation.
  const spot=obs?.t===p.at && amount(p.reserve);
  const reported=obs&&bar?(spot?p.volume:bar[5]):null;
  const volume=amount(reported)?reported:null;
  const dd=obs?drawdownAt(hist,obs):{peak:null,decay:null,ref:null};
  let state:State;
  if(p.at<lo)state='young';
  else if(!obs){
    const last=p.bars.at(-1);
    state=(!last||last[0]+DAY<lo)&&p.at>=hi?'followup':'missing_reserve';
  }else if(!bar||volume===null)state='missing_bar';
  else if(limits.requirePeak&&dd.decay===null)state='missing_peak';
  else state=obs.v>=limits.reserve&&volume>=limits.volume&&(!limits.requirePeak||obs.v*10>=dd.peak!)?'passing':'below';
  const refs=[p.meta+'/attributes/pool_created_at',p.barsId+'#/data/attributes/ohlcv_list'];
  refs.push(p.meta+'/attributes/reserve_in_usd');
  const native=p.reserves.find(point=>point.ref.includes('#/data/line/'));
  if(native)refs.push(native.ref.split('#')[0]+'#/data/line');
  if(obs)refs.push(obs.ref);
  if(bar)refs.push(p.barsId+'#/data/attributes/ohlcv_list/'+bar[6]+'/5');
  if(spot)refs.push(p.meta+'/attributes/volume_usd/h24');
  if(dd.ref)refs.push(dd.ref);
  return {address:p.address,venue:p.venue,day,state,reserve:obs?.v??null,at:obs?.t??null,volume,peak:dd.peak,decay:dd.decay,refs};
}
export type Result=ReturnType<typeof landmark>;
export function tally(rows:Result[]){
  const n=rows.length,pass=rows.filter(r=>r.state==='passing').length,below=rows.filter(r=>r.state==='below').length;
  const young=rows.filter(r=>r.state==='young').length,followup=rows.filter(r=>r.state==='followup').length;
  const observed=pass+below,unknown=n-observed,missing=n-observed-young-followup;
  const decay=rows.flatMap(r=>r.decay===null?[]:[r.decay]);
  return {n,pass,below,observed,young,followup,missing,unknown,rate:observed?pass/observed:null,lower:n?pass/n:null,upper:n?(pass+unknown)/n:null,medianDecay:median(decay),decayCount:decay.length};
}
export function study(s:Snapshot,limits=standard,venue='all'){
  verifyThresholds(limits);
  if(new Set(s.pools.map(p=>p.address)).size!==s.pools.length)throw Error('Duplicate pool addresses in study');
  const pools=s.pools.filter(p=>venue==='all'||p.venue===venue);
  const venues=[...new Set(pools.map(p=>p.venue))].sort();
  const landmarks=ages.flatMap(day=>pools.map(p=>landmark(p,day,limits)));
  const curve=ages.map(day=>({day,...tally(landmarks.filter(o=>o.day===day))}));
  const groups=venues.flatMap(venue=>[7,30].map(day=>({venue,day,...tally(landmarks.filter(o=>o.venue===venue&&o.day===day))})));
  return {pools,landmarks,curve,groups,limits,venue};
}
export function rotation(s:Snapshot){
  const themes=s.sectors.filter(x=>x.scope==='narrative');
  const memberships=new Map<string,number>();
  for(const sec of themes)for(const m of sec.members)if(m.start&&m.end)memberships.set(m.id,(memberships.get(m.id)??0)+1);
  const measures=themes.map(sec=>{
    let startCap=0,endCap=0,covered=0;
    for(const m of sec.members){if(!m.start||!m.end)continue;const count=memberships.get(m.id)!;startCap+=m.start.v/count;endCap+=m.end.v/count;covered++;}
    return {sec,startCap,endCap,covered};
  });
  const totals=measures.reduce((a,x)=>[a[0]+x.startCap,a[1]+x.endCap],[0,0]);
  return measures.map(({sec,startCap,endCap,covered})=>{
    const startShare=covered&&totals[0]?startCap/totals[0]:null,share=covered&&totals[1]?endCap/totals[1]:null;
    return {id:sec.id,label:sec.label,startCap:covered?startCap:null,endCap:covered?endCap:null,startShare,share,deltaPP:share===null||startShare===null?null:(share-startShare)*100,
      covered,selected:sec.members.length,globalCap:sec.cap,globalVolume:sec.volume,globalChange:sec.change,turnover:ratio(sec.volume,sec.cap),leader:sec.leader};
  }).sort((a,b)=>(b.share??-1)-(a.share??-1)||a.id.localeCompare(b.id)).map((r,i)=>({...r,rank:r.share===null?null:i+1}));
}
export function basketRefs(sectors:Sector[]){
  return [...new Set(sectors.flatMap(s=>s.members.flatMap(m=>[m.candidateRef,m.mintRef,'history-'+m.id+'#/market_caps',...(m.start?[m.start.ref]:[]),...(m.end?[m.end.ref]:[])])))];
}
