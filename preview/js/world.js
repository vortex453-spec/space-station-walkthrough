// Builds one deck's geometry: merged per-chunk meshes, instanced lights, doors, fixtures, colliders.
import * as THREE from '../vendor/three.module.js';
import { SOLID, CORR, ROOM, DOOR, VOID, DIRS, LIFTS } from './maze.js';

export const S = 3, WH = 3.4, CH = 8;
const PANELS_PER_DECK = 7; // flashing text-ad panels on corridor walls (per deck)
export function roomH(rt) {
  return rt === 'dock' ? 6.2 : rt === 'reactor' ? 5.8 : rt === 'bridge' ? 5.4 : WH;
}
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
  const sparks = [], beeps = [], anim = []; const specials = []; const reactors = [], docks = [], cryos = [];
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
  const ceilLight = (x, z, alongX, color = 0xe8f0ff, intensity = 9, modeChance = true, hy = WH - 0.15) => {
    let mode = 'steady'; const rr = R();
    if (modeChance) { if (rr < 0.07) mode = 'flicker'; else if (rr < 0.1) mode = 'broken'; }
    const inst = { list: ceilInst, index: ceilInst.length, color: new THREE.Color(color) };
    ceilInst.push({ x, z, alongX, y: hy });
    return fixture(x, hy, z, color, intensity, mode, inst);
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
      if (rt === 'dock') p = DIRS[d][1] === 1 ? 1 : 0.25;
      if (rt === 'reactor') p = 0.12;
      if (rt === 'cryo') p = 0.35;
      if (R() < p) win.add(I(x, y) * 4 + d);
    }
  }

  // ---------- Adboard Racer posters: reserve 2–3 lit corridor walls, well apart ----------
  const adFace = new Set();
  const adSites = [];
  const adPanelSites = [];
  {
    const doorSet = new Set(D.doors.map((dr) => I(dr.x, dr.y)));
    const nearDoor = (tx, ty) => {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (doorSet.has(I(tx + ox, ty + oy))) return true;
      return false;
    };
    const nearLift = (tx, ty) => LIFTS.some(([lx, ly]) => Math.abs(tx - lx) + Math.abs(ty - ly) <= 3);
    const cands = [];
    for (let ty = 1; ty < H - 1; ty++) for (let tx = 1; tx < W - 1; tx++) {
      if (g(tx, ty) !== CORR) continue;
      if ((tx + ty) % 2 !== 0) continue; // only tiles that already have a ceiling light
      if (D.openCount(tx, ty) !== 2) continue; // skip junctions (way signs) and dead-ends (hatches)
      if (nearDoor(tx, ty) || nearLift(tx, ty)) continue;
      for (let d = 0; d < 4; d++) {
        if (isOpen(tx + DIRS[d][0], ty + DIRS[d][1])) continue;
        if (win.has(I(tx, ty) * 4 + d)) continue;
        cands.push({ tx, ty, d, x: (tx + 0.5) * S, z: (ty + 0.5) * S });
      }
    }
    const byTile = new Map();
    for (const c of cands) {
      const k = I(c.tx, c.ty);
      if (!byTile.has(k) || c.d < byTile.get(k).d) byTile.set(k, c);
    }
    const uniq = [...byTile.values()];
    const anchors = [
      { x: (12 + D.deck * 5) * S, z: (16 + D.deck * 4) * S },
      { x: (36 - D.deck * 3) * S, z: (22 + D.deck * 5) * S },
      { x: (20 + D.deck * 3) * S, z: (36 - D.deck * 4) * S }
    ];
    const chosen = [];
    for (const a of anchors) {
      let best = null, bd = 1e9;
      for (const c of uniq) {
        if (chosen.some((p) => Math.hypot(c.x - p.x, c.z - p.z) < 36)) continue;
        const d = Math.hypot(c.x - a.x, c.z - a.z);
        if (d < bd) { bd = d; best = c; }
      }
      if (best) chosen.push(best);
    }
    for (const c of chosen) {
      adFace.add(c.tx + ',' + c.ty + ',' + c.d);
      adSites.push(c);
    }
    // feed-driven flashing text-ad panels: one per anchor spread over the deck, clear of the posters and each other
    const taken = chosen.slice();
    const pAnchors = [[24, 24], [37, 10], [10, 10], [10, 38], [38, 40], [44, 27], [26, 41]].map(([ax, ay]) => ({ x: (ax + D.deck * 2) * S, z: (ay - D.deck * 2) * S }));
    for (const a of pAnchors.slice(0, PANELS_PER_DECK)) {
      let best = null, bd = 1e9;
      for (const c of uniq) {
        if (adFace.has(c.tx + ',' + c.ty + ',' + c.d)) continue;
        if (taken.some((p) => Math.hypot(c.x - p.x, c.z - p.z) < 18)) continue;
        const dd = Math.hypot(c.x - a.x, c.z - a.z);
        if (dd < bd) { bd = dd; best = c; }
      }
      if (!best) continue;
      taken.push(best);
      adFace.add(best.tx + ',' + best.ty + ',' + best.d);
      adPanelSites.push(best);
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
        const adj = g(nx, ny) === ROOM ? D.rooms[roomOf[I(nx, ny)]] : null;
        const vh = (adj ? roomH(adj.type) : WH) + 1.2;
        const a = local(f, -S / 2, -1.2, 0), b = local(f, S / 2, -1.2, 0), c = local(f, S / 2, vh, 0), dd = local(f, -S / 2, vh, 0);
        B.quad('hull', a, b, c, dd, f.n.clone().negate(), [0, 0, 1.5, 0, 1.5, 2, 0, 2]);
      }
      // hull rim above/below
      continue;
    }
    if (!isOpen(tx, ty)) continue;
    const room = t === ROOM ? D.rooms[roomOf[I(tx, ty)]] : null;
    const rt = room ? room.type : 'corr';
    const th = roomH(rt);
    const floorKey = room ? ((rt === 'bridge' || rt === 'dock' || rt === 'reactor') ? 'floorDark' : rt === 'cryo' ? 'floorCryo' : 'floorPlate') : 'floorGrate';
    B.quad(floorKey, new V3(x0, 0, z1), new V3(x1, 0, z1), new V3(x1, 0, z0), new V3(x0, 0, z0), new V3(0, 1, 0));
    const ceilKey = rt === 'dock' ? 'ceilHangar' : rt === 'bridge' ? 'ceilBridge' : room ? 'ceilRoom' : 'ceil';
    B.quad(ceilKey, new V3(x0, th, z0), new V3(x1, th, z0), new V3(x1, th, z1), new V3(x0, th, z1), new V3(0, -1, 0), [0, 0, 2, 0, 2, 2, 0, 2]);
    const wallKey = room ? 'wall_' + rt : 'wallCorr' + ((tx * 7 + ty * 13) % 3);
    for (let d = 0; d < 4; d++) {
      const nx = tx + DIRS[d][0], ny = ty + DIRS[d][1];
      if (isOpen(nx, ny)) {
        const nRoom = g(nx, ny) === ROOM ? D.rooms[roomOf[I(nx, ny)]] : null;
        const nth = nRoom ? roomH(nRoom.type) : WH;
        if (th > nth + 0.05) {
          const f = faceFrame(tx, ty, d);
          const P2 = (u, v) => local(f, u - S / 2, v, 0);
          B.quad(wallKey, P2(0, nth), P2(S, nth), P2(S, th), P2(0, th), f.n, [0, nth / th, 1, nth / th, 1, 1, 0, 1]);
        }
        continue;
      }
      const f = faceFrame(tx, ty, d);
      const P = (u, v) => local(f, u - S / 2, v * th, 0);
      const rect = (u0, u1, v0, v1) => B.quad(wallKey, P(u0 * S, v0), P(u1 * S, v0), P(u1 * S, v1), P(u0 * S, v1), f.n, [u0, v0, u1, v0, u1, v1, u0, v1]);
      const force = rt === 'dock' && d === 2;
      const isWin = win.has(I(tx, ty) * 4 + d) || force;
      if (isWin) {
        const big = rt === 'bridge' || force;
        const wu0 = big ? 0.03 : 0.17, wu1 = big ? 0.97 : 0.83, wv0 = big ? 0.12 : 0.27, wv1 = big ? 0.96 : 0.77;
        rect(0, 1, 0, wv0); rect(0, 1, wv1, 1); rect(0, wu0, wv0, wv1); rect(wu1, 1, wv0, wv1);
        // frame + glass / force field
        const cu = (wu0 + wu1) / 2 * S - S / 2, cw = (wu1 - wu0) * S, cv = (wv0 + wv1) / 2 * th, ch = (wv1 - wv0) * th;
        const fk = force ? 'liftTrim' : 'frame';
        lbox(f, fk, cu, wv0 * th, 0.06, cw + 0.16, 0.14, 0.2);
        lbox(f, fk, cu, wv1 * th, 0.04, cw + 0.16, 0.12, 0.14);
        lbox(f, fk, cu - cw / 2, cv, 0.04, 0.12, ch, 0.14);
        lbox(f, fk, cu + cw / 2, cv, 0.04, 0.12, ch, 0.14);
        if (!big) lbox(f, 'frame', cu, cv, 0.03, 0.06, ch, 0.06);
        // tunnel walls into the hull (window depth)
        const depth = force ? 0.2 : 0.5;
        const wp = (u, v, w) => local(f, u, v, w);
        const ul = cu - cw / 2, ur = cu + cw / 2, vb = wv0 * th, vt = wv1 * th;
        B.quad(fk, wp(ul, vb, -depth), wp(ur, vb, -depth), wp(ur, vb, 0), wp(ul, vb, 0), UP);
        B.quad(fk, wp(ul, vt, 0), wp(ur, vt, 0), wp(ur, vt, -depth), wp(ul, vt, -depth), UP.clone().negate());
        B.quad(fk, wp(ul, vb, -depth), wp(ul, vb, 0), wp(ul, vt, 0), wp(ul, vt, -depth), f.r);
        B.quad(fk, wp(ur, vb, 0), wp(ur, vb, -depth), wp(ur, vt, -depth), wp(ur, vt, 0), f.r.clone().negate());
        lplane(f, force ? 'force' : 'glass', cu, cv, force ? -0.06 : -0.25, cw, ch);
        if (force) lbox(f, 'guide', cu, 0.04, 0.18, cw * 0.92, 0.03, 0.35);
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
          const reserved = adFace.has(tx + ',' + ty + ',' + d);
          if (rr < 0.28) { // electrical cabinet
            const u = (R() - 0.5) * 1.6;
            const led = R() < 0.5 ? 'ledG' : 'ledR';
            if (!reserved) {
              lbox(f, 'cabinet', u, 0.85, 0.12, 0.7, 1.3, 0.24);
              lbox(f, led, u + 0.22, 1.35, 0.25, 0.05, 0.05, 0.02);
              lbox(f, 'ledA', u + 0.12, 1.35, 0.25, 0.05, 0.05, 0.02);
            }
          } else if (rr < 0.4) { // tall service unit
            const u = (R() - 0.5) * 1.4;
            if (!reserved) {
              lbox(f, 'cabinet', u, 1.15, 0.14, 0.8, 2.1, 0.28);
              lbox(f, 'darkMetal', u, 1.6, 0.29, 0.5, 0.3, 0.02);
            }
          } else if (rr < 0.48) { // amber wall lamp
            const flicker = R() < 0.2;
            if (!reserved) {
              lbox(f, 'darkMetal', 0.6, 2.25, 0.05, 0.2, 0.26, 0.1);
              const lp = local(f, 0.6, 2.25, 0.13);
              amberInst.push({ p: lp, q: f.q });
              fixture(lp.x, lp.y, lp.z, 0xffa040, 5, flicker ? 'flicker' : 'steady');
            }
          } else if (rr < 0.53 && sparks.length < 12) { // damaged panel with sparks
            const u = (R() - 0.5) * 1.2;
            const timer = 0.5 + R() * 3;
            if (!reserved) {
              lbox(f, 'scorch', u, 2.05, 0.03, 0.9, 0.75, 0.05);
              cyl('cable', local(f, u - 0.2, 2.35, 0.06), local(f, u - 0.05, 1.6, 0.25), 0.025, T_CYL6);
              cyl('cable', local(f, u + 0.15, 2.3, 0.06), local(f, u + 0.25, 1.75, 0.18), 0.02, T_CYL6);
              const sp = local(f, u - 0.05, 1.62, 0.25);
              const fx = fixture(sp.x, sp.y, sp.z, 0xffb060, 0, 'spark');
              sparks.push({ p: sp, n: f.n.clone(), fx, timer });
            }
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

  // ---------- ad banner slots: which rooms host which of the 5 feed slots (same on every deck; no RNG used) ----------
  const adSlots = [];
  const bannerPlan = new Map(); // room id -> slot number
  {
    const used = new Set();
    const take = (kinds, slot) => {
      for (const k of kinds) {
        const r = D.alive.find((q) => q.type === k && q.doors.length && !used.has(q.id));
        if (r) { used.add(r.id); bannerPlan.set(r.id, slot); return; }
      }
    };
    take(['bridge', 'dock', 'reactor'], 1);
    take(['reactor', 'dock', 'mess', 'medbay'], 2);
    take(['lift'], 3); take(['lift'], 4); take(['lift'], 5); take(['lift'], 1);
    take(['computer'], 4); take(['computer'], 5); take(['computer'], 2);
    take(['cryo'], 3);
  }
  // wall-mounted props that occupy the eye-level band (cabinets, racks, screens). Used so we can
  // sit a banner on a *clear* stretch of wall at ~1.7 m instead of wedging it above the furniture.
  const wallOcc = [];
  const occupy = (fc, y0, y1) => { if (fc && !fc.win) wallOcc.push({ tx: fc.tx, ty: fc.ty, d: fc.d, y0, y1 }); };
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
    const thR = roomH(type);
    const lc = { computer: 0xcfe6ff, quarters: 0xffe2bf, supply: 0xf2f2e8, engineering: 0xffd2a0, mess: 0xfff0d8, medbay: 0xf0fbff, lift: 0xdde8ff, bridge: 0xc4dcff, dock: 0xb8d4ff, reactor: 0x70f0ff, cryo: 0x72c4ff }[type];
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) {
      if ((tx + ty) % 2) continue; B.tx = tx; B.ty = ty;
      if (type === 'bridge' && ty === y) continue;
      if (type === 'dock' && ty === y + h - 1) continue;
      ceilLight((tx + 0.5) * S, (ty + 0.5) * S, true, lc, type === 'bridge' ? 13 : type === 'dock' ? 16 : type === 'reactor' ? 7 : 8, type !== 'lift' && type !== 'reactor', thR - 0.18);
    }
    for (const fc of faces) {
      B.tx = fc.tx; B.ty = fc.ty;
      const f = faceFrame(fc.tx, fc.ty, fc.d);
      const r = R();
      if (type === 'computer') {
        if (fc.win) { consoleDesk(f, 0, 0.9); continue; }
        if (r < 0.55) { consoleDesk(f, 0, 1.4); wallScreen(f, 0, 2.3, 1.6, 0.8); occupy(fc, 0.0, 2.7); }
        else { for (const u of [-0.95, 0, 0.95]) { lbox(f, 'rack', u, 1.1, 0.42, 0.9, 2.2, 0.8, true); } occupy(fc, 0.0, 2.2); }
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
        if (!fc.win && r < 0.6) { lbox(f, 'cabinet', 0, 0.48, 0.35, 2.8, 0.96, 0.7, true); lbox(f, 'metal', 0, 0.98, 0.37, 2.9, 0.04, 0.74); lbox(f, 'cabinet', 0, 2.2, 0.2, 2.6, 0.7, 0.4); occupy(fc, 1.85, 2.55); }
      } else if (type === 'medbay') {
        if (!fc.win && r < 0.6) { lbox(f, 'metal', 0, 0.45, 0.6, 0.9, 0.1, 2.0, true); lbox(f, 'sheet', 0, 0.55, 0.65, 0.85, 0.12, 1.8); lbox(f, 'pillow', 0, 0.65, 0.1 + 0.2, 0.6, 0.1, 0.3); wallScreen(f, 0.9, 1.8, 0.6, 0.4); occupy(fc, 1.55, 2.05); }
        else if (!fc.win) { lbox(f, 'sheet', 0, 1.0, 0.25, 2.2, 2.0, 0.5, true); occupy(fc, 0.0, 2.0); }
      } else if (type === 'lift') {
        if (!fc.win) { lbox(f, 'liftTrim', 0, 0.1, 0.03, S, 0.08, 0.06); lbox(f, 'liftTrim', 0, 2.75, 0.03, S, 0.06, 0.06); }
      } else if (type === 'bridge') {
        if (!fc.win) { consoleDesk(f, 0, 1.4); wallScreen(f, 0, 2.35, 2.0, 1.0); occupy(fc, 1.85, 2.85); }
      } else if (type === 'dock') {
        if (!fc.win && r < 0.45) { lbox(f, 'cabinet', 0, 1.1, 0.3, 2.2, 2.0, 0.55, true); occupy(fc, 0.1, 2.1); }
      } else if (type === 'reactor') {
        if (!fc.win) {
          lplane(f, 'warnHolo', 0, Math.min(2.7, thR - 0.8), 0.06, 1.6, 0.7);
          for (const v of [3.4, 4.1]) lcylU(f, 'pipeDark', -S / 2, S / 2, Math.min(v, thR - 0.3), 0.18, 0.1);
        }
      } else if (type === 'cryo') {
        if (!fc.win && r < 0.4 && (w >= h ? (fc.d === 2 || fc.d === 3) : (fc.d === 0 || fc.d === 1))) { wallScreen(f, 0, 2.45, 1.2, 0.5); occupy(fc, 2.2, 2.7); }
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
    } else if (type === 'reactor') {
      buildReactor(room);
    } else if (type === 'dock') {
      buildDock(room);
    } else if (type === 'cryo') {
      buildCryo(room);
    }
  }
  placeRoomBanners();

  // 468x60 banners: centred on a clear wall span (not a single corner tile), eye-level when the wall is open, otherwise raised above props.
  function bannerBlocked(wx, wz, nx, nz, rx, rz, halfW, depth) {
    const x0 = Math.min(wx, wx + nx * depth) - Math.abs(rx) * halfW - 0.1;
    const x1 = Math.max(wx, wx + nx * depth) + Math.abs(rx) * halfW + 0.1;
    const z0 = Math.min(wz, wz + nz * depth) - Math.abs(rz) * halfW - 0.1;
    const z1 = Math.max(wz, wz + nz * depth) + Math.abs(rz) * halfW + 0.1;
    let nearest = 1e9;
    for (let ty = Math.floor(z0 / S); ty <= Math.floor(z1 / S); ty++)
      for (let tx = Math.floor(x0 / S); tx <= Math.floor(x1 / S); tx++) {
        if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
        for (const b of colliders[I(tx, ty)]) {
          if (b.maxx < x0 || b.minx > x1 || b.maxz < z0 || b.minz > z1) continue;
          // distance from the wall plane to the nearest point of the box
          const qx = Math.max(b.minx, Math.min(wx, b.maxx));
          const qz = Math.max(b.minz, Math.min(wz, b.maxz));
          const along = (qx - wx) * nx + (qz - wz) * nz;
          if (along > 0.05 && along < nearest) nearest = along;
        }
      }
    return nearest;
  }
  function bannerDesiredWidth(room, spanLen) {
    const type = room.type;
    let want = 4.8;
    if (type === 'lift') want = 2.6;
    else if (type === 'computer' || type === 'mess' || type === 'medbay') want = 4.4;
    else if (type === 'cryo') want = 6.0; // low pods leave the end wall clear: big, eye-level, centred on the aisle
    else if (type === 'bridge' || type === 'dock' || type === 'reactor') want = 8.0;
    return Math.min(want, Math.max(2.15, spanLen - 0.7));
  }
  function placeRoomBanners() {
    for (const room of D.alive) {
      const slot = bannerPlan.get(room.id); if (!slot) continue;
      const { x, y, w, h, type } = room;
      const th = roomH(type);
      const door = room.doors[0];
      const dox = door ? (door.x + 0.5) * S : (x + w / 2) * S;
      const doz = door ? (door.y + 0.5) * S : (y + h / 2) * S;
      const edges = [
        { d: 0, tx0: x + w - 1, tx1: x + w - 1, ty0: y, ty1: y + h - 1 }, // east
        { d: 1, tx0: x, tx1: x, ty0: y, ty1: y + h - 1 },                 // west
        { d: 2, tx0: x, tx1: x + w - 1, ty0: y + h - 1, ty1: y + h - 1 }, // south
        { d: 3, tx0: x, tx1: x + w - 1, ty0: y, ty1: y }                  // north
      ];
      const spans = [];
      for (const e of edges) {
        const vertical = e.tx0 === e.tx1;
        const n = vertical ? (e.ty1 - e.ty0 + 1) : (e.tx1 - e.tx0 + 1);
        let run = [];
        const flush = () => {
          if (!run.length) return;
          const a = run[0], b = run[run.length - 1];
          const [dx, dy] = DIRS[e.d];
          const wx = vertical ? (a.tx + 0.5) * S + dx * S / 2 : ((a.tx + b.tx + 1) / 2) * S;
          const wz = vertical ? ((a.ty + b.ty + 1) / 2) * S : (a.ty + 0.5) * S + dy * S / 2;
          const spanLen = run.length * S;
          const f = frameAt(wx, wz, e.d);
          spans.push({ f, wx, wz, spanLen, tiles: run.length, d: e.d, run: run.slice() });
          run = [];
        };
        for (let i = 0; i < n; i++) {
          const tx = vertical ? e.tx0 : e.tx0 + i, ty = vertical ? e.ty0 + i : e.ty0;
          const openWall = isOpen(tx + DIRS[e.d][0], ty + DIRS[e.d][1]);
          const isWin = win.has(I(tx, ty) * 4 + e.d);
          if (openWall || isWin) flush();
          else run.push({ tx, ty });
        }
        flush();
      }
      const eye0 = 1.28, eye1 = 2.12;
      const tileBusy = (tx, ty, d) => wallOcc.some((o) => o.tx === tx && o.ty === ty && o.d === d && o.y0 < eye1 && o.y1 > eye0);
      const mkSpan = (tiles, d) => {
        if (!tiles.length) return null;
        const vertical = DIRS[d][0] !== 0;
        const a = tiles[0], b = tiles[tiles.length - 1];
        const [dx, dy] = DIRS[d];
        const wx = vertical ? (a.tx + 0.5) * S + dx * S / 2 : ((a.tx + b.tx + 1) / 2) * S;
        const wz = vertical ? ((a.ty + b.ty + 1) / 2) * S : (a.ty + 0.5) * S + dy * S / 2;
        return { f: frameAt(wx, wz, d), wx, wz, spanLen: tiles.length * S, tiles: tiles.length, d, clear: true };
      };
      const clearSpans = [];
      for (const sp of spans) {
        // recover the tile run along this span and split out stretches with no eye-level wall furniture
        const vertical = DIRS[sp.d][0] !== 0;
        const tiles = [];
        // walk from the span endpoints using wx/wz is messy; rebuild from edges below via sp metadata
        // instead, store tiles on the span
        if (sp.run) {
          let run = [];
          const flushClear = () => {
            const c = mkSpan(run, sp.d);
            const minClear = (type === 'computer' || type === 'bridge') ? 5.0 : 2.4;
            if (c && c.spanLen >= minClear) clearSpans.push(c);
            run = [];
          };
          for (const t of sp.run) {
            if (tileBusy(t.tx, t.ty, sp.d)) flushClear();
            else run.push(t);
          }
          flushClear();
        }
      }
      const addCand = (list, sp, mode) => {
        if (sp.spanLen < 2.4) return;
        let sw = bannerDesiredWidth(room, sp.spanLen), sh = sw * 60 / 468;
        const nx = sp.f.n.x, nz = sp.f.n.z, rx = sp.f.r.x, rz = sp.f.r.z;
        const near = bannerBlocked(sp.wx, sp.wz, nx, nz, rx, rz, sw / 2, 6.5);
        const eye = 1.7;
        const propTop = ({ computer: 2.22, bridge: 2.85, cryo: 2.42 }[type] || 0);
        let v = eye, raise = false;
        // Raise only when the wall itself is clear but mid-room props (cryo pods) would hide an eye-level banner,
        // or when every wall in a computer/bridge is covered in racks/screens. Never climb over mess/dock cabinets.
        if (mode === 'raise' && propTop > 0.5) {
          const maxSh = th - propTop - 0.28;
          if (maxSh < 0.28) return;
          if (sh > maxSh) { sh = maxSh; sw = sh * 468 / 60; }
          v = propTop + sh / 2 + 0.1;
          raise = true;
        }
        const vmax = th - sh / 2 - 0.15, vmin = sh / 2 + 0.85;
        if (v > vmax) v = vmax;
        if (v < vmin) v = vmin;
        if (v > vmax + 0.001 || v < vmin - 0.001) return;
        const dx = sp.wx - dox, dz = sp.wz - doz;
        const dist = Math.hypot(dx, dz) || 1;
        const facing = Math.max(0, -((dx / dist) * nx + (dz / dist) * nz));
        let score = sp.spanLen * 1.6 + Math.min(dist, 18) * 0.9 + facing * 22;
        if (dist > 24) score -= (dist - 24) * 2; // huge rooms: prefer a nearer wall you can actually read
        if (mode === 'clear') score += 40;          // always prefer a clear eye-level stretch
        if (raise) score -= 30;
        if (sw < 2.6) score -= 18;
        if (!raise && near > 3) score += Math.min(near, 8) * 0.4;
        if (type === 'cryo') {
          const aisleWall = (room.w >= room.h) ? (sp.d === 0 || sp.d === 1) : (sp.d === 2 || sp.d === 3);
          if (aisleWall) score += 36; // end of the pod aisle, not hidden behind a row
          if (sp.d === room.consoleD) score -= 200; // the hologram console stands in front of this end wall
        }
        list.push({ sp, sw, sh, v, raise, near, facing, score, mode });
      };
      const cand = [];
      const wantRaise = false; // cryo pods are low and sit on the long walls: the far end wall stays clear at eye level
      if (!wantRaise) {
        for (const sp of clearSpans) addCand(cand, sp, 'clear');
      }
      if (!cand.length && (type === 'computer' || type === 'bridge')) {
        for (const sp of spans) addCand(cand, sp, 'raise');
      }
      if (!cand.length) { // last resort: eye level on the longest stretch, even if furniture is nearby
        for (const sp of (clearSpans.length ? clearSpans : spans)) addCand(cand, sp, 'eye');
      }
      if (!cand.length) continue;
      cand.sort((a, b) => b.score - a.score);
      const pick = cand[0];
      adSlots.push(makeBannerSite(pick.sp.f, pick.v, slot, room, pick.sw));
    }
  }
  function makeBannerSite(f, v, slot, room, sw) {
    const g = new THREE.Group();
    const c = local(f, 0, v, 0);
    g.position.copy(c); g.quaternion.copy(f.q); g.visible = false;
    if (!(sw > 0)) sw = 4.2;
    const sh = sw * 60 / 468;
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.08, sh + 0.1, 0.05), mats.get('darkMetal'));
    bezel.position.z = 0.025;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mats.ads.slotMat(slot));
    screen.position.z = 0.052;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(sw + 0.08, 0.022), mats.get('liftTrim'));
    strip.position.set(0, -(sh + 0.1) / 2 - 0.016, 0.03);
    g.add(bezel, screen, strip);
    screen.userData.slot = slot; screen.userData.url = null;
    return { slot, group: g, screen, x: c.x + f.n.x * 0.05, y: v, z: c.z + f.n.z * 0.05, nx: f.n.x, nz: f.n.z, room: room.type, roomName: room.name, deck: D.deck, w: sw, h: sh };
  }
  const PANEL_V = 1.85, PANEL_W = 2.2, PANEL_H = 1.1;
  function makePanelSite(site) {
    const f = faceFrame(site.tx, site.ty, site.d);
    const g = new THREE.Group();
    const c = local(f, 0, PANEL_V, 0);
    g.position.copy(c); g.quaternion.copy(f.q); g.visible = false;
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.95, 1.75), mats.ads.blank);
    halo.position.z = 0.012; halo.renderOrder = 2;
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W + 0.1, PANEL_H + 0.1, 0.06), mats.get('darkMetal'));
    bezel.position.z = 0.03;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_H), mats.ads.blank);
    panel.position.z = 0.062; panel.userData.url = null;
    g.add(halo, bezel, panel);
    const corr = String.fromCharCode(65 + Math.floor(site.tx / 10)) + '-' + (Math.floor(site.ty / 10) + 1);
    return { group: g, panel, halo, phase: (site.tx * 1.7 + site.ty * 2.3) % 6.28, x: c.x + f.n.x * 0.06, y: PANEL_V, z: c.z + f.n.z * 0.06, nx: f.n.x, nz: f.n.z, tx: site.tx, ty: site.ty, d: site.d, corr, deck: D.deck, ad: null, panelKey: null };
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
  function helmDesk(f, u, width) {
    lbox(f, 'darkMetal', u, 0.44, 0.52, width, 0.88, 0.9, true);
    lbox(f, 'metal', u, 0.9, 0.62, width + 0.12, 0.05, 1.02);
    lbox(f, 'coveLight', u, 0.94, 1.02, width + 0.16, 0.03, 0.06);
    lbox(f, 'keys', u, 0.94, 0.74, width * 0.74, 0.02, 0.3);
    const k = Math.floor(R() * screensCount);
    lbox(f, 'darkMetal', u, 1.42, 0.3, width * 1.05, 1.05, 0.08, false, -0.16);
    lplane(f, 'screenK' + k, u, 1.42, 0.36, width * 0.96, 0.95, -0.16);
    beeps.push(local(f, u, 1.35, 0.55));
    const fB = { c: f.c, r: f.r.clone().negate(), n: f.n.clone().negate(), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.r.clone().negate(), UP, f.n.clone().negate())) };
    lbox(fB, 'darkMetal', u, 1.48, 0.18, width * 1.0, 0.9, 0.07, false, -0.18);
    lplane(fB, 'screenK' + ((k + 2) % screensCount), u, 1.48, 0.23, width * 0.92, 0.8, -0.18);
    lbox(fB, 'coveLight', u, 0.94, 1.0, width + 0.1, 0.03, 0.05);
  }

  function buildCaptainChair(cx, cz) {
    const g = new THREE.Group(); g.position.set(cx, 0, cz);
    const leather = mats.get('captainChair'), dark = mats.get('darkMetal'), metal = mats.get('metal'), glow = mats.get('coveLight'), keys = mats.get('keys');
    const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh; };
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.14, 16), dark), 0, 0.22, 0);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.48, 12), metal), 0, 0.5, 0);
    const seat = add(new THREE.Mesh(new THREE.SphereGeometry(0.52, 18, 12), leather), 0, 0.8, 0.04);
    seat.scale.set(1.4, 0.32, 1.25);
    const shell = add(new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 16, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.32, Math.PI * 0.5), leather), 0, 1.05, 0.08);
    shell.rotation.y = Math.PI;
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const y = 0.95 + t * 0.9;
      const z = 0.32 + Math.sin(t * Math.PI) * 0.1;
      const bw = 0.55 + Math.sin(t * Math.PI) * 0.35;
      add(new THREE.Mesh(new THREE.BoxGeometry(bw, 0.2, 0.16), leather), 0, y, z, -0.45 + t * 0.25, 0, 0);
    }
    const head = add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), leather), 0, 1.92, 0.42);
    head.scale.set(1.6, 0.7, 0.55);
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.8), leather), s * 0.62, 0.98, 0.0);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.22), leather), s * 0.62, 1.08, 0.28);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.36), dark), s * 0.62, 1.06, -0.2);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.28), keys), s * 0.62, 1.09, -0.2);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.018, 0.04), glow), s * 0.55, 1.1, -0.02);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.018, 0.04), glow), s * 0.69, 1.1, -0.02);
    }
    specials.push(g);
    addCollider(cx - 0.8, cx + 0.8, cz - 0.6, cz + 0.75);
  }

  function buildBridge(room) {
    const { x, y, w, h } = room; const cx = (x + w / 2) * S;
    const z0 = y * S, z1 = (y + h) * S, th = roomH('bridge');
    const chairZ = z0 + (z1 - z0) * 0.7;
    const holoZ = z0 + (z1 - z0) * 0.46;
    const helmZ = z0 + 3.6;
    B.tx = Math.floor(cx / S); B.ty = Math.floor(chairZ / S);
    // subtle window-edge floor glow (not a blown-out disc)
    for (let tx = x; tx < x + w; tx++) box('coveLight', (tx + 0.5) * S, 0.03, z0 + 0.22, S * 0.85, 0.02, 0.07);
    // low dais with a quiet ring
    vcyl('darkMetal', cx, 0, 0.2, chairZ, 2.55);
    vcyl('bridgeDais', cx, 0.2, 0.24, chairZ, 2.45);
    torus('daisRing', new V3(cx, 0.26, chairZ), new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2), 2.45, T_TORUS_THIN);
    buildCaptainChair(cx, chairZ);
    fixture(cx, 2.1, chairZ, 0xa0e8ff, 6, 'glow');
    // ceiling + wall coves
    for (let tx = x; tx < x + w; tx++) {
      box('coveWarm', (tx + 0.5) * S, th - 0.1, z0 + 0.35, S * 0.92, 0.05, 0.14);
      box('coveWarm', (tx + 0.5) * S, th - 0.1, z1 - 0.35, S * 0.92, 0.05, 0.14);
    }
    for (let ty = y; ty < y + h; ty++) {
      box('coveWarm', x * S + 0.35, th - 0.1, (ty + 0.5) * S, 0.14, 0.05, S * 0.92);
      box('coveWarm', (x + w) * S - 0.35, th - 0.1, (ty + 0.5) * S, 0.14, 0.05, S * 0.92);
      if (ty === y) continue; // keep the window wall clean
      box('coveLight', x * S + 0.08, 2.35, (ty + 0.5) * S, 0.04, 0.08, S * 0.85);
      box('coveLight', (x + w) * S - 0.08, 2.35, (ty + 0.5) * S, 0.04, 0.08, S * 0.85);
      box('coveLight', x * S + 0.08, 4.15, (ty + 0.5) * S, 0.04, 0.08, S * 0.85);
      box('coveLight', (x + w) * S - 0.08, 4.15, (ty + 0.5) * S, 0.04, 0.08, S * 0.85);
    }
    box('coveLight', cx, 2.35, z1 - 0.08, (w * S) * 0.85, 0.08, 0.04);
    box('coveLight', cx, 4.15, z1 - 0.08, (w * S) * 0.85, 0.08, 0.04);
    // curved helm ring, facing the window
    for (let i = -3; i <= 3; i++) {
      const ang = i * 0.26; const rad = 6.6;
      const hx = cx + Math.sin(ang) * rad, hz = helmZ + (1 - Math.cos(ang)) * 2.0;
      const f = frameAt(hx, hz, 3);
      f.q = new THREE.Quaternion().setFromAxisAngle(UP, ang);
      f.r = new V3(Math.cos(ang), 0, Math.sin(ang));
      f.n = new V3(-Math.sin(ang), 0, -Math.cos(ang));
      B.tx = Math.floor(hx / S); B.ty = Math.floor(hz / S);
      helmDesk(f, 0, 1.85);
      if (Math.abs(i) < 3) chairAt(hx + Math.sin(ang) * 0.95, hz + Math.cos(ang) * 0.95, 0, f);
    }
    // inner glow ring around the holomap
    B.ty = Math.floor(holoZ / S);
    const qX = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2);
    vcyl('darkMetal', cx, 0, 0.82, holoZ, 1.85, true);
    vcyl('holo', cx, 0.82, 0.96, holoZ, 1.75);
    vcyl('holoGlow', cx, 0.96, 1.02, holoZ, 1.65);
    torus('coveLight', new V3(cx, 1.0, holoZ), qX, 1.78, T_TORUS_THIN);
    const vol = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.4, 24, 1, true), mats.get('holoVol'));
    vol.position.set(cx, 2.15, holoZ); specials.push(vol);
    const planet = new THREE.Mesh(new THREE.SphereGeometry(0.85, 28, 18), mats.holoWire);
    planet.position.set(cx, 2.15, holoZ); anim.push({ m: planet, spin: 0.25 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.018, 6, 48), mats.holoWire);
    ring.position.set(cx, 2.15, holoZ); ring.rotation.x = 1.15; anim.push({ m: ring, spin: -0.18, axis: 'z' });
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.012, 4, 48), mats.holoWire);
    ring2.position.set(cx, 2.15, holoZ); ring2.rotation.x = 0.4; anim.push({ m: ring2, spin: 0.12 });
    fixture(cx, 2.1, holoZ, 0x70e8ff, 14, 'glow');
    // side crew stations
    for (const s of [-1, 1]) {
      const sx = cx + s * (w * S * 0.34);
      for (const zz of [holoZ + 0.2, chairZ + 1.6]) {
        const f = frameAt(sx, zz, s < 0 ? 0 : 1);
        B.tx = Math.floor(sx / S); B.ty = Math.floor(zz / S);
        helmDesk(f, 0, 2.05);
        chairAt(sx - s * 1.15, zz, -s);
      }
    }
    fixture(cx, 1.6, helmZ, 0xc8f0ff, 8, 'glow');
    room.captainChair = new V3(cx, 0.4, chairZ);
    room.holoCenter = new V3(cx, 0, holoZ);
  }

  function buildReactor(room) {
    const { x, y, w, h } = room; const cx = (x + w / 2) * S, cz = (y + h / 2) * S;
    const th = roomH('reactor'); const isMain = w >= 9;
    const coreR = isMain ? 1.15 : 0.78, railR = isMain ? 2.55 : 1.85;
    B.tx = Math.floor(cx / S); B.ty = Math.floor(cz / S);
    vcyl('darkMetal', cx, 0, 0.32, cz, coreR + 0.55, true);
    vcyl('reactorBase', cx, 0.32, 0.4, cz, coreR + 0.4);
    vcyl('reactorCore', cx, 0.4, th - 0.28, cz, coreR * 0.82);
    vcyl('reactorGlow', cx, 0.4, th - 0.28, cz, coreR * 0.5, false, T_CYL_OPEN);
    vcyl('darkMetal', cx, th - 0.32, th, cz, coreR + 0.45);
    const pulse = new THREE.Mesh(new THREE.CylinderGeometry(coreR * 0.32, coreR * 0.32, th - 0.9, 16, 1, true), mats.get('reactorPulse'));
    pulse.position.set(cx, th * 0.5, cz); anim.push({ m: pulse, spin: 0.9, pulse: true });
    const nRings = isMain ? 4 : 3;
    for (let i = 0; i < nRings; i++) {
      const grp = new THREE.Group(); grp.position.set(cx, 0.95 + i * ((th - 1.8) / Math.max(1, nRings - 1)), cz);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(coreR + 0.18, 0.055, 8, 32), mats.get('liftTrim'));
      ring.rotation.x = Math.PI / 2; grp.add(ring);
      anim.push({ m: grp, spin: (i % 2 ? 0.55 : -0.4) });
    }
    const posts = isMain ? 12 : 8;
    for (let i = 0; i < posts; i++) {
      const a = i / posts * Math.PI * 2;
      vcyl('metal', cx + Math.cos(a) * railR, 0, 1.12, cz + Math.sin(a) * railR, 0.045);
    }
    const qX = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2);
    torus('liftTrim', new V3(cx, 1.12, cz), qX, railR, T_TORUS_THIN);
    torus('metal', new V3(cx, 0.55, cz), qX, railR, T_TORUS_THIN);
    addCollider(cx - railR - 0.12, cx + railR + 0.12, cz - railR - 0.12, cz + railR + 0.12);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const x1 = cx + Math.cos(a) * (coreR + 0.5), z1 = cz + Math.sin(a) * (coreR + 0.5);
      const x2 = cx + Math.cos(a) * (railR + 2.2), z2 = cz + Math.sin(a) * (railR + 2.2);
      cyl('pipe', new V3(x1, 0.22, z1), new V3(x2, 0.22, z2), 0.11);
      cyl('pipeDark', new V3(x1, 0.42, z1), new V3(x2, 0.42, z2), 0.07);
    }
    fixture(cx, th * 0.45, cz, 0x40e8ff, isMain ? 18 : 12, 'pulse');
    const nArc = mats.mobile ? (isMain ? 2 : 1) : (isMain ? 4 : 2);
    for (let i = 0; i < nArc; i++) {
      const a = i * 1.7 + 0.4;
      const sp = new V3(cx + Math.cos(a) * coreR, 1.15 + i * 0.65, cz + Math.sin(a) * coreR);
      const n = new V3(Math.cos(a), 0.25, Math.sin(a)).normalize();
      const fx = fixture(sp.x, sp.y, sp.z, 0x80ffff, 0, 'spark');
      sparks.push({ p: sp, n, fx, timer: 0.3 + R() * 1.8, reactor: true });
    }
    room.reactorCenter = new V3(cx, 1.6, cz);
    reactors.push(room.reactorCenter);
  }

  function buildFighter(cx, cz) {
    const g = new THREE.Group(); g.position.set(cx, 0, cz);
    const hull = mats.get('fighterHull'), acc = mats.get('fighterAccent'), dark = mats.get('darkMetal');
    const glow = mats.get('engineGlow'), can = mats.get('canopy'), strutL = mats.get('strutLight');
    const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh; };
    // fuselage + distinct pointed nose
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.7, 6.6, 12), hull), 0, 1.28, 0.1, Math.PI / 2);
    add(new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.4, 12), hull), 0, 1.28, 4.25, Math.PI / 2);
    add(new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.5, 8), acc), 0, 1.28, 5.55, Math.PI / 2);
    // canopy glass + frame
    add(new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 10, 0, Math.PI * 2, 0, 1.85), can), 0, 1.8, 1.35).scale.set(0.8, 0.7, 1.2);
    add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 8, 20), acc), 0, 1.78, 1.15, 0.4, 0, 0).scale.set(0.85, 0.7, 1);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 1.15), acc), 0, 1.95, 1.35);
    // wings, hardpoints, weapons pods
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.09, 1.8), hull), s * 2.45, 1.16, -0.25, 0, s * 0.3, s * -0.06);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.95), acc), s * 4.6, 1.22, -0.95);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.55), acc), s * 3.15, 1.05, 0.55, 0, s * 0.2, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.35, 8), acc), s * 3.15, 0.82, 0.35, Math.PI / 2);
      add(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.35, 8), dark), s * 3.15, 0.82, 1.12, Math.PI / 2);
    }
    // tail fins
    add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.55, 1.35), hull), 0, 2.25, -2.85);
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.7), hull), s * 0.7, 1.55, -3.05, 0, 0, s * -0.35);
    // engines + glowing nozzles
    for (const s of [-0.5, 0.5]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.7, 12), acc), s, 1.18, -3.65, Math.PI / 2);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.18, 12), glow), s, 1.18, -4.48, Math.PI / 2);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.06, 0.35, 10, 1, true), glow), s, 1.18, -4.7, Math.PI / 2);
    }
    // landing struts with lights
    for (const [sx, sz] of [[-0.8, 1.7], [0.8, 1.7], [0, -2.6]]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), acc), sx, 0.58, sz);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 8), dark), sx, 0.05, sz);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), strutL), sx, 0.1, sz + 0.16);
    }
    specials.push(g);
    addCollider(cx - 0.95, cx + 0.95, cz - 4.4, cz + 5.3);
    addCollider(cx - 4.85, cx + 4.85, cz - 1.8, cz + 1.0);
    return g;
  }

  function buildDock(room) {
    const { x, y, w, h } = room; const cx = (x + w / 2) * S, cz = (y + h / 2) * S;
    const z0 = y * S, z1 = (y + h) * S, th = roomH('dock');
    B.tx = Math.floor(cx / S); B.ty = Math.floor(cz / S);
    box('hangarPad', cx, 0.02, cz + 0.6, 8.5, 0.03, 14);
    for (const s of [-4.0, 4.0]) box('guide', cx + s, 0.04, cz + 0.6, 0.1, 0.03, 14);
    for (let i = 0; i < 8; i++) box('guide', cx, 0.04, z0 + 2.2 + i * 2.4, 0.16, 0.04, 0.7);
    for (const s of [-2.2, 0, 2.2]) box('guide', cx + s, 0.05, z1 - 2.0, 0.8, 0.03, 0.18);
    // hangar flood bars
    for (const [fx, fz] of [[-5.5, -4], [5.5, -4], [-5.5, 4], [5.5, 4], [0, -1], [0, 5]]) {
      box('darkMetal', cx + fx, th - 0.28, cz + fz, 2.2, 0.1, 0.45);
      box('flood', cx + fx, th - 0.36, cz + fz, 2.0, 0.06, 0.32);
    }
    fixture(cx - 5.5, th - 1.2, cz, 0xe8f4ff, 16, 'glow');
    fixture(cx + 5.5, th - 1.2, cz, 0xe8f4ff, 16, 'glow');
    fixture(cx, th - 1.4, cz + 0.4, 0xf0f8ff, 12, 'glow');
    // lights just above the bay door so the force field reads
    for (const s of [-6, 0, 6]) box('coveWarm', cx + s, 5.55, z1 - 0.2, 3.2, 0.08, 0.12);
    buildFighter(cx, cz + 0.4);
    const spot = new THREE.SpotLight(0xf2f8ff, 22, 32, 0.5, 0.45, 1.4);
    spot.position.set(cx, th - 0.5, cz - 2);
    spot.target.position.set(cx, 1.1, cz + 0.4);
    specials.push(spot, spot.target);
    for (const s of [-1, 1]) {
      crateStack(new V3(cx + s * (w * S * 0.38), 0, cz - 4));
      barrels(new V3(cx + s * (w * S * 0.36), 0, cz + 5.5));
      cyl('pipeDark', new V3(cx + s * (w * S * 0.4), 0.15, z0 + 1), new V3(cx + s * (w * S * 0.4), 0.15, z1 - 1), 0.1);
    }
    lplane(frameAt(cx, z0 + 0.2, 2), 'dockSign', 0, 4.6, 0.04, 4.4, 0.9);
    room.fighterCenter = new V3(cx, 0, cz + 0.4);
    docks.push(room.fighterCenter);
  }

  function buildCryo(room) {
    const { x, y, w, h } = room; const cx = (x + w / 2) * S, cz = (y + h / 2) * S;
    B.tx = Math.floor(cx / S); B.ty = Math.floor(cz / S);
    const alongX = w >= h;
    const L = (alongX ? w : h) * S, Wd = (alongX ? h : w) * S; // length of the bay, width between the long walls
    // long walls (pod rows) and end walls (console / banner)
    const longD = alongX ? [3, 2] : [1, 0];   // N,S  or  W,E
    const endD = alongX ? [0, 1] : [2, 3];    // E,W  or  S,N
    const wallPt = (d) => { const [dx, dy] = DIRS[d]; return alongX ? (dx ? [cx + dx * L / 2, cz] : [cx, cz + dy * Wd / 2]) : (dx ? [cx + dx * Wd / 2, cz] : [cx, cz + dy * L / 2]); };
    const doorC = room.doors.map((dr) => [(dr.x + 0.5) * S, (dr.y + 0.5) * S]);
    // ---- grated central aisle
    {
      const aw = 3.0; const lenA = L - 0.2;
      const a0 = alongX ? new V3(cx - lenA / 2, 0.02, cz + aw / 2) : new V3(cx - aw / 2, 0.02, cz + lenA / 2);
      const a1 = alongX ? new V3(cx + lenA / 2, 0.02, cz + aw / 2) : new V3(cx - aw / 2, 0.02, cz - lenA / 2);
      const a2 = alongX ? new V3(cx + lenA / 2, 0.02, cz - aw / 2) : new V3(cx + aw / 2, 0.02, cz - lenA / 2);
      const a3 = alongX ? new V3(cx - lenA / 2, 0.02, cz - aw / 2) : new V3(cx + aw / 2, 0.02, cz + lenA / 2);
      const ru = lenA / 2.2, rv = aw / 2.2;
      B.quad('cryoGrate', a0, a1, a2, a3, new V3(0, 1, 0), alongX ? [0, rv, ru, rv, ru, 0, 0, 0] : [0, 0, rv, 0, rv, ru, 0, ru]);
      // cyan guide strips down both edges of the aisle
      for (const sd of [-1, 1]) {
        if (alongX) box('coveLight', cx, 0.03, cz + sd * (aw / 2 + 0.04), lenA, 0.02, 0.06);
        else box('coveLight', cx + sd * (aw / 2 + 0.04), 0.03, cz, 0.06, 0.02, lenA);
      }
    }
    // ---- pod rows: low, reclined pods head-to-wall, glowing glass lids over dark frosty bases
    const PITCH = 2.1, nSlots = Math.max(3, Math.floor((L - 4.0) / PITCH));
    const PHI = 0.3, sinP = Math.sin(PHI), cosP = Math.cos(PHI);
    let podCount = 0;
    for (const dl of longD) {
      const [wxp, wzp] = wallPt(dl);
      const f = frameAt(wxp, wzp, dl);
      for (let i = 0; i < nSlots; i++) {
        const u = (i - (nSlots - 1) / 2) * PITCH;
        const sp = local(f, u, 0, 0);
        // keep door openings on the long walls clear
        let skip = false;
        for (const [dxc, dzc] of doorC) {
          const along = (dxc - sp.x) * f.r.x + (dzc - sp.z) * f.r.z, out = (dxc - sp.x) * f.n.x + (dzc - sp.z) * f.n.z;
          if (Math.abs(out) < 2.2 && Math.abs(along) < 2.05) { skip = true; break; }
        }
        if (skip) continue;
        podCount++;
        // position along the tilted bed: a = along its length (+ = foot, towards the aisle), b = out of the bed surface
        const tp = (a, bb) => [0.66 + (-a * sinP) + bb * cosP, 1.17 + a * cosP + bb * sinP];
        const tb = (key, uu, a, bb, sx, sy, sz) => { const [v, ww] = tp(a, bb); lbox(f, key, u + uu, v, ww, sx, sy, sz, false, PHI); };
        B.tx = Math.floor(sp.x / S); B.ty = Math.floor(sp.z / S);
        lbox(f, 'darkMetal', u, 0.17, 1.2, 0.92, 0.34, 1.5);                  // pedestal
        tb('podBase', 0, 0, 0, 0.98, 0.26, 2.05);                              // bed
        tb('podBase', 0, -0.9, 0.17, 1.0, 0.5, 0.3);                           // head block
        tb('podBase', 0, 0.93, 0.09, 1.0, 0.34, 0.26);                         // foot block
        for (const sd of [-1, 1]) tb('darkMetal', sd * 0.5, 0.0, 0.2, 0.09, 0.2, 1.7);  // rails
        tb('sleeper', 0, -0.05, 0.19, 0.34, 0.1, 1.15);                        // sleeper under the glass
        { const [v, ww] = tp(-0.72, 0.28); sphere('sleeper', local(f, u, v, ww), 0.15); }
        tb('podLid', 0, 0, 0.3, 0.84, 0.1, 1.55);                              // glowing glass lid
        tb('podLid', 0, 0.02, 0.37, 0.5, 0.07, 1.3);                           // raised dome ridge
        for (const sd of [-1, 1]) tb('coveLight', sd * 0.43, 0, 0.31, 0.03, 0.12, 1.55); // lid edge glow
        { const [v, ww] = tp(1.08, 0.09); lplane(f, 'vitals', u, v, ww, 0.5, 0.24, PHI); } // foot-end readout
        const cp = local(f, u, 0, 1.15);
        const hx = Math.abs(f.r.x) * 0.55 + Math.abs(f.n.x) * 1.1, hz = Math.abs(f.r.z) * 0.55 + Math.abs(f.n.z) * 1.1;
        addCollider(cp.x - hx, cp.x + hx, cp.z - hz, cp.z + hz);
      }
      // low frost mist hugging the base of the row and a cool cove strip along the ceiling above it
      const mp = local(f, 0, 0.06, 1.1);
      if (alongX) box('cryoMist', mp.x, 0.06, mp.z, L * 0.94, 0.05, 2.2); else box('cryoMist', mp.x, 0.06, mp.z, 2.2, 0.05, L * 0.94);
      const cv = local(f, 0, WH - 0.12, 0.2);
      if (alongX) box('coveLight', cv.x, WH - 0.12, cv.z, L * 0.94, 0.05, 0.1); else box('coveLight', cv.x, WH - 0.12, cv.z, 0.1, 0.05, L * 0.94);
    }
    room.podCount = podCount;
    // ---- holographic control console at the front (end nearest the entrance), facing into the bay
    let bestE = endD[0], bestDist = 1e9;
    for (const de of endD) {
      const [ex, ez] = wallPt(de);
      const dd = doorC.length ? Math.min(...doorC.map(([dx2, dz2]) => Math.hypot(dx2 - ex, dz2 - ez))) : 0;
      if (dd < bestDist - 0.01) { bestDist = dd; bestE = de; }
    }
    room.consoleD = bestE;
    {
      const [ex, ez] = wallPt(bestE);
      const f = frameAt(ex, ez, bestE);
      B.tx = Math.floor((ex - f.n.x) / S); B.ty = Math.floor((ez - f.n.z) / S);
      const W0 = 1.35;
      lbox(f, 'darkMetal', 0, 0.4, W0, 2.0, 0.8, 0.85, true);                                // pedestal
      lbox(f, 'podBase', 0, 0.08, W0 + 0.02, 2.15, 0.16, 1.0);                               // frosty plinth
      lbox(f, 'darkMetal', 0, 1.0, W0, 2.02, 1.12, 0.1, false, -0.75);                       // slanted screen housing
      { const p = local(f, 0, 1.0, W0); const q = f.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), -0.75)); // screen
        const n = new V3(0, 0, 1).applyQuaternion(q); M.compose(p.addScaledVector(n, 0.056), q, tmpS.set(1.86, 1.0, 1)); B.geo('cryoConsole', T_PLANE, M); }
      lbox(f, 'coveLight', 0, 0.8, W0 + 0.43, 1.9, 0.03, 0.03);                             // glowing front edge
      for (const sd of [-1, 1]) { lbox(f, 'podBase', sd * 1.0, 0.7, W0 - 0.3, 0.14, 1.4, 0.4); cyl('cable', local(f, sd * 0.7, 0.95, W0 - 0.4), local(f, sd * 1.15, 0.0, W0 - 0.8), 0.03, T_CYL6); }
      // floating hologram above the desk (visible from both sides)
      lplane(f, 'bodyHolo', 0, 1.95, W0 - 0.1, 0.8, 1.2);
      const ring = local(f, 0, 1.28, W0 + 0.1); torus('holoGlow', ring, new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), -Math.PI / 2), 0.28);
      const cons = local(f, 0, 1.0, W0 + 0.35);
      fixture(cons.x, 1.5, cons.z, 0x60e8ff, 7, 'steady');
      beeps.push(local(f, 0, 1.2, W0 + 0.3));
      lplane(f, 'cryoSign', 0, 2.98, 0.04, 3.0, 0.75); // overhead title on the wall behind the console
    }
    fixture(cx, 1.6, cz, 0x6fc8ff, 6, 'glow');
    room.cryoCenter = new V3(cx, 1.2, cz);
    cryos.push(room.cryoCenter);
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

  // wayfinding to set-piece rooms (sparse; keys wayX* so they never clash with lift letters A–D)
  function placeDestSigns(type, key, chance) {
    const dist = new Int32Array(W * H).fill(-1); const qq = [];
    for (const r of D.alive) if (r.type === type) {
      for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) { dist[I(xx, yy)] = 0; qq.push(I(xx, yy)); }
    }
    if (!qq.length) return;
    for (let qi = 0; qi < qq.length; qi++) {
      const k = qq[qi], x = k % W, y = (k / W) | 0;
      for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (isOpen(nx, ny) && dist[I(nx, ny)] < 0) { dist[I(nx, ny)] = dist[k] + 1; qq.push(I(nx, ny)); } }
    }
    for (const [tx, ty] of junctions) {
      if (R() > chance) continue;
      const k = I(tx, ty); if (dist[k] < 2 || dist[k] > 28) continue;
      let step = -1;
      for (let d = 0; d < 4; d++) { const nx = tx + DIRS[d][0], ny = ty + DIRS[d][1]; if (isOpen(nx, ny) && dist[I(nx, ny)] === dist[k] - 1) { step = d; break; } }
      if (step < 0) continue;
      for (let d = 0; d < 4; d++) {
        if (isOpen(tx + DIRS[d][0], ty + DIRS[d][1])) continue;
        const f = faceFrame(tx, ty, d);
        const sd = new V3(DIRS[step][0], 0, DIRS[step][1]);
        const dot = sd.dot(f.r); if (Math.abs(dot) < 0.5) continue;
        B.tx = tx; B.ty = ty;
        lbox(f, 'darkMetal', 0, 2.55, 0.03, 1.25, 0.42, 0.04);
        lplane(f, 'wayX' + key + '_' + (dot > 0 ? 'R' : 'L'), 0, 2.55, 0.055, 1.18, 0.36);
        break;
      }
    }
  }
  placeDestSigns('dock', 'Dock', 0.22);
  placeDestSigns('bridge', 'Bridge', 0.22);
  placeDestSigns('reactor', 'Reactor', 0.16);
  placeDestSigns('cryo', 'Cryo', 0.16);

  // ---------- doors ----------
  const doorList = [];
  for (const dr of D.doors) {
    B.tx = dr.x; B.ty = dr.y;
    const c = new V3((dr.x + 0.5) * S, 0, (dr.y + 0.5) * S);
    const lat = dr.axis === 'x' ? new V3(0, 0, 1) : new V3(1, 0, 0); // across the opening
    // pas must be lat × UP so makeBasis(lat, UP, pas) is right-handed.
    // A left-handed basis (axis-x used to set pas = +X) made setFromRotationMatrix
    // twist the lintel 90°, leaving a bulkhead slab through the middle of the opening.
    const pas = new V3().crossVectors(lat, UP);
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
      for (const s of [-1, 1]) { const lp = c.clone().addScaledVector(pas, s * (TH / 2 + 0.02)); M.compose(new V3(lp.x, OH + 0.08, lp.z), q, tmpS.set(0.22, 0.05, 0.03)); B.geo('ledG', T_BOX, M); }
      const special = dr.rooms.map((r) => D.rooms[r]).find((r) => r && ['dock', 'bridge', 'reactor', 'cryo'].includes(r.type));
      if (special) {
        const rc = new V3((special.x + special.w / 2) * S, 0, (special.y + special.h / 2) * S);
        const toRoom = Math.sign((rc.x - c.x) * pas.x + (rc.z - c.z) * pas.z) || 1;
        const outN = pas.clone().multiplyScalar(-toRoom);
        const fOut = { c: c.clone(), r: new V3().crossVectors(outN, UP).negate(), n: outN, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3().crossVectors(outN, UP).negate(), UP, outN)) };
        B.tx = dr.x - Math.round(outN.x); B.ty = dr.y - Math.round(outN.z);
        lplane(fOut, 'doorSign_' + special.type, 0, 2.95, TH / 2 + 0.02, 1.7, 0.55);
        B.tx = dr.x; B.ty = dr.y;
      }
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
  const ceilY = (it) => (it.y ?? (WH - 0.15)) + 0.03;
  const ceilMesh = mkInst(new THREE.BoxGeometry(1.3, 0.05, 0.32), mats.lightPanel, ceilInst, (it, m) => m.compose(new V3(it.x, ceilY(it), it.z), new THREE.Quaternion().setFromAxisAngle(UP, it.alongX ? 0 : Math.PI / 2), tmpS.set(1, 1, 1)));
  // housings around the light panels
  mkInst(new THREE.BoxGeometry(1.45, 0.08, 0.45), mats.get('darkMetal'), ceilInst, (it, m) => m.compose(new V3(it.x, ceilY(it) + 0.05, it.z), new THREE.Quaternion().setFromAxisAngle(UP, it.alongX ? 0 : Math.PI / 2), tmpS.set(1, 1, 1)));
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
  // Adboard Racer posters: cut-out paper, flush on a mid wall-panel face (no backing board)
  const adHits = [];
  const adPosters = [];
  {
    const aspect = 345 / 512;
    const PANEL_W = 0.9, PANEL_Y0 = 1.68, PANEL_Y1 = 2.44; // stay under the thinner 2.55 m pipe on some walls
    let PH = (PANEL_Y1 - PANEL_Y0) * 0.96, PW = PH * aspect;
    if (PW > PANEL_W) { PW = PANEL_W; PH = PW / aspect; }
    const v = (PANEL_Y0 + PANEL_Y1) / 2;
    const paperGeo = new THREE.PlaneGeometry(PW, PH);
    for (const site of adSites) {
      const f = faceFrame(site.tx, site.ty, site.d);
      const origin = local(f, 0, v, 0);
      const paper = new THREE.Mesh(paperGeo, mats.get('adPoster'));
      paper.position.copy(origin);
      paper.quaternion.copy(f.q);
      paper.position.addScaledVector(f.n, 0.012); // a hair off the wall to avoid z-fighting
      paper.userData.adboard = true;
      specials.push(paper);
      adHits.push(paper);
      const corr = String.fromCharCode(65 + Math.floor(site.tx / 10)) + '-' + (Math.floor(site.ty / 10) + 1);
      adPosters.push({ x: paper.position.x, y: v, z: paper.position.z, nx: f.n.x, nz: f.n.z, tx: site.tx, ty: site.ty, d: site.d, corr });
    }
  }

  const adPanels = adPanelSites.map(makePanelSite);
  for (const s of adSlots) { group.add(s.group); adHits.push(s.screen); }
  for (const p of adPanels) { group.add(p.group); adHits.push(p.panel); }

  for (const a of anim) group.add(a.m);
  for (const m of specials) group.add(m);
  const placeDoor = (dr) => {
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1; const off = 0.41 + dr.open * 0.78;
      const p = dr.c.clone().addScaledVector(dr.lat, sg * off); p.y = 1.25;
      M.compose(p, dr.q, tmpS.set(1, 1, 1)); dr.mesh.setMatrixAt(dr.mi * 2 + s, M);
    }
  };
  doorList.forEach(placeDoor); for (const m of doorMeshes) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }

  return { D, group, chunkGroups, colliders, fixtures, doors: doorList, doorMesh, doorMeshes, placeDoor, waySigns, ldist, lwho, sparks, beeps, anim, ceilMesh, beaconMesh,
    win, beacons: fixtures.filter((f) => f.mode === 'beacon'), explored: new Uint8Array(W * H),
    reactors, docks, cryos, specials, adPosters, adHits, adSlots, adPanels };
}
