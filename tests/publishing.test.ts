import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {standard} from '../core/schema.ts';
import type {Snapshot} from '../core/schema.ts';
import {citation,csv,note,noteText,tables} from '../core/publication.ts';
import {makeCard,embed} from '../core/charts.ts';
const s:Snapshot=JSON.parse(readFileSync('data/snapshot.json','utf8'));
it('resolves every numeric claim to an existing original field and SHA',()=>{
 const n=note(s,standard),docs=new Map<string,unknown>();
 for(const c of n.claims){expect(c.refs.length).toBeGreaterThan(0);for(const p of c.refs){const r=citation(s,p);if(!docs.has(r.id))docs.set(r.id,JSON.parse(readFileSync('data/'+r.file,'utf8')));let o=docs.get(r.id) as any;for(const k of r.pointer.slice(1).split('/'))o=o[k];expect(o).toBeDefined();expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);}}
});
it('supports JSON Pointer document root and rejects malformed pointers',()=>{expect(citation(s,'categories#').pointer).toBe('');expect(()=>citation(s,'categories#bad')).toThrow();});
it('writes a deterministic Markdown note with linked claim keys and evidence dates',()=>{const n=note(s,standard);expect(noteText(s,n,'md')).toBe(noteText(s,n,'md'));expect(noteText(s,n,'md')).toContain('](#e1)');expect(noteText(s,n,'txt')).toContain('SHA-256 ');});
it('fits each credited X draft in a single post',()=>{const body=noteText(s,note(s,standard),'thread');expect(body.trim().split('\n\n').every(p=>p.length<=280)).toBe(true);expect(body).toContain('https://www.coingecko.com/');});
it('preserves typed CSV primitives including null and spreadsheet-like source strings',()=>{const rows=csv({examples:[{a:0,b:false,c:null,name:'=1+2',multiline:'line, "two"\nend'}]});expect(rows).toContain('"0","false","null"');expect(rows).toContain('"""=1+2"""');expect(rows).toContain('line,');});
it('publishes all export tables with explicit per-pool identity and anchor times',()=>{const t=tables(s,standard);expect(t.candles).toHaveLength(1708);expect(t.parameters[0].endAnchor).toBe('2026-12-02T00:00:00Z');expect(t.outcomes).toHaveLength(342);expect(t.receipts).toHaveLength(133);});
it.each(['survival','rotation'] as const)('builds a credited, static 1600 by 900 %s card',type=>{const card=makeCard(s,standard,'all',type);expect(card).toContain('viewBox="0 0 1600 900"');expect(card).toContain('Data provided by CoinGecko');expect(card).toContain('On-chain data provided by GeckoTerminal');expect(card).toContain('2026-12-02T09:56:19Z');expect(embed(card)).toContain('sandbox');expect(embed(card)).not.toContain('<svg');});
it('escapes untrusted token and venue text in generated card markup',()=>{const card=makeCard(s,standard,'<script>x</script>','survival');expect(card).not.toContain('<script>');expect(card).toContain('&lt;script&gt;');});
