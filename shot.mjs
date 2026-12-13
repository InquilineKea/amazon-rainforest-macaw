import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/opt/.devin/google-chrome.sh', headless: 'new', args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--window-size=1280,720'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 }); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type()==='error'&&console.log('C', m.text()));
// args: name query seconds [untilMode]
const [name, q, secs, until] = process.argv.slice(2);
await p.goto('http://localhost:8123/index.html?auto=1&' + q);
await new Promise(r => setTimeout(r, 2500));
console.log(await p.evaluate((N, until) => { const P=__dbg.P; let i=0; for(;i<N*30;i++){__dbg.step(1/30); if(until && P.mode===until.split(':')[0] && (!until.includes(':') || (P.land && P.land.s > +until.split(':')[1]))) break;} for(let k=0;k<20;k++)__dbg.step(1/30); return `${i/30}s ${P.mode} y${P.pos.y.toFixed(0)}`; }, +secs, until||''));
await new Promise(r => setTimeout(r, 4000));
await p.screenshot({ path: name + '.png' });
await b.close();
