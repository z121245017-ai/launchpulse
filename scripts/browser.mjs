import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {browser} from './browser-runtime.mjs';
const args=parseArgs({options:{report:{type:'string'},screens:{type:'boolean'}}}).values;
const out=path.resolve('.work/browser');fs.mkdirSync(out,{recursive:true});
const study=JSON.parse(fs.readFileSync('data/snapshot.json','utf8'));
const threshold='HUsqjTupNDPMaqR8X1Yv92P2ctGREeBywhvvKgEmPy62';
const newborn='J8ErLKH9P2LyeAvGgRhHf9NrQb4wvePew5Lx3i2A6hAi';
const sha=v=>createHash('sha256').update(v).digest('hex');
const report={mode:'offline file URL with network disabled',viewports:[],screenshots:[]};
const file=pathToFileURL(path.resolve('dist/offline.html')).href;
const b=await browser();report.chromium=b.version();
async function screenshot(page,name,anchor){
 await page.evaluate(()=>window.scrollTo(0,0));await page.evaluate(()=>document.fonts.ready);
 const geometry=await page.evaluate(selector=>{
   const el=document.querySelector(selector);const box=el.getBoundingClientRect();
   const lower=Math.ceil(Math.max(box.bottom,document.querySelector('.rail')?.getBoundingClientRect().bottom||0))+14;const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
   const lines=[];for(let n=walker.nextNode();n;n=walker.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('script,style,title,desc,dialog:not([open])'))continue;const range=new Range();range.selectNodeContents(n);for(const r of range.getClientRects())if(r.width&&r.height)lines.push([Math.floor(r.top),Math.ceil(r.bottom)]);}
   for(let end=lower;end>lower-125;end--){if(!lines.some(([a,b])=>a-2<end&&end<b+2))return {width:innerWidth,height:end,textCrossingsAtBottom:0};}
   throw Error('No clean screenshot boundary for '+selector);
 },anchor);
 const dir=path.resolve('docs/screenshots');fs.mkdirSync(dir,{recursive:true});const image=path.join(dir,name+'.png');
 await page.screenshot({path:image,fullPage:true,clip:{x:0,y:0,width:geometry.width,height:geometry.height},animations:'disabled'});
 report.screenshots.push({name:name+'.png',...geometry,sha256:sha(fs.readFileSync(image))});
}
try{for(const [width,height] of [[1440,900],[768,900],[390,844],[320,740]]){
 const ctx=await b.newContext({viewport:{width,height},offline:true,acceptDownloads:true,permissions:['clipboard-read','clipboard-write']});
 const errors=[],external=[],overflow=[],exports=[],flows=[];
 ctx.on('request',req=>{if(/^https?:/.test(req.url()))external.push(req.url());});
 ctx.on('page',p=>{p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});});
 const p=await ctx.newPage();p.setDefaultTimeout(5500);
 const tab=key=>p.locator('[data-tab="'+key+'"]').click();
 const act=key=>p.locator('button[data-do="'+key+'"]').click();
 const visible=sel=>p.locator(sel+':visible').first();
 async function layout(name){
   const diff=await p.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth,document.body.scrollWidth-innerWidth));
   overflow.push({view:name,px:diff});assert.equal(diff,0,width+' '+name);
 }
 async function download(key){
   const wait=p.waitForEvent('download');await act(key);const dl=await wait;const filename=path.join(out,width+'-'+exports.length+'-'+dl.suggestedFilename());await dl.saveAs(filename);
   const bytes=fs.readFileSync(filename);assert(bytes.length>100);exports.push({action:key,bytes:bytes.length,sha256:sha(bytes)});
   return {bytes,filename};
 }
 async function copied(key){await act(key);await p.waitForFunction(()=>document.querySelector('.toast.show')?.textContent==='Copied to clipboard');return p.evaluate(()=>navigator.clipboard.readText());}
 await p.goto(file);await p.locator('h1').waitFor();await p.evaluate(()=>document.fonts.ready);
 assert.equal(await p.evaluate(()=>document.fonts.check('18px Newsreader')&&document.fonts.check('18px "DM Sans"')),true);
 assert((await p.locator('.dek').innerText()).includes('1 of 4'));await layout('survival');
 if(args.screens&&width===1440)await screenshot(p,'01-survival','.figure');
 await visible('[data-day="7"]').click();assert.equal(await p.locator('#day').inputValue(),'7');await p.locator('#venue').selectOption('meteora');await p.locator('#kind').selectOption('passing');
 await p.locator('[data-pool="'+threshold+'"]').click();assert((await p.locator('dialog').innerText()).includes(threshold));assert((await p.locator('dialog').innerText()).includes('Meets thresholds'));await layout('pool receipt');await act('close');
 await p.locator('#reserve').selectOption('100000');await p.locator('#kind').selectOption('below');await p.locator('[data-pool="'+threshold+'"]').click();assert((await p.locator('dialog').innerText()).includes('Below thresholds'));await act('close');
 await p.locator('#venue').selectOption('meteora-dbc');await p.locator('#day').selectOption('30');await p.locator('#kind').selectOption('unknown');
 await p.locator('[data-pool="'+newborn+'"]').click();assert((await p.locator('dialog').innerText()).includes('Right-censored · insufficient age'));assert((await p.locator('dialog .receipt code').count())>0);await act('close');
 await p.locator('#peak').check();assert((await p.locator('.dek').innerText()).includes('no measured outcomes'));await p.locator('#peak').uncheck();
 await p.locator('#volume').fill('');assert(await p.locator('[data-do=json]').isDisabled());await tab('studio');assert(await p.locator('[data-do=png]').isDisabled());await tab('study');
 await p.locator('#volume').pressSequentially('12.5');assert.equal(await p.locator('#volume').inputValue(),'12.5');await p.locator('#volume').fill('1000');await p.locator('#venue').selectOption('all');await p.locator('#reserve').selectOption('10000');flows.push('age drill-down, real threshold crossing, DBC right censor, peak, invalid export guard');
 await tab('rotation');await layout('rotation');await act('share');await visible('g[data-sector]').click();assert((await p.locator('dialog').innerText()).includes('Representative Solana pool'));await act('all-basket');assert((await p.locator('dialog').innerText()).includes('Allocation denominator'));await act('close');await act('delta');
 if(args.screens&&width===1440)await screenshot(p,'02-rotation','.figure');
 await act('write');await p.locator('[data-claim="0"]').click();assert((await p.locator('dialog').innerText()).includes('SHA-256'));await act('next');await act('prev');await act('close');
 const note=await copied('copy-md');const plain=await copied('copy-txt');const thread=await copied('copy-thread');assert(note.includes('](#e1)'));assert(plain.includes('SHA-256'));assert(thread.trim().split('\n\n').every(x=>x.length<=280));
 assert.equal((await download('save-md')).bytes.toString(),note);assert.equal((await download('save-txt')).bytes.toString(),plain);flows.push('sector sources, both metrics, denominator ledger, weekly citations, three clipboard formats');
 await tab('studio');await layout('studio');
 for(const chart of ['survival','rotation']){
   await p.selectOption('#card',chart);if(chart==='rotation')await p.selectOption('#measure','share');
   if(args.screens&&width===1440&&chart==='rotation')await screenshot(p,'03-card-studio','.card-preview');
   const svg=await download('svg'),png=await download('png'),html=await download('html');
   assert.deepEqual([png.bytes.readUInt32BE(16),png.bytes.readUInt32BE(20)],[1600,900]);assert(svg.bytes.toString().includes('Data provided by CoinGecko'));assert((await copied('embed')).includes('srcdoc='));
   for(const item of [svg,png,html]){const opened=await ctx.newPage();await opened.goto(pathToFileURL(item.filename).href);
     if(item===html){const frame=opened.frameLocator('iframe');assert.equal(await frame.locator('svg').getAttribute('viewBox'),'0 0 1600 900');assert((await frame.locator('svg').textContent()).includes('GeckoTerminal'));}
     else if(item===png){const dim=await opened.locator('img').evaluate(el=>[el.naturalWidth,el.naturalHeight]);assert.deepEqual(dim,[1600,900]);}
     else assert.equal(await opened.locator('svg').getAttribute('width'),'1600');
     await opened.close();}
 }
 const json=await download('json'),csv=await download('csv');const pub=JSON.parse(json.bytes.toString());
 assert(json.bytes.equals(fs.readFileSync('docs/results/study.json')));assert(csv.bytes.equals(fs.readFileSync('docs/results/study.csv')));assert.equal(note,fs.readFileSync('docs/results/weekly-note.md','utf8'));assert.equal(pub.outcomes.length,57*6);assert.deepEqual(pub.ageCurve.filter(x=>[7,30].includes(x.day)).map(x=>[x.pass,x.observed]),[[4,8],[1,4]]);
 assert(csv.bytes.toString().includes('"table","row","credit_url"'));flows.push('SVG, 1600×900 PNG and standalone iframe from both chart types opened; Markdown, text, JSON and CSV read back');
 await tab('sources');await layout('sources');await act('receipts');assert((await p.locator('dialog').innerText()).includes('(document root)'));await act('close');
 await p.selectOption('#access','demo');assert.equal(await p.locator('#api-key').getAttribute('type'),'password');await act('clear-key');assert.equal(await p.inputValue('#access'),'public');await p.fill('#live-address','invalid');await act('load-pool');assert((await p.locator('#live-status').innerText()).includes('32-byte'));await act('restore');flows.push('root sources, optional credential controls, invalid address rejection and restore');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.viewports.push({width,height,overflow,errors,externalRequests:external,flows,exports});await ctx.close();
}}finally{await b.close();}
if(args.report){fs.mkdirSync(path.dirname(args.report),{recursive:true});fs.writeFileSync(args.report,JSON.stringify(report,null,2)+'\n');}
console.log('PASS',report.viewports.map(v=>v.width+'×'+v.height+': '+v.exports.length+' verified downloads').join(' | '));
