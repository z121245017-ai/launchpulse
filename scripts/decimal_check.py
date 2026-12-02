"""An independent Decimal implementation reading original HTTP bytes, selection locators and CLI publications."""
import argparse
from collections import Counter,defaultdict
import csv
import datetime as dt
from decimal import Decimal as D,getcontext
import hashlib
import json
import os
from pathlib import Path
from statistics import median
import subprocess
import tempfile
getcontext().prec=50
ROOT=Path(__file__).resolve().parents[1]
DAY=86400
def read(path):
    return json.loads(path.read_bytes(),parse_float=D)
def stamp(value):
    return int(dt.datetime.fromisoformat(value.replace('Z','+00:00')).timestamp())
def dec(value):
    return None if value is None or value=='' else D(value)
def match(actual,want,where):
    if want is None or isinstance(want,(str,bool)):assert actual==want,(where,actual,want)
    elif isinstance(want,int):assert actual==want,(where,actual,want)
    else:
        assert actual is not None and abs(D(actual)-want)<=max(D('4e-13'),abs(want)*D('1e-14')),(where,actual,want)
def fields(got,expected,label):
    for key,value in expected.items():match(got[key],value,label+' '+key)
manifest=read(ROOT/'data/requests.json')
raw={}
for name,receipt in manifest.items():
    p=ROOT/'data'/receipt['file']
    assert hashlib.sha256(p.read_bytes()).hexdigest()==receipt['sha256']
    raw[name]=read(p)
def ref(pointer):
    key,path=pointer.split('#',1)
    obj=raw[key]
    for part in path.split('/')[1:]:
        part=part.replace('~1','/').replace('~0','~')
        obj=obj[int(part)] if isinstance(obj,list) else obj[part]
    return obj
anchor=stamp(manifest['categories']['retrieved_at_utc'])//DAY*DAY
universe=read(ROOT/'data/general.json')+read(ROOT/'data/landmarks.json')
assert len({r['address'] for r in universe})==len(universe)
def load_pool(r):
    addr=r['address'];k=r['metadata'];a=raw[k]['data'][r['index']]['attributes']
    assert a['address']==addr
    born=stamp(a['pool_created_at']);end=stamp(manifest[k]['retrieved_at_utc'])
    candles={int(b[0]):b for b in raw['bars-'+addr]['data']['attributes']['ohlcv_list'] if born<b[0]+DAY<=anchor}
    line=raw.get('reserve-'+addr,{}).get('data',{}).get('line',[])
    obs=[(v['time'],D(v['liquidity']),False) for v in line if born<=v['time']<=end and v['liquidity'] is not None and D(v['liquidity'])>=0]
    if a.get('reserve_in_usd') is not None:obs.append((end,D(a['reserve_in_usd']),True))
    return addr,r['venue'],born,end,sorted(obs),candles,dec(a['volume_usd']['h24'])
pools=list(map(load_pool,universe))
def assess(p,day,reserve,volume,peak_test):
    addr,venue,born,now,obs,bars,rolling=p
    lower=born+DAY*day
    possible=[row for row in obs if lower<=row[0]<lower+DAY]
    at=rv=vol=peak=decay=None
    if possible:
        at,rv,spot=max(possible)
        daybar=bars.get((at//DAY-1)*DAY)
        if daybar is not None:vol=rolling if spot else D(daybar[5])
        earlier=[(ts,v) for ts,v,_ in obs if ts<=at]
        if len({ts//DAY for ts,_ in earlier})>=2:
            peak=max(v for _,v in earlier)
            if peak>0:decay=(peak-rv)/peak
    if now<lower:state='young'
    elif at is None:
        ended=not bars or max(bars)+DAY<lower
        state='followup' if ended and now>=lower+DAY else 'missing_reserve'
    elif vol is None:state='missing_bar'
    elif peak_test and decay is None:state='missing_peak'
    elif rv<reserve or vol<volume or (peak_test and rv*10<peak):state='below'
    else:state='passing'
    return dict(address=addr,venue=venue,day=day,state=state,at=at,reserve=rv,volume=vol,peak=peak,decay=decay)
def count(rows):
    c=Counter(r['state'] for r in rows);n=len(rows);o=c['passing']+c['below'];unknown=n-o
    drop=[r['decay'] for r in rows if r['decay'] is not None]
    return dict(n=n,observed=o,below=c['below'],young=c['young'],followup=c['followup'],missing=unknown-c['young']-c['followup'],unknown=unknown,rate=D(c['passing'])/o if o else None,lower=D(c['passing'])/n if n else None,upper=D(c['passing']+unknown)/n if n else None,medianDecay=median(drop) if drop else None,decayCount=len(drop),**{'pass':c['passing']})
def panel():
    categories={r['id']:r for r in raw['categories']}
    chain={r['id']:r.get('platforms',{}).get('solana') for r in raw['coin-platforms']}
    members={}
    for key in raw:
        if not key.startswith('market-') or key=='market-solana-ecosystem':continue
        m=[r['id'] for r in raw[key] if chain.get(r['id']) and r.get('market_cap',0) and r['market_cap']>0]
        members[key[7:]]=m[:3]
    asset={}
    for cid in set(sum(members.values(),[])):
        data=raw['history-'+cid]['market_caps'];ends=[]
        for seconds in (anchor-7*DAY,anchor):
            choices=[(x,v) for x,v in data if (seconds-7200)*1000<x<=seconds*1000 and v is not None and v>0]
            ends.append(D(max(choices)[1]) if choices else None)
        asset[cid]=ends
    weight=Counter(m for ids in members.values() for m in ids if None not in asset[m])
    sums={};rows={}
    for cat,ids in members.items():
        eligible=[i for i in ids if i in weight];c=categories[cat]
        sums[cat]=[sum((asset[i][d]/weight[i] for i in eligible),D(0)) for d in (0,1)]
        rows[cat]=dict(covered=len(eligible),selected=len(ids),globalCap=dec(c['market_cap']),globalVolume=dec(c['volume_24h']),globalChange=dec(c['market_cap_change_24h']),turnover=dec(c['volume_24h'])/dec(c['market_cap']) if c['market_cap'] and c['volume_24h'] is not None else None)
    totals=[sum(v[d] for v in sums.values()) for d in (0,1)]
    for k,(start,end) in sums.items():
        old,new=(start/totals[0],end/totals[1]) if rows[k]['covered'] else (None,None)
        rows[k].update(startCap=start if old is not None else None,endCap=end if new is not None else None,startShare=old,share=new,deltaPP=(new-old)*100 if new is not None else None)
    ranked=sorted(rows,key=lambda k:(-(rows[k]['share'] or 0),k))
    for rank,k in enumerate(ranked,1):rows[k]['rank']=rank if rows[k]['share'] is not None else None
    return rows,members,asset,chain
def cell_type(v):
    if v is None:return 'null'
    if type(v) is bool:return 'boolean'
    if type(v) in (int,D):return 'number'
    if type(v) is str:return 'string'
    raise ValueError('Export contains a non-primitive cell')
def same_cell(a,b):return cell_type(a)==cell_type(b) and a==b
def compare_csv(t,path):
    seen=set();typed=0
    with path.open(newline='') as f:
        reader=csv.DictReader(f)
        for record in reader:
            name=record.pop('table');n=int(record.pop('row'));assert record.pop('credit_url')=='https://www.coingecko.com/'
            assert (name,n) not in seen;seen.add((name,n))
            row={k:json.loads(v,parse_float=D) for k,v in record.items() if v!=''}
            expected=t[name][n]
            assert row.keys()==expected.keys() and all(same_cell(value,expected[k]) for k,value in row.items()),(name,n)
            typed+=len(row)
    assert len(seen)==sum(map(len,t.values()))
    return len(seen),typed
def main(report):
    assert not same_cell(False,0) and not same_cell(True,1) and not same_cell(None,'') and not same_cell('0',0)
    workspace=ROOT/'.work';workspace.mkdir(exist_ok=True)
    pnl,members,assets,chain=panel()
    cfgs=[(r,1000,pk) for r in (5000,10000,50000,100000) for pk in (False,True)]+[(10000,0,False),(10000,100000,False)]
    result=dict(scenarios=len(cfgs),sourceBodies=len(raw),pools=len(pools),landmarkOutcomes=0,aggregateRows=0,typedCsvRows=0,typedCsvCells=0)
    pointers=set()
    with tempfile.TemporaryDirectory(dir=workspace) as scratch:
        dest=Path(scratch)
        for r,v,pk in cfgs:
            subprocess.run(['node','core/cli.ts','--out',str(dest),'--reserve',str(r),'--volume',str(v)]+(['--peak'] if pk else []),cwd=ROOT,stdout=subprocess.DEVNULL,check=True)
            t=read(dest/'study.json');want=[assess(p,d,r,v,pk) for d in (1,3,7,14,21,30) for p in pools]
            rows={(x['address'],x['day']):x for x in t['outcomes']};assert len(rows)==len(want)
            for x in want:
                got=rows[(x['address'],x['day'])];fields(got,x,x['address']);pointers.update(json.loads(got['sourceRefs']))
            result['landmarkOutcomes']+=len(want)
            for table in ('ageCurve','venues'):
                for group in t[table]:
                    selected=[x for x in want if x['day']==group['day'] and (table=='ageCurve' or x['venue']==group['venue'])]
                    fields(group,count(selected),table);result['aggregateRows']+=1
            for row in t['narratives']:fields(row,pnl[row['id']],row['id'])
            assert set(pnl)=={x['id'] for x in t['narratives']}
            for row in t['members']:
                cid=row['id'];assert cid in members[row['sector']] and row['mint']==chain[cid]
                fields(row,dict(start=assets[cid][0],end=assets[cid][1]),cid)
            for table in ('members','representatives','candles','categories','reserveHistory','pools','narratives'):
                for row in t[table]:
                    pointers.update(val for val in row.values() if isinstance(val,str) and '#' in val and val.split('#',1)[0] in raw)
            n,cells=compare_csv(t,dest/'study.csv');result['typedCsvRows']+=n;result['typedCsvCells']+=cells
            if (r,v,pk)==(10000,1000,False):
                result['defaultRates']=[{k:row[k] for k in ('day','pass','observed','young','followup','missing','unknown')} for row in t['ageCurve'] if row['day'] in (7,30)]
        for ptr in sorted(pointers):ref(ptr)
    result.update(marketThemes=len(pnl),mintMappedAssets=len(assets),pairedAssets=sum(None not in vals for vals in assets.values()),resolvedPointers=len(pointers),result='PASS',decimalPrecision=getcontext().prec)
    text=json.dumps(result,indent=2)+'\n'
    if report:report.parent.mkdir(parents=True,exist_ok=True);report.write_text(text)
    print(text)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--report',type=Path);main(p.parse_args().report)
