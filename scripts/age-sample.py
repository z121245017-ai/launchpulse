"""Time-stratified venue samples. A time filter is verified against the returned creation timestamps."""
import datetime as dt
import json
from collect import DATA, GT, get, url
VENUES={"dlmm":"https://dlmm.datapi.meteora.ag","damm":"https://damm-v2.datapi.meteora.ag"}
def capture(stage):
    records=json.loads((DATA/"requests.json").read_bytes())
    ref=dt.datetime.fromisoformat(records["categories"]["retrieved_at_utc"]).timestamp()
    for venue,host in VENUES.items():
        for age in (7,30):
            lo=int((ref-(age+.85)*86400)*1000)
            hi=int((ref-(age+.15)*86400)*1000)
            key="aged-"+venue+"-"+str(age)
            if stage=="indices":
                d=get(key,url(host,"/pools",page=1,page_size=24,sort_by="tvl:desc",filter_by=f"pool_created_at>={lo} && pool_created_at<={hi}"))
                matches=[r for r in d["data"] if lo<=r["created_at"]<=hi]
                if len(matches)!=len(d["data"]):raise ValueError("Venue time filter did not match rows")
                print(key,d["total"],len(matches),flush=True)
            else:
                rows=json.loads((DATA/"raw"/(key+".json")).read_bytes())["data"]
                addrs=[r["address"] for r in rows if lo<=r["created_at"]<=hi]
                if addrs:get("meta-"+key,url(GT,"/networks/solana/pools/multi/"+",".join(addrs)))
if __name__=="__main__":
    import sys
    capture(sys.argv[1])
