import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {it,expect,vi} from 'vitest';
import {readDesk} from '../core/live.ts';
import type {Snapshot} from '../core/schema.ts';

const frozen:Snapshot=JSON.parse(readFileSync('data/snapshot.json','utf8'));
const current={...frozen,asOf:frozen.asOf+3600,pools:frozen.pools.slice(0,1)};
const second=frozen.pools[1].address;
const pub={mode:'public',key:''} as const;
const noNetwork=()=>vi.fn(async()=>{throw Error('Unexpected transport');});

it.each(['demo','analyst'] as const)('uses the original category tape on an empty %s key',async mode=>{
  const fetcher=noNetwork();
  const result=await readDesk(frozen,current,null,{mode,key:' \t '},()=>{},{fetcher});
  expect(result).toMatchObject({cached:true,reason:'No API key'});
  expect(result.snapshot).toBe(frozen);
  expect(fetcher).not.toHaveBeenCalled();
});
it.each(['demo','analyst'] as const)('isolates exactly the cached address with no %s key',async mode=>{
  const fetcher=noNetwork();
  const {snapshot}=await readDesk(frozen,current,second,{mode,key:''},()=>{},{fetcher});
  expect(snapshot.pools).toEqual([frozen.pools[1]]);
  expect(snapshot.asOf).toEqual(frozen.asOf);
  expect(frozen.pools).toHaveLength(57);
  expect(fetcher).not.toHaveBeenCalled();
});
it('blocks public reads when the file edition is offline',async()=>{
  const fetcher=noNetwork();
  const result=await readDesk(frozen,current,null,pub,()=>{},{offline:true,fetcher});
  expect(result.reason).toBe('Offline mode');
  expect(fetcher).not.toHaveBeenCalled();
});
it('does not mislabel the current pool as a cache hit for an unknown address',async()=>{
  const fetcher=noNetwork();
  await expect(readDesk(frozen,current,'1'.repeat(32),pub,()=>{},{offline:true,fetcher})).rejects.toThrow('outside');
  expect(fetcher).not.toHaveBeenCalled();
});
it('validates an address before attempting cache lookup',async()=>{
  await expect(readDesk(frozen,current,'',pub,()=>{},{offline:true})).rejects.toThrow('32-byte');
});
it('does not retain a supplied key in a cached result',async()=>{
  const result=await readDesk(frozen,current,second,{mode:'analyst',key:'fixture-only'},()=>{},{offline:true});
  expect(JSON.stringify(result)).not.toContain('fixture-only');
});
it('cancellation wins over a cache hit',async()=>{
  await expect(readDesk(frozen,current,second,pub,()=>{},{offline:true,signal:AbortSignal.abort()})).rejects.toThrow('Canceled');
});
it('keeps explicit online public mode and adds a hashed receipt via a stub',async()=>{
  const fetcher=vi.fn(async()=>new Response(readFileSync('data/raw/categories.json','utf8')));
  const {snapshot,cached}=await readDesk(frozen,current,null,pub,()=>{},{fetcher});
  expect(cached).toBe(false);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(snapshot.pools).toBe(current.pools);
  expect(snapshot.sectors[0].ref).toMatch(/^live-/);
});
it('returns only the cached pool and its two receipts from the offline CLI',()=>{
  const run=spawnSync(process.execPath,['scripts/live-read.mjs','--offline','--pool',second],{encoding:'utf8'});
  expect(run.status).toBe(0);
  const doc=JSON.parse(run.stdout);
  expect(doc).toMatchObject({source:'frozen',pool:{address:second}});
  expect(doc.receipts.map((r:{id:string})=>r.id).sort()).toEqual([frozen.pools[1].meta.split('#')[0],frozen.pools[1].barsId].sort());
});
it('labels a CLI empty key fallback explicitly',()=>{
  const run=spawnSync(process.execPath,['scripts/live-read.mjs','--mode','demo','--categories'],{encoding:'utf8',env:{COINGECKO_DEMO_API_KEY:''}});
  expect(run.status).toBe(0);
  expect(JSON.parse(run.stdout)).toMatchObject({source:'frozen',receipts:[{sha256:frozen.receipts.categories.sha256}]});
  expect(run.stderr).toContain('Missing environment key');
});
