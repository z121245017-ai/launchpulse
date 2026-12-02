"""Run in a fresh directory copied from a release tree, or extracted from the actual supplied ZIP."""
import argparse,os,platform,shutil,subprocess,sys,tempfile
from pathlib import Path
from release import ROOT,sha,stage,unpack
def main(zipfile,report):
    if report:report=report.resolve()
    with tempfile.TemporaryDirectory(prefix='launchpulse-offline-') as temp:
        target=Path(temp)/'edition'
        if zipfile:unpack(zipfile.resolve(),target)
        else:stage(ROOT,target)
        args=[sys.executable,'scripts/accept.py','--report',str(target/'.work/acceptance.json')]
        if platform.system()=='Darwin':args=['sandbox-exec','-p',"(version 1)(allow default)(deny network-outbound (remote ip \"*:*\"))(allow network-outbound (remote ip \"localhost:*\"))",*args]
        subprocess.run(args,cwd=target,check=True)
        if report:report.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(target/'.work/acceptance.json',report)
        if zipfile:print('ZIP SHA-256',sha(zipfile))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--zip',type=Path);p.add_argument('--report',type=Path);o=p.parse_args();main(o.zip,o.report)
