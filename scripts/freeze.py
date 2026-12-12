"""Reconstruct the immutable research snapshot and the raw JSON Pointer index from HTTP bytes."""
import argparse
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
from baskets import candidates
from collect import DATA,TAGS,pretty,write
DAY=86400
TARGET=DATA/"snapshot.json"
LABELS=["AI","AI agents","DePIN","RWA","DeFi","Solana meme","Token-2022","Solana ecosystem"]
def stamp(x):return int(dt.datetime.fromisoformat(x.replace("Z","+00:00")).timestamp())
def number(x):
    if x is None or x=="":return None
    y=float(x)
    if not math.isfinite(y):raise ValueError("Nonfinite observation")
    return y
def build():
    manifest=json.loads((DATA/"requests.json").read_bytes());raw={}
    for k,r in manifest.items():
        if r["file"]!="raw/"+k+".json" or "/" in k or r["status"]!=200 or not r["url"].startswith("https://"):raise ValueError(k)
        data=(DATA/r["file"]).read_bytes()
        if len(data)!=r["bytes"] or hashlib.sha256(data).hexdigest()!=r["sha256"]:raise ValueError(k)
        raw[k]=json.loads(data)
    receipts={k:{n:v for n,v in r.items() if n in ("url","retrieved_at_utc","sha256","file")} for k,r in manifest.items()}
    end=stamp(manifest["categories"]["retrieved_at_utc"])//DAY*DAY
    universe=sum([json.loads((DATA/(part+".json")).read_bytes()) for part in ("general","landmarks")],[])
    if len({r["address"] for r in universe})!=len(universe):raise ValueError("Duplicate addresses")
    pools=[]
    for r in universe:
        addr=r["address"];key=r["metadata"];i=r["index"];meta=raw[key]["data"][i];a=meta["attributes"];rel=meta["relationships"]
        if a["address"]!=addr or rel["dex"]["data"]["id"]!=r["venue"] or meta["id"]!="solana_"+addr:raise ValueError("Identity mismatch "+addr)
        born=stamp(a["pool_created_at"]);at=stamp(manifest[key]["retrieved_at_utc"]);mp=key+"#/data/"+str(i)
        bs="bars-"+addr;doc=raw[bs];mint=lambda k:rel[k+"_token"]["data"]["id"].removeprefix("solana_")
        if [mint(k) for k in ("base","quote")]!=[doc["meta"][k]["address"] for k in ("base","quote")]:raise ValueError("Candle mints "+addr)
        bars=[]
        for ix,row in enumerate(doc["data"]["attributes"]["ohlcv_list"]):
            if len(row)!=6 or any(not isinstance(x,(int,float)) or not math.isfinite(x) for x in row):raise ValueError("OHLCV shape")
            t,o,h,l,c,v=row
            if t%DAY or min(o,l,c,v)<0 or h<max(o,c) or l>min(o,c):raise ValueError("OHLCV range")
            if born<t+DAY<=end:bars.append(row+[ix])
        bars.sort(key=lambda x:x[0])
        if len(set(b[0] for b in bars))!=len(bars):raise ValueError("Duplicate daily observation")
        reserves=[];rk="reserve-"+addr
        if rk in raw:
            nodes=raw[rk]["data"]["line"]
            for j,x in enumerate(nodes):
                t=x["time"];v=number(x["liquidity"])
                if born<=t<=at and v is not None and v>=0:
                    reserves.append({"t":t,"v":v,"ref":rk+"#/data/line/"+str(j)+"/liquidity"})
        reserves.sort(key=lambda x:x["t"])
        if len(set(o["t"] for o in reserves))!=len(reserves):raise ValueError("Duplicate reserve observation")
        pools.append(dict(address=addr,name=a["name"],venue=r["venue"],born=born,at=at,meta=mp,barsId=bs,base=mint("base"),quote=mint("quote"),
            reserve=number(a["reserve_in_usd"]),volume=number(a["volume_usd"]["h24"]),bars=bars,reserves=reserves,
            sample="age-matched venue index" if key.startswith("meta-aged") else "ranked venue pages"))
    assets=candidates();categories=raw["categories"];sectors=[]
    def anchor(cid,t):
        key="history-"+cid;rows=raw[key]["market_caps"]
        valid=[(value[0],j,value[1]) for j,value in enumerate(rows) if (t-7200)*1000<value[0]<=t*1000 and value[1] is not None and value[1]>0]
        if not valid:return None
        ms,j,cap=max(valid);return dict(t=ms/1000,v=cap,ref=f"{key}#/market_caps/{j}/1")
    for key,label in zip(TAGS,LABELS):
        i,cat=next((i,c) for i,c in enumerate(categories) if c["id"]==key);members=[];leader=None
        for rec in assets.get(key,[]):
            cid=rec["id"];idx=rec["index"];mk="market-"+key;token=raw[mk][idx]
            members.append(dict(id=cid,name=token["name"],mint=rec["mint"],candidateRef=f"{mk}#/{idx}/market_cap",
                mintRef=f"coin-platforms#/{rec['platformIndex']}/platforms/solana",start=anchor(cid,end-7*DAY),end=anchor(cid,end)))
            lk="leader-"+cid
            if leader is None and lk in raw:
                choices=[(number(v["attributes"]["reserve_in_usd"]) or 0,j,v) for j,v in enumerate(raw[lk]["data"])
                    if "solana_"+rec["mint"] in [v["relationships"][k]["data"]["id"] for k in ("base_token","quote_token")]]
                if choices:
                    _,j,row=max(choices,key=lambda v:(v[0],-v[1]));a=row["attributes"]
                    leader=dict(coin=cid,address=a["address"],name=a["name"],venue=row["relationships"]["dex"]["data"]["id"],ref=f"{lk}#/data/{j}")
        sectors.append(dict(id=key,label=label,name=cat["name"],scope="benchmark" if key==TAGS[-1] else "narrative",
            cap=number(cat["market_cap"]),volume=number(cat["volume_24h"]),change=number(cat["market_cap_change_24h"]),
            updated=cat["updated_at"],ref=f"categories#/{i}",members=members,leader=leader))
    return dict(version=1,asOf=max(stamp(x["retrieved_at_utc"]) for x in manifest.values()),anchor=end,startAnchor=end-7*DAY,
                pools=pools,sectors=sectors,receipts=receipts)
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--verify",action="store_true");args=ap.parse_args()
    snapshot=build();out=(json.dumps(snapshot,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode()
    if args.verify:
        if TARGET.read_bytes()!=out:raise SystemExit("Frozen snapshot mismatch")
        if hashlib.sha256(out).hexdigest()!="8db010dddef3322e6d073e4758ee981d6535492b08d7cc552983e7f33db42c96":
            raise SystemExit("Unexpected edition digest")
    else:write(TARGET,out)
    print("pools",len(snapshot["pools"]),"bars",sum(len(x["bars"]) for x in snapshot["pools"]),"original responses",len(snapshot["receipts"]),"snapshot",hashlib.sha256(out).hexdigest())
