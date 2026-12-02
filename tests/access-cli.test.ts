import {spawnSync} from 'node:child_process';
import {it,expect} from 'vitest';
const invoke=(...args:string[])=>spawnSync(process.execPath,['scripts/live-read.mjs',...args],{encoding:'utf8',env:{...process.env,COINGECKO_DEMO_API_KEY:'',COINGECKO_ANALYST_API_KEY:''}});
it('documents explicit public, demo and analyst access',()=>expect(invoke('--help').stdout).toContain('public|demo|analyst'));
it('requires exactly one research route before reading',()=>expect(invoke('--pool','test','--categories').stderr).toContain('exactly one'));
it('handles an empty optional analyst environment locally',()=>expect(invoke('--mode','analyst','--categories').stderr).toContain('environment key'));
