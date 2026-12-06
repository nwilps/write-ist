// Render icon SVGs to PNGs in headless Chrome (supports mask + blur). usage: node render_svg.mjs <svg> <out-prefix> <size...>
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import path from 'path';
const [svgPath, outPrefix, ...sizes] = process.argv.slice(2);
const svg = fs.readFileSync(svgPath, 'utf8');
const b = await puppeteer.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
for (const s of sizes.map(Number)) {
  const p = await b.newPage(); await p.setViewport({width:s,height:s});
  await p.setContent(`<style>html,body{margin:0;background:transparent}img{display:block;width:${s}px;height:${s}px}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`);
  await p.evaluate(()=>new Promise(r=>{const i=document.querySelector('img'); i.decode().then(r,r)}));
  await p.screenshot({path:`${outPrefix}-${s}.png`, omitBackground:true});
  await p.close();
}
await b.close();
