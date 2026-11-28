// Distant space scene rendered behind the station (seen through window openings).
import * as THREE from '../vendor/three.module.js';
import { canvas } from './textures.js';
import { mulberry } from './maze.js';

const R = mulberry(777);

function bandTex() {
  const [c, g] = canvas(1024, 512);
  const cols = ['#d9b98c', '#b9865a', '#e8d4b0', '#a8673d', '#cfa577', '#8f5634', '#e2c9a0'];
  let y = 0;
  while (y < 512) { const h = 6 + R() * 40; g.fillStyle = cols[Math.floor(R() * cols.length)]; g.fillRect(0, y, 1024, h); y += h; }
  // turbulence
  const d = g.getImageData(0, 0, 1024, 512), p = d.data, src = new Uint8ClampedArray(p);
  for (let yy = 0; yy < 512; yy++) for (let x = 0; x < 1024; x++) {
    const off = Math.round(Math.sin(x * 0.02 + yy * 0.05) * 3 + Math.sin(x * 0.007 + yy * 0.11) * 5);
    const sy = Math.min(511, Math.max(0, yy + off)); const i = (yy * 1024 + x) * 4, j = (sy * 1024 + x) * 4;
    const n = (R() - 0.5) * 10; p[i] = src[j] + n; p[i + 1] = src[j + 1] + n; p[i + 2] = src[j + 2] + n;
  }
  g.putImageData(d, 0, 0);
  g.fillStyle = 'rgba(160,70,40,0.8)'; g.beginPath(); g.ellipse(620, 300, 50, 22, 0, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ringTex() {
  const [c, g] = canvas(512, 8);
  for (let x = 0; x < 512; x++) { const a = (0.3 + 0.7 * Math.abs(Math.sin(x * 0.11) * Math.sin(x * 0.033))) * (x < 30 || x > 490 ? 0.2 : 1) * (x > 300 && x < 320 ? 0.05 : 1); g.fillStyle = `rgba(${200 + R() * 40},${180 + R() * 30},${150 + R() * 30},${a})`; g.fillRect(x, 0, 1, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function earthTex() {
  const [c, g] = canvas(512, 256);
  g.fillStyle = '#1d4f8f'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 26; i++) { g.fillStyle = R() < 0.5 ? '#3f7a3a' : '#7a6b42'; g.beginPath(); g.ellipse(R() * 512, 40 + R() * 176, 15 + R() * 50, 8 + R() * 30, R() * 3, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 60; i++) { g.beginPath(); g.ellipse(R() * 512, R() * 256, 10 + R() * 40, 2 + R() * 6, R() * 0.5, 0, 7); g.fill(); }
  g.fillStyle = '#eef'; g.fillRect(0, 0, 512, 14); g.fillRect(0, 242, 512, 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function moonTex() {
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#8a8a86'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 120; i++) { const r = 1 + R() * 9; const x = R() * 256, y = R() * 128; g.fillStyle = 'rgba(40,40,40,0.35)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = 'rgba(230,230,230,0.2)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.7, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function glowTex(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,200,120,0)') {
  const [c, g] = canvas(128, 128); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.2, inner.replace(/[\d.]+\)$/, '0.6)')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
function nebulaTex(h) {
  const [c, g] = canvas(256, 256);
  for (let i = 0; i < 40; i++) { const x = 128 + (R() - 0.5) * 140, y = 128 + (R() - 0.5) * 140, r = 30 + R() * 70; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `hsla(${h + R() * 40},85%,62%,0.16)`); gr.addColorStop(1, 'hsla(0,0%,0%,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  return new THREE.CanvasTexture(c);
}

function makeShip(scale, hullMat, glowMat, navMats) {
  const s = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); s.add(m); return m; };
  const type = Math.floor(R() * 3);
  if (type === 0) { // long freighter
    add(new THREE.BoxGeometry(4, 3, 30), hullMat, 0, 0, 0);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(6, 5, 4), hullMat, 0, 0, -10 + i * 6);
    add(new THREE.CylinderGeometry(1.5, 2.2, 3, 8), hullMat, 0, 0, 16, Math.PI / 2);
    add(new THREE.BoxGeometry(3, 2, 4), hullMat, 0, 2.4, 12);
  } else if (type === 1) { // fighter/shuttle
    add(new THREE.ConeGeometry(2, 12, 6), hullMat, 0, 0, -2, -Math.PI / 2);
    add(new THREE.BoxGeometry(14, 0.5, 4), hullMat, 0, 0, 2);
    add(new THREE.BoxGeometry(0.5, 3, 3), hullMat, 0, 1.5, 3);
  } else { // cruiser
    add(new THREE.CylinderGeometry(3, 4, 26, 10), hullMat, 0, 0, 0, Math.PI / 2);
    add(new THREE.TorusGeometry(7, 0.8, 6, 18), hullMat, 0, 0, 4);
    add(new THREE.BoxGeometry(2, 6, 8), hullMat, 0, 3, -6);
  }
  const g = new THREE.Sprite(glowMat); g.scale.set(8, 8, 1); g.position.set(0, 0, 16 + (type === 1 ? -11 : 1.5)); s.add(g);
  const navs = [];
  for (const [x, m] of [[-5, navMats[0]], [5, navMats[1]]]) { const n = new THREE.Sprite(m); n.scale.set(3, 3, 1); n.position.set(x, 0, 0); s.add(n); navs.push(n); }
  s.userData.navs = navs;
  s.scale.setScalar(scale);
  return s;
}

export function buildSpace() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010103);
  const camera = new THREE.PerspectiveCamera(70, 1, 1, 6000);
  // stars
  for (const [count, size] of [[6000, 1.2], [1500, 2.0], [250, 3.2]]) {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      let x, y, z, l; do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; l = x * x + y * y + z * z; } while (l > 1 || l < 0.01);
      l = Math.sqrt(l); // galactic band bias
      if (R() < 0.35) y *= 0.15;
      const v = new THREE.Vector3(x, y, z).normalize().multiplyScalar(4000);
      pos.set([v.x, v.y, v.z], i * 3);
      const t = R(); const c = t < 0.15 ? [0.7, 0.8, 1] : t < 0.3 ? [1, 0.85, 0.7] : [1, 1, 1]; const b = 0.4 + R() * 0.6;
      col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, depthWrite: false })));
  }
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebulaTex([260, 200, 320, 10, 180][i]), blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
    const d = new THREE.Vector3(R() * 2 - 1, (R() * 2 - 1) * 0.4, R() * 2 - 1).normalize().multiplyScalar(3500);
    sp.position.copy(d); sp.scale.setScalar(1500 + R() * 1500); scene.add(sp);
  }
  // Stronger colour in the directions the set-piece windows face (bridge -Z, dock +Z)
  const placeNeb = (h, x, y, z, scale, op = 1) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebulaTex(h), blending: THREE.AdditiveBlending, depthWrite: false, opacity: op }));
    sp.position.set(x, y, z); sp.scale.setScalar(scale); scene.add(sp);
  };
  placeNeb(280, -900, 280, -3100, 3400, 1);
  placeNeb(200, 700, 120, -2900, 2600, 1);
  placeNeb(310, -200, -80, -2700, 2200, 0.95);
  placeNeb(30, 400, 40, -2500, 1800, 0.85);
  placeNeb(195, 150, 180, 3000, 2800, 1);
  placeNeb(260, -600, -40, 2600, 2000, 0.9);
  // sun
  const sunDir = new THREE.Vector3(-0.6, 0.25, -0.75).normalize();
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(255,250,235,1)', 'rgba(255,190,110,0)'), blending: THREE.AdditiveBlending, depthWrite: false }));
  sun.position.copy(sunDir).multiplyScalar(3000); sun.scale.setScalar(700); scene.add(sun);
  const dl = new THREE.DirectionalLight(0xfff2e0, 3.2); dl.position.copy(sunDir); scene.add(dl);
  scene.add(new THREE.AmbientLight(0x223344, 0.25));

  // ringed gas giant
  const giant = new THREE.Group();
  const gp = new THREE.Mesh(new THREE.SphereGeometry(320, 64, 32), new THREE.MeshLambertMaterial({ map: bandTex() }));
  giant.add(gp);
  const rg = new THREE.RingGeometry(420, 720, 128, 1);
  const pos = rg.attributes.position, uv = rg.attributes.uv;
  for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getY(i)); uv.setXY(i, (r - 420) / 300, 0.5); }
  const ring = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ map: ringTex(), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2 + 0.35; giant.add(ring);
  giant.rotation.z = 0.35;
  giant.position.set(750, 160, -1750); scene.add(giant);
  // blue planet + moon
  const earth = new THREE.Mesh(new THREE.SphereGeometry(170, 48, 24), new THREE.MeshLambertMaterial({ map: earthTex() }));
  earth.position.set(-1500, 260, 900); scene.add(earth);
  const atmo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(120,180,255,0.0)', 'rgba(80,140,255,0)'), blending: THREE.AdditiveBlending, depthWrite: false }));
  const aTex = (() => { const [c, g] = canvas(256, 256); const gr = g.createRadialGradient(128, 128, 85, 128, 128, 128); gr.addColorStop(0, 'rgba(110,170,255,0.5)'); gr.addColorStop(0.3, 'rgba(110,170,255,0.15)'); gr.addColorStop(1, 'rgba(110,170,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); })();
  atmo.material.map = aTex; atmo.scale.setScalar(520); atmo.position.copy(earth.position); scene.add(atmo);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(45, 32, 16), new THREE.MeshLambertMaterial({ map: moonTex() }));
  scene.add(moon);
  // a third small red planet far away
  const mars = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.MeshLambertMaterial({ color: 0xa4553a }));
  mars.position.set(400, 500, 1900); scene.add(mars);

  // ships
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.6, metalness: 0.5 });
  const glowMat = new THREE.SpriteMaterial({ map: glowTex('rgba(150,210,255,1)', 'rgba(60,120,255,0)'), blending: THREE.AdditiveBlending, depthWrite: false });
  const navR = new THREE.SpriteMaterial({ map: glowTex('rgba(255,60,60,1)', 'rgba(255,0,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false });
  const navG = new THREE.SpriteMaterial({ map: glowTex('rgba(60,255,90,1)', 'rgba(0,255,0,0)'), blending: THREE.AdditiveBlending, depthWrite: false });
  const ships = [];
  for (let i = 0; i < 9; i++) {
    const s = makeShip(1 + R() * 1.5, hullMat, glowMat, [navR, navG]);
    const ang = R() * Math.PI * 2, dist = 220 + R() * 500, h = (R() - 0.5) * 220;
    const center = new THREE.Vector3(Math.cos(ang) * dist, h, Math.sin(ang) * dist);
    const dir = new THREE.Vector3(R() - 0.5, (R() - 0.5) * 0.2, R() - 0.5).normalize();
    ships.push({ s, center, dir, speed: 4 + R() * 10, span: 600, phase: R() * 600 });
    scene.add(s);
  }
  // distant mothership
  const mother = new THREE.Group();
  const mm = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.8, metalness: 0.4 });
  mother.add(new THREE.Mesh(new THREE.BoxGeometry(40, 18, 260), mm));
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(70, 10, 20), mm); b.position.z = -100 + i * 40; mother.add(b); }
  const lights = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 300 }, (_, i) => [(R() - 0.5) * 70, (R() - 0.5) * 18, (R() - 0.5) * 260]).flat(), 3)), new THREE.PointsMaterial({ color: 0xffe0a0, size: 1.5, sizeAttenuation: false }));
  mother.add(lights);
  mother.position.set(-900, -250, -1300); mother.rotation.y = 0.8; scene.add(mother);

  let time = 0;
  function update(dt) {
    time += dt;
    gp.rotation.y += dt * 0.004;
    earth.rotation.y += dt * 0.01;
    const ma = time * 0.02;
    moon.position.set(earth.position.x + Math.cos(ma) * 330, earth.position.y + Math.sin(ma) * 60, earth.position.z + Math.sin(ma) * 330);
    for (const sh of ships) {
      const u = ((time * sh.speed + sh.phase) % sh.span) - sh.span / 2;
      sh.s.position.copy(sh.center).addScaledVector(sh.dir, u);
      sh.s.lookAt(sh.s.position.clone().sub(sh.dir));
      const blink = Math.sin(time * 3 + sh.phase) > 0.7;
      for (const n of sh.s.userData.navs) n.visible = blink;
    }
    mother.rotation.y += dt * 0.002;
  }
  return { scene, camera, update };
}
