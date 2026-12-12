import {DAY,decimal,instant} from './schema.ts';
import type {Pool,Receipt,Snapshot} from './schema.ts';
export type Access={mode:'public'|'demo'|'analyst';key:string};
type Read=typeof fetch;
const GT='https://api.geckoterminal.com/api/v2',CG='https://api.coingecko.com/api/v3',PRO='https://pro-api.coingecko.com/api/v3';
export function validAddress(s:string){
 if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s))return false;
 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;
 for(const c of s)n=n*58n+BigInt(alphabet.indexOf(c));
 return (s.match(/^1*/)?.[0].length??0)+Math.ceil((n===0n?0:n.toString(2).length)/8)===32;
}
function pause(ms:number,s?:AbortSignal){return new Promise<void>((resolve,reject)=>{if(s?.aborted){reject(Error('Canceled'));return;}const cancel=()=>{clearTimeout(id);reject(Error('Canceled'));};const id=setTimeout(()=>{s?.removeEventListener('abort',cancel);resolve();},ms);s?.addEventListener('abort',cancel,{once:true});});}
export async function readPublic(service:'chain'|'market',path:string,a:Access,notify:(v:string)=>void,signal?:AbortSignal,fetcher:Read=fetch,backoff=1200){
 if(!path.startsWith('/')||path.includes('..')||path.includes('://'))throw Error('Unexpected data route');
 if(a.mode!=='public'&&!a.key.trim())throw Error('Enter a key for the selected access mode');
 const host=a.mode==='analyst'?PRO:CG;const url=(service==='chain'?(a.mode==='public'?GT:host+'/onchain'):host)+path;
 const headers:Record<string,string>={};if(a.mode!=='public')headers[a.mode==='demo'?'x-cg-demo-api-key':'x-cg-pro-api-key']=a.key.trim();
 for(let i=0;i<2;i++){
   if(signal?.aborted)throw Error('Canceled');
   const timer=new AbortController(),id=setTimeout(()=>timer.abort(),12000);
   let resp:Response;let body:ArrayBuffer|undefined;
   try{resp=await fetcher(url,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers,signal:signal?AbortSignal.any([signal,timer.signal]):timer.signal});if(resp.ok)body=await resp.arrayBuffer();}
   catch(e){if(signal?.aborted)throw Error('Canceled');if(timer.signal.aborted)throw Error('Provider timed out');throw e;}finally{clearTimeout(id);}
   if(resp.status===429&&i===0){const ra=resp.headers.get('Retry-After');let ms=ra!==null&&ra.trim()!==''?(Number.isFinite(Number(ra))?Number(ra)*1000:Date.parse(ra)-Date.now()):backoff;
     if(!Number.isFinite(ms))ms=backoff;if(ms>12000)throw Error('Rate limited; provider requests a later retry');notify('Rate limited. Waiting before one retry…');await pause(Math.max(0,ms),signal);continue;}
   if(!resp.ok||!body)throw Error('Provider HTTP '+resp.status);
   const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',body)),b=>b.toString(16).padStart(2,'0')).join('');
   const receipt:Receipt={url,retrieved_at_utc:new Date().toISOString(),sha256,file:''};
   return {doc:JSON.parse(new TextDecoder().decode(body)),receipt,id:'live-'+sha256.slice(0,18)};
 }
 throw Error('Rate limited');
}
/** The research desk can fall back locally. Transport functions still require
 * credentials in keyed modes and never silently switch to a public host. */
export async function readDesk(frozen:Snapshot, current:Snapshot, address:string|null, access:Access,
  notify:(message:string)=>void, options:{offline?:boolean;signal?:AbortSignal;fetcher?:Read}={}) {
  const {offline,signal,fetcher}=options;
  if(signal?.aborted)throw Error('Canceled');
  if(address!==null&&!validAddress(address))throw Error('Enter a 32-byte Solana pool address');
  const missing=access.mode!=='public'&&!access.key.trim();
  if(offline||missing){
    const pool=address===null?null:frozen.pools.find(p=>p.address===address);
    if(address!==null&&!pool)throw Error('Pool is outside the frozen cache');
    const snapshot=pool?{...frozen,pools:[pool]}:frozen;
    return {snapshot,cached:true,reason:missing?'No API key':'Offline mode'};
  }
  const snapshot=address===null
    ?await liveCategories(current,access,notify,signal,fetcher)
    :await livePool({...current,pools:frozen.pools},address,access,notify,signal,fetcher);
  return {snapshot,cached:false,reason:''};
}

export async function livePool(s:Snapshot,address:string,a:Access,notify:(v:string)=>void,signal?:AbortSignal,fetcher:Read=fetch){
 if(!validAddress(address))throw Error('Enter a 32-byte Solana pool address');
 const path='/networks/solana/pools/'+address;
 const meta=await readPublic('chain',path,a,notify,signal,fetcher),m=meta.doc.data,att=m?.attributes;
 if(m?.id!=='solana_'+address||att?.address!==address)throw Error('Pool identity does not match');
 const at=Math.floor(Date.parse(meta.receipt.retrieved_at_utc)/1000),cut=Math.floor(at/DAY)*DAY;
 const candle=await readPublic('chain',path+'/ohlcv/day?aggregate=1&limit=100&before_timestamp='+(cut-1)+'&currency=usd&token=base&include_empty_intervals=false',a,notify,signal,fetcher);
 const mint=(k:string)=>String(m.relationships[k+'_token'].data.id).replace(/^solana_/,'');
 if(candle.doc.meta?.base?.address!==mint('base')||candle.doc.meta?.quote?.address!==mint('quote'))throw Error('OHLCV token identity mismatch');
 const born=instant(att.pool_created_at);
 if(born===null||born>at)throw Error('Missing pool creation time');
 const num=(v:unknown)=>{if(v==null||(typeof v==='string'&&!v.trim()))return null;const n=decimal(v);if(n===null)throw Error('Invalid provider amount');return n;};
 const bars:Pool['bars']=[];const list=candle.doc.data?.attributes?.ohlcv_list;if(!Array.isArray(list))throw Error('Missing OHLCV response');
 list.forEach((b:number[],i:number)=>{if(!Array.isArray(b)||b.length!==6||!b.every(Number.isFinite)||b[0]%DAY||b[0]>=cut||Math.min(...b.slice(1))<0||b[2]<Math.max(b[1],b[4])||b[3]>Math.min(b[1],b[4]))throw Error('Invalid completed OHLCV');
   if(b[0]+DAY>born)bars.push([b[0],b[1],b[2],b[3],b[4],b[5],i]);});
 bars.sort((x,y)=>x[0]-y[0]);if(new Set(bars.map(b=>b[0])).size!==bars.length)throw Error('Duplicate candle');
 const known=s.pools.find(p=>p.address===address);
 const history=known?[...known.reserves,...(known.reserve!==null&&known.at<at?[{t:known.at,v:known.reserve,ref:known.meta+'/attributes/reserve_in_usd'}]:[])]:[];
 const pool:Pool={name:String(att.name),address,venue:m.relationships.dex.data.id,born,at,meta:meta.id+'#/data',barsId:candle.id,base:mint('base'),quote:mint('quote'),reserve:num(att.reserve_in_usd),volume:num(att.volume_usd?.h24),bars,reserves:history,sample:'user-selected live address'};
 return {...s,pools:[pool],asOf:Math.max(s.asOf,at),receipts:{...s.receipts,[meta.id]:meta.receipt,[candle.id]:candle.receipt}};
}
export async function liveCategories(s:Snapshot,a:Access,notify:(v:string)=>void,signal?:AbortSignal,fetcher:Read=fetch){
 const r=await readPublic('market','/coins/categories',a,notify,signal,fetcher);
 if(!Array.isArray(r.doc))throw Error('Invalid categories response');
 const sectors=s.sectors.map(sec=>{const i=r.doc.findIndex((row:{id:string})=>row.id===sec.id);if(i<0)throw Error('Provider omitted a selected category');
   const x=r.doc[i];for(const [k,v] of Object.entries({cap:x.market_cap,volume:x.volume_24h,change:x.market_cap_change_24h})){if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)||(k!=='change'&&v<0)))throw Error('Invalid category value');}
   return {...sec,cap:x.market_cap,volume:x.volume_24h,change:x.market_cap_change_24h,updated:x.updated_at,ref:r.id+'#/'+i};});
 return {...s,sectors,asOf:Math.max(s.asOf,Math.floor(Date.parse(r.receipt.retrieved_at_utc)/1000)),receipts:{...s.receipts,[r.id]:r.receipt}};
}
