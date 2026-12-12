import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {browser} from './browser-runtime.mjs';

const file=pathToFileURL('dist/offline.html').href;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const archive=JSON.parse(readFileSync('data/snapshot.json','utf8'));
const docs=Object.fromEntries(['new','trending'].map(id=>{
  const receipt=archive.receipts[id],bytes=readFileSync('data/'+receipt.file);
  assert.equal(hash(bytes),receipt.sha256);
  return [id,JSON.parse(bytes)];
}));
const read=ref=>{
  const [id,path]=ref.split('#/');
  return path.split('/').reduce((v,k)=>v[k],docs[id]);
};

// Executed in the browser. Check scroll extents as well as the actual rendered
// text against the viewport, clipping ancestors, and SVG viewports. Vertical
// scrolling in long pages and evidence dialogs is intentional.
function geometry(screenshot){
  const issues=[],root=document.documentElement;
  const horizontal=Math.max(root.scrollWidth,document.body.scrollWidth)-innerWidth;
  const label=el=>el.id||el.getAttribute('class')||el.localName;
  const shown=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
  for(const el of document.querySelectorAll('body *')){
    if(!shown(el)||el.matches('option,script,style,title,desc'))continue;
    const rect=el.getBoundingClientRect();
    if(rect.width&&(rect.left<-.5||rect.right>innerWidth+.5))issues.push(label(el)+' outside viewport');
    // SVG text has glyph offsets in viewBox coordinates, not a scroll port.
    if(el instanceof SVGTextElement){
      const svg=el.ownerSVGElement.getBoundingClientRect();
      if(rect.left<svg.left-.5||rect.right>svg.right+.5||rect.top<svg.top-.5||rect.bottom>svg.bottom+.5){
        issues.push(label(el)+' clipped by SVG');
      }
    }else if(el.clientWidth&&el.scrollWidth>el.clientWidth&&!el.matches('input,textarea')){
      issues.push(label(el)+' scrolls horizontally by '+(el.scrollWidth-el.clientWidth));
    }
    if(el.matches('button,a,select,input')&&rect.width&&
      (rect.width<1||rect.height<1))issues.push(label(el)+' empty control');
  }
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let boxes=0;
  for(let n=walker.nextNode();n;n=walker.nextNode()){
    const el=n.parentElement;
    if(!n.textContent.trim()||el.closest('option,script,style,title,desc,dialog:not([open])')||!shown(el))continue;
    const range=document.createRange();range.selectNodeContents(n);
    for(const r of range.getClientRects()){
      if(!r.width||!r.height)continue;
      boxes++;
      if(r.left<-.5||r.right>innerWidth+.5)issues.push(label(el)+' text outside');
      if(screenshot&&r.top<innerHeight&&r.bottom>innerHeight)issues.push(label(el)+' screenshot bottom');
      for(let a=el;a&&a!==document.body;a=a.parentElement){
        const c=getComputedStyle(a),box=a.getBoundingClientRect();
        if(c.overflowX!=='visible'&&(r.left<box.left-1||r.right>box.right+1))issues.push(label(a)+' text clipped horizontally');
        if(['hidden','clip'].includes(c.overflowY)&&(r.top<box.top-1||r.bottom>box.bottom+1))issues.push(label(a)+' text clipped vertically');
      }
    }
  }
  if(screenshot){
    for(const selector of ['.pulse-head','.pulse-tools','.spotlight',innerWidth>800?'.ranking':'.ranked']){
      const box=document.querySelector(selector).getBoundingClientRect();
      if(box.top<0||box.bottom>innerHeight)issues.push(selector+' not fully visible');
    }
  }
  return {horizontal,issues:[...new Set(issues)],boxes};
}

// Parse the actual typed download with Python's CSV reader, independently of
// the app's serializer. Every column, type and row must match the JSON file.
function checkDownloads(files,expected,windowKey){
  const json=JSON.parse(files.json),md=files.md.toString('utf8');
  const decoded=JSON.parse(execFileSync('python3',['-c',`
import csv,io,json,sys
out={}
for row in csv.DictReader(io.StringIO(sys.stdin.buffer.read().decode('utf-8'),newline='')):
    group=out.setdefault(row.pop('table'),[])
    assert int(row.pop('row'))==len(group)
    assert row.pop('credit_url')=='https://www.coingecko.com/'
    group.append({k:json.loads(v) for k,v in row.items() if v!=''})
print(json.dumps(out))
`],{input:files.csv}));
  assert.deepEqual(decoded,json);
  assert.equal(json.parameters[0].count,expected);
  assert.equal(json.parameters[0].window,windowKey);
  assert.equal(json.pools.length,expected);
  assert.equal(new Set(json.pools.map(r=>r.address)).size,expected);
  const pointers=[...md.matchAll(/`((?:new|trending)#\/data\/\d+)`/g)].map(m=>m[1]);
  assert.deepEqual(pointers,json.pools.map(r=>r.source));
  for(const key of ['attribution','onchainAttribution','attributionUrl','onchainUrl']){
    assert.ok(md.includes(json.parameters[0][key]));
  }
  for(const {id,sha256} of json.receipts){
    assert.equal(sha256,archive.receipts[id].sha256);
    assert.ok(md.includes(sha256));
  }
  for(const [i,row] of json.pools.entries()){
    const a=read(row.source).attributes;
    assert.equal(row.position,i+1);
    assert.equal(a.address,row.address);
    assert.equal(a.name,row.name);
    assert.equal(row.volumeRef,row.source+'/attributes/volume_usd/'+windowKey);
    assert.equal(row.changeRef,row.source+'/attributes/price_change_percentage/'+windowKey);
    assert.equal(row.reserveRef,row.source+'/attributes/reserve_in_usd');
    assert.equal(Number(read(row.volumeRef)),row.volumeUsd);
    assert.equal(Number(read(row.changeRef)),row.priceChangePct);
    assert.equal(Number(read(row.reserveRef)),row.reserveUsd);
    const heat=Math.log10(1+Number(a.volume_usd[windowKey]))*(1+Math.min(1,Math.abs(Number(a.price_change_percentage[windowKey]))/100));
    assert(Math.abs(heat-row.heat)<1e-10);
    if(json.parameters[0].flagged)assert(row.flags);
    if(i>0){
      const metric=r=>json.parameters[0].sort==='move'?Math.abs(r.priceChangePct):r.heat;
      assert(metric(json.pools[i-1])>=metric(row));
    }
  }
  return json;
}

async function exercise(b,width,height){
  const ctx=await b.newContext({viewport:{width,height},deviceScaleFactor:1,offline:true,acceptDownloads:true,serviceWorkers:'block'});
  const errors=[],external=[],checks=[],downloads=[];
  ctx.on('request',req=>{if(!/^(file|data|blob|about):/.test(req.url()))external.push(req.url());});
  ctx.on('page',p=>{
    p.on('websocket',socket=>external.push(socket.url()));
    p.on('pageerror',err=>errors.push(err.message));
    p.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text());});
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(6000);
  const get=selector=>p.locator(selector);
  const act=key=>get('[data-do="'+key+'"]').click();
  const preset=key=>get('[data-preset="'+key+'"]').click();
  const tab=key=>get('[data-tab="'+key+'"]').click();
  const count=async()=>Number(await get('#match-count').innerText());
  async function layout(state,screenshot=false){
    await p.evaluate(()=>document.fonts.ready);
    const metrics=await p.evaluate(geometry,screenshot);
    assert.equal(metrics.horizontal,0,width+' '+state);
    assert.deepEqual(metrics.issues,[],width+' '+state+' '+metrics.issues.join(', '));
    assert(metrics.boxes>10);
    checks.push({state,...metrics});
  }
  async function exportBrief(n,w){
    // Chromium drops the eleventh file in a rapid download burst. Pace
    // whole batches before clicking. Never retry or skip a missing event.
    if(downloads.length===9)await pause(1100);
    await act('export-brief');
    await layout('export '+w);
    const files={};
    for(const ext of ['md','json','csv']){
      const ready=p.waitForEvent('download');
      await get('[data-brief="'+ext+'"]').click();
      const dl=await ready;
      assert.equal(await dl.failure(),null);
      const bytes=readFileSync(await dl.path());
      assert.match(dl.suggestedFilename(),/^launchpulse-pulse-/);
      downloads.push({file:dl.suggestedFilename(),window:w,rows:n,bytes:bytes.length,sha256:hash(bytes)});
      files[ext]=bytes;
    }
    await act('close');
    return checkDownloads(files,n,w);
  }

  // Chromium can reset its network state when navigating from about:blank
  // into a file renderer. Keep the context offline and enforce it there too.
  await ctx.route(/^https?:/,route=>route.abort('internetdisconnected'));
  const cdp=await ctx.newCDPSession(p);
  const offline={offline:true,latency:0,downloadThroughput:0,uploadThroughput:0};
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',offline);
  await p.goto(file+'#pulse');
  await cdp.send('Network.emulateNetworkConditions',offline);
  await get('.ranked').first().waitFor();
  assert.equal(await p.evaluate(()=>navigator.onLine),false);
  assert.equal(await count(),40);
  assert.equal(await get('.spotlight h2').innerText(),'CLAUDIA / SOL');
  assert.equal(await get('.ranked').count(),7);
  await layout('all pools',true);
  const shot=await p.screenshot({animations:'disabled',fullPage:false});
  assert.deepEqual([shot.readUInt32BE(16),shot.readUInt32BE(20)],[width,height]);
  const all=await exportBrief(40,'h24');
  assert.equal(all.parameters[0].flagCount,15);
  for(let n=2;n<=6;n++){
    await get('[data-page="1"]').click();
    assert.equal(await get('.ranked').first().getAttribute('data-pick'),all.pools[(n-1)*7].address);
    await layout('page '+n);
  }
  assert(await get('[data-page="1"]').isDisabled());
  await get('[data-page="-1"]').click();
  assert.equal(await get('.ranked').first().getAttribute('data-pick'),all.pools[28].address);
  await preset('new');
  assert.equal(await count(),20);
  assert.equal(await get('#pulse-window').inputValue(),'m5');
  assert.equal(await get('.spotlight h2').innerText(),'Jellykit / SOL');
  await layout('new');
  const recent=await exportBrief(20,'m5');
  assert(recent.pools.every(r=>r.feed==='new'&&r.shortHistory));
  assert.ok(recent.pools.some(r=>r.name==='巴菲特 / SOL'));
  await get('.ranked').nth(1).click();
  assert.match(await get('.signals').innerText(),/Price drop/);
  await get('[data-window=h6]').click();
  assert.equal(await get('#pulse-window').inputValue(),'h6');
  assert.equal(await get('.spotlight h2').innerText(),'FOMOCAT / SOL');
  await layout('other window');
  await act('trace');
  const evidence=await get('#dialogbody').innerText();
  for(const t of ['volume_usd/h6','price_change_percentage/h6','reserve_in_usd','Price drop',archive.receipts.new.sha256]){
    assert.ok(evidence.includes(t),t);
  }
  await layout('evidence');
  const local=get('.receipt a[href^="../data/"]');
  const opened=ctx.waitForEvent('page');
  await local.click();
  const source=await opened;
  await source.waitForLoadState();
  assert.equal(source.url(),pathToFileURL('data/raw/new.json').href);
  await source.close();
  await act('close');
  await preset('flagged');
  assert.equal(await count(),15);
  await layout('flagged');
  const flagged=await exportBrief(15,'h24');
  assert.equal(flagged.pools[0].name,'Warren / BRK.Bx');
  assert.deepEqual(flagged.pools.map(r=>r.address).sort(),all.pools.filter(r=>r.flags).map(r=>r.address).sort());
  await preset('volume');
  assert.equal(await get('#pulse-sort').inputValue(),'volume');
  await layout('volume');
  if(await get('[data-do=filters]').isVisible())await act('filters');
  await get('#pulse-venue').selectOption('pumpswap');
  await get('#pulse-sort').selectOption('born');
  await layout('venue and order');
  for(const w of ['m5','m15','m30','h1','h6','h24']){
    await get('#pulse-window').selectOption(w);
    assert.equal(await get('.volume-chart [aria-pressed=true]').getAttribute('data-window'),w);
    await layout(w);
  }
  await get('#pulse-search').fill('Jellykit');
  assert.equal(await count(),1);
  await layout('filtered search');
  const single=await exportBrief(1,'h24');
  assert.equal(single.pools[0].name,'Jellykit / SOL');
  assert.equal(single.parameters[0].search,'Jellykit');
  assert.equal(single.parameters[0].venue,'pumpswap');
  await get('#pulse-search').fill('no such pool');
  assert.equal(await count(),0);
  assert.equal(await get('.ranked,.spotlight').count(),0);
  assert(await get('[data-do=export-brief]').isDisabled());
  await layout('no results');
  await act('clear-selection');
  assert.equal(await count(),40);
  await get('.pulse-method summary').click();
  await layout('method');

  for(const key of ['study','rotation','studio','sources']){
    await tab(key);await layout(key);
  }
  await get('#access').selectOption('demo');
  await act('load-pool');
  assert.match(await get('#live-status').innerText(),/No API key.*cached pool/);
  await tab('study');
  assert.equal(await get('.poolrow').count(),1);
  assert.match(await get('.mode').innerText(),/Frozen cache/);
  await layout('cached study');
  await tab('sources');await act('clear-key');await act('load-cats');
  assert.match(await get('#live-status').innerText(),/Offline mode.*restored/);
  await tab('pulse');assert.equal(await count(),40);
  await layout('return');
  assert.equal(await p.evaluate(()=>navigator.onLine),false);
  await ctx.close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  const screenshot='artifacts/screenshots/pulse-'+width+'x'+height+'.png';
  return {shot,report:{width,height,screenshot,sha256:hash(shot),errors,externalRequests:external,checks,downloads}};
}

const b=await browser();
const results=[];
try{
  for(const [width,height] of [[1280,800],[390,844]])results.push(await exercise(b,width,height));
}finally{await b.close();}
mkdirSync('artifacts/screenshots',{recursive:true});
for(const {shot,report} of results){
  writeFileSync(report.screenshot,shot);
  console.log('PASS',report.width+'×'+report.height,report.checks.length,'layouts,',report.downloads.length,'brief downloads, zero clipping, overflow, external requests or console errors/warnings');
}
const report={browser:'Chromium '+b.version(),mode:'offline file, no key',offlineHtmlSHA256:hash(readFileSync('dist/offline.html')),
  viewports:results.map(item=>item.report)};
writeFileSync('artifacts/pulse-browser.json',JSON.stringify(report,null,2)+'\n');
