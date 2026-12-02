"""Choose the first three Solana-mapped assets by published category rank and take a paired 7-day cap panel."""
import json
from collect import DATA,CG,GT,TAGS,get,url,pretty,write
def rows(key):return json.loads((DATA/"raw"/(key+".json")).read_bytes())
def candidates():
    platform={r["id"]:(i,r["platforms"].get("solana")) for i,r in enumerate(rows("coin-platforms"))}
    out={}
    for cat in TAGS:
        if cat=="solana-ecosystem":continue
        ranked=[]
        for i,r in enumerate(rows("market-"+cat)):
            idx,mint=platform.get(r["id"],(-1,None))
            if mint and r.get("market_cap",0) and r["market_cap"]>0:
                ranked.append(dict(id=r["id"],mint=mint,index=i,platformIndex=idx))
        out[cat]=ranked[:3]
    return out
def capture(stage):
    groups=candidates()
    if stage=="history":
        for cid in dict.fromkeys(r["id"] for arr in groups.values() for r in arr):
            get("history-"+cid,url(CG,"/coins/"+cid+"/market_chart",vs_currency="usd",days=8))
    else:
        for arr in groups.values():
            for r in arr:
                pools=get("leader-"+r["id"],url(GT,"/networks/solana/tokens/"+r["mint"]+"/pools",page=1))
                if any(r["mint"] in [x["relationships"][k]["data"]["id"].removeprefix("solana_") for k in ("base_token","quote_token")] for x in pools["data"]):break
if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser();p.add_argument("stage",choices=["history","leaders"]);capture(p.parse_args().stage)
