import * as THREE from '../vendor/three.module.js';
import { generateDeck, SOLID, VOID, DOOR, ROOM, LIFTS } from './maze.js';
import { buildDeck, S, WH } from './world.js';
import * as TX from './textures.js';
import { ShipAudio } from './audio.js';
import { buildSpace } from './space.js';
import { AdManager, httpUrl } from './ads.js';

const NUM_DECKS = 3;
const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

function detectMobile() {
  const q = params.get('mobile');
  if (q === '1') return true;
  if (q === '0') return false;
  try {
    const s = localStorage.getItem('kestrel-mode');
    if (s === 'mobile') return true;
    if (s === 'pc') return false;
  } catch (e) {}
  const touch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  const small = !!(window.matchMedia && matchMedia('(max-width: 820px)').matches);
  return !!(touch || coarse || small);
}
function setMode(next, reload = true) {
  try { localStorage.setItem('kestrel-mode', next ? 'mobile' : 'pc'); } catch (e) {}
  if (!reload) return;
  const u = new URL(location.href);
  u.searchParams.set('mobile', next ? '1' : '0');
  location.replace(u.href);
}
const mobile = detectMobile();
document.body.classList.add(mobile ? 'mobile' : 'pc');
document.body.classList.toggle('portrait', innerHeight > innerWidth);
document.body.classList.toggle('landscape', innerWidth >= innerHeight);
if ($('start-label')) $('start-label').textContent = mobile ? 'TAP TO START' : 'CLICK TO START';
if ($('start-label-top')) $('start-label-top').style.display = mobile ? 'block' : 'none';

// ---------- renderer / scenes ----------
const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.1 : 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.autoClear = false;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x040507, mobile ? 4 : 5, mobile ? 30 : 46);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, mobile ? 42 : 70);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0x8a98a8, 0x141414, 0.55));
const roomFill = new THREE.AmbientLight(0x8eb4d0, 0);
scene.add(roomFill);
const FOG_NEAR = mobile ? 4 : 5, FOG_FAR = mobile ? 30 : 46;
const POOL = mobile ? 4 : 8;
const CULL_DIST = mobile ? 36 : 62;
const LIGHT_RANGE = mobile ? 140 : 260;
const pool = [];
for (let i = 0; i < POOL; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 2); scene.add(l); pool.push(l); }
const space = buildSpace();
const screens = new TX.Screens();
const audio = new ShipAudio();

// ---------- materials ----------
function makeMats() {
  const cache = new Map();
  const L = (o) => new THREE.MeshLambertMaterial(o);
  const Bm = (o) => new THREE.MeshBasicMaterial(o);
  const roomStripe = { computer: '#2f7fc4', quarters: '#b8742e', supply: '#c9a227', engineering: '#c4492f', mess: '#4f9a4a', medbay: '#d8d8d8', lift: '#30e8ff', bridge: '#3b5f9e', dock: '#3aa0d8', reactor: '#20c8c0', cryo: '#6aa8d0' };
  const defs = {
    floorGrate: () => L({ map: TX.tex(TX.floorGrate()) }),
    floorPlate: () => L({ map: TX.tex(TX.floorPlate()) }),
    floorDark: () => { const t = TX.tex(TX.floorPlate()); return L({ map: t, color: 0x8a94a0, emissive: 0x405060, emissiveMap: t, emissiveIntensity: 0.25 }); },
    ceil: () => L({ map: TX.tex(TX.ceilingGrate()) }),
    ceilRoom: () => L({ map: TX.tex(TX.ceilingGrate()), color: 0xaaaaaa }),
    hull: () => L({ map: TX.tex(TX.hull()) }),
    frame: () => L({ color: 0x2b2f33 }),
    glass: () => Bm({ color: 0x9fc4e8, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }),
    pipe: () => L({ color: 0xc9cbc8 }),
    pipeDark: () => L({ color: 0x6d7175 }),
    cable: () => L({ color: 0x121314 }),
    darkMetal: () => L({ color: 0x33373b }),
    metal: () => L({ color: 0x80868c }),
    brass: () => new THREE.MeshStandardMaterial({ color: 0xc2a15a, metalness: 0.8, roughness: 0.35 }),
    cabinet: () => L({ color: 0xa3a6a2 }),
    bulkhead: () => L({ color: 0x575d63 }),
    hatch: () => L({ color: 0x8b9094 }),
    scorch: () => L({ color: 0x2e2620, emissive: 0x401800, emissiveIntensity: 0.4 }),
    ledG: () => Bm({ color: 0x30ff70 }), ledR: () => Bm({ color: 0xff3030 }), ledA: () => Bm({ color: 0xffb030 }),
    keys: () => Bm({ color: 0x3fa9ff }),
    lampWarm: () => Bm({ color: 0xffd08a }),
    holo: () => Bm({ color: 0x40c8ff, transparent: true, opacity: 0.8 }),
    reactor: () => Bm({ color: 0x60e8ff }),
    liftPad: () => Bm({ map: TX.tex(TX.liftPad()), toneMapped: false }),
    rack: () => L({ map: TX.tex(TX.rack()), emissive: 0xffffff, emissiveMap: TX.tex(TX.rack()), emissiveIntensity: 0.6 }),
    locker: () => L({ map: TX.tex(TX.locker()) }),
    door: () => L({ map: TX.tex(TX.door()) }),
    hazard: () => L({ map: TX.tex(TX.hazardTex()) }),
    hazardV: () => L({ color: 0x9c7a26 }),
    mattress: () => L({ color: 0x8e9aa6 }), pillow: () => L({ color: 0xe6e2d8 }),
    blanket0: () => L({ color: 0x2c4f7c }), blanket1: () => L({ color: 0x7c2c2c }), blanket2: () => L({ color: 0x3e6b3a }),
    sheet: () => L({ color: 0xe9eef2 }),
    table: () => L({ color: 0x6f665a }), mug: () => L({ color: 0xd04a2a }), book: () => L({ color: 0x2a5d9c }),
    plantPot: () => L({ color: 0x9c5b34 }), plant: () => L({ color: 0x2f8a3a }),
    chair: () => L({ color: 0x2c3036 }), captainChair: () => L({ color: 0x7a2a2e, emissive: 0x2a1014, emissiveIntensity: 0.18 }),
    adPoster: () => L({ color: 0xffffff, transparent: true, alphaTest: 0.3, depthWrite: true, emissive: 0xffffff, emissiveIntensity: 0.22 }),
    shelf: () => L({ color: 0x5e646a }), cardboard: () => L({ color: 0x9b7a4e }),
    barrel: () => L({ map: TX.tex(TX.barrel()) }),
    liftTrim: () => Bm({ color: 0x40f0ff, toneMapped: false }),
    liftBulk: () => L({ color: 0x24505a }),
    liftDoor: () => L({ map: TX.tex(TX.liftDoor()), emissive: 0x0a3a44 }),
    liftBeam: () => Bm({ map: TX.tex(TX.beamTex()), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    liftCore: () => Bm({ map: TX.tex(TX.beamTex()), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    ceilHangar: () => L({ map: TX.tex(TX.ceilingGrate()), color: 0xb0c0d0, emissive: 0x304050, emissiveIntensity: 0.22 }),
    ceilBridge: () => L({ map: TX.tex(TX.ceilingGrate()), color: 0xc0d0e0, emissive: 0x406080, emissiveIntensity: 0.32 }),
    force: () => { const t = TX.tex(TX.forceTex()); t.wrapS = t.wrapT = THREE.RepeatWrapping; return Bm({ map: t, color: 0xd0ffff, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); },
    frost: () => Bm({ map: TX.tex(TX.frostTex()), transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, color: 0xd8f4ff, toneMapped: false }),
    vitals: () => Bm({ map: TX.tex(TX.vitalsTex()), toneMapped: false }),
    cryoSign: () => Bm({ map: TX.tex(TX.cryoSign()), toneMapped: false }),
    warnHolo: () => Bm({ map: TX.tex(TX.warnHolo()), transparent: true, opacity: 0.92, toneMapped: false, side: THREE.DoubleSide }),
    guide: () => Bm({ map: TX.tex(TX.guideTex()), toneMapped: false, color: 0xa8ffff }),
    dockSign: () => Bm({ map: TX.tex(TX.dockSign()), toneMapped: false }),
    reactorCore: () => Bm({ color: 0x40e8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    reactorGlow: () => Bm({ color: 0xb8ffff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    reactorPulse: () => Bm({ color: 0xe8ffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    reactorBase: () => L({ color: 0x1a2a30, emissive: 0x103038, emissiveIntensity: 0.5 }),
    hangarPad: () => L({ color: 0x6a7580, emissive: 0x2a3848, emissiveIntensity: 0.35 }),
    fighterHull: () => { const t = TX.tex(TX.fighterHull(), 3); t.anisotropy = 4; return L({ map: t, color: 0xe8eef4, emissive: 0x2a3844, emissiveMap: t, emissiveIntensity: 0.22 }); },
    fighterAccent: () => L({ color: 0x3a4650, emissive: 0x102028, emissiveIntensity: 0.15 }),
    canopy: () => Bm({ color: 0x7ae0ff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    engineGlow: () => Bm({ color: 0x9cffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    mist: () => Bm({ color: 0xb8e0ff, transparent: true, opacity: 0.28, depthWrite: false }),
    sleeper: () => L({ color: 0xc0c8d2, emissive: 0x5080a8, emissiveIntensity: 0.5 }),
    cryoShell: () => L({ color: 0x3a4a58, emissive: 0x1a4060, emissiveIntensity: 0.55 }),
    coveLight: () => Bm({ color: 0x6ec4dc, toneMapped: false }),
    daisRing: () => Bm({ color: 0x2a5870, toneMapped: false }),
    coveWarm: () => Bm({ color: 0xb8d0e4, toneMapped: false }),
    bridgeDais: () => { const t = TX.tex(TX.floorPlate()); return L({ map: t, color: 0x6a7888, emissive: 0x1a3040, emissiveMap: t, emissiveIntensity: 0.2 }); },
    holoVol: () => Bm({ color: 0x50d8ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    holoGlow: () => Bm({ color: 0xa0f0ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    floorCryo: () => { const t = TX.tex(TX.floorPlate()); return L({ map: t, color: 0x46566a, emissive: 0x0e2a44, emissiveMap: t, emissiveIntensity: 0.35 }); },
    cryoMist: () => Bm({ color: 0x5ab0e8, transparent: true, opacity: 0.13, depthWrite: false }),
    podBase: () => L({ map: TX.tex(TX.podBaseTex()), color: 0xcfd8e2, emissive: 0x0c2a40, emissiveMap: TX.tex(TX.podBaseTex()), emissiveIntensity: 0.35 }),
    podLid: () => Bm({ map: TX.tex(TX.podLidTex()), color: 0xd8f4ff, transparent: true, opacity: 0.9, toneMapped: false }),
    cryoGrate: () => L({ map: TX.tex(TX.cryoGrateTex()), emissive: 0x0a4a66, emissiveMap: TX.tex(TX.cryoGrateTex()), emissiveIntensity: 0.9 }),
    cryoConsole: () => Bm({ map: TX.tex(TX.cryoConsoleTex()), toneMapped: false }),
    bodyHolo: () => Bm({ map: TX.tex(TX.bodyHoloTex()), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    podGlow: () => Bm({ color: 0x50e0ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    flood: () => Bm({ color: 0xf2f8ff, toneMapped: false }),
    strutLight: () => Bm({ color: 0x80f0ff, toneMapped: false }),
  };
  const mats = {
    get(key) {
      if (cache.has(key)) return cache.get(key);
      let m;
      if (defs[key]) m = defs[key]();
      else if (key.startsWith('wallCorr')) m = L({ map: TX.tex(TX.wallCorridor(+key.slice(8))) });
      else if (key.startsWith('wall_')) {
        const t = key.slice(5);
        const base = t === 'bridge' ? '#7f8a96' : t === 'supply' ? '#9a9a90' : t === 'dock' ? '#6a7580' : t === 'reactor' ? '#4a555c' : t === 'cryo' ? '#6a8298' : '#aeb1ad';
        const mp = TX.tex(TX.wallRoom(roomStripe[t] || '#777', base));
        const em = t === 'bridge' ? 0.38 : t === 'reactor' ? 0.18 : t === 'cryo' ? 0.16 : t === 'dock' ? 0.2 : 0;
        const emCol = t === 'reactor' ? 0x206070 : t === 'dock' ? 0x5080a0 : 0x80b0d0;
        m = em ? L({ map: mp, emissive: emCol, emissiveMap: mp, emissiveIntensity: em }) : L({ map: mp });
      }
      else if (key.startsWith('screenK')) m = Bm({ map: screens.items[+key.slice(7) % screens.items.length].t });
      else if (key.startsWith('liftSign')) m = Bm({ map: TX.tex(TX.liftSign(key.slice(8))), toneMapped: false });
      else if (key.startsWith('wayX')) m = Bm({ map: TX.tex(TX.destSign(key)), toneMapped: false });
      else if (key.startsWith('way')) m = Bm({ map: TX.tex(TX.waySign(key[3], key[4])), toneMapped: false });
      else if (key.startsWith('doorSign_')) m = Bm({ map: TX.tex(TX.doorSign(key.slice(9))), toneMapped: false });
      else if (key.startsWith('crate')) m = L({ map: TX.tex(TX.crate(+key.slice(5))) });
      else if (key.startsWith('poster')) m = Bm({ map: TX.tex(TX.poster(+key.slice(6))), color: 0xbbbbbb });
      else if (key.startsWith('photo')) m = L({ map: TX.tex(TX.photo(+key.slice(5))) });
      else if (key.startsWith('deckSign')) { const d = +key.slice(8); m = Bm({ map: TX.tex(TX.sign('DECK ' + (d + 1), d === NUM_DECKS - 1 ? 'BRIDGE LEVEL' : 'E:UP  Q:DOWN')) }); }
      else { console.warn('missing material', key); m = L({ color: 0xff00ff }); }
      cache.set(key, m); return m;
    },
    lightPanel: Bm({ color: 0xffffff, toneMapped: false }),
    amber: Bm({ color: 0xffa040, toneMapped: false }),
    beacon: Bm({ color: 0xffffff, toneMapped: false }),
    holoWire: Bm({ color: 0x40c8ff, wireframe: true, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  return mats;
}
const ads = new AdManager({ mobile, params });
const mats = makeMats();
mats.mobile = mobile;
mats.ads = ads;
new THREE.TextureLoader().load('assets/adboard-racer.webp', (t) => {
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  const m = mats.get('adPoster');
  m.map = t; m.emissiveMap = t; m.needsUpdate = true;
});

// ---------- decks ----------
const decks = [];
function getDeck(i) {
  if (!decks[i]) {
    const D = generateDeck(i, NUM_DECKS);
    const W = buildDeck(D, mats, screens.items.length, { mobile });
    W.group.visible = false; scene.add(W.group);
    for (const fx of W.fixtures) if (fx.inst && fx.inst.mesh) fx.inst.mesh.setColorAt(fx.inst.index, fx.inst.color);
    W.ceilMesh && (W.ceilMesh.instanceColor.needsUpdate = true);
    W.doorAt = new Map(W.doors.map((d) => [D.I(d.x, d.y), d]));
    W.dyn = W.fixtures.filter((f) => f.inst && f.inst.mesh && f.mode !== 'steady');
    decks[i] = W;
    ads.attachDeck(W);
  }
  return decks[i];
}

// ---------- player ----------
const player = { deck: 1, x: 0, z: 0, yaw: 0, pitch: 0, bob: 0, stepAcc: 0, lastTile: -1 };
let cur = null;
function setDeck(i) {
  if (cur) cur.group.visible = false;
  cur = getDeck(i); cur.group.visible = true; player.deck = i;
  resetSparks();
}
function spawn() {
  setDeck(1);
  const D = cur.D; const c = D.W / 2;
  // start in crew quarters a moderate walk (~10-22 tiles) from the nearest lift
  const qs = D.alive.filter((r) => r.type === 'quarters' && r.doors.length);
  const dl = (r) => cur.ldist[D.I(r.doors[0].x, r.doors[0].y)];
  const q = qs.slice().sort((a, b) => Math.abs(dl(a) - 15) - Math.abs(dl(b) - 15))[0];
  const d = q.doors[0]; const dcx = (d.x + 0.5) * S, dcz = (d.y + 0.5) * S;
  const inx = Math.sign((q.x + q.w / 2) * S - dcx) * (d.axis === 'x' ? 1 : 0), inz = Math.sign((q.y + q.h / 2) * S - dcz) * (d.axis === 'z' ? 1 : 0);
  player.x = dcx + inx * 4.4; player.z = dcz + inz * 4.4; collide(player);
  const dx = dcx - player.x, dz = dcz - player.z;
  player.yaw = Math.atan2(-dx, -dz);
}

// ---------- input ----------
const keys = new Set();
let started = false, mapOn = false, locked = false;
let revealMap = false;
try { revealMap = localStorage.getItem('kestrel-reveal-map') === '1'; } catch (e) {}
function applyRevealUI() {
  for (const id of ['reveal-map', 'reveal-map-help']) { const el = $(id); if (el) el.checked = revealMap; }
}
function setReveal(on) {
  revealMap = !!on;
  try { localStorage.setItem('kestrel-reveal-map', revealMap ? '1' : '0'); } catch (e) {}
  applyRevealUI();
  if (mapOn) drawMap();
}
function toggleReveal() { setReveal(!revealMap); }
let announceOn = true;
try { announceOn = localStorage.getItem('kestrel-announcements') !== '0'; } catch (e) {}
function applyAnnounceUI() {
  for (const id of ['announce-on', 'announce-on-help']) { const el = $(id); if (el) el.checked = announceOn; }
}
function setAnnounce(on) {
  announceOn = !!on;
  try { localStorage.setItem('kestrel-announcements', announceOn ? '1' : '0'); } catch (e) {}
  applyAnnounceUI();
}
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Space', 'PageUp', 'PageDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyF') { e.preventDefault(); if (!e.repeat) toggleReveal(); return; }
  if (!started) { if (e.code !== 'Tab') start(); return; }
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'KeyM') { audio.setMuted(!audio.muted); $('mute').textContent = audio.muted ? '🔇 muted (M)' : ''; }
  if (e.code === 'Tab' || e.code === 'KeyN') { mapOn = !mapOn; $('map').style.display = mapOn ? 'block' : 'none'; }
  if (e.code === 'KeyE' || e.code === 'PageUp') tryLift(1);
  if (e.code === 'KeyQ' || e.code === 'PageDown') tryLift(-1);
  if (e.code === 'KeyH') $('hint').classList.toggle('hidden');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
$('overlay').addEventListener('click', (e) => { if (e.target.closest('[data-no-start]')) return; start(true); });
for (const id of ['start-label', 'start-label-top']) {
  const el = $(id);
  if (el) el.addEventListener('click', (e) => { e.stopPropagation(); start(true); });
}
const adRay = new THREE.Raycaster();
const adNdc = new THREE.Vector2();
let lastAdOpen = 0;
function screenToNdc(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  return { x: ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1, y: -((clientY - r.top) / Math.max(1, r.height)) * 2 + 1 };
}
function hitPoster(ndcX, ndcY, maxD = 12) {
  if (!cur || !cur.adHits || !cur.adHits.length) return null;
  adNdc.set(ndcX, ndcY);
  adRay.setFromCamera(adNdc, camera);
  const hits = adRay.intersectObjects(cur.adHits, false); // single-sided meshes: no hits from behind a wall
  for (const h of hits) {
    if (h.distance > maxD) break;
    const o = h.object;
    if (o.userData.adboard) { h.url = ads.boardUrl(); return h; }   // corridor poster -> the board
    if (o.userData.url) { h.url = o.userData.url; return h; }       // feed banner / flashing panel
  }
  return null;
}
function openAdboard(url) {
  const now = performance.now();
  if (now - lastAdOpen < 400) return false;
  const target = httpUrl(url);
  if (!target) return false;
  lastAdOpen = now;
  const w = window.open(target, '_blank', 'noopener,noreferrer');
  if (w) try { w.opener = null; } catch (e) {}
  if (document.pointerLockElement) document.exitPointerLock();
  return true;
}
function onViewClick(e) {
  if (!started) return;
  if (mobile) return;
  const aimed = locked ? hitPoster(0, 0) : hitPoster(...Object.values(screenToNdc(e.clientX, e.clientY)));
  if (aimed) { openAdboard(aimed.url); return; }
  if (!locked) { try { renderer.domElement.requestPointerLock(); } catch (err) {} }
}
renderer.domElement.addEventListener('click', onViewClick);

let lockHintTimer = 0;
function hideLockHint() {
  const el = $('lock-hint');
  if (!el) return;
  clearTimeout(lockHintTimer);
  el.style.transition = '';
  el.classList.remove('show');
}
function showLockHint() {
  if (mobile) return;
  const el = $('lock-hint');
  if (!el) return;
  clearTimeout(lockHintTimer);
  el.style.transition = 'none';
  el.classList.add('show');
  void el.offsetWidth;
  el.style.transition = '';
  lockHintTimer = setTimeout(() => el.classList.remove('show'), 3000);
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  if (locked && !mobile) showLockHint();
  else hideLockHint();
});
addEventListener('mousemove', (e) => {
  if (!locked || mobile) return;
  player.yaw -= e.movementX * 0.0022; player.pitch -= e.movementY * 0.0022;
  player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch));
});
function requestFS() {
  const el = document.documentElement;
  const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
  if (fn) { try { const p = fn.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
}
function start(fromClick) {
  if (started) return; started = true;
  $('overlay').classList.add('gone');
  audio.start();
  if (fromClick && mobile) requestFS();
  if (fromClick && !mobile) { try { renderer.domElement.requestPointerLock(); } catch (e) {} }
  paNext = time + 4 + Math.random() * 4;
}
function viewSize() {
  const vv = window.visualViewport;
  return { w: (vv && vv.width) || innerWidth, h: (vv && vv.height) || innerHeight };
}
function onResize() {
  const { w, h } = viewSize();
  document.body.classList.toggle('portrait', h > w);
  document.body.classList.toggle('landscape', w >= h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  space.camera.aspect = camera.aspect; space.camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.1 : 1.25));
}
addEventListener('resize', onResize);
if (window.visualViewport) visualViewport.addEventListener('resize', onResize);
$('switch-mob') && $('switch-mob').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); setMode(true); });
$('switch-pc') && $('switch-pc').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); setMode(false); });
$('switch-from-help') && $('switch-from-help').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); setMode(false); });
applyRevealUI();
applyAnnounceUI();
for (const id of ['reveal-map', 'reveal-map-help']) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener('click', (e) => e.stopPropagation());
  el.addEventListener('change', (e) => { e.stopPropagation(); setReveal(el.checked); });
}
for (const id of ['announce-on', 'announce-on-help']) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener('click', (e) => e.stopPropagation());
  el.addEventListener('change', (e) => { e.stopPropagation(); setAnnounce(el.checked); });
}
$('help-close') && $('help-close').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); $('help-sheet').classList.remove('open'); });
$('help-sheet') && $('help-sheet').addEventListener('click', (e) => {
  if (e.target !== $('help-sheet')) return;
  if (performance.now() - (+$('help-sheet').dataset.opened || 0) < 500) return;
  $('help-sheet').classList.remove('open');
});


// ---------- touch controls (mobile mode) ----------
const joy = { x: 0, y: 0, len: 0, active: false, id: null };
const look = { id: null, x: 0, y: 0 };
const pointerTap = new Map();
const JOY_R = 62;
function joyCenter() {
  const el = $('joy'); const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, rad: r.width / 2 };
}
function setJoyFrom(cx, cy, px, py, rad) {
  let dx = px - cx, dy = py - cy, len = Math.hypot(dx, dy);
  const max = Math.max(24, rad - 8);
  if (len > max) { dx *= max / len; dy *= max / len; len = max; }
  const nx = dx / max, ny = -dy / max;
  const dead = 0.12; const sc = len / max;
  joy.x = Math.abs(nx) < dead ? 0 : nx;
  joy.y = Math.abs(ny) < dead ? 0 : ny;
  joy.len = sc;
  joy.active = sc > dead;
  const k = $('joy-knob'); if (k) k.style.transform = `translate(${dx}px,${dy}px)`;
}
function resetJoy() { joy.x = joy.y = joy.len = 0; joy.active = false; joy.id = null; const k = $('joy-knob'); if (k) k.style.transform = ''; }
function isCtl(el) { return el && el.closest && el.closest('.mbtn, .switch, #help-sheet, [data-no-start]'); }
function onPtrDown(e) {
  if (!mobile || !started) return;
  if (isCtl(e.target)) return;
  pointerTap.set(e.pointerId, { x: e.clientX, y: e.clientY, drag: false });
  if ($('help-sheet') && $('help-sheet').classList.contains('open')) return;
  const x = e.clientX, y = e.clientY, { w } = viewSize();
  const jc = joyCenter();
  const nearJoy = Math.hypot(x - jc.x, y - jc.y) < jc.rad + 36 || x < w * 0.42;
  if (joy.id == null && nearJoy) {
    joy.id = e.pointerId; setJoyFrom(jc.x, jc.y, x, y, jc.rad);
    try { e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
    return;
  }
  if (look.id == null && x >= w * 0.42) {
    look.id = e.pointerId; look.x = x; look.y = y;
    try { e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  }
}
function onPtrMove(e) {
  if (!mobile) return;
  const tap = pointerTap.get(e.pointerId);
  if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 14) tap.drag = true;
  if (e.pointerId === joy.id) {
    const jc = joyCenter(); setJoyFrom(jc.x, jc.y, e.clientX, e.clientY, jc.rad); e.preventDefault();
  } else if (e.pointerId === look.id) {
    const dx = e.clientX - look.x, dy = e.clientY - look.y;
    look.x = e.clientX; look.y = e.clientY;
    player.yaw -= dx * 0.005; player.pitch -= dy * 0.004;
    player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch));
    e.preventDefault();
  }
}
function onPtrUp(e) {
  if (e.pointerId === joy.id) resetJoy();
  if (e.pointerId === look.id) look.id = null;
  const tap = pointerTap.get(e.pointerId);
  pointerTap.delete(e.pointerId);
  if (mobile && started && tap && !tap.drag && !isCtl(e.target)) {
    const ndc = screenToNdc(e.clientX, e.clientY);
    const aimedAd = hitPoster(ndc.x, ndc.y);
    if (aimedAd) openAdboard(aimedAd.url);
  }
}
const ptrOpts = { passive: false };
addEventListener('pointerdown', onPtrDown, ptrOpts);
addEventListener('pointermove', onPtrMove, ptrOpts);
addEventListener('pointerup', onPtrUp, ptrOpts);
addEventListener('pointercancel', onPtrUp, ptrOpts);
// iOS Safari sometimes needs touch events as well (and they must be cancelled to block scroll/zoom)
function copyTouch(fn) {
  return (e) => {
    if (!mobile) return;
    for (const t of e.changedTouches) {
      fn({ pointerId: t.identifier, clientX: t.clientX, clientY: t.clientY, target: e.target, pointerType: 'touch', preventDefault: () => e.preventDefault(), stopPropagation: () => e.stopPropagation() });
    }
    if (started) e.preventDefault();
  };
}
// only add touch aliases if pointer events might not fire (older iOS); pointer events already handle modern browsers
if (!window.PointerEvent) {
  addEventListener('touchstart', copyTouch(onPtrDown), ptrOpts);
  addEventListener('touchmove', copyTouch(onPtrMove), ptrOpts);
  addEventListener('touchend', copyTouch(onPtrUp), ptrOpts);
  addEventListener('touchcancel', copyTouch(onPtrUp), ptrOpts);
}
addEventListener('gesturestart', (e) => e.preventDefault());
addEventListener('contextmenu', (e) => { if (mobile) e.preventDefault(); });
function bindBtn(id, fn) {
  const el = $(id); if (!el) return;
  let last = 0;
  const fire = (e) => { e.preventDefault(); e.stopPropagation(); const now = performance.now(); if (now - last < 350) return; last = now; fn(e); };
  el.addEventListener('pointerup', fire);
  el.addEventListener('click', fire);
}
addEventListener('touchmove', (e) => {
  if (!mobile) return;
  if (e.target.closest && e.target.closest('.card')) return;
  e.preventDefault();
}, { passive: false });
bindBtn('btn-map', () => { mapOn = !mapOn; $('map').style.display = mapOn ? 'block' : 'none'; $('btn-map').classList.toggle('on', mapOn); });
bindBtn('btn-mute', () => { audio.setMuted(!audio.muted); $('btn-mute').classList.toggle('on', audio.muted); $('btn-mute').textContent = audio.muted ? 'Muted' : 'Mute'; $('mute').textContent = !mobile && audio.muted ? '🔇 muted (M)' : ''; });
bindBtn('btn-help', () => { const sh = $('help-sheet'); sh.classList.toggle('open'); if (sh.classList.contains('open')) sh.dataset.opened = String(performance.now()); });
bindBtn('btn-up', () => tryLift(1));
bindBtn('btn-down', () => tryLift(-1));

// ---------- collision ----------
const RAD = 0.32;
function solidTile(tx, ty) { const D = cur.D; if (tx < 0 || ty < 0 || tx >= D.W || ty >= D.H) return true; const g = D.grid[D.I(tx, ty)]; return g === SOLID || g === VOID; }
function pushBox(p, minx, maxx, minz, maxz) {
  const cx = Math.max(minx, Math.min(maxx, p.x)), cz = Math.max(minz, Math.min(maxz, p.z));
  const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
  if (d2 >= RAD * RAD) return;
  if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = cx + dx / d * RAD; p.z = cz + dz / d * RAD; }
  else {
    const l = p.x - minx, r = maxx - p.x, t = p.z - minz, b = maxz - p.z, m = Math.min(l, r, t, b);
    if (m === l) p.x = minx - RAD; else if (m === r) p.x = maxx + RAD; else if (m === t) p.z = minz - RAD; else p.z = maxz + RAD;
  }
}
function collide(p) {
  const D = cur.D;
  for (let it = 0; it < 2; it++) {
    const tx0 = Math.floor(p.x / S), ty0 = Math.floor(p.z / S);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const tx = tx0 + dx, ty = ty0 + dy;
      if (solidTile(tx, ty)) { pushBox(p, tx * S, tx * S + S, ty * S, ty * S + S); continue; }
      for (const b of cur.colliders[D.I(tx, ty)]) pushBox(p, b.minx, b.maxx, b.minz, b.maxz);
      if (D.grid[D.I(tx, ty)] === DOOR) {
        const dr = cur.doorAt.get(D.I(tx, ty));
        if (dr && dr.open < 0.8) { const hx = Math.abs(dr.lat.x) * 0.8 + Math.abs(dr.pas.x) * 0.12, hz = Math.abs(dr.lat.z) * 0.8 + Math.abs(dr.pas.z) * 0.12; pushBox(p, dr.c.x - hx, dr.c.x + hx, dr.c.z - hz, dr.c.z + hz); }
      }
    }
  }
}

// ---------- sparks ----------
const MAXP = 900;
const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3);
const parts = Array.from({ length: MAXP }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1 }));
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
const sparkTex = (() => { const [c, g] = TX.canvas(32, 32); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,220,150,0.8)'); gr.addColorStop(1, 'rgba(255,120,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const pMesh = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.06, map: sparkTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
pMesh.frustumCulled = false; scene.add(pMesh);
let pNext = 0;
function resetSparks() { for (const p of parts) p.life = 0; }
function burst(site) {
  const n = mobile ? 8 + Math.floor(Math.random() * 14) : 25 + Math.floor(Math.random() * 45);
  for (let i = 0; i < n; i++) {
    const p = parts[pNext]; pNext = (pNext + 1) % MAXP;
    p.x = site.p.x; p.y = site.p.y; p.z = site.p.z;
    const sp = 1.5 + Math.random() * 3.5;
    p.vx = site.n.x * sp * 0.8 + (Math.random() - 0.5) * 2.5; p.vz = site.n.z * sp * 0.8 + (Math.random() - 0.5) * 2.5; p.vy = Math.random() * 2.5 - 0.3;
    p.max = p.life = 0.4 + Math.random() * 0.9;
  }
  site.fx.level = 1;
}
function updateParticles(dt) {
  for (let i = 0; i < MAXP; i++) {
    const p = parts[i];
    if (p.life > 0) {
      p.life -= dt; p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02) { p.y = 0.02; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const k = Math.max(0, p.life / p.max);
      pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
      pCol[i * 3] = 1.0 * k + 0.2; pCol[i * 3 + 1] = 0.75 * k * k + 0.05; pCol[i * 3 + 2] = 0.4 * k * k * k;
      if (p.life <= 0) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; }
    }
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}

// ---------- lights ----------
function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
function levelOf(fx, t) {
  switch (fx.mode) {
    case 'flicker': { const burst = Math.sin(t * 0.6 + fx.phase) > 0.35; if (!burst) return 1; return hash(Math.floor(t * 18) + fx.phase * 31) > 0.45 ? 1 : 0.08; }
    case 'broken': return hash(Math.floor(t * 9) + fx.phase * 17) > 0.93 ? 0.8 : 0.04;
    case 'beacon': { const s = Math.max(0, Math.sin(t * 5 + fx.phase)); return 0.05 + Math.pow(s, 6); }
    case 'spark': return fx.level;
    case 'glow': return 0.85 + 0.15 * Math.sin(t * 2 + fx.phase);
    case 'pulse': return 0.65 + 0.35 * Math.sin(t * 1.7);
    default: return 1;
  }
}
const tmpC = new THREE.Color();
const cand = [];
function updateLights(t, dt) {
  const shakeFlick = asteroidT > 0 ? (hash(Math.floor(t * 22)) > 0.4 ? 1 : 0.12) : 1;
  for (const fx of cur.dyn) {
    const lv = levelOf(fx, t) * (fx.mode === 'beacon' ? 1 : shakeFlick);
    tmpC.copy(fx.inst.color).multiplyScalar(fx.mode === 'beacon' ? 0.15 + lv * 2.5 : lv);
    fx.inst.mesh.setColorAt(fx.inst.index, tmpC);
  }
  if (cur.ceilMesh) cur.ceilMesh.instanceColor.needsUpdate = true;
  if (cur.beaconMesh) cur.beaconMesh.instanceColor.needsUpdate = true;
  cand.length = 0;
  for (const fx of cur.fixtures) {
    if (fx.mode === 'spark') fx.level = Math.max(0, fx.level - dt * 6);
    const dx = fx.pos.x - player.x, dz = fx.pos.z - player.z, d2 = dx * dx + dz * dz;
    if (d2 > LIGHT_RANGE) continue;
    const lv = levelOf(fx, t) * (fx.mode === 'beacon' ? 1 : shakeFlick); const e = fx.intensity * lv; if (e < 0.05) continue;
    fx._e = e; fx._s = e / (d2 + 2); cand.push(fx);
  }
  cand.sort((a, b) => b._s - a._s);
  for (let i = 0; i < POOL; i++) {
    const l = pool[i], fx = cand[i];
    if (!fx) { l.intensity = 0; continue; }
    l.position.copy(fx.pos); l.color.copy(fx.color); l.intensity = fx._e; l.distance = fx.mode === 'beacon' || fx.mode === 'pulse' ? 12 : 10;
  }
}

// ---------- HUD ----------
const mapCv = $('map'), mapG = mapCv.getContext('2d');
function locationName() {
  const D = cur.D; const tx = Math.floor(player.x / S), ty = Math.floor(player.z / S);
  if (tx < 0 || ty < 0 || tx >= D.W || ty >= D.H) return '';
  const r = D.roomOf[D.I(tx, ty)];
  if (r >= 0 && D.grid[D.I(tx, ty)] === ROOM) return D.rooms[r].name;
  if (D.grid[D.I(tx, ty)] === DOOR) return 'Hatchway';
  const sec = String.fromCharCode(65 + Math.floor(tx / 10)) + '-' + (Math.floor(ty / 10) + 1);
  return 'Corridor ' + sec;
}
let lastLabel = '';
function updateHUD() {
  const label = `DECK ${player.deck + 1} · ${locationName()}`;
  if (label !== lastLabel) { lastLabel = label; $('label').textContent = label; $('label').classList.remove('pulse'); void $('label').offsetWidth; $('label').classList.add('pulse'); }
  // lift prompt
  const lr = liftHere();
  const near = !lr && liftNear();
  $('prompt').style.display = lr || near ? 'block' : 'none';
  if (near) $('prompt').textContent = 'LIFT — step onto the glowing pad';
  if (lr) {
    const up = player.deck < NUM_DECKS - 1, dn = player.deck > 0;
    $('prompt').textContent = mobile
      ? `LIFT — tap ${up ? '▲ up to Deck ' + (player.deck + 2) : ''}${up && dn ? '   ·   ' : ''}${dn ? '▼ down to Deck ' + player.deck : ''}`
      : `LIFT — ${up ? 'E / PgUp: up to Deck ' + (player.deck + 2) : ''}${up && dn ? '   ·   ' : ''}${dn ? 'Q / PgDn: down to Deck ' + player.deck : ''}`;
  }
  const lb = $('lift-btns');
  if (lb) {
    lb.classList.toggle('ready', !!lr);
    if ($('btn-up')) $('btn-up').style.visibility = (lr && player.deck < NUM_DECKS - 1) || !lr ? 'visible' : 'hidden';
    if ($('btn-down')) $('btn-down').style.visibility = (lr && player.deck > 0) || !lr ? 'visible' : 'hidden';
  }
}
const typeCol = { computer: '#2f7fc4', quarters: '#b8742e', supply: '#a08a2a', engineering: '#c4492f', mess: '#4f9a4a', medbay: '#bbbbbb', lift: '#20d0d0', bridge: '#6b8fd8', dock: '#4aa8e8', reactor: '#2ee0d0', cryo: '#8ec8ff' };
function drawMap() {
  const D = cur.D, sz = mapCv.width, sc = sz / D.W;
  mapG.fillStyle = 'rgba(4,10,16,0.85)'; mapG.fillRect(0, 0, sz, sz);
  for (let y = 0; y < D.H; y++) for (let x = 0; x < D.W; x++) {
    const k = D.I(x, y);
    if (!D.isOpen(x, y)) continue;
    if (!revealMap && !cur.explored[k]) continue;
    const g = D.grid[k];
    mapG.globalAlpha = (!revealMap || cur.explored[k]) ? 1 : 0.4;
    mapG.fillStyle = g === ROOM ? typeCol[D.rooms[D.roomOf[k]].type] : g === DOOR ? '#e0c040' : '#5d6b78';
    mapG.fillRect(x * sc, y * sc, sc + 0.5, sc + 0.5);
    mapG.globalAlpha = 1;
  }
  const marks = { lift: ['L', '#7ff6ff'], dock: ['D', '#9fd8ff'], bridge: ['B', '#c8dcff'], reactor: ['R', '#7ff6e0'], cryo: ['C', '#b8e0ff'] };
  for (const r of D.alive) {
    const mk = marks[r.type]; if (!mk) continue;
    let vis = revealMap;
    if (!vis) { for (let y = r.y; y < r.y + r.h && !vis; y++) for (let x = r.x; x < r.x + r.w && !vis; x++) if (cur.explored[D.I(x, y)]) vis = true; }
    if (!vis) continue;
    const lx = (r.x + r.w / 2) * sc, ly = (r.y + r.h / 2) * sc;
    if (r.type === 'lift') { mapG.fillStyle = 'rgba(48,232,255,0.25)'; mapG.fillRect(r.x * sc, r.y * sc, 3 * sc, 3 * sc); mapG.strokeStyle = '#30e8ff'; mapG.lineWidth = 1.5; mapG.strokeRect(lx - 6, ly - 6, 12, 12); }
    mapG.fillStyle = mk[1]; mapG.font = 'bold 11px monospace'; mapG.textAlign = 'center'; mapG.textBaseline = 'middle'; mapG.fillText(mk[0], lx, ly + 0.5);
    mapG.textAlign = 'left'; mapG.textBaseline = 'alphabetic';
  }
  const px = player.x / S * sc, pz = player.z / S * sc;
  mapG.strokeStyle = 'rgba(255,80,80,0.6)'; mapG.lineWidth = 1; mapG.beginPath(); mapG.arc(px, pz, 8, 0, 7); mapG.stroke();
  mapG.save(); mapG.translate(px, pz); mapG.rotate(-player.yaw);
  mapG.fillStyle = '#ff4040'; mapG.beginPath(); mapG.moveTo(0, -6); mapG.lineTo(4, 4); mapG.lineTo(-4, 4); mapG.fill(); mapG.restore();
  mapG.fillStyle = '#9fd4ff'; mapG.font = '11px monospace'; mapG.fillText(`DECK ${player.deck + 1} · ${revealMap ? 'full map' : 'explored'} · L lift  D dock  B bridge  R reactor  C cryo`, 6, sz - 6);
}
function markExplored() {
  const D = cur.D; const tx = Math.floor(player.x / S), ty = Math.floor(player.z / S);
  const k0 = D.I(tx, ty); if (k0 === player.lastTile) return; player.lastTile = k0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = tx + dx, y = ty + dy; if (D.isOpen(x, y)) cur.explored[D.I(x, y)] = 1; }
  const r = D.roomOf[k0];
  if (r >= 0) { const rm = D.rooms[r]; for (let y = rm.y; y < rm.y + rm.h; y++) for (let x = rm.x; x < rm.x + rm.w; x++) cur.explored[D.I(x, y)] = 1; }
}

// ---------- lifts ----------
let lifting = 0;
function liftHere() {
  const D = cur.D; const tx = Math.floor(player.x / S), ty = Math.floor(player.z / S);
  const r = D.roomOf[D.I(tx, ty)]; if (r < 0) return null; const rm = D.rooms[r];
  if (rm.type !== 'lift' || !rm.liftCenter) return null;
  return Math.hypot(player.x - rm.liftCenter.x, player.z - rm.liftCenter.z) < 1.9 ? rm : null;
}
function liftNear() {
  for (const r of cur.D.alive) if (r.type === 'lift' && r.liftCenter && Math.hypot(player.x - r.liftCenter.x, player.z - r.liftCenter.z) < 5.6) return r;
  return null;
}
function tryLift(dir) {
  if (lifting || !liftHere()) return;
  const nd = player.deck + dir; if (nd < 0 || nd >= NUM_DECKS) return;
  lifting = 1; audio.lift(dir > 0);
  $('fade').style.opacity = 1;
  setTimeout(() => { setDeck(nd); player.lastTile = -1; }, 700);
  setTimeout(() => { $('fade').style.opacity = 0; lifting = 0; }, 1500);
}

// ---------- main loop ----------
const clock = new THREE.Clock();
const PA_LINES = {
  'hull-breach': 'Hull breach under repair in section 7.',
  asteroid: 'Warning. Approaching asteroid belt. Brace for impact.',
  'life-support': 'Life support systems stable.',
  'black-hole': 'Onboard computer diverting course away from black hole.',
  'cryo-temp': 'Cryo bay temperature nominal.',
  reactor: 'Reactor output at ninety eight percent.',
  'dock-doors': 'Docking bay doors sealed.',
  unidentified: 'Long range sensors detect unidentified vessel.',
  stasis: 'All crew remain in cryogenic stasis. Estimated arrival: nine years.',
  gravity: 'Gravity plating calibrated to one G.',
  oxygen: 'Oxygen recyclers operating within normal parameters.',
  autopilot: 'Autopilot engaged. Bridge is secure.',
  fuel: 'Fuel reserves sufficient for the remaining voyage.',
  radiation: 'Unidentified radiation spike has passed. All systems nominal.',
  engineering: 'Please report any hull anomalies to engineering.',
};
const PA_KEYS = Object.keys(PA_LINES);
let lastPA = null, paNext = 1e9, paLastKey = '', asteroidT = 0;
function triggerPA(key) {
  let pick = key;
  if (!pick) {
    const opts = PA_KEYS.filter((k) => k !== paLastKey);
    pick = opts[Math.floor(Math.random() * opts.length)];
  }
  const text = PA_LINES[pick];
  console.log('[PA]', text);
  lastPA = { key: pick, text, t: time };
  paLastKey = pick;
  audio.announce(pick);
  if (pick === 'asteroid') { asteroidT = 3.8; audio.rumble(3.6); }
  paNext = time + 60 + Math.random() * 60;
  return lastPA;
}
let time = 0, beepT = 1, chirpT = 2, frames = 0, fpsT = 0, fps = 0, mapT = 0, cullT = 0;
const fwd = new THREE.Vector3();
function update(dt) {
  time += dt;
  if (started && !lifting) {
    const turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
    player.yaw += turn * 2.0 * dt;
    let mv = (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0) - (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0);
    let st = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    let run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    if (joy.active) { mv = joy.y; st = joy.x; run = joy.len >= 0.82; }
    if (mv || st) {
      const sp = (run ? 5.5 : 2.8) * dt * (joy.active ? Math.max(Math.hypot(joy.x, joy.y), 0.35) : 1);
      const sx = Math.sin(player.yaw), cz = Math.cos(player.yaw);
      let vx = -sx * mv + cz * st, vz = -cz * mv - sx * st; const l = Math.hypot(vx, vz); vx /= l; vz /= l;
      const n = Math.ceil(sp / 0.15); const p = { x: player.x, z: player.z };
      for (let i = 0; i < n; i++) { p.x += vx * sp / n; p.z += vz * sp / n; collide(p); }
      const moved = Math.hypot(p.x - player.x, p.z - player.z);
      // funnel gently through doorways
      const D = cur.D, ptx = Math.floor(p.x / S), pty = Math.floor(p.z / S);
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const dr = cur.doorAt.get(D.I(ptx + ox, pty + oy)); if (!dr) continue;
        const rx = p.x - dr.c.x, rz = p.z - dr.c.z;
        const lo = rx * dr.lat.x + rz * dr.lat.z, po = rx * dr.pas.x + rz * dr.pas.z;
        if (Math.abs(po) < 2.4 && Math.abs(lo) < 1.6 && Math.abs(lo) > 0.25) {
          const heading = vx * dr.pas.x + vz * dr.pas.z; if (heading * po >= 0) continue; // only when moving toward the door
          const k = Math.min(Math.abs(lo) - 0.25, sp * 0.7) * Math.sign(lo);
          p.x -= dr.lat.x * k; p.z -= dr.lat.z * k; collide(p);
        }
      }
      player.x = p.x; player.z = p.z;
      player.bob += moved * (run ? 2.6 : 3.2);
      player.stepAcc += moved;
      if (player.stepAcc > (run ? 1.05 : 0.78)) { player.stepAcc = 0; audio.step(run); }
    }
  }
  if (asteroidT > 0) asteroidT = Math.max(0, asteroidT - dt);
  const sh = asteroidT > 0 ? Math.min(1, asteroidT / 1.2) : 0;
  const sx = sh * 0.08 * Math.sin(time * 37.1), sz = sh * 0.08 * Math.sin(time * 29.7), sy = sh * 0.05 * Math.sin(time * 41.3);
  camera.position.set(player.x + sx, 1.7 + Math.sin(player.bob) * 0.035 + sy, player.z + sz);
  camera.rotation.set(player.pitch + sh * 0.03 * Math.sin(time * 23), player.yaw, sh * 0.04 * Math.sin(time * 19));
  space.camera.quaternion.copy(camera.quaternion);
  fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  audio.setListener(player.x, 1.7, player.z, fwd.x, fwd.z);
  if (started) {
    let rh = 0, ch = 0;
    for (const p of (cur.reactors || [])) { const d = Math.hypot(p.x - player.x, p.z - player.z); rh = Math.max(rh, Math.max(0, 1 - d / 16)); }
    for (const p of (cur.cryos || [])) { const d = Math.hypot(p.x - player.x, p.z - player.z); ch = Math.max(ch, Math.max(0, 1 - d / 12)); }
    audio.setReactorHum(rh); audio.setCryoBeat(ch);
    if (announceOn && time >= paNext) triggerPA();
  }
  // room-local fill and softer fog in set-piece spaces (corridors stay as they were)
  {
    const D = cur.D, tx = Math.floor(player.x / S), ty = Math.floor(player.z / S);
    let rt = '';
    if (tx >= 0 && ty >= 0 && tx < D.W && ty < D.H) {
      const id = D.roomOf[D.I(tx, ty)];
      if (id >= 0 && D.grid[D.I(tx, ty)] === ROOM) rt = D.rooms[id].type;
    }
    const fill = { bridge: [0xa8d4f0, 0.7], dock: [0xc4d8ec, 0.55], cryo: [0x88c0e0, 0.3], reactor: [0x70d0e0, 0.16] }[rt];
    const wantI = fill ? fill[1] : 0, wantC = fill ? fill[0] : 0x8eb4d0;
    const k = Math.min(1, dt * 6);
    roomFill.intensity += (wantI - roomFill.intensity) * k;
    roomFill.color.lerp(tmpC.set(wantC), k);
    const wantNear = fill ? (mobile ? 8 : 12) : FOG_NEAR, wantFar = fill ? (mobile ? 50 : 72) : FOG_FAR;
    scene.fog.near += (wantNear - scene.fog.near) * k;
    scene.fog.far += (wantFar - scene.fog.far) * k;
    scene.fog.color.lerp(tmpC.set(rt === 'bridge' ? 0x0c1c2a : rt === 'dock' ? 0x0a141c : 0x040507), k);
  }

  // doors
  let doorsMoved = false;
  for (const dr of cur.doors) {
    const d = Math.hypot(dr.c.x - player.x, dr.c.z - player.z);
    const tgt = d < 3.6 ? 1 : 0;
    if (tgt !== dr.target) { dr.target = tgt; if (started && d < 20) audio.whoosh({ x: dr.c.x, y: 1.5, z: dr.c.z }, tgt === 1); }
    if (dr.open !== dr.target) { dr.open = tgt ? Math.min(1, dr.open + dt * 2.6) : Math.max(0, dr.open - dt * 2.0); cur.placeDoor(dr); doorsMoved = true; }
  }
  if (doorsMoved) for (const m of cur.doorMeshes) m.instanceMatrix.needsUpdate = true;

  // sparks + positional sounds
  for (const s of cur.sparks) {
    s.timer -= dt;
    if (s.timer <= 0) {
      s.timer = 0.6 + Math.random() * (Math.random() < 0.3 ? 0.8 : 4);
      const d = Math.hypot(s.p.x - player.x, s.p.z - player.z);
      if (d < (mobile ? 16 : 30)) { burst(s); if (started && d < (mobile ? 14 : 22)) audio.crackle(s.p, 0.3 + Math.random() * 0.6); }
    }
  }
  updateParticles(dt);
  beepT -= dt;
  if (beepT <= 0) {
    beepT = 0.5 + Math.random() * 1.6;
    const near = cur.beeps.filter((p) => Math.hypot(p.x - player.x, p.z - player.z) < 10);
    if (near.length && started) audio.beep(near[Math.floor(Math.random() * near.length)]);
  }
  chirpT -= dt;
  if (chirpT <= 0) {
    chirpT = 2.5 + Math.random() * 3;
    let best = null, bd = 16;
    for (const b of cur.beacons) { const d = Math.hypot(b.pos.x - player.x, b.pos.z - player.z); if (d < bd) { bd = d; best = b; } }
    if (best && started) audio.chirp(best.pos);
  }
  for (const a of cur.anim) {
    if (a.axis === 'z') a.m.rotation.z += a.spin * dt; else a.m.rotation.y += a.spin * dt;
    if (a.pulse && a.m.material) a.m.material.opacity = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(time * 2.4));
  }
  { const bm = mats.get('liftBeam').map; bm.offset.y = (bm.offset.y - dt * 0.35) % 1; const cm = mats.get('liftCore').map; if (cm !== bm) cm.offset.y = (cm.offset.y - dt * 0.6) % 1; }
  { const fm = mats.get('force').map; if (fm) fm.offset.y = (fm.offset.y - dt * 0.18) % 1; }
  updateLights(time, dt);
  if (!mobile || (Math.floor(time * 8) % 2 === 0)) screens.update(dt);
  space.update(dt);
  cullT -= dt;
  if (cullT <= 0) { cullT = mobile ? 0.3 : 0.2; for (const cg of cur.chunkGroups) { const c = cg.userData.center; cg.visible = Math.hypot(c.x - player.x, c.z - player.z) < CULL_DIST; } }
  markExplored();
  updateHUD();
  mapT -= dt; if (mapOn && mapT <= 0) { mapT = 0.15; drawMap(); }
}
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  update(dt);
  renderer.clear();
  renderer.render(space.scene, space.camera);
  renderer.clearDepth();
  renderer.render(scene, camera);
  ads.update(performance.now(), cur, player);
  frames++; fpsT += dt; if (fpsT > 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; if (params.has('fps')) $('fps').textContent = fps + ' fps'; }
  requestAnimationFrame(frame);
}

// ---------- boot ----------
spawn();
window.game = {
  get player() { return player; }, get deck() { return cur; }, decks, get fps() { return fps; },
  teleport(deck, tx, ty, yaw = 0, pitch = 0) { setDeck(deck); player.x = (tx + 0.5) * S; player.z = (ty + 0.5) * S; player.yaw = yaw; player.pitch = pitch; player.lastTile = -1; },
  find(type, deck = player.deck) { return getDeck(deck).D.alive.filter((r) => r.type === type); },
  toggleMap() { mapOn = !mapOn; $('map').style.display = mapOn ? 'block' : 'none'; if (mapOn) drawMap(); },
  setReveal, toggleReveal, get revealMap() { return revealMap; },
  setAnnounce, get announceOn() { return announceOn; },
  start: () => start(false),
  get mobile() { return mobile; },
  get joy() { return joy; },
  setMode,
  triggerPA, get lastPA() { return lastPA; }, get asteroidT() { return asteroidT; },

  // test helpers
  spot(kind, deck = player.deck, n = 0) {
    const W = getDeck(deck), D = W.D; const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const hits = [];
    for (let y = 1; y < D.H - 1; y++) for (let x = 1; x < D.W - 1; x++) {
      const g = D.grid[D.I(x, y)];
      if (kind === 'window' && g === 1) for (let d = 0; d < 4; d++) if (W.win.has(D.I(x, y) * 4 + d)) { const od = d ^ 1; if (D.isOpen(x + DIRS[od][0], y + DIRS[od][1])) hits.push([x + DIRS[od][0], y + DIRS[od][1], Math.atan2(-DIRS[d][0], -DIRS[d][1])]); }
      if (kind === 'deadend' && g === 1 && D.openCount(x, y) === 1) for (let d = 0; d < 4; d++) if (D.isOpen(x + DIRS[d][0], y + DIRS[d][1]) && D.grid[D.I(x + DIRS[d][0] * 2, y + DIRS[d][1] * 2)] === 1) hits.push([x + DIRS[d][0] * 2, y + DIRS[d][1] * 2, Math.atan2(DIRS[d][0], DIRS[d][1])]);
      if (kind === 'winN' && g === 1 && W.win.has(D.I(x, y) * 4 + 3) && D.isOpen(x, y + 1)) hits.push([x, y + 1, 0]);
      if (kind === 'corridor' && g === 1) for (let d = 0; d < 4; d++) { let k = 1; while (D.grid[D.I(x + DIRS[d][0] * k, y + DIRS[d][1] * k)] === 1 && k < 12) k++; if (k >= 8) hits.push([x, y, Math.atan2(-DIRS[d][0], -DIRS[d][1])]); }
    }
    if (kind === 'spark') for (const s of W.sparks) { const tx = Math.floor((s.p.x + s.n.x * 2.2) / S), ty = Math.floor((s.p.z + s.n.z * 2.2) / S); hits.push([tx, ty, Math.atan2(s.n.x, s.n.z), s]); }
    const h = hits[n % hits.length]; if (!h) return null;
    this.teleport(deck, h[0], h[1], h[2], 0);
    if (kind === 'spark') { player.x = h[3].p.x + h[3].n.x * 2.2 + h[3].n.z * 0.8; player.z = h[3].p.z + h[3].n.z * 2.2 - h[3].n.x * 0.8; collide(player); }
    return hits.length;
  },
  room(type, deck = player.deck, n = 0, back = 0.6) {
    const r = this.find(type, deck)[n]; if (!r) return null;
    const dr = r.doors[0]; this.teleport(deck, dr.x, dr.y, 0, 0);
    const cx = (r.x + r.w / 2) * S, cz = (r.y + r.h / 2) * S; const dx = cx - player.x, dz = cz - player.z;
    player.yaw = Math.atan2(-dx, -dz); const l = Math.hypot(dx, dz); player.x += dx / l * back; player.z += dz / l * back; return r.name;
  },
  bridgeView(kind = 'enter') {
    const r = this.find('bridge', 2)[0]; setDeck(2);
    const look = (x, z) => { player.yaw = Math.atan2(-(x - player.x), -(z - player.z)); };
    const h = r.holoCenter, c = r.captainChair;
    if (kind === 'window' || kind === 'holomap') {
      player.x = h.x - 3.4; player.z = r.y * S + 4.4; player.pitch = 0.04;
      collide(player); look(c.x, (c.z + h.z) * 0.5);
    } else {
      player.x = c.x + 4.2; player.z = c.z + 2.6; player.pitch = 0.04;
      collide(player); look(h.x - 0.4, r.y * S + 2.0);
    }
    player.lastTile = -1;
  },
  reactorView(deck) {
    const rooms = (deck == null ? [0, 1, 2] : [deck]).flatMap((d) => this.find('reactor', d).map((r) => [d, r]));
    const [d, r] = rooms[0]; setDeck(d);
    const c = r.reactorCenter; player.x = c.x + 0.6; player.z = c.z + (r.w >= 9 ? 5.8 : 4.1); player.pitch = 0.2;
    collide(player); player.yaw = Math.atan2(-(c.x - player.x), -(c.z - player.z)); player.lastTile = -1;
    return r.name;
  },
  dockView(kind = 'front') {
    const r = this.find('dock', 0)[0]; setDeck(0); const c = r.fighterCenter;
    if (kind === 'back') { player.x = c.x + 2.2; player.z = c.z - 7.0; player.pitch = 0.1; collide(player); player.yaw = Math.atan2(-(c.x - player.x), -((c.z - 2.2) - player.z)); }
    else { player.x = c.x - 7.0; player.z = c.z + 6.6; player.pitch = 0.08; collide(player); player.yaw = Math.atan2(-(c.x - player.x), -((c.z + 0.6) - player.z)); }
    player.lastTile = -1; return r.name;
  },
  cryoView(deck = 0) {
    const r = this.find('cryo', deck)[0]; setDeck(deck);
    const c = r.cryoCenter;
    const alongX = r.w >= r.h;
    const rowOff = (alongX ? r.h : r.w) * S * 0.28;
    player.x = alongX ? (r.x * S + 2.3) : (c.x + 1.5);
    player.z = alongX ? (c.z + 1.6) : (r.y * S + 2.3);
    player.pitch = 0.08;
    collide(player);
    const tx = alongX ? c.x + 5.5 : c.x + rowOff;
    const tz = alongX ? c.z + rowOff : c.z + 5.5;
    player.yaw = Math.atan2(-(tx - player.x), -(tz - player.z)); player.lastTile = -1; return r.name;
  },
  get posters() { return [0, 1, 2].flatMap((d) => (getDeck(d).adPosters || []).map((p) => ({ ...p, deck: d }))); },
  posterView(deck = 0, n = 0) {
    const list = getDeck(deck).adPosters || [];
    const p = list[n % list.length]; if (!p) return null;
    setDeck(deck);
    player.x = p.x + p.nx * 2.35; player.z = p.z + p.nz * 2.35; player.pitch = Math.atan2((p.y || 2.19) - 1.7, 2.35);
    collide(player);
    player.yaw = Math.atan2(-((p.x) - player.x), -((p.z) - player.z));
    player.lastTile = -1;
    return { ...p, deck, i: n % list.length, label: 'Corridor ' + p.corr };
  },
  aimedPoster() { return hitPoster(0, 0); },
  get ads() { return ads; },
  adSlots(deck = player.deck) { return getDeck(deck).adSlots.map((a) => ({ slot: a.slot, room: a.room, roomName: a.roomName, x: a.x, y: a.y, z: a.z, nx: a.nx, nz: a.nz, visible: a.group.visible, url: a.screen.userData.url, deck: a.deck })); },
  adPanels(deck = player.deck) { return getDeck(deck).adPanels.map((a) => ({ x: a.x, y: a.y, z: a.z, nx: a.nx, nz: a.nz, corr: a.corr, visible: a.group.visible, url: a.panel.userData.url, heading: a.ad && a.ad.heading, deck: a.deck })); },
  adView(kind, deck = 0, n = 0, dist = 3.6) {
    const W = getDeck(deck); const list = kind === 'panel' ? W.adPanels : W.adSlots; const a = list[n % list.length]; if (!a) return null;
    setDeck(deck);
    const y = a.y;
    player.x = a.x + a.nx * dist; player.z = a.z + a.nz * dist; player.pitch = Math.atan2(y - 1.62, dist) * 0.9;
    collide(player);
    player.yaw = Math.atan2(-(a.x - player.x), -(a.z - player.z)); player.lastTile = -1;
    return { kind, deck, n, slot: a.slot, room: a.roomName || a.corr, x: a.x, z: a.z, dist: Math.hypot(a.x - player.x, a.z - player.z) };
  },
  cam(x, z, yaw, pitch = 0, y) { player.x = x; player.z = z; player.yaw = yaw; player.pitch = pitch; player.lastTile = -1; return [x, z]; },
  // cryo bay: stand at the control console ('screen' = facing the screen, 'bay' = beside it looking down the pod aisle)
  consoleView(deck = player.deck, mode = 'screen', which = 0) {
    const r = this.find('cryo', deck)[which]; if (!r) return null; setDeck(deck);
    const alongX = r.w >= r.h; const cx = (r.x + r.w / 2) * S, cz = (r.y + r.h / 2) * S;
    const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][r.consoleD]; const nx = -dx, nz = -dz; // into the room
    const L = (alongX ? r.w : r.h) * S, Wd = (alongX ? r.h : r.w) * S;
    const wx = alongX ? cx + dx * L / 2 : cx, wz = alongX ? cz : cz + dz * L / 2;
    const rx = -dz, rz = dx; // along the wall
    if (mode === 'screen') { player.x = wx + nx * 2.9; player.z = wz + nz * 2.9; player.yaw = Math.atan2(-(-nx), -(-nz)); player.pitch = -0.2; }
    else { player.x = wx + nx * 2.0 + rx * 1.7; player.z = wz + nz * 2.0 + rz * 1.7; player.yaw = Math.atan2(-nx, -nz); player.pitch = 0.0; }
    collide(player); player.lastTile = -1;
    return { room: r.name, consoleD: r.consoleD, pods: r.podCount, x: player.x, z: player.z };
  },
  // stand in the doorway looking into the room (and at its banner, if any)
  enterView(type, deck = player.deck, look = 'banner', which = 0) {
    const list = this.find(type, deck);
    const r = typeof which === 'string' ? list.find((q) => q.name === which || (q.name && q.name.includes(which))) : list[which];
    if (!r || !r.doors || !r.doors.length) return null;
    setDeck(deck);
    const d = r.doors[0];
    const rcx = (r.x + r.w / 2) * S, rcz = (r.y + r.h / 2) * S;
    const dcx = (d.x + 0.5) * S, dcz = (d.y + 0.5) * S;
    let vx = rcx - dcx, vz = rcz - dcz, len = Math.hypot(vx, vz) || 1;
    player.x = dcx + vx / len * 2.4; player.z = dcz + vz / len * 2.4; player.pitch = 0.04;
    collide(player);
    const b = (getDeck(deck).adSlots || []).find((a) => a.roomName === r.name);
    const tx = (look === 'banner' && b) ? b.x : rcx, tz = (look === 'banner' && b) ? b.z : rcz;
    const ty = (look === 'banner' && b) ? b.y : 1.7;
    player.yaw = Math.atan2(-(tx - player.x), -(tz - player.z));
    player.pitch = Math.max(-0.4, Math.min(0.45, Math.atan2(ty - 1.62, Math.hypot(tx - player.x, tz - player.z)) * 0.85));
    player.lastTile = -1;
    return { type, deck, room: r.name, door: [d.x, d.y], banner: b && { slot: b.slot, x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, dist: Math.hypot(b.x - player.x, b.z - player.z) } };
  },
  blockedAt(x, z) {

    const p = { x, z }; const ox = x, oz = z; collide(p);
    return { x: p.x, z: p.z, moved: Math.hypot(p.x - ox, p.z - oz) > 0.001, dx: p.x - ox, dz: p.z - oz };
  },
  beaconView(n = 0) { const b = cur.beacons[n % cur.beacons.length]; const tx = Math.floor(b.pos.x / S), ty = Math.floor(b.pos.z / S); player.x = (tx + 0.5) * S; player.z = (ty + 0.5) * S; const dx = b.pos.x - player.x, dz = b.pos.z - player.z; player.x -= dx * 1.2; player.z -= dz * 1.2; collide(player); player.yaw = Math.atan2(-(b.pos.x - player.x), -(b.pos.z - player.z)); player.pitch = 0.25; player.lastTile = -1; return cur.beacons.length; },
  info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, fixtures: cur.fixtures.length, doors: cur.doors.length, sparks: cur.sparks.length, beacons: cur.beacons.length, rooms: cur.D.alive.length, geoms: renderer.info.memory.geometries }; },
  liftSignView(deck = player.deck, n = 0) { const W = getDeck(deck); setDeck(deck); const dr = W.doors.filter((d) => d.isLift)[n]; const r = cur.D.rooms[dr.rooms[0]]; const rc = { x: (r.x + 1.5) * S, z: (r.y + 1.5) * S }; const s = Math.sign((rc.x - dr.c.x) * dr.pas.x + (rc.z - dr.c.z) * dr.pas.z) || 1; player.x = dr.c.x - dr.pas.x * s * 7.5; player.z = dr.c.z - dr.pas.z * s * 7.5; collide(player); player.yaw = Math.atan2(-(dr.c.x - player.x), -(dr.c.z - player.z)); player.pitch = 0.08; player.lastTile = -1; return r.name; },
  waySignView(deck = player.deck, n = 0) { const W = getDeck(deck); setDeck(deck); const w = W.waySigns[n % W.waySigns.length]; const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]; const od = w.d ^ 1; player.x = (w.tx + 0.5) * S + DIRS[od][0] * 1.0; player.z = (w.ty + 0.5) * S + DIRS[od][1] * 1.0; collide(player); player.yaw = Math.atan2(-DIRS[w.d][0], -DIRS[w.d][1]); player.pitch = 0.12; player.lastTile = -1; return W.waySigns.length; },
  pathToLift() { const D = cur.D; const k = D.I(Math.floor(player.x / S), Math.floor(player.z / S)); return { tiles: cur.ldist[k], meters: cur.ldist[k] * S, lift: 'ABCD'[cur.lwho[k]] }; },
  burstAll() { for (const s of cur.sparks) burst(s); },
};
if (params.has('autostart')) start(false);
{
  const bl = $('board-link');
  if (bl && ads.ref) { bl.href = ads.boardUrl(); bl.textContent = 'Back to Adboard Racer board ' + ads.ref + ' ↗'; bl.hidden = false; }
}
ads.start();
$('loading').remove();
requestAnimationFrame(frame);
