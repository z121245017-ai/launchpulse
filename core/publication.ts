import {credits,iso,venueName} from './schema.ts';
import type {Snapshot,Thresholds} from './schema.ts';
import {basketRefs,rotation,study} from './research.ts';
export const esc=(s:unknown)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const pct=(x:number|null,d=1)=>x===null?'—':(x*100).toFixed(d)+'%';
export const pp=(x:number|null)=>x===null?'—':(x>0?'+':'')+x.toFixed(x!==0&&Math.abs(x)<.01?3:2)+' pp';
export const usd=(x:number|null)=>x===null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:Math.abs(x)>=1e6?'compact':'standard',maximumFractionDigits:Math.abs(x)>=1e6?2:0}).format(x);
export function citation(s:Snapshot,ref:string){
  const split=ref.indexOf('#'),id=ref.slice(0,split),pointer=ref.slice(split+1),receipt=s.receipts[id];
  if(split<1||!Object.hasOwn(s.receipts,id)||!receipt||(pointer!==''&&!pointer.startsWith('/')))throw new Error('Missing source receipt '+ref);
  return {id,pointer,...receipt};
}
export interface Claim {prefix:string;value:string;suffix:string;refs:string[]}
export function note(s:Snapshot,limits:Thresholds,venue='all'){
  const rot=rotation(s),allRefs=basketRefs(s.sectors),eligible=rot.filter(r=>r.deltaPP!==null);
  const best=[...eligible].sort((a,b)=>b.deltaPP!-a.deltaPP!)[0],weak=[...eligible].sort((a,b)=>a.deltaPP!-b.deltaPP!)[0];
  const d=study(s,limits,venue),month=d.curve.at(-1)!;
  const claims:Claim[]=[];
  if(best)claims.push({prefix:best.label+' recorded the largest change in the fixed basket, ',value:pp(best.deltaPP),suffix:' of attributed market-cap share over the observation week.',refs:allRefs});
  if(weak&&weak.id!==best?.id)claims.push({prefix:weak.label+' moved ',value:pp(weak.deltaPP),suffix:' on the same paired observations. This change measures relative capitalization, not investor deposits or withdrawals.',refs:allRefs});
  if(best){const sec=s.sectors.find(g=>g.id===best.id)!;
    if(sec.change!==null)claims.push({prefix:'Separately, the published '+sec.name+' category changed ',value:(sec.change>0?'+':'')+sec.change.toFixed(2)+'%',suffix:' in capitalization over the latest reported day. This provider category includes assets across chains.',refs:[sec.ref+'/market_cap_change_24h']});}
  const monthRows=d.landmarks.filter(r=>r.day===30);
  if(monthRows.length)claims.push({prefix:'In the '+(venue==='all'?'selected multi-venue':venueName(venue))+' pool sample, ',value:month.pass+' of '+month.observed+' observed at age 30 days',suffix:' met the current definition. Unobserved cases stay outside this denominator.',refs:[...new Set(monthRows.flatMap(r=>r.refs))]});
  if(!claims.length)throw new Error('No research evidence for a note');
  const window=iso(s.startAnchor).slice(0,10)+' to '+iso(s.anchor).slice(0,10)+' UTC';
  return {window,claims,limits,venue,windowRefs:allRefs};
}
export function noteText(s:Snapshot,n:ReturnType<typeof note>,format:'md'|'txt'|'thread'){
  const foot=(ref:string)=>{const c=citation(s,ref);return c.url+' | '+c.retrieved_at_utc+' | '+c.pointer+' | SHA-256 '+c.sha256;};
  const refs=[...new Set(n.claims.flatMap(c=>c.refs).concat(n.windowRefs))];
  const id=new Map(refs.map((ref,i)=>[ref,'S'+(i+1)]));
  if(format==='thread'){
    const count=n.claims.length+1;
    const posts=n.claims.map((c,i)=>(i+1)+'/'+count+' '+c.prefix+c.value+c.suffix+' [E'+(i+1)+']');
    posts.push(count+'/'+count+' Source receipts for every claim are in the accompanying LaunchPulse weekly note. '+credits.attribution+' '+credits.attributionUrl+' · '+credits.onchainAttribution+' '+credits.onchainUrl);
    return posts.join('\n\n')+'\n';
  }
  const md=format==='md';const link=(text:string,anchor:string)=>md?'['+text+'](#'+anchor+')':text+' ['+anchor+']';
  const evidenceIds=(list:string[])=>list.map(ref=>{const key=id.get(ref)!;return md?'['+key+'](#'+key.toLowerCase()+')':key;}).join(', ');
  const bibliography=refs.map(ref=>{const key=id.get(ref)!,r=citation(s,ref);return md?'<a id="'+key.toLowerCase()+'"></a> **'+key+'** [Provider endpoint]('+r.url+') · '+r.retrieved_at_utc+' · `'+r.pointer+'` · SHA-256 `'+r.sha256+'`':key+' '+foot(ref);}).join('\n\n');
  const ledger=n.claims.map((c,i)=>(md?'<a id="e'+(i+1)+'"></a> ':'')+'E'+(i+1)+' '+evidenceIds(c.refs)).join('\n\n');
  return (md?'# ':'')+'LaunchPulse weekly field note\n\n'+link(n.window,'window')+'\n\n'+n.claims.map((c,i)=>c.prefix+link(c.value,'e'+(i+1))+c.suffix).join('\n\n')+
    '\n\nDefinition used for the pool claim: reserve >= $'+n.limits.reserve+', trailing volume >= $'+n.limits.volume+', observed-peak test '+(n.limits.requirePeak?'on':'off')+'. User-selected parameters.\n\n'+(md?'<a id="window"></a> ':'')+'Window anchors: '+evidenceIds(n.windowRefs)+'\n\n'+ledger+'\n\n'+bibliography+'\n\n'+credits.attribution+' · '+credits.attributionUrl+' · '+credits.onchainAttribution+' · '+credits.onchainUrl+'\n';
}
export type Cell=string|number|boolean|null;
export type Tables=Record<string,Record<string,Cell>[]>;
export function tables(s:Snapshot,t:Thresholds,venue='all'):Tables{
 const st=study(s,t,venue),rot=rotation(s);
 return {parameters:[{...t,venue,asOf:iso(s.asOf),startAnchor:iso(s.startAnchor),endAnchor:iso(s.anchor),unit:'USD',dayDefinition:'floor elapsed UTC seconds / 86400',capWeight:'equal split across selected narrative memberships',...credits}],
 ageCurve:st.curve.map(r=>({...r})),venues:st.groups.map(r=>({...r})),
 outcomes:st.landmarks.map(({refs,...r})=>({...r,sourceRefs:JSON.stringify(refs)})),
 pools:st.pools.map(p=>({address:p.address,name:p.name,venue:p.venue,born:iso(p.born),received:iso(p.at),meta:p.meta,currentReserve:p.reserve,rollingVolume:p.volume,dailyBars:p.bars.length,base:p.base,quote:p.quote,sampling:p.sample})),
 candles:st.pools.flatMap(p=>p.bars.map(([time,open,high,low,close,volume,index])=>({address:p.address,time,open,high,low,close,volume,source:p.barsId+'#/data/attributes/ohlcv_list/'+index}))),
 reserveHistory:st.pools.flatMap(p=>[...p.reserves,...(p.reserve!==null?[{t:p.at,v:p.reserve,ref:p.meta+'/attributes/reserve_in_usd'}]:[])].map(o=>({address:p.address,...o}))),
 narratives:rot.map(({leader,...r})=>({...r,representative:leader?.address??null,source:s.sectors.find(x=>x.id===r.id)!.ref})),
 categories:s.sectors.map(g=>({id:g.id,name:g.name,scope:g.scope,globalCap:g.cap,volume:g.volume,change:g.change,ref:g.ref,updated:g.updated})),
 members:s.sectors.flatMap(g=>g.members.map(m=>({sector:g.id,id:m.id,mint:m.mint,start:m.start?.v??null,end:m.end?.v??null,startRef:m.start?.ref??null,endRef:m.end?.ref??null,rankSource:m.candidateRef,mintSource:m.mintRef}))),
 representatives:s.sectors.flatMap(g=>g.leader?[{sector:g.id,...g.leader}]:[]),
 receipts:Object.entries(s.receipts).map(([id,r])=>({id,...r}))};
}
export function csv(t:Tables){
 const quote=(v:string)=>'"'+v.replaceAll('"','""')+'"';const fields=[...new Set(Object.values(t).flatMap(rows=>rows.flatMap(Object.keys)))];
 const out=[['table','row','credit_url',...fields].map(quote).join(',')];
 for(const [name,rows] of Object.entries(t))rows.forEach((r,i)=>out.push([name,String(i),credits.attributionUrl,...fields.map(k=>Object.hasOwn(r,k)?JSON.stringify(r[k]):'')].map(quote).join(',')));
 return out.join('\r\n')+'\r\n';
}
