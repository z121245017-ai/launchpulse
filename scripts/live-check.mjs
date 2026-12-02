import {browser} from './browser-runtime.mjs';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import {parseArgs} from 'node:util';
const args=parseArgs({options:{fixture:{type:'boolean'},report:{type:'string'}}}).values;
const srv=createServer((req,res)=>{if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(fs.readFileSync('dist/offline.html'));}else{res.writeHead(204);res.end();}});
await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));const base='http://127.0.0.1:'+srv.address().port+'/';
const b=await browser();const ctx=await b.newContext(),p=await ctx.newPage();const responses=[];
p.on('response',resp=>{if(resp.url().startsWith('https:'))responses.push({url:resp.url(),status:resp.status()});});
const report={mode:args.fixture?'transport fixtures':'real public keyless HTTPS',responses};
try{await p.goto(base);await p.locator('[data-tab=sources]').click();
 if(args.fixture){
   let count=0;
   await p.route('https://api.coingecko.com/**',async route=>{count++;const result=count===1?{status:429,headers:{'Retry-After':'1'}}:count===2?{status:200,body:fs.readFileSync('data/raw/categories.json','utf8')}:{status:503};
     await route.fulfill({contentType:'application/json',...result});});
   let clicked=p.click('[data-do=load-cats]');await clicked;await p.waitForFunction(()=>document.querySelector('#live-status').textContent.includes('Rate limited'));
   await p.waitForFunction(()=>document.querySelector('#live-status').textContent.includes('tape loaded'));assert.equal(count,2);
   await p.click('[data-do=load-cats]');await p.waitForFunction(()=>document.querySelector('#live-status').textContent.includes('503'));assert((await p.locator('.mode').innerText()).includes('Live overlay'));await p.click('[data-do=restore]');
   await p.unroute('https://api.coingecko.com/**');await p.route('https://api.coingecko.com/**',route=>route.fulfill({status:429,headers:{'Retry-After':'2'}}));await p.click('[data-do=load-cats]');await p.waitForFunction(()=>document.querySelector('#live-status').textContent.includes('Rate limited'));await p.click('[data-tab=study]');await p.click('[data-tab=sources]');assert((await p.locator('.mode').innerText()).includes('Frozen real capture'));assert((await p.locator('#live-status').innerText()).includes('canceled'));
   report.checks=['429 wait shown and exactly one retry succeeds','503 retains the labeled prior overlay','navigation cancels a rate-limited read','restore returns frozen capture'];
 }else{
   for(const [action,done] of [['load-cats','tape loaded'],['load-pool','Live pool loaded']]){
     await p.click('[data-do='+action+']');await p.waitForFunction(t=>{const s=document.querySelector('#live-status').textContent;return s.includes(t)||s.includes('retained');},done,{timeout:50000});
     const status=await p.locator('#live-status').innerText();report[action]=status;console.log(action,status);assert(status.includes(done),status);
   }
   assert((await p.locator('.mode').innerText()).includes('one Solana pool + category tape'));
   const dl=p.waitForEvent('download');await p.click('[data-do=json]');const d=await dl;const obj=JSON.parse(fs.readFileSync(await d.path(),'utf8'));report.liveReceipts=obj.receipts.filter(x=>x.id.startsWith('live-'));assert.equal(report.liveReceipts.length,3);assert.equal(obj.pools.length,1);
   await p.click('[data-do=restore]');report.restored=(await p.locator('.mode').innerText()).includes('Frozen real capture');assert(report.restored);
 }
 report.result='PASS';
}finally{await ctx.close();await b.close();await new Promise(ok=>srv.close(ok));if(args.report){await mkdir(path.dirname(args.report),{recursive:true});fs.writeFileSync(args.report,JSON.stringify(report,null,2)+'\n');}}
