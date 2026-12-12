import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {decimal,standard} from './schema.ts';
import type {Snapshot} from './schema.ts';
import {tables,csv,note,noteText} from './publication.ts';
const v=parseArgs({options:{out:{type:'string'},venue:{type:'string'},reserve:{type:'string'},volume:{type:'string'},peak:{type:'boolean'},help:{type:'boolean'}}}).values;
if(v.help){console.log('node core/cli.ts --out DIR [--reserve USD --volume USD --peak --venue DEX]');process.exit(0);}
const s=JSON.parse(readFileSync(new URL('../data/snapshot.json',import.meta.url),'utf8')) as Snapshot;
const limits={reserve:v.reserve===undefined?standard.reserve:decimal(v.reserve)??NaN,volume:v.volume===undefined?standard.volume:decimal(v.volume)??NaN,requirePeak:v.peak??false};
if(v.venue&&v.venue!=='all'&&!s.pools.some(p=>p.venue===v.venue))throw new Error('Unknown venue');
const t=tables(s,limits,v.venue),n=note(s,limits,v.venue);
if(v.out){mkdirSync(v.out,{recursive:true});for(const [file,body] of Object.entries({'study.json':JSON.stringify(t,null,2)+'\n','study.csv':csv(t),'weekly-note.md':noteText(s,n,'md'),'weekly-note.txt':noteText(s,n,'txt'),'x-thread.txt':noteText(s,n,'thread')}))writeFileSync(join(v.out,file),body);}
console.log(JSON.stringify({ageCurve:t.ageCurve,narratives:t.narratives},null,2));
