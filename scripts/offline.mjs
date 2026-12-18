// 将课程和资源嵌入 HTML，便于直接发给学员。线上部署无需此步骤。
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const root = new URL('../',import.meta.url);
const read = file => readFileSync(new URL('public/' + file,root),'utf8');
const image = file => 'data:image/svg+xml;base64,'+Buffer.from(read(file)).toString('base64');

const assets = {};
const inline = src => src.replace(/<\/script/gi,'<\\/script');
let html = read('index.html')
  .replaceAll('assets/logo.svg',image('assets/logo.svg'))
  .replace('<link rel="stylesheet" href="assets/style.css">',()=>'<style>\n'+read('assets/style.css')+'</style>')
  .replace(/<script src="([^"]+)"><\/script>/g, (_,file) => {
    const js = read(file);
    for (const [,art] of js.matchAll(/"art"\s*:\s*"([\w.-]+\.svg)"/g)){
      assets[art]=image('assets/'+art);
    }
    const prefix = file === 'assets/app.js' ? 'window.OfflineArt='+JSON.stringify(assets)+';\n' : '';
    return '<script>\n'+prefix+inline(js)+'\n</script>';
  });
mkdirSync(new URL('dist/',root),{recursive:true});
writeFileSync(new URL('dist/xingren-classroom.html',root),html);
console.log('已生成 dist/xingren-classroom.html');
