import {readFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {readDesk} from '../core/live.ts';
const {values:v}=parseArgs({options:{mode:{type:'string',default:'public'},pool:{type:'string'},categories:{type:'boolean'},offline:{type:'boolean'},help:{type:'boolean'}}});
if(v.help){console.log('npm run live -- --mode public|demo|analyst [--offline] --categories | --pool ADDRESS');process.exit(0);}
if(!['public','demo','analyst'].includes(v.mode)||Boolean(v.pool)===Boolean(v.categories))throw Error('Select one valid access mode and exactly one of --pool or --categories');
const key=v.mode==='public'?'':(process.env[v.mode==='analyst'?'COINGECKO_ANALYST_API_KEY':'COINGECKO_DEMO_API_KEY']||'');
if(v.mode!=='public'&&!key.trim())console.error('Missing environment key. Using the frozen cache only.');
const frozen=JSON.parse(readFileSync(new URL('../data/snapshot.json',import.meta.url),'utf8'));
const access={mode:v.mode,key},status=m=>console.error(m);
const {snapshot:s,cached}=await readDesk(frozen,frozen,v.pool??null,access,status,{offline:v.offline});
const ids=new Set(v.pool?[s.pools[0].meta.split('#')[0],s.pools[0].barsId]:['categories']);
const capture={mode:v.mode,source:cached?'frozen':'live',asOf:new Date(s.asOf*1000).toISOString(),
  receipts:Object.entries(s.receipts).filter(([id])=>cached?ids.has(id):id.startsWith('live-')).map(([id,r])=>({id,...r}))};
if(v.pool){const p=s.pools[0];capture.pool={address:p.address,name:p.name,rollingVolumeUsd:p.volume,reserveUsd:p.reserve,closedDailyBars:p.bars.length};}
else capture.categories=s.sectors.map(p=>({id:p.id,providerMarketCap:p.cap,providerVolume24h:p.volume,providerChange24h:p.change}));
console.log(JSON.stringify(capture,null,2));
