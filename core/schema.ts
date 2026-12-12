export type Bar=[number,number,number,number,number,number,number];
export interface Receipt {url:string; retrieved_at_utc:string; sha256:string; file:string}
export interface Observation {t:number;v:number;ref:string}
export interface Pool {address:string;name:string;venue:string;born:number;at:number;meta:string;barsId:string;base:string;quote:string;reserve:number|null;volume:number|null;bars:Bar[];reserves:Observation[];sample:string}
export interface Member {id:string;name:string;mint:string;candidateRef:string;mintRef:string;start:Observation|null;end:Observation|null}
export interface Sector {id:string;label:string;name:string;scope:'benchmark'|'narrative';cap:number|null;volume:number|null;change:number|null;updated:string;ref:string;members:Member[];leader:{coin:string;name:string;venue:string;address:string;ref:string}|null}
export interface Snapshot {version:number;asOf:number;anchor:number;startAnchor:number;pools:Pool[];sectors:Sector[];receipts:Record<string,Receipt>}
export interface Thresholds {reserve:number;volume:number;requirePeak:boolean}
export const standard:Thresholds={reserve:10000,volume:1000,requirePeak:false};
export const DAY=86400;
export const ages=[1,3,7,14,21,30] as const;
export const credits={attribution:'Data provided by CoinGecko',attributionUrl:'https://www.coingecko.com/',onchainAttribution:'On-chain data provided by GeckoTerminal',onchainUrl:'https://www.geckoterminal.com/'};
/** Decimal fields may be JSON numbers or provider decimal strings. Never coerce arrays or booleans. */
export function decimal(value:unknown, floor=0):number|null {
  if(typeof value==='string'){
    const text=value.trim();
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text))return null;
    value=Number(text);
    if(value===0 && /[1-9]/.test(text.split(/e/i)[0]))return null; // underflow
  }
  return typeof value==='number' && Number.isFinite(value) && value>=floor ? value : null;
}
export function amount(value:unknown):value is number {
  return typeof value==='number' && Number.isFinite(value) && value>=0;
}
export function ratio(n:number|null,d:number|null) {
  if(!amount(n)||!amount(d)||d===0)return null;
  const value=n/d;
  return Number.isFinite(value)?value:null;
}
/** Only explicit offsets are reproducible across readers' time zones. */
export function instant(value:unknown):number|null {
  if(typeof value!=='string')return null;
  const parts=/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.exec(value);
  if(!parts)return null;
  const time=Date.parse(value);
  if(!Number.isFinite(time)||new Date(parts[1]).toISOString().slice(0,10)!==parts[1])return null;
  return Math.floor(time/1000);
}
export function verifyThresholds(t:Thresholds){
  if(typeof t.requirePeak!=='boolean'||![t.reserve,t.volume].every(v=>Number.isFinite(v)&&v>=0&&v<=1e12))throw new Error('Enter a finite non-negative USD threshold, at most one trillion.');
}
export const iso=(t:number)=>new Date(t*1000).toISOString().replace('.000Z','Z');
export const venueName=(v:string)=>({'pump-fun':'Pump.fun','fluxbeam':'FluxBeam','pumpswap':'PumpSwap','raydium':'Raydium','raydium-clmm':'Raydium CLMM','orca':'Orca','meteora':'Meteora DLMM','meteora-dbc':'Meteora DBC','meteora-damm-v2':'Meteora DAMM v2'}[v]??v);
export function median(values:number[]) {if(!values.length)return null;const a=[...values].sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(Number.isFinite(a[i-1]+a[i])?(a[i-1]+a[i])/2:a[i-1]/2+a[i]/2);}
