"""Verify every decoded caption band and its boundary, and compare eight real UI witnesses."""
import argparse,hashlib,json,re,subprocess,tempfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
film=root/'docs/demo_launchpulse_1080p.mp4';proof=root/'docs/film-proof'
def cmd(args):return subprocess.check_output([str(v) for v in args],stderr=subprocess.STDOUT)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def verify(report,save_frames):
    info=json.loads(cmd(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,codec_name,avg_frame_rate,r_frame_rate,nb_frames,duration,pix_fmt','-of','json',film]))['streams'][0]
    assert (info['width'],info['height'],info['codec_name'],info['avg_frame_rate'],info['r_frame_rate'],info['pix_fmt'])==(1920,1080,'h264','24/1','24/1','yuv420p'),info
    assert int(info['nb_frames'])==2112 and abs(float(info['duration'])-88)<.002
    scenes=json.loads((proof/'scenes.json').read_text());assert len(scenes)==8
    frames=0;first=1080;last=0;upper_min=255;band_max=0;bounds=[]
    proc=subprocess.Popen(['ffmpeg','-v','error','-i',str(film),'-vf','crop=1920:122:0:958,format=gray','-f','rawvideo','-'],stdout=subprocess.PIPE)
    w=1920;size=w*122;table=bytes([0]*150+[255]*106)
    while True:
        buf=proc.stdout.read(size)
        if not buf:break
        assert len(buf)==size
        edge=min(buf[w:2*w]);seam=max(buf[2*w:3*w]);assert edge>200 and seam<77,(frames,edge,seam)
        upper_min=min(upper_min,edge);band_max=max(band_max,seam)
        mask=buf[2*w:].translate(table);a=mask.find(b'\xff');z=mask.rfind(b'\xff');assert 0<=a<z
        lo=960+a//w;hi=960+z//w;first=min(first,lo);last=max(last,hi);assert 966<=lo<=hi<=1072,(frames,lo,hi)
        frames+=1
    assert proc.wait()==0 and frames==2112
    if save_frames:(root/'docs/frames').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as scratch:
        for idx,scene in enumerate(scenes):
            n=f'{idx+1:02d}';start=11*idx;t=start+7.0
            log=Path(scratch)/('psnr'+n)
            cmd(['ffmpeg','-v','error','-ss',str(start),'-t','11','-i',film,'-loop','1','-framerate','24','-i',proof/('caption-'+n+'.png'),
                 '-filter_complex',f'[0:v]trim=end_frame=264,crop=1920:120:0:960,setpts=PTS-STARTPTS[a];[1:v]trim=end_frame=264,format=yuv420p[b];[a][b]psnr=stats_file={log}:shortest=1[score]',
                 '-map','[score]','-frames:v','264','-f','null','-'])
            lines=log.read_text().splitlines();assert len(lines)==264
            psnr=min(float(re.search(r'psnr_avg:([\d.]+|inf)',line)[1]) for line in lines);assert psnr>=35,(n,psnr)
            sim=Path(scratch)/('ssim'+n)
            cmd(['ffmpeg','-v','error','-ss',str(t),'-i',film,'-i',proof/('screen-'+n+'.png'),'-filter_complex',f'[0:v]crop=1920:960:0:0[a];[1:v]format=yuv420p[b];[a][b]ssim=stats_file={sim}[v]','-map','[v]','-frames:v','1','-f','null','-'])
            score=float(re.search(r'All:([\d.]+)',sim.read_text())[1]);assert score>=.96,(n,score)
            sample={'scene':idx+1,'seconds':t,'upperUiSSIM':score,'minCaptionPSNRdB':psnr,'comparedBandFrames':264}
            if idx in (0,3,7):
                name='decoded-'+n+'.png'
                output=root/'docs/frames'/name if save_frames else Path(scratch)/name
                cmd(['ffmpeg','-v','error','-y','-ss',str(t),'-i',film,'-frames:v','1',output])
                if not save_frames:assert digest(output)==digest(root/'docs/frames'/name)
                sample['decodedFrame']=name;sample['sha256']=digest(output)
            bounds.append(sample)
    res={'result':'PASS','stream':info,'sha256':digest(film),'decodedFrames':frames,'upperUiY':[0,959],'captionBandY':[960,1079],'observedLightGlyphY':[first,last],'minUiLumaAt959':upper_min,'maxBandLumaAt960':band_max,'scenes':bounds}
    if report:report.parent.mkdir(parents=True,exist_ok=True);report.write_text(json.dumps(res,indent=2)+'\n')
    print('PASS video',frames,'frames; caption glyph y',first,last,'; boundary',upper_min,band_max)
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--report',type=Path);a.add_argument('--save-frames',action='store_true');o=a.parse_args();verify(o.report,o.save_frames)
