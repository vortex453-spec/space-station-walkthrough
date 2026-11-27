// Builds one deck's geometry: merged per-chunk meshes, instanced lights, doors, fixtures, colliders.
import * as THREE from '../vendor/three.module.js';
import { SOLID, CORR, ROOM, DOOR, VOID, DIRS, LIFTS } from './maze.js';

export const S = 3, WH = 3.4, CH = 8;
const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);

const T_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const T_CYL = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false).toNonIndexed();
const T_CYL6 = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false).toNonIndexed();
const T_PLANE = new THREE.PlaneGeometry(1, 1).toNonIndexed();
const T_TORUS = new THREE.TorusGeometry(1, 0.12, 6, 24).toNonIndexed();
const T_TORUS_THIN = new THREE.TorusGeometry(1, 0.06, 5, 16).toNonIndexed();
const T_CYL_OPEN = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).toNonIndexed();
const T_SPHERE = new THREE.SphereGeometry(1, 10, 6).toNonIndexed();

class Builder {
  constructor() { this.chunks = new Map(); this.tx = 0; this.ty = 0; }
  bucket(key, tx = this.tx, ty = this.ty) {
    const cx = Math.floor(tx / CH), cy = Math.floor(ty / CH), ck = cx + ',' + cy;
    let c = this.chunks.get(ck); if (!c) { c = { cx, cy, m: new Map() }; this.chunks.set(ck, c); }
    let b = c.m.get(key); if (!b) { b = { p: [], n: [], u: [] }; c.m.set(key, b); } return b;
  }
  geo(key, g, m) {
    const b = this.bucket(key); const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(m); const v = new V3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); b.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z);
      if (U) b.u.push(U.getX(i), U.getY(i)); else b.u.push(0, 0);
    }
  }
  quad(key, a, bq, c, d, n, uv = [0, 0, 1, 0, 1, 1, 0, 1]) { // a,b,c,d CCW seen from the front (normal side)
    const B = this.bucket(key);
    const e1 = new V3().subVectors(bq, a), e2 = new V3().subVectors(c, a), cr = new V3().crossVectors(e1, e2);
    let pts = [a, bq, c, a, c, d], uvs = [0, 1, 2, 0, 2, 3];
    if (cr.dot(n) < 0) { pts = [a, c, bq, a, d, c]; uvs = [0, 2, 1, 0, 3, 2]; }
    pts.forEach((p, i) => { B.p.push(p.x, p.y, p.z); B.n.push(n.x, n.y, n.z); const k = uvs[i]; B.u.push(uv[k * 2], uv[k * 2 + 1]); });
  }
}

// a frame on a wall: u along wall (right), v up, w out of wall into the room
function frameAt(x, z, d) {
  const [dx, dy] = DIRS[d];
  const r = new V3(-dy, 0, dx), n = new V3(-dx, 0, -dy);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, UP, n));
  return { c: new V3(x, 0, z), r, n, q, d };
}
function faceFrame(tx, ty, d) { const [dx, dy] = DIRS[d]; return frameAt((tx + 0.5) * S + dx * S / 2, (ty + 0.5) * S + dy * S / 2, d); }
function local(f, u, v, w) { return f.c.clone().addScaledVector(f.r, u).addScaledVector(UP, v).addScaledVector(f.n, w); }

export function buildDeck(D, mats, screensCount) {
  const { W, H, grid, roomOf, I, isOpen } = D;
  const R = D.R; // continue deterministic rng
  const B = new Builder();
  const colliders = Array.from({ length: W * H }, () => []);
  const fixtures = [];
  const ceilInst = [], amberInst = [], beaconInst = [];
  const sparks = [], beeps = [], anim = [];
  const g = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? SOLID : grid[I(x, y)]);
  const M = new THREE.Matrix4();
  const tmpS = new V3();

  const addCollider = (minx, maxx, minz, maxz) => {
    const box = { minx, maxx, minz, maxz };
    for (let ty = Math.floor(minz / S); ty <= Math.floor(maxz / S); ty++)
      for (let tx = Math.floor(minx / S); tx <= Math.floor(maxx / S); tx++) if (tx >= 0 && ty >= 0 && tx < W && ty < H) colliders[I(tx, ty)].push(box);
    return box;
  };
  const box = (key, x, y, z, sx, sy, sz, q = null) => { M.compose(new V3(x, y, z), q || new THREE.Quaternion(), tmpS.set(sx, sy, sz)); B.geo(key, T_BOX, M); };
  const lbox = (f, key, u, v, w, sx, sy, sz, collide = false, tilt = 0) => {
    const p = local(f, u, v, w); let q = f.q;
    if (tilt) q = f.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), tilt));
    M.compose(p, q, tmpS.set(sx, sy, sz)); B.geo(key, T_BOX, M);
    if (collide) { const hx = Math.abs(f.r.x) * sx / 2 + Math.abs(f.n.x) * sz / 2, hz = Math.abs(f.r.z) * sx / 2 + Math.abs(f.n.z) * sz / 2; addCollider(p.x - hx, p.x + hx, p.z - hz, p.z + hz); }
    return p;
  };
  const lplane = (f, key, u, v, w, sx, sy, tilt = 0) => {
    const p = local(f, u, v, w); let q = f.q;
    if (tilt) q = f.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), tilt));
    M.compose(p, q, tmpS.set(sx, sy, 1)); B.geo(key, T_PLANE, M); return p;
  };
  const cyl = (key, a, b, r, tmpl = T_CYL) => {
    const dir = new V3().subVectors(b, a); const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    M.compose(a.clone().add(b).multiplyScalar(0.5), q, tmpS.set(r, len, r)); B.geo(key, tmpl, M);
  };
  const vcyl = (key, x, y0, y1, z, r, collide = false, tmpl = T_CYL) => { cyl(key, new V3(x, y0, z), new V3(x, y1, z), r, tmpl); if (collide) addCollider(x - r, x + r, z - r, z + r); };
  const lcylU = (f, key, u0, u1, v, w, r, tmpl = T_CYL) => cyl(key, local(f, u0, v, w), local(f, u1, v, w), r, tmpl);
  const torus = (key, p, q, s, tmpl = T_TORUS) => { M.compose(p, q, tmpS.set(s, s, s)); B.geo(key, tmpl, M); };
  const sphere = (key, p, s) => { M.compose(p, new THREE.Quaternion(), tmpS.set(s.x ?? s, s.y ?? s, s.z ?? s)); B.geo(key, T_SPHERE, M); };

  const fixture = (x, y, z, color, intensity, mode = 'steady', inst = null) => {
    const fx = { pos: new V3(x, y, z), color: new THREE.Color(color), intensity, mode, phase: R() * 100, inst, level: 1 };
    fixtures.push(fx); return fx;
  };
  const ceilLight = (x, z, alongX, color = 0xe8f0ff, intensity = 9, modeChance = true) => {
    let mode = 'steady'; const rr = R();
    if (modeChance) { if (rr < 0.07) mode = 'flicker'; else if (rr < 0.1) mode = 'broken'; }
    const inst = { list: ceilInst, index: ceilInst.length, color: new THREE.Color(color) };
    ceilInst.push({ x, z, alongX });
    return fixture(x, WH - 0.15, z, color, intensity, mode, inst);
  };

  // decide windows
  const win = new Set();
  const isBorder = (x, y) => x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const t = g(x, y); if (t !== CORR && t !== ROOM) continue;
    const rt = t === ROOM ? D.rooms[roomOf[I(x, y)]].type : 'corr';
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1]; const nt = g(nx, ny);
      const outward = isBorder(nx, ny) || nt === VOID;
      if (!outward) continue;
      let p = rt === 'corr' ? 0.6 : rt === 'supply' ? 0.3 : rt === 'lift' ? 0 : 0.7;
      if (rt === 'bridge') p = DIRS[d][1] === -1 ? 1 : 0.6;
      if (R() < p) win.add(I(x, y) * 4 + d);
    }
  }

  // ---------- tiles: floor, ceiling, walls ----------
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const t = g(tx, ty); B.tx = tx; B.ty = ty;
    const x0 = tx * S, x1 = x0 + S, z0 = ty * S, z1 = z0 + S;
    if (t === VOID) {
      for (let d = 0; d < 4; d++) { // outer hull faces looking into the void
        const nx = tx + DIRS[d][0], ny = ty + DIRS[d][1]; if (g(nx, ny) === VOID) continue;
        const f = faceFrame(tx, ty, d);
        if (isOpen(nx, ny) && win.has(I(nx, ny) * 4 + (d ^ 1))) continue; // window, leave hole
        const a = local(f, -S / 2, -1.2, 0), b = local(f, S / 2, -1.2, 0), c = local(f, S / 2, WH + 1.2, 0), dd = local(f, -S / 2, WH + 1.2, 0);
        B.quad('hull', a, b, c, dd, f.n.clone().negate(), [0, 0, 1.5, 0, 1.5, 2, 0, 2]);
      }
      // hull rim above/below
      continue;
    }
    if (!isOpen(tx, ty)) continue;
    const room = t === ROOM ? D.rooms[roomOf[I(tx, ty)]] : null;
    const rt = room ? room.type : 'corr';
    const floorKey = room ? (rt === 'bridge' ? 'floorDark' : 'floorPlate') : 'floorGrate';
    B.quad(floorKey, new V3(x0, 0, z1), new V3(x1, 0, z1), new V3(x1, 0, z0), new V3(x0, 0, z0), new V3(0, 1, 0));
    B.quad(room ? 'ceilRoom' : 'ceil', new V3(x0, WH, z0), new V3(x1, WH, z0), new V3(x1, WH, z1), new V3(x0, WH, z1), new V3(0, -1, 0), [0, 0, 2, 0, 2, 2, 0, 2]);
    const wallKey = room ? 'wall_' + rt : 'wallCorr' + ((tx * 7 + ty * 13) % 3);
    for (let d = 0; d < 4; d++) {
      const nx = tx + DIRS[d][0], ny = ty + DIRS[d][1];
      if (isOpen(nx, ny)) continue;
      const f = faceFrame(tx, ty, d);
      const P = (u, v) => local(f, u - S / 2, v * WH, 0);
      const rect = (u0, u1, v0, v1) => B.quad(wallKey, P(u0 * S, v0), P(u1 * S, v0), P(u1 * S, v1), P(u0 * S, v1), f.n, [u0, v0, u1, v0, u1, v1, u0, v1]);
      const isWin = win.has(I(tx, ty) * 4 + d);
      if (isWin) {
        const big = rt === 'bridge';
        const wu0 = big ? 0.03 : 0.17, wu1 = big ? 0.97 : 0.83, wv0 = big ? 0.15 : 0.27, wv1 = big ? 0.95 : 0.77;
        rect(0, 1, 0, wv0); rect(0, 1, wv1, 1); rect(0, wu0, wv0, wv1); rect(wu1, 1, wv0, wv1);
        // frame + glass
        const cu = (wu0 + wu1) / 2 * S - S / 2, cw = (wu1 - wu0) * S, cv = (wv0 + wv1) / 2 * WH, ch = (wv1 - wv0) * WH;
        lbox(f, 'frame', cu, wv0 * WH, 0.06, cw + 0.16, 0.14, 0.2);
        lbox(f, 'frame', cu, wv1 * WH, 0.04, cw + 0.16, 0.12, 0.14);
        lbox(f, 'frame', cu - cw / 2, cv, 0.04, 0.12, ch, 0.14);
        lbox(f, 'frame', cu + cw / 2, cv, 0.04, 0.12, ch, 0.14);
        if (!big) lbox(f, 'frame', cu, cv, 0.03, 0.06, ch, 0.06);
        // tunnel walls into the hull (window depth)
        const depth = 0.5;
        const wp = (u, v, w) => local(f, u, v, w);
        const ul = cu - cw / 2, ur = cu + cw / 2, vb = wv0 * WH, vt = wv1 * WH;
        B.quad('frame', wp(ul, vb, -depth), wp(ur, vb, -depth), wp(ur, vb, 0), wp(ul, vb, 0), UP);
        B.quad('frame', wp(ul, vt, 0), wp(ur, vt, 0), wp(ur, vt, -depth), wp(ul, vt, -depth), UP.clone().negate());
        B.quad('frame', wp(ul, vb, -depth), wp(ul, vb, 0), wp(ul, vt, 0), wp(ul, vt, -depth), f.r);
        B.quad('frame', wp(ur, vb, 0), wp(ur, vb, -depth), wp(ur, vt, -depth), wp(ur, vt, 0), f.r.clone().negate());
        lplane(f, 'glass', cu, cv, -0.25, cw, ch);
      } else rect(0, 1, 0, 1);

      // corridor dressing
      if (t === CORR) {
        const pipes = (d === 0 || d === 3);
        if (pipes) {
          lcylU(f, 'pipe', -S / 2, S / 2, 3.02, 0.24, 0.14);
          lcylU(f, 'pipe', -S / 2, S / 2, 2.72, 0.2, 0.09);
          lcylU(f, 'pipeDark', -0.6, -0.48, 3.02, 0.24, 0.165);
          lcylU(f, 'pipeDark', 0.9, 1.02, 3.02, 0.24, 0.165);
        } else {
          for (let k = 0; k < 4; k++) lcylU(f, 'cable', -S / 2, S / 2, 2.85 + k * 0.08, 0.08 + (k % 2) * 0.05, 0.03, T_CYL6);
          lbox(f, 'darkMetal', 0, 3.22, 0.18, S, 0.04, 0.34);
          lcylU(f, 'pipe', -S / 2, S / 2, 2.55, 0.12, 0.05);
        }
        // brass handrail on brackets
        lcylU(f, 'brass', -S / 2, S / 2, 1.0, 0.3, 0.032);
        for (const u of [-0.75, 0.75]) lbox(f, 'darkMetal', u, 1.0, 0.16, 0.04, 0.05, 0.3);
        if (!isWin) {
          const rr = R();
          if (rr < 0.28) { // electrical cabinet
            const u = (R() - 0.5) * 1.6;
            lbox(f, 'cabinet', u, 0.85, 0.12, 0.7, 1.3, 0.24);
            lbox(f, R() < 0.5 ? 'ledG' : 'ledR', u + 0.22, 1.35, 0.25, 0.05, 0.05, 0.02);
            lbox(f, 'ledA', u + 0.12, 1.35, 0.25, 0.05, 0.05, 0.02);
          } else if (rr < 0.4) { // tall service unit
            const u = (R() - 0.5) * 1.4;
            lbox(f, 'cabinet', u, 1.15, 0.14, 0.8, 2.1, 0.28);
            lbox(f, 'darkMetal', u, 1.6, 0.29, 0.5, 0.3, 0.02);
          } else if (rr < 0.48) { // amber wall lamp
            const p = lbox(f, 'darkMetal', 0.6, 2.25, 0.05, 0.2, 0.26, 0.1);
            const lp = local(f, 0.6, 2.25, 0.13);
            amberInst.push({ p: lp, q: f.q });
            fixture(lp.x, lp.y, lp.z, 0xffa040, 5, R() < 0.2 ? 'flicker' : 'steady');
          } else if (rr < 0.53 && sparks.length < 12) { // damaged panel with sparks
            const u = (R() - 0.5) * 1.2;
            lbox(f, 'scorch', u, 2.05, 0.03, 0.9, 0.75, 0.05);
            cyl('cable', local(f, u - 0.2, 2.35, 0.06), local(f, u - 0.05, 1.6, 0.25), 0.025, T_CYL6);
            cyl('cable', local(f, u + 0.15, 2.3, 0.06), local(f, u + 0.25, 1.75, 0.18), 0.02, T_CYL6);
            const sp = local(f, u - 0.05, 1.62, 0.25);
            const fx = fixture(sp.x, sp.y, sp.z, 0xffb060, 0, 'spark');
            sparks.push({ p: sp, n: f.n.clone(), fx, timer: 0.5 + R() * 3 });
          }
        }
      }
    }
    // ceiling lights for corridors
    if (t === CORR && (tx + ty) % 2 === 0) {
      const alongX = !(isOpen(tx - 1, ty) || isOpen(tx + 1, ty)); // corridor runs along z -> panel along x
      ceilLight(x0 + S / 2, z0 + S / 2, alongX);
    }
    if (t === CORR || t === DOOR) { // ceiling beams
      box('darkMetal', x0 + S / 2, WH - 0.06, z0 + 0.05, S, 0.12, 0.1);
      box('darkMetal', x0 + 0.05, WH - 0.06, z0 + S / 2, 0.1, 0.12, S);
    }
    // dead-end hatch
    if (t === CORR && D.openCount(tx, ty) === 1) {
      for (let d = 0; d < 4; d++) {
        const nx = tx + DIRS[d][0], ny = ty + DIRS[d][1]; if (isOpen(nx, ny)) continue;
        const od = d ^ 1; if (!isOpen(tx + DIRS[od][0], ty + DIRS[od][1])) continue;
        if (win.has(I(tx, ty) * 4 + d)) break;
        const f = faceFrame(tx, ty, d);
        const c = local(f, 0, 1.45, 0.08);
        torus('darkMetal', c, f.q, 1.15);
        M.compose(local(f, 0, 1.45, 0.05), f.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2)), tmpS.set(1.05, 0.1, 1.05)); B.geo('hatch', T_CYL, M);
        torus('brass', local(f, 0, 1.45, 0.2), f.q, 0.35, T_TORUS_THIN);
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; cyl('brass', local(f, 0, 1.45, 0.2), local(f, Math.cos(a) * 0.35, 1.45 + Math.sin(a) * 0.35, 0.2), 0.025, T_CYL6); }
        for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; lbox(f, 'metal', Math.cos(a) * 1.0, 1.45 + Math.sin(a) * 1.0, 0.13, 0.08, 0.08, 0.06); }
        lbox(f, 'ledR', 0, 2.85, 0.1, 0.25, 0.08, 0.05);
        break;
      }
    }
  }

  // ---------- warning beacons at junctions ----------
  const junctions = [];
  for (let ty = 1; ty < H - 1; ty++) for (let tx = 1; tx < W - 1; tx++) if (g(tx, ty) === CORR && D.openCount(tx, ty) >= 3) junctions.push([tx, ty]);
  for (const [tx, ty] of junctions) {
    if (R() > 0.22) continue;
    B.tx = tx; B.ty = ty;
    let placedB = false;
    for (let d = 0; d < 4 && !placedB; d++) {
      if (isOpen(tx + DIRS[d][0], ty + DIRS[d][1])) continue;
      const f = faceFrame(tx, ty, d);
      lbox(f, 'darkMetal', 0, 2.45, 0.08, 0.22, 0.12, 0.16);
      const p = local(f, 0, 2.58, 0.1);
      const inst = { list: beaconInst, index: beaconInst.length, color: new THREE.Color(0xff2a10) };
      beaconInst.push({ p });
      const fx = fixture(p.x, p.y, p.z, 0xff2a10, 14, 'beacon', inst);
      placedB = true;
    }
  }

  // ---------- rooms ----------
  const blanketCols = ['blanket0', 'blanket1', 'blanket2'];
  for (const room of D.alive) {
    const { x, y, w, h, type } = room;
    const doorAdj = new Set();
    for (const dr of room.doors) for (const [dx, dy] of DIRS) { const ax = dr.x + dx, ay = dr.y + dy; if (roomOf[I(ax, ay)] === room.id) doorAdj.add(I(ax, ay)); }
    const faces = [];
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) {
      if (doorAdj.has(I(tx, ty))) continue;
      for (let d = 0; d < 4; d++) { if (isOpen(tx + DIRS[d][0], ty + DIRS[d][1])) continue; faces.push({ tx, ty, d, win: win.has(I(tx, ty) * 4 + d) }); }
    }
    const cx = (x + w / 2) * S, cz = (y + h / 2) * S;
    // room lighting
    const lc = { computer: 0xcfe6ff, quarters: 0xffe2bf, supply: 0xf2f2e8, engineering: 0xffd2a0, mess: 0xfff0d8, medbay: 0xf0fbff, lift: 0xdde8ff, bridge: 0xc4dcff }[type];
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) {
      if ((tx + ty) % 2) continue; B.tx = tx; B.ty = ty;
      if (type === 'bridge' && ty === y) continue;
      ceilLight((tx + 0.5) * S, (ty + 0.5) * S, true, lc, type === 'bridge' ? 9 : 8, type !== 'lift');
    }
    for (const fc of faces) {
      B.tx = fc.tx; B.ty = fc.ty;
      const f = faceFrame(fc.tx, fc.ty, fc.d);
      const r = R();
      if (type === 'computer') {
        if (fc.win) { consoleDesk(f, 0, 0.9); continue; }
        if (r < 0.55) { consoleDesk(f, 0, 1.4); wallScreen(f, 0, 2.3, 1.6, 0.8); }
        else { for (const u of [-0.95, 0, 0.95]) { lbox(f, 'rack', u, 1.1, 0.42, 0.9, 2.2, 0.8, true); } }
      } else if (type === 'quarters') {
        if (fc.win) { if (r < 0.5) deskSet(f, 0); continue; }
        if (r < 0.45) bunk(f, fc);
        else if (r < 0.7) { locker(f, -0.8); locker(f, -0.15); poster(f, 0.8); }
        else { deskSet(f, -0.2); poster(f, 0.9); }
      } else if (type === 'supply') {
        if (r < 0.5 && !fc.win) shelf(f);
        else crateStack(local(f, (R() - 0.5) * 1.2, 0, 0.75));
      } else if (type === 'engineering') {
        if (!fc.win) { lbox(f, 'cabinet', 0, 1.2, 0.5, 2.6, 2.4, 1.0, true); lbox(f, 'ledG', -0.8, 1.9, 1.01, 0.4, 0.1, 0.02); lbox(f, 'screenK0', 0.4, 1.6, 1.01, 0.9, 0.5, 0.02); for (const v of [2.7, 2.95]) lcylU(f, 'pipeDark', -S / 2, S / 2, v, 0.2, 0.1); }
      } else if (type === 'mess') {
        if (!fc.win && r < 0.6) { lbox(f, 'cabinet', 0, 0.48, 0.35, 2.8, 0.96, 0.7, true); lbox(f, 'metal', 0, 0.98, 0.37, 2.9, 0.04, 0.74); lbox(f, 'cabinet', 0, 2.2, 0.2, 2.6, 0.7, 0.4); }
      } else if (type === 'medbay') {
        if (!fc.win && r < 0.6) { lbox(f, 'metal', 0, 0.45, 0.6, 0.9, 0.1, 2.0, true); lbox(f, 'sheet', 0, 0.55, 0.65, 0.85, 0.12, 1.8); lbox(f, 'pillow', 0, 0.65, 0.1 + 0.2, 0.6, 0.1, 0.3); wallScreen(f, 0.9, 1.8, 0.6, 0.4); }
        else if (!fc.win) { lbox(f, 'sheet', 0, 1.0, 0.25, 2.2, 2.0, 0.5, true); }
      } else if (type === 'lift') {
        if (!fc.win) { lbox(f, 'liftTrim', 0, 0.1, 0.03, S, 0.08, 0.06); lbox(f, 'liftTrim', 0, 2.75, 0.03, S, 0.06, 0.06); }
      } else if (type === 'bridge') {
        if (!fc.win) { consoleDesk(f, 0, 1.4); wallScreen(f, 0, 2.35, 2.0, 1.0); }
      }
    }
    B.tx = x + (w >> 1); B.ty = y + (h >> 1);
    // centre pieces
    if (type === 'quarters') {
      const tx = cx, tz = cz;
      vcyl('darkMetal', tx, 0, 0.72, tz, 0.06); box('table', tx, 0.75, tz, 1.2, 0.05, 0.8); addCollider(tx - 0.6, tx + 0.6, tz - 0.4, tz + 0.4);
      vcyl('mug', tx + 0.3, 0.78, 0.9, tz + 0.1, 0.04); box('book', tx - 0.25, 0.8, tz - 0.1, 0.25, 0.05, 0.18);
      for (const s of [-1, 1]) chairAt(tx + s * 0.85, tz, s);
      if (R() < 0.6) { box('plantPot', tx - 0.4, 0.84, tz + 0.2, 0.12, 0.14, 0.12); sphere('plant', new V3(tx - 0.4, 1.0, tz + 0.2), 0.14); }
    } else if (type === 'computer') {
      if (w >= 5 && h >= 3) { // holo table
        vcyl('darkMetal', cx, 0, 0.9, cz, 0.5, true); vcyl('holo', cx, 0.9, 0.95, cz, 0.45);
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 1), mats.holoWire); m.position.set(cx, 1.5, cz); anim.push({ m, spin: 0.6 });
        fixture(cx, 1.4, cz, 0x40c8ff, 3, 'glow');
      }
      fixture(cx, 1.4, cz, 0x6ab8ff, 3, 'glow');
    } else if (type === 'supply') {
      if (w >= 5 && h >= 5) crateStack(new V3(cx, 0, cz));
      for (let k = 0; k < 2; k++) barrels(new V3(cx + (R() - 0.5) * (w - 2.2) * S, 0, cz + (R() - 0.5) * (h - 2.2) * S));
    } else if (type === 'engineering') {
      vcyl('darkMetal', cx, 0, 0.4, cz, 1.2, true); vcyl('reactor', cx, 0.4, WH - 0.3, cz, 0.6); vcyl('darkMetal', cx, WH - 0.4, WH, cz, 1.0);
      for (const v of [1.0, 1.8, 2.6]) torus('metal', new V3(cx, v, cz), new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2), 0.68, T_TORUS);
      fixture(cx, 1.8, cz, 0x40e0ff, 14, 'pulse');
      addCollider(cx - 1.2, cx + 1.2, cz - 1.2, cz + 1.2);
    } else if (type === 'mess') {
      for (let k = 0; k < Math.max(1, (w - 2) >> 1); k++) {
        const tx = (x + 1.5 + k * 2) * S - S / 2 + S / 2, tz = cz;
        box('table', tx, 0.75, tz, 1.0, 0.05, Math.min(h - 1.5, 3.5) * S * 0.5);
        const len = Math.min(h - 1.5, 3.5) * S * 0.5; vcyl('darkMetal', tx, 0, 0.72, tz, 0.08);
        box('chair', tx - 0.75, 0.45, tz, 0.35, 0.06, len); box('chair', tx + 0.75, 0.45, tz, 0.35, 0.06, len);
        addCollider(tx - 0.95, tx + 0.95, tz - len / 2, tz + len / 2);
        for (let m = 0; m < 3; m++) vcyl('mug', tx + (R() - 0.5) * 0.6, 0.78, 0.88, tz + (R() - 0.5) * len * 0.8, 0.04);
      }
    } else if (type === 'lift') {
      vcyl('darkMetal', cx, 0, 0.06, cz, 1.3); vcyl('liftPad', cx, 0.06, 0.09, cz, 1.15);
      torus('liftTrim', new V3(cx, 0.1, cz), new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2), 1.22, T_TORUS_THIN);
      torus('liftTrim', new V3(cx, WH - 0.05, cz), new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2), 1.22, T_TORUS);
      vcyl('liftBeam', cx, 0.1, WH - 0.05, cz, 1.12, false, T_CYL_OPEN);
      vcyl('liftCore', cx, 0.1, WH - 0.05, cz, 0.35, false, T_CYL_OPEN);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; vcyl('liftTrim', cx + Math.cos(a) * 1.35, 0, WH, cz + Math.sin(a) * 1.35, 0.06); }
      fixture(cx, 1.6, cz, 0x30e8ff, 16, 'glow');
      room.liftCenter = new V3(cx, 0, cz);
      // deck sign on a wall
      for (const fc of faces) { if (fc.win) continue; const f = faceFrame(fc.tx, fc.ty, fc.d); B.tx = fc.tx; B.ty = fc.ty; lplane(f, 'deckSign' + D.deck, 0, 2.2, 0.02, 1.2, 0.6); break; }
    } else if (type === 'bridge') {
      buildBridge(room);
    }
  }

  function consoleDesk(f, u, width) {
    lbox(f, 'darkMetal', u, 0.42, 0.45, width, 0.84, 0.7, true);
    lbox(f, 'metal', u, 0.86, 0.5, width + 0.08, 0.05, 0.8);
    lbox(f, 'keys', u, 0.9, 0.62, width * 0.7, 0.02, 0.22);
    const k = Math.floor(R() * screensCount);
    lbox(f, 'darkMetal', u, 1.25, 0.2, width * 0.95, 0.7, 0.06, false, -0.25);
    lplane(f, 'screenK' + k, u, 1.25, 0.24, width * 0.88, 0.6, -0.25);
    const p = local(f, u, 1.2, 0.5); beeps.push(p);
  }
  function wallScreen(f, u, v, sw, sh) {
    lbox(f, 'darkMetal', u, v, 0.03, sw + 0.1, sh + 0.1, 0.05);
    lplane(f, 'screenK' + Math.floor(R() * screensCount), u, v, 0.06, sw, sh);
  }
  function bunk(f, fc) {
    for (const u of [-1.1, 1.1]) for (const w of [0.08, 0.95]) { const a = local(f, u, 0, w), b = local(f, u, 2.1, w); cyl('metal', a, b, 0.035, T_CYL6); }
    lbox(f, 'metal', 0, 0.35, 0.5, 2.25, 0.08, 0.95, true);
    lbox(f, 'mattress', 0, 0.45, 0.5, 2.1, 0.14, 0.85);
    lbox(f, blanketCols[Math.floor(R() * 3)], 0.25, 0.53, 0.5, 1.5, 0.04, 0.9);
    lbox(f, 'pillow', -0.85, 0.56, 0.5, 0.35, 0.08, 0.6);
    lbox(f, 'metal', 0, 1.45, 0.5, 2.25, 0.08, 0.95);
    lbox(f, 'mattress', 0, 1.55, 0.5, 2.1, 0.14, 0.85);
    lbox(f, blanketCols[Math.floor(R() * 3)], 0.3, 1.63, 0.5, 1.4, 0.04, 0.9);
    lbox(f, 'pillow', -0.85, 1.66, 0.5, 0.35, 0.08, 0.6);
    lplane(f, 'photo' + Math.floor(R() * 3), 0.6, 1.0, 0.012, 0.3, 0.22);
    const lp = lbox(f, 'lampWarm', -0.9, 1.05, 0.06, 0.12, 0.08, 0.06);
  }
  function locker(f, u) { lbox(f, 'locker', u, 1.0, 0.27, 0.6, 2.0, 0.5, true); }
  function poster(f, u) { lplane(f, 'poster' + Math.floor(R() * 4), u, 1.65, 0.012, 0.6, 0.85); }
  function deskSet(f, u) {
    lbox(f, 'table', u, 0.75, 0.35, 1.4, 0.05, 0.65, true);
    for (const s of [-0.62, 0.62]) lbox(f, 'darkMetal', u + s, 0.37, 0.35, 0.05, 0.74, 0.6);
    lbox(f, 'darkMetal', u + 0.45, 0.78, 0.25, 0.12, 0.03, 0.12);
    cyl('darkMetal', local(f, u + 0.45, 0.78, 0.25), local(f, u + 0.45, 1.15, 0.35), 0.015, T_CYL6);
    lbox(f, 'lampWarm', u + 0.45, 1.15, 0.38, 0.14, 0.06, 0.1);
    lbox(f, 'darkMetal', u - 0.2, 0.95, 0.18, 0.5, 0.35, 0.03, false, -0.1);
    lplane(f, 'screenK' + Math.floor(R() * screensCount), u - 0.2, 0.95, 0.2, 0.46, 0.3, -0.1);
    lplane(f, 'photo' + Math.floor(R() * 3), u + 0.1, 0.86, 0.2, 0.12, 0.09, -0.3);
    vcyl('mug', local(f, u - 0.5, 0, 0.45).x, 0.78, 0.88, local(f, u - 0.5, 0, 0.45).z, 0.04);
    const cp = local(f, u, 0, 0.95); chairAt(cp.x, cp.z, 0, f);
  }
  function chairAt(x, z, s, f = null) {
    box('chair', x, 0.45, z, 0.45, 0.06, 0.45); vcyl('darkMetal', x, 0, 0.45, z, 0.03, false, T_CYL6);
    if (f) { const p = new V3(x, 0, z).addScaledVector(f.n, 0.22); box('chair', p.x, 0.75, p.z, f.n.x ? 0.06 : 0.45, 0.55, f.n.x ? 0.45 : 0.06); }
    else box('chair', x + s * 0.22, 0.75, z, 0.06, 0.55, 0.45);
  }
  function shelf(f) {
    for (const u of [-1.3, 1.3]) for (const w of [0.08, 0.72]) cyl('metal', local(f, u, 0, w), local(f, u, 2.6, w), 0.03, T_CYL6);
    for (const v of [0.15, 0.85, 1.55, 2.25]) {
      lbox(f, 'shelf', 0, v, 0.4, 2.65, 0.04, 0.68);
      let u = -1.2;
      while (u < 1.1) { const sw = 0.25 + R() * 0.45, sh = 0.2 + R() * 0.4; if (R() < 0.8) lbox(f, R() < 0.5 ? 'cardboard' : 'crate' + Math.floor(R() * 4), u + sw / 2, v + 0.02 + sh / 2, 0.4, sw, sh, 0.45 + R() * 0.15); u += sw + 0.05; }
    }
    { const p = local(f, 0, 0, 0.4); const hx = Math.abs(f.r.x) * 1.35 + Math.abs(f.n.x) * 0.38, hz = Math.abs(f.r.z) * 1.35 + Math.abs(f.n.z) * 0.38; addCollider(p.x - hx, p.x + hx, p.z - hz, p.z + hz); }
  }
  function crateStack(p) {
    const n = 1 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const s = 0.8 + R() * 0.3; const ox = (R() - 0.5) * 0.15, oz = (R() - 0.5) * 0.15;
      box('crate' + Math.floor(R() * 4), p.x + ox, i * 0.95 + s / 2, p.z + oz, s, s * 0.95, s, new THREE.Quaternion().setFromAxisAngle(UP, (R() - 0.5) * 0.3));
    }
    if (R() < 0.6) { const s2 = 0.7; box('crate' + Math.floor(R() * 4), p.x + 0.85, s2 / 2, p.z + (R() - 0.5) * 0.3, s2, s2, s2); addCollider(p.x - 0.55, p.x + 1.25, p.z - 0.55, p.z + 0.55); }
    else addCollider(p.x - 0.55, p.x + 0.55, p.z - 0.55, p.z + 0.55);
  }
  function barrels(p) {
    const n = 2 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) { const a = i * 2.3; const bx = p.x + Math.cos(a) * 0.38 * (i > 0), bz = p.z + Math.sin(a) * 0.38 * (i > 0); vcyl('barrel', bx, 0, 0.95, bz, 0.3); vcyl('darkMetal', bx, 0.95, 0.97, bz, 0.27); }
    addCollider(p.x - 0.75, p.x + 0.75, p.z - 0.75, p.z + 0.75);
  }
  function buildBridge(room) {
    const { x, y, w, h } = room; const cx = (x + w / 2) * S;
    // raised command dais + captain's chair facing the forward window (north, -z)
    const chairZ = (y + 4.2) * S;
    vcyl('darkMetal', cx, 0, 0.25, chairZ, 2.2); torus('ledA', new V3(cx, 0.26, chairZ), new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2), 2.1, T_TORUS_THIN);
    B.tx = Math.floor(cx / S); B.ty = Math.floor(chairZ / S);
    vcyl('metal', cx, 0.25, 0.6, chairZ, 0.12);
    box('captainChair', cx, 0.72, chairZ, 0.9, 0.18, 0.85);
    box('captainChair', cx, 1.35, chairZ + 0.42, 0.9, 1.2, 0.16);
    box('captainChair', cx, 2.0, chairZ + 0.4, 0.5, 0.3, 0.14);
    for (const s of [-1, 1]) { box('captainChair', cx + s * 0.5, 0.95, chairZ, 0.14, 0.12, 0.8); box('screenK3', cx + s * 0.5, 1.02, chairZ - 0.15, 0.1, 0.01, 0.3); }
    addCollider(cx - 0.65, cx + 0.65, chairZ - 0.5, chairZ + 0.55);
    // forward helm consoles (free-standing, facing the captain)
    for (const [ox, oz] of [[-4.5, -5.8], [-1.5, -6.6], [1.5, -6.6], [4.5, -5.8]]) {
      const f = frameAt(cx + ox, chairZ + oz - 0.45, 3); B.tx = Math.floor((cx + ox) / S); B.ty = Math.floor((chairZ + oz) / S);
      consoleDesk(f, 0, 2.0);
    }
    // side stations
    for (const s of [-1, 1]) {
      const f = frameAt(cx + s * 7.5, chairZ - 1.2, s < 0 ? 0 : 1); B.tx = Math.floor((cx + s * 7.5) / S); B.ty = Math.floor(chairZ / S);
      consoleDesk(f, 0, 1.8);
      chairAt(cx + s * 6.3, chairZ - 1.2, -s);
    }
    // tactical holo table behind the chair
    const hz = chairZ + 3.6; B.ty = Math.floor(hz / S);
    vcyl('darkMetal', cx, 0, 0.95, hz, 1.1, true); vcyl('holo', cx, 0.95, 1.0, hz, 1.0);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), mats.holoWire); m.position.set(cx, 1.75, hz); anim.push({ m, spin: 0.3 });
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.01, 4, 48), mats.holoWire); r2.position.set(cx, 1.75, hz); r2.rotation.x = 1.2; anim.push({ m: r2, spin: -0.2, axis: 'z' });
    fixture(cx, 1.6, hz, 0x40c8ff, 6, 'glow');
    fixture(cx, 1.2, chairZ - 6, 0x6ab8ff, 6, 'glow');
    room.captainChair = new V3(cx, 0, chairZ);
  }

  // ---------- wayfinding: shortest path to the nearest lift ----------
  const ldist = new Int32Array(W * H).fill(-1), lwho = new Int8Array(W * H).fill(-1);
  const bq = [];
  for (const r of D.alive) if (r.type === 'lift') { const L = 'ABCD'.indexOf(r.name.slice(-1)); for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) { ldist[I(xx, yy)] = 0; lwho[I(xx, yy)] = L; bq.push(I(xx, yy)); } }
  for (let qi = 0; qi < bq.length; qi++) {
    const k = bq[qi], x = k % W, y = (k / W) | 0;
    for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (isOpen(nx, ny) && ldist[I(nx, ny)] < 0) { ldist[I(nx, ny)] = ldist[k] + 1; lwho[I(nx, ny)] = lwho[k]; bq.push(I(nx, ny)); } }
  }
  const waySigns = [];
  for (const [tx, ty] of junctions) {
    if (R() > 0.3) continue;
    const k = I(tx, ty); if (ldist[k] <= 0) continue;
    let step = -1;
    for (let d = 0; d < 4; d++) { const nx = tx + DIRS[d][0], ny = ty + DIRS[d][1]; if (isOpen(nx, ny) && ldist[I(nx, ny)] === ldist[k] - 1) { step = d; break; } }
    if (step < 0) continue;
    for (let d = 0; d < 4; d++) {
      if (isOpen(tx + DIRS[d][0], ty + DIRS[d][1])) continue;
      const f = faceFrame(tx, ty, d);
      const sd = new V3(DIRS[step][0], 0, DIRS[step][1]);
      const dot = sd.dot(f.r); if (Math.abs(dot) < 0.5) continue;
      B.tx = tx; B.ty = ty;
      const letter = 'ABCD'[lwho[k]];
      lbox(f, 'darkMetal', 0, 2.05, 0.03, 1.12, 0.46, 0.04);
      lplane(f, 'way' + letter + (dot > 0 ? 'R' : 'L'), 0, 2.05, 0.055, 1.05, 0.4);
      const p = local(f, 0, 2.05, 0.4); fixture(p.x, p.y, p.z, 0x30e8ff, 2.5, 'glow');
      waySigns.push({ tx, ty, d, letter, dir: dot > 0 ? 'R' : 'L', dist: ldist[k] * S });
      break;
    }
  }

  // ---------- doors ----------
  const doorList = [];
  for (const dr of D.doors) {
    B.tx = dr.x; B.ty = dr.y;
    const c = new V3((dr.x + 0.5) * S, 0, (dr.y + 0.5) * S);
    const lat = dr.axis === 'x' ? new V3(0, 0, 1) : new V3(1, 0, 0); // across the opening
    const pas = dr.axis === 'x' ? new V3(1, 0, 0) : new V3(0, 0, 1);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(lat, UP, pas));
    const OW = 1.6, OH = 2.5, TH = 0.4;
    const liftRoom = dr.rooms.map((r) => D.rooms[r]).find((r) => r.type === 'lift');
    const isLift = !!liftRoom;
    for (const s of [-1, 1]) {
      const p = c.clone().addScaledVector(lat, s * (OW / 2 + (S - OW) / 4));
      M.compose(new V3(p.x, WH / 2, p.z), q, tmpS.set((S - OW) / 2, WH, TH)); B.geo(isLift ? 'liftBulk' : 'bulkhead', T_BOX, M);
      const hx = Math.abs(lat.x) * (S - OW) / 4 + Math.abs(pas.x) * TH / 2, hz = Math.abs(lat.z) * (S - OW) / 4 + Math.abs(pas.z) * TH / 2;
      addCollider(p.x - hx, p.x + hx, p.z - hz, p.z + hz);
      const jp = c.clone().addScaledVector(lat, s * (OW / 2 + 0.03));
      if (isLift) { M.compose(new V3(jp.x, OH / 2, jp.z), q, tmpS.set(0.1, OH, TH + 0.06)); B.geo('liftTrim', T_BOX, M); }
      else { M.compose(new V3(jp.x, OH / 2, jp.z), q, tmpS.set(0.05, OH, TH + 0.02)); B.geo('hazardV', T_BOX, M); }
    }
    M.compose(new V3(c.x, (WH + OH) / 2, c.z), q, tmpS.set(OW, WH - OH, TH)); B.geo(isLift ? 'liftBulk' : 'bulkhead', T_BOX, M);
    M.compose(new V3(c.x, OH + 0.04, c.z), q, tmpS.set(OW + 0.16, 0.08, TH + 0.06)); B.geo(isLift ? 'liftTrim' : 'hazard', T_BOX, M);
    if (isLift) {
      // which side is the corridor?
      const rc = new V3((liftRoom.x + 1.5) * S, 0, (liftRoom.y + 1.5) * S);
      const toRoom = Math.sign((rc.x - c.x) * pas.x + (rc.z - c.z) * pas.z) || 1;
      const letter = liftRoom.name.slice(-1);
      const outN = pas.clone().multiplyScalar(-toRoom); // facing the corridor
      const fOut = { c: c.clone(), r: new V3().crossVectors(outN, UP).negate(), n: outN, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3().crossVectors(outN, UP).negate(), UP, outN)) };
      B.tx = dr.x - Math.round(outN.x); B.ty = dr.y - Math.round(outN.z);
      lplane(fOut, 'liftSign' + letter, 0, 2.97, TH / 2 + 0.02, 1.5, 0.75);
      // side light strips framing the doorway on the corridor side
      for (const sd of [-1, 1]) lbox(fOut, 'liftTrim', sd * 1.42, 1.5, TH / 2 + 0.03, 0.08, 2.9, 0.04);
      const fp = c.clone().addScaledVector(outN, 1.4);
      fixture(fp.x, 2.6, fp.z, 0x30e8ff, 9, 'glow');
      const inN = outN.clone().negate();
      const fIn = { c: c.clone(), r: new V3().crossVectors(inN, UP).negate(), n: inN, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3().crossVectors(inN, UP).negate(), UP, inN)) };
      lplane(fIn, 'deckSign' + D.deck, 0, 2.97, TH / 2 + 0.02, 1.4, 0.7);
      B.tx = dr.x; B.ty = dr.y;
    } else {
      for (const s of [-1, 1]) { const lp = c.clone().addScaledVector(pas, s * (TH / 2 + 0.02)); M.compose(new V3(lp.x, OH + 0.3, lp.z), q, tmpS.set(0.3, 0.08, 0.03)); B.geo('ledG', T_BOX, M); }
    }
    doorList.push({ ...dr, c, lat, pas, q, open: 0, target: 0, idx: doorList.length, isLift });
  }

  // ---------- build meshes ----------
  const group = new THREE.Group();
  const chunkGroups = [];
  for (const [, ch] of B.chunks) {
    const cg = new THREE.Group();
    cg.userData.center = new V3((ch.cx + 0.5) * CH * S, 1.7, (ch.cy + 0.5) * CH * S);
    for (const [key, b] of ch.m) {
      if (!b.p.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
      geo.computeBoundingSphere();
      const mat = mats.get(key);
      const mesh = new THREE.Mesh(geo, mat);
      if (mat.transparent) mesh.renderOrder = 2;
      cg.add(mesh);
    }
    group.add(cg); chunkGroups.push(cg);
  }
  // instanced lights
  const mkInst = (geo, mat, list, place) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => { place(it, M); im.setMatrixAt(i, M); im.setColorAt(i, new THREE.Color(1, 1, 1)); });
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere();
    group.add(im); return im;
  };
  const ceilMesh = mkInst(new THREE.BoxGeometry(1.3, 0.05, 0.32), mats.lightPanel, ceilInst, (it, m) => m.compose(new V3(it.x, WH - 0.12, it.z), new THREE.Quaternion().setFromAxisAngle(UP, it.alongX ? 0 : Math.PI / 2), tmpS.set(1, 1, 1)));
  // housings around the light panels
  mkInst(new THREE.BoxGeometry(1.45, 0.08, 0.45), mats.get('darkMetal'), ceilInst, (it, m) => m.compose(new V3(it.x, WH - 0.07, it.z), new THREE.Quaternion().setFromAxisAngle(UP, it.alongX ? 0 : Math.PI / 2), tmpS.set(1, 1, 1)));
  const amberMesh = mkInst(new THREE.BoxGeometry(0.14, 0.18, 0.05), mats.amber, amberInst, (it, m) => m.compose(it.p, it.q, tmpS.set(1, 1, 1)));
  const beaconMesh = mkInst(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.beacon, beaconInst, (it, m) => m.compose(it.p, new THREE.Quaternion(), tmpS.set(1, 1.3, 1)));
  for (const fx of fixtures) if (fx.inst) fx.inst.mesh = fx.inst.list === ceilInst ? ceilMesh : fx.inst.list === beaconInst ? beaconMesh : null;
  // doors (instanced panels)
  const doorMeshes = [];
  const mkDoorMesh = (list, mat) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.82, 2.5, 0.1), mat, list.length * 2);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); list.forEach((dr, i) => { dr.mesh = m; dr.mi = i; });
    group.add(m); doorMeshes.push(m); return m;
  };
  mkDoorMesh(doorList.filter((d) => !d.isLift), mats.get('door'));
  mkDoorMesh(doorList.filter((d) => d.isLift), mats.get('liftDoor'));
  const doorMesh = doorMeshes[0];
  for (const a of anim) group.add(a.m);
  const placeDoor = (dr) => {
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1; const off = 0.41 + dr.open * 0.78;
      const p = dr.c.clone().addScaledVector(dr.lat, sg * off); p.y = 1.25;
      M.compose(p, dr.q, tmpS.set(1, 1, 1)); dr.mesh.setMatrixAt(dr.mi * 2 + s, M);
    }
  };
  doorList.forEach(placeDoor); for (const m of doorMeshes) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }

  return { D, group, chunkGroups, colliders, fixtures, doors: doorList, doorMesh, doorMeshes, placeDoor, waySigns, ldist, lwho, sparks, beeps, anim, ceilMesh, beaconMesh,
    win, beacons: fixtures.filter((f) => f.mode === 'beacon'), explored: new Uint8Array(W * H) };
}
