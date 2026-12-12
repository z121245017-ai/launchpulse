"""Build and verify a sorted, deterministic ZIP. All destinations must be new."""
import argparse,hashlib,os,shutil,zipfile
from pathlib import Path,PurePosixPath
ROOT=Path(__file__).resolve().parents[1]
TOP={'.env.example','.gitattributes','.gitignore','.npmrc','LICENSE','README.md','UPGRADE_NOTES.md','THIRD_PARTY_NOTICES.md','Gemini交付.md','index.html','package-lock.json','package.json','tsconfig.json','vite.config.ts'}
DIRS={'artifacts','core','web','data','scripts','tests','docs','dist','vendor','licenses'}
def files(root):
    result=[]
    for p in root.iterdir():
        if p.name in TOP:result.append(p)
        if p.name in DIRS:
            result.extend(x for x in p.rglob('*') if x.is_file() and not any(i in ('__pycache__','.DS_Store') for i in x.relative_to(root).parts) and x.suffix!='.pyc')
    if any(x.is_symlink() for x in result):raise ValueError('Unexpected symbolic link')
    return sorted(result,key=lambda x:x.relative_to(root).as_posix())
def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()
def sums(root):
    return ''.join(sha(p)+'  '+p.relative_to(root).as_posix()+'\n' for p in files(root))
def check(root):
    expected=(root/'SHA256SUMS').read_text();actual=sums(root)
    if expected!=actual:raise ValueError('Member manifest differs from payload')
    return len(expected.splitlines())
def empty(path):
    path.mkdir(parents=True,exist_ok=True)
    if any(path.iterdir()):raise ValueError('Destination must be empty')
def stage(root,target):
    empty(target)
    for p in files(root):
        dest=target/p.relative_to(root);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
    (target/'SHA256SUMS').write_text(sums(target));print('staged',check(target)+1)
def pack(root,output):
    check(root)
    if output.exists() or Path(str(output)+'.sha256').exists():raise FileExistsError(output.name)
    tmp=output.with_name('.'+output.name+'.building')
    with zipfile.ZipFile(tmp,'x',allowZip64=True) as archive:
        for p in sorted(files(root)+[root/'SHA256SUMS'],key=lambda p:p.relative_to(root).as_posix()):
            z=zipfile.ZipInfo(p.relative_to(root).as_posix(),(2026,12,2,0,0,0));z.create_system=3;z.external_attr=0o100644<<16
            z.compress_type=zipfile.ZIP_STORED if p.suffix in ('.tgz','.mp4','.png') else zipfile.ZIP_DEFLATED
            archive.writestr(z,p.read_bytes(),compresslevel=7)
    os.link(tmp,output);tmp.unlink()
    digest=sha(output)
    with Path(str(output)+'.sha256').open('x') as f:f.write(digest+'  '+output.name+'\n')
    print(output.name,digest)
def unpack(src,dest):
    empty(dest)
    with zipfile.ZipFile(src) as z:
        names=z.namelist();assert len(names)==len(set(names))
        for info in z.infolist():
            raw=info.filename;n=PurePosixPath(raw);assert not n.is_absolute() and '..' not in n.parts and '\\' not in raw and (info.external_attr>>16)&0o170000!=0o120000
            assert len(n.parts)>0 and (raw=='SHA256SUMS' or raw in TOP or n.parts[0] in DIRS)
            p=dest/raw;p.parent.mkdir(parents=True,exist_ok=True)
            with z.open(info) as s,p.open('xb') as t:shutil.copyfileobj(s,t)
        assert check(dest)==len(names)-1
    print('unpacked and verified',len(names),'members')
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('mode',choices=['stage','manifest','pack','unpack','check']);ap.add_argument('--root',type=Path,default=ROOT);ap.add_argument('--dest',type=Path);ap.add_argument('--zip',type=Path);a=ap.parse_args();root=a.root.resolve()
    if a.mode=='stage':stage(root,a.dest)
    elif a.mode=='manifest':(root/'SHA256SUMS').write_text(sums(root));print('manifest',check(root))
    elif a.mode=='pack':pack(root,a.zip)
    elif a.mode=='unpack':unpack(a.zip,a.dest)
    else:print('checked',check(root),'file digests')
