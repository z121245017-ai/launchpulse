import {esc,pct,pp} from './publication.ts';
import {credits,iso,venueName} from './schema.ts';
import type {Thresholds,Snapshot} from './schema.ts';
import {study,rotation} from './research.ts';
export type View='survival'|'rotation';
const ink='#142e28',green='#12644c',rust='#a33e25',mute='#52645b',grid='#d0d4c8',paper='#faf8ef';
const txt=(x:number,y:number,text:string,size=16,anchor='start',fill=ink)=>'<text x="'+x+'" y="'+y+'" font-family="Arial, sans-serif" font-size="'+size+'" text-anchor="'+anchor+'" fill="'+fill+'">'+esc(text)+'</text>';
export function curvePlot(d:ReturnType<typeof study>,active=30,interactive=true,small=false){
 const W=small?320:760,H=small?202:246,left=small?34:58,right=W-(small?13:42),bottom=small?162:202;
 const x=(day:number)=>left+(day-1)*(right-left)/29,y=(v:number)=>bottom-(bottom-(small?21:43))*v;
 let content='';
 for(const v of [0,.25,.5,.75,1])content+='<path d="M'+left+' '+y(v)+'H'+right+'" stroke="'+grid+'" stroke-dasharray="3 5"/>'+txt(left-5,y(v)+4,Math.round(v*100)+'%',small?10:13,'end',mute);
 for(const [color,kind] of [[rust,'fail'],[green,'pass']] as const){
   let prior=false,path='';
   for(const r of d.curve){
     if(r.rate===null){prior=false;continue;}
     const value=kind==='pass'?r.rate:1-r.rate;
     path+=(prior?'H'+x(r.day)+'V':'M'+x(r.day)+' ')+y(value);prior=true;
   }
   content+='<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="'+(small?2:3)+'" '+(kind==='fail'?'stroke-dasharray="7 5"':'')+'/>';
 }
 for(const r of d.curve){
   const a='Age '+r.day+' days, '+r.pass+' pass from '+r.observed+' measured; '+r.unknown+' unknown';
   const tickY=bottom+(small?(r.day===3?29:15):25),hit=small?9:16;
   content+='<g '+(interactive?'class="plot-target" data-day="'+r.day+'" role="button" tabindex="0" aria-label="'+esc(a)+'"':'')+'><title>'+esc(a)+'</title>'+
     '<rect x="'+(x(r.day)-hit)+'" y="12" width="'+hit*2+'" height="'+(H-20)+'" fill="transparent"/>'+
     (r.day===active?'<path d="M'+x(r.day)+' 15V'+bottom+'" stroke="'+mute+'" stroke-dasharray="2 5"/>':'')+
     (r.rate===null?txt(x(r.day),bottom-6,'×',14,'middle',mute):'<circle cx="'+x(r.day)+'" cy="'+y(r.rate)+'" r="4" fill="'+green+'" stroke="'+paper+'" stroke-width="1.5"/><rect x="'+(x(r.day)-2.5)+'" y="'+(y(1-r.rate)-2.5)+'" width="5" height="5" fill="'+rust+'"/>')+txt(x(r.day),tickY,'D'+r.day,small?11:14,'middle',mute)+'</g>';
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" role="group" aria-label="Age-specific threshold rates among measured pools">'+content+'</svg>';
}
export function rotationPlot(rows:ReturnType<typeof rotation>,metric:'share'|'delta'='delta',interactive=true,small=false){
 const W=small?320:760,H=small?228:276;
 const bound=Math.max(.01,...rows.map(r=>Math.abs(metric==='share'?(r.share??0)*100:r.deltaPP??0)));
 const zero=metric==='share'?(small?89:191):(small?169:434),span=metric==='share'?(small?157:438):(small?73:211);
 let out='<path d="M'+zero+' 12V'+(H-15)+'" stroke="'+mute+'"/>';
 rows.forEach((r,i)=>{const val=metric==='share'?(r.share===null?null:r.share*100):r.deltaPP,y=(small?22:30)+i*(small?29:35),w=Math.abs(val??0)/bound*span;
 out+='<g '+(interactive?'class="plot-target" role="button" tabindex="0" data-sector="'+esc(r.id)+'" aria-label="'+esc(r.label)+' evidence"':'')+'><title>'+esc(r.label)+' '+(metric==='share'?pct(r.share):pp(r.deltaPP))+'</title><rect x="0" y="'+(y-15)+'" width="'+W+'" height="'+(small?28:31)+'" fill="transparent"/>'+
 txt(small?2:12,y+3,r.label,small?12:16)+'<rect x="'+((val??0)<0?zero-w:zero)+'" y="'+(y-9)+'" width="'+w+'" height="'+(small?12:16)+'" rx="2" fill="'+((val??0)<0?rust:green)+'"/>'+txt(W-(small?2:20),y+3,metric==='share'?pct(r.share):pp(r.deltaPP),small?12:16,'end')+'</g>';});
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" role="group" aria-label="Narrative basket shares and changes">'+out+'</svg>';
}
export function makeCard(s:Snapshot,limits:Thresholds,venue:string,view:View,metric:'share'|'delta'='delta'){
 const d=study(s,limits,venue),r=d.curve.at(-1)!,rot=rotation(s),isSurvival=view==='survival';
 const title=isSurvival?'What survives the first month?':(metric==='share'?'Where narrative share sits':'Where narrative share moved');
 const scope=venue==='all'?'All sampled venues':venueName(venue);
 const claim=isSurvival?'Day 30: '+r.pass+' / '+r.observed+' measured pools clear the floor; '+r.unknown+' unobserved.':(metric==='share'?'Ending share of attributed capitalization in the fixed, Solana-mapped basket.':'Seven-day change in attributed capitalization share for a fixed, Solana-mapped basket.');
 const detail=isSurvival?scope+'  |  Reserve ≥ $'+limits.reserve.toLocaleString('en-US')+'  ·  24h volume ≥ $'+limits.volume.toLocaleString('en-US')+'  ·  Peak filter '+(limits.requirePeak?'on':'off'):'Identical members at both UTC anchors. Shared assets split equally across themes.';
 const plot=isSurvival?curvePlot(d,30,false):rotationPlot(rot,metric,false);
 const inner=plot.slice(plot.indexOf('>')+1,plot.lastIndexOf('</svg>'));
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" role="img" aria-labelledby="title desc"><title id="title">'+esc(title)+'</title><desc id="desc">'+esc(claim+' '+detail)+'</desc>'+
 '<rect width="1600" height="900" fill="'+paper+'"/><rect x="0" y="0" width="1600" height="12" fill="'+green+'"/>'+
 txt(76,69,'LaunchPulse  /  Solana research desk',24)+txt(1524,69,iso(s.asOf),21,'end',mute)+'<path d="M76 94H1524M76 815H1524" stroke="'+grid+'" stroke-width="2"/>'+
 '<text x="76" y="184" font-family="Georgia, serif" font-size="74" fill="'+ink+'">'+esc(title)+'</text>'+txt(78,231,claim,29)+txt(78,279,detail,23,'start',mute)+
 '<g transform="translate(113 303) scale(1.80)">'+inner+'</g>'+
 txt(78,794,isSurvival?'Solid green · meets thresholds     Dashed orange · below thresholds     × · no estimate':'Cap-share panel through '+iso(s.anchor).slice(0,10)+' UTC. Token capitalization is global across chains.',21,'start',mute)+
 '<a href="'+credits.attributionUrl+'">'+txt(78,863,credits.attribution,24)+'</a><a href="'+credits.onchainUrl+'">'+txt(1522,863,credits.onchainAttribution,24,'end')+'</a></svg>';
}
export function embed(svg:string){
 const body='<!doctype html><html lang="en"><meta charset="utf-8"><title>LaunchPulse research card</title><style>html,body{margin:0;background:#faf8ef}svg{display:block;width:100%;height:auto}</style>'+svg+'</html>';
 return '<iframe title="LaunchPulse research card" sandbox style="width:100%;aspect-ratio:16/9;border:0;display:block" srcdoc="'+esc(body)+'"></iframe>';
}
