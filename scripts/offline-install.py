"""Materialize npm's content-addressed cache from lock-verified tarballs, then run npm ci offline."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
root=Path(__file__).resolve().parents[1]
lock=json.loads((root/'package-lock.json').read_bytes())['packages']
vendor=root/'vendor'
entries=json.loads((vendor/'index.json').read_bytes())
if {r['package'] for r in entries}!=set(lock)-{''}:raise ValueError('Vendor inventory differs from lock')
cache=root/'.work/offline-npm'
def path_at(folder,h):
    return cache/'_cacache'/folder/h[:2]/h[2:4]/h[4:]
local_versions={}
for row in entries:
    name=row['package'];pkg=lock[name];sri=pkg['integrity']
    if row['url']!=pkg['resolved'] or row['upstreamIntegrity']!=sri:raise ValueError(name)
    original=sri;sri=row['integrity'];digest=base64.b64decode(sri.split('-',1)[1]).hex()
    if sri!=original:
        assert row['normalizedCommentPaths']>0 and name in ('node_modules/@types/node','node_modules/vite')
        local_versions[name]=(row['file'],sri)
    src=vendor/'tarballs'/(digest+'.tgz')
    if row['file']!='tarballs/'+src.name or hashlib.sha512(src.read_bytes()).hexdigest()!=digest:raise ValueError('Bad tarball '+name)
    content=path_at('content-v2/sha512',digest);content.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,content)
    key='make-fetch-happen:request-cache:'+pkg['resolved'];now=1796169600000
    meta={'time':now,'url':pkg['resolved'],'reqHeaders':{},'resHeaders':{'content-type':'application/octet-stream','cache-control':'public, immutable, max-age=31557600'},'options':{'compress':True}}
    obj={'key':key,'integrity':sri,'time':now,'size':src.stat().st_size,'metadata':meta}
    data=json.dumps(obj,separators=(',',':')).encode();idx=path_at('index-v5',hashlib.sha256(key.encode()).hexdigest());idx.parent.mkdir(parents=True,exist_ok=True)
    idx.write_bytes(b'\n'+hashlib.sha1(data).hexdigest().encode()+b'\t'+data+b'\n')
env={**os.environ,'npm_config_offline':'true','npm_config_audit':'false','npm_config_fund':'false','npm_config_cache':str(cache)}
# Keep the official lock intact. The installer uses explicit local tarball URLs for the two comment edits.
with tempfile.TemporaryDirectory(dir=root/'.work') as d:
    staging=Path(d);(staging/'vendor').symlink_to(vendor,target_is_directory=True)
    for name in ('package.json','.npmrc'):shutil.copyfile(root/name,staging/name)
    effective=json.loads((root/'package-lock.json').read_bytes())
    for key,(file,integrity) in local_versions.items():
        effective['packages'][key].update(resolved='file:vendor/'+file,integrity=integrity)
    (staging/'package-lock.json').write_text(json.dumps(effective))
    env.update(npm_config_userconfig=os.devnull,NODE_PATH='')
    subprocess.run(['npm','ci','--offline','--no-audit','--ignore-scripts'],cwd=staging,env=env,check=True)
    installed=root/'node_modules';previous=staging/'previous-modules'
    if installed.exists():installed.rename(previous)
    try:(staging/'node_modules').rename(installed)
    except BaseException:
        if previous.exists():previous.rename(installed)
        raise
