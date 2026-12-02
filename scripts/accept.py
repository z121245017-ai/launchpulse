"""Run the complete offline acceptance against this unpacked directory and compare all release bytes."""
import argparse,errno,hashlib,json,os,shutil,socket,subprocess,sys
from pathlib import Path
from release import ROOT,check,sha
def obj(p):return json.loads(Path(p).read_bytes())
def execute(argv):
    print('>', ' '.join(map(str,argv)),flush=True)
    subprocess.run(list(map(str,argv)),cwd=ROOT,check=True)
def main(output):
    os.chdir(ROOT);os.environ.update(PYTHONDONTWRITEBYTECODE='1',npm_config_offline='true',npm_config_audit='false',npm_config_fund='false',NODE_PATH='')
    original=check(ROOT)
    with socket.socket() as s:
        s.settimeout(2);denied=s.connect_ex(('203.0.113.1',443))
    if denied not in (errno.EPERM,errno.EACCES,errno.ENETUNREACH,errno.EHOSTUNREACH,errno.ENETDOWN):raise SystemExit('Run with the OS network-deny profile, or disconnect all external networks. Denial code '+str(denied))
    version=subprocess.check_output(['node','-p','process.versions.node'],text=True).strip();assert version.split('.')[0]=='24'
    scratch=ROOT/'.work/qa';scratch.mkdir(parents=True,exist_ok=True)
    checksum=lambda d:{p.relative_to(d).as_posix():sha(p) for p in d.rglob('*') if p.is_file()}
    before=checksum(ROOT/'dist');expected=checksum(ROOT/'docs/results')
    execute([sys.executable,'scripts/offline-install.py'])
    assert not list((ROOT/'node_modules').rglob('tinypool/package.json'))
    assert obj(ROOT/'docs/qa/audit-scope.json')['lockSHA256']==sha(ROOT/'package-lock.json')
    execute(['npm','test','--','--reporter=json','--outputFile=.work/qa/tests.json'])
    unit=obj(scratch/'tests.json');assert unit['success'] and unit['numPassedTests']==unit['numTotalTests'] and unit['numPendingTests']==0 and unit['numTotalTests']==obj(ROOT/'docs/qa/tests.json')['tests']
    execute(['npm','run','verify:data']);execute(['npm','run','build']);assert checksum(ROOT/'dist')==before
    with (scratch/'cli.log').open('w') as f:subprocess.run(['node','core/cli.ts','--out',str(scratch/'published')],stdout=f,check=True,cwd=ROOT)
    assert checksum(scratch/'published')==expected
    execute([sys.executable,'scripts/decimal_check.py','--report',scratch/'decimal.json']);assert obj(scratch/'decimal.json')==obj(ROOT/'docs/qa/decimal.json')
    execute(['node','scripts/browser.mjs','--report',scratch/'browser.json'])
    chromium=obj(scratch/'browser.json');archived=obj(ROOT/'docs/qa/chromium.json')
    for actual,stored in zip(chromium['viewports'],archived['viewports']):
        assert (actual['width'],actual['height'])==(stored['width'],stored['height'])
        assert actual['errors']==actual['externalRequests']==[] and all(x['px']==0 for x in actual['overflow'])
        assert actual['flows']==stored['flows'] and len(actual['exports'])==10
        for a,b in zip(actual['exports'],stored['exports']):
            assert a['action']==b['action']
            if chromium['chromium']==archived['chromium'] or a['action']!='png':assert a['sha256']==b['sha256']
    assert len(chromium['viewports'])==4
    execute(['node','scripts/live-check.mjs','--fixture','--report',scratch/'live-errors.json'])
    assert obj(scratch/'live-errors.json')['result']=='PASS'
    execute([sys.executable,'scripts/check-film.py','--report',scratch/'video.json']);assert obj(scratch/'video.json')==obj(ROOT/'docs/qa/video.json')
    execute([sys.executable,'scripts/privacy.py','--report',scratch/'privacy.json'])
    audit=obj(ROOT/'docs/qa/npm-audit-all.json');prod=obj(ROOT/'docs/qa/npm-audit-production.json')
    assert audit['metadata']['vulnerabilities']['total']==prod['metadata']['vulnerabilities']['total']==0
    assert check(ROOT)==original
    r={'result':'PASS','outboundNetwork':'OS-level denied before dependency installation; browser contexts offline','cleanInstall':'lock-verified npm ci --offline','node':version,'vitest':unit['numPassedTests'],'tinypool':False,'snapshotSHA256':sha(ROOT/'data/snapshot.json'),'byteIdenticalDist':before,'byteIdenticalPublications':expected,'decimalLandmarks':obj(scratch/'decimal.json')['landmarkOutcomes'],'typedCsvCells':obj(scratch/'decimal.json')['typedCsvCells'],'chromium':chromium['chromium'],'viewports':[[v['width'],v['height']] for v in chromium['viewports']],'browserDownloads':sum(len(v['exports']) for v in chromium['viewports']),'offlineExternalRequests':0,'overflowPx':0,'browserErrors':0,'videoFrames':obj(scratch/'video.json')['decodedFrames'],'videoSHA256':sha(ROOT/'docs/demo_launchpulse_1080p.mp4'),'privacy':'PASS','auditRegistryReceipts':{'all':0,'production':0},'lockSHA256':sha(ROOT/'package-lock.json')}
    if output:output.parent.mkdir(parents=True,exist_ok=True);output.write_text(json.dumps(r,indent=2)+'\n')
    if (ROOT/'docs/qa/offline.json').exists():assert obj(ROOT/'docs/qa/offline.json')==r
    print('PASS sealed edition. Verified member checksums:',original)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--report',type=Path);main(p.parse_args().report)
