"""Freeze named address samples. Discovery order, age strata and all raw pointers are preserved."""
import argparse
import datetime as dt
import json
from collect import DATA,GT,VENUES,get,url,write,pretty
DAY=86400
def read(key):return json.loads((DATA/"raw"/(key+".json")).read_bytes())
def take(key,i,row):
    a=row["attributes"];return {"address":a["address"],"metadata":key,"index":i,"venue":row["relationships"]["dex"]["data"]["id"]}
def age(rec,asof):
    a=read(rec["metadata"])["data"][rec["index"]]["attributes"]
    return (asof-dt.datetime.fromisoformat(a["pool_created_at"].replace("Z","+00:00")).timestamp())/DAY
def general():
    manifests=json.loads((DATA/"requests.json").read_bytes())
    seen=set();selected=[]
    for venue in VENUES:
        rows=[]
        for page in (1,2):
            key=f"list-{venue}-{page}"
            received=dt.datetime.fromisoformat(manifests[key]["retrieved_at_utc"]).timestamp()
            for i,row in enumerate(read(key)["data"]):
                a=row["attributes"]
                if not a["pool_created_at"] or a["reserve_in_usd"] is None or a["volume_usd"]["h24"] is None:continue
                rec=take(key,i,row);days=(received-dt.datetime.fromisoformat(a["pool_created_at"].replace("Z","+00:00")).timestamp())/DAY
                rows.append((days,float(a["reserve_in_usd"]),rec))
        goal=2 if venue=="meteora-dbc" else 7
        group=[]
        def add(items,n):
            for days,res,rec in items:
                if n<=0:return
                if rec["address"] in seen:continue
                seen.add(rec["address"]);group.append(rec);n-=1
        if goal==2:
            add(sorted(rows,key=lambda v:-v[1]),1);add(rows,1)
        else:
            add([r for r in rows if 31<=r[0]<60],2)
            add([r for r in rows if 8<=r[0]<31],2)
            add([r for r in rows if 1<=r[0]<8],1)
            add(sorted([r for r in rows if r[0]>=1],key=lambda v:v[1]),1)
            add([r for r in rows if r[0]>=1],goal-len(group))
        selected+=group
    write(DATA/"general.json",pretty(selected));return selected
def landmarks():
    selected=[];seen={r["address"] for r in json.loads((DATA/"general.json").read_bytes())}
    for venue in ("dlmm","damm"):
        for d in (7,30):
            key=f"meta-aged-{venue}-{d}";manifest=json.loads((DATA/"requests.json").read_bytes())
            if key not in manifest:continue
            time=dt.datetime.fromisoformat(manifest[key]["retrieved_at_utc"]).timestamp()
            rows=[(i,r) for i,r in enumerate(read(key)["data"]) if r["attributes"].get("pool_created_at") and r["attributes"].get("reserve_in_usd") is not None]
            rows=[(i,r) for i,r in rows if d<=age(take(key,i,r),time)<d+1]
            rows.sort(key=lambda t:(-float(t[1]["attributes"]["reserve_in_usd"]),t[1]["attributes"]["address"]))
            if not rows:continue
            # Fixed ranks across the captured, age-matched liquidity distribution.
            for ix in sorted(set([0,1,len(rows)//3,len(rows)//2,len(rows)-1])):
                if ix>=len(rows):continue
                i,r=rows[ix];rec=take(key,i,r)
                if rec["address"] not in seen:seen.add(rec["address"]);selected.append(rec)
    write(DATA/"landmarks.json",pretty(selected));return selected
def histories(rows):
    before=int(dt.datetime(2026,12,2,tzinfo=dt.timezone.utc).timestamp())-1
    for r in rows:
        a=r["address"]
        get("bars-"+a,url(GT,"/networks/solana/pools/"+a+"/ohlcv/day",aggregate=1,limit=100,before_timestamp=before,currency="usd",token="base",include_empty_intervals="false"))
def reserves(rows):
    for r in rows:
        if r["venue"] in ("raydium","raydium-clmm"):
            get("reserve-"+r["address"],url("https://api-v3.raydium.io","/pools/line/liquidity",id=r["address"]))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("stage",choices=["general","landmarks","bars-general","bars-landmarks","reserves"]);stage=p.parse_args().stage
    if stage in ("general","landmarks"):
        rows=(general if stage=="general" else landmarks)();print(stage,len(rows))
    elif stage=="reserves":reserves(json.loads((DATA/"general.json").read_bytes()))
    else:histories(json.loads((DATA/(stage[5:]+".json")).read_bytes()))
