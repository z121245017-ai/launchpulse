"""Verify upstream npm tarballs and build the offline inventory. Normalize personal paths in declaration comments only."""
import base64,gzip,hashlib,io,json,re,subprocess,tarfile
from pathlib import Path
from urllib.parse import urlparse
root=Path(__file__).resolve().parents[1]
packages=json.loads((root/'package-lock.json').read_bytes())['packages']
source=root/'.work/installer-cache/_cacache/content-v2/sha512'
dest=root/'vendor';dest.mkdir(exist_ok=True)
archive=dest/'tarballs';archive.mkdir(exist_ok=True)
work=root/'.work/upstream-originals';work.mkdir(parents=True,exist_ok=True)
comment_files={'node_modules/@types/node':'node v24.19/process.d.ts','node_modules/vite':'package/dist/node/index.d.ts'}
def sanitize(body,target):
    sink=io.BytesIO();count=0
    with gzip.GzipFile(filename='',mode='wb',fileobj=sink,mtime=0,compresslevel=6) as gz,tarfile.open(fileobj=gz,mode='w',format=tarfile.PAX_FORMAT) as out,tarfile.open(fileobj=io.BytesIO(body),mode='r:gz') as src:
        for member in src:
            content=src.extractfile(member).read() if member.isfile() else None
            if member.name==target:
                lines=[]
                for line in content.splitlines(keepends=True):
                    new,n=re.subn(rb'/Users/[A-Za-z0-9_.-]+',b'/workspace/example',line)
                    if n and not line.lstrip().startswith(b'*'):raise ValueError('Expected a documentation comment')
                    count+=n;lines.append(new)
                content=b''.join(lines);member.size=len(content)
            out.addfile(member,io.BytesIO(content) if content is not None else None)
    if not count:raise ValueError('Expected pinned documentation example')
    return sink.getvalue(),count
entries=[]
for name,row in sorted(packages.items()):
    if not name:continue
    sri=row['integrity'];digest=base64.b64decode(sri.removeprefix('sha512-')).hex();url=row['resolved']
    assert sri.startswith('sha512-') and urlparse(url).hostname=='registry.npmjs.org'
    old=archive/(digest+'.tgz');cached=source/digest[:2]/digest[2:4]/digest[4:]
    candidates=(cached,old,work/old.name)
    body=next((p.read_bytes() for p in candidates if p.is_file()),None)
    if body is None:body=subprocess.check_output(['curl','--proto','=https','--fail','--silent','--show-error','--retry','3',url])
    assert hashlib.sha512(body).hexdigest()==digest,name
    normalized=0
    if name in comment_files:
        body,normalized=sanitize(body,comment_files[name])
        if old.exists():old.replace(work/old.name)
    h=hashlib.sha512(body);target=archive/(h.hexdigest()+'.tgz')
    if not target.exists():target.write_bytes(body)
    assert target.read_bytes()==body
    entries.append(dict(package=name,url=url,upstreamIntegrity=sri,integrity='sha512-'+base64.b64encode(h.digest()).decode(),file='tarballs/'+target.name,bytes=len(body),normalizedCommentPaths=normalized))
if {p.name for p in archive.iterdir()}!={Path(e['file']).name for e in entries}:raise ValueError('Unexpected vendor artifact')
(dest/'index.json').write_text(json.dumps(entries,sort_keys=True,indent=2)+'\n')
print(len(entries),'locked packages;',sum(r['normalizedCommentPaths'] for r in entries),'documented comment path replacements')
