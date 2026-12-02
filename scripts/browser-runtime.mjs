import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
export const executable=process.env.CHROMIUM_PATH || [join(homedir(),'Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),chromium.executablePath()].find(existsSync);
export async function browser(){if(!executable)throw Error('Set CHROMIUM_PATH to a local Chromium executable');return chromium.launch({executablePath:executable,headless:true,args:['--disable-background-networking','--disable-component-update','--no-first-run']});}
