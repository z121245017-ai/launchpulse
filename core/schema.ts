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
export function verifyThresholds(t:Thresholds){
  if(typeof t.requirePeak!=='boolean'||![t.reserve,t.volume].every(v=>Number.isFinite(v)&&v>=0&&v<=1e12))throw new Error('Enter a finite non-negative USD threshold, at most one trillion.');
}
export const iso=(t:number)=>new Date(t*1000).toISOString().replace('.000Z','Z');
export const venueName=(v:string)=>({'pumpswap':'PumpSwap','raydium':'Raydium','raydium-clmm':'Raydium CLMM','orca':'Orca','meteora':'Meteora DLMM','meteora-dbc':'Meteora DBC','meteora-damm-v2':'Meteora DAMM v2'}[v]??v);
export function median(values:number[]) {if(!values.length)return null;const a=[...values].sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;}
