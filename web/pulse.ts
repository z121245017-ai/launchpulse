import arrivals from '../data/raw/new.json';
import trending from '../data/raw/trending.json';
import {iso,venueName} from '../core/schema.ts';
import type {Snapshot} from '../core/schema.ts';
import {esc} from '../core/publication.ts';
import {defaults,discovery,flagRule,label,method,periods,presets,scope,select,sorts} from '../core/pulse.ts';
import type {Filters,Order,PulseRow,Selection,WindowKey} from '../core/pulse.ts';
import {brief,formats} from '../core/brief.ts';
import type {Format} from '../core/brief.ts';
import {proofHTML} from './views.ts';

const paths={
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  arrow:'M5 12h14m-6-6 6 6-6 6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  flag:'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  bars:'M4 19v-5m5 5V5m6 14v-9m5 9V3',
  spark:'m13 2-9 12h7l-1 8 10-13h-8z',
  grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  sliders:'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zm5 10h4v4h-4z',
  audit:'M10 6h10M10 12h7M10 18h10M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2'
};
function icon(name:keyof typeof paths){
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2});
function money(n:number|null){
  if(n===null)return '—';
  return n>0&&n<.01?'&lt;$0.01':'$'+compact.format(n);
}
const change=(n:number|null)=>n===null?'—':(n>0?'+':'')+(n!==0&&Math.abs(n)<.01?n.toFixed(3):n.toFixed(2))+'%';
const units=(n:number|null,suffix='')=>n===null?'—':String(n)+suffix;
const option=(k:string,txt:string,active:string)=>`<option value="${esc(k)}" ${active===k?'selected':''}>${esc(txt)}</option>`;
const presetKeys=['all','new','flagged','volume'] as const;
const presetIcons=['grid','spark','flag','bars'] as const;
const names=['All pools','New · 5m','Flagged','Top volume'];
const pageSize=7;

function controls(f:Filters,venues:string[],expanded:boolean){
  return `<div class="pulse-tools">
    <div class="shortcuts" role="group" aria-label="Ranking presets">
      ${presetKeys.map((k,i)=>`<button data-preset="${k}" aria-pressed="${(Object.keys(f) as (keyof Filters)[]).every(key=>f[key]===presets[k][key])}">${icon(presetIcons[i])}${names[i]}</button>`).join('')}
    </div>
    <div class="filter-set">
      <div class="find-pool">${icon('search')}<input aria-label="Find by pool name or address" id="pulse-search" type="search" autocomplete="off" placeholder="Find a pool" value="${esc(f.search)}"></div>
      <select aria-label="Time window" id="pulse-window">${periods.map(k=>option(k,label(k),f.window)).join('')}</select>
      <button data-do="filters" aria-expanded="${expanded}" aria-controls="extra-filters">${icon('sliders')} Filters</button>
      <div id="extra-filters" class="${expanded?'expanded':''}">
        <select aria-label="Venue" id="pulse-venue">${option('all','All venues',f.venue)}${venues.map(k=>option(k,venueName(k),f.venue)).join('')}</select>
        <select aria-label="Sort by" id="pulse-sort">${Object.entries(sorts).map(([k,name])=>option(k,name+' ↓',f.sort)).join('')}</select>
      </div>
    </div>
  </div>`;
}
function masthead(view:Selection){
  return `<div class="pulse-head">
    <div class="pulse-title"><p class="section-label">Solana discovery</p><h1>Pool pulse<span>.</span></h1></div>
    <div class="pulse-stats" aria-live="polite">
      <div><small>Pools in view</small><b id="match-count">${view.count}</b></div>
      <div><small>${label(view.filters.window)} volume${view.covered===view.count?'':' · '+view.covered+' read'}</small><b>${money(view.volume)}</b></div>
      <div><small>${icon('flag')} Flagged</small><b>${view.flagged}</b></div>
    </div>
    <button class="primary" data-do="export-brief" ${view.count?'':'disabled'}>${icon('download')}Export brief</button>
  </div>`;
}
function rankedRow(r:PulseRow,rank:number,active:boolean,peak:number){
  const heat=r.heat===null?'—':r.heat.toFixed(2);
  const tone=r.change===null||!r.change?'':r.change>0?'gain':'loss';
  const swatch=r.address.charCodeAt(0)%6;
  return `<button class="ranked" aria-pressed="${active}" data-pick="${esc(r.address)}">
    <span class="position">${rank}</span>
    <span class="pool-label"><i aria-hidden="true" class="stamp stamp-${swatch}">${esc([...r.name][0].toUpperCase())}</i>
      <span><b>${esc(r.name)}</b><small>${esc(venueName(r.venue))}${r.partial?' · †':''}</small></span>
      ${r.flags.length?`<span class="signal" role="img" aria-label="${esc(r.flags.join(', '))}" title="${esc(r.flags.join(' · '))}">${icon('flag')}</span>`:''}
    </span>
    <span class="row-volume">${money(r.volume)}</span>
    <span class="${tone}">${change(r.change)}</span>
    <span class="heat"><span class="meter"><i style="width:${peak?(r.heat??0)/peak*100:0}%"></i></span>${heat}</span>
    ${icon('arrow')}
  </button>`;
}
function chart(r:PulseRow,active:WindowKey){
  const height=(v:number|null)=>Math.log1p(v??0);
  const high=Math.max(...periods.map(w=>height(r.readings[w].volume)));
  return `<div class="volume-chart" role="group" aria-label="Compare overlapping volume windows on a logarithmic scale">
    ${periods.map(w=>{
      const v=r.readings[w].volume;
      return `<button data-window="${w}" aria-pressed="${active===w}" aria-label="${label(w)} volume ${units(v,' USD')}">
        <span class="bar-area"><i style="height:${high?100*height(v)/high:0}%"></i></span>
        <span>${label(w)}</span></button>`;
    }).join('')}
  </div>`;
}
function spotlight(r:PulseRow,w:WindowKey){
  return `<aside class="spotlight" aria-label="Selected pool">
    <div class="spot-kicker"><span>${icon('spark')} Pool spotlight</span><span>${esc(venueName(r.venue))}</span></div>
    <h2>${esc(r.name)}</h2>
    <div class="spot-values"><div><small>${label(w)} volume</small><b>${money(r.volume)}</b></div>
      <div><small>Price change</small><b class="${(r.change??0)<0?'fall':'rise'}">${change(r.change)}</b></div>
      <div><small>Turnover</small><b>${r.turnover===null?'—':r.turnover.toFixed(2)+'×'}</b></div></div>
    <div class="chart-label"><strong>Volume by window</strong><span>USD · log scale</span></div>
    ${chart(r,w)}
    <div class="signals">${r.flags.length?icon('flag')+esc(r.flags.join('  ·  ')):'No flags in this window'}${r.partial?' <span>† Short history</span>':''}</div>
    <button data-do="trace">${icon('audit')} Inspect evidence ${icon('arrow')}</button>
  </aside>`;
}
function evidence(s:Snapshot,r:PulseRow,w:WindowKey){
  const ref=r.ref+'/attributes/';
  const detail=[
    ['Venue',venueName(r.venue)],['Pool address',r.address],['Created',iso(r.born)],['Captured',iso(r.at)],
    ['Reserve (USD)',units(r.reserve)],['Volume / reserve',units(r.turnover,'×')],['Heat',units(r.heat)]
  ];
  return `<h2>${esc(r.name)}</h2><p class="trace-reason">${label(w)} · ${esc(r.flags.join(' · ')||'No flags')}</p>
    <p>${flagRule} ${r.partial?'This pool is younger than the selected window.':''}</p>
    <dl>${detail.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <div class="raw-windows"><b>Window</b><b>Volume (USD)</b><b>Price Δ</b>
      ${periods.map(key=>`<span class="${key===w?'chosen':''}">${label(key)}</span><span>${units(r.readings[key].volume)}</span><span>${units(r.readings[key].change,'%')}</span>`).join('')}
    </div><p>${esc(method)}</p>
    <h3>Archived fields</h3>
    ${['volume_usd/'+w,'price_change_percentage/'+w,'reserve_in_usd','pool_created_at','address'].map(k=>`<code class="pointer">${esc(ref+k)}</code>`).join('')}
    ${proofHTML(s,r.ref)}`;
}

export function pulseDesk(s:Snapshot){
  const {pools}=discovery(s,{new:arrivals,trending});
  const venues=[...new Set(pools.map(p=>p.venue))].sort();
  let view=select(pools,defaults),page=0,pick='',expanded=false;
  const start=()=>page*pageSize;
  const selected=()=>view.rows.find(r=>r.address===pick)??view.rows[start()];
  function filter(patch:Partial<Filters>,keep=false){
    const old=selected()?.address;
    view=select(pools,{...view.filters,...patch});
    pick=keep?old:'';
    page=Math.max(0,Math.floor(view.rows.findIndex(r=>r.address===pick)/pageSize));
  }
  function render(){
    const r=selected(),w=view.filters.window,end=Math.min(view.count,start()+pageSize);
    const peak=Math.max(0,...view.rows.map(row=>row.heat??0));
    const f=view.filters;
    const filters=[f.feed==='new'?'New pools':'',f.flagged?'Flagged only':'',f.venue==='all'?'':venueName(f.venue),sorts[f.sort]+' ↓'].filter(Boolean);
    const active=f.feed!=='all'||f.flagged||f.venue!=='all'||f.sort!==defaults.sort
      ?`<div class="active-filters">${esc(filters.join(' · '))}<button data-do="reset-pulse">Reset filters</button></div>`:'';
    const results=r?`<div class="pulse-grid">
      <section class="ranking" aria-label="Pool ranking">
        <div class="rank-head"><span>#</span><span>Pool / venue</span><span>Volume</span><span>Price Δ</span><span>Heat</span></div>
        ${view.rows.slice(start(),end).map((row,i)=>rankedRow(row,start()+i+1,row===r,peak)).join('')}
        <div class="pager"><span>${start()+1}–${end} of ${view.count} pools</span>
          <button data-page="-1" aria-label="Previous pools" ${page?'':'disabled'}>←</button>
          <button data-page="1" aria-label="Next pools" ${end===view.count?'disabled':''}>→</button>
        </div>
      </section>${spotlight(r,w)}
    </div>`:`<section class="no-match"><h2>No matching pools</h2><p>Try another name, address or venue.</p><button data-do="clear-selection">Show all pools</button></section>`;
    return `<section id="pulse-board">${masthead(view)}${controls(view.filters,venues,expanded)}${active}${results}
      <div class="pulse-method"><span>† Pool younger than the selected window.</span><details><summary>How heat and flags work</summary>
        <p>${scope} ${esc(method)} ${flagRule} Ties use volume, then address. Missing values sort last. Heat measures activity in this sample.</p>
      </details></div></section>`;
  }
  function action(d:DOMStringMap) {
    if(d.do==='reset-pulse'||d.do==='clear-selection'){filter(defaults);expanded=false;}
    if(d.preset){filter(presets[d.preset as keyof typeof presets]);expanded=false;}
    if(d.pick)pick=d.pick;
    if(d.page){page+=Number(d.page);pick='';}
    if(d.window)filter({window:d.window as WindowKey},true);
    if(d.do==='filters')expanded=!expanded;
  }
  function change(id:string,value:string){
    if(id==='pulse-window')filter({window:value as WindowKey});
    if(id==='pulse-venue')filter({venue:value});
    if(id==='pulse-sort')filter({sort:value as Order});
    if(id==='pulse-search')filter({search:value});
  }
  function exportDialog(){
    return `<h2>Export a media brief</h2><p>All ${view.count} matching pools · ${label(view.filters.window)} · ${sorts[view.filters.sort]} order · ${view.flagged} flagged</p>
      <p>Includes the current filters, source pointers, capture times and both data credits.</p><div class="actions">
      ${(['md','json','csv'] as const).map(k=>`<button data-brief="${k}">${k==='md'?'Markdown':k.toUpperCase()}</button>`).join('')}</div>`;
  }
  function download(format:Format){
    return {filename:'pulse-'+label(view.filters.window)+'.'+format,body:brief(s,view,format),type:formats[format]+';charset=utf-8'};
  }
  return {render,action,change,exportDialog,download,trace:()=>evidence(s,selected(),view.filters.window)};
}
