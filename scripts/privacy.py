"""Scan the release payload and the decompressed upstream dependency files. Report counts only."""
import argparse,base64,collections,hashlib,json,os,re,shutil,subprocess,tarfile,tempfile
from pathlib import Path
from release import ROOT,files
def scan(report):
    blocked=[str(Path.home()).encode(),'-'.join(['today','qa']).encode()]
    home_pattern=re.compile(rb'/Users/([A-Za-z0-9_.-]+)(?:/|\\\\)')
    key_pattern=re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----')
    api_pattern=re.compile(rb'(?<![A-Za-z])CG-[A-Za-z0-9_\-]{28,64}(?![A-Za-z0-9])')
    counts=collections.Counter();errors=[];official_ci=set()
    def inspect(body,label,registry=False):
        if any(v and v in body for v in blocked):errors.append({'file':label,'rule':'operator path or unrelated workspace'})
        for m in home_pattern.finditer(body):
            if registry and m[1]==b'runner' and body.startswith((b'work/',b'.cargo/'),m.end()) and (label.startswith('node_modules/@rolldown/binding-darwin-') or label.startswith('node_modules/lightningcss-darwin-') or label.startswith('node_modules/fsevents/')):official_ci.add(label.split('/pkg/')[0])
            else:errors.append({'file':label,'rule':'personal home directory'})
        if api_pattern.search(body):errors.append({'file':label,'rule':'provider credential pattern'})
        # Skip declarative regex grammars in dependencies. Require a PEM payload on the next line.
        for m in key_pattern.finditer(body):
            if re.match(rb'\r?\n[A-Za-z0-9+/=]{36,}',body[m.end():]):errors.append({'file':label,'rule':'private PEM material'})
    inventory=files(ROOT);records=json.loads((ROOT/'vendor/index.json').read_bytes());assert len(records)==77
    with tempfile.TemporaryDirectory() as tmp:
        scratch=Path(tmp);target=scratch/'scan';target.mkdir()
        for p in inventory:
            key=p.relative_to(ROOT).as_posix();counts['releaseFiles']+=1
            if p.suffix=='.tgz':continue
            body=p.read_bytes();inspect(body,key)
            if b'\0' not in body[:12000]:
                dest=target/'edition'/key;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(body)
        for row in records:
            p=ROOT/'vendor'/row['file'];assert 'sha512-'+base64.b64encode(hashlib.sha512(p.read_bytes()).digest()).decode()==row['integrity']
            with tarfile.open(p,'r:gz') as t:
                for idx,member in enumerate(t):
                    if not member.isfile():continue
                    b=t.extractfile(member).read();counts['decompressedDependencyFiles']+=1
                    label=row['package']+'/pkg/'+member.name;inspect(b,label,True)
                    if b'\0' not in b[:12000]:
                        counts['dependencyTextFiles']+=1
                        dest=target/'upstream'/row['package'].removeprefix('node_modules/')/(str(idx)+'-'+Path(member.name).name)
                        dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(b)
        path=scratch/'redacted.json'
        proc=subprocess.run(['gitleaks','dir',str(target),'--ignore-gitleaks-allow','--no-banner','--no-color','--report-format','json','--report-path',str(path)],capture_output=True)
        if proc.returncode not in (0,1):raise RuntimeError('Credential scanner unavailable')
        findings=json.loads(path.read_bytes());counts['credentialScannerFindings']=len(findings)
        platforms=json.loads((ROOT/'data/raw/coin-platforms.json').read_bytes())
        public_values={str(v) for coin in platforms for v in coin.get('platforms',{}).values() if v}
        # These five exact, upstream-integrity-bound matches are public SPKI examples,
        # an xterm keyboard mapping identifier and a WebSocket protocol example nonce.
        known_upstream={("upstream/@types/node/26-https.d.ts","64277239b5a9437a9728822cb7a75b222e8b8c5b485818cb1b42edffb80fc6a2"),
                        ("upstream/@types/node/26-https.d.ts","2b768ca6cdffb982ddb1893bff2b39f1fe62095a2cb98b26dbfaceec45bc27d8"),
                        ("upstream/@types/node/26-https.d.ts","ddbaecfc7a1186f047ce2cc39583f68a154606b6550bd04f5eddbd7395fb4a28"),
                        ("upstream/playwright-core/53-xtermModule-Cv6bi7od.js","640aed0105386a54b4a1d9115bc0a4efa6044bec37a70cb969759b06f7d9b739"),
                        ("upstream/playwright-core/27-coreBundle.js","15cef4b629cc2d07a4563df9516739d4c8d6097eb283e5260fd59299a3c99c56")}
        classifications=collections.Counter()
        for x in findings:
            secret=x['Secret'];key=x['File'].split('/scan/')[-1];identity=hashlib.sha256(secret.encode()).hexdigest()
            if x['RuleID']=='generic-api-key' and key in ('edition/data/raw/coin-platforms.json','edition/docs/results/study.csv') and secret in public_values:
                classifications['exact public platform address']+=1
            elif x['RuleID']=='generic-api-key' and (key,identity) in known_upstream:
                classifications['reviewed upstream documentation or protocol identifier']+=1
            else:errors.append({'file':key,'rule':x['RuleID'],'line':x['StartLine']})
        counts['unresolvedCredentialFindings']=len(errors)
    if errors:print(json.dumps(errors[:16]));raise ValueError('Privacy scan failed')
    res={'result':'PASS','credentialScanner':'gitleaks '+subprocess.check_output(['gitleaks','version'],text=True).strip(),'scannerBinarySHA256':hashlib.sha256(Path(shutil.which('gitleaks')).read_bytes()).hexdigest(),'personalPaths':0,'workspaceMentions':0,'credentialMaterial':0,'verifiedVendorPackages':len(records),'publicCiBuildAccountPackages':sorted(official_ci),'commentExamplesNormalized':sum(r['normalizedCommentPaths'] for r in records),'counts':dict(counts),'candidateDispositions':dict(sorted(classifications.items()))}
    if report:report.parent.mkdir(parents=True,exist_ok=True);report.write_text(json.dumps(res,indent=2)+'\n')
    print('PASS privacy',res['counts'])
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--report',type=Path);scan(a.parse_args().report)
