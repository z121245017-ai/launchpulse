import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {describe,it,expect} from 'vitest';
import {discovery,measure,select,defaults,presets,periods,sorts,windows} from '../core/pulse.ts';
import type {Order,PulsePool} from '../core/pulse.ts';
import {decimal,instant,iso} from '../core/schema.ts';
import type {Snapshot} from '../core/schema.ts';
import {brief,pulseTables} from '../core/brief.ts';

const raw=(file:string)=>readFileSync('data/'+file+'.json','utf8');
const s:Snapshot=JSON.parse(raw('snapshot'));
const sources={new:JSON.parse(raw('raw/new')),trending:JSON.parse(raw('raw/trending'))};
const d=discovery(s,sources);
const record=sources.new.data[0];
const captured=Date.parse(s.receipts.new.retrieved_at_utc)/1000;
const withAttrs=(fields:Record<string,unknown>)=>({...record,attributes:{...record.attributes,...fields}});
const replay=(...data:unknown[])=>discovery(s,{new:{data},trending:{data:[]}});
function sample(volume:number|null,change:number|null,reserve:number|null=200):PulsePool{
  const p=d.pools[0];
  return {...p,reserve,readings:{...p.readings,h24:{volume,change}}};
}
const reading=(volume:number|null,change:number|null,reserve?:number|null)=>measure(sample(volume,change,reserve),'h24');

describe('Frozen sources, identity and time',()=>{
  it('pins the original snapshot independently of the freeze script',()=>{
    expect(createHash('sha256').update(raw('snapshot')).digest('hex')).toBe('8db010dddef3322e6d073e4758ee981d6535492b08d7cc552983e7f33db42c96');
  });
  it('uses both discovery pages independently of the 57 study pools',()=>{
    expect(d).toMatchObject({duplicates:0,rejected:0});
    expect(new Set(d.pools.map(p=>p.address)).size).toBe(40);
    expect(d.pools.filter(p=>p.feed==='new')).toHaveLength(20);
    expect(s.pools).toHaveLength(57);
  });
  it('keeps different addresses sharing the same label',()=>{
    expect(d.pools.filter(p=>p.name==='DCTY / SOL')).toHaveLength(3);
  });
  it('chooses the newest duplicate without merging incompatible windows',()=>{
    const view=discovery(s,{new:{data:[record]},trending:{data:[withAttrs({volume_usd:{h1:'99'}})]}});
    expect(view.duplicates).toBe(1);
    expect(view.pools).toHaveLength(1);
    expect(view.pools[0]).toMatchObject({ref:'trending#/data/0',readings:{h1:{volume:99},h24:{volume:null}}});
  });
  it('keeps one stable source pointer in an equal-time tie',()=>{
    expect(replay(record,record).pools.map(p=>p.ref)).toEqual(['new#/data/0']);
  });
  it('rejects a missing response container',()=>{
    expect(()=>discovery(s,{new:{},trending:sources.trending})).toThrow('array');
  });
  it('isolates malformed lines, null records and CRLF while preserving the line offsets',()=>{
    const feed=['{bad','null','',JSON.stringify(record),'{',JSON.stringify(sources.new.data[1])].join('\r\n');
    const result=discovery(s,{new:feed,trending:''});
    expect(result.rejected).toBe(3);
    expect(result.pools.map(p=>p.ref)).toEqual(['new#/lines/3','new#/lines/5']);
    expect(()=>brief(s,select(result.pools,defaults),'json')).toThrow('archived');
  });
  it('does not coerce missing identity or a token address from another chain',()=>{
    expect(replay(null,{},withAttrs({address:''}),{...record,id:'other_'+record.attributes.address})).toMatchObject({pools:[],rejected:4});
  });
  it('rejects invalid base58 even if the returned id is internally consistent',()=>{
    expect(replay({...withAttrs({address:'0'.repeat(32)}),id:'solana_'+'0'.repeat(32)}).rejected).toBe(1);
  });
  it('keeps an untitled pool identifiable without HTML or placeholder names',()=>{
    const p=replay({...withAttrs({name:' ' }),relationships:null}).pools[0];
    expect(p.name).toBe(p.address);
    expect(p.venue).toBe('unknown');
  });
  it('accepts a pool born in the receipt second',()=>{
    expect(replay(withAttrs({pool_created_at:iso(captured)})).pools[0].born).toBe(captured);
  });
  it('excludes launches after the individual receipt even before the edition cutoff',()=>{
    expect(replay(withAttrs({pool_created_at:iso(captured+1)})).rejected).toBe(1);
  });
  it('checks the edition clock as well as each pool clock',()=>{
    expect(()=>discovery({...s,asOf:captured-1},sources)).toThrow('receipt time');
  });
  it('accepts explicit offsets using the same UTC instant',()=>{
    expect(instant('2026-12-02T17:37:28+08:00')).toBe(captured);
  });
  it('distinguishes leap day from invalid February rollovers',()=>{
    expect(instant('2024-02-29T00:00:00Z')).toBe(1709164800);
    expect(instant('2026-02-29T00:00:00Z')).toBeNull();
  });
});

describe('Window isolation and extremes',()=>{
  it.each(periods)('reads only %s without backfilling adjacent windows',w=>{
    const row=replay(withAttrs({volume_usd:{[w]:'24.5'},price_change_percentage:{[w]:'-25'}})).pools[0];
    expect(measure(row,w)).toMatchObject({volume:24.5,change:-25});
    for(const other of periods.filter(key=>key!==w)){
      expect(measure(row,other)).toMatchObject({volume:null,change:null,turnover:null,heat:null});
    }
  });
  it.each(periods)('uses an exclusive partial-history cutoff for %s',w=>{
    const p={...d.pools[0],born:captured-windows[w]};
    expect(measure(p,w).partial).toBe(false);
    expect(measure({...p,born:p.born+1},w).partial).toBe(true);
  });
  it.each(periods)('treats invalid amounts and changes in %s as unknown, retaining measured zero',w=>{
    const one=(v:unknown,c:unknown)=>measure(replay(withAttrs({volume_usd:{[w]:v},price_change_percentage:{[w]:c}})).pools[0],w);
    expect(one('-1','-100.001')).toMatchObject({volume:null,change:null,heat:null});
    expect(one('1e999','Infinity')).toMatchObject({volume:null,change:null,heat:null});
    expect(one('0','-100')).toMatchObject({volume:0,change:-100,heat:0,flags:['Price drop']});
  });
  it('distinguishes missing nested fields from zero liquidity',()=>{
    const p=replay(withAttrs({volume_usd:null,price_change_percentage:[],reserve_in_usd:' '})).pools[0];
    expect(measure(p,'h24')).toMatchObject({change:null,volume:null,reserve:null,heat:null,flags:[]});
    expect(reading(100,0,0)).toMatchObject({turnover:null,heat:null,flags:['Zero reserve']});
  });
  it('rejects underflow, blank strings and non-decimal coercions',()=>{
    expect(['-1e-500','1e-500',false,{},[1],'',' ','0x1',NaN].map(v=>decimal(v))).toEqual(Array(9).fill(null));
    expect(decimal('0.0e-500')).toBe(0);
    expect(decimal(' 2.5e-2 ')).toBe(.025);
  });
  it('calculates a hand-worked heat score from 999 dollars and -50%',()=>{
    expect(reading(999,-50).heat).toBeCloseTo(4.5,12);
  });
  it('caps movement influence without changing the reported magnitude',()=>{
    const x=reading(99,Number.MAX_VALUE);
    expect(x.change).toBe(Number.MAX_VALUE);
    expect(x.heat).toBeCloseTo(4,12);
  });
  it('avoids infinite ratios for subnormal liquidity',()=>{
    const x=reading(Number.MAX_VALUE,0,Number.MIN_VALUE);
    expect(x.turnover).toBeNull();
    expect(x.flags).toEqual(['High turnover']);
    expect(Number.isFinite(x.heat)).toBe(true);
  });
  it('does not treat zero or unknown reserve as an infinite turnover signal',()=>{
    expect(reading(Number.MAX_VALUE,0,0).flags).toEqual(['Zero reserve']);
    expect(reading(Number.MAX_VALUE,0,null).flags).toEqual([]);
    expect(reading(Number.MAX_VALUE,0,Number.MAX_VALUE).turnover).toBe(1);
    expect(reading(Number.MAX_VALUE,0,Number.MAX_VALUE).flags).toEqual([]);
  });
  it('includes exactly ten turns and a 50 percent rise',()=>{
    expect(reading(2000,50).flags).toEqual(['Price surge','High turnover']);
    expect(reading(1999.99,49.999).flags).toEqual([]);
  });
  it('flags a price drop even with no measured volume',()=>{
    expect(reading(null,-50)).toMatchObject({heat:null,flags:['Price drop']});
  });
  it('leaves the volume denominator visible when only some readings exist',()=>{
    expect(select([sample(null,0),sample(0,null)],defaults)).toMatchObject({volume:0,covered:1,count:2});
    expect(select([sample(null,null)],defaults)).toMatchObject({volume:null,covered:0});
  });
  it('does not report an infinite aggregate as a measured total',()=>{
    expect(select([sample(Number.MAX_VALUE,0),sample(Number.MAX_VALUE,0)],defaults).volume).toBeNull();
  });
});

describe('Publication boundaries',()=>{
  it('resolves every exported field and checks both independent body hashes',()=>{
    for(const window of periods){
      const t=pulseTables(s,select(d.pools,{...defaults,window}));
      for(const receipt of t.receipts){
        expect(createHash('sha256').update(readFileSync('data/'+receipt.file)).digest('hex')).toBe(receipt.sha256);
      }
      for(const row of t.pools){
        const read=(ref:string)=>{
          const [feed,path]=ref.split('#/');
          return path.split('/').reduce((v,key)=>v[key],sources[feed as keyof typeof sources]);
        };
        expect(read(row.source).attributes.address).toBe(row.address);
        expect(Number(read(row.changeRef))).toBe(row.priceChangePct);
        expect(Number(read(row.volumeRef))).toBe(row.volumeUsd);
        expect(Number(read(row.reserveRef))).toBe(row.reserveUsd);
      }
    }
  });
  it.each(['md','json','csv'] as const)('carries credits, receipts and only matching rows into %s',format=>{
    const view=select(d.pools,presets.new);
    const out=brief(s,view,format);
    for(const value of ['Data provided by CoinGecko','On-chain data provided by GeckoTerminal',
      s.receipts.new.sha256,'Jellykit / SOL','volume_usd/m5'])expect(out).toContain(value);
    expect(out).not.toContain(s.receipts.trending.sha256);
    expect(out).not.toContain('CLAUDIA / SOL');
    expect(()=>brief(s,select([],defaults),format)).toThrow('No matching');
  });
  it('escapes Markdown syntax and keeps dangerous-looking cells typed in CSV',()=>{
    const entry={...sample(null,0),name:'=SUM(1,2) | <img> [x](file)\nnext'};
    const view=select([entry],defaults);
    const md=brief(s,view,'md');
    expect(md).not.toContain('<img>');
    expect(md).toContain('\\|');
    expect(md).not.toContain('[x](file)');
    expect(brief(s,view,'csv')).toContain('"""=SUM(1,2)');
    const row=JSON.parse(brief(s,view,'json')).pools[0];
    expect(row).toMatchObject({volumeUsd:null,priceChangePct:0,name:entry.name});
  });
});

describe('Ranking and deterministic properties',()=>{
  it('matches the edition leaders and counts',()=>{
    const all=select(d.pools,defaults);
    expect(all.rows[0].name).toBe('CLAUDIA / SOL');
    expect(all.flagged).toBe(15);
    expect(all.volume).toBeCloseTo(73454551.67,2);
    expect(select(d.pools,presets.new).rows[0].name).toBe('Jellykit / SOL');
  });
  it('breaks an exact tie by case-sensitive address, preserving the input',()=>{
    const rows=[{...sample(100,20),address:'a'},{...sample(100,20),address:'Z'}];
    expect(select(rows,defaults).rows.map(x=>x.address)).toEqual(['Z','a']);
    expect(rows[0].address).toBe('a');
  });
  it('puts missing heat after measured zero even for a huge volume',()=>{
    const rows=[sample(1e10,null),sample(0,0)];
    expect(select(rows,defaults).rows.map(x=>x.heat)).toEqual([0,null]);
  });
  it('combines search, feed, venue and flagged-only conditions',()=>{
    const view=select(d.pools,{...presets.new,search:' dctY ',venue:'meteora-damm-v2',flagged:true});
    expect(view.count).toBe(1);
    expect(view.rows[0].change).toBe(-99.989);
    expect(select(d.pools,{...defaults,search:view.rows[0].address}).count).toBe(1);
  });
  it('handles empty filters without a synthetic zero',()=>{
    expect(select(d.pools,{...defaults,search:'missing-name'})).toMatchObject({count:0,flagged:0,covered:0,volume:null});
  });
  it.each(Object.keys(sorts) as Order[])('is permutation invariant for %s across all six windows',sort=>{
    const shuffled=[...d.pools].reverse();
    for(const window of periods){
      const a=select(d.pools,{...defaults,window,sort});
      const b=select(shuffled,{...defaults,window,sort});
      expect(a.rows.map(x=>x.address)).toEqual(b.rows.map(x=>x.address));
      expect(a.volume).toBe(select(d.pools,{...defaults,window}).volume);
    }
  });
  it('is monotone in measured volume, sign symmetric and finite over 512 seeded cases',()=>{
    let seed=20261202;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
    for(let i=0;i<512;i++){
      const volume=random()*1e10,change=random()*100;
      const heat=reading(volume,change).heat!;
      expect(heat).toBe(reading(volume,-change).heat);
      expect(heat).toBeLessThanOrEqual(reading(volume*2,change).heat!);
      expect(Number.isFinite(heat)).toBe(true);
    }
  });
  it('reconciles flag partitions and stable exports for each window and venue',()=>{
    for(const window of periods)for(const venue of new Set(d.pools.map(r=>r.venue))){
      const f={...defaults,window,venue};
      const full=select(d.pools,f),only=select(d.pools,{...f,flagged:true});
      expect(only.count).toBe(full.flagged);
      expect(only.rows).toEqual(full.rows.filter(r=>r.flags.length));
      expect(brief(s,full,'json')).toBe(brief(s,select([...d.pools].reverse(),f),'json'));
    }
  });
});
