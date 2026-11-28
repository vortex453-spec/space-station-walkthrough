// Procedural canvas textures (no downloads).
import * as THREE from '../vendor/three.module.js';
import { mulberry } from './maze.js';

const R = mulberry(4242);
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
export function tex(c, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (repeat !== 1) t.repeat.set(repeat, repeat);
  return t;
}
function noise(g, w, h, amt) {
  const d = g.getImageData(0, 0, w, h), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const n = (R() - 0.5) * amt; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
  g.putImageData(d, 0, 0);
}
function grime(g, w, h, count, alpha = 0.06, col = '25,22,18') {
  for (let i = 0; i < count; i++) {
    const x = R() * w, y = R() * h, r = 10 + R() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${col},${alpha * (0.5 + R())})`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function seam(g, x0, y0, x1, y1, dark = 'rgba(0,0,0,0.55)', light = 'rgba(255,255,255,0.18)') {
  g.strokeStyle = dark; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  g.strokeStyle = light; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 2, y0 + 2); g.lineTo(x1 + 2, y1 + 2); g.stroke();
}
function rivets(g, x0, y0, x1, y1, n) {
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(x + 1, y + 1, 2.2, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill();
  }
}
function hazard(g, x, y, w, h, s = 14) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#d9a91c'; g.fillRect(x, y, w, h); g.fillStyle = '#151515';
  for (let i = -h; i < w + h; i += s * 2) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + s, y + h); g.lineTo(x + i + s + h, y); g.lineTo(x + i + h, y); g.fill(); }
  g.restore();
}

// Corridor wall: 3m wide x 3.4m tall. Canvas top = top of wall.
export function wallCorridor(variant = 0) {
  const W = 512, H = 580; const [c, g] = canvas(W, H);
  const base = ['#8e908c', '#868a88', '#93928b'][variant % 3];
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  noise(g, W, H, 14);
  // upper service band (pipes run here)
  g.fillStyle = '#4b4f52'; g.fillRect(0, 0, W, 112);
  for (let y = 6; y < 112; y += 9) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, W, 3); }
  // vertical panel seams
  for (const x of [2, 170, 341, 510]) seam(g, x, 112, x, H);
  // horizontal seams
  for (const y of [112, 300, 360, 560]) seam(g, 0, y, W, y);
  // mid panels with details
  for (let i = 0; i < 3; i++) {
    const x = i * 170 + 14;
    if (R() < 0.5) { // vent
      g.fillStyle = '#2c2f31'; g.fillRect(x + 30, 150, 100, 60);
      for (let k = 0; k < 7; k++) { g.fillStyle = '#6b6f71'; g.fillRect(x + 32, 154 + k * 8, 96, 3); }
    } else { // inset box + label
      g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2; g.strokeRect(x + 20, 140, 120, 120);
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 22, 142, 116, 116);
    }
    if (R() < 0.6) { g.fillStyle = '#e8e4d8'; g.fillRect(x + 10, 270, 46, 14); g.fillStyle = '#222'; g.font = 'bold 10px monospace'; g.fillText('S-' + (10 + Math.floor(R() * 89)), x + 13, 281); }
    if (R() < 0.35) hazard(g, x + 100, 268, 50, 16, 8);
    rivets(g, i * 170 + 10, 122, i * 170 + 160, 122, 8);
  }
  // lower cabinets (lockers)
  for (let i = 0; i < 6; i++) {
    const x = i * 85 + 4;
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x + 4, 368, 76, 186);
    seam(g, x + 2, 364, x + 2, 558);
    g.fillStyle = '#2a2c2e'; g.fillRect(x + 64, 440, 6, 34); // handle
    g.fillStyle = 'rgba(0,0,0,0.35)'; for (let k = 0; k < 4; k++) g.fillRect(x + 14, 380 + k * 6, 40, 2);
  }
  g.fillStyle = '#2a2b2c'; g.fillRect(0, 560, W, 20); // kick plate
  grime(g, W, H, 50, 0.08);
  const gr = g.createLinearGradient(0, H - 200, 0, H); gr.addColorStop(0, 'rgba(20,18,15,0)'); gr.addColorStop(1, 'rgba(20,18,15,0.45)');
  g.fillStyle = gr; g.fillRect(0, H - 200, W, 200);
  return c;
}

export function wallRoom(stripe = '#3d6f9e', base = '#a9aca8') {
  const W = 512, H = 580; const [c, g] = canvas(W, H);
  g.fillStyle = base; g.fillRect(0, 0, W, H); noise(g, W, H, 10);
  g.fillStyle = '#5c6064'; g.fillRect(0, 0, W, 60);
  for (const x of [2, 256, 510]) seam(g, x, 60, x, H);
  for (const y of [60, 230, 540]) seam(g, 0, y, W, y);
  g.fillStyle = stripe; g.fillRect(0, 300, W, 26);
  g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, 300, W, 3);
  for (let i = 0; i < 2; i++) { g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.strokeRect(i * 256 + 30, 90, 196, 110); rivets(g, i * 256 + 12, 72, i * 256 + 244, 72, 10); }
  g.fillStyle = '#333537'; g.fillRect(0, 540, W, 40);
  grime(g, W, H, 25, 0.05);
  return c;
}

export function floorGrate() {
  const S = 512; const [c, g] = canvas(S, S);
  g.fillStyle = '#34383b'; g.fillRect(0, 0, S, S);
  const step = 16;
  for (let y = 4; y < S; y += step) for (let x = 4; x < S; x += step * 2.5) {
    g.fillStyle = '#060707'; g.fillRect(x, y + 3, step * 2.5 - 6, step - 7);
  }
  // frame
  g.strokeStyle = '#1b1d1f'; g.lineWidth = 10; g.strokeRect(0, 0, S, S);
  g.strokeStyle = '#4d5256'; g.lineWidth = 2; g.strokeRect(6, 6, S - 12, S - 12);
  for (const x of [S / 2]) { g.fillStyle = '#1e2022'; g.fillRect(x - 5, 0, 10, S); }
  noise(g, S, S, 16); grime(g, S, S, 30, 0.12, '10,10,10');
  return c;
}
export function floorPlate() {
  const S = 512; const [c, g] = canvas(S, S);
  g.fillStyle = '#4a4e52'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 24) for (let x = (y / 24) % 2 * 12; x < S; x += 24) {
    g.save(); g.translate(x, y); g.rotate(((x + y) / 24) % 2 ? 0.7 : -0.7);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-7, -1.5, 14, 3); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-7, 1.5, 14, 2); g.restore();
  }
  seam(g, 0, 2, S, 2); seam(g, 2, 0, 2, S); seam(g, 0, S / 2, S, S / 2); seam(g, S / 2, 0, S / 2, S);
  noise(g, S, S, 12); grime(g, S, S, 30, 0.08);
  return c;
}
export function ceilingGrate() {
  const S = 256; const [c, g] = canvas(S, S);
  g.fillStyle = '#1a1c1e'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 16) for (let x = 0; x < S; x += 16) { g.fillStyle = '#2f3336'; g.fillRect(x, y, 14, 2); g.fillRect(x, y, 2, 14); }
  g.fillStyle = '#3c4044'; g.fillRect(0, 0, S, 8); g.fillRect(0, 0, 8, S); g.fillRect(S / 2 - 4, 0, 8, S);
  noise(g, S, S, 10);
  return c;
}
export function crate(kind = 0) {
  const S = 256; const [c, g] = canvas(S, S);
  const cols = ['#5b6747', '#6b5a3c', '#4f5a62', '#7a3f2a'];
  g.fillStyle = cols[kind % 4]; g.fillRect(0, 0, S, S); noise(g, S, S, 18);
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 14; g.strokeRect(7, 7, S - 14, S - 14);
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 3; g.strokeRect(16, 16, S - 32, S - 32);
  g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.moveTo(16, 16); g.lineTo(S - 16, S - 16); g.stroke();
  g.fillStyle = 'rgba(235,230,215,0.85)'; g.font = 'bold 28px monospace'; g.fillText(['SUPPLY', 'RATIONS', 'O2 CELLS', 'PARTS'][kind % 4], 30, 120);
  g.font = 'bold 18px monospace'; g.fillText('LOT ' + (100 + Math.floor(R() * 900)), 30, 150);
  hazard(g, 20, S - 46, 60, 22, 8);
  grime(g, S, S, 20, 0.1);
  return c;
}
export function barrel() {
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#a4521d'; g.fillRect(0, 0, 256, 128); noise(g, 256, 128, 20);
  for (const y of [8, 60, 112]) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, 256, 8); }
  g.fillStyle = '#e9e1c9'; g.fillRect(90, 24, 70, 28); g.fillStyle = '#111'; g.font = 'bold 14px monospace'; g.fillText('COOLANT', 94, 43);
  grime(g, 256, 128, 15, 0.12);
  return c;
}
export function locker() {
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#58626b'; g.fillRect(0, 0, 128, 256); noise(g, 128, 256, 12);
  seam(g, 64, 0, 64, 256);
  for (const x of [8, 72]) { for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x + 8, 20 + k * 7, 32, 3); } g.fillStyle = '#c9c2a8'; g.fillRect(x + 6, 70, 30, 10); g.fillStyle = '#222'; g.fillRect(x + 44, 110, 4, 26); }
  grime(g, 128, 256, 8, 0.08);
  return c;
}
export function door() {
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#6c7378'; g.fillRect(0, 0, 128, 256); noise(g, 128, 256, 12);
  hazard(g, 0, 210, 128, 30, 12);
  g.fillStyle = '#1b2228'; g.fillRect(30, 50, 68, 40); g.fillStyle = 'rgba(120,170,200,0.25)'; g.fillRect(32, 52, 64, 36);
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3; g.strokeRect(10, 10, 108, 190);
  rivets(g, 16, 18, 112, 18, 8);
  return c;
}
export function hazardTex() { const [c, g] = canvas(128, 32); hazard(g, 0, 0, 128, 32, 12); return c; }
export function rack() {
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#121416'; g.fillRect(0, 0, 128, 256);
  for (let y = 6; y < 250; y += 14) { g.fillStyle = '#25292d'; g.fillRect(6, y, 116, 11);
    for (let k = 0; k < 6; k++) if (R() < 0.6) { g.fillStyle = ['#2cff7a', '#3fa9ff', '#ffb02c', '#ff3b3b'][Math.floor(R() * 4)]; g.fillRect(12 + k * 7, y + 4, 3, 3); }
    g.fillStyle = '#3a4046'; g.fillRect(70, y + 3, 46, 5); }
  return c;
}
export function poster(k) {
  const [c, g] = canvas(128, 180);
  const bg = ['#14213d', '#3d1414', '#143d2a', '#2b1a3d'][k % 4];
  g.fillStyle = bg; g.fillRect(0, 0, 128, 180);
  const gr = g.createRadialGradient(64, 80, 5, 64, 80, 45); gr.addColorStop(0, ['#ffcf7a', '#ff7a5c', '#7affc0', '#d18cff'][k % 4]); gr.addColorStop(1, bg);
  g.fillStyle = gr; g.beginPath(); g.arc(64, 80, 42, 0, 7); g.fill();
  if (k % 2 === 0) { g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2; g.beginPath(); g.ellipse(64, 80, 60, 12, -0.3, 0, 7); g.stroke(); }
  g.fillStyle = '#eee'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center';
  g.fillText(['VISIT KEPLER', 'STAY ALERT', 'HOME: EARTH', 'NEBULA RUN'][k % 4], 64, 150);
  g.font = '9px sans-serif'; g.fillText(['22b · The Ringed Jewel', 'Report sparks to Eng.', 'Miss you, Dad x', 'Season 4 Finals'][k % 4], 64, 166);
  return c;
}
export function photo(k) {
  const [c, g] = canvas(64, 48);
  g.fillStyle = '#ddd'; g.fillRect(0, 0, 64, 48);
  g.fillStyle = ['#6aa0c8', '#c89a6a', '#7cc86a'][k % 3]; g.fillRect(4, 4, 56, 40);
  g.fillStyle = '#3b2a20'; g.beginPath(); g.arc(24, 30, 8, 0, 7); g.arc(42, 28, 9, 0, 7); g.fill();
  return c;
}
export function sign(text, sub = '') {
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#0b0f12'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#d9a91c'; g.lineWidth = 6; g.strokeRect(6, 6, 244, 116);
  g.fillStyle = '#ffd36b'; g.font = 'bold 44px monospace'; g.textAlign = 'center'; g.fillText(text, 128, 66);
  g.font = 'bold 18px monospace'; g.fillStyle = '#9fd4ff'; g.fillText(sub, 128, 100);
  return c;
}
export function hull() {
  const S = 256; const [c, g] = canvas(S, S);
  g.fillStyle = '#3c4146'; g.fillRect(0, 0, S, S); noise(g, S, S, 16);
  for (const p of [0, 128]) { seam(g, p + 2, 0, p + 2, S); seam(g, 0, p + 2, S, p + 2); }
  rivets(g, 8, 10, 248, 10, 16);
  grime(g, S, S, 20, 0.12);
  return c;
}

// Animated console screens
export class Screens {
  constructor() {
    this.items = [];
    const kinds = ['code', 'graph', 'radar', 'status', 'code2', 'graph2'];
    kinds.forEach((k, i) => {
      const [c, g] = canvas(256, 160);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      this.items.push({ kind: k, c, g, t, lines: [], hue: [190, 140, 30, 200, 100, 170][i] });
    });
    this.acc = 0; this.time = 0;
    this.words = ['NAV', 'SYS', 'O2', 'REACTOR', 'HULL', 'COMMS', 'DOCK', 'GRAV', 'SHIELD', 'PWR', 'THERM', 'CREW'];
  }
  update(dt) {
    this.time += dt; this.acc += dt;
    if (this.acc < 0.1) return; this.acc = 0;
    const T = this.time;
    for (const s of this.items) {
      const g = s.g; const col = `hsl(${s.hue},90%,62%)`;
      g.fillStyle = 'rgba(2,8,12,1)'; g.fillRect(0, 0, 256, 160);
      g.strokeStyle = `hsla(${s.hue},80%,50%,0.25)`; g.lineWidth = 1;
      for (let x = 0; x < 256; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 160); g.stroke(); }
      for (let y = 0; y < 160; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
      g.fillStyle = col; g.strokeStyle = col; g.font = '11px monospace';
      if (s.kind.startsWith('code')) {
        if (s.lines.length === 0 || Math.random() < 0.6) {
          s.lines.push(`${this.words[Math.floor(Math.random() * 12)]}.${Math.floor(Math.random() * 999).toString().padStart(3, '0')} 0x${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')} ${Math.random() < 0.15 ? 'WARN' : 'OK'}`);
          if (s.lines.length > 12) s.lines.shift();
        }
        s.lines.forEach((l, i) => { g.fillStyle = l.endsWith('WARN') ? '#ffb02c' : col; g.fillText(l, 8, 16 + i * 12); });
        if (Math.floor(T * 3) % 2) g.fillRect(8, 16 + s.lines.length * 12 - 9, 7, 10);
      } else if (s.kind.startsWith('graph')) {
        g.lineWidth = 2; g.beginPath();
        for (let x = 0; x < 256; x += 2) { const y = 60 + Math.sin(x * 0.05 + T * 4) * 22 * Math.sin(T * 0.7 + x * 0.01) + Math.sin(x * 0.3 + T * 9) * 4; x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
        for (let i = 0; i < 12; i++) { const h = 10 + 30 * (0.5 + 0.5 * Math.sin(T * 2 + i * 1.3 + Math.sin(T * 5 + i))); g.globalAlpha = 0.8; g.fillRect(10 + i * 20, 150 - h, 14, h); }
        g.globalAlpha = 1; g.fillText('FLUX ' + (50 + 10 * Math.sin(T)).toFixed(2), 8, 14);
      } else if (s.kind === 'radar') {
        const cx = 128, cy = 80; g.lineWidth = 1;
        for (const r of [20, 40, 60, 75]) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
        const a = T * 1.5; g.fillStyle = `hsla(${s.hue},90%,60%,0.25)`; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 75, a - 0.6, a); g.fill();
        g.fillStyle = col; for (let i = 0; i < 6; i++) { const ba = i * 1.7 + 0.3, br = 20 + (i * 37) % 55; const f = ((a - ba) % 6.283 + 6.283) % 6.283; g.globalAlpha = Math.max(0.1, 1 - f / 3); g.fillRect(cx + Math.cos(ba) * br - 2, cy + Math.sin(ba) * br - 2, 4, 4); }
        g.globalAlpha = 1; g.fillText('CONTACTS: 6', 6, 14); g.fillText('RANGE 40Mm', 170, 154);
      } else {
        const ws = ['REACTOR', 'LIFE SUP', 'GRAVITY', 'SHIELDS', 'COMMS', 'HULL'];
        ws.forEach((w, i) => {
          const v = 0.5 + 0.45 * Math.sin(T * 0.6 + i * 2.1); const warn = i === 5 && Math.floor(T * 2) % 2;
          g.fillStyle = warn ? '#ff4040' : col; g.fillText(w, 8, 20 + i * 22);
          g.strokeRect(90, 11 + i * 22, 150, 11); g.fillRect(92, 13 + i * 22, 146 * v, 7);
        });
      }
      s.t.needsUpdate = true;
    }
  }
}

// ---- lift wayfinding art ----
function arrowsUD(g, x, y, s, col) {
  g.fillStyle = col;
  g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.8, y - s * 0.15); g.lineTo(x - s * 0.8, y - s * 0.15); g.fill();
  g.beginPath(); g.moveTo(x, y + s); g.lineTo(x + s * 0.8, y + s * 0.15); g.lineTo(x - s * 0.8, y + s * 0.15); g.fill();
}
function glowPanel(g, w, h) {
  g.fillStyle = '#021418'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#30e8ff'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
  g.shadowColor = '#30e8ff'; g.shadowBlur = 18;
}
export function liftSign(letter) {
  const [c, g] = canvas(512, 256); glowPanel(g, 512, 256);
  arrowsUD(g, 95, 128, 70, '#7ff6ff');
  g.fillStyle = '#d8fdff'; g.font = 'bold 120px sans-serif'; g.textBaseline = 'middle'; g.fillText('LIFT', 175, 112);
  g.font = 'bold 44px sans-serif'; g.fillStyle = '#7ff6ff'; g.fillText(letter + ' · ALL DECKS', 180, 205);
  return c;
}
export function waySign(letter, dir) {
  const [c, g] = canvas(512, 196); glowPanel(g, 512, 196);
  g.fillStyle = '#d8fdff'; g.textBaseline = 'middle'; g.font = 'bold 84px sans-serif';
  const arrow = (x, y, flip) => { g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.fillStyle = '#7ff6ff'; g.beginPath(); g.moveTo(-55, -18); g.lineTo(10, -18); g.lineTo(10, -48); g.lineTo(60, 0); g.lineTo(10, 48); g.lineTo(10, 18); g.lineTo(-55, 18); g.fill(); g.restore(); };
  arrowsUD(g, dir === 'R' ? 60 : 452, 98, 38, '#7ff6ff');
  if (dir === 'R') { g.fillText('LIFT ' + letter, 110, 100); arrow(430, 98, false); }
  else { arrow(82, 98, true); g.fillText('LIFT ' + letter, 160, 100); }
  return c;
}
export function liftDoor() {
  const [c, g] = canvas(128, 256);
  const gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#9aa4ab'); gr.addColorStop(0.5, '#c9d2d8'); gr.addColorStop(1, '#8e989f');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 2) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; g.fillRect(0, y, 128, 1); }
  g.fillStyle = '#30e8ff'; g.fillRect(0, 118, 128, 10);
  arrowsUD(g, 64, 70, 26, '#0b5f6a');
  g.fillStyle = '#0b5f6a'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText('LIFT', 64, 170);
  return c;
}
export function liftPad() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#062a30'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#30e8ff'; g.lineWidth = 6; for (const r of [120, 90]) { g.beginPath(); g.arc(128, 128, r, 0, 7); g.stroke(); }
  arrowsUD(g, 128, 128, 60, '#7ff6ff');
  return c;
}
export function beamTex() {
  const [c, g] = canvas(64, 256);
  const gr = g.createLinearGradient(0, 256, 0, 0); gr.addColorStop(0, 'rgba(120,250,255,0.9)'); gr.addColorStop(0.5, 'rgba(60,220,255,0.35)'); gr.addColorStop(1, 'rgba(60,220,255,0.6)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 16) { g.fillStyle = 'rgba(200,255,255,0.35)'; g.fillRect(0, y, 64, 3); }
  return c;
}

export function destSign(key) {
  // wayXDock_R / wayXBridge_L / ...
  const m = /^wayX([A-Za-z]+)_([LR])$/.exec(key);
  const title = (m ? m[1] : 'DEST').toUpperCase();
  const dir = m ? m[2] : 'R';
  const label = { DOCK: 'DOCKING BAY', BRIDGE: 'BRIDGE', REACTOR: 'REACTOR', CRYO: 'CRYO BAY' }[title] || title;
  const [c, g] = canvas(512, 196); glowPanel(g, 512, 196);
  g.fillStyle = '#d8fdff'; g.textBaseline = 'middle';
  const arrow = (x, y, flip) => { g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.fillStyle = '#7ff6ff'; g.beginPath(); g.moveTo(-48, -16); g.lineTo(8, -16); g.lineTo(8, -42); g.lineTo(52, 0); g.lineTo(8, 42); g.lineTo(8, 16); g.lineTo(-48, 16); g.fill(); g.restore(); };
  const size = label.length > 10 ? 52 : 64;
  g.font = 'bold ' + size + 'px sans-serif';
  if (dir === 'R') { g.fillText(label, 36, 100); arrow(455, 98, false); }
  else { arrow(58, 98, true); g.fillText(label, 120, 100); }
  return c;
}
export function doorSign(type) {
  const title = { dock: 'DOCKING BAY', bridge: 'BRIDGE', reactor: 'REACTOR', cryo: 'CRYO BAY' }[type] || type.toUpperCase();
  const sub = { dock: 'HANGAR DECK', bridge: 'COMMAND', reactor: 'RESTRICTED', cryo: 'CREW IN STASIS' }[type] || '';
  const [c, g] = canvas(512, 196); glowPanel(g, 512, 196);
  g.fillStyle = '#d8fdff'; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.font = 'bold ' + (title.length > 10 ? 64 : 84) + 'px sans-serif';
  g.fillText(title, 256, 88);
  g.font = 'bold 32px sans-serif'; g.fillStyle = '#7ff6ff'; g.fillText(sub, 256, 148);
  return c;
}
export function forceTex() {
  const [c, g] = canvas(256, 256);
  const gr = g.createLinearGradient(0, 0, 256, 0);
  gr.addColorStop(0, 'rgba(40,200,255,0.05)'); gr.addColorStop(0.5, 'rgba(80,230,255,0.35)'); gr.addColorStop(1, 'rgba(40,200,255,0.05)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 18) {
    g.fillStyle = `rgba(140,250,255,${0.08 + (x % 36 === 0 ? 0.18 : 0)})`;
    g.fillRect(x, 0, 3, 256);
  }
  for (let y = 0; y < 256; y += 28) { g.fillStyle = 'rgba(180,255,255,0.12)'; g.fillRect(0, y, 256, 2); }
  return c;
}
export function frostTex() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = 'rgba(180,220,240,0.18)'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    const x = R() * 256, y = R() * 256, r = 8 + R() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(230,245,255,0.45)'); gr.addColorStop(1, 'rgba(180,220,240,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  noise(g, 256, 256, 20);
  return c;
}
export function vitalsTex() {
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#031016'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#1a4a55'; g.strokeRect(2, 2, 252, 124);
  g.strokeStyle = '#40f0a0'; g.lineWidth = 2; g.beginPath();
  for (let x = 0; x < 256; x++) {
    let y = 64;
    const t = (x % 64) / 64;
    if (t > 0.35 && t < 0.5) y = 64 - Math.sin((t - 0.35) / 0.15 * Math.PI) * 36;
    if (t > 0.5 && t < 0.58) y = 64 + Math.sin((t - 0.5) / 0.08 * Math.PI) * 18;
    x ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  g.fillStyle = '#7ff6ff'; g.font = 'bold 16px monospace'; g.textAlign = 'left';
  g.fillText('HR  48', 10, 20); g.fillText('TEMP  4.2°C', 140, 20);
  g.fillText('STASIS OK', 10, 116);
  return c;
}
export function cryoSign() {
  const [c, g] = canvas(768, 196); glowPanel(g, 768, 196);
  g.fillStyle = '#d8fdff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 48px sans-serif'; g.fillText('CRYO BAY  —  CREW IN STASIS', 384, 78);
  g.font = 'bold 32px sans-serif'; g.fillStyle = '#7ff6ff'; g.fillText('JOURNEY DAY  4,127', 384, 138);
  return c;
}
export function warnHolo() {
  const [c, g] = canvas(512, 196);
  g.fillStyle = 'rgba(8,4,0,0.85)'; g.fillRect(0, 0, 512, 196);
  g.strokeStyle = '#ffb020'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 180);
  g.fillStyle = '#ffb020'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 52px sans-serif'; g.fillText('CAUTION', 256, 70);
  g.font = 'bold 28px sans-serif'; g.fillText('REACTOR CORE  ·  RESTRICTED', 256, 130);
  return c;
}
export function guideTex() {
  const [c, g] = canvas(64, 64);
  const gr = g.createLinearGradient(0, 0, 64, 0);
  gr.addColorStop(0, '#0a3a40'); gr.addColorStop(0.5, '#7ff6ff'); gr.addColorStop(1, '#0a3a40');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}
export function dockSign() {
  const [c, g] = canvas(768, 196); glowPanel(g, 768, 196);
  g.fillStyle = '#d8fdff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 72px sans-serif'; g.fillText('DOCKING BAY', 384, 100);
  return c;
}

export function fighterHull() {
  const S = 512; const [c, g] = canvas(S, S);
  g.fillStyle = '#d0d7de'; g.fillRect(0, 0, S, S);
  noise(g, S, S, 10);
  g.strokeStyle = 'rgba(25,35,45,0.5)'; g.lineWidth = 2;
  for (let i = 0; i <= S; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke(); }
  for (let j = 0; j <= S; j += 40) { g.beginPath(); g.moveTo(0, j); g.lineTo(S, j); g.stroke(); }
  for (let i = 0; i < 14; i++) {
    g.fillStyle = i % 3 ? 'rgba(30,45,60,0.14)' : 'rgba(255,255,255,0.1)';
    g.fillRect((i * 73) % 480, (i * 97) % 460, 36 + (i % 3) * 10, 22);
  }
  g.fillStyle = '#1ad0e8'; g.fillRect(0, 236, S, 8);
  g.fillStyle = '#0a3a44'; g.fillRect(0, 244, S, 3);
  g.fillStyle = '#f0c040'; g.fillRect(0, 40, S, 5);
  g.fillStyle = '#151515'; g.fillRect(0, 45, S, 5);
  rivets(g, 8, 8, 504, 8, 20);
  rivets(g, 8, 504, 504, 504, 20);
  g.fillStyle = '#16303a'; g.font = 'bold 42px sans-serif'; g.textAlign = 'center';
  g.fillText('KES-07', 256, 400);
  return c;
}

// ---------- cryo bay redesign ----------
// dark metal base with frost creeping up from the bottom edge and along seams
export function podBaseTex() {
  const [c, g] = canvas(256, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#222c38'); gr.addColorStop(1, '#141b24');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3;
  for (const y of [64, 150]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke();
  g.strokeStyle = 'rgba(120,180,215,0.35)'; g.lineWidth = 1;
  for (const y of [66, 152]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  rivets(g, 8, 10, 248, 10, 12); rivets(g, 8, 246, 248, 246, 12);
  // frost
  for (let i = 0; i < 70; i++) {
    const x = R() * 256, y = 256 - Math.pow(R(), 3) * 200, r = 4 + R() * 18;
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(225,244,255,0.32)'); f.addColorStop(1, 'rgba(200,230,250,0)');
    g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.fillStyle = 'rgba(215,240,255,0.55)';
  for (let i = 0; i < 90; i++) { const x = R() * 256, y = 256 - Math.pow(R(), 1.6) * 90; g.fillRect(x, y, 1 + R() * 2, 3 + R() * 10); }
  noise(g, 256, 256, 8);
  return c;
}
// glowing glass lid: bright cyan with a soft diagonal sheen and frosted edge
export function podLidTex() {
  const [c, g] = canvas(128, 256);
  const gr = g.createLinearGradient(0, 0, 128, 0);
  gr.addColorStop(0, '#1c86d8'); gr.addColorStop(0.5, '#4fd2ff'); gr.addColorStop(1, '#1c86d8');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
  const sh = g.createLinearGradient(0, 0, 128, 256);
  sh.addColorStop(0.2, 'rgba(255,255,255,0)'); sh.addColorStop(0.38, 'rgba(235,252,255,0.55)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)');
  sh.addColorStop(0.62, 'rgba(235,252,255,0.28)'); sh.addColorStop(0.72, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.fillRect(0, 0, 128, 256);
  g.strokeStyle = 'rgba(210,245,255,0.55)'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 250);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(230,250,255,${0.1 + R() * 0.25})`; g.fillRect(R() * 128, R() * 256, 1 + R() * 3, 1 + R() * 3); }
  return c;
}
// grated aisle, cyan light bleeding through the slots
export function cryoGrateTex() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#0b1218'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) for (let x = 0; x < 256; x += 32) {
    const gl = g.createLinearGradient(0, y, 0, y + 12);
    gl.addColorStop(0, '#0d3a52'); gl.addColorStop(1, '#02070b');
    g.fillStyle = gl; g.fillRect(x + 3, y + 3, 26, 10);
  }
  g.fillStyle = '#2b3944'; for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 2, 256);
  g.fillStyle = '#34505f'; for (let y = 0; y < 256; y += 16) g.fillRect(0, y, 256, 1);
  g.strokeStyle = '#1b2a34'; g.lineWidth = 6; g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = '#3da8d8'; g.lineWidth = 2; g.strokeRect(6, 6, 244, 244);
  noise(g, 256, 256, 14);
  return c;
}
// control console screen: body-scan silhouette, graphs and readouts
export function cryoConsoleTex() {
  const W = 640, H = 360; const [c, g] = canvas(W, H);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#04222c'); bg.addColorStop(1, '#021017');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(80,200,230,0.07)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 20) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y < H; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  const cy = '#5ff0ff', cyd = '#1c8aa8';
  g.strokeStyle = cy; g.lineWidth = 3; g.strokeRect(6, 6, W - 12, H - 12);
  g.strokeStyle = cyd; g.lineWidth = 1; g.strokeRect(14, 14, W - 28, H - 28);
  g.fillStyle = cy; g.font = 'bold 20px monospace'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText('CRYO STASIS CONTROL', 26, 40);
  g.fillStyle = cyd; g.font = '14px monospace'; g.fillText('POD ARRAY ONLINE  ·  CREW 16 / 16', 26, 60);
  g.textAlign = 'right'; g.fillStyle = cy; g.font = 'bold 16px monospace'; g.fillText('04:27:19', W - 26, 40);
  g.fillStyle = cyd; g.font = '14px monospace'; g.fillText('DAY 4,127', W - 26, 60);
  // left: bar readouts
  const labels = ['CORE TEMP', 'O2 FLOW', 'CRYO FLUID', 'HEART RATE', 'NEURAL'];
  g.textAlign = 'left';
  labels.forEach((t, i) => {
    const y = 96 + i * 38; g.fillStyle = cyd; g.font = '12px monospace'; g.fillText(t, 26, y);
    g.strokeStyle = cyd; g.lineWidth = 1; g.strokeRect(26, y + 6, 150, 12);
    const v = [0.34, 0.9, 0.78, 0.18, 0.62][i]; g.fillStyle = i === 3 ? '#7ff0b0' : cy; g.fillRect(28, y + 8, 146 * v, 8);
  });
  // centre: body scan silhouette
  const bx = 330, by = 84;
  g.strokeStyle = 'rgba(95,240,255,0.25)'; g.lineWidth = 1; g.strokeRect(bx - 74, by - 8, 148, 262);
  const body = new Path2D();
  body.arc(bx, by + 22, 20, 0, Math.PI * 2);
  body.moveTo(bx - 12, by + 42); body.lineTo(bx - 56, by + 56); body.lineTo(bx - 70, by + 150); body.lineTo(bx - 56, by + 154); body.lineTo(bx - 42, by + 90);
  body.lineTo(bx - 38, by + 150); body.lineTo(bx - 44, by + 244); body.lineTo(bx - 14, by + 244); body.lineTo(bx - 4, by + 160); body.lineTo(bx + 4, by + 160);
  body.lineTo(bx + 14, by + 244); body.lineTo(bx + 44, by + 244); body.lineTo(bx + 38, by + 150); body.lineTo(bx + 42, by + 90);
  body.lineTo(bx + 56, by + 154); body.lineTo(bx + 70, by + 150); body.lineTo(bx + 56, by + 56); body.lineTo(bx + 12, by + 42); body.closePath();
  g.fillStyle = 'rgba(60,200,235,0.22)'; g.fill(body);
  g.shadowColor = cy; g.shadowBlur = 12; g.strokeStyle = cy; g.lineWidth = 2.5; g.stroke(body); g.shadowBlur = 0;
  g.strokeStyle = 'rgba(160,250,255,0.5)'; g.lineWidth = 1;
  for (let y = by + 50; y < by + 240; y += 8) { g.beginPath(); g.moveTo(bx - 52, y); g.lineTo(bx + 52, y); g.stroke(); }
  g.strokeStyle = '#d8ffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(bx - 90, by + 120); g.lineTo(bx + 90, by + 120); g.stroke();
  g.fillStyle = cy;
  for (const [px, py, t] of [[bx, by + 22, 'BRAIN'], [bx - 10, by + 86, 'HEART'], [bx + 14, by + 126, 'LUNGS']]) {
    g.beginPath(); g.arc(px, py, 4, 0, 7); g.fill(); g.font = '11px monospace'; g.textAlign = 'left'; g.fillText(t, px + 52, py - 4);
    g.strokeStyle = cyd; g.beginPath(); g.moveTo(px + 4, py); g.lineTo(px + 50, py - 4); g.stroke();
  }
  // right: graphs
  const gx = 440;
  g.strokeStyle = cyd; g.lineWidth = 1; g.strokeRect(gx, 84, 174, 70); g.strokeRect(gx, 166, 174, 70);
  g.strokeStyle = cy; g.lineWidth = 2; g.beginPath();
  for (let x = 0; x <= 170; x += 2) { const y = 119 + Math.sin(x * 0.11) * 14 + Math.sin(x * 0.37) * 6; x ? g.lineTo(gx + 2 + x, y) : g.moveTo(gx + 2, y); }
  g.stroke();
  g.strokeStyle = '#7ff0b0'; g.beginPath();
  for (let x = 0; x <= 170; x += 2) { const t = (x % 56) / 56; let y = 201; if (t > 0.3 && t < 0.42) y -= Math.sin((t - 0.3) / 0.12 * Math.PI) * 24; if (t > 0.42 && t < 0.5) y += Math.sin((t - 0.42) / 0.08 * Math.PI) * 10; x ? g.lineTo(gx + 2 + x, y) : g.moveTo(gx + 2, y); }
  g.stroke();
  g.fillStyle = cyd; g.font = '11px monospace'; g.fillText('BIOMETRIC TRACE', gx + 6, 98); g.fillText('ECG', gx + 6, 180);
  // gauge
  g.strokeStyle = cyd; g.lineWidth = 5; g.beginPath(); g.arc(gx + 36, 292, 28, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = cy; g.beginPath(); g.arc(gx + 36, 292, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.984); g.stroke();
  g.fillStyle = cy; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.fillText('98.4%', gx + 36, 297);
  g.textAlign = 'left'; g.font = '13px monospace'; g.fillStyle = cy;
  g.fillText('STASIS STABLE', gx + 82, 280); g.fillStyle = cyd; g.fillText('-196.0 C', gx + 82, 298); g.fillText('ALL PODS NOMINAL', gx + 82, 316);
  g.fillStyle = cyd; g.font = '12px monospace'; g.fillText('POD 07  ·  SCAN 100%', 26, 322);
  return c;
}
// floating hologram: wireframe body scan with a bright scan line (transparent, additive)
export function bodyHoloTex() {
  const [c, g] = canvas(256, 384);
  g.clearRect(0, 0, 256, 384);
  const cx = 128;
  const body = new Path2D();
  body.arc(cx, 52, 26, 0, Math.PI * 2);
  body.moveTo(cx - 16, 80); body.lineTo(cx - 72, 98); body.lineTo(cx - 90, 210); body.lineTo(cx - 72, 214); body.lineTo(cx - 54, 130);
  body.lineTo(cx - 50, 210); body.lineTo(cx - 58, 350); body.lineTo(cx - 18, 350); body.lineTo(cx - 6, 230); body.lineTo(cx + 6, 230);
  body.lineTo(cx + 18, 350); body.lineTo(cx + 58, 350); body.lineTo(cx + 50, 210); body.lineTo(cx + 54, 130);
  body.lineTo(cx + 72, 214); body.lineTo(cx + 90, 210); body.lineTo(cx + 72, 98); body.lineTo(cx + 16, 80); body.closePath();
  g.fillStyle = 'rgba(70,210,255,0.16)'; g.fill(body);
  g.shadowColor = '#5ff0ff'; g.shadowBlur = 10; g.strokeStyle = '#8ff6ff'; g.lineWidth = 3; g.stroke(body); g.shadowBlur = 0;
  g.strokeStyle = 'rgba(120,240,255,0.45)'; g.lineWidth = 1;
  for (let y = 100; y < 350; y += 10) { g.beginPath(); g.moveTo(cx - 62, y); g.lineTo(cx + 62, y); g.stroke(); }
  g.strokeStyle = 'rgba(160,250,255,0.5)'; g.beginPath(); g.moveTo(cx, 78); g.lineTo(cx, 350); g.stroke();
  g.strokeStyle = '#e8ffff'; g.lineWidth = 3; g.beginPath(); g.moveTo(20, 190); g.lineTo(236, 190); g.stroke();
  g.fillStyle = '#8ff6ff'; g.font = 'bold 14px monospace'; g.textAlign = 'center'; g.fillText('SCAN OK', cx, 24);
  return c;
}
