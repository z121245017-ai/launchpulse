import {citation,csv} from './publication.ts';
import {credits,iso} from './schema.ts';
import type {Snapshot} from './schema.ts';
import {flagRule,method,scope,label,sorts} from './pulse.ts';
import type {Selection} from './pulse.ts';

export const formats={json:'application/json',md:'text/markdown',csv:'text/csv'} as const;
export type Format=keyof typeof formats;
export function pulseTables(s:Snapshot,view:Selection) {
  const {filters,rows,count,flagged,covered,volume}=view;
  const w=filters.window;
  const parameters=[{...filters,edition:iso(s.asOf),count,flagCount:flagged,volumeCount:covered,
    totalUsd:volume,method,flagRule,scope,...credits}];
  const pools=rows.map((r,i)=>{
    if(!/^(?:new|trending)#\/data\/\d+$/.test(r.ref))throw Error('A brief requires archived source pointers');
    const {id,pointer}=citation(s,r.ref);
    const base=id+'#'+pointer+'/attributes/';
    return {position:i+1,name:r.name,address:r.address,venue:r.venue,feed:r.feed,
      created:iso(r.born),captured:iso(r.at),shortHistory:r.partial,
      volumeUsd:r.volume,priceChangePct:r.change,reserveUsd:r.reserve,turnover:r.turnover,heat:r.heat,
      flags:r.flags.join(' · '),source:r.ref,volumeRef:base+'volume_usd/'+w,
      changeRef:base+'price_change_percentage/'+w,reserveRef:base+'reserve_in_usd'};
  });
  const receipts=[...new Set(rows.map(r=>r.feed))].map(id=>({id,...s.receipts[id]}));
  return {parameters,pools,receipts};
}

const clean=(s:string)=>s.replace(/\s+/g,' ').replace(/[\\`*_\[\]<>|&~#!()]/g,'\\$&');
const dollars=(n:number|null)=>n===null?'—':n>0&&n<0.01?'<$0.01':
  '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const percent=(n:number|null)=>n===null?'—':(n>0?'+':'')+n+'%';
function markdown({parameters:[p],pools,receipts}:ReturnType<typeof pulseTables>){
  const w=label(p.window);
  const lines=[
    '# LaunchPulse · Solana pool brief','',
    'Frozen edition '+p.edition+' · '+w+' window · sorted by '+sorts[p.sort].toLowerCase()+'.','',
    p.count+' pools matched. '+p.flagCount+' flagged. Reported volume totals '+dollars(p.totalUsd)+
      ' across '+p.volumeCount+' measured pools.','',
    'Feed '+p.feed+' · venue '+clean(p.venue)+' · '+(p.flagged?'flagged only':'all signals')+
      (p.search?' · search '+clean(p.search):''), '',
  ];
  const first=pools[0];
  if(first)lines.push('**'+clean(first.name)+'** led this selection with '+dollars(first.volumeUsd)+
    ' in reported '+w+' volume and a price change of '+percent(first.priceChangePct)+'.','');
  lines.push(p.scope,'',p.method,'',p.flagRule,'',
    'A dagger marks a pool younger than the window. A dash indicates unavailable data.','',
    '| # | Pool | Venue | Volume | Price Δ | Reserve | Heat | Signals | Source |',
    '|---:|---|---|---:|---:|---:|---:|---|---|');
  for(const r of pools)lines.push('| '+[r.position,clean(r.name)+(r.shortHistory?' †':''),clean(r.venue),
    dollars(r.volumeUsd),percent(r.priceChangePct),dollars(r.reserveUsd),r.heat?.toFixed(3)??'—',
    r.flags||'None','`'+r.source+'`'].join(' | ')+' |');
  lines.push('','## Evidence','',
    'Each source points to its original pool, including `attributes/address` and `attributes/pool_created_at`. '+
    'Read `attributes/volume_usd/'+p.window+'`, `attributes/price_change_percentage/'+p.window+
    '` and `attributes/reserve_in_usd` under that pointer.','');
  for(const r of receipts)lines.push('- ['+r.id+']('+r.url+') · '+r.retrieved_at_utc+' · SHA-256 `'+r.sha256+'`');
  lines.push('','['+credits.attribution+']('+credits.attributionUrl+') · ['+credits.onchainAttribution+']('+credits.onchainUrl+')','');
  return lines.join('\n');
}
export function brief(s:Snapshot,view:Selection,format:Format){
  if(!view.count)throw Error('No matching pools to publish');
  const tables=pulseTables(s,view);
  if(format==='md')return markdown(tables);
  return format==='csv'?csv(tables):JSON.stringify(tables,null,2)+'\n';
}
