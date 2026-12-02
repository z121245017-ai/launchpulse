"""Read and freeze original public JSON responses; the manifest binds URL, UTC, bytes and digest."""
import argparse
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.parse import urlencode, urlparse

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"data"
RAW=DATA/"raw"
WORK=ROOT/".work"
GT="https://api.geckoterminal.com/api/v2"
CG="https://api.coingecko.com/api/v3"
VENUES=["pumpswap","meteora-dbc","meteora","raydium-clmm","raydium","orca"]
TAGS=["artificial-intelligence","ai-agents","depin","real-world-assets-rwa","decentralized-finance-defi","solana-meme-coins","token-2022","solana-ecosystem"]
def url(base,path,**params):return base+path+("?"+urlencode(params) if params else "")
def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(data);f.flush();os.fsync(f.fileno());name=f.name
    os.replace(name,path)
def pretty(obj):return (json.dumps(obj,ensure_ascii=False,indent=2,sort_keys=True)+"\n").encode()
def get(key,endpoint):
    host=urlparse(endpoint).hostname
    WORK.mkdir(exist_ok=True);RAW.mkdir(parents=True,exist_ok=True)
    with (WORK/(host+".lock")).open("a+") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        manifest=DATA/"requests.json"
        def records():return json.loads(manifest.read_bytes()) if manifest.exists() else {}
        rel="raw/"+key+".json"; dest=DATA/rel
        existing=records().get(key)
        if existing:
            body=dest.read_bytes()
            if existing["url"]!=endpoint or hashlib.sha256(body).hexdigest()!=existing["sha256"]:raise ValueError("Capture binding changed: "+key)
            return json.loads(body)
        wait=12.2 if host=="api.geckoterminal.com" else 5.0 if host=="api.coingecko.com" else 1.0
        stamp=WORK/(host+".time")
        for attempt in range(5):
            if stamp.exists():time.sleep(max(0,wait-time.time()+float(stamp.read_text())))
            stamp.write_text(str(time.time()))
            p=subprocess.run(["curl","--proto","=https","--silent","--show-error","--max-time","32","--write-out","\\n%{http_code}",endpoint],capture_output=True)
            body,_,status=p.stdout.rpartition(b"\n")
            if p.returncode==0 and status==b"200":break
            print("retry",key,status,p.returncode,flush=True)
            if status in (b"400",b"401",b"403",b"404",b"422") or attempt==4:raise RuntimeError("Provider "+str(status)+" for "+key)
            time.sleep(min(80,12*2**attempt))
        doc=json.loads(body)
        if isinstance(doc,dict) and (doc.get("errors") or doc.get("success") is False):raise ValueError("Provider error: "+key)
        digest=hashlib.sha256(body).hexdigest()
        meta=dict(file=rel,url=endpoint,retrieved_at_utc=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),sha256=digest,bytes=len(body),status=200)
        with (WORK/"manifest.lock").open("a+") as lock2:
            fcntl.flock(lock2,fcntl.LOCK_EX)
            m=records();m[key]=meta;write(dest,body);write(manifest,pretty(m))
        print("captured",key,len(body),flush=True)
        return doc

def discover():
    for key,path in [("dexes","dexes"),("new","new_pools"),("trending","trending_pools")]:
        get(key,url(GT,"/networks/solana/"+path,page=1))
    for page in (1,2,3):
        for venue in VENUES:
            get("list-"+venue+"-"+str(page),url(GT,"/networks/solana/dexes/"+venue+"/pools",page=page))

def sectors():
    get("categories",url(CG,"/coins/categories"))
    get("coin-platforms",url(CG,"/coins/list",include_platform="true"))
    for tag in TAGS:
        get("market-"+tag,url(CG,"/coins/markets",vs_currency="usd",category=tag,order="market_cap_desc",per_page=100,page=1,sparkline="true",price_change_percentage="24h,7d"))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("stage",choices=["discover","sectors"]);a=p.parse_args()
    {"discover":discover,"sectors":sectors}[a.stage]()
