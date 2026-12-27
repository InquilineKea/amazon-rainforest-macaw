// Real 3D assets (glTF, loaded with the official three.js GLTFLoader): scanned-style jungle trees, palms, bananas, ferns, monstera,
// and animated wildlife: capybaras, jaguar, toucans, river dolphins, plus morpho butterflies.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/GLTFLoader.js';
import { mergeGeometries } from './vendor/addons/BufferGeometryUtils.js';
import { clone as skClone } from './vendor/addons/SkeletonUtils.js';
const V3 = THREE.Vector3, loader = new GLTFLoader(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P0 = new V3(), S0 = new V3(), UP = new V3(0, 1, 0), COL = new THREE.Color();
const load = n => new Promise((ok, no) => loader.load('assets/models/' + n + '.glb', ok, undefined, no));
let X = null;   // context from main.js
const MAXI = { hi: 70, lo: 520, far: 1500, plant: 500 };
// ---- static models -> instanced batches (one InstancedMesh per material), normalised to unit height with the base at the origin
function bake(root, filter) {
  root.updateMatrixWorld(true); const by = new Map();
  root.traverse(o => { if (!o.isMesh || (filter && !filter(o))) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); const m = o.material; (by.get(m) || by.set(m, []).get(m)).push(g); });
  const parts = [...by].map(([m, gs]) => ({ m, g: mergeGeometries(gs) })); if (!parts.length) return null;
  const bb = new THREE.Box3(); let trunk = null; for (const p of parts) { p.g.computeBoundingBox(); bb.union(p.g.boundingBox); if (!(p.m.alphaTest > 0) && (!trunk || p.g.boundingBox.min.y < trunk.min.y + 1e-6)) trunk = p.g.boundingBox; }
  const c = (trunk || bb).getCenter(new V3()), k = 1 / (bb.max.y - bb.min.y);
  for (const p of parts) { p.g.translate(-c.x, -bb.min.y, -c.z).scale(k, k, k); }
  return parts;
}
// distant LOD built on load: keep one leaf triangle in `keep`, enlarged about its centre so the crown keeps its cover, plus a plain trunk
function farParts(parts, keep) {
  const out = [], k = 1 / Math.sqrt(keep) * 0.85; let top = 1, low = 1;
  for (const { m, g } of parts) {
    if (!(m.alphaTest > 0 || m.transparent)) continue; const s = g.toNonIndexed(), P = s.attributes.position.array, U = s.attributes.uv.array, N = s.attributes.normal.array, p = [], u = [], nn = []; g.computeBoundingBox(); low = Math.min(low, g.boundingBox.min.y);
    for (let t = 0, r = 7; t < P.length / 9; t++) { r = (r * 16807) % 2147483647; if (r / 2147483647 > keep) continue; const o = t * 9, cx = (P[o] + P[o + 3] + P[o + 6]) / 3, cy = (P[o + 1] + P[o + 4] + P[o + 7]) / 3, cz = (P[o + 2] + P[o + 5] + P[o + 8]) / 3;
      for (let v = 0; v < 3; v++) { p.push(cx + (P[o + v * 3] - cx) * k, cy + (P[o + v * 3 + 1] - cy) * k, cz + (P[o + v * 3 + 2] - cz) * k); u.push(U[t * 6 + v * 2], U[t * 6 + v * 2 + 1]); nn.push(N[o + v * 3], N[o + v * 3 + 1], N[o + v * 3 + 2]); } }
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); f.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); out.push({ m, g: f });
  }
  const h = Math.max(0.3, low + 0.12), tr = new THREE.CylinderGeometry(0.011, 0.018, h, 6, 1, true).translate(0, h / 2, 0); out.push({ m: { far: 1, color: 0x6b5a48, map: null }, g: tr });
  return out;
}
function batch(parts, cap, cast, far) {
  return { n: 0, cap, meshes: parts.map(({ m, g }) => {
    const leaf = m.alphaTest > 0 || m.transparent, mat = new THREE.MeshLambertMaterial({ map: m.map, color: m.far ? m.color : far ? 0xb4c8a4 : 0xffffff, alphaTest: leaf ? 0.45 : 0, side: leaf ? THREE.DoubleSide : THREE.FrontSide });
    
    const o = new THREE.InstancedMesh(g, mat, cap); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = true; o.count = 0; o.setColorAt(0, COL.set(1, 1, 1)); X.scene.add(o); return o;
  }) };
}
function put(b, x, y, z, s, w, rot, col) {
  if (b.n >= b.cap) return false; M.compose(P0.set(x, y, z), Q.setFromAxisAngle(UP, rot), S0.set(s * w, s, s * w));
  for (const o of b.meshes) { o.setMatrixAt(b.n, M); o.setColorAt(b.n, col); } b.n++; return true;
}
const fin = b => { for (const o of b.meshes) { o.count = b.n; o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; } };
const T = { ready: false, trees: [], palms: [], under: [] };
async function loadFlora() {
  const [a, al, b, bl, pl] = await Promise.all(['tree_a', 'tree_a_lo', 'tree_b', 'tree_b_lo', 'plants'].map(load));
  T.trees = [[a, al], [b, bl]].map(([h, l]) => { const lp = bake(l.scene); return { hi: batch(bake(h.scene), MAXI.hi, true), lo: batch(lp, MAXI.lo, false), far: batch(farParts(lp, 0.4), MAXI.far, false, true) }; });
  const groups = {}; pl.scene.traverse(o => { if (!o.isMesh) return; let n = o, k = null; while (n && !k) { k = /(Palm|Banana|Fern|Monstera)_B0\d+/.exec(n.name); n = n.parent; } if (k) (groups[k[0]] = groups[k[0]] || []).push(o); });
  for (const [k, ms] of Object.entries(groups)) { const set = new Set(ms), parts = bake(pl.scene, o => set.has(o)); if (!parts) continue; const b = batch(parts, MAXI.plant, k.startsWith('Palm')); b.kind = k; (k.startsWith('Palm') ? T.palms : T.under).push(b); }
  T.ready = true; X.dirty();
}
export const flora = {
  begin() { if (!T.ready) return; for (const t of T.trees) t.hi.n = t.lo.n = t.far.n = 0; for (const b of [...T.palms, ...T.under]) b.n = 0; },
  // returns true when a model stands in for this procedural tree
  tree(t, d, S, wS) {
    const q = X.q(); if (!T.ready || t.em || d > (X.above() ? 45 : 340 * q)) return false; const h = 0.33 + (t.r1 - .5) * .06;
    COL.setHSL(h, 0.3, 0.5).multiplyScalar(1.45 + 0.35 * t.r3);
    if (t.sp === 6) return d < 180 * q && put(T.palms[Math.floor(t.r2 * T.palms.length) % T.palms.length], t.x, t.g - 0.2, t.z, S * 1.25, 1, t.rot, COL);
    if (t.sp !== 2 && t.sp !== 3 && t.sp !== 10 && t.sp !== 4 && t.sp !== 8 && t.sp !== 9) return false;
    const m = T.trees[t.sp === 3 || t.sp === 4 || t.sp === 9 ? 1 : 0]; return put(d < 75 * q && m.hi.n < m.hi.cap ? m.hi : d < 170 * q && m.lo.n < m.lo.cap ? m.lo : m.far, t.x, t.g - 0.4, t.z, S * 1.12, m === T.trees[0] ? 1.1 : 1.25, t.rot, COL);
  },
  // understory around every nearby tree: ferns, monstera, wild bananas
  under(t, d) {
    if (!T.ready || d > 130 || !T.under.length) return; COL.setScalar(1.3 + 0.5 * t.r2);
    for (let k = 0; k < 3; k++) { const h = X.hash2(t.i * 3.1 + k, t.j * 1.7 - k), b = T.under[Math.floor(h * 97) % T.under.length], a = h * 40, r = 2.5 + 5 * X.hash2(t.j + k, t.i), x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r, g = X.groundH(x, z); if (g < 0.5) continue;
      put(b, x, g - 0.05, z, b.kind.startsWith('Banana') ? 5 + 3 * h : b.kind.startsWith('Fern') ? 1.3 + h : 2 + 1.5 * h, 1, a * 3, COL); }
  },
  end() { if (!T.ready) return; for (const t of T.trees) { fin(t.hi); fin(t.lo); fin(t.far); } for (const b of [...T.palms, ...T.under]) fin(b); }
};
// ---- wildlife
const A = { ready: false, capy: [], jag: null, toucans: [], dolphins: [], sites: [], seen: {} };
function animal(g, size, clipName) {
  const o = skClone(g.scene), holder = new THREE.Group();
  const mixer = new THREE.AnimationMixer(o), clips = {}; for (const c2 of g.animations) clips[c2.name] = mixer.clipAction(c2);
  const first = Object.keys(clips).find(n => n.includes(clipName || '')) || Object.keys(clips)[0]; if (first) clips[first].play();
  // measure in the animated pose: the clips carry the armature's real scale
  mixer.setTime(0.05); o.updateMatrixWorld(true); o.traverse(m => { if (m.isSkinnedMesh) { m.skeleton.update(); m.computeBoundingBox(); } });
  const bb = new THREE.Box3().setFromObject(o), sz = bb.getSize(new V3()), c = bb.getCenter(new V3());
  const k = size / Math.max(sz.x, sz.y, sz.z); holder.add(o); holder.scale.setScalar(k); o.position.set(-c.x, -bb.min.y, -c.z); const wrap = new THREE.Group(); wrap.add(holder); wrap.userData.dim = sz.toArray().map(v => +(v * k).toFixed(2));
  o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; if (m.material.isMeshStandardMaterial) { m.material.metalness = 0; m.material.roughness = 0.9; } } });
  let bone = null; o.traverse(m => { if (!bone && m.isSkinnedMesh) bone = m.skeleton.bones[0]; });
  wrap.visible = false; X.scene.add(wrap); const b0 = bone ? holder.worldToLocal(bone.getWorldPosition(new V3())) : null;
  return { holder, bone, b0, g: wrap, inner: o, mixer, clips, ph: Math.random() * 9 };
}
// cancel root motion baked into the clips so the animal stays where the simulation puts it
const rv = new V3();
function anim(a, dt, fly) { a.mixer.update(dt); if (!a.bone) return; a.g.updateMatrixWorld(true); a.holder.worldToLocal(a.bone.getWorldPosition(rv)).sub(a.b0); a.inner.position.x -= rv.x; a.inner.position.z -= rv.z; if (fly) a.inner.position.y -= rv.y; }
function bank(z, side) { const rx = X.riverX(z); for (let d = 20; d < 260; d += 2) { const g = X.groundH(rx + side * d, z); if (g > 0.55) return { x: rx + side * (d + 1), y: g, z, side }; } return null; }
async function loadFauna() {
  const [capy, jag, tou, dol] = await Promise.all(['capybara', 'jaguar', 'toucan', 'dolphin'].map(load));
  for (let i = 0; i < 8; i++) { const a = animal(capy, 2.3, i % 4 === 3 ? 'skeleton|walk_cycle' : 'idle'); a.walk = i % 4 === 3; A.capy.push(a); }
  A.jag = animal(jag, 3.4);
  for (let i = 0; i < 4; i++) A.toucans.push(animal(tou, 1.9));
  for (let i = 0; i < 2; i++) { const a = animal(dol, 4.6); a.inner.traverse(m => { if (m.isMesh) { m.material = new THREE.MeshLambertMaterial({ color: 0xc9979d }); m.castShadow = false; } }); a.t = i * 5; A.dolphins.push(a); }
  for (let k = -40; k <= 40; k++) {
    const z = k * 140 + 30, h = X.hash2(k * 1.7, 4.4), side = X.hash2(k, 9.1) > .5 ? 1 : -1, kind = k === -1 ? 'capy' : k === -5 ? 'jag' : h < .42 ? 'capy' : h > .9 ? 'jag' : null; if (!kind) continue;
    const b = bank(z, side); if (!b || X.cityM(b.x, z) > 0.1 || X.nearRoad(b.x, z, 50) || X.lickNear(b.x, z)) continue; A.sites.push({ ...b, kind });
  }
  A.ready = true;
}
const near = (kind, p) => A.sites.filter(s => s.kind === kind).sort((a, b) => Math.abs(a.z - p.z) - Math.abs(b.z - p.z));
let siteT = 0, capS = [], jagS = null; const tc = new V3();
export function initNature(ctx) {
  X = ctx;
  loadFlora().catch(e => console.error('flora', e)); loadFauna().catch(e => console.error('fauna', e));
}
export function updateNature(dt, T0, p, rain) {
  if (!A.ready) return;
  if ((siteT -= dt) < 0) { siteT = 1.5; capS = near('capy', p).slice(0, 2); jagS = near('jag', p)[0]; }
  A.capy.forEach((a, i) => {
    const s = capS[i >> 2]; a.g.visible = !!s && Math.abs(s.z - p.z) < 700; if (!a.g.visible) return; const k = i & 3, ox = s.side * (1 + k * 1.6), oz = (k - 1.5) * 3.2;
    if (a.walk) { const r = 5, w = T0 * 0.22 + a.ph, x = s.x + s.side * 4 + Math.cos(w) * r, z = s.z + Math.sin(w) * r * 1.6; a.g.position.set(x, Math.max(X.groundH(x, z), 0.05), z); a.g.rotation.y = Math.atan2(-Math.sin(w), Math.cos(w) * 1.6) + X.fwdFix.capy; }
    else { a.g.position.set(s.x + ox, Math.max(X.groundH(s.x + ox, s.z + oz), 0.05), s.z + oz); a.g.rotation.y = a.ph * 3; }
    anim(a, dt);
    if (!A.seen.capy && Math.hypot(s.x - p.x, s.z - p.z) < 130) { A.seen.capy = 1; X.toast('Capybaras on the river bank'); }
  });
  if (jagS) { const a = A.jag, s = jagS; a.g.visible = Math.abs(s.z - p.z) < 700; if (a.g.visible) { const x = s.x + s.side * 3; a.g.position.set(x, X.groundH(x, s.z), s.z); a.g.rotation.y = (s.side > 0 ? -1 : 1) * Math.PI / 2 + X.fwdFix.jag; anim(a, dt * 0.6); if (!A.seen.jag && Math.hypot(s.x - p.x, s.z - p.z) < 130) { A.seen.jag = 1; X.toast('A jaguar on the bank below'); } } }
  // toucans: a loose group circling over the canopy ahead of the bird
  tc.lerp(P0.set(p.x + X.fwd.x * 45, 0, p.z + X.fwd.z * 45), tc.lengthSq() ? Math.min(1, dt * 0.25) : 1);
  A.toucans.forEach((a, i) => { const r = 16 + i * 6, w = T0 * (11 / r) * (i % 2 ? 1 : -1) + i * 1.9, x = tc.x + Math.cos(w) * r, z = tc.z + Math.sin(w) * r, y = Math.max(X.floorAt(x, z) + 9, p.y - 6) + 2 * Math.sin(T0 * .5 + i);
    a.g.visible = true; a.g.position.set(x, a.y = a.y === undefined ? y : a.y + (y - a.y) * Math.min(1, dt), z); const dir = i % 2 ? 1 : -1; a.g.rotation.set(0, Math.atan2(-Math.sin(w) * dir, Math.cos(w) * dir) + X.fwdFix.toucan, 0); anim(a, dt * 1.6, true); });
  // river dolphins surface in arcs near the bird
  for (const a of A.dolphins) {
    a.t -= dt; if (a.t < 0) { a.t = 7 + Math.random() * 8; a.u = 0; const z = p.z + X.fwd.z * (40 + Math.random() * 90) + (Math.random() - .5) * 60; a.z = z; a.x = X.riverX(z) + (Math.random() - .5) * 50; a.yaw = Math.random() * 6.28; if (X.cityM(a.x, z) > 0.4) a.u = 9; }
    if (a.u > 1) { a.g.visible = false; continue; } a.u += dt / 2.4; a.g.visible = true; const u = a.u, d = u * 7;
    a.g.position.set(a.x - Math.sin(a.yaw) * d, -1.5 + 2.3 * Math.sin(Math.PI * u), a.z - Math.cos(a.yaw) * d); a.g.rotation.set(0, a.yaw + X.fwdFix.dolphin, 0); a.inner.rotation.x = a.rx0 === undefined ? (a.rx0 = a.inner.rotation.x) : a.rx0; a.g.rotateX((0.5 - u) * 1.6 * X.pitchSign.dolphin);
  }
}
export const natureDbg = { A, T };
