import * as THREE from './vendor/three.module.js';
import { initNature, updateNature, flora, natureDbg } from './nature.js';
const V3 = THREE.Vector3;
const Q = new URLSearchParams(location.search);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const col = h => new THREE.Color(h);

// ---------- noise & world ----------
function hash2(x, z) { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, o) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x, z); n += a; a *= 0.5; x *= 2.03; z *= 2.03; } return s / n; }
const riverX = z => Math.sin(z * 0.0011) * 520 + Math.sin(z * 0.0029 + 1.3) * 170;
const tribZ = x => 900 + Math.sin(x * 0.0017) * 320 + Math.sin(x * 0.004) * 90;
// --- people: a river city on a street grid, a highway through it, a jungle road, both bridging the river ---
const ZC = -2553, BL = 80, SW = 14, RX0 = riverX(ZC), DTX = RX0 + 470, DECK = 4.6;
const cityM0 = (dx, z) => (1 - sstep(560, 720, Math.abs(z - ZC))) * (1 - sstep(900, 1100, dx));
const cityM = (x, z) => Math.abs(z - ZC) > 720 ? 0 : cityM0(Math.abs(x - riverX(z)), z);
const ROADS = [
  { z: x => -1000 + 140 * Math.sin(x * 0.0016), deck: 7, x0: -5200, x1: 5200, skip: null },
  { z: x => ZC + 260 * Math.sin((x - RX0) * 0.0012) * sstep(1000, 2000, Math.abs(x - RX0)), deck: 0, x0: -5200, x1: 5200, skip: 860 }
];
ROADS.forEach(r => { if (r.deck) { let x = 0; for (let k = 0; k < 30; k++) x = riverX(r.z(x)); r.bx = x; } });
function roadY(r, x) {
  const z = r.z(x);
  if (!r.deck) return Math.abs(x - RX0) < 1100 ? Math.max(groundH(x, z) + 0.3, DECK) : groundH(x, z) + 0.5;
  return Math.max(groundH(x, z) + 0.5, r.deck * (1 - sstep(215, 330, Math.abs(x - r.bx))));
}
const nearRoad = (x, z, w) => Math.abs(z - ROADS[0].z(x)) < w || Math.abs(z - ROADS[1].z(x)) < w;
// --- clay licks: bare clay cliffs on the river bank ---
const LICKS = [{ z: -450, side: 1 }, { z: -3950, side: -1 }, { z: 2250, side: 1 }];
const lickF = (L, z) => 1 - sstep(60, 95, Math.abs(z - L.z));
function groundH(x, z) {
  const rx = riverX(z), dx = Math.abs(x - rx), bank = Math.min(sstep(60, 240, dx), sstep(20, 120, Math.abs(z - tribZ(x))));
  let hills = 7 + 46 * fbm(x * 0.0009 + 10, z * 0.0009 + 5, 4) + 12 * fbm(x * 0.005, z * 0.005, 3)
    + 260 * sstep(0.58, 0.85, fbm(x * 0.00022 + 3, z * 0.00022 + 7, 3));
  if (Math.abs(z - ZC) < 720) { const m = cityM0(dx, z); hills += (4 - hills) * m; }
  let h = -6 + (hills + 6) * bank;
  for (const L of LICKS) if (Math.abs(z - L.z) < 95 && (x - rx) * L.side > 0) h += (-3 + 18 * sstep(193, 204, dx) - h) * lickF(L, z) * (1 - sstep(240, 320, dx));
  return h;
}
const BLD = new Map(), bkey = (i, j, l) => (i + 500) * 4000 + (j + 500) * 4 + l;
function bldTop(x, z) {
  const i = Math.floor(x / BL), j = Math.floor(z / BL), lx = x - i * BL, lz = z - j * BL, b = BLD.get(bkey(i, j, (lx > 47 ? 1 : 0) + (lz > 47 ? 2 : 0)));
  return b && Math.abs(x - b.x) < b.w / 2 + 2.5 && Math.abs(z - b.z) < b.d / 2 + 2.5 ? b.h : 0;
}
function floorAt(x, z) {
  const g = groundH(x, z), m = cityM(x, z);
  if (m > 0.2) { const rx = riverX(z); return Math.max(g, Math.abs(z - ZC) < 9 && Math.abs(x - rx) < 235 ? DECK + 1 : 0, 0.2) + 1 + 50 * sstep(0.5, 4, g) * (1 - sstep(0.2, 0.4, m)) + bldTop(x, z); }
  const r = ROADS[0]; if (Math.abs(z - r.z(x)) < 9 && Math.abs(x - r.bx) < 340) return Math.max(g, r.deck) + 2.5;
  return g <= 0.5 ? 1.2 : g + 50 * sstep(0.5, 4, g) + 1;
}

// ---------- renderer ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const FOG = col('#d9d3c0');
scene.fog = new THREE.FogExp2(FOG, 0.0006);
const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 6000);
const sunDir = new V3(0.55, 0.722, -0.75).normalize(); // matches the sun in the sky photo
// time of day: sun elevation and colour, sun and ambient strength, fog and zenith tints, night amount, horizon glow
const TOD = {
  day: { el: 0.66, sc: '#ffe0b0', sk: 1, ak: 1, tint: '#ffffff', zt: '#ffffff', night: 0, glow: 0, name: 'Day' },
  golden: { el: 0.17, sc: '#ffa856', sk: 0.9, ak: 0.7, tint: '#ffc993', zt: '#9fb0e6', night: 0, glow: 0.8, name: 'Golden hour' },
  dusk: { el: 0.035, sc: '#ff6a3a', sk: 0.2, ak: 0.4, tint: '#96607a', zt: '#4c4a8e', night: 0.35, glow: 1, name: 'Dusk' },
  night: { el: 0.3, sc: '#9db8ff', sk: 0.11, ak: 0.17, tint: '#1c2640', zt: '#1d2c56', night: 1, glow: 0, name: 'Night' }
}, TODO = ['day', 'golden', 'dusk', 'night'], nightU = { value: 0 }, nightHooks = [];
const TD = { el: 0.66, sk: 1, ak: 1, night: 0, glow: 0, sc: col('#ffe0b0'), tint: col('#ffffff'), zt: col('#ffffff') }; let todCur = 'day';
const sun = new THREE.DirectionalLight(col('#ffe0b0'), 3.6); sun.position.copy(sunDir); scene.add(sun); scene.add(sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -290, right: 290, top: 290, bottom: -290, near: 10, far: 1700 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.7;
const hemi = new THREE.HemisphereLight(col('#b8d4ff'), col('#22301a'), 0.3); scene.add(hemi);
// ambient light: spherical harmonics of the HDR sky photo (sun clipped out, forest floor below the horizon)
const SKY_SH = [0.8561,0.9728,1.0147,0.5076,0.5372,0.7146,-0.4674,-0.4758,-0.4731,0.3204,0.3334,0.3401,0.3532,0.3623,0.3691,-0.4994,-0.5093,-0.5139,0.2080,0.2065,0.1922,-0.3637,-0.3679,-0.3644,0.1236,0.1143,0.0867];
const probe = new THREE.LightProbe(); probe.sh.fromArray(SKY_SH); scene.add(probe);
const texLoader = new THREE.TextureLoader();
const skyTex = texLoader.load('assets/sky.jpg', () => { skyMat.uniforms.photo.value = 1; }); skyTex.colorSpace = THREE.SRGBColorSpace; skyTex.generateMipmaps = false; skyTex.minFilter = THREE.LinearFilter; skyTex.wrapS = THREE.RepeatWrapping;
const envTex = texLoader.load('assets/env.jpg'); envTex.colorSpace = THREE.SRGBColorSpace; envTex.mapping = THREE.EquirectangularReflectionMapping;

// sky
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: sunDir }, time: { value: 0 }, uT: { value: 0 }, horizon: { value: FOG }, zenith: { value: col('#3f7fc4') }, cover: { value: 0.12 }, sunI: { value: 1 }, flash: { value: 0 }, tSky: { value: skyTex }, photo: { value: 0 }, night: nightU, glow: { value: 0 }, dayK: { value: 1 }, sunC: { value: col('#ffbf73') }, tintC: { value: col('#ffffff') } },
  vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w; }`,
  fragmentShader: `varying vec3 vD; uniform vec3 sunDir,horizon,zenith,sunC,tintC; uniform float time,uT,cover,sunI,flash,photo,night,glow,dayK; uniform sampler2D tSky;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p*=2.1;a*=.5;}return s;}
  vec3 pal(float t){return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67)));}
  void main(){ vec3 d=normalize(vD); float y=max(d.y,0.);
    vec3 c=mix(horizon,zenith,pow(y,.5));
    float s=max(dot(d,sunDir),0.);
    c+=sunI*(1.-night)*sunC*(pow(s,900.)*40.+pow(s,10.)*.5+pow(s,2.)*.12);
    c+=glow*(vec3(1.,.42,.12)*pow(s,5.)*pow(1.-y,3.)*1.3+vec3(.95,.4,.25)*pow(1.-y,7.)*.3*(.35+.65*s));
    c+=night*vec3(.85,.92,1.)*(smoothstep(.99955,.9997,dot(d,sunDir))*2.5+pow(s,200.)*.25+pow(s,12.)*.05);
    vec2 p=d.xz/(d.y+.12)*1.1+time*.006;
    float cl=smoothstep(.45-cover*.45,.8-cover*.5,fbm(p*1.3))*smoothstep(0.,.2,d.y);
    c=mix(c,mix(horizon*(.55+.3*n(p*2.+5.)),mix(vec3(.75,.72,.74),vec3(1.5,1.25,1.),pow(s,3.)*.8+.25)*tintC,sunI),cl*.85);
    c+=glow*cl*vec3(1.,.45,.2)*pow(s,2.)*.6;
    // photographed sky (clear weather), fading into the generated overcast as cloud cover builds
    float pw=photo*dayK*(1.-smoothstep(.2,.75,cover));
    if(pw>0.){ vec3 ph=texture2D(tSky,vec2(atan(d.z,d.x)/6.28318+.5+${(1.5669796 / 6.2831853).toFixed(5)},1.-(.5-asin(clamp(d.y,-1.,1.))/3.14159)*1.88235)).rgb;
      ph*=1.+1.1*ph*ph; ph+=vec3(1.,.9,.75)*pow(s,2500.)*60.;
      ph=mix(ph,horizon,.85*smoothstep(.09,-.03,d.y)); c=mix(c,ph*(.35+.65*sunI),pw); }
    if(night>0.){ vec2 sq=vec2(atan(d.z,d.x)*38.,asin(clamp(d.y,0.,1.))*38.), sj=floor(sq), sf=fract(sq)-.5; float sr=h(sj*.731+3.1), sb=fract(sr*57.3);
      vec2 so=(vec2(fract(sr*13.7),fract(sr*29.1))-.5)*.6;
      c+=night*(1.-cl)*step(.82,sr)*smoothstep(.12,.02,length(sf-so)*(1.+2.*(1.-sb)))*smoothstep(.02,.14,d.y)*(.75+.35*sin(time*2.+sr*900.))*(.5+2.5*sb*sb)*vec3(.9,.95,1.1); }
    c+=flash*vec3(.8,.85,1.1)*(.3+cl);
    float a=atan(d.z,d.x);
    float pt=sin(a*9.+sin(d.y*14.-time*.7)*2.5)*sin(d.y*22.+time*.5);
    c=mix(c,c*pal(d.y*1.5+a*.32+time*.05)*(.5+1.2*smoothstep(.2,1.,pt)),uT*.75*smoothstep(-.05,.3,d.y));
    gl_FragColor=vec4(c,1.); }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

// terrain
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
  g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 500; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 6 + Math.random() * 16, l = Math.random() < 0.5 ? 255 : 30;
    for (let ox = -256; ox <= 256; ox += 256) for (let oy = -256; oy <= 256; oy += 256) {
      const gr = g.createRadialGradient(x + ox - r * .3, y + oy - r * .3, 0, x + ox, y + oy, r);
      gr.addColorStop(0, `rgba(${l},${l},${l},.35)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(160, 160);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(12000, 12000, 500, 500); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, c = new Float32Array(p.count * 3);
  const dark = col('#0c2a10'), light = col('#3a6420'), mud = col('#a08660'), bed = col('#4a3a26'), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = groundH(x, z); let hy = h;
    for (const L of LICKS) if (Math.abs(z - L.z) < 110) { const dx = (x - riverX(z)) * L.side; if (dx > 60 && dx < 216) hy = Math.min(hy, -3); }   // keep the coarse grid from poking through the clay face
    p.setY(i, hy);
    t.copy(dark).lerp(light, fbm(x * 0.02, z * 0.02, 3) * 0.8 + fbm(x * 0.002, z * 0.002, 2) * 0.4);
    if (h < 3) t.lerp(mud, 1 - sstep(1, 3, h)); if (h < 0) t.lerp(bed, sstep(0, -3, h) );
    c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.computeVertexNormals();
  const tm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: tex })); tm.receiveShadow = true; scene.add(tm);
}

// water: planar reflection of the whole scene, fresnel, shallow banks from a baked depth map
const shoreTex = (() => {
  const N = 1024, d = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) d[j * N + i] = clamp((groundH((i + .5) / N * 12000 - 6000, (j + .5) / N * 12000 - 6000) + 6) / 12, 0, 1) * 255;
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();
const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
const waterMat = new THREE.ShaderMaterial({
  fog: true,
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, sunDir: { value: sunDir }, mudC: { value: col('#6b5338') }, ambC: { value: col('#ffffff') }, skyC: { value: col('#a9c4dc') }, wx: { value: new THREE.Vector2(0, 1) },
    tRefl: { value: null }, tShore: { value: null }, reflM: { value: new THREE.Matrix4() }, refOn: { value: 0 } }]),
  vertexShader: `#include <fog_pars_vertex>
  varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
  }`,
  fragmentShader: `#include <fog_pars_fragment>
  varying vec3 vW; uniform float time,refOn; uniform vec3 sunDir,mudC,skyC,ambC; uniform vec2 wx; uniform sampler2D tRefl,tShore; uniform mat4 reflM;
  float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
  void main(){ vec2 p=vW.xz; float t=time;
    float dd=length(cameraPosition-vW); float am=(.09+.12*wx.x)/(1.+dd*.004);
    vec2 q1=p*.11+vec2(t*.25,t*.1), q2=p*.37-vec2(t*.3,-t*.22), q3=p*.023+t*.02;
    vec3 n=normalize(vec3(am*(nz(q1+vec2(.7,0.))-nz(q1)+.6*(nz(q2+vec2(.7,0.))-nz(q2)))+.03*(nz(q3+vec2(.5,0.))-nz(q3)),1.,
      am*(nz(q1+vec2(0.,.7))-nz(q1)+.6*(nz(q2+vec2(0.,.7))-nz(q2)))+.03*(nz(q3+vec2(0.,.5))-nz(q3))));
    vec3 v=normalize(cameraPosition-vW); float f=.03+.97*pow(1.-max(dot(v,normalize(n+vec3(0.,1.5,0.))),0.),5.);
    vec3 r=reflect(-v,n); vec3 sk=mix(vec3(.8,.72,.58),skyC,clamp(r.y*2.5,0.,1.))*(.45+.55*wx.y);
    if(refOn>.5){ vec4 rc=reflM*vec4(vW.x,0.,vW.z,1.); vec2 ruv=rc.xy/rc.w+n.xz*vec2(.22,.45); sk=texture2D(tRefl,clamp(ruv,.002,.998)).rgb; }
    float gh=texture2D(tShore,p/12000.+.5).r*12.-6.; float sh=smoothstep(-4.5,-.3,gh);
    vec3 mud=mix(mudC,vec3(.58,.46,.31),sh*.45)*(.85+.3*nz(p*.01))*(.4+.6*wx.y);
    mud+=vec3(.5,.47,.4)*(.4+.6*wx.y)*smoothstep(.55,.9,nz(p*.6+vec2(t*.15,0.))*smoothstep(-1.4,-.2,gh))*.16;
    mud*=ambC; vec3 c=mix(mud,sk,clamp(f*(1.-.5*sh),0.,1.));
    c+=wx.y*vec3(1.,.85,.6)*(pow(max(dot(r,sunDir),0.),400.)*14.+pow(max(dot(r,sunDir),0.),40.)*.25);
    vec2 rc2=floor(p*2.5); float rr=hh(rc2+floor(time*6.+hh(rc2)*6.)); c+=wx.x*.35*step(.965,rr)*skyC/(1.+dd*.02);
    gl_FragColor=vec4(c,1.);
    #include <fog_fragment>
  }`
});
waterMat.uniforms.tShore.value = shoreTex; waterMat.uniforms.tRefl.value = reflRT.texture;
const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), waterMat); waterMesh.rotation.x = -Math.PI / 2; scene.add(waterMesh);
const vcam = new THREE.PerspectiveCamera(), rPlane = new THREE.Plane(), rClip = new THREE.Vector4(), rQ = new THREE.Vector4(), rT = new V3(), rUp = new V3();
const BIASM = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
function renderReflection() {
  const cp = camera.position; if (cp.y < 0.3) return;
  vcam.fov = camera.fov; vcam.aspect = camera.aspect; vcam.near = camera.near; vcam.far = camera.far; vcam.updateProjectionMatrix();
  camera.getWorldDirection(rT).add(cp); rT.y = -rT.y; rUp.set(0, 1, 0).applyQuaternion(camera.quaternion); rUp.y = -rUp.y;
  vcam.position.set(cp.x, -cp.y, cp.z); vcam.up.copy(rUp); vcam.lookAt(rT); vcam.updateMatrixWorld(); vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert();
  waterMat.uniforms.reflM.value.copy(BIASM).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
  // oblique near plane at the water surface so nothing below it gets reflected
  rPlane.set(rUp.set(0, 1, 0), 0.15).applyMatrix4(vcam.matrixWorldInverse); rClip.set(rPlane.normal.x, rPlane.normal.y, rPlane.normal.z, rPlane.constant);
  const pm = vcam.projectionMatrix.elements;
  rQ.set((Math.sign(rClip.x) + pm[8]) / pm[0], (Math.sign(rClip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]); rClip.multiplyScalar(2 / rClip.dot(rQ));
  pm[2] = rClip.x; pm[6] = rClip.y; pm[10] = rClip.z + 1; pm[14] = rClip.w;
  const sp = sky.position.clone(); sky.position.copy(vcam.position); waterMesh.visible = false; const rv = rainMesh.visible; rainMesh.visible = false;
  renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(reflRT); renderer.render(scene, vcam); renderer.shadowMap.autoUpdate = true;
  sky.position.copy(sp); waterMesh.visible = true; rainMesh.visible = rv;
}

// ---------- trees ----------
// Every tree is grown by a recursive (fractal) branching rule per species, then drawn as instanced geometry at three
// levels of detail: full branch structure + leaf sprays (near), trunk + large sprays over a dark core (mid), lumpy crowns (far).
const CELL = 13, NEARR = 760, LOD0R = 210, FARR = 2700, FCELL = 26, C0 = 220, C1 = 2600, FMAX = 30000;
const windU = { uTime: { value: 0 }, uWind: { value: 2 } };
function lump(seed, x, y, z) { return 1 + 0.55 * (fbm(x * 1.7 + seed, z * 1.7 + y * 2.3 + seed, 3) - 0.5) + 0.3 * (fbm(x * 4.5 + seed, z * 4.5 + y * 5, 2) - .5); }
// a crown is a cluster of rounded sub-crowns: cellular noise gives the lobes (geometry) and the leaf clumps (shader)
function lobes(seed, x, y, z) {
  const f = 1.7; x = x * f + seed * 3.1; y = y * f + seed; z = z * f - seed * 1.7; const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let d1 = 9, d2 = 9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
    const cx = ix + a, cy = iy + b, cz = iz + c, dx = cx + hash2(cx + cy * 17.3, cz - 4.1) - x, dy = cy + hash2(cy + cz * 13.7, cx + 9.2) - y, dz = cz + hash2(cz + cx * 11.9, cy - 2.6) - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return [d1, d2];
}
function crownMat(mat) {
  sway(mat, false); const base = mat.onBeforeCompile;
  mat.onBeforeCompile = sh => {
    base(sh);
    sh.vertexShader = 'varying vec3 vObj,vObjN,vSeed;varying mat3 vN2V;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vObj=position; vObjN=normal;
    #ifdef USE_INSTANCING
    vSeed=mod(instanceMatrix[3].xzx*.731,64.); vN2V=normalMatrix*mat3(instanceMatrix);
    #else
    vSeed=vec3(0.); vN2V=normalMatrix;
    #endif`);
    sh.fragmentShader = `varying vec3 vObj,vObjN,vSeed;varying mat3 vN2V;
    vec3 chash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
    ` + sh.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
    {
      vec3 cq=vObj*3.4+vSeed, ci=floor(cq-.5), cf=cq-ci, cb=vec3(0.); float c1=9., c2=9., cid=0.;
      for(int a=0;a<=1;a++)for(int b=0;b<=1;b++)for(int c=0;c<=1;c++){
        vec3 g=vec3(float(a),float(b),float(c)), h=chash(ci+g), r=g+h*.8+.1-cf; float d=dot(r,r);
        if(d<c1){c2=c1;c1=d;cb=r;cid=h.y;}else if(d<c2)c2=d;
      }
      float edge=sqrt(c2)-sqrt(c1);
      vec3 gN=normalize(vObjN);
      float ndv=abs(dot(normalize(vN2V*gN),normalize(vViewPosition)));
      if(edge<.16&&ndv<.5) discard;
      vec3 cN=vN2V*(-cb); normal=normalize(normal+.9*cN/max(length(cN),1e-4));
      diffuseColor.rgb*=(.3+.7*smoothstep(0.,.4,edge))*(.78+.5*cid);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.3,1.12,.55),step(.82,cid)*.6);
    }`);
  };
  mat.customProgramCacheKey = () => 'crown'; return mat;
}
function crownGeo(seed, flat, sw = 18, sh = 12) {
  const g = new THREE.SphereGeometry(1, sw, sh), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const wl = lobes(seed, x, y, z), d = lump(seed, x, y, z) * (1.12 - 0.5 * wl[0]);
    x *= d; z *= d; y *= d; if (y < 0) y *= flat;
    p.setXYZ(i, x, y, z);
    const b = (0.16 + 0.95 * sstep(-0.7, 0.9, y) + 0.25 * (vnoise(x * 4 + seed, z * 4 + y * 3) - .5)) * (0.5 + 0.5 * sstep(0, 0.3, wl[1] - wl[0]));
    c[i * 3] = b * (0.8 + 0.25 * b); c[i * 3 + 1] = b; c[i * 3 + 2] = b * (1.05 - 0.3 * b);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
function sway(mat, cards) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = windU.uTime; sh.uniforms.uWind = windU.uWind;
    sh.vertexShader = 'uniform float uTime,uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=vec3(position);
    #ifdef USE_INSTANCING
    float wph=instanceMatrix[3].x*.13+instanceMatrix[3].z*.11;
    #else
    float wph=0.;
    #endif
    float wy=position.y*position.y;
    transformed.x+=uWind*.006*(sin(uTime*1.1+wph)+.5*sin(uTime*2.3+wph*1.7))*wy;
    transformed.z+=uWind*.0045*cos(uTime*.9+wph)*wy;
    ` + (cards ? 'transformed+=normal*uWind*.0012*sin(uTime*5.+position.x*170.+position.z*130.+wph);' : ''));
    if (cards) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
  };
  mat.customProgramCacheKey = () => 'sway' + cards; return mat;
}
const canvasTex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); draw(g, Math.random); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const leafTex = canvasTex(512, 256, (g, R) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 5000; i++) {
    const x = R() * 512, y = R() * 256, r = 2 + R() * 7, l = R() < 0.45 ? 20 : 255, a = 0.1 + R() * 0.3;
    g.fillStyle = `rgba(${l},${l},${l * 0.85 | 0},${a})`; g.beginPath(); g.ellipse(x, y, r, r * (0.4 + R() * 0.5), R() * 3, 0, 7); g.fill();
    if (x < 10) { g.beginPath(); g.ellipse(x + 512, y, r, r * 0.6, 0, 0, 7); g.fill(); }
  }
}); leafTex.wrapS = leafTex.wrapT = THREE.RepeatWrapping; leafTex.repeat.set(7, 4);
const lanceolate = (g, L, W) => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .3, -W, L * .75, -W * .7, L, 0); g.bezierCurveTo(L * .75, W * .7, L * .3, W, 0, 0); g.fill(); };
// placeholder spray until the leaf photos load
const cardTex = canvasTex(512, 512, (g, R) => {
  g.translate(256, 256);
  for (let i = 0; i < 420; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 215; g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(a + R() - .5); g.fillStyle = `hsl(${85 + R() * 35},${30 + R() * 25}%,${22 + R() * 24}%)`; lanceolate(g, 30 + R() * 22, 9 + R() * 5); g.restore(); }
});
// a palm frond: rachis with drooping leaflets, base at the bottom of the card
const frondTex = canvasTex(256, 512, (g, R) => {
  for (let k = 0; k < 2; k++) for (let y = 500; y > 14; y -= 5.5) for (const sd of [-1, 1]) {
    const t = 1 - y / 512, L = (118 - 70 * t * t) * (0.85 + 0.3 * R()) * Math.min(1, t * 8 + .35);
    g.save(); g.translate(128, y); g.rotate(-Math.PI / 2 + sd * (1.02 + 0.3 * t + (R() - .5) * .25)); g.scale(1, sd);
    g.fillStyle = `hsl(${78 + R() * 26},${30 + R() * 18}%,${(k ? 21 : 13) + R() * 12}%)`; lanceolate(g, L, 3.6 + R() * 2); g.restore();
  }
  g.strokeStyle = '#7a8a3a'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 512); g.lineTo(128, 10); g.stroke();
});
// cecropia: big palmate, silver-backed leaves on long stalks
const cecTex = canvasTex(512, 512, (g, R) => {
  const palm = (x, y, s, rot) => {
    g.save(); g.translate(x, y); g.rotate(rot); const h = 78 + R() * 30, silver = R() < 0.3;
    for (let k = 0; k < 9; k++) { g.save(); g.rotate(k / 9 * 6.283); g.fillStyle = silver ? `hsl(${h},12%,${62 + R() * 12}%)` : `hsl(${h},${40 + R() * 20}%,${26 + R() * 16}%)`; lanceolate(g, s * (0.75 + 0.25 * Math.sin(k * 2.1 + 1)), s * 0.2); g.strokeStyle = 'rgba(210,220,160,.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(s * .7, 0); g.stroke(); g.restore(); }
    g.restore();
  };
  g.strokeStyle = '#8a8f6a'; g.lineWidth = 4;
  const P = []; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283 + R() * .5, r = k < 2 ? 50 : 120 + R() * 60; P.push([256 + Math.cos(a) * r, 256 + Math.sin(a) * r]); }
  for (const [x, y] of P) { g.beginPath(); g.moveTo(256, 256); g.lineTo(x, y); g.stroke(); }
  for (const [x, y] of P) palm(x, y, 62 + R() * 22, R() * 6.283);
});
// blossom sprays for trees in flower (tinted per tree)
const flowerTex = canvasTex(512, 512, (g, R) => {
  g.translate(256, 256); g.strokeStyle = '#5a4634'; g.lineWidth = 2.5;
  for (let b = 0; b < 16; b++) { const a = R() * 6.283, len = 100 + R() * 130; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a + .3) * len * .5, Math.sin(a + .3) * len * .5, Math.cos(a) * len, Math.sin(a) * len); g.stroke(); }
  for (let i = 0; i < 520; i++) {
    const a = R() * 6.283, r = Math.pow(R(), 0.6) * 235, x = Math.cos(a) * r, y = Math.sin(a) * r, s = 6 + R() * 8, l = 72 + R() * 26;
    g.fillStyle = `hsl(48,25%,${l}%)`; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(x + Math.cos(k * 1.257) * s * .6, y + Math.sin(k * 1.257) * s * .6, s * .55, s * .4, k * 1.257, 0, 7); g.fill(); }
    g.fillStyle = `hsl(40,40%,${l - 28}%)`; g.beginPath(); g.arc(x, y, s * .22, 0, 7); g.fill();
  }
});
const barkTex = canvasTex(128, 256, (g, R) => {
  g.fillStyle = '#6a5a48'; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 900; i++) { const l = R() < .55 ? 30 : 215; g.fillStyle = `rgba(${l},${l * 0.9 | 0},${l * 0.78 | 0},${0.06 + R() * 0.2})`; g.fillRect(R() * 128, R() * 256, 1 + R() * 3, 6 + R() * 34); }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${150 + R() * 70 | 0},${170 + R() * 60 | 0},${130 + R() * 50 | 0},${0.12 + R() * .2})`; g.beginPath(); g.ellipse(R() * 128, R() * 256, 4 + R() * 12, 3 + R() * 8, R() * 3, 0, 7); g.fill(); }
}); barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping; barkTex.repeat.set(2, 5);
function limb(a, b, r0, r1, rs = 7) {
  const d = new V3().subVectors(b, a), len = d.length(), g = new THREE.CylinderGeometry(r1, r0, len, rs, 1, true);
  g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return g;
}
function mergeGeos(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni); let off = 0, io = 0;
  for (const g of list) { pos.set(g.attributes.position.array, off * 3); nor.set(g.attributes.normal.array, off * 3); uv.set(g.attributes.uv.array, off * 2); const ia = g.index.array; for (let k = 0; k < ia.length; k++) idx[io++] = ia[k] + off; off += g.attributes.position.count; }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.setIndex(new THREE.BufferAttribute(idx, 1)); return m;
}
const PL = new V3(0.29, 1.2075, 0.075), PD = new V3(0.18, 0.015, 0.05).normalize();
const treeMat = crownMat(new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTex }));
const texL = new THREE.TextureLoader(), photo = (u, f) => texL.load(u, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (f) f(t); });
const mkLeaf = (tex, u) => { const m = sway(new THREE.MeshLambertMaterial({ vertexColors: true, map: tex, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide }), true); if (u) photo(u, t => { m.map = t; m.needsUpdate = true; }); return m; };
// leaf materials: 0 broadleaf photo, 1 feathery (legume) photo, 2 palm frond, 3 cecropia, 4 blossom
const leafMats = [mkLeaf(cardTex, 'assets/card_broad.png'), mkLeaf(cardTex, 'assets/card_jac.png'), mkLeaf(frondTex), mkLeaf(cecTex), mkLeaf(flowerTex)];
const barkMat = new THREE.MeshLambertMaterial({ map: barkTex }); barkMat.color.setScalar(1.9);
const woodMat = sway(new THREE.MeshLambertMaterial({ map: barkTex }), false);
photo('assets/bark.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 6); barkMat.map = woodMat.map = t; barkMat.needsUpdate = woodMat.needsUpdate = true; });
const inst = (g, m, n, cast, recv = true) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = recv; o.count = 0; scene.add(o); return o; };

// species: growth rule + look. Lengths are in tree heights; the result is normalised so the top of the crown is y = 1.
const SP = [
  { name: 'kapok', leaf: 0, trunk: .62, r: .03, n0: 6, n: 3, depth: 4, spread: 1.3, up: .22, ratio: .6, len: .3, cs: .05, butt: 7, liana: 5, core: 1, bark: [1.75, 1.75, 1.7], hues: [.27, .3, .24] },
  { name: 'brazilnut', leaf: 0, trunk: .6, r: .026, n0: 5, n: 3, depth: 4, spread: .85, up: .42, ratio: .62, len: .21, cs: .045, butt: 0, liana: 0, core: 1, bark: [1.3, 1.2, 1.1], hues: [.3, .34, .28] },
  { name: 'broadleaf', leaf: 0, trunk: .34, r: .024, n0: 3, n: 3, depth: 4, spread: .72, up: .3, ratio: .68, len: .28, cs: .055, butt: 3, liana: 2, core: 1, bark: [1.9, 1.8, 1.7], hues: [.2, .25, .3, .36, .17] },
  { name: 'fig', leaf: 0, trunk: .24, r: .03, n0: 4, n: 2, lead: 1, depth: 4, spread: 1.0, up: .2, ratio: .72, len: .3, cs: .055, butt: 5, liana: 9, core: 1, bark: [1.6, 1.6, 1.55], hues: [.3, .34, .38, .27] },
  { name: 'inga', leaf: 1, trunk: .42, r: .02, n0: 3, n: 2, lead: 1, depth: 4, spread: .6, up: .4, ratio: .7, len: .27, cs: .06, butt: 0, liana: 1, core: 1, bark: [2.1, 2.0, 1.9], hues: [.22, .27, .3, .16] },
  { name: 'cecropia', leaf: 3, trunk: .5, r: .016, n0: 3, n: 2, depth: 2, spread: .85, up: .55, ratio: .8, len: .26, cs: .12, cl: 1, butt: 0, liana: 0, core: 0, bark: [3.0, 3.0, 2.8], hues: [.24, .28, .2] },
  { name: 'palm', leaf: 2, palm: 1, r: .011, core: 0, bark: [2.2, 2.0, 1.7], hues: [.26, .3, .22] },
  { name: 'ipe', leaf: 4, trunk: .4, r: .022, n0: 3, n: 3, depth: 4, spread: .75, up: .3, ratio: .68, len: .27, cs: .05, butt: 0, liana: 0, core: 1, bark: [1.5, 1.4, 1.3], hues: [.14, .92, .78, .13, .9] },
  { name: 'parkia', leaf: 1, trunk: .55, r: .022, n0: 5, n: 3, depth: 3, spread: 1.35, up: .05, ratio: .62, len: .34, cs: .06, butt: 0, liana: 1, core: 1, bark: [1.7, 1.65, 1.6], hues: [.25, .29, .22] },
  { name: 'capirona', leaf: 0, trunk: .7, r: .014, n0: 3, n: 2, depth: 3, spread: .5, up: .5, ratio: .6, len: .16, cs: .04, butt: 0, liana: 0, core: 1, bark: [2.3, 1.5, 1.0], hues: [.3, .33, .27] },
  { name: 'hevea', leaf: 0, trunk: .5, r: .017, n0: 4, n: 2, lead: 1, depth: 3, spread: .7, up: .35, ratio: .7, len: .22, cs: .05, butt: 0, liana: 0, core: 1, bark: [2.5, 2.4, 2.2], hues: [.3, .33, .16] },
  { name: 'snag', leaf: 0, trunk: .5, r: .022, n0: 3, n: 2, depth: 3, spread: .8, up: .3, ratio: .6, len: .2, cs: .0005, butt: 0, liana: 0, core: 0, bark: [2.7, 2.6, 2.5], hues: [.1] }
];
function growTree(sp, seed) {
  let s = seed * 9301 + 49297; const R = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const segs = [], tips = [], v = (x, y, z) => new V3(x, y, z), UP = v(0, 1, 0), a1 = new V3(), a2 = new V3();
  if (sp.palm) {
    let p = v(0, -0.03, 0), d = v((R() - .5) * .25, 1, (R() - .5) * .25).normalize();
    for (let k = 0; k < 5; k++) { const e = p.clone().addScaledVector(d, 0.17); segs.push([p, e, sp.r * (1.5 - k * .1), sp.r * (1.4 - k * .1), 0]); p = e; d.add(v((R() - .5) * .12, .1, (R() - .5) * .12)).normalize(); }
    const top = p, fr = (N, hiRes) => {
      const pos = [], nor = [], uv = [], cs = [], idx = [];
      for (let f = 0; f < N; f++) {
        const a = f / N * 6.283 * 2.618 + R(), el = 1.25 - 1.5 * (f / N) + (R() - .5) * .3, L = 0.3 + R() * .1, W = L * 0.25, side = v(-Math.sin(a), 0, Math.cos(a)), dir = v(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
        const q = top.clone(), b = pos.length / 3, ST = hiRes ? 5 : 3, ao = 0.7 + 0.5 * (1 - f / N);
        for (let k = 0; k <= ST; k++) {
          for (const sd of [-1, 1]) { pos.push(q.x + side.x * sd * W, q.y + (Math.abs(sd) * -0.012), q.z + side.z * sd * W); nor.push(dir.x * .4, 1, dir.z * .4); uv.push(sd * .5 + .5, k / ST); cs.push(ao * .95, ao, ao * .9); }
          q.addScaledVector(dir, L / ST); dir.y -= 1.1 / ST; dir.normalize();
        }
        for (let k = 0; k < ST; k++) { const o = b + k * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      }
      return meshOf(pos, cs, uv, idx, nor);
    };
    const k = 1 / (top.y + 0.1), sc = g => g.scale(k, k, k), wood = sc(mergeGeos(segs.map(([a, b, r0, r1]) => limb(a, b, r0, r1, 6))));
    return { hi: { wood, leaves: sc(fr(18, true)) }, lo: { wood, leaves: sc(fr(10, false)) }, cy: top.y * k, rx: .3 * k, ry: .16 * k };
  }
  const perp = (d, az, out) => { a1.crossVectors(d, Math.abs(d.y) < .9 ? UP : v(1, 0, 0)).normalize(); a2.crossVectors(d, a1); return out.copy(a1).multiplyScalar(Math.cos(az)).addScaledVector(a2, Math.sin(az)); };
  const grow = (p, d, len, r, depth) => {
    const mid = p.clone().addScaledVector(d, len * .5), d2 = d.clone().add(v((R() - .5) * .5, (R() - .2) * .3 + sp.up * .3, (R() - .5) * .5)).normalize(), e = mid.clone().addScaledVector(d2, len * .5);
    segs.push([p, mid, r, r * .86, depth], [mid, e, r * .86, r * .72, depth]);
    if (depth >= sp.depth - 1) tips.push({ p: mid, depth });
    if (depth >= sp.depth) { tips.push({ p: e, depth }); return; }
    const n = depth === 0 ? sp.n0 : sp.n, az0 = R() * 6.283, cr = r * .72 * Math.pow(1 / (n + (sp.lead || 0)), .42), t = new V3();
    for (let k = 0; k < n; k++) {
      const sa = sp.spread * (.75 + .5 * R()) * (depth === 0 ? 1 : .8); perp(d2, az0 + k / n * 6.283 + (R() - .5) * .7, t);
      const cd = d2.clone().multiplyScalar(Math.cos(sa)).addScaledVector(t, Math.sin(sa)); cd.y += sp.up * (depth === 0 ? .4 : 1); cd.normalize();
      grow(e, cd, (depth === 0 ? sp.len : len * sp.ratio) * (.8 + .4 * R()), cr, depth + 1);
    }
    if (sp.lead && depth > 0) grow(e, d2.clone().add(v((R() - .5) * .3, .15, (R() - .5) * .3)).normalize(), len * sp.ratio, cr * 1.15, depth + 1);
  };
  // trunk in three slightly wandering pieces, then the crown
  let p = v(0, -0.03, 0), d = v((R() - .5) * .08, 1, (R() - .5) * .08).normalize();
  for (let k = 0; k < 2; k++) { const e = p.clone().addScaledVector(d, sp.trunk / 3); segs.push([p, e, sp.r * (1.25 - k * .12), sp.r * (1.13 - k * .12), 0]); p = e; d.add(v((R() - .5) * .08, 0, (R() - .5) * .08)).normalize(); }
  grow(p, d, sp.trunk / 3, sp.r, 0);
  for (let k = 0; k < sp.butt; k++) { const a = k / sp.butt * 6.283 + R() * .4, w = .05 + R() * .035; segs.push([v(Math.cos(a) * w, -0.03, Math.sin(a) * w), v(0, .1 + R() * .08, 0), sp.r * .75, sp.r * .3, 0]); }
  // the limb a bird would pick: the most level of the great boughs, under the leaf canopy
  let perch = null, ps = -9; for (const [a, b, r0, , dp] of segs) { if (dp !== 1) continue; const dy = Math.abs(b.y - a.y) / a.distanceTo(b), sc = -dy; if (sc > ps) { ps = sc; perch = { p: a.clone().lerp(b, .5), d: b.clone().sub(a).normalize(), r: r0 * .93 }; } }
  const br = segs.filter(s => s[4] >= 2);
  for (let k = 0; k < sp.liana; k++) {   // lianas hang from the limbs
    const [, e] = br[Math.floor(R() * br.length)]; let q = e.clone(); const drift = v((R() - .5) * .05, 0, (R() - .5) * .05), n = 4, drop = (q.y - .02) * (.5 + .5 * R());
    for (let j = 0; j < n; j++) { const q2 = q.clone().addScaledVector(drift, 1 + j * .4); q2.y -= drop / n; segs.push([q, q2, .0022, .0022, 9]); q = q2; }
  }
  let top = 0, cx = 0, cz = 0, lo = 9; for (const t of tips) { top = Math.max(top, t.p.y); lo = Math.min(lo, t.p.y); cx += t.p.x / tips.length; cz += t.p.z / tips.length; }
  const k = 1 / (top + sp.cs * .6), cy = (top + lo) / 2, C = v(cx, cy, cz); let rx = 0; for (const t of tips) rx = Math.max(rx, Math.hypot(t.p.x - cx, t.p.z - cz));
  const leaves = (every, mul, per) => {
    const pos = [], nor = [], uv = [], cs = [], idx = [], n = new V3(), t1 = new V3(), t2 = new V3(), q = new V3(), c = new V3(), o = new V3();
    tips.forEach((t, ti) => {
      if (ti % every) return; o.copy(t.p).sub(C); const rel = Math.min(1, o.length() / Math.max(rx, .01)); o.normalize();
      for (let m = 0; m < per; m++) {
        const sz = sp.cs * mul * (.75 + .5 * R()); c.set(R() - .5, R() - .5, R() - .5).multiplyScalar(sz * 1.1).add(t.p);
        n.set(R() - .5, R() * .9 + (sp.leaf === 3 ? 1.5 : .1), R() - .5).multiplyScalar(1.2).add(o).normalize(); t1.set(R() - .5, R() - .5, R() - .5).cross(n).normalize(); t2.crossVectors(n, t1);
        const ao = (0.42 + 0.62 * sstep(-0.5, 0.75, o.y) * (0.55 + 0.45 * rel)) * (0.85 + 0.3 * R()), tr = .92 + .2 * R(), tb = .8 + .3 * R(), b = pos.length / 3;
        for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          q.copy(c).addScaledVector(t1, u * sz).addScaledVector(t2, w * sz); pos.push(q.x, q.y, q.z);
          q.sub(C).multiplyScalar(1 / Math.max(rx, .01)); q.y += 0.6; q.normalize(); nor.push(q.x, q.y, q.z); uv.push(u * .5 + .5, w * .5 + .5); cs.push(ao * tr, ao, ao * tb);
        }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    });
    return meshOf(pos, cs, uv, idx, nor).scale(k, k, k);
  };
  const wood = (maxD, rs) => mergeGeos(segs.filter(s => s[4] <= maxD || (s[4] === 9 && maxD > 3)).map(([a, b, r0, r1, dp]) => limb(a, b, r0, r1, dp === 9 ? 3 : Math.max(3, rs - dp)))).scale(k, k, k);
  const per = sp.cl || 2, ev = Math.max(1, Math.round(tips.length * per / 120));
  return { perch: { p: perch.p.multiplyScalar(k), d: perch.d, r: perch.r * k }, hi: { wood: wood(9, 7), leaves: leaves(1, 1, per) }, lo: { wood: wood(1, 5), leaves: leaves(ev, 1.75, 1) }, cy: cy * k, rx: (rx + sp.cs) * k, ry: Math.max((top - lo) / 2 + sp.cs, rx * .45) * k };
}
function meshOf(pos, cs, uv, idx, nor) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals(); return g; }
// two individuals of every species
const ARCH = SP.map((sp, si) => [0, 1].map(vr => {
  const t = growTree(sp, si * 7 + vr * 3 + 1), lm = leafMats[sp.leaf];
  return { sp, perch: t.perch, cy: t.cy, rx: t.rx, ry: t.ry, lod: [{ cap: C0, wood: inst(t.hi.wood, woodMat, C0, true), leaves: inst(t.hi.leaves, lm, C0, true), n: 0 }, { cap: C1, wood: inst(t.lo.wood, woodMat, C1, false), leaves: inst(t.lo.leaves, lm, C1, true), n: 0 }] };
}));
const FLAT = [0.6, 0.45, 0.4], SEED = [1, 7, 13];
const cores = SEED.map((s, k) => inst(crownGeo(s, FLAT[k], 12, 8), treeMat, C1 * 4, false));
const farCrowns = SEED.map((s, k) => inst(crownGeo(s, FLAT[k], 14, 9), treeMat, FMAX, false));
const WHITE = new THREE.Color(1, 1, 1), treeC = new V3(1e9, 0, 0), farC = new V3(1e9, 0, 0);
const HSP = [[42, 12], [40, 10], [24, 10], [22, 9], [27, 10], [12, 9], [13, 11], [22, 8], [30, 8], [28, 8], [24, 8], [18, 12]];
function treeAt(i, j) {
  const r1 = hash2(i, j), r2 = hash2(i + 57.3, j - 13.1), r3 = hash2(i - 91.7, j + 37.9), r4 = hash2(i + 5.5, j + 71.3);
  const x = (i + r1) * CELL, z = (j + r2) * CELL, g = groundH(x, z); if (g < 0.6 || cityM(x, z) > 0.3 || nearRoad(x, z, 34)) return null;
  for (const L of LICKS) if (Math.abs(z - L.z) < 100) { const d = (x - riverX(z)) * L.side; if (d > 110 && d < 205) return null; }
  const em = r3 > 0.93; let sp; const gap = !em && fbm(x * .011 + 50, z * .011 + 90, 2) > .66; if (gap && r4 < .55) return null;   // tree-fall gaps, colonised by cecropia
  if (em) sp = r1 > .5 ? 0 : 1; else if (r4 > 0.984) sp = 7; else {
    const riv = 1 - sstep(2, 10, g), u = hash2(i * 1.37 + 9.1, j * 0.71 - 4.3), pal = fbm(x * .006 + 31, z * .006 + 17, 2);
    sp = u < riv * .45 ? 5 : u < riv * .8 || (pal > .6 && u < .6) ? 6 : gap || u < .07 ? 5 : u > .96 ? 11 : u > .86 ? 8 : u > .76 ? 9 : u > .66 ? 10 : r3 < .31 ? 2 : r3 < .62 ? 3 : 4;
  }
  const H = em ? 38 + r1 * 8 : HSP[sp][0] + r2 * HSP[sp][1];
  return { i, j, x, z, g, r1, r2, r3, r4, em, sp, bank: sstep(0.4, 3.5, g), H, S: em ? H * 1.12 : H, rot: r3 * 40 };
}
function perchOf(t) {   // a real bough of the emergent standing here
  if (!t || !t.em || t.bank < 1) return null; const pc = ARCH[t.sp][t.r2 > .5 ? 1 : 0].perch, S = t.S, w = S * (0.9 + 0.35 * t.r4), ca = Math.cos(t.rot), sa = Math.sin(t.rot);
  return { key: t.i + ',' + t.j, r: pc.r * S, fruit: hash2(t.i + 3.3, t.j - 8.8) < 0.6 ? (t.sp === 0 ? 'figs' : 'nuts') : null, pos: new V3(t.x + (pc.p.x * ca + pc.p.z * sa) * w, t.g - 0.3 + (pc.p.y + pc.r) * S, t.z + (-pc.p.x * sa + pc.p.z * ca) * w), dir: new V3((pc.d.x * ca + pc.d.z * sa) * w, pc.d.y * S, (-pc.d.x * sa + pc.d.z * ca) * w).normalize() };
}
function findPerch(px, pz, yaw, maxD, skip) {
  let best = null, bs = 1e9;
  for (const L of LICKS) for (const p of L.perches) { if (p.key === skip) continue; const dx = p.pos.x - px, dz = p.pos.z - pz, d = Math.hypot(dx, dz); if (d > maxD + 80 || d < 45) continue; const s = d - 150 + (yaw == null ? 0 : 140 * (1 - Math.cos(wrap(Math.atan2(-dx, -dz) - yaw)))); if (s < bs) { bs = s; best = p; } }
  const ci = Math.floor(px / CELL), cj = Math.floor(pz / CELL), R = Math.ceil(maxD / CELL);
  for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
    if (hash2(i - 91.7, j + 37.9) <= 0.93) continue; const p = perchOf(treeAt(i, j)); if (!p || p.key === skip) continue;
    const dx = p.pos.x - px, dz = p.pos.z - pz, d = Math.hypot(dx, dz); if (d > maxD || d < 45) continue;
    const s = d - (p.fruit ? 70 : 0) + (yaw == null ? 0 : 140 * (1 - Math.cos(wrap(Math.atan2(-dx, -dz) - yaw)))); if (s < bs) { bs = s; best = p; }
  }
  return best;
}
// fruit: figs and Brazil-nut pods borne in clusters along the main boughs of fruiting emergents; birds that land there eat them
const FRN = 28, FRMAX = 2000, fruitM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial(), FRMAX), eaten = new Set(), fruitC = new V3(1e9, 0, 0); let fruitList = [];
fruitM.frustumCulled = false; fruitM.castShadow = true; fruitM.count = 0; scene.add(fruitM);
function fruitsOf(p) {
  const side = new V3().crossVectors(p.dir, new V3(0, 1, 0)).normalize(), upv = new V3().crossVectors(side, p.dir).normalize(), c0 = p.pos.clone().addScaledVector(upv, -p.r), out = [], [ki, kj] = p.key.split(',').map(Number);
  for (let n = 0; n < FRN; n++) { const cl = n >> 2, o = (hash2(ki + cl * 1.9, kj - cl * 2.3) - .5) * 7.5 + (hash2(ki + n, kj + 5.5) - .5) * .5, a = -Math.PI / 2 + (hash2(ki - n * 1.3, kj + n * .7) - .5) * 3.2, rr = p.r + (p.fruit === 'figs' ? .09 : .13);
    out.push({ id: p.key + ':' + n, kind: p.fruit, h: hash2(ki + n * 3.7, kj - n), pos: c0.clone().addScaledVector(p.dir, o).addScaledVector(side, Math.cos(a) * rr).addScaledVector(upv, Math.sin(a) * rr) }); }
  return out;
}
function updateFruit(force) {
  if (!force && Math.hypot(P.pos.x - fruitC.x, P.pos.z - fruitC.z) < 60) return; fruitC.copy(P.pos); fruitList = [];
  const ci = Math.floor(P.pos.x / CELL), cj = Math.floor(P.pos.z / CELL), R = Math.ceil(190 / CELL), M4 = new THREE.Matrix4(), c = new THREE.Color(); let n = 0;
  for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) { if (hash2(i - 91.7, j + 37.9) <= 0.93) continue; const p = perchOf(treeAt(i, j)); if (!p || !p.fruit) continue;
    for (const f of fruitsOf(p)) { if (eaten.has(f.id) || n >= FRMAX) continue; const fig = f.kind === 'figs', r = fig ? .085 + .04 * f.h : .13 + .04 * f.h; M4.makeScale(r, r * (fig ? 1.1 : 1), r).setPosition(f.pos); fruitM.setMatrixAt(n, M4);
      fruitM.setColorAt(n, fig ? c.setHSL(f.h < .3 ? .22 : .02 + .07 * f.h, .8, f.h < .3 ? .4 : .42) : c.setHSL(.07, .45, .2 + .1 * f.h)); fruitList.push(f); n++; } }
  fruitM.count = n; fruitM.instanceMatrix.needsUpdate = true; if (fruitM.instanceColor) fruitM.instanceColor.needsUpdate = true;
}
function eatFruit(pos) { let b = null, bd = 9; for (const f of fruitList) { const d = f.pos.distanceTo(pos); if (d < bd) { bd = d; b = f; } } if (!b) return false; eaten.add(b.id); updateFruit(true); return true; }
function perchSpot(perch, k, scale) { const o = [0, .9, -.9, 1.8, -1.8, 2.7, -2.7, 3.4, -3.4][Math.min(k, 8)]; const p = perch.pos.clone().addScaledVector(perch.dir, o); p.y += 0.19 * scale; return p; }
{
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), pos = new V3(), up = new V3(0, 1, 0), c = new THREE.Color(), c2 = new THREE.Color(), cb = new THREE.Color();
  const FLW = [col('#ffd21a'), col('#ff5fa8'), col('#b06cf0'), col('#fff3d0'), col('#ff8a2a')];
  // leaf tint of a tree: species palette + individual drift, with the odd tree in coppery new flush
  const tint = t => {
    const sp = SP[t.sp];
    if (t.sp === 7) return c.copy(FLW[Math.floor(t.r1 * 5)]).multiplyScalar(1.15);
    const h = sp.hues[Math.floor(t.r4 * 31.7 % 1 * sp.hues.length)] + (t.r1 - .5) * .05;
    if (t.r4 < 0.035) c.setRGB(1.5, 0.82, 0.5); else { c.setHSL(h, 0.55 + 0.3 * t.r2, 0.5); c.multiplyScalar(1 / Math.max(c.r, c.g, c.b)).lerp(WHITE, 0.3 + 0.25 * t.r3); }
    return c.multiplyScalar(0.62 + 0.5 * t.r1 * t.r1 + (t.em ? .12 : 0));
  };
  const fin = (m, k) => { m.count = k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };
  const put = (L, x, y, z, S, wS, rot, leafC, barkC) => {
    q.setFromAxisAngle(up, rot); M.compose(pos.set(x, y, z), q, s.set(S * wS, S, S * wS));
    L.wood.setMatrixAt(L.n, M); L.wood.setColorAt(L.n, barkC); L.leaves.setMatrixAt(L.n, M); L.leaves.setColorAt(L.n++, leafC);
  };
  var rebuildTrees = (cx, cz) => {
    const QS = gfxHigh ? 1 : 0.6, NR = NEARR * QS, R0 = LOD0R * QS;
    treeC.set(cx, 0, cz); const cn = [0, 0, 0]; for (const a of ARCH) for (const v of a) v.lod[0].n = v.lod[1].n = 0; flora.begin();
    const i0 = Math.floor((cx - NR) / CELL), i1 = Math.ceil((cx + NR) / CELL), j0 = Math.floor((cz - NR) / CELL), j1 = Math.ceil((cz + NR) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x0 = (i + .5) * CELL - cx, z0 = (j + .5) * CELL - cz; if (x0 * x0 + z0 * z0 > (NR + CELL) * (NR + CELL)) continue;
      const t = treeAt(i, j); if (!t) continue; const d = Math.hypot(t.x - cx, t.z - cz); if (d > NR) continue;
      const fade = (1 - sstep(NR - 90, NR, d)) * (0.45 + 0.55 * t.bank); if (fade < 0.05) continue;
      const A = ARCH[t.sp][t.r2 > .5 ? 1 : 0], sp = A.sp, S = t.S * fade, wS = 0.9 + 0.35 * t.r4;
      flora.under(t, d); if (fade > 0.99 && flora.tree(t, d, S, wS)) continue;
      const L = d < R0 && A.lod[0].n < C0 ? A.lod[0] : A.lod[1]; if (L.n >= L.cap) continue;
      tint(t); cb.setRGB(sp.bark[0], sp.bark[1], sp.bark[2]).multiplyScalar(0.8 + 0.4 * t.r3);
      put(L, t.x, t.g - 0.3, t.z, S, wS, t.rot, c, cb);
      if (sp.core && L === A.lod[1]) { const k = (t.i + t.j & 1) + (t.em ? 1 : 0), m = cores[k % 3]; if (cn[k % 3] < C1 * 4) { M.compose(pos.set(t.x, t.g + A.cy * S, t.z), q, s.set(A.rx * S * wS * .6, A.ry * S * .62, A.rx * S * wS * .6)); m.setMatrixAt(cn[k % 3], M); m.setColorAt(cn[k % 3]++, c2.copy(c).multiplyScalar(t.sp === 7 ? .4 : .2)); } }
      // understory: a young palm or sapling beside most trees, a shrub layer under the canopy
      if (d < 260 * QS && t.r3 < 0.8) {
        const us = t.r1 < 0.4 ? 6 : t.r1 < 0.7 ? 2 : 4, U = ARCH[us][t.r4 > .5 ? 1 : 0].lod[1];
        if (U.n < U.cap) { c2.setHSL(0.27 + (t.r2 - .5) * .1, 0.5, 0.5).multiplyScalar(0.55 + 0.3 * t.r3); put(U, t.x + (t.r3 - .4) * 13, t.g - 0.2, t.z + (t.r4 - .5) * 13, (5 + 6 * t.r2) * (0.5 + 0.5 * t.bank), 1.5, t.rot * 3, c2, cb); }
      } else if (cn[2] < C1 * 4 && t.r3 < 0.8) { const ur = (5 + t.r4 * 4) * fade; M.compose(pos.set(t.x + (t.r3 - .4) * 13, t.g + ur * .8, t.z + (t.r4 - .5) * 13), q, s.set(ur, ur * 0.9, ur)); cores[2].setMatrixAt(cn[2], M); cores[2].setColorAt(cn[2]++, c2.setHSL(0.29 + (t.r2 - .5) * 0.08, 0.5, 0.1 + t.r3 * 0.08)); }
    }
    for (const a of ARCH) for (const v of a) for (const l of v.lod) { fin(l.wood, l.n); fin(l.leaves, l.n); } flora.end();
    cores.forEach((m, k) => fin(m, cn[k]));
  };
  // the far forest: one lumpy crown per 26 m, coloured like the tree that stands there
  var rebuildFar = (cx, cz) => {
    const QS = gfxHigh ? 1 : 0.6, NR = NEARR * QS - 90, FR = FARR * QS; farC.set(cx, 0, cz); const n = [0, 0, 0];
    const i0 = Math.floor((cx - FR) / FCELL), i1 = Math.ceil((cx + FR) / FCELL), j0 = Math.floor((cz - FR) / FCELL), j1 = Math.ceil((cz + FR) / FCELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x0 = (i + .5) * FCELL - cx, z0 = (j + .5) * FCELL - cz, d2 = x0 * x0 + z0 * z0; if (d2 > FR * FR || d2 < (NR - 30) * (NR - 30)) continue;
      const t = treeAt(i * 2, j * 2); if (!t || t.sp === 11) continue; const k = (i + j * 2 & 3) % 3; if (n[k] >= FMAX) continue;
      const A = ARCH[t.sp][0], S = t.S * (0.45 + 0.55 * t.bank), w = Math.max(A.rx * S * 1.25, 13) * (0.9 + 0.35 * t.r4), h = Math.max(A.ry * S * 1.3, 6);
      q.setFromAxisAngle(up, t.rot); M.compose(pos.set(t.x, t.g + A.cy * S, t.z), q, s.set(w, h, w)); farCrowns[k].setMatrixAt(n[k], M);
      tint(t); farCrowns[k].setColorAt(n[k]++, t.sp === 7 ? c.multiplyScalar(.5) : c.multiply(c2.setRGB(.34, .52, .2)));
    }
    farCrowns.forEach((m, k) => fin(m, n[k]));
  };
}

// ---------- clay licks ----------
// a collpa: a tall, near-vertical river-cut bank of bare clay, fluted by run-off, pocked where the birds feed, forest right up to its lip
const lickG = (L, s, v) => 1 - sstep(0, .42, Math.abs(Math.sin(s * 0.23 + L.z + 5 * fbm(s * 0.04 + L.z, v * 0.7, 2))));   // 1 in a run-off gully
function lickD(L, s, v) {   // how far the face stands back from the river at (along, height)
  const g = lickG(L, s, v), fl = Math.abs(Math.sin(s * 1.3 + 6 * fbm(s * 0.2, v * 1.5 + L.z, 2)));
  let d = 170 + 7 * Math.sin(s * 0.045 + L.z) + 3 * Math.sin(s * 0.117 + 1) + 4.5 * Math.pow(v, 0.7) - 7 * Math.pow(1 - sstep(0, .2, v), 2) * (1.3 - g) + g * (1.5 + 4 * v) - fl * 0.7 * v;
  d += 1.6 * sstep(.55, .7, fbm(s * 0.13 + 7, v * 5 + L.z, 2)) * sstep(.12, .3, v) * (1 - sstep(.55, .8, v));   // feeding hollows
  return d - 1.6 * sstep(.86, 1, v);   // undercut lip
}
function lickPt(L, s, v, out) {
  const z = L.z + s, rx = riverX(z), f = lickF(L, z);
  const top = -1.5 + (groundH(rx + L.side * 222, z) + 6.5 + 2 * Math.sin(s * 0.07 + L.z) - 3.5 * lickG(L, s, 1)) * Math.min(1, f * 3);
  if (v <= 1) return out.set(rx + L.side * lickD(L, s, v), -1.5 + (top + 1.5) * v, z);
  const t = (v - 1) * 2, d = lickD(L, s, 1) + t * (224 - lickD(L, s, 1));
  return out.set(rx + L.side * d, top + (groundH(rx + L.side * d, z) + 0.35 - top) * sstep(.45, 1, t), z);
}
{
  const tex = canvasTex(512, 512, (g, R) => {
    g.fillStyle = '#e2e2e2'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1400; i++) { const x = R() * 512, y = R() * 512, r = 6 + R() * 30, l = R() < .5 ? 255 : 40; for (const ox of [0, 512, -512]) for (const oy of [0, 512, -512]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, `rgba(${l},${l},${l},.16)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } }
    for (let i = 0; i < 500; i++) { let x = R() * 512, y = R() * 512; g.strokeStyle = `rgba(30,20,15,${0.12 + R() * 0.25})`; g.lineWidth = 0.6 + R() * 1.4; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (R() - .5) * 14; y += 6 + R() * 16; g.lineTo(x, y); } g.stroke(); }   // run-off cracks
    for (let i = 0; i < 900; i++) { const x = R() * 512, y = R() * 512, r = 1 + R() * 3.5; g.fillStyle = `rgba(20,12,8,${0.2 + R() * 0.3})`; g.beginPath(); g.ellipse(x, y, r * 1.3, r, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,220,.25)'; g.beginPath(); g.ellipse(x, y + r, r * 1.2, r * .5, 0, 0, 7); g.fill(); }   // beak-pecked pits
  }); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.5, vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, emissive: col('#8a4a22'), emissiveMap: tex, emissiveIntensity: 0.3 }); nightHooks.push(n => { mat.emissiveIntensity = 0.3 * (1 - 0.9 * n); });
  const PAL = [col('#b5562c'), col('#d08a45'), col('#a0452a'), col('#e0b473'), col('#dccdb0'), col('#c26a38'), col('#c9a27c'), col('#cf7a3a')];
  const wet = col('#8a6748'), moss = col('#4c5f26'), turf = col('#2f4a1c'), stain = col('#5a3a2a'), p = new V3(), c = new THREE.Color(), c2 = new THREE.Color();
  const NS = 280, VR = []; for (let k = 0; k <= 26; k++) VR.push(k / 26); VR.push(1.08, 1.2, 1.35, 1.5);
  for (const L of LICKS) {
    const pos = [], cs = [], uv = [], idx = [];
    for (let i = 0; i <= NS; i++) for (let j = 0; j < VR.length; j++) {
      const s = -100 + i * 200 / NS, v = VR[j]; lickPt(L, s, v, p); pos.push(p.x, p.y, p.z);
      // tilted, broken strata with lenses of pale and grey clay
      const band = (p.y + 4 * fbm(s * 0.025 + L.z, 3, 2) + s * 0.03 + 5 * fbm(s * 0.11, p.y * 0.2, 3)) * 0.55, k0 = Math.floor(band), fr = band - k0;
      const pick = k => PAL[Math.floor(hash2(k * 3.1 + L.z, 5.7) * PAL.length)];
      c.copy(pick(k0)).lerp(pick(k0 + 1), sstep(.7, 1, fr));
      c.lerp(PAL[4], 0.8 * sstep(.62, .72, fbm(s * 0.08 + 40, p.y * 0.3 + L.z, 3)));
      c.multiplyScalar(0.8 + 0.45 * fbm(s * 0.6, p.y * 0.9, 2));
      const rec = lickG(L, s, Math.min(v, 1));
      c.multiplyScalar(1 - 0.4 * rec);
      c.lerp(stain, 0.4 * sstep(.55, .75, fbm(s * 0.8 + 3, v * 0.7, 2)) * sstep(.25, 1, v));   // drip stains from the lip
      c.lerp(moss, rec * .45 * sstep(.5, 1, v) + 0.6 * sstep(.93, 1, v));
      c.lerp(wet, 1 - sstep(-0.5, 2.2, p.y)); if (v > 1) c.lerp(turf, sstep(1, 1.12, v));
      cs.push(c.r, c.g, c.b); uv.push(s / 7, p.y / 7 + (v > 1 ? (v - 1) * 4 : 0));
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < VR.length - 1; j++) { const a = i * VR.length + j, b = a + VR.length; if (L.side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const m = new THREE.Mesh(meshOf(pos, cs, uv, idx), mat); m.castShadow = m.receiveShadow = true; scene.add(m);
    const dir = new V3(riverX(L.z + 1) - riverX(L.z - 1), 0, 2).normalize();
    L.perches = [-26, 0, 26].map(s => ({ key: 'lick' + L.z + ',' + s, lick: L, pos: lickPt(L, s, 0.5, new V3()).add(new V3(-L.side * 0.45, -0.1, 0)), dir }));
    L.pos = lickPt(L, 0, 0.5, new V3()); L.birds = []; L.seen = false;
  }
}
// ---------- river features: Victoria water lilies in quiet shallows, driftwood stranded on the banks ----------
{
  const padG = new THREE.CircleGeometry(1, 14); padG.rotateX(-Math.PI / 2);
  const pads = inst(padG, new THREE.MeshLambertMaterial({ color: 0xffffff }), 9000, false), logs = inst(new THREE.CylinderGeometry(1, 0.8, 1, 7), barkMat, 1600, true);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), one = new V3(); let np = 0, nl = 0;
  for (let z = -5800; z < 5800; z += 7) for (const sd of [-1, 1]) {
    const rx = riverX(z); if (cityM(rx, z) > 0.2) continue; const h1 = hash2(z * .37, sd * 3.1), h2 = hash2(z * .11 + 5, sd), patch = fbm(z * .008 + sd * 9, 3.3, 2);
    let dPad = 0, dLog = 0; for (let d = 20; d < 260; d += 3) { const g = groundH(rx + sd * d, z); if (!dPad && g > -1.1) dPad = d; if (g > 0.5) { dLog = d; break; } }
    if (!dLog || nearRoad(rx + sd * dLog, z, 40)) continue;
    if (patch > .52 && dPad && np < 8990) for (let k = 0; k < 5; k++) {
      const r = 0.7 + 1.1 * hash2(z + k, sd * 7), x = rx + sd * (dPad - 2 - 9 * hash2(z * 1.3, k + sd)), zz = z + (hash2(k * 3.3, z) - .5) * 7; if (groundH(x, zz) > -0.25) continue;
      M.compose(one.set(x, 0.05 + k * .004, zz), q.identity(), new V3(r, 1, r)); pads.setMatrixAt(np, M); pads.setColorAt(np++, c.setHSL(0.27 + 0.06 * hash2(k, z), 0.55, 0.2 + 0.1 * h1));
    }
    if (h1 > .86 && nl < 1600) { const L = 5 + 11 * h2, r = 0.22 + 0.3 * hash2(z, 9 * sd); e.set(Math.PI / 2 + (h2 - .5) * .15, 0, h1 * 40, 'ZXY'); M.compose(one.set(rx + sd * dLog, groundH(rx + sd * dLog, z) + r * .5, z), q.setFromEuler(e), new V3(r, L, r)); logs.setMatrixAt(nl, M); logs.setColorAt(nl++, c.setRGB(1.6, 1.5, 1.4)); }
  }
  pads.count = np; logs.count = nl; pads.instanceMatrix.needsUpdate = logs.instanceMatrix.needsUpdate = true; if (np) pads.instanceColor.needsUpdate = true; if (nl) logs.instanceColor.needsUpdate = true;
  window.__feat = { np, nl };
}

// ---------- roads, bridges, city ----------
const cars = [];
{
  const tx = (w, h, fn, rep) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; fn(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const speck = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { const l = Math.random() < .5 ? 255 : 0; g.fillStyle = `rgba(${l},${l},${l},${a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };
  // highway ribbon: u across (shoulder, lane, centre line, lane, shoulder), v along
  const roadTex = tx(128, 256, g => { g.fillStyle = '#3d3d3f'; g.fillRect(0, 0, 128, 256); speck(g, 128, 256, 2500, 0.06); g.fillStyle = '#d8d4c4'; g.fillRect(8, 0, 3, 256); g.fillRect(117, 0, 3, 256); g.fillStyle = '#d9b528'; g.fillRect(62, 0, 4, 150); g.fillStyle = '#6a5a44'; g.fillRect(0, 0, 4, 256); g.fillRect(124, 0, 4, 256); });
  const roadMat = new THREE.MeshLambertMaterial({ map: roadTex }), concMat = new THREE.MeshLambertMaterial({ color: col('#8d8a82') });
  const box = (w, h, d, x, y, z, mat = concMat, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  for (const r of ROADS) {
    const segs = r.skip ? [[r.x0, RX0 - r.skip], [RX0 + r.skip, r.x1]] : [[r.x0, r.x1]];
    for (const [xa, xb] of segs) {
      const pos = [], uv = [], idx = [], n = Math.round((xb - xa) / 10); let run = 0, px = xa, pz = r.z(xa);
      for (let i = 0; i <= n; i++) {
        const x = xa + (xb - xa) * i / n, z = r.z(x), dz = (r.z(x + 1) - r.z(x - 1)) / 2, l = Math.hypot(1, dz), nx = -dz / l * 6, nz = 6 / l;
        run += Math.hypot(x - px, z - pz); px = x; pz = z;
        const y = Math.max(roadY(r, x), groundH(x + nx, z + nz) + 0.4, groundH(x - nx, z - nz) + 0.4);
        pos.push(x + nx * 1.5, y - 7, z + nz * 1.5, x + nx, y, z + nz, x - nx, y, z - nz, x - nx * 1.5, y - 7, z - nz * 1.5); uv.push(0, run / 24, 0.02, run / 24, 0.98, run / 24, 1, run / 24);
        if (i < n) for (let q = 0; q < 3; q++) { const a = i * 4 + q; idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, roadMat); m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
    }
    if (r.deck) for (let x = r.bx - 200; x <= r.bx + 200; x += 40) { const z = r.z(x), ry = -Math.atan((r.z(x + 1) - r.z(x - 1)) / 2); box(2.5, 14, 9, x, roadY(r, x) - 7.6, z, concMat, ry); }
  }
  // city bridge: deck, piers, two pylons with stays
  box(470, 1.2, 15, RX0, DECK - 0.62, ZC, roadMat).material = new THREE.MeshLambertMaterial({ color: col('#3d3d3f') });
  for (const s of [-1, 1]) { box(470, 1.1, 0.4, RX0, DECK + 0.5, ZC + s * 7.4); for (const px of [-70, 70]) { box(2.2, 46, 2.2, RX0 + px, 17, ZC + s * 8.4); for (let k = 1; k <= 5; k++) for (const e of [-1, 1]) { const L = Math.hypot(k * 12, 34 - k * 3), m = box(L, 0.22, 0.22, RX0 + px + e * k * 6, DECK + (34 - k * 3) / 2 + 1, ZC + s * 8.4); m.rotation.z = -e * Math.atan2(34 - k * 3, k * 12); } } }
  for (let x = RX0 - 200; x <= RX0 + 200; x += 50) box(3, 12, 11, x, DECK - 7, ZC);
  box(44, 2.2, 15.5, RX0, DECK + 34.5 - 17, ZC).visible = false;
  // street-grid overlay draped on the flattened city ground
  const T0 = 512, k = T0 / BL, cityTex = tx(T0, T0, g => {
    g.fillStyle = '#8f8a7c'; g.fillRect(0, 0, T0, T0); speck(g, T0, T0, 9000, 0.05);
    for (let i = 0; i < 26; i++) { g.fillStyle = ['rgba(70,96,48,.55)', 'rgba(120,104,84,.5)', 'rgba(60,60,62,.45)'][i % 3]; const s = 20 + Math.random() * 70; g.fillRect(SW * k + 10 + Math.random() * (T0 - SW * k - s - 20), SW * k + 10 + Math.random() * (T0 - SW * k - s - 20), s, s * (0.5 + Math.random())); }
    g.fillStyle = '#b9b5a8'; g.fillRect(0, 0, T0, SW * k); g.fillRect(0, 0, SW * k, T0); g.fillRect(0, T0 - 6, T0, 6); g.fillRect(T0 - 6, 0, 6, T0);
    g.fillStyle = '#404042'; g.fillRect(0, 12, T0, SW * k - 18); g.fillRect(12, 0, SW * k - 18, T0); speck(g, T0, SW * k, 1500, 0.05);
    g.fillStyle = '#d9b528'; for (let p = SW * k + 14; p < T0 - 20; p += 40) { g.fillRect(p, SW * k / 2 + 1.5, 22, 3); g.fillRect(SW * k / 2 + 1.5, p, 3, 22); }
    g.fillStyle = '#d8d4c4'; for (let q = 16; q < SW * k - 10; q += 9) { g.fillRect(SW * k + 4, q, 14, 5); g.fillRect(q, SW * k + 4, 5, 14); g.fillRect(T0 - 26, q, 14, 5); g.fillRect(q, T0 - 26, 5, 14); }
  });
  let xa = 1e9, xb = -1e9; for (let z = ZC - 720; z <= ZC + 720; z += 40) { xa = Math.min(xa, riverX(z)); xb = Math.max(xb, riverX(z)); } xa -= 1100; xb += 1100;
  {
    const nx = Math.ceil((xb - xa) / 20), nz = 72, pos = [], cs = [], uv = [], idx = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = xa + i * 20, z = ZC - 720 + j * 20, g = groundH(x, z); pos.push(x, g + 0.3, z); uv.push(x / BL, z / BL); cs.push(1, 1, 1, sstep(0.45, 0.85, cityM(x, z)) * sstep(2.6, 3.6, g)); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 4)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: cityTex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = true; m.renderOrder = 1; scene.add(m);
  }
  // buildings: instanced boxes, facade UVs come from world size so windows stay the same size on every building
  const winTex = tx(256, 256, g => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256); speck(g, 256, 256, 1500, 0.04);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const l = Math.random(); g.fillStyle = l > 0.85 ? '#d8c890' : `rgb(${40 + l * 50 | 0},${55 + l * 60 | 0},${70 + l * 70 | 0})`; g.fillRect(c * 64 + 12, r * 64 + 14, 40, 34); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(c * 64 + 12, r * 64 + 14, 40, 5); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(c * 64 + 8, r * 64 + 50, 48, 4); }
  });
  const bMat = new THREE.MeshLambertMaterial({ map: winTex, envMap: envTex, reflectivity: 0.22, combine: THREE.MixOperation });
  bMat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
    { vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vec3 q = position * sc;
      vMapUv = abs(normal.y) > 0.5 ? vec2(0.01) : vec2((abs(normal.x) > 0.5 ? q.z : q.x) / 13.0 + 0.5 * sc.x, (q.y + 0.5 * sc.y) / 12.8 + 0.02); }`);
    s.uniforms.uNight = nightU; s.fragmentShader = 'uniform float uNight;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    { vec2 wc=floor(vMapUv*4.); float lit=step(.52,fract(sin(dot(wc,vec2(12.9898,78.233)))*43758.5453)); vec3 tx0=texture2D(map,vMapUv).rgb;
      totalEmissiveRadiance+=uNight*lit*(1.-smoothstep(.3,.62,tx0.g))*step(.02,vMapUv.x+vMapUv.y-.02)*vec3(2.6,1.9,.9)*(.6+.8*fract(wc.x*.37+wc.y*.71)); }`); };
  nightHooks.push(n => { bMat.reflectivity = 0.22 * (1 - 0.92 * n); });
  const lots = []; const paints = ['#e8dcc0', '#d9a58a', '#8fb8b0', '#d6b96a', '#f0ece2', '#a9c2d8', '#c98a6a', '#b8b0a0'].map(col), glass = ['#9aa7b4', '#b5b8bc', '#8a98a8', '#c9c2b2', '#7f8c99'].map(col), roofs = ['#9a4a2c', '#7a7f86', '#a8603a', '#5f6468'].map(col);
  for (let i = Math.floor(xa / BL); i <= Math.ceil(xb / BL); i++) for (let j = Math.floor((ZC - 720) / BL); j <= Math.ceil((ZC + 720) / BL); j++) for (let l = 0; l < 4; l++) {
    const x = i * BL + (l & 1 ? 63.5 : 30.5), z = j * BL + (l & 2 ? 63.5 : 30.5), m = cityM(x, z), h1 = hash2(i * 4 + l, j), h2 = hash2(i - 31.7, j * 4 + l), h3 = hash2(i * 4 + l + 9.1, j + 77.7);
    if (m < 0.55 || h1 > m * 1.25 - 0.2 || groundH(x, z) < 3.7 || groundH(x + 14, z) < 3.6 || groundH(x - 14, z) < 3.6) continue;
    const dt = Math.exp(-((x - DTX) ** 2 + (z - ZC) ** 2) / (330 * 330)), h = 4.5 + h2 * 7 + dt * (16 + h3 * h3 * 115) * (h1 < 0.75 ? 1 : 0.3);
    const b = { x: x + (h2 - .5) * 3, z: z + (h3 - .5) * 3, w: 20 + h3 * 9, d: 20 + h1 * 9, h, g: groundH(x, z), c: h > 22 ? glass[Math.floor(h2 * 5)] : paints[Math.floor(h2 * 8)], roof: h < 11 ? roofs[Math.floor(h3 * 4)] : null };
    BLD.set(bkey(i, j, l), b); lots.push(b);
  }
  const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bMat, lots.length), rm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.74, 1, 4).rotateY(Math.PI / 4), new THREE.MeshLambertMaterial(), lots.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), p = new V3(); let rn = 0;
  lots.forEach((b, n) => { M.compose(p.set(b.x, b.g + b.h / 2 - 0.5, b.z), q, s.set(b.w, b.h + 1, b.d)); bm.setMatrixAt(n, M); bm.setColorAt(n, b.c); if (b.roof) { M.compose(p.set(b.x, b.g + b.h + 1.6, b.z), q, s.set(b.w + 1.5, 3.2, b.d + 1.5)); rm.setMatrixAt(rn, M); rm.setColorAt(rn++, b.roof); } });
  rm.count = rn; for (const m of [bm, rm]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  // traffic
  const carCols = ['#c8c8c8', '#f2f2f0', '#2a2c30', '#a82a22', '#2a4a8a', '#d8b020', '#6a7078'].map(col), NC = 46;
  var carMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(4.3, 1.5, 1.9), new THREE.MeshLambertMaterial(), NC); carMesh.frustumCulled = false; carMesh.castShadow = true; scene.add(carMesh);
  for (let n = 0; n < NC; n++) { const r = ROADS[n % 3 ? 1 : 0]; cars.push({ r, x: r.x0 + Math.random() * (r.x1 - r.x0), dir: n % 2 ? 1 : -1, v: 13 + Math.random() * 9, long: Math.random() < 0.15 }); carMesh.setColorAt(n, carCols[n % 7]); }
}
const carM = new THREE.Matrix4(), carQ = new THREE.Quaternion(), carS = new V3(), carP = new V3(), YUP = new V3(0, 1, 0);
function updateCars(dt) {
  cars.forEach((c, n) => {
    const r = c.r, dz = (r.z(c.x + 1) - r.z(c.x - 1)) / 2, l = Math.hypot(1, dz); c.x += c.dir * c.v * dt / l; if (c.x > r.x1) c.x = r.x0; if (c.x < r.x0) c.x = r.x1;
    carQ.setFromAxisAngle(YUP, -Math.atan(dz)); carM.compose(carP.set(c.x + dz / l * 2.6 * c.dir, roadY(r, c.x) + 0.95, r.z(c.x) - 2.6 * c.dir / l), carQ, carS.set(c.long ? 2.2 : 1, c.long ? 1.7 : 1, 1.15)); carMesh.setMatrixAt(n, carM);
  });
  carMesh.instanceMatrix.needsUpdate = true;
}

// mist
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  var mistMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), opacity: 0.16, depthWrite: false, color: col('#fff4e0'), fog: false });
  for (let i = 0; i < 150; i++) {
    const z = -5600 + i * 75 + hash2(i, 3) * 60, sp = new THREE.Sprite(mistMat), s = 220 + hash2(i, 9) * 320;
    const x = riverX(z) + (hash2(i, 1) - .5) * (i % 3 ? 500 : 1800);
    sp.position.set(x, Math.max(groundH(x, z), 0) + 18 + hash2(i, 5) * 40, z); sp.scale.set(s, s * 0.32, 1); scene.add(sp);
  }
}

// ---------- birds ----------
// lofted bodies, hooked beaks and wings/tails built from individual overlapping feathers
const featherTex = (() => {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const g = cv.getContext('2d');
  const shape = () => { g.beginPath(); g.moveTo(32, 254); g.bezierCurveTo(4, 225, 1, 70, 12, 22); g.quadraticCurveTo(32, -8, 52, 22); g.bezierCurveTo(63, 70, 60, 225, 32, 254); g.closePath(); };
  shape(); g.fillStyle = '#d8d8d8'; g.fill(); g.save(); shape(); g.clip();
  const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(0,0,0,.45)'); gr.addColorStop(0.35, 'rgba(255,255,255,.25)'); gr.addColorStop(0.5, 'rgba(255,255,255,.4)'); gr.addColorStop(0.65, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  g.lineWidth = 0.7; for (let y = -20; y < 270; y += 2.2) { g.strokeStyle = `rgba(0,0,0,${0.1 + 0.18 * Math.random()})`; g.beginPath(); g.moveTo(32, y + 16); g.lineTo(0, y - 6); g.moveTo(32, y + 16); g.lineTo(64, y - 6); g.stroke(); }
  const tg = g.createLinearGradient(0, 0, 0, 256); tg.addColorStop(0, 'rgba(0,0,0,.4)'); tg.addColorStop(0.2, 'rgba(0,0,0,0)'); g.fillStyle = tg; g.fillRect(0, 0, 64, 256);
  g.strokeStyle = 'rgba(40,36,30,.8)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(32, 256); g.lineTo(32, 10); g.stroke(); g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
const plumeTex = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 256, 256);
  for (let r = 17; r >= -1; r--) for (let c = -1; c < 9; c++) {
    const x = c * 32 + (r % 2) * 16 + (Math.random() - .5) * 6, y = r * 16 + (Math.random() - .5) * 4, l = 185 + Math.random() * 60 | 0;
    g.fillStyle = `rgb(${l},${l},${l})`; g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 17, y - 12); g.quadraticCurveTo(x - 18, y + 16, x, y + 20); g.quadraticCurveTo(x + 18, y + 16, x + 17, y - 12); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.12)'; g.beginPath(); g.moveTo(x, y - 10); g.lineTo(x, y + 19); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
const birdMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, map: plumeTex });
const featherMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0, map: featherTex, alphaTest: 0.5 });
const hardMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0 });
function paint(g, fn) { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = fn(p.getX(i), p.getY(i), p.getZ(i)); c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
function ell(par, r, p, fn, rx = 0, mat = hardMat) { const m = new THREE.Mesh(paint(new THREE.SphereGeometry(1, 14, 10), typeof fn === 'function' ? fn : () => fn), mat); m.scale.set(...r); m.position.set(...p); m.rotation.x = rx; par.add(m); return m; }
// smooth tube through stations [z, y, rx, ry]; colour from fn(angle-sin (side), angle-cos (up), t along)
function loft(par, st, fn, mat = birdMat, rings = 26, seg = 16) {
  const pos = [], cs = [], uv = [], idx = [], n = st.length - 1, cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  for (let i = 0; i <= rings; i++) {
    const f = i / rings * n, k = Math.min(Math.floor(f), n - 1), t = f - k, S = j => st[clamp(k + j, 0, n)], v = c => cr(S(-1)[c], S(0)[c], S(1)[c], S(2)[c], t);
    const z = v(0), y = v(1), rx = Math.max(v(2), 0.0005), ry = Math.max(v(3), 0.0005);
    for (let j = 0; j <= seg; j++) { const a = j / seg * 6.2832, sx = Math.sin(a), cy = Math.cos(a), c = fn(sx, cy, i / rings); pos.push(sx * rx, y + cy * ry, z); cs.push(c.r, c.g, c.b); uv.push(j / seg * 7, i / rings * 11); }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const m = new THREE.Mesh(meshOf(pos, cs, uv, idx), mat); par.add(m); return m;
}
// one feather: a cambered strip from base along dir (in the xz plane), coloured along its length
function feather(o, bx, by, bz, ang, L, W, droop, colFn) {
  const dx = Math.sin(ang), dz = Math.cos(ang), b = o.pos.length / 3, N = 4;
  for (let k = 0; k <= N; k++) { const t = k / N, c = colFn(t), cx = bx + dx * L * t, cz = bz + dz * L * t, y = by - droop * L * t * t; o.pos.push(cx - dz * W / 2, y - 0.012 * W, cz + dx * W / 2, cx, y + 0.1 * W, cz, cx + dz * W / 2, y - 0.012 * W, cz - dx * W / 2); for (let q = 0; q < 3; q++) { o.cs.push(c.r, c.g, c.b); o.uv.push(q / 2, 1 - t); } }
  for (let k = 0; k < N; k++) for (let q = 0; q < 2; q++) { const a = b + k * 3 + q; o.idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
}
const chordAt = (w, u) => w.C * (1 - 0.5 * u * u) * Math.sqrt(Math.max(0, 1 - Math.pow(u, 7))) + 0.03 * w.C, leAt = (w, u) => -0.32 * w.C + w.sweep * w.S * u * u;
function wingGeo(u0, u1, w) {   // the arm: a thin cambered surface under the coverts
  const nu = 9, nv = 4, pos = [], cs = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) {
    const u = u0 + (u1 - u0) * i / nu, chord = chordAt(w, u) * 0.5, le = leAt(w, u);
    for (let j = 0; j <= nv; j++) { const v = j / nv, k = w.col(u, v * 0.5); pos.push((u - u0) * w.S, 0.1 * w.C * Math.sin(Math.PI * v * 0.6) * (1 - u * .7) - 0.006, le + v * chord); cs.push(k.r, k.g, k.b); uv.push(u * 4, v * 2); }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  return meshOf(pos, cs, uv, idx);
}
function wingFeathers(u0, u1, w) {
  const o = { pos: [], cs: [], uv: [], idx: [] }, n = Math.max(3, Math.round((u1 - u0) * 22)), fin = w.fingers > 0;
  // rows: [chord fraction of base, length as chord fraction, height, colour v range] -- flight feathers, greater coverts, median coverts
  for (const [r, cb, cl, y, v0, v1] of [[0, 0.3, 0.74, 0, 0.3, 1], [1, 0.1, 0.46, 0.007, 0.12, 0.56], [2, -0.02, 0.3, 0.013, 0, 0.3]]) for (let i = 0; i < n; i++) {
    const u = u0 + (i + (r === 1 ? 0.1 : 0.5)) / n * (u1 - u0), ch = chordAt(w, Math.min(u, 0.9)), tipF = Math.pow(u, 3.2);
    const ang = 0.05 + (r === 0 ? 1.32 : 0.9) * tipF + (r === 0 && fin ? 0.12 * sstep(0.75, 1, u) * Math.sin(i * 2.4) : 0), L = cl * (r === 0 ? w.C * (1.03 - 0.22 * u) : ch);
    const W = w.S / 22 * (r === 0 ? (fin && u > 0.78 ? 1.25 : 2.3) : 2.6);
    feather(o, (u - u0) * w.S, y + 0.06 * w.C * (1 - u * .7) * (r ? 0.9 : 0.6) - 0.0015 * i, leAt(w, u) + cb * ch, ang, L, W, r === 0 ? 0.07 : 0.03, t => { const k = w.col(u, v0 + (v1 - v0) * t); return r === 0 && w.under ? k : k; });
  }
  return meshOf(o.pos, o.cs, o.uv, o.idx);
}
function tailGeo(t) {
  const o = { pos: [], cs: [], uv: [], idx: [] }, n = t.n || 10, spread = Math.atan2((t.w1 - t.w0) / 2 + 0.02, t.L) + 0.03;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n * 2 - 1, L = t.L * (1 - t.fork * (1 - Math.abs(s))) * (t.grad ? 1 - t.grad * Math.abs(s) : 1);
    feather(o, s * t.w0 / 2, -0.004 * Math.abs(i - n / 2 + .5), 0, s * spread, L, Math.max(t.w0, t.w1) / n * 2.1 + 0.012, 0.03, tt => t.col(s, tt * L / t.L));
  }
  return meshOf(o.pos, o.cs, o.uv, o.idx);
}
const K = { red: col('#c8101a'), yel: col('#f2c010'), blue: col('#1440b8'), dblue: col('#0b2470'), grn: col('#2f8a2a'), ivory: col('#e9dfc6'), blk: col('#101010'), wht: col('#f1eee6'),
  br: col('#553a24'), dbr: col('#2c1d12'), tan: col('#9b7a54'), grey: col('#8a8072'), horn: col('#eeb022'), cream: col('#e6d59c'), gold: col('#f0ae12'), teal: col('#1690c0'), cob: col('#1a3fc4'), iris: col('#e8dc9a') };
const mix = (a, b, t) => a.clone().lerp(b, clamp(t, 0, 1));
function eyes(g, x, y, z, r, iris) { for (const s of [-1, 1]) { ell(g, [r, r, r], [s * x, y, z], iris); ell(g, [r * 0.62, r * 0.62, r * 0.62], [s * (x + r * 0.55), y, z - r * 0.1], K.blk); } }
function macawSpec(name, body, belly, w1, w2, w3, tailA, tailB) {
  return {
    name, kind: 'macaw', scale: 2.0, speed: 20, LD: 8, flap: { f: 3.6, amp: 0.8, pat: () => 1 },
    wing: { S: 0.56, C: 0.31, sweep: 0.22, joint: 0.45, fingers: 0, col: (u, v) => v < 0.3 - u * 0.12 ? w1 : v < 0.5 - u * 0.3 ? mix(w2, K.grn, sstep(0.42, 0.52, v + u * 0.3) * (w2 === K.yel ? 0.7 : 0)) : mix(w3, K.dblue, u * 0.5 + v * 0.35) },
    tail: { L: 0.78, w0: 0.1, w1: 0.05, fork: 0, grad: 0.72, n: 8, col: (s, t) => mix(mix(tailA, tailB, Math.abs(s) * 1.3 - 0.2), tailB, t * 1.8 - 0.9) },
    build(g) {
      // crown -> nape -> back -> rump; white bare face patch on the sides of the head
      loft(g, [[-0.375, 0.035, 0.012, 0.012], [-0.36, 0.045, 0.052, 0.058], [-0.31, 0.055, 0.074, 0.08], [-0.25, 0.045, 0.074, 0.076], [-0.19, 0.022, 0.07, 0.07], [-0.1, 0.004, 0.092, 0.092], [0.02, 0, 0.1, 0.098], [0.14, 0.004, 0.08, 0.072], [0.24, 0.012, 0.045, 0.035], [0.3, 0.014, 0.02, 0.012]],
        (sx, cy, t) => t < 0.21 && t > 0.045 && Math.abs(sx) > 0.5 && cy < 0.62 && cy > -0.72 ? mix(K.wht, K.ivory, Math.abs(Math.sin(t * 190 + cy * 9)) * 0.5) : mix(belly, body, cy * 1.5 + 0.9));
      // upper mandible: strongly hooked, pale; lower: small and black
      loft(g, [[-0.345, 0.062, 0.03, 0.03], [-0.385, 0.064, 0.03, 0.034], [-0.425, 0.04, 0.022, 0.028], [-0.44, 0.0, 0.012, 0.018], [-0.432, -0.035, 0.003, 0.005]], (sx, cy, t) => mix(K.ivory, K.blk, sstep(0.82, 1, t) + (cy < -0.6 ? 0.25 : 0)), hardMat, 14, 10);
      loft(g, [[-0.34, 0.0, 0.027, 0.02], [-0.385, -0.006, 0.022, 0.02], [-0.41, 0.0, 0.01, 0.012]], () => K.blk, hardMat, 8, 10);
      eyes(g, 0.071, 0.068, -0.322, 0.012, K.iris);
    }
  };
}
const SPECIES = {
  macaw: macawSpec('Scarlet Macaw', K.red, K.red, K.red, K.yel, K.blue, K.red, K.blue),
  bluegold: macawSpec('Blue-and-yellow Macaw', K.teal, K.gold, K.teal, K.teal, K.blue, K.teal, K.blue),
  hyacinth: Object.assign(macawSpec('Hyacinth Macaw', K.cob, K.cob, K.cob, K.cob, K.dblue, K.cob, K.dblue), { scale: 2.3, hy: 1 }),
  green: Object.assign(macawSpec('Military Macaw', K.grn, K.grn, K.grn, K.grn, K.teal, K.red, K.teal), { hy: 2 }),
  spix: Object.assign(macawSpec("Spix's Macaw", K.teal, K.teal, K.teal, K.teal, K.blue, K.teal, K.blue), { scale: 1.35, hy: 3 }),
  kite: {
    name: 'Black Kite', kind: 'kite', scale: 2.2, speed: 16, LD: 14, flap: { f: 2.5, amp: 0.5, pat: t => sstep(0.7, 0.9, Math.sin(t * 0.45)) },
    wing: { S: 0.8, C: 0.25, sweep: 0.1, joint: 0.42, fingers: 5, col: (u, v) => { const band = Math.exp(-Math.pow((v - 0.22 - u * 0.15) * 6, 2)); return mix(mix(K.br, K.dbr, v * 0.8 + u * 0.5), K.tan, band * 0.8 * (1 - u * .5)); } },
    tail: { L: 0.36, w0: 0.08, w1: 0.26, fork: 0.22, n: 12, col: (s, t) => mix(K.br, K.dbr, (Math.sin(t * 30) > 0.3 ? 0.45 : 0) + t * 0.3) },
    build(g) {
      loft(g, [[-0.345, 0.03, 0.01, 0.01], [-0.33, 0.034, 0.04, 0.042], [-0.285, 0.036, 0.058, 0.058], [-0.22, 0.022, 0.056, 0.054], [-0.1, 0.004, 0.084, 0.08], [0.02, 0, 0.09, 0.084], [0.14, 0.004, 0.07, 0.06], [0.25, 0.01, 0.036, 0.026], [0.29, 0.012, 0.016, 0.01]],
        (sx, cy, t) => mix(mix(K.tan, K.br, cy * 1.2 + 0.8), K.grey, (1 - sstep(0.1, 0.3, t)) * 0.75 + 0.18 * Math.sin(sx * 40 + t * 300)));
      loft(g, [[-0.325, 0.03, 0.02, 0.02], [-0.352, 0.03, 0.017, 0.019], [-0.374, 0.016, 0.01, 0.014], [-0.378, -0.006, 0.002, 0.004]], (sx, cy, t) => t < 0.4 ? K.yel : K.blk, hardMat, 12, 10);
      eyes(g, 0.043, 0.048, -0.305, 0.0095, col('#6b4a1e'));
    }
  },
  hornbill: {
    name: 'Great Hornbill', kind: 'hornbill', scale: 2.2, speed: 18, LD: 9, flap: { f: 2.7, amp: 0.75, pat: t => sstep(-0.3, 0.1, Math.sin(t * 1.5)) },
    wing: { S: 0.74, C: 0.36, sweep: 0.06, joint: 0.45, fingers: 5, col: (u, v) => v > 0.9 ? K.wht : Math.abs(v - 0.5) < 0.07 ? K.cream : K.blk },
    tail: { L: 0.5, w0: 0.12, w1: 0.28, fork: -0.1, n: 10, col: (s, t) => t > 0.5 && t < 0.75 ? K.blk : K.wht },
    build(g) {
      loft(g, [[-0.53, 0.09, 0.012, 0.012], [-0.51, 0.095, 0.05, 0.056], [-0.45, 0.095, 0.07, 0.074], [-0.38, 0.07, 0.058, 0.06], [-0.28, 0.035, 0.066, 0.066], [-0.12, 0.004, 0.11, 0.108], [0.03, 0, 0.12, 0.116], [0.18, 0.004, 0.095, 0.085], [0.3, 0.01, 0.05, 0.04], [0.36, 0.012, 0.02, 0.012]],
        (sx, cy, t) => t < 0.12 ? (cy < 0.2 || t < 0.05 ? K.blk : K.cream) : t < 0.36 ? K.cream : t > 0.8 || (cy < -0.5 && t > 0.6) ? K.wht : K.blk);
      loft(g, [[-0.49, 0.085, 0.036, 0.046], [-0.58, 0.075, 0.034, 0.046], [-0.68, 0.04, 0.026, 0.036], [-0.75, -0.005, 0.014, 0.02], [-0.785, -0.04, 0.003, 0.005]], (sx, cy, t) => mix(K.horn, col('#f6e2a0'), cy < -0.3 ? 0.6 : 0), hardMat, 16, 10);
      loft(g, [[-0.4, 0.15, 0.004, 0.004], [-0.43, 0.158, 0.046, 0.03], [-0.52, 0.162, 0.05, 0.034], [-0.6, 0.15, 0.04, 0.028], [-0.615, 0.14, 0.004, 0.004]], () => K.gold, hardMat, 12, 10);
      eyes(g, 0.058, 0.105, -0.475, 0.0115, col('#b01010'));
    }
  }
};
// ---------- scanned macaw: "Scarlet Macaw in Flight" by s8819296 (Sketchfab, CC BY 4.0), reduced and re-posed offline; wings bend in the vertex shader ----------
const FOLDX = +(Q.get('foldx') || 0.25);
const scan = { ready: false, geos: [], tex: null, birds: [] };
const WING_GLSL = `attribute float aW; uniform vec4 uWing;
vec3 wingT(vec3 v, vec3 p, float isPos) {
  float w = abs(aW), sg = sign(aW); if (w < 0.001) return v;
  vec3 piv = vec3(sg * 0.055, 0.03, -0.1) * isPos, q = v - piv; float f = uWing.z;
  if (isPos > 0.5) q.x *= 1.0 - 0.25 * f * w;
  float ay = -sg * f * 1.38 * w, c = cos(ay), s = sin(ay); q.xz = vec2(c * q.x + s * q.z, -s * q.x + c * q.z);
  float ax = f * uWing.w * w; c = cos(ax); s = sin(ax); q.yz = vec2(c * q.y - s * q.z, s * q.y + c * q.z);
  float az = sg * w * (uWing.x + uWing.y * smoothstep(0.2, 0.55, abs(p.x))); c = cos(az); s = sin(az); q.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  return q + piv;
}
`;
function scanMat(lod, hy) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: THREE.DoubleSide, map: lod ? null : scan.tex, vertexColors: !!lod }), u = { value: new THREE.Vector4() }, uh = { value: hy || 0 };
  m.userData.u = u;
  m.onBeforeCompile = s => { s.uniforms.uWing = u; s.uniforms.uHy = uh; s.vertexShader = WING_GLSL + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = wingT(objectNormal, position, 0.0);').replace('#include <begin_vertex>', 'vec3 transformed = wingT(position, position, 1.0);'); s.fragmentShader = 'uniform float uHy;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  if (uHy > 0.5) {   // recolour the scanned scarlet plumage for other macaws: 1 hyacinth, 2 military, 3 Spix's
    vec3 c0 = diffuseColor.rgb; float mx = max(c0.r, max(c0.g, c0.b)), mn = min(c0.r, min(c0.g, c0.b)), sat = (mx - mn) / max(mx, 0.001);
    float pale = smoothstep(0.42, 0.18, sat) * smoothstep(0.35, 0.6, mx), l = dot(c0, vec3(0.45, 0.4, 0.15)), blue = smoothstep(-0.02, 0.08, c0.b - c0.r);
    if (uHy < 1.5) diffuseColor.rgb = mix(vec3(0.016, 0.07, 0.48) * (0.55 + 1.3 * l), vec3(0.9, 0.62, 0.05), pale);
    else if (uHy < 2.5) diffuseColor.rgb = mix(mix(vec3(0.1, 0.36, 0.05) * (0.5 + 1.6 * l), c0 * vec3(0.5, 1.0, 1.1), blue), vec3(0.85, 0.8, 0.75), pale);
    else diffuseColor.rgb = mix(vec3(0.035, 0.14, 0.34) * (0.6 + 1.3 * l), vec3(0.4, 0.47, 0.52), max(pale, 0.15));
  }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.3;'); };
  return m;
}
Promise.all([fetch('assets/bird.json').then(r => r.json()), fetch('assets/bird.bin').then(r => r.arrayBuffer()), new THREE.TextureLoader().loadAsync('assets/macaw.jpg')]).then(([man, buf, tex]) => {
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4; scan.tex = tex;
  for (const L of man.lods) {
    const dv = new DataView(buf), n = L.n, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), cs = new Float32Array(n * 3), aw = new Float32Array(n);
    for (let i = 0, o = L.vo; i < n; i++, o += L.stride) {
      for (let k = 0; k < 3; k++) { pos[i * 3 + k] = dv.getInt16(o + k * 2, true) / 32767 * man.scale; nor[i * 3 + k] = dv.getInt8(o + 8 + k) / 127; cs[i * 3 + k] = dv.getUint8(o + 16 + k) / 255; }
      aw[i] = dv.getInt16(o + 6, true) / 32767; uv[i * 2] = dv.getUint16(o + 12, true) / 65535; uv[i * 2 + 1] = dv.getUint16(o + 14, true) / 65535;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); g.setAttribute('aW', new THREE.BufferAttribute(aw, 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(L.io, L.io + L.ni * 4)), 1)); g.boundingSphere = new THREE.Sphere(new V3(), 1.2); scan.geos.push(g);
  }
  scan.ready = true; for (const b of scan.birds) if (b.group.parent) b.useScan();
}).catch(e => console.warn('scanned macaw failed to load', e));
function makeBird(spec, hi) {
  const group = new THREE.Group(), inner = new THREE.Group(); group.add(inner); group.rotation.order = 'YXZ'; inner.scale.setScalar(spec.scale);
  spec.build(inner);
  const w = spec.wing, wings = [];
  for (const side of [1, -1]) {
    const root = new THREE.Group(); root.scale.x = side; root.position.set(side * 0.07, 0.04, -0.08); inner.add(root);
    const a = new THREE.Group(); root.add(a); a.add(new THREE.Mesh(spec._wi || (spec._wi = wingGeo(0, w.joint, w)), birdMat)); a.add(new THREE.Mesh(spec._wfi || (spec._wfi = wingFeathers(0, w.joint, w)), featherMat));
    const b = new THREE.Group(); b.position.x = w.joint * w.S; a.add(b); b.add(new THREE.Mesh(spec._wo || (spec._wo = wingGeo(w.joint, 1, w)), birdMat)); b.add(new THREE.Mesh(spec._wfo || (spec._wfo = wingFeathers(w.joint, 1, w)), featherMat));
    wings.push({ a, b });
  }
  const tail = new THREE.Mesh(spec._t || (spec._t = tailGeo(spec.tail)), featherMat); tail.position.set(0, 0.012, spec.kind === 'macaw' ? 0.2 : 0.22); inner.add(tail);
  const legs = new THREE.Group(); legs.position.set(0, -0.07, 0.03); inner.add(legs);
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(spec._lg || (spec._lg = paint(new THREE.CylinderGeometry(0.012, 0.014, 0.07, 6).translate(0, -0.085, 0), () => K.grey)), hardMat); l.position.x = s * 0.04; legs.add(l);
    const f = new THREE.Mesh(spec._ft || (spec._ft = paint(new THREE.BoxGeometry(0.035, 0.014, 0.075).translate(0, -0.12, -0.005), () => K.dbr)), hardMat); f.position.x = s * 0.04; legs.add(f);
  }
  inner.traverse(o => { if (o.isMesh) o.castShadow = true; });
  let ph = Math.random() * 6, act = 1, tk = 0, lg = 0;
  let sm = null;
  const bird = { group, spec, flapped: false, act: 1,
    useScan() { if (sm) return; for (const c of inner.children) c.visible = false; sm = new THREE.Mesh(scan.geos[hi ? 0 : 1], scanMat(hi ? 0 : 1, spec.hy)); sm.position.y = -0.05; sm.castShadow = true; sm.frustumCulled = false; inner.add(sm); },
    update(dt, actT, fold = 0, tuck = 0, legAmt = 0, bodyPitch = 0) {
      act += (actT - act) * Math.min(1, dt * 4); tk += (tuck - tk) * Math.min(1, dt * 3); lg += (legAmt - lg) * Math.min(1, dt * 5);
      const p0 = ph; ph += dt * spec.flap.f * 6.283 * (0.55 + 0.6 * act);
      this.flapped = Math.floor(p0 / 6.283 + 0.25) !== Math.floor(ph / 6.283 + 0.25) && act > 0.4; this.act = act;
      const u = 1 - tk, amp = spec.flap.amp * Math.min(act, 1.25) * u, s = Math.sin(ph), s2 = Math.sin(ph - 1.1);
      for (const w of wings) {
        w.a.rotation.z = (0.1 + s * amp - fold * 0.2) * u - 0.3 * tk; w.a.rotation.y = -fold * 0.3 * u - 1.3 * tk;
        w.b.rotation.z = (s2 * amp * 0.95 - 0.12 * (1 - Math.min(act, 1)) - fold * 0.5) * u; w.b.rotation.y = -(Math.max(0, -Math.cos(ph)) * amp * 0.5 + fold * 0.9) * u - 0.3 * tk;
      }
      if (sm) { const F = clamp(tk + fold * 0.25, 0, 1); sm.material.userData.u.value.set((0.1 + s * amp * 0.85) * (1 - F) - 0.1 * F, (s2 * amp * 0.55 - 0.1 * (1 - Math.min(act, 1))) * (1 - F), F, FOLDX); sm.rotation.x = F * 0.55; sm.position.z = F * 0.08; inner.position.y = -s * 0.03 * amp; return; }
      inner.position.y = -s * 0.03 * amp; tail.rotation.x = -0.05 + s * 0.05 * amp - 0.25 * tk;
      legs.visible = lg > 0.04; legs.scale.setScalar(Math.max(lg, 0.05)); legs.rotation.x = -bodyPitch;
    } };
  if ((spec === SPECIES.macaw || spec.hy) && !Q.get('noscan')) { scan.birds.push(bird); if (scan.ready) bird.useScan(); }
  return bird;
}

// ---------- landing ----------
function startLand(e, spot, perch) {
  const d = spot.distanceTo(e.pos), sp = Math.max(e.vel.length(), 6), Tf = clamp(1.9 * d / sp, 1.4, 3.8);
  let fx = -perch.dir.z, fz = perch.dir.x; const fl2 = Math.hypot(fx, fz); fx /= fl2; fz /= fl2;
  if (fx * (spot.x - e.pos.x) + fz * (spot.z - e.pos.z) < 0) { fx = -fx; fz = -fz; }
  e.land = { p0: e.pos.clone(), m0: e.vel.clone().multiplyScalar(Tf), p1: spot.clone(), m1: new V3(fx * 2.5, 5.5, fz * 2.5), s: 0, Tf, yaw1: Math.atan2(-fx, -fz), pitch0: e.pitch || 0 };
}
function stepLand(e, dt) {
  const L = e.land; L.s = Math.min(1, L.s + dt / L.Tf); const s = L.s, s2 = s * s, s3 = s2 * s, px = e.pos.x, py = e.pos.y, pz = e.pos.z;
  const a = 2 * s3 - 3 * s2 + 1, b = s3 - 2 * s2 + s, c = -2 * s3 + 3 * s2, d = s3 - s2;
  e.pos.set(a * L.p0.x + b * L.m0.x + c * L.p1.x + d * L.m1.x, a * L.p0.y + b * L.m0.y + c * L.p1.y + d * L.m1.y, a * L.p0.z + b * L.m0.z + c * L.p1.z + d * L.m1.z);
  if (dt > 0) e.vel.set((e.pos.x - px) / dt, (e.pos.y - py) / dt, (e.pos.z - pz) / dt);
  const yt = s < 0.8 && Math.hypot(e.vel.x, e.vel.z) > 1 ? Math.atan2(-e.vel.x, -e.vel.z) : L.yaw1;
  e.yaw += wrap(yt - e.yaw) * Math.min(1, dt * 5);
  e.pitch = L.pitch0 * (1 - sstep(0, 0.35, s)) + 0.95 * sstep(0.35, 0.85, s) - 0.35 * sstep(0.9, 1, s);
  e.roll *= 1 - Math.min(1, dt * 4);
  return s >= 1;
}

// ---------- player ----------
const P = { pos: new V3(riverX(0), 30, 0), yaw: 0, pitch: 0, roll: 0, speed: 20, fwd: new V3(0, 0, -1), vel: new V3(0, 0, -20), mode: 'fly', cmd: 0, eff: 1, th: 0, perch: null, land: null, grace: 0, nextPerch: 50, perchT: 0, autoPerch: false, landT: 0 };
let player, speciesKey = 'macaw';
function setSpecies(k) {
  if (player) scene.remove(player.group);
  speciesKey = k; player = makeBird(SPECIES[k], true); scene.add(player.group);
  document.querySelectorAll('[data-bird]').forEach(b => b.classList.toggle('on', b.dataset.bird === k));
  document.getElementById('call').textContent = k === 'kite' ? 'Cry (scatters parrots)' : 'Call the flock';
  if (k === 'kite') { let n = 0; npcs.forEach(b => { if (b.state === 'follow') { b.state = 'flee'; b.timer = 9; n++; } }); if (n) { toast('A raptor! Your flock scatters.'); alarm(); } }
}
const keys = {}; let lastManual = -99, auto = true, drag = null, dragIn = [0, 0], tripOn = false, trip = 0, T = 0;

// ---------- other parrots ----------
const npcs = [], anchors = [];
const fl = new V3(), rt = new V3(), tmp = new V3(), tmp2 = new V3();
function placeAnchor(a, ahead) {
  const ang = P.yaw + (ahead ? (Math.random() - .5) * 1.4 : Math.random() * 6.28), r = ahead ? 500 + Math.random() * 300 : 120 + Math.random() * 500;
  a.pos.set(P.pos.x - Math.sin(ang) * r, 0, P.pos.z - Math.cos(ang) * r); a.pos.y = floorAt(a.pos.x, a.pos.z) + 15; a.yaw = Math.random() * 6.28; a.seed = Math.random() * 100;
}
for (let i = 0; i < 7; i++) { const a = { pos: new V3(), yaw: 0, seed: 0, vel: new V3(), perch: null, pu: 0, pt: i < 2 ? 3 : 20 + Math.random() * 70 }; anchors.push(a); placeAnchor(a, false); }
['macaw', 'macaw', 'bluegold', 'bluegold', 'green', 'green', 'hyacinth', 'hyacinth', 'green', 'green', 'macaw', 'macaw', 'green', 'macaw'].forEach((k, i) => {
  const b = makeBird(SPECIES[k]); scene.add(b.group); const a = anchors[i >> 1];
  npcs.push({ b, a, side: i % 2 ? 1 : -1, pos: a.pos.clone().add(new V3(i % 2 * 4, 0, 0)), vel: new V3(0, 0, -15), state: 'wild', timer: 0, slot: 0, yaw: 0, roll: 0, pitch: 0, ps: 0, land: null, spot: null });
});
function reslot() { let s = 0; npcs.forEach(n => { if (n.state === 'follow') n.slot = s++; }); return s; }
function alarm() { for (let i = 0; i < 4; i++) setTimeout(() => squawk('macaw', 0.12, Math.random() * 2 - 1, 1.25), 150 + Math.random() * 900); }
function join(n) { n.state = 'follow'; setTimeout(() => squawk('macaw', 0.14, Math.random() * 1.6 - .8, 0.9 + Math.random() * .3), 400 + Math.random() * 1500); }
function callFlock() {
  squawk(SPECIES[speciesKey].kind, 0.36, 0, 1); nextScreech = T + 20 + Math.random() * 25;
  if (speciesKey === 'kite') { let n = 0; npcs.forEach(b => { if (b.pos.distanceTo(P.pos) < 450) { b.state = 'flee'; b.timer = 9; n++; } }); if (n) alarm(); toast(n ? 'The macaws scatter at the kite\u2019s whistle' : 'Your whistle fades over the canopy'); return; }
  let n = 0; npcs.forEach(b => { if (b.state === 'wild' && b.pos.distanceTo(P.pos) < 500) { join(b); n++; } });
  const tot = reslot(); toast(n ? `${n} macaw${n > 1 ? 's' : ''} answer${n > 1 ? '' : 's'} and fall in beside you` : tot ? 'Your flock calls back' : 'No answer \u2014 fly closer to the macaws');
  if (!n && tot) npcs.forEach(b => { if (b.state === 'follow' && Math.random() < .5) join(b); });
}
function releaseFlock() { let n = 0; npcs.forEach(b => { if (b.state === 'follow') { b.state = 'wild'; b.a.pos.copy(b.pos); n++; } }); if (n) toast('The flock drifts away'); }
const ZERO = new V3();
function updateNpcs(dt) {
  fl.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); rt.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  const pPerch = (P.mode === 'perched' || P.mode === 'final') ? P.perch : null;
  let nf = 0; for (const n of npcs) if (n.state === 'follow') nf++;
  for (const a of anchors) {
    const hasF = npcs.some(n => n.a === a && n.state === 'follow');
    if (a.perch) { a.pos.lerp(a.perch.pos, Math.min(1, dt)); a.vel.set(0, 0, 0); if (T > a.pu) { a.perch = null; a.pt = T + 40 + Math.random() * 70; } }
    else {
      a.yaw += (vnoise(T * 0.08 + a.seed, a.seed) - 0.5) * 0.8 * dt;
      a.vel.set(-Math.sin(a.yaw) * 15, 0, -Math.cos(a.yaw) * 15); a.pos.addScaledVector(a.vel, dt);
      a.pos.y += (floorAt(a.pos.x, a.pos.z) + 10 + 14 * vnoise(T * 0.05, a.seed) - a.pos.y) * Math.min(1, dt * 0.8);
      if (T > a.pt && !hasF) { const p = findPerch(a.pos.x, a.pos.z, a.yaw, 260, P.perch && P.perch.key); if (p) { a.perch = p; a.pu = T + 40 + Math.random() * 30; } else a.pt = T + 12; }
    }
    if (a.pos.distanceTo(P.pos) > 1000 && !hasF) { placeAnchor(a, true); a.perch = null; a.pt = T + 10 + Math.random() * 50; npcs.forEach(n => { if (n.a === a && n.state !== 'follow') { n.pos.copy(a.pos).x += n.side * 3; n.ps = 0; } }); }
  }
  for (const n of npcs) {
    const d = n.pos.distanceTo(P.pos); let want = null, wp = null;
    if (n.state === 'wild') {
      if (d < 35 && speciesKey !== 'kite' && nf < 6) { join(n); nf = reslot(); toast('A macaw swings in to fly with you'); }
      else if (d < 70 && speciesKey === 'kite') { n.state = 'flee'; n.timer = 8; squawk('macaw', 0.12, 0, 1.3); }
      else if (n.a.perch) { wp = n.a.perch; want = perchSpot(wp, n.side > 0 ? 5 : 6, 2); }
    }
    if (n.state === 'follow' && pPerch) { wp = pPerch; want = perchSpot(wp, n.slot + 1, 2); }
    if (n.ps >= 2 && (!want || want.distanceToSquared(n.spot) > 0.1)) { n.vel.set(-Math.sin(n.yaw) * 7, 5, -Math.cos(n.yaw) * 7); n.ps = 0; }
    if (n.ps >= 2) {
      if (n.ps === 2) { if (stepLand(n, dt)) { n.ps = 3; n.vel.set(0, 0, 0); } n.b.update(dt, 1.2, 0, 0, sstep(0.4, 0.8, n.land.s), n.pitch); }
      else { n.pitch += (0.6 - n.pitch) * Math.min(1, dt * 3); n.b.update(dt, 0, 0, 1, 1, n.pitch); }
      n.b.group.position.copy(n.pos); n.b.group.rotation.set(n.pitch, n.yaw + (n.ps === 3 ? 0.3 * Math.sin(T * 0.5 + n.slot * 2 + n.side) : 0), n.roll); continue;
    }
    let tv = n.a.vel, maxV = 32, gain = 1, relax = false;
    if (n.state === 'follow') {
      const row = (n.slot >> 1) + 1, side = n.slot % 2 ? 1 : -1;
      tmp.copy(P.pos).addScaledVector(rt, side * row * 3).addScaledVector(fl, -row * 1.2 + 3.5); tmp.y += 0.35 * Math.sin(T * 0.9 + n.slot * 1.7) + 0.25 * row;
      tv = P.vel; maxV = 60; gain = 1.6;
    } else if (n.state === 'flee') {
      tmp.copy(n.pos).sub(P.pos).setY(0).normalize().multiplyScalar(200).add(n.pos); tmp.y = floorAt(n.pos.x, n.pos.z) + 8; maxV = 36;
      if ((n.timer -= dt) < 0) { n.state = 'wild'; if (n.a.pos.distanceTo(n.pos) > 300) { n.a.pos.copy(n.pos); n.a.perch = null; } }
    } else tmp.set(Math.cos(n.a.yaw) * n.side * 2.5, n.side * 0.6 + Math.sin(T + n.side) * 0.5, -Math.sin(n.a.yaw) * n.side * 2.5).add(n.a.pos);
    if (want) {
      const dd = n.pos.distanceTo(want); tmp.copy(want); tmp.y += 2 + Math.min(dd * 0.1, 8); tv = ZERO; maxV = clamp(dd * 0.7, 9, 28); gain = 0.8; n.ps = 1; relax = dd < 80;
      if (dd < 24) { startLand(n, want, wp); n.ps = 2; n.spot = want.clone(); }
    } else n.ps = 0;
    tmp2.copy(tmp).sub(n.pos).multiplyScalar(gain).add(tv); if (tmp2.length() > maxV) tmp2.setLength(maxV);
    n.vel.lerp(tmp2, Math.min(1, dt * 2.2)); n.pos.addScaledVector(n.vel, dt);
    if (!relax) { const f = floorAt(n.pos.x, n.pos.z) + 1; if (n.pos.y < f) n.pos.y += (f - n.pos.y) * Math.min(1, dt * 5); }
    const sp = n.vel.length() || 1, yaw = Math.atan2(-n.vel.x, -n.vel.z), dy = wrap(yaw - n.yaw); n.yaw = yaw;
    n.roll += (clamp(dy / Math.max(dt, 1e-3) * 0.9, -1, 1) - n.roll) * Math.min(1, dt * 3); n.pitch = Math.asin(clamp(n.vel.y / sp, -1, 1));
    n.b.group.position.copy(n.pos); n.b.group.rotation.set(n.pitch, yaw, n.roll);
    n.b.update(dt, 0.7 + 0.5 * clamp((sp - 16) / 20, 0, 1));
  }
}

// ---------- audio ----------
let AC = null, master, wet, tripBus, noiseBuf, padF, rainG, windG, windF, soundOn = true;
function initAudio() {
  if (AC) return; AC = new (window.AudioContext || window.webkitAudioContext)();
  master = AC.createGain(); master.gain.value = 0.9; master.connect(AC.destination);
  const dl = AC.createDelay(1.5), fb = AC.createGain(), lp = AC.createBiquadFilter(); dl.delayTime.value = 0.41; fb.gain.value = 0.55; lp.frequency.value = 2400;
  wet = AC.createGain(); wet.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(master);
  tripBus = AC.createGain(); tripBus.gain.value = 0; tripBus.connect(master); tripBus.connect(wet);
  padF = AC.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 500; padF.connect(master); padF.connect(wet);
  [73.42, 110, 146.83, 185, 220, 293.66].forEach((f, i) => {
    for (const d of [-4, 5]) { const o = AC.createOscillator(), g = AC.createGain(), l = AC.createOscillator(), lg = AC.createGain();
      o.type = i < 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = d; g.gain.value = 0.03; l.frequency.value = 0.03 + Math.random() * 0.08; lg.gain.value = 0.022;
      l.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(padF); o.start(); l.start(); }
  });
  noiseBuf = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ns = AC.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true; ns.start();
  const b1 = AC.createBiquadFilter(), g1 = AC.createGain(); b1.type = 'bandpass'; b1.frequency.value = 450; b1.Q.value = 0.4; g1.gain.value = 0.07; ns.connect(b1); b1.connect(g1); g1.connect(master);
  const b2 = AC.createBiquadFilter(), g2 = AC.createGain(), l2 = AC.createOscillator(), lg2 = AC.createGain(); b2.type = 'bandpass'; b2.frequency.value = 6200; b2.Q.value = 6; g2.gain.value = 0; l2.frequency.value = 17; lg2.gain.value = 0.01;
  l2.connect(lg2); lg2.connect(g2.gain); l2.start(); ns.connect(b2); b2.connect(g2); g2.connect(master);
  const rf = AC.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 1700; rainG = AC.createGain(); rainG.gain.value = 0; ns.connect(rf); rf.connect(rainG); rainG.connect(master);
  windF = AC.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 260; windF.Q.value = 0.6; windG = AC.createGain(); windG.gain.value = 0; ns.connect(windF); windF.connect(windG); windG.connect(master);
  for (const f of [55, 58.5]) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = f; g.gain.value = 0.12; o.connect(g); g.connect(tripBus); o.start(); }
  setTimeout(tripLoop, 500); loadSamples();
}
// real field recordings: scarlet macaw calls, Amazon forest ambience, distant howler monkeys
const SMP = { macaw: [], forest: null, howler: null }; let macawN = 0, lastClip = -1;
async function loadSamples() {
  const get = async n => AC.decodeAudioData(await (await fetch('assets/snd/' + n + '.mp3')).arrayBuffer());
  get('forest').then(b => { SMP.forest = b; const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.linearRampToValueAtTime(0.5, AC.currentTime + 4); s.connect(g); g.connect(master); s.start(); }).catch(() => { setTimeout(chirpLoop, 800); });
  for (let i = 1; i <= 7; i++) get('macaw' + i).then(b => SMP.macaw.push(b)).catch(() => {});
  get('howler').then(b => { SMP.howler = b; setTimeout(howlLoop, 25000 + Math.random() * 30000); }).catch(() => {});
}
function playClip(buf, vol, pan, rate, lpf) {
  const s = AC.createBufferSource(), g = AC.createGain(), p = AC.createStereoPanner(), f = AC.createBiquadFilter(); s.buffer = buf; s.playbackRate.value = rate; f.type = 'lowpass'; f.frequency.value = lpf; g.gain.value = vol; p.pan.value = clamp(pan, -1, 1);
  s.connect(f); f.connect(g); g.connect(p); p.connect(master); const w = AC.createGain(); w.gain.value = 0.25; p.connect(w); w.connect(wet); s.start(); return s;
}
function howlLoop() { if (AC.state === 'running' && W.rain < 0.5 && cityM(P.pos.x, P.pos.z) < 0.2) playClip(SMP.howler, 0.16, Math.random() * 1.6 - .8, 1, 1400); setTimeout(howlLoop, 70000 + Math.random() * 90000); }
function voice(type, pan, dest) { const o = AC.createOscillator(), g = AC.createGain(), p = AC.createStereoPanner(); o.type = type; p.pan.value = clamp(pan, -1, 1); g.gain.value = 0; o.connect(g); g.connect(p); p.connect(dest || master); p.connect(wet); return { o, g }; }
function chirpLoop() {
  const t = AC.currentTime + 0.05, pan = Math.random() * 2 - 1, vol = (0.008 + Math.random() * 0.03) * (1 - 0.85 * W.rain), k = Math.floor(Math.random() * 5), { o, g } = voice('sine', pan); let end = t + 1;
  const f = o.frequency;
  if (k === 0) { f.setValueAtTime(3200, t); f.exponentialRampToValueAtTime(650, t + 0.35); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.linearRampToValueAtTime(vol * 1.3, t + 0.3); g.gain.linearRampToValueAtTime(0, t + 0.4); }
  else if (k === 1) { f.setValueAtTime(1500, t); f.exponentialRampToValueAtTime(3600, t + 0.3); f.setValueAtTime(3600, t + 0.45); f.exponentialRampToValueAtTime(1900, t + 0.9); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.setValueAtTime(vol, t + 0.28); g.gain.linearRampToValueAtTime(0.0001, t + 0.38); g.gain.linearRampToValueAtTime(vol * 1.4, t + 0.5); g.gain.linearRampToValueAtTime(0, t + 0.95); }
  else if (k === 2) { const b = 2500 + Math.random() * 2500, n = 6 + Math.floor(Math.random() * 10); f.setValueAtTime(b, t); for (let i = 0; i < n; i++) { g.gain.setValueAtTime(0, t + i * 0.07); g.gain.linearRampToValueAtTime(vol, t + i * 0.07 + 0.015); g.gain.linearRampToValueAtTime(0, t + i * 0.07 + 0.05); f.setValueAtTime(b * (1 + 0.04 * (i % 2)), t + i * 0.07); } end = t + n * 0.07 + 0.1; }
  else { const b = 1200 + Math.random() * 2500, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) { const s = t + i * 0.22, ff = b * [1, 1.26, 0.84, 1.5][Math.floor(Math.random() * 4)]; f.setValueAtTime(ff, s); f.linearRampToValueAtTime(ff * (0.9 + Math.random() * 0.25), s + 0.16); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol, s + 0.03); g.gain.linearRampToValueAtTime(0, s + 0.18); } end = t + n * 0.22 + 0.1; }
  o.start(t); o.stop(end + 0.1); setTimeout(chirpLoop, 500 + Math.random() * 3200);
}
const PENT = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25, 587.33];
let arpI = 4;
function tripLoop() {
  if (trip > 0.05) {
    const t = AC.currentTime + 0.05; arpI = clamp(arpI + Math.floor(Math.random() * 5) - 2, 0, PENT.length - 1);
    const { o, g } = voice(Math.random() < .3 ? 'triangle' : 'sine', Math.sin(T * 0.7), tripBus); o.frequency.setValueAtTime(PENT[arpI] * (Math.random() < 0.2 ? 2 : 1), t); o.detune.setValueAtTime(-30, t); o.detune.linearRampToValueAtTime(8, t + 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + 2.2); o.start(t); o.stop(t + 2.3);
  }
  setTimeout(tripLoop, [240, 240, 480, 720][Math.floor(Math.random() * 4)]);
}
// ---------- one lone Spix's macaw: always far off, never joins the flock ----------
const spix = { b: null, c: new V3(), y: 60, seen: false, callT: 40 };
function updateSpix(dt) {
  if (!spix.b) { spix.b = makeBird(SPECIES.spix); scene.add(spix.b.group); spix.c.copy(P.pos); }
  spix.c.lerp(P.pos, Math.min(1, dt * 0.12)); const w = T * 0.045 + 2, r = 150 + 45 * Math.sin(T * 0.021), x = spix.c.x + Math.cos(w) * r, z = spix.c.z + Math.sin(w) * r, ty = Math.max(floorAt(x, z) + 14, P.pos.y - 4) + 5 * Math.sin(T * 0.13);
  spix.y += (ty - spix.y) * Math.min(1, dt * 0.6); const g = spix.b.group; g.position.set(x, spix.y, z); g.rotation.set(0, Math.atan2(Math.sin(w), -Math.cos(w)), -0.12); spix.b.update(dt, 0.9);
  if (!spix.seen && T > 25 && P.mode === 'fly') { spix.seen = true; toast("Far off, a lone Spix's macaw crosses the canopy"); }
  if (AC && (spix.callT -= dt) < 0) { spix.callT = 45 + Math.random() * 60; fl.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); squawk('macaw', 0.05, clamp(((x - P.pos.x) * fl.x + (z - P.pos.z) * fl.z) / 120, -1, 1), 1.08); }
}
// ---------- clay-lick residents ----------
let lickSq = 6, placeT = 0, placeNow = '';
function updateLicks(dt) {
  for (const L of LICKS) {
    const d = Math.hypot(L.pos.x - P.pos.x, L.pos.z - P.pos.z); if (d > 900) continue;
    if (!L.birds.length) ['macaw', 'green', 'macaw', 'green', 'macaw', 'bluegold', 'green', 'macaw', 'green'].forEach((k, i) => {
      const b = makeBird(SPECIES[k]), s = -44 + i * 11 + (hash2(i, L.z) - .5) * 5, v = i % 2 ? 0.32 : 0.78; lickPt(L, s, v, b.group.position); b.group.position.x -= L.side * 0.42; b.group.position.y += 0.3;
      scene.add(b.group); L.birds.push({ b, yaw: Math.atan2(-L.side, 0) + (hash2(i, 7) - .5) * 0.9, pitch: 0.75 + hash2(i, 3) * 0.35, ph: i * 1.7 }); for (let q = 0; q < 30; q++) b.update(0.1, 0, 0, 1, 1, 0.8);
    });
    for (const r of L.birds) { r.b.update(dt, 0, 0, 1, 1, r.pitch); r.b.group.rotation.set(r.pitch + 0.12 * Math.sin(T * 1.3 + r.ph) * sstep(0.2, 0.7, Math.sin(T * 0.31 + r.ph)), r.yaw + 0.25 * Math.sin(T * 0.4 + r.ph), 0); }
    if (d < 320 && !L.seen) { L.seen = true; toast('A clay lick \u2014 macaws gather on the bare bank to eat the mineral-rich clay. Press L to land with them.'); }
    if (d < 420 && (lickSq -= dt) < 0) { lickSq = 3 + Math.random() * 7; fl.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); squawk('macaw', 0.2 * (1 - d / 450), clamp(((L.pos.x - P.pos.x) * fl.x + (L.pos.z - P.pos.z) * fl.z) / 120, -1, 1), 0.9 + Math.random() * 0.35); }
  }
  if ((placeT -= dt) < 0) {
    placeT = 1; const m = cityM(P.pos.x, P.pos.z), now = m > 0.5 ? 'city' : nearRoad(P.pos.x, P.pos.z, 60) ? 'road' : '';
    if (now && now !== placeNow) toast(now === 'city' ? 'The forest opens onto a river city' : 'A highway cuts through the forest');
    placeNow = now;
  }
  if (P.mode === 'fly' && SPECIES[speciesKey].kind === 'macaw' && T > nextScreech) { nextScreech = T + 18 + Math.random() * 30; squawk('macaw', 0.22, 0, 1); npcs.forEach(n => { if (n.state === 'follow' && Math.random() < 0.5) setTimeout(() => squawk('macaw', 0.12, Math.random() * 1.6 - .8, 0.9 + Math.random() * .3), 500 + Math.random() * 1200); }); }
}
let nextScreech = 12;
// harsh macaw screech: distorted saw with pitch jitter and fast roughness, through two vocal formants, plus breath noise
function screech(s, dur, vol, pan, rate) {
  const { o, g } = voice('sawtooth', pan), sh = AC.createWaveShaper(), mix = AC.createGain(), am = AC.createOscillator(), ag = AC.createGain(), ns = AC.createBufferSource(), nb = AC.createBiquadFilter(), ng = AC.createGain();
  const cv = new Float32Array(256); for (let i = 0; i < 256; i++) cv[i] = Math.tanh((i / 127.5 - 1) * 4); sh.curve = cv;
  o.disconnect(); o.connect(sh); mix.gain.value = 1;
  for (const [f, q, a] of [[1450, 2.2, 1], [2900, 3, 0.8], [4300, 4, 0.35]]) { const bp = AC.createBiquadFilter(), bg = AC.createGain(); bp.type = 'bandpass'; bp.frequency.value = f * rate; bp.Q.value = q; bg.gain.value = a; sh.connect(bp); bp.connect(bg); bg.connect(mix); }
  ns.buffer = noiseBuf; ns.loop = true; nb.type = 'bandpass'; nb.frequency.value = 2600 * rate; nb.Q.value = 0.8; ng.gain.value = 0.5; ns.connect(nb); nb.connect(ng); ng.connect(mix); mix.connect(g);
  const f = o.frequency; f.setValueAtTime(560 * rate, s); f.linearRampToValueAtTime(840 * rate, s + 0.07); f.linearRampToValueAtTime(720 * rate, s + dur * 0.6); f.linearRampToValueAtTime(470 * rate, s + dur);
  for (const [jf, jd] of [[41, 70], [113, 45]]) { const j = AC.createOscillator(), jg = AC.createGain(); j.type = 'sawtooth'; j.frequency.value = jf * rate; jg.gain.value = jd * rate; j.connect(jg); jg.connect(f); j.start(s); j.stop(s + dur + 0.05); }
  am.type = 'square'; am.frequency.setValueAtTime(74, s); am.frequency.linearRampToValueAtTime(58, s + dur); ag.gain.value = vol * 0.55; am.connect(ag); ag.connect(g.gain);
  g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol, s + 0.018); g.gain.setValueAtTime(vol, s + dur * 0.55); g.gain.linearRampToValueAtTime(0, s + dur);
  o.start(s); am.start(s); ns.start(s, Math.random() * 2); o.stop(s + dur + 0.02); am.stop(s + dur + 0.02); ns.stop(s + dur + 0.02);
}
function squawk(kind, vol, pan, rate = 1) {
  if (!AC) return; const t = AC.currentTime + 0.02;
  if (kind === 'macaw' && SMP.macaw.length) {
    if (macawN >= 3 || AC.state !== 'running') return; let k; do k = Math.floor(Math.random() * SMP.macaw.length); while (k === lastClip && SMP.macaw.length > 1); lastClip = k;
    const far = clamp(1 - vol / 0.22, 0, 1), s = playClip(SMP.macaw[k], Math.min(0.9, vol * 2.6), pan, clamp(rate, 0.93, 1.08) * (0.97 + Math.random() * 0.06), 9000 - 5500 * far); macawN++; s.onended = () => macawN--;
  } else if (kind === 'macaw') {
    screech(t, 0.62, vol * 1.5, pan, rate); screech(t + 0.72, 0.45, vol * 1.2, pan, rate * 1.04); if (vol > 0.25) screech(t + 1.3, 0.5, vol * 1.3, pan, rate * 0.97);
  } else if (kind === 'kite') {
    const { o, g } = voice('sine', pan), v = AC.createOscillator(), vg = AC.createGain(); v.frequency.setValueAtTime(6, t); v.frequency.linearRampToValueAtTime(22, t + 1); vg.gain.value = 220; v.connect(vg); vg.connect(o.frequency);
    o.frequency.setValueAtTime(3300, t); o.frequency.linearRampToValueAtTime(2300, t + 1.1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * .5, t + 0.05); g.gain.linearRampToValueAtTime(0, t + 1.15); o.start(t); v.start(t); o.stop(t + 1.2); v.stop(t + 1.2);
  } else {
    for (let k = 0; k < 3; k++) { const s = t + k * 0.28, { o, g } = voice('sawtooth', pan), bp = AC.createBiquadFilter(); o.disconnect(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 2.5; o.connect(bp); bp.connect(g);
      o.frequency.setValueAtTime(190, s); o.frequency.linearRampToValueAtTime(130, s + 0.16); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol * 1.6, s + 0.015); g.gain.linearRampToValueAtTime(0, s + 0.18); o.start(s); o.stop(s + 0.2); }
  }
}
function whoosh(v, f) { if (!AC || AC.state !== 'running') return; const t = AC.currentTime, s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = noiseBuf; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1; s.connect(b); b.connect(g); g.connect(master);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.06); g.gain.linearRampToValueAtTime(0, t + 0.2); s.start(t, Math.random() * 2, 0.25); }

// ---------- UI ----------
const toastEl = document.getElementById('toast'); let toastT;
function toast(m) { toastEl.textContent = m; toastEl.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => toastEl.style.opacity = 0, 3500); }
const $ = id => document.getElementById(id);
function setTrip(v) { tripOn = v; $('trip').classList.toggle('on', v); toast(v ? 'The vine opens the forest\u2026' : 'Returning\u2026'); }
function setZen(v) { auto = v; $('zen').classList.toggle('on', v); }
function setSound(v) { soundOn = v; $('snd').classList.toggle('on', v); if (AC) master.gain.setTargetAtTime(v ? 0.9 : 0, AC.currentTime, 0.2); }
document.querySelectorAll('[data-bird]').forEach(b => b.onclick = () => setSpecies(b.dataset.bird));
$('trip').onclick = () => setTrip(!tripOn); $('zen').onclick = () => setZen(!auto); $('snd').onclick = () => setSound(!soundOn); $('call').onclick = callFlock; $('land').onclick = () => requestLand(false);
const PLACES = [['Deep forest', riverX(0), 30, 0, 0], ['Clay lick', riverX(-300) + 60, 16, -300, -0.35], ['Forest highway', riverX(-900), 45, -900, 0], ['Town', riverX(-1900), 70, -1900, 0], ['City', 560, 90, -2300, 0], ['Upriver', riverX(3200), 40, 3200, 0]]; let placeI = 0;
function travel() { const [n, x, y, z, yw] = PLACES[placeI = (placeI + 1) % PLACES.length]; P.pos.set(x, y, z); P.yaw = yw; P.pitch = P.roll = 0; P.vel.set(-Math.sin(yw) * 18, 0, -Math.cos(yw) * 18); P.mode = 'fly'; P.perch = P.land = null; P.grace = T + 3; P.nextPerch = T + 60; camPos.copy(P.pos).add(new V3(Math.sin(yw) * 8, 3, Math.cos(yw) * 8)); treeC.x = farC.x = 1e9; toast('Travelled to: ' + n); }
$('go').onclick = travel; $('tod').onclick = () => setTod(TODO[(TODO.indexOf(todCur) + 1) % 4]);
const WXO = ['auto', 'clear', 'mist', 'rain', 'storm']; $('wx').onclick = () => setWx(WXO[(WXO.indexOf(wxMode) + 1) % 5]);
document.querySelectorAll('button').forEach(b => b.addEventListener('keydown', e => e.preventDefault()));
function begin() { const s = $('start'); if (!s) return; s.style.opacity = 0; setTimeout(() => s.remove(), 1500); try { initAudio(); AC.resume(); } catch (e) { } }
$('start').onclick = begin;
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); if (e.repeat) return; keys[k] = true; begin();
  if (k === '1') setSpecies('macaw'); if (k === '2') setSpecies('kite'); if (k === '3') setSpecies('hornbill'); if (k === '4') setSpecies('hyacinth'); if (k === '5') setSpecies('green');
  if (k === 't') setTrip(!tripOn); if (k === 'c') callFlock(); if (k === 'x') releaseFlock(); if (k === 'z') setZen(!auto); if (k === 'm') setSound(!soundOn);
  if (k === 'l') requestLand(false); if (k === 'j') travel(); if (k === 'v') $('wx').click(); if (k === 'n') $('tod').click();
  if (k === 'h') document.body.classList.toggle('hide'); if (k === 'g') setGfx(!gfxHigh); if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
});
addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);
canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; dragIn = [0, 0]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (drag) dragIn = [clamp((drag[0] - e.clientX) / 150, -1, 1), clamp((drag[1] - e.clientY) / 150, -1, 1)]; });
canvas.addEventListener('pointerup', () => { drag = null; dragIn = [0, 0]; });

// ---------- weather ----------
const WX = {
  clear: { fog: .00042, fc: '#d9d3c0', zen: '#3f7fc4', sun: 3.6, hemi: 1.7, cover: 0.12, rain: 0, wind: 2, therm: 1, mist: .05 },
  mist: { fog: .0026, fc: '#e2e3dc', zen: '#a3b6c4', sun: 2.0, hemi: 1.9, cover: 0.3, rain: 0, wind: .6, therm: .25, mist: .5 },
  rain: { fog: .0017, fc: '#9aa3a6', zen: '#7c8890', sun: .5, hemi: 1.5, cover: 1, rain: .55, wind: 5, therm: 0, mist: .3 },
  storm: { fog: .0021, fc: '#5d666e', zen: '#3a424a', sun: .12, hemi: 1.0, cover: 1, rain: 1, wind: 12, therm: 0, mist: .22 }
};
const WKEYS = ['fog', 'sun', 'hemi', 'cover', 'rain', 'wind', 'therm', 'mist'], WXN = { clear: 'Clear', mist: 'Mist', rain: 'Rain', storm: 'Thunderstorm' };
const W = { ...WX.clear, dir: 0.7, flash: 0, gust: 1 }, Wfc = col(WX.clear.fc), Wzen = col(WX.clear.zen), wtc = new THREE.Color();
let wxMode = 'auto', wxCur = 'clear', wxI = 0, wxNext = 70, flashT = 0;
const AUTO = [['clear', 70], ['rain', 40], ['storm', 55], ['rain', 30], ['mist', 50]];
function setWx(m) { wxMode = m; if (m !== 'auto') wxCur = m; else wxNext = T + 15; $('wx').textContent = 'Weather: ' + (m === 'auto' ? 'Auto' : WXN[m]); if (m !== 'auto') toast(WXN[m]); }
const RAIN_N = 9000, rainOff = new V3();
const rainMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false, uniforms: { cam: { value: new V3() }, off: { value: rainOff }, rel: { value: new V3() }, alpha: { value: 0 } },
  vertexShader: `attribute float aEnd; uniform vec3 cam,off,rel; const vec3 box=vec3(90.,60.,90.);
  void main(){ vec3 p=cam+mod(position*box+off-cam,box)-box*.5; p-=rel*.02*aEnd; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
  fragmentShader: `uniform float alpha; void main(){ gl_FragColor=vec4(.8,.86,.95,alpha); }`
});
const rainMesh = (() => {
  const p = new Float32Array(RAIN_N * 6), e = new Float32Array(RAIN_N * 2);
  for (let i = 0; i < RAIN_N; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
  const m = new THREE.LineSegments(g, rainMat); m.frustumCulled = false; m.visible = false; m.renderOrder = 5; scene.add(m); return m;
})();
const boltG = new THREE.BufferGeometry(); boltG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60), 3));
const bolt = new THREE.Group(); bolt.visible = false; scene.add(bolt);
for (let k = 0; k < 3; k++) { const l = new THREE.Line(boltG, new THREE.LineBasicMaterial({ color: new THREE.Color(9, 9, 12), fog: false })); l.position.set(k * 1.5, 0, k); l.frustumCulled = false; bolt.add(l); }
function strike() {
  flashT = 0.5; const a = Math.random() * 6.283, dist = 400 + Math.random() * 1800, p = boltG.attributes.position; let x = 0, z = 0;
  bolt.position.set(P.pos.x + Math.cos(a) * dist, 0, P.pos.z + Math.sin(a) * dist);
  for (let i = 0; i < 20; i++) { p.setXYZ(i, x, 800 * (1 - i / 19), z); x += (Math.random() - .5) * 70; z += (Math.random() - .5) * 70; } p.needsUpdate = true;
  if (AC) setTimeout(() => thunder(dist), dist / 340 * 1000);
}
function thunder(dist) {
  if (!AC || AC.state !== 'running') return; const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), v = clamp(500 / dist, 0.2, 0.9), len = 3 + Math.random() * 3;
  s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + len); s.connect(f); f.connect(g); g.connect(master); g.connect(wet);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.04); g.gain.linearRampToValueAtTime(v * 0.35, t + 0.4); g.gain.linearRampToValueAtTime(v * 0.6, t + 0.9); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.start(t, Math.random() * 2); s.stop(t + len + 0.1);
}
const wfc2 = new THREE.Color(), wzen2 = new THREE.Color();
const ffMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: windU.uTime, a: { value: 0 }, c: { value: new V3() } },
  vertexShader: `uniform float time,a; uniform vec3 c; varying float vA; void main(){ vec3 p=position; p.xz+=3.*vec2(sin(time*.31+p.y*7.),cos(time*.27+p.x*5.));
    p.xz=c.xz+mod(p.xz-c.xz+90.,180.)-90.; p.y=1.5+p.y+1.5*sin(time*.4+position.x); vec4 mv=viewMatrix*vec4(p,1.);
    vA=a*smoothstep(.2,.9,sin(time*(1.2+fract(position.x*.37))+position.z*3.))*smoothstep(90.,60.,length(p.xz-c.xz)); gl_PointSize=min(9.,260./-mv.z); gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying float vA; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.9,2.2,.5)*vA*smoothstep(.5,.05,r),1.); }` });
const fireflies = (() => { const n = 900, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = Math.random() * 180; a[i * 3 + 1] = Math.random() ** 2 * 38; a[i * 3 + 2] = Math.random() * 180; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const m = new THREE.Points(g, ffMat); m.frustumCulled = false; m.visible = false; scene.add(m); return m; })();
function setTod(k) { todCur = k; $('tod').textContent = 'Time: ' + TOD[k].name; toast(TOD[k].name); }
function updateWeather(dt) {
  if (wxMode === 'auto' && T > wxNext) { wxI = (wxI + 1) % AUTO.length; wxCur = AUTO[wxI][0]; wxNext = T + AUTO[wxI][1] * (0.8 + 0.5 * Math.random()); }
  const tg = WX[wxCur], k = Math.min(1, dt * 0.22); for (const key of WKEYS) W[key] += (tg[key] - W[key]) * k;
  Wfc.lerp(wtc.set(tg.fc), k); Wzen.lerp(wtc.set(tg.zen), k);
  W.dir += dt * 0.01; W.gust = 0.6 + 0.8 * vnoise(T * 0.3, 7.7);
  if (W.rain > 0.8 && flashT <= 0 && Math.random() < dt * 0.13) strike();
  flashT -= dt; W.flash = flashT > 0 ? flashT / 0.5 * (0.45 + 0.55 * Math.sin(flashT * 60) ** 2) : 0; bolt.visible = flashT > 0.3;
  const tt = TOD[todCur], tk = Math.min(1, dt * 0.45); for (const key of ['el', 'sk', 'ak', 'night', 'glow']) TD[key] += (tt[key] - TD[key]) * tk;
  TD.sc.lerp(wtc.set(tt.sc), tk); TD.tint.lerp(wtc.set(tt.tint), tk); TD.zt.lerp(wtc.set(tt.zt), tk);
  sunDir.set(0.5914 * Math.cos(TD.el), Math.sin(TD.el), -0.8064 * Math.cos(TD.el)); sun.color.copy(TD.sc);
  if (nightU.value !== TD.night) { nightU.value = TD.night; for (const f of nightHooks) f(TD.night); }
  wfc2.copy(Wfc).multiply(TD.tint); wzen2.copy(Wzen).multiply(TD.zt);
  scene.fog.density = W.fog; scene.fog.color.copy(wfc2).multiplyScalar(1 + W.flash); FOG.copy(wfc2); skyMat.uniforms.zenith.value.copy(wzen2);
  sun.intensity = W.sun * TD.sk; hemi.intensity = (W.hemi * 0.18) * TD.ak + W.flash * 5; probe.intensity = W.hemi * 0.62 * TD.ak; mistMat.opacity = W.mist * (0.25 + 0.75 * TD.ak);
  const su = skyMat.uniforms; su.cover.value = W.cover; su.sunI.value = W.sun / 3.6 * Math.max(TD.sk, 0.35 * (1 - TD.night)); su.flash.value = W.flash; su.glow.value = TD.glow * W.sun / 3.6; su.dayK.value = clamp(1 - Math.abs(TD.el - 0.66) * 6, 0, 1) * (1 - TD.night); su.sunC.value.copy(TD.sc).multiplyScalar(0.9); su.tintC.value.copy(TD.tint);
  waterMat.uniforms.wx.value.set(W.rain, W.sun / 3.6 * TD.sk * (1 + 3 * TD.night)); waterMat.uniforms.skyC.value.copy(wzen2).lerp(wfc2, 0.5); waterMat.uniforms.ambC.value.copy(TD.tint).lerp(WHITE, 0.25).multiplyScalar(0.3 + 0.7 * TD.ak);
  fireflies.visible = TD.night > 0.05; ffMat.uniforms.a.value = TD.night * (1 - W.rain); ffMat.uniforms.c.value.copy(P.pos);
  windU.uWind.value = W.wind * W.gust;
  rainMesh.visible = W.rain > 0.02; rainMesh.geometry.setDrawRange(0, Math.floor(RAIN_N * Math.min(1, W.rain * 1.2)) * 2);
  const rv = tmp2.set(Math.cos(W.dir) * W.wind * W.gust, -24, Math.sin(W.dir) * W.wind * W.gust); rainOff.addScaledVector(rv, dt);
  rainMat.uniforms.rel.value.copy(rv).sub(P.vel); rainMat.uniforms.alpha.value = 0.2 * Math.min(1, W.rain * 2) * (0.25 + 0.75 * TD.ak);
  if (AC) { rainG.gain.value = W.rain * 0.17; windG.gain.value = 0.006 * W.wind * W.gust + 0.0012 * P.speed; windF.frequency.value = 180 + P.speed * 7 + W.wind * 10; }
}

// ---------- post ----------
const rtOpt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
const rtScene = new THREE.WebGLRenderTarget(4, 4, { ...rtOpt, depthBuffer: true, samples: 4 });
let fbA = new THREE.WebGLRenderTarget(4, 4, rtOpt), fbB = new THREE.WebGLRenderTarget(4, 4, rtOpt);
const VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const compMat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: { tScene: { value: null }, tPrev: { value: null }, uT: { value: 0 }, time: { value: 0 }, aspect: { value: 1 } }, vertexShader: VS,
  fragmentShader: `varying vec2 vUv; uniform sampler2D tScene,tPrev; uniform float uT,time,aspect;
  vec3 hueRot(vec3 c,float a){ const vec3 k=vec3(.57735); float s=sin(a),co=cos(a); return c*co+cross(k,c)*s+k*dot(k,c)*(1.-co); }
  vec3 pal(float t){return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67)));}
  void main(){
    if(uT<.001){ gl_FragColor=texture2D(tScene,vUv); return; }
    vec2 uv=vUv, c=uv-.5; c.x*=aspect; float r=length(c), a=atan(c.y,c.x);
    vec2 w=uv+uT*.011*vec2(sin(uv.y*13.+time*1.1),cos(uv.x*11.+time*.9))+uT*.03*(uv-.5)*sin(r*9.-time*1.3);
    float seg=3.14159/4.; float ka=abs(mod(a+time*.04,2.*seg)-seg)+1.5708-seg*.5; vec2 kuv=.5+vec2(cos(ka)/aspect,sin(ka))*r;
    float km=uT*.45*smoothstep(.12,.55,r)*(.5+.5*sin(time*.17));
    vec2 dir=normalize(c+1e-4)*uT*.007*(1.+4.*r);
    vec3 col=vec3(texture2D(tScene,w+dir).r,texture2D(tScene,w).g,texture2D(tScene,w-dir).b);
    col=mix(col,texture2D(tScene,kuv).rgb,km);
    col*=1.-.3*uT; float lum=min(dot(col,vec3(.3,.6,.1)),1.2);
    vec2 px=vec2(.0025/aspect,.0025); float e=abs(dot(texture2D(tScene,w+vec2(px.x,0.)).rgb-texture2D(tScene,w-vec2(px.x,0.)).rgb,vec3(.33)))+abs(dot(texture2D(tScene,w+vec2(0.,px.y)).rgb-texture2D(tScene,w-vec2(0.,px.y)).rgb,vec3(.33)));
    col=hueRot(col,uT*1.6*sin(time*.23+lum*5.+r*3.));
    col=mix(vec3(lum),col,1.+uT*.9);
    col+=uT*pal(lum*2.+time*.15+a*.16)*min(e,.5)*2.;
    float pt=sin(a*12.+sin(r*18.-time*1.6)*2.)*sin(r*36.-time*2.4);
    col+=uT*.22*smoothstep(.55,1.,pt)*pal(r*1.5-time*.1+a*.159)*(lum+.15);
    float cs=cos(.006*uT), sn=sin(.006*uT); vec2 f=(uv-.5)*(1.-.014*uT); f=vec2(f.x*cs-f.y*sn*aspect/aspect,f.x*sn+f.y*cs)+.5;
    vec3 prev=hueRot(texture2D(tPrev,f).rgb,.07);
    col=mix(col,max(col,prev*.94),.7*uT);
    gl_FragColor=vec4(min(max(col,0.),vec3(6.)),1.); }`
});
const depthTex = new THREE.DepthTexture(4, 4); depthTex.type = THREE.UnsignedIntType; depthTex.minFilter = depthTex.magFilter = THREE.NearestFilter; rtScene.depthTexture = depthTex;
const rt8 = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
const aoRT = new THREE.WebGLRenderTarget(4, 4, rt8), litRT = new THREE.WebGLRenderTarget(4, 4, rtOpt);
const blA = new THREE.WebGLRenderTarget(4, 4, rtOpt), blB = new THREE.WebGLRenderTarget(4, 4, rtOpt), blC = new THREE.WebGLRenderTarget(4, 4, rtOpt), blD = new THREE.WebGLRenderTarget(4, 4, rtOpt);
const pp = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: VS, fragmentShader });
// ambient occlusion from the depth buffer (half resolution)
const aoMat = pp({ tDepth: { value: depthTex }, nf: { value: new THREE.Vector2(0.3, 6000) }, th: { value: 1 }, aspect: { value: 1 } },
  `varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 nf; uniform float th,aspect;
  vec3 vp(vec2 uv){ float d=texture2D(tDepth,uv).x; float z=nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); return vec3((uv*2.-1.)*vec2(aspect*th,th)*z,z); }
  void main(){ float d=texture2D(tDepth,vUv).x; if(d>.99995){ gl_FragColor=vec4(1.); return; }
    vec3 P=vp(vUv); vec3 N=normalize(cross(dFdx(P),dFdy(P))); if(dot(N,P)>0.) N=-N;
    float R=1.8, rp=clamp(R/(P.z*th*2.),.004,.09), ang=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), o=0.;
    for(int i=0;i<10;i++){ float r=rp*sqrt((float(i)+.5)/10.), a=ang+float(i)*2.39996; vec3 v=vp(vUv+vec2(cos(a)/aspect,sin(a))*r)-P; float l=dot(v,v);
      o+=max(dot(N,v)-.012*P.z-.03,0.)/(l+.06)*step(l,R*R*4.); }
    float ao=pow(max(1.-o*.2,0.),1.5); gl_FragColor=vec4(mix(ao,1.,smoothstep(120.,380.,P.z))); }`);
const litMat = pp({ tScene: { value: null }, tAO: { value: aoRT.texture }, px: { value: new THREE.Vector2() } },
  `varying vec2 vUv; uniform sampler2D tScene,tAO; uniform vec2 px;
  void main(){ float a=0.; for(int i=0;i<4;i++) for(int j=0;j<4;j++) a+=texture2D(tAO,vUv+(vec2(float(i),float(j))-1.5)*px).r;
    a/=16.; gl_FragColor=vec4(texture2D(tScene,vUv).rgb*mix(vec3(.16,.2,.26),vec3(1.),a),1.); }`);
// bloom: bright parts, blurred at 1/4 and 1/8 resolution
const brightMat = pp({ tex: { value: null }, px: { value: new THREE.Vector2() } },
  `varying vec2 vUv; uniform sampler2D tex; uniform vec2 px;
  void main(){ vec3 c=vec3(0.); for(int i=0;i<2;i++) for(int j=0;j<2;j++) c+=min(texture2D(tex,vUv+(vec2(float(i),float(j))-.5)*2.*px).rgb,vec3(12.));
    c*=.25; float l=dot(c,vec3(.3,.6,.1)); gl_FragColor=vec4(c*smoothstep(.9,2.2,l),1.); }`);
const blurMat = pp({ tex: { value: null }, dir: { value: new THREE.Vector2() } },
  `varying vec2 vUv; uniform sampler2D tex; uniform vec2 dir;
  void main(){ vec3 c=texture2D(tex,vUv).rgb*.227; c+=(texture2D(tex,vUv+dir*1.385).rgb+texture2D(tex,vUv-dir*1.385).rgb)*.316; c+=(texture2D(tex,vUv+dir*3.231).rgb+texture2D(tex,vUv-dir*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }`);
const outMat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: { tex: { value: null }, uT: { value: 0 }, b1: { value: blA.texture }, b2: { value: blC.texture }, bloom: { value: 1 } }, vertexShader: VS,
  fragmentShader: `varying vec2 vUv; uniform sampler2D tex,b1,b2; uniform float uT,bloom;
  void main(){ vec3 x=texture2D(tex,vUv).rgb; x+=bloom*(texture2D(b1,vUv).rgb*.35+texture2D(b2,vUv).rgb*.5);
    x*=.95; x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); x=pow(clamp(x,0.,1.),vec3(1./2.2));
    // grade: gentle contrast, a little more colour, warm highlights and cool shadows
    float l=dot(x,vec3(.3,.6,.1)); x=mix(vec3(l),x,1.12); x=mix(x,x*x*(3.-2.*x),.3);
    x+=vec3(.02,.008,-.02)*smoothstep(.45,1.,l)+vec3(-.012,0.,.018)*(1.-smoothstep(0.,.45,l));
    float v=length(vUv-.5); x*=1.-.4*smoothstep(.35,.85,v); gl_FragColor=vec4(clamp(x,0.,1.),1.); }`
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat); quad.frustumCulled = false;
const postScene = new THREE.Scene(); postScene.add(quad); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(postScene, postCam); };
let gfxHigh = Q.get('gfx') !== 'low';
function setGfx(v) { gfxHigh = v; treeC.x = farC.x = 1e9; waterMat.uniforms.refOn.value = v ? 1 : 0; outMat.uniforms.bloom.value = v ? 1 : 0; toast(v ? 'Graphics: high (reflections, ambient occlusion, bloom)' : 'Graphics: low'); }
waterMat.uniforms.refOn.value = gfxHigh ? 1 : 0; outMat.uniforms.bloom.value = gfxHigh ? 1 : 0;
function resize() {
  const w = innerWidth, h = innerHeight, pr = renderer.getPixelRatio(), W = Math.max(8, Math.round(w * pr)), H = Math.max(8, Math.round(h * pr)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  rtScene.setSize(W, H); fbA.setSize(W, H); fbB.setSize(W, H); litRT.setSize(W, H); aoRT.setSize(W >> 1, H >> 1); reflRT.setSize(W >> 1, H >> 1);
  blA.setSize(W >> 2, H >> 2); blB.setSize(W >> 2, H >> 2); blC.setSize(W >> 3, H >> 3); blD.setSize(W >> 3, H >> 3);
  compMat.uniforms.aspect.value = aoMat.uniforms.aspect.value = w / h; litMat.uniforms.px.value.set(2 / W, 2 / H); brightMat.uniforms.px.value.set(1 / W, 1 / H);
}
addEventListener('resize', resize); resize();

// ---------- loop ----------
const dbgCam = Q.get('cam') ? new V3(...Q.get('cam').split(',').map(Number)) : null;
const camPos = P.pos.clone().add(new V3(0, 3, 8)), look = P.pos.clone(), statsEl = $('stats');
let last = performance.now(), statT = 0, riverDir = -1, orbitA = 0;
const G = 9.81, A0 = 0.09, AS = 0.27, wind = new V3(), va = new V3(), vh = new V3(), rH = new V3(), upP = new V3(), bf = new V3();
function thermalAt(x, y, z, f) { if (groundH(x, z) < 2) return -0.3; return Math.max(0, fbm(x * 0.004 + T * 0.003, z * 0.004, 2) - 0.52) * 22 * sstep(f - 10, f + 30, y) * (1 - sstep(350, 520, y)); }
function requestLand(silent) {
  if (P.mode === 'perched') return takeOff(); if (P.mode === 'toPerch') { P.mode = 'fly'; P.perch = null; return; } if (P.mode !== 'fly') return;
  const p = findPerch(P.pos.x, P.pos.z, P.yaw, 340); if (!p) { if (!silent) toast('No emergent tree or clay lick in reach \u2014 fly on over the forest'); return; }
  P.perch = p; P.mode = 'toPerch'; P.landT = T; P.autoPerch = !!silent; if (!silent) toast(p.lick ? 'Gliding in to the clay lick\u2026' : p.fruit ? 'Gliding in to a fruiting ' + (p.fruit === 'figs' ? 'fig' : 'Brazil-nut tree') + '\u2026' : 'Gliding in to a bough of an emergent tree\u2026');
}
function takeOff() { if (SPECIES[speciesKey].kind === 'macaw') squawk('macaw', 0.22, 0, 1.05); P.mode = 'fly'; P.perch = null; P.land = null; P.vel.set(-Math.sin(P.yaw) * 7, 5, -Math.cos(P.yaw) * 7); P.cmd = 0.35; P.grace = T + 3; P.nextPerch = T + 80 + Math.random() * 50; }
const FRZ = !!Q.get('frz');
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  if (!FRZ) step(dt); render();
  // drop the expensive effects by themselves on machines that can't keep up
  if (gfxHigh && !Q.get('auto') && !Q.get('gfx') && now > 6000) { slowN = (now - lastF > 45) ? slowN + 1 : Math.max(0, slowN - 2); if (slowN > 90) { setGfx(false); slowN = 0; } }
  lastF = now;
}
let slowN = 0, lastF = 0;
function step(dt) {
  T += dt; updateWeather(dt);
  let turn = (keys.a || keys.arrowleft ? 1 : 0) - (keys.d || keys.arrowright ? 1 : 0) + dragIn[0];
  let climb = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) + dragIn[1];
  const boostK = !!keys[' ']; let boost = boostK, slow = !!keys.shift;
  const manual = !!(turn || climb || boost || slow); if (manual) lastManual = T;
  const autoOn = auto && T - lastManual > 3, sp = SPECIES[speciesKey];
  if (P.mode === 'perched') {
    P.vel.set(0, 0, 0); P.speed = 0; P.roll = 0;
    if (P.perch && P.perch.fruit && T > P.biteT) { P.biteT = T + 2.4; if (eatFruit(P.pos)) P.food = (P.food || 0) + 1; else P.perch.fruit = null; }
    const peck = P.perch && (P.perch.lick || P.perch.fruit) ? 0.85 + 0.45 * Math.pow(Math.max(0, Math.sin((T - P.perchT) * 2.6)), 6) * sstep(0.25, 0.6, Math.sin((T - P.perchT) * 0.45 + 1)) : 0.6;   // clinging to the clay, biting off mouthfuls
    P.pitch += (peck - P.pitch) * Math.min(1, dt * 9);
    player.update(dt, 0, 0, 1, 1, P.pitch);
    if (boostK || climb > 0.3 || (P.autoPerch && auto && T - P.perchT > 16)) takeOff();
  } else if (P.mode === 'final') {
    if (stepLand(P, dt)) { P.mode = 'perched'; P.perchT = T; P.biteT = T + 1.5; P.vel.set(0, 0, 0); if (!P.autoPerch) toast(P.perch.lick ? 'On the clay lick, eating clay with the flock \u2014 Space to take off' : P.perch.fruit ? (P.perch.fruit === 'figs' ? 'Feeding on wild figs' : 'Cracking Brazil-nut pods') + ' \u2014 Space to take off' : 'Perched \u2014 Space to take off'); }
    P.speed = P.vel.length(); player.update(dt, 1.2, 0, 0, sstep(0.4, 0.8, P.land.s), P.pitch);
    if (player.flapped) whoosh(0.04, 500);
  } else {
    const lookF0 = Math.max(floorAt(P.pos.x, P.pos.z), floorAt(P.pos.x + P.fwd.x * 30, P.pos.z + P.fwd.z * 30), floorAt(P.pos.x + P.fwd.x * 70, P.pos.z + P.fwd.z * 70));
    let lookF = lookF0; const th = W.therm * thermalAt(P.pos.x, P.pos.y, P.pos.z, lookF0); P.th = th;
    if (P.mode === 'toPerch' && manual) { P.mode = 'fly'; P.perch = null; }
    if (P.mode === 'toPerch') {
      const spot = perchSpot(P.perch, 0, sp.scale), dx = spot.x - P.pos.x, dz = spot.z - P.pos.z, dH = Math.hypot(dx, dz), he = wrap(Math.atan2(-dx, -dz) - P.yaw), d3 = spot.distanceTo(P.pos);
      turn = clamp(he * 1.6, -1, 1); climb = clamp((spot.y + 2 + Math.min(dH * 0.08, 14) - P.pos.y) * 0.05 - P.vel.y * 0.08, -0.6, 0.7); slow = dH < 150;
      if (dH < 110) lookF = Math.min(lookF, spot.y - 8);
      if ((d3 < 34 && Math.abs(he) < 0.5) || (T - P.landT > 50 && d3 < 80)) { startLand(P, spot, P.perch); P.mode = 'final'; orbitA = Math.atan2(camPos.x - P.pos.x, camPos.z - P.pos.z); }
    } else if (autoOn) {
      if (Math.abs(P.pos.z) > 4200) riverDir = -Math.sign(P.pos.z);
      const az = P.pos.z + riverDir * 240, ax = riverX(az) + 330 * Math.sin(T * 0.035) * sstep(0.25, 0.8, 0.5 + 0.5 * Math.sin(T * 0.013 + 1));
      turn = clamp(wrap(Math.atan2(-(ax - P.pos.x), -(az - P.pos.z)) - P.yaw) * 1.3, -0.8, 0.8);
      const ta = lookF + 9 + 24 * (0.5 + 0.5 * Math.sin(T * 0.06)) + (speciesKey === 'kite' ? 40 : 0);
      climb = clamp((ta - P.pos.y) * 0.03 - P.vel.y * 0.06, -0.5, 0.7);
      if (speciesKey === 'kite' && th > 1.3 && P.pos.y < lookF0 + 130) { turn = 0.6; climb = 0; }
      if (T > P.nextPerch) { requestLand(true); if (P.mode !== 'toPerch') P.nextPerch = T + 15; }
    }
    if (T < P.grace) { climb = Math.max(climb, 0.7); boost = true; lookF = Math.min(lookF, P.pos.y - 4); }
    if (Math.hypot(P.pos.x, P.pos.z) > 4700) turn = clamp(wrap(Math.atan2(P.pos.x, P.pos.z) - P.yaw) * 1.5, -1, 1);
    turn = clamp(turn, -1, 1); climb = clamp(climb, -1, 1);
    // --- aerodynamics: lift & drag scale with airspeed^2, angle of attack is trimmed for speed, stall past AS ---
    const wh = W.wind * W.gust, v0 = sp.speed, LD = sp.LD;
    wind.set(Math.cos(W.dir) * wh, th + W.wind * 0.25 * (vnoise(T * 0.9, 3.3) - 0.5), Math.sin(W.dir) * wh);
    va.copy(P.vel).sub(wind); const v = Math.max(va.length(), 2); vh.copy(va).divideScalar(va.length() || 1);
    const gam = Math.asin(clamp(vh.y, -1, 1)), q = (v / v0) ** 2;
    P.roll += (turn * 0.95 - P.roll) * (1 - Math.exp(-dt * 2.5)) + W.wind * 0.1 * (vnoise(T * 1.3, 9.1) - 0.5) * dt;
    const trim = Math.min(A0 / q / Math.max(Math.cos(P.roll), 0.5), AS * 0.92);
    P.cmd += (climb * 0.6 - P.cmd) * (1 - Math.exp(-dt * 1.8));
    if (P.pos.y < lookF + 8) P.cmd += (lookF + 8 - P.pos.y) / 8 * 1.5 * dt; if (P.pos.y > 650) P.cmd -= dt;
    P.cmd = clamp(P.cmd, -0.9, 0.5);
    const alpha = P.cmd + trim - gam; if (alpha > AS) P.cmd -= (alpha - AS) * 3 * dt;
    const n = clamp(alpha < AS ? alpha / A0 : (AS / A0) * (1 - 0.55 * sstep(AS, AS + 0.25, alpha)), -1.5, 3.2);
    const lift = G * q * n, dragA = G / LD * q * (0.45 + 0.55 * n * n) + G * 0.7 * q * sstep(AS, AS + 0.3, alpha);
    const vt = v0 * (boost ? 1.6 : 1) * (slow ? 0.72 : 1);
    let e = clamp(q + (vt - v) * 0.35 + Math.max(Math.sin(gam), 0) * LD * 0.9, 0, boost ? 5 : 3);
    if ((slow && P.mode === 'fly') || (gam < -0.2 && !boost)) e = 0;
    if (speciesKey === 'kite' && !boost && !(v < 0.8 * vt || climb > 0.25 || P.pos.y < lookF + 10)) e = 0;
    if (speciesKey === 'hornbill' && !boost) e = Math.min(e * 1.9 * sp.flap.pat(T), 3.5);
    P.eff = e;
    rH.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); upP.crossVectors(rH, vh).normalize();
    bf.set(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch));
    P.vel.y -= G * dt;
    P.vel.addScaledVector(upP, lift * Math.cos(P.roll) * dt).addScaledVector(rH, -lift * Math.sin(P.roll) * dt).addScaledVector(vh, -dragA * dt).addScaledVector(bf, e * G / LD * dt);
    const low = lookF + 2 - P.pos.y; if (low > 0) P.vel.y += (Math.min(low * 5, 40) - Math.min(P.vel.y, 0) * 4) * dt;
    P.pos.addScaledVector(P.vel, dt);
    const gh = Math.max(groundH(P.pos.x, P.pos.z), 0) + 0.6; if (P.pos.y < gh) { P.pos.y = gh; P.vel.y = Math.max(P.vel.y, 0); }
    P.yaw += wrap(Math.atan2(-va.x, -va.z) - P.yaw) * Math.min(1, dt * 8);
    P.pitch += (clamp(P.cmd + trim - A0, -1.1, 1.1) - P.pitch) * Math.min(1, dt * 6); P.speed = v;
    player.update(dt, e > 0.05 ? clamp(0.45 + e * 0.4, 0, 1.3) : 0, sstep(0.25, 0.7, -P.pitch));
    if (player.flapped) whoosh(speciesKey === 'hornbill' ? 0.07 : 0.025, speciesKey === 'hornbill' ? 260 : 600);
  }
  P.fwd.set(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch));
  player.group.position.copy(P.pos); player.group.rotation.set(P.pitch, P.yaw, P.roll);
  updateNpcs(dt); updateCars(dt); updateLicks(dt); updateNature(dt, T, P.pos, W.rain); updateFruit(); updateSpix(dt);
  { const ab = P.pos.y - Math.max(0, groundH(P.pos.x, P.pos.z)) > (aboveCanopy ? 38 : 46); if (ab !== aboveCanopy) { aboveCanopy = ab; treeC.x = 1e9; } }
  if (Math.hypot(P.pos.x - treeC.x, P.pos.z - treeC.z) > 50) rebuildTrees(P.pos.x + P.fwd.x * 40, P.pos.z + P.fwd.z * 40);
  if (Math.hypot(P.pos.x - farC.x, P.pos.z - farC.z) > 220) rebuildFar(P.pos.x + P.fwd.x * 150, P.pos.z + P.fwd.z * 150);
  sun.target.position.copy(P.pos); sun.position.copy(P.pos).addScaledVector(sunDir, 800);
  // camera
  if (P.mode === 'perched' || P.mode === 'final') {
    orbitA += dt * 0.1; tmp.set(P.pos.x + Math.sin(orbitA) * 4.2, P.pos.y + 1.2, P.pos.z + Math.cos(orbitA) * 4.2); camPos.lerp(tmp, 1 - Math.exp(-dt * 1.6));
    look.lerp(tmp2.copy(P.pos).setY(P.pos.y + 0.3), 1 - Math.exp(-dt * 4));
  } else {
    const cd = 1.5 * sp.scale;
    tmp.copy(P.pos).addScaledVector(P.fwd, -cd).add(tmp2.set(0, 0.95, 0)); camPos.lerp(tmp, 1 - Math.exp(-dt * 9));
    const cf = floorAt(camPos.x, camPos.z) - 0.5; if (camPos.y < cf && P.pos.y > cf) camPos.y = cf;
    look.lerp(tmp.copy(P.pos).addScaledVector(P.fwd, 5).add(tmp2.set(0, 0.5, 0)), 1 - Math.exp(-dt * 12));
  }
  camera.position.copy(camPos); camera.lookAt(look); camera.rotateZ(P.roll * 0.35);
  if (dbgCam) { camera.position.copy(P.pos).add(dbgCam); camera.up.set(0, 1, 0); camera.lookAt(P.pos); }
  trip += ((tripOn ? 1 : 0) - trip) * Math.min(1, dt * 0.35); if (!tripOn && trip < 0.002) trip = 0;
  camera.fov = 65 + trip * (10 + 5 * Math.sin(T * 0.4)) + clamp((P.speed - sp.speed) * 0.3, -3, 10); camera.updateProjectionMatrix();
  sky.position.copy(camera.position); rainMat.uniforms.cam.value.copy(camera.position);
  skyMat.uniforms.time.value = waterMat.uniforms.time.value = compMat.uniforms.time.value = windU.uTime.value = T;
  skyMat.uniforms.uT.value = compMat.uniforms.uT.value = trip;
  if (AC) { tripBus.gain.value = trip * 0.5; padF.frequency.value = 500 + trip * 900 + 200 * Math.sin(T * 0.1); }
}
function render() {
  const sp = SPECIES[speciesKey];
  if (gfxHigh) renderReflection();
  renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
  let src = rtScene.texture;
  if (gfxHigh) { aoMat.uniforms.th.value = Math.tan(camera.fov * Math.PI / 360); pass(aoMat, aoRT); litMat.uniforms.tScene.value = src; pass(litMat, litRT); src = litRT.texture; }
  compMat.uniforms.tScene.value = src; compMat.uniforms.tPrev.value = fbA.texture; pass(compMat, fbB);
  if (gfxHigh) {
    brightMat.uniforms.tex.value = fbB.texture; pass(brightMat, blA);
    const bu = blurMat.uniforms, blur = (a, b, x, y) => { bu.tex.value = a.texture; bu.dir.value.set(x, y); pass(blurMat, b); };
    blur(blA, blB, 1 / blA.width, 0); blur(blB, blA, 0, 1 / blA.height); blur(blA, blD, 1 / blC.width, 0); blur(blD, blC, 0, 1 / blC.height); blur(blC, blD, 2 / blC.width, 0); blur(blD, blC, 0, 2 / blC.height);
  }
  outMat.uniforms.tex.value = fbB.texture; pass(outMat, null);
  [fbA, fbB] = [fbB, fbA];
  if ((statT -= 0.016) < 0) {
    statT = 0.3; const autoOn2 = auto && T - lastManual > 3; let fc = 0, nd = 1e9, nn = null; npcs.forEach(n => { if (n.state === 'follow') fc++; else { const d = n.pos.distanceTo(P.pos); if (d < nd) { nd = d; nn = n; } } });
    let dir = ''; if (nn) { const a = wrap(Math.atan2(-(nn.pos.x - P.pos.x), -(nn.pos.z - P.pos.z)) - P.yaw); dir = Math.abs(a) < 0.5 ? 'ahead' : Math.abs(a) > 2.4 ? 'behind' : a > 0 ? 'to your left' : 'to your right'; }
    const st = P.mode === 'perched' ? (P.perch && P.perch.fruit ? 'Feeding \u00b7 ' + (P.food || 0) + ' eaten' : P.perch && P.perch.lick ? 'Eating clay' : 'Perched') : P.mode === 'toPerch' || P.mode === 'final' ? 'Coming in to land' : P.eff < 0.05 ? (P.th > 0.8 ? 'Soaring on a thermal' : 'Gliding') : 'Flapping';
    statsEl.innerHTML = `${sp.name} &middot; ${st}<br>${Math.round(P.pos.y)} m &middot; ${Math.round(P.speed * 3.6)} km/h &middot; ${P.vel.y >= 0 ? '+' : ''}${P.vel.y.toFixed(1)} m/s<br>${WXN[wxCur]} &middot; wind ${Math.round(W.wind * W.gust * 3.6)} km/h<br>` + (fc ? `Flying with ${fc} macaw${fc > 1 ? 's' : ''}<br>` : '') + (nn ? `Wild macaws ${Math.round(nd)} m ${dir}${nn.ps === 3 ? ' (perched)' : ''}` : '') + (autoOn2 ? '<br><i>zen autopilot</i>' : '');
  }
}
setSpecies(Q.get('bird') || 'macaw');
if (Q.get('trip')) { tripOn = true; trip = 1; $('trip').classList.add('on'); }
if (Q.get('auto')) $('start').remove();
if (Q.get('at')) { const [x, y, z, yw] = Q.get('at').split(',').map(Number); P.pos.set(x, y, z); P.yaw = yw || 0; P.vel.set(-Math.sin(P.yaw) * 20, 0, -Math.cos(P.yaw) * 20); camPos.copy(P.pos); }
if (Q.get('nozen')) setZen(false);
if (TOD[Q.get('tod')]) { setTod(Q.get('tod')); const t = TOD[todCur]; Object.assign(TD, { el: t.el, sk: t.sk, ak: t.ak, night: t.night, glow: t.glow }); TD.sc.set(t.sc); TD.tint.set(t.tint); TD.zt.set(t.zt); }
if (Q.get('wx')) { setWx(Q.get('wx')); Object.assign(W, WX[wxCur]); Wfc.set(WX[wxCur].fc); Wzen.set(WX[wxCur].zen); }
if (Q.get('land')) requestLand();
if (Q.get('perch')) P.nextPerch = +Q.get('perch');
if (Q.get('follow')) npcs.slice(0, 6).forEach(n => { n.state = 'follow'; n.pos.copy(P.pos).add(new V3(Math.random() * 6 - 3, 1, 4)); }), reslot();
if (Q.get('hide')) document.body.classList.add('hide');
let aboveCanopy = false;
initNature({ above: () => aboveCanopy, q: () => gfxHigh ? 1 : 0.55, scene, groundH, floorAt, riverX, cityM, nearRoad, hash2, toast, fwd: P.fwd, dirty: () => { treeC.x = 1e9; }, lickNear: (x, z) => LICKS.some(L => Math.abs(z - L.z) < 140), fwdFix: { capy: 0, jag: 0, toucan: 0, dolphin: 0 }, pitchSign: { dolphin: 1 } });
window.__aud = () => ({ state: AC && AC.state, macaw: SMP.macaw.length, forest: !!SMP.forest, howler: !!SMP.howler, playing: macawN });
window.__dbg = { natureDbg, spix, fruit: () => [fruitM.count, P.food, P.perch && P.perch.fruit],  requestLand, travel, P, npcs, camPos, camera, step, W, anchors, render, renderer, info: () => renderer.info.render.calls + " tris " + renderer.info.render.triangles };
for (let i = 0, n = +(Q.get('warp') || 0) * 30; i < n; i++) { if (Q.get('keys')) for (const k of Q.get('keys').split(',')) keys[k] = (i > n - 60); step(1 / 30); }
requestAnimationFrame(frame);
