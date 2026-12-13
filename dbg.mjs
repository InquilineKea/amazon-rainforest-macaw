import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/opt/.devin/google-chrome.sh', headless: 'new', args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type()==='error'&&console.log('C', m.text()));
await p.goto('http://localhost:8123/index.html?auto=1&' + (process.argv[2]||''));
await new Promise(r => setTimeout(r, 3000));
console.log(await p.evaluate((N) => { const o=[]; const P=__dbg.P; for(let i=0;i<N*30;i++){__dbg.step(1/30); if(i%60==0)o.push(`${(i/30)|0}s ${P.mode} y${P.pos.y.toFixed(0)} v${P.speed.toFixed(1)} vy${P.vel.y.toFixed(1)} p${P.pitch.toFixed(2)} r${P.roll.toFixed(2)} e${P.eff.toFixed(1)} th${P.th.toFixed(1)} f${__dbg.npcs.filter(n=>n.state=='follow').length} np${__dbg.npcs.filter(n=>n.ps==3).length}`);} return o.join('\n'); }, +(process.argv[3]||60)));
await b.close();
