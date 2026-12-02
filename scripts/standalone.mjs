import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve('dist'),input=readFileSync(resolve(dir,'index.html'),'utf8');
function asset(path){return readFileSync(resolve(dir,path),'utf8');}
const html=input.replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g,(_m,path)=>'<script type="module">'+asset(path).replace(/<\/script/gi,'<\\/script')+'</script>').replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,(_m,path)=>'<style>'+asset(path)+'</style>');
if(html===input||html.includes('src="./assets/')||html.includes('href="./assets/'))throw Error('Missing inline asset');
writeFileSync(resolve(dir,'offline.html'),html);
