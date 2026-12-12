"""Offline checks for the public source checkout with dependencies installed."""
import json
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
os.chdir(root)
os.environ.update(npm_config_offline='true', npm_config_audit='false',
                  npm_config_fund='false', PYTHONDONTWRITEBYTECODE='1')
scratch = Path('.work/verify')
scratch.mkdir(exist_ok=True, parents=True)


def run(*args):
    subprocess.run(args, check=True)


def files(path):
    return {p.name: p.read_bytes() for p in Path(path).iterdir() if p.is_file()}


for source in sorted(Path('scripts').glob('*.py')):
    compile(source.read_bytes(), str(source), 'exec')
for source in sorted(Path('scripts').glob('*.mjs')):
    run('node', '--check', source)
print('PASS Python and JavaScript syntax', flush=True)
run('npm', 'test')
run('npm', 'run', 'build')  # also verifies the frozen inputs and checks TypeScript
with open(os.devnull, 'w') as sink:
    subprocess.run(['node', 'core/cli.ts', '--out', scratch/'publication'], check=True, stdout=sink)
if files(scratch/'publication') != files('docs/results'):
    raise SystemExit('Study publication differs from the frozen edition')
run(sys.executable, 'scripts/decimal_check.py', '--report', scratch/'decimal.json')
if json.loads((scratch/'decimal.json').read_bytes()) != json.loads(Path('docs/qa/decimal.json').read_bytes()):
    raise SystemExit('Independent Decimal reference changed')
print('PASS study exports and independent reference', flush=True)
run('node', 'scripts/browser.mjs', '--report', scratch/'study-browser.json')
run('node', 'scripts/pulse-browser.mjs')
print('PASS offline checkout')
