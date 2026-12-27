import puppeteer from 'puppeteer-core';
// GPU screenshot + fps: node gshot.mjs name query seconds [untilMode]   (GL=vulkan|gl-egl env to pick backend)
const GL = process.env.GL || 'vulkan';
const W = +(process.env.W || 1600), H = +(process.env.H || 900);
const b = await puppeteer.launch({ executablePath: '/opt/.devin/google-chrome.sh', headless: 'new', args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=' + GL, '--enable-features=Vulkan', '--disable-gpu-vsync', '--disable-frame-rate-limit', `--window-size=${W},${H}`] });
const p = await b.newPage(); await p.setViewport({ width: W, height: H }); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load/.test(m.text()) && console.log('C', m.text().slice(0, 300)));
const [name, q, secs, until] = process.argv.slice(2);
await p.goto('http://localhost:8123/index.html?auto=1&' + q);
await new Promise(r => setTimeout(r, 3000));
if (process.env.PRE) console.log('pre', await p.evaluate(process.env.PRE));
console.log(await p.evaluate((N, until) => { const P = __dbg.P; let i = 0; for (; i < N * 30; i++) { __dbg.step(1 / 30); if (until && P.mode === until) break; } for (let k = 0; k < 20; k++) __dbg.step(1 / 30); return `${(i / 30).toFixed(1)}s ${P.mode} y${P.pos.y.toFixed(0)}`; }, +secs, until || ''));
if (process.env.CAM) await p.evaluate(c => { const [x, y, z, a, b, d] = c.split(',').map(Number); __dbg.camera.position.set(x, y, z); __dbg.camera.lookAt(a, b, d); __dbg.camera.updateMatrixWorld(); }, process.env.CAM);
if (process.env.CAMREL) await p.evaluate(c => { const [x, y, z] = c.split(',').map(Number), P = __dbg.P.pos; __dbg.camera.position.set(P.x + x, P.y + y, P.z + z); __dbg.camera.lookAt(P.x, P.y + .15, P.z); __dbg.camera.updateMatrixWorld(); }, process.env.CAMREL);
if (process.env.POST) console.log('post', await p.evaluate(process.env.POST));
await new Promise(r => setTimeout(r, 2500));
await p.screenshot({ path: name + '.png' });
if (process.env.FPS) console.log(await p.evaluate(() => { const gl = document.getElementById('c').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info'); const rn = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; const px = new Uint8Array(4); const t0 = performance.now(); let n = 0; while (performance.now() - t0 < 4000) { __dbg.step(1 / 60); __dbg.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); n++; } return rn + ' | ' + (n / 4).toFixed(1) + ' fps (step+render+sync) | calls ' + __dbg.info(); }));
await b.close();
