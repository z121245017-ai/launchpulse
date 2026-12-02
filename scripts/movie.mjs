import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {browser} from './browser-runtime.mjs';
const work=path.resolve('.work/film'),proof=path.resolve('docs/film-proof');fs.mkdirSync(work,{recursive:true});fs.mkdirSync(proof,{recursive:true});
const stage=path.join(work,'stage.html'),target=pathToFileURL(path.resolve('dist/offline.html')).href;
fs.writeFileSync(stage,'<!doctype html><html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#f7f5ec;width:100vw;height:100vh;display:grid;place-items:center}iframe{border:0;width:1680px;height:856px;background:#f7f5ec}</style><iframe src="'+target+'"></iframe></html>');
const scenes=[
 ['The first month','Only one of four measured pools cleared the day-30 floor. Another 53 outcomes were unresolved.'],
 ['A real threshold crossing','At day seven, this Meteora pool recorded $26,719 in reserves. It cleared the $10,000 definition.'],
 ['Raise the reserve floor','The same pool falls below $100,000. The observations and the pool address stay the same.'],
 ['Right-censoring','This Meteora DBC pool was hours old. At day 30 its outcome stays unknown at either threshold.'],
 ['Narrative rotation','DeFi gained 0.37 percentage points of basket share. RWA lost 0.29 points over the same week.'],
 ['A sourced weekly note','Select a numerical claim to trace its endpoint, UTC retrieval time, raw field and SHA-256.'],
 ['The card studio','Choose a weekly shift or an ending share. The publication card carries its timestamp and data credits.'],
 ['The exported card','This 1600 × 900 PNG was downloaded from the desk. The same chart is available as SVG and an offline iframe.']
];
const clips=[];const browserInstance=await browser();
const capCtx=await browserInstance.newContext({viewport:{width:1920,height:120},offline:true});const cp=await capCtx.newPage();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
const threshold='HUsqjTupNDPMaqR8X1Yv92P2ctGREeBywhvvKgEmPy62',young='J8ErLKH9P2LyeAvGgRhHf9NrQb4wvePew5Lx3i2A6hAi';
try{for(const [i,[title,line]] of scenes.entries()){
 const num=String(i+1).padStart(2,'0');
 await cp.setContent('<style>*{box-sizing:border-box}body{margin:0;width:1920px;height:120px;display:grid;place-items:center;background:#102b25;color:#fff9ed;font:500 31px/1.24 Arial,sans-serif;text-align:center}p{margin:0;max-width:1700px}</style><p></p>');await cp.locator('p').evaluate((el,text)=>el.textContent=text,line);
 const bounds=await cp.locator('p').boundingBox();assert(bounds.y>=10&&bounds.y+bounds.height<111);
 await cp.screenshot({path:path.join(proof,'caption-'+num+'.png')});
 const ctx=await browserInstance.newContext({viewport:{width:1920,height:960},offline:true,acceptDownloads:true,recordVideo:{dir:work,size:{width:1920,height:960}}});
 const page=await ctx.newPage();page.setDefaultTimeout(6500);await page.goto(pathToFileURL(stage).href);const f=page.frames().find(frame=>frame.url()===target);if(!f)throw Error('Missing captured desk');
 await f.locator('h1').waitFor();await f.evaluate(()=>document.fonts.ready);
 await f.addStyleTag({content:'html{scrollbar-width:none}body{padding-bottom:105vh}dialog{scrollbar-width:none}'});const tab=x=>f.locator('[data-tab="'+x+'"]').click(),act=x=>f.locator('button[data-do="'+x+'"]').click();
 async function frameAt(start,end,maxHeight=858){
   await page.locator('iframe').evaluate(el=>el.style.height='878px');
   await f.evaluate(([a,b])=>{window.scrollTo(0,0);if(a)window.scrollTo(0,Math.max(0,document.querySelector(a).getBoundingClientRect().top-14));},[start,end]);
   const h=await f.evaluate(([selector,limit])=>{
     const r=document.querySelector(selector).getBoundingClientRect(),wish=Math.min(limit,Math.ceil(r.bottom+16));const lines=[];
     const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('script,style,desc,title,dialog:not([open])'))continue;const range=new Range();range.selectNodeContents(n);for(const t of range.getClientRects())if(t.width&&t.height)lines.push(t);}
     for(let y=wish;y>wish-80;y--)if(!lines.some(t=>t.top-2<y&&y<t.bottom+2))return y;throw Error('Cannot frame whole lines');
   },[end,maxHeight]);await page.locator('iframe').evaluate((el,h)=>el.style.height=h+'px',h);
 }
 async function pool(id,venue,age,status,reserve){
   await f.selectOption('#venue',venue);await f.selectOption('#day',age);await f.selectOption('#kind',status);await f.selectOption('#reserve',reserve);
   await f.locator('[data-pool="'+id+'"]').click();
   await f.addStyleTag({content:'dialog[open]{max-height:810px}dialog[open] #dialogbody{padding-top:12px}dialog[open] dl{margin-bottom:12px}'});
 }
 async function point(loc){await loc.hover();}
 if(i===0){await frameAt(null,'.figure');}
 if(i===1){await pool(threshold,'meteora','7','passing','10000');}
 if(i===2){await f.selectOption('#reserve','100000');await pool(threshold,'meteora','7','below','100000');}
 if(i===3){await pool(young,'meteora-dbc','30','unknown','100000');}
 if(i===4){await tab('rotation');await frameAt(null,'.figure');}
 if(i===5){await tab('rotation');await act('write');await frameAt('.note','.note',800);}
 if(i===6){await tab('studio');await f.selectOption('#card','rotation');await frameAt('.intro','.card-preview',855);}
 if(i===7){
   await tab('studio');await f.selectOption('#card','rotation');await f.selectOption('#measure','share');const ready=page.waitForEvent('download');await act('png');const saved=path.join(work,'published.png');await (await ready).saveAs(saved);
   const display=path.join(work,'published.html');fs.writeFileSync(display,'<!doctype html><style>html,body{margin:0}img{width:100%;display:block}</style><img src="published.png" alt="Exported LaunchPulse narrative card">');
   await page.locator('iframe').evaluate((el,src)=>{el.style.width='1536px';el.style.height='864px';el.src=src;},pathToFileURL(display).href);await page.frameLocator('iframe').locator('img').evaluate(img=>img.decode());
 }
 await wait(350);const start=performance.now();
 await wait(2600);
 if(i===0)await point(f.locator('g[data-day="30"]:visible'));
 if(i>=1&&i<=3)await point(f.locator('dialog dd').nth(i===3?4:5));
 if(i===4)await point(f.locator('g[data-sector="decentralized-finance-defi"]:visible'));
 if(i===5){await f.locator('[data-claim="0"]').click();}
 if(i===6){await f.selectOption('#measure','share');await frameAt('.intro','.card-preview',855);}
 if(i===7)await page.mouse.move(1550,815);
 await wait(start+7250-performance.now());
 await page.screenshot({path:path.join(proof,'screen-'+num+'.png'),animations:'disabled'});
 const rect=await page.locator('iframe').boundingBox();assert(rect.y>=8&&rect.y+rect.height<=952);
 await wait(start+11550-performance.now());const video=page.video();await ctx.close();const native=await video.path();const renamed=path.join(work,'ui-'+num+'.webm');fs.renameSync(native,renamed);
 clips.push({scene:i+1,title,caption:line,duration:11,frame:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},captionBox:bounds});console.log('Captured',num,title);
}}finally{await capCtx.close();await browserInstance.close();}
fs.writeFileSync(path.join(proof,'scenes.json'),JSON.stringify(clips,null,2)+'\n');
