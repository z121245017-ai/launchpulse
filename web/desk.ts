import './style.css';
import './pulse.css';
import {pulseDesk} from './pulse.ts';
import type {Format} from '../core/brief.ts';
import data from '../data/snapshot.json';
import {standard,verifyThresholds} from '../core/schema.ts';
import type {Snapshot} from '../core/schema.ts';
import {basketRefs,rotation} from '../core/research.ts';
import {esc,tables,csv,note,noteText} from '../core/publication.ts';
import {makeCard,embed} from '../core/charts.ts';
import {readDesk} from '../core/live.ts';
import type {Access} from '../core/live.ts';
import {mast,sourceLine,survival,narrative,studio,sources,creditsHTML,poolDetail,proofHTML} from './views.ts';
import type {DeskState} from './views.ts';
const frozen=data as unknown as Snapshot;let snapshot=frozen;
const pulse=pulseDesk(frozen);
const offline=()=>location.protocol==='file:'||location.pathname.endsWith('/offline.html')||!navigator.onLine;
function route():DeskState['tab']{
 const key=location.hash.slice(1);
 return key==='pulse'||key==='rotation'||key==='studio'||key==='sources'?key:'study';
}
const v:DeskState={tab:route(),t:{...standard},venue:'all',day:30,kind:'all',limit:8,card:'survival',metric:'delta',noteOpen:false,invalid:false,poolLive:false,marketLive:false,cachedPool:false};
let access:Access={mode:'public',key:''},address=frozen.pools[0].address,liveMessage='',task:AbortController|undefined,lastFocus:HTMLElement|null=null,proofPage=0,proofRefs:string[]=[],proofTitle='';
const root=document.getElementById('desk')!;
function render(preserveVolume=false){
 const onPulse=v.tab==='pulse',edition=onPulse?frozen:snapshot;
 const view=onPulse?pulse.render():v.tab==='study'?survival(snapshot,v):v.tab==='rotation'?narrative(snapshot,v):v.tab==='studio'?studio(snapshot,v):sources(snapshot,access.mode,address,offline());
 const html=mast(edition,v)+'<main class="shell">'+sourceLine(edition,v)+(v.invalid&&!onPulse?'<p class="warning" role="alert">Correct the daily volume in Survival study to publish or export. The results below retain the last valid settings.</p>':'')+view+
 (onPulse?'':'<div class="reportbar"><div><b>Research statements</b><small>Typed rows · current study settings · original source pointers</small></div><div class="actions"><button data-do="json">Download JSON</button><button data-do="csv">Download CSV</button></div></div>')+
 '<footer><b>LaunchPulse</b><span>'+creditsHTML+'</span></footer></main><dialog id="detail"><div class="dialoghead"><strong>Research evidence</strong><button data-do="close" aria-label="Close evidence">Close ×</button></div><div id="dialogbody"></div></dialog><div class="toast" id="toast" role="status"></div>';
 if(preserveVolume){
   const template=document.createElement('template');template.innerHTML=html;
   for(const selector of ['.intro','.main-col','.detail-block']){
     const next=template.content.querySelector(selector);
     if(next)root.querySelector(selector)?.replaceWith(next);
   }
   root.querySelector('.warning')?.remove();
   const warning=template.content.querySelector('.warning');
   if(warning)root.querySelector('.intro')?.before(warning);
   root.querySelector('#volume')?.setAttribute('aria-invalid',String(v.invalid));
 }else root.innerHTML=html;
 const guarded=new Set(['json','csv','svg','png','html','embed','write','copy-md','copy-txt','copy-thread','save-md','save-txt']);
 root.querySelectorAll<HTMLButtonElement>('button[data-do]').forEach(b=>{if(guarded.has(b.dataset.do!))b.disabled=v.invalid;});
 const k=root.querySelector<HTMLInputElement>('#api-key');if(k)k.value=access.key;
 const msg=root.querySelector('#live-status');if(msg)msg.textContent=liveMessage;
}
function tab(t:DeskState['tab']){
 if(task){task.abort();task=undefined;liveMessage='Read canceled.';}
 v.tab=t;
 if(route()!==t)history.replaceState(null,'','#'+t);
 render();window.scrollTo(0,0);
}
window.addEventListener('hashchange',()=>tab(route()));
function updatePulse(el:HTMLInputElement){
 pulse.change(el.id,el.value);
 if(el.id==='pulse-search'){
   // Keep the active input and IME composition intact.
   const template=document.createElement('template');
   template.innerHTML=pulse.render();
   for(const selector of ['.pulse-head','.shortcuts','.pulse-grid,.no-match']){
     root.querySelector(selector)!.replaceWith(template.content.querySelector(selector)!);
   }
 }else{render();document.getElementById(el.id)?.focus({preventScroll:true});}
}
function save(name:string,body:string|Blob,type='text/plain'){
 const url=URL.createObjectURL(body instanceof Blob?body:new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download='launchpulse-'+name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
let timer:number|undefined;
function tell(text:string){const node=document.getElementById('toast');if(!node)return;node.textContent=text;node.classList.add('show');clearTimeout(timer);timer=window.setTimeout(()=>node.classList.remove('show'),2500);}
function open(body:string,title='Research evidence'){
 root.querySelector('.dialoghead strong')!.textContent=title;
 const d=root.querySelector<HTMLDialogElement>('dialog')!;if(!d.open)lastFocus=document.activeElement as HTMLElement;root.querySelector('#dialogbody')!.innerHTML=body;if(!d.open)d.showModal();d.scrollTop=0;
}
function proofs(title:string,refs:string[],page=0){proofRefs=[...new Set(refs)];proofTitle=title;proofPage=page;
 open('<h2>'+esc(title)+'</h2><p>'+proofRefs.length+' source pointers.</p>'+proofRefs.slice(page*8,page*8+8).map(r=>proofHTML(snapshot,r)).join('')+'<div class="actions"><button data-do="prev" '+(page===0?'disabled':'')+'>Previous</button><button data-do="next" '+((page+1)*8>=proofRefs.length?'disabled':'')+'>Next</button></div>');}
async function copy(body:string){try{await navigator.clipboard.writeText(body);tell('Copied to clipboard');}catch{
 const box=document.createElement('textarea');box.value=body;box.setAttribute('aria-label','Copy text');document.body.append(box);box.select();const ok=document.execCommand('copy');box.remove();
 if(ok)tell('Copied to clipboard');else{open('<h2>Copy the selected text</h2><textarea id="manual-copy" aria-label="Copy text">'+esc(body)+'</textarea>');(document.getElementById('manual-copy') as HTMLTextAreaElement).select();}}
}
async function png(svg:string){
 const image=new Image(),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
 try{image.src=url;await image.decode();const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=900;const c=canvas.getContext('2d');if(!c)throw Error('Canvas unavailable');c.drawImage(image,0,0);
 const blob=await new Promise<Blob>((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('PNG export failed')),'image/png'));save('card.png',blob);}
 finally{URL.revokeObjectURL(url);}
}
async function live(mode:'pool'|'cats'){
 if(task)return;const control=new AbortController();task=control;
 const status=(s:string)=>{liveMessage=s;const el=root.querySelector('#live-status');if(el)el.textContent=s;};
 const fields=root.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('#live-address,#api-key,#access,[data-do="load-pool"],[data-do="load-cats"],[data-do="restore"],[data-do="clear-key"]');
 fields.forEach(x=>x.disabled=true);status('Reading the provider…');
 try{
  const result=await readDesk(frozen,snapshot,mode==='pool'?address:null,access,status,{offline:offline(),signal:control.signal});
  if(control.signal.aborted)return;
  snapshot=result.snapshot;
  if(result.cached){
    v.cachedPool=mode==='pool';v.poolLive=v.marketLive=false;v.venue=v.kind='all';v.limit=8;
    status(result.reason+' · '+(v.cachedPool?'One cached pool loaded. Open Survival study.':'Frozen category tape and study restored.'));
  }
  else if(mode==='pool'){v.cachedPool=false;v.poolLive=true;v.venue='all';v.kind='all';status('Live pool loaded · '+snapshot.pools[0].bars.length+' closed daily candles. Open Survival study.');}
  else{v.marketLive=true;status('Live category tape loaded. The historical basket keeps its frozen anchors.');}
 }catch(e){if(!control.signal.aborted)status((e as Error).message+'. Current data retained.');}finally{if(task===control){task=undefined;render();}}
}
root.addEventListener('click',async e=>{
 const el=(e.target as Element).closest<HTMLElement>('button,[data-day],[data-sector],a.wordmark');if(!el)return;
 if(el.matches('a.wordmark')){e.preventDefault();tab('study');return;}
 const d=el.dataset,act=d.do;
 if(d.tab){tab(d.tab as DeskState['tab']);return;}
 if(v.tab==='pulse'&&act!=='close'){
   if(act==='trace'){open(pulse.trace());return;}
   if(act==='export-brief'){open(pulse.exportDialog(),'Publication');return;}
   if(d.brief){
     const {filename,body,type}=pulse.download(d.brief as Format);
     save(filename,body,type);return;
   }
   pulse.action(d);render();
   const focus=act==='clear-selection'||act==='reset-pulse'?'[data-preset=all]':d.pick?'[data-pick="'+d.pick+'"]':d.preset?'[data-preset="'+d.preset+'"]':
     d.window?'[data-window="'+d.window+'"]':d.page?'[data-pick][aria-pressed=true]':'[data-do=filters]';
   root.querySelector<HTMLElement>(focus)?.focus({preventScroll:true});
   if(d.pick&&matchMedia('(max-width: 850px)').matches)root.querySelector('.spotlight')?.scrollIntoView({block:'nearest'});
   if(d.page)root.querySelector('.ranking')?.scrollIntoView({block:'nearest'});
   return;
 }
 if(d.day){v.day=Number(d.day);v.limit=8;render();document.querySelector('.detail-block')?.scrollIntoView({block:'start'});return;}
 if(d.venue){v.venue=d.venue;v.limit=8;render();return;}
 if(d.pool){open(poolDetail(snapshot,snapshot.pools.find(p=>p.address===d.pool)!,v));return;}
 if(d.sector){const x=snapshot.sectors.find(r=>r.id===d.sector)!;const row=rotation(snapshot).find(r=>r.id===x.id)!;
 open('<h2>'+esc(x.label)+'</h2><p>'+row.covered+' / '+row.selected+' members have both cap anchors. Shared members are split across their selected narratives.</p>'+
 '<p>Representative Solana pool · '+(x.leader?esc(x.leader.name)+' · '+esc(x.leader.venue)+'<br><code>'+esc(x.leader.address)+'</code>':'No verified pool returned')+'</p>'+
 '<p>'+x.members.map(m=>esc(m.name)+' · <code>'+esc(m.mint)+'</code>').join('<br>')+'</p><h3>Raw observations</h3>'+
 [x.ref+'/market_cap',x.ref+'/volume_24h',x.ref+'/market_cap_change_24h',...(x.leader?[x.leader.ref+'/attributes/address']:[]),...basketRefs([x])].map(r=>proofHTML(snapshot,r)).join('')+'<button data-do="all-basket">Inspect share denominator sources</button>');return;}
 if(d.claim){const n=note(snapshot,v.t,v.venue);proofs('Weekly note evidence',d.claim==='window'?n.windowRefs:n.claims[Number(d.claim)].refs);return;}
 if(!act)return;
 try{
 if(act==='close'){root.querySelector('dialog')?.close();lastFocus?.focus();return;}
 if(act==='prev'||act==='next'){proofs(proofTitle,proofRefs,proofPage+(act==='next'?1:-1));return;}
 if(act==='more'){v.limit+=12;render();return;}
 if(act==='delta'||act==='share'){v.metric=act;render();return;}
 if(act==='write'){v.noteOpen=true;render();document.querySelector('.prose')?.scrollIntoView({block:'center'});return;}
 if(act==='receipts'){proofs('Original response ledger',Object.keys(snapshot.receipts).map(k=>k+'#'));return;}
 if(act==='all-basket'){proofs('Allocation denominator',basketRefs(snapshot.sectors));return;}
 if(act==='restore'){snapshot=frozen;v.cachedPool=v.poolLive=v.marketLive=false;v.venue='all';v.kind='all';liveMessage='Frozen capture restored.';render();return;}
 if(act==='clear-key'){access={mode:'public',key:''};render();return;}
 if(act==='load-pool'||act==='load-cats'){await live(act==='load-pool'?'pool':'cats');return;}
 if(v.invalid)return;
 if(act==='json'||act==='csv'){const t=tables(snapshot,v.t,v.venue);save('study.'+act,act==='csv'?csv(t):JSON.stringify(t,null,2)+'\n',act==='csv'?'text/csv':'application/json');return;}
 if(act.startsWith('copy-')||act.startsWith('save-')){
   const fmt=act.endsWith('thread')?'thread':act.endsWith('md')?'md':'txt';const body=noteText(snapshot,note(snapshot,v.t,v.venue),fmt);
   if(act.startsWith('copy-'))await copy(body);else save('weekly-note.'+fmt,body);return;
 }
 const svg=makeCard(snapshot,v.t,v.venue,v.card,v.metric);
 if(act==='png')await png(svg);if(act==='svg')save('card.svg',svg,'image/svg+xml');if(act==='embed')await copy(embed(svg));if(act==='html')save('embed.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>LaunchPulse embed</title>'+embed(svg)+'</html>','text/html');
 }catch(error){tell((error as Error).message);}
});
root.addEventListener('keydown',e=>{const n=e.target as Element;if((e.key==='Enter'||e.key===' ')&&n.matches('svg [role="button"]')){e.preventDefault();n.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
root.addEventListener('input',e=>{const el=e.target as HTMLInputElement;if(el.id==='pulse-search'&&!(e as InputEvent).isComposing)updatePulse(el);if(el.id==='api-key')access.key=el.value;if(el.id==='live-address')address=el.value.trim();
 if(el.id==='volume'){try{if(el.value==='')throw Error();const next={...v.t,volume:el.valueAsNumber};verifyThresholds(next);v.t=next;v.invalid=false;}catch{v.invalid=true;}render(true);}});
root.addEventListener('change',e=>{const el=e.target as HTMLInputElement;if(el.id.startsWith('pulse-')){if(el.id!=='pulse-search')updatePulse(el);return;}if(el.id==='reserve')v.t.reserve=Number(el.value);else if(el.id==='peak')v.t.requirePeak=el.checked;
 else if(el.id==='venue'){v.venue=el.value;v.limit=8;}else if(el.id==='day'){v.day=Number(el.value);v.limit=8;}else if(el.id==='kind'){v.kind=el.value;v.limit=8;}
 else if(el.id==='card')v.card=el.value as DeskState['card'];else if(el.id==='measure')v.metric=el.value as DeskState['metric'];else if(el.id==='access'){access={mode:el.value as Access['mode'],key:''};}else return;render();});
render();
