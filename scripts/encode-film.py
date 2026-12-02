"""Stack two independently captured surfaces. No UI pixels are removed or painted over."""
from pathlib import Path
import json
import subprocess
root=Path(__file__).resolve().parents[1];temp=root/'.work/film';proof=root/'docs/film-proof'
def ff(*args):
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y',*map(str,args)],check=True)
for s in json.loads((proof/'scenes.json').read_text()):
    n=f"{s['scene']:02d}"
    ff('-sseof','-11.0','-i',temp/('ui-'+n+'.webm'),'-loop','1','-framerate','24','-i',proof/('caption-'+n+'.png'),
       '-filter_complex','[0:v]fps=24,setsar=1,tpad=stop_duration=1:stop_mode=clone[ui];[1:v]format=yuv420p,setsar=1[cap];[ui][cap]vstack=inputs=2[out]',
       '-map','[out]','-frames:v','264','-an','-c:v','libx264','-preset','fast','-crf','17','-pix_fmt','yuv420p','-threads','4',temp/('scene-'+n+'.mp4'))
(temp/'concat.txt').write_text(''.join("file 'scene-%02d.mp4'\n"%i for i in range(1,9)))
ff('-f','concat','-safe','0','-i',temp/'concat.txt','-c','copy','-movflags','+faststart',root/'docs/demo_launchpulse_1080p.mp4')
