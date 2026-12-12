import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {expect, it, describe, vi, afterEach} from 'vitest';
import {DAY, median, standard} from '../core/schema.ts';
import type {Pool, Snapshot} from '../core/schema.ts';
import {landmark, rotation, study, tally} from '../core/research.ts';
import {livePool, readPublic} from '../core/live.ts';
import {citation} from '../core/publication.ts';

const s:Snapshot=JSON.parse(readFileSync('data/snapshot.json','utf8'));
const p:Pool={...s.pools[0],born:0,at:7*DAY,bars:[[6*DAY,1,2,1,2,1200,0]],reserves:[],reserve:12000,volume:1500};
const point={t:p.at,v:25000,ref:'native#/data/line/0/liquidity'};

describe('Independent landmark and denominator checks',()=>{
  it.each([
    [7*DAY-1,'young'],[7*DAY,'passing'],[8*DAY-1,'passing'],[8*DAY,'missing_reserve']
  ] as const)('evaluates half-open day 7 at second %d',(at,state)=>{
    expect(landmark({...p,at},7).state).toBe(state);
  });
  it('uses elapsed seconds after a non-midnight birth',()=>{
    expect(landmark({...p,born:1},7).state).toBe('young');
    expect(landmark({...p,born:1,at:p.at+1},7).state).toBe('passing');
  });
  it('pairs a native observation at capture time with the closed day, even when h24 is zero',()=>{
    const row=landmark({...p,reserves:[point],reserve:null,volume:0},7);
    expect(row).toMatchObject({volume:1200,state:'passing'});
    expect(row.refs).not.toContain(p.meta+'/attributes/volume_usd/h24');
  });
  it('prefers actual spot when native and spot coexist at the same second',()=>{
    expect(landmark({...p,reserves:[point],volume:0},7)).toMatchObject({reserve:12000,volume:0,state:'below'});
  });
  it('excludes a reserve one second after capture',()=>{
    expect(landmark({...p,reserve:null,reserves:[{...point,t:p.at+1}]},7).reserve).toBeNull();
  });
  it('excludes pre-creation liquidity from peak history',()=>{
    const x=landmark({...p,reserves:[{...point,t:-1}]},7,{...standard,requirePeak:true});
    expect(x.state).toBe('missing_peak');
  });
  it('rejects duplicate addresses before filtering a study',()=>{
    expect(()=>study({...s,pools:[p,{...p,venue:'other'}]},standard,p.venue)).toThrow(/duplicate/i);
  });
  it.each([NaN,Infinity,-1])('never counts a corrupt reserve %s as measured',reserve=>{
    const row=landmark({...p,reserve},7);
    expect(row).toMatchObject({reserve:null,state:'missing_reserve'});
    expect(tally([row]).observed).toBe(0);
  });
  it.each([NaN,Infinity,-1])('never counts a corrupt spot volume %s as measured',volume=>{
    expect(landmark({...p,volume},7)).toMatchObject({volume:null,state:'missing_bar'});
  });
  it('excludes negative daily volume at a historical landmark',()=>{
    const row=landmark({...p,at:p.at+DAY,bars:[[6*DAY,1,1,1,1,-1,0]],reserves:[point]},7);
    expect(row.state).toBe('missing_bar');
  });
  it('preserves true zero at both zero floors',()=>{
    expect(landmark({...p,reserve:0,volume:0},7,{reserve:0,volume:0,requirePeak:false}).state).toBe('passing');
  });
  it('keeps an even median finite at the numeric limit',()=>{
    expect(median([Number.MAX_VALUE,Number.MAX_VALUE])).toBe(Number.MAX_VALUE);
  });
  it('marks overflowing global turnover unavailable',()=>{
    expect(rotation({...s,sectors:[{...s.sectors[0],cap:Number.MIN_VALUE,volume:1}]})[0].turnover).toBeNull();
  });
  it('does not accept an inherited property as a source receipt',()=>{
    expect(()=>citation(s,'constructor#/data')).toThrow();
  });
  it.each(['','   ','0x10'])('rejects ambiguous CLI threshold %j instead of silently lowering the floor',v=>{
    const cli=spawnSync(process.execPath,['core/cli.ts','--volume',v],{encoding:'utf8'});
    expect(cli.status).not.toBe(0);
    expect(cli.stdout).toBe('');
  });
});

const pub={mode:'public',key:''} as const;
function captured(fields:Record<string,unknown>,rows:unknown=[]){
  const [id,i]=p.meta.split('#/data/');
  const meta=JSON.parse(readFileSync('data/'+s.receipts[id].file,'utf8')).data[Number(i)];
  Object.assign(meta.attributes,fields);
  const bars={meta:{base:{address:p.base},quote:{address:p.quote}},data:{attributes:{ohlcv_list:rows}}};
  const replies=[{data:meta},bars];
  vi.useFakeTimers({now:s.asOf*1000,toFake:['Date']});
  return livePool(s,p.address,pub,()=>{},undefined,async()=>new Response(JSON.stringify(replies.shift())));
}
afterEach(()=>vi.useRealTimers());
describe('Provider data boundaries on isolated transports',()=>{
  it('leaves whitespace missing without changing a real zero',async()=>{
    const next=await captured({reserve_in_usd:'  ',volume_usd:{h24:'0'}});
    expect(next.pools[0]).toMatchObject({reserve:null,volume:0});
  });
  it.each([false,true,[],{},'0x10','1e999','-2'].map(value=>({value})))('rejects non-USD $value',async({value})=>{
    await expect(captured({reserve_in_usd:value})).rejects.toThrow('Invalid provider amount');
  });
  it('rejects an unzoned creation time',async()=>{
    await expect(captured({pool_created_at:'2026-12-01T12:00:00'})).rejects.toThrow('creation time');
  });
  it('rejects a future birth by one second',async()=>{
    await expect(captured({pool_created_at:new Date((s.asOf+1)*1000).toISOString()})).rejects.toThrow('creation time');
  });
  it('rejects an impossible calendar date',async()=>{
    await expect(captured({pool_created_at:'2026-02-30T12:00:00Z'})).rejects.toThrow('creation time');
  });
  it('rejects a non-array daily row with the provider diagnostic',async()=>{
    await expect(captured({},[null])).rejects.toThrow('Invalid completed OHLCV');
  });
  it('refuses a UTC candle starting at the current midnight',async()=>{
    await expect(captured({},[[s.anchor,1,1,1,1,20]])).rejects.toThrow('Invalid completed OHLCV');
  });
  it('accepts the candle ending at the current midnight',async()=>{
    expect((await captured({},[[s.anchor-DAY,1,1,1,1,0]])).pools[0].bars).toEqual([[s.anchor-DAY,1,1,1,1,0,0]]);
  });
  it('does not dispatch an already canceled read',async()=>{
    const send=vi.fn(async()=>new Response('{}'));
    await expect(readPublic('chain','/test',pub,()=>{},AbortSignal.abort(),send)).rejects.toThrow('Canceled');
    expect(send).not.toHaveBeenCalled();
  });
  it('does not replace the capture when the body is broken JSON',async()=>{
    await expect(livePool(s,p.address,pub,()=>{},undefined,async()=>new Response('{'))).rejects.toThrow(SyntaxError);
    expect(s.pools).toHaveLength(57);
  });
});
