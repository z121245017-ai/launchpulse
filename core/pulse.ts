import {decimal,instant,ratio} from './schema.ts';
import type {Snapshot} from './schema.ts';
import {validAddress} from './live.ts';

export const windows={m5:300,m15:900,m30:1800,h1:3600,h6:21600,h24:86400} as const;
export type WindowKey=keyof typeof windows;
export const periods=Object.keys(windows) as WindowKey[];
export const label=(w:WindowKey)=>w.slice(1)+w[0];
export const feeds=['new','trending'] as const;
type Feed=typeof feeds[number];
type Reading={volume:number|null;change:number|null};
export interface PulsePool {
  address:string; name:string; venue:string; feed:Feed; ref:string;
  born:number; at:number; reserve:number|null; readings:Record<WindowKey,Reading>;
}
type Fields=Record<string,unknown>;
const object=(v:unknown):Fields=>typeof v==='object'&&v!==null&&!Array.isArray(v)?v as Fields:{};
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;

/** Archived HTTP bodies have a data array. A replay may supply one pool
 * object per JSON line instead. Preserve physical offsets across bad records. */
function entries(source:unknown):Array<{raw:unknown;pointer:string}> {
  if(typeof source==='string'){
    return source.split(/\r?\n/).flatMap((line,i)=>{
      if(!line.trim())return [];
      let raw:unknown;
      try{raw=JSON.parse(line);}catch{raw=null;}
      return [{raw,pointer:'/lines/'+i}];
    });
  }
  const data=object(source).data;
  if(!Array.isArray(data))throw Error('Missing discovery data array');
  return data.map((raw,i)=>({raw,pointer:'/data/'+i}));
}
function pool(raw:unknown,feed:Feed,at:number,ref:string):PulsePool|null {
  const row=object(raw),a=object(row.attributes);
  const address=text(a.address),born=instant(a.pool_created_at);
  if(!validAddress(address)||row.id!=='solana_'+address||born===null||born<0||born>at)return null;
  const venue=text(object(object(object(row.relationships).dex).data).id);
  const volumes=object(a.volume_usd),changes=object(a.price_change_percentage);
  const readings=Object.fromEntries(periods.map(w=>[w,{
    volume:decimal(volumes[w]),change:decimal(changes[w],-100)
  }])) as PulsePool['readings'];
  return {address,feed,ref,at,born,name:text(a.name)||address,venue:venue||'unknown',
    reserve:decimal(a.reserve_in_usd),readings};
}

export function discovery(s:Snapshot,sources:Record<Feed,unknown>) {
  const byAddress=new Map<string,PulsePool>();
  let rejected=0,duplicates=0;
  for(const feed of feeds){
    const at=instant(s.receipts[feed]?.retrieved_at_utc);
    if(at===null||!Number.isSafeInteger(s.asOf)||at>s.asOf)throw Error('Invalid discovery receipt time');
    for(const {raw,pointer} of entries(sources[feed])){
      const record=pool(raw,feed,at,feed+'#'+pointer);
      if(!record){rejected++;continue;}
      const old=byAddress.get(record.address);
      if(old){
        duplicates++;
        // Keep one entire observation, never stitch windows from different times.
        if(old.at>at||old.at===at&&compare(old.ref,record.ref)<=0)continue;
      }
      byAddress.set(record.address,record);
    }
  }
  return {pools:[...byAddress.values()],rejected,duplicates};
}

export const method='Heat = log10(1 + volume in USD) × (1 + min(|price change in %|, 100) / 100). Requires positive reserve and both fields.';
export const flagRule='Flag if the absolute price move is at least 50%, volume reaches 10× reserve, or reserve is zero.';
export const scope='GeckoTerminal Solana new and trending pools, page 1 of each. Windows overlap and may exceed pool age.';
export function measure(p:PulsePool,w:WindowKey){
  const {volume,change}=p.readings[w];
  const turnover=ratio(volume,p.reserve);
  const heat=p.reserve===null||p.reserve===0||volume===null||change===null?null:
    Math.log1p(volume)/Math.LN10*(1+Math.min(Math.abs(change),100)/100);
  const flags:string[]=[];
  if(change!==null&&Math.abs(change)>=50)flags.push(change>0?'Price surge':'Price drop');
  // The quotient can overflow even when both original fields are finite.
  if(volume!==null&&p.reserve!==null&&p.reserve>0&&volume>=10*p.reserve)flags.push('High turnover');
  if(p.reserve===0)flags.push('Zero reserve');
  return {...p,volume,change,heat,turnover,flags,partial:p.at-p.born<windows[w]};
}
export type PulseRow=ReturnType<typeof measure>;
export const sorts={heat:'Heat',volume:'Volume',move:'Absolute move',reserve:'Reserve',born:'Newest'} as const;
export type Order=keyof typeof sorts;
export interface Filters {
  window:WindowKey; sort:Order; feed:Feed|'all'; flagged:boolean; venue:string; search:string;
}
export const defaults:Filters={window:'h24',sort:'heat',feed:'all',flagged:false,venue:'all',search:''};
export const presets={
  all:{...defaults},new:{...defaults,window:'m5',feed:'new'},
  flagged:{...defaults,flagged:true,sort:'move'},volume:{...defaults,sort:'volume'}
} satisfies Record<string,Filters>;

function descending(a:number|null,b:number|null){
  if(a===b)return 0;
  if(a===null)return 1;
  if(b===null)return -1;
  return a>b?-1:1;
}
function metric(r:PulseRow,key:Order){
  return key==='move'?(r.change===null?null:Math.abs(r.change)):r[key];
}
export function select(pools:PulsePool[],filters:Filters){
  const {window,sort,feed,venue,flagged}=filters;
  const q=filters.search.trim().toLowerCase();
  const rows=pools.filter(p=>(venue==='all'||p.venue===venue)&&(feed==='all'||p.feed===feed)
    &&(!q||p.name.toLowerCase().includes(q)||p.address.toLowerCase().includes(q)))
    .map(p=>measure(p,window)).filter(r=>!flagged||r.flags.length>0)
    .sort((a,b)=>descending(metric(a,sort),metric(b,sort))||descending(a.volume,b.volume)||compare(a.address,b.address));
  const measured=rows.filter(r=>r.volume!==null);
  // Sum small amounts first, in the same order for every presentation sort.
  const total=measured.map(r=>r.volume!).sort((a,b)=>a-b).reduce((sum,x)=>sum+x,0);
  return {filters:{...filters},rows,count:rows.length,flagged:rows.filter(r=>r.flags.length).length,
    covered:measured.length,volume:measured.length&&Number.isFinite(total)?total:null};
}
export type Selection=ReturnType<typeof select>;
