// Deterministic maze-of-rooms generator ("rooms and mazes" style) for each deck.
export const SOLID = 0, CORR = 1, ROOM = 2, DOOR = 3, VOID = 4;
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // E W S N  (x, y) where y == world z
export const LIFTS = [[5, 5], [39, 21], [11, 41], [29, 33]];

export function mulberry(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateDeck(deck, numDecks, W = 49, H = 49, seedBase = 9001) {
  const R = mulberry(seedBase + deck * 104729);
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const pick = (a) => a[Math.floor(R() * a.length)];
  const N = W * H;
  const grid = new Uint8Array(N);
  const region = new Int32Array(N).fill(-1);
  const roomOf = new Int16Array(N).fill(-1);
  const I = (x, y) => y * W + x;
  let nreg = 0;
  const rooms = [];

  const free = (x, y, w, h) => {
    if (x < 1 || y < 1 || x + w > W - 1 || y + h > H - 1) return false;
    for (let yy = y - 1; yy <= y + h; yy++)
      for (let xx = x - 1; xx <= x + w; xx++) if (grid[I(xx, yy)] !== SOLID) return false;
    return true;
  };
  const addRoom = (x, y, w, h, type) => {
    const r = { id: rooms.length, x, y, w, h, type, region: nreg++, doors: [] };
    rooms.push(r);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) { grid[I(xx, yy)] = ROOM; region[I(xx, yy)] = r.region; roomOf[I(xx, yy)] = r.id; }
    return r;
  };
  const addVoid = (x, y, w, h) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) grid[I(xx, yy)] = VOID;
  };

  for (const [lx, ly] of LIFTS) addRoom(lx, ly, 3, 3, 'lift');
  // Special set-piece rooms (fixed positions so corridors stay a maze, just with destinations).
  if (deck === numDecks - 1) addRoom(15, 1, 19, 9, 'bridge'); // Deck 3, north edge, panoramic window
  if (deck === 0) addRoom(17, 39, 15, 9, 'dock');             // Deck 1, south edge hangar
  if (deck === 1) addRoom(19, 17, 11, 9, 'reactor');          // Deck 2, large core chamber
  if (deck === 0) { addRoom(7, 17, 9, 7, 'cryo'); addRoom(33, 7, 7, 7, 'reactor'); }
  if (deck === 1) addRoom(35, 5, 9, 7, 'cryo');
  if (deck === 2) { addRoom(5, 17, 9, 7, 'cryo'); addRoom(37, 29, 7, 7, 'reactor'); }

  let voids = 0;
  for (let a = 0; a < 400 && voids < 7; a++) {
    const w = pick([3, 3, 5]), h = pick([3, 5]);
    const x = ri(3, W - 4 - w) | 1, y = ri(3, H - 4 - h) | 1;
    if (free(x, y, w, h)) { addVoid(x, y, w, h); voids++; }
  }
  for (let a = 0; a < 3000 && rooms.length < 32; a++) {
    const w = pick([3, 3, 5, 5, 7]), h = pick([3, 3, 5, 5]);
    const x = ri(1, W - 1 - w) | 1, y = ri(1, H - 1 - h) | 1;
    if (free(x, y, w, h)) addRoom(x, y, w, h, null);
  }
  // assign room types
  const untyped = rooms.filter((r) => !r.type);
  for (let i = untyped.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [untyped[i], untyped[j]] = [untyped[j], untyped[i]]; }
  const must = ['computer', 'computer', 'computer', 'computer', 'quarters', 'quarters', 'quarters', 'quarters', 'quarters',
    'supply', 'supply', 'supply', 'engineering', 'mess', 'medbay'];
  const bag = ['computer', 'quarters', 'quarters', 'supply', 'computer', 'quarters', 'supply'];
  untyped.forEach((r, i) => { r.type = i < must.length ? must[i] : pick(bag); });
  // big rooms make better supply/mess rooms, tiny ones are quarters
  for (const r of untyped) { if (r.type === 'mess' && r.w * r.h < 15) { const o = untyped.find((q) => q.w * q.h >= 15 && q.type !== 'mess'); if (o) { o.type = 'mess'; r.type = 'quarters'; } } }

  // carve maze in remaining space
  const open = (x, y, reg) => { grid[I(x, y)] = CORR; region[I(x, y)] = reg; };
  for (let y = 1; y < H - 1; y += 2)
    for (let x = 1; x < W - 1; x += 2) {
      if (grid[I(x, y)] !== SOLID) continue;
      const reg = nreg++;
      const st = [[x, y]];
      open(x, y, reg);
      let last = -1;
      while (st.length) {
        const [cx, cy] = st[st.length - 1];
        const opts = [];
        for (let d = 0; d < 4; d++) {
          const nx = cx + DIRS[d][0] * 2, ny = cy + DIRS[d][1] * 2;
          if (nx > 0 && ny > 0 && nx < W - 1 && ny < H - 1 && grid[I(nx, ny)] === SOLID) opts.push(d);
        }
        if (!opts.length) { st.pop(); last = -1; continue; }
        const d = last >= 0 && opts.includes(last) && R() < 0.3 ? last : pick(opts);
        open(cx + DIRS[d][0], cy + DIRS[d][1], reg);
        open(cx + DIRS[d][0] * 2, cy + DIRS[d][1] * 2, reg);
        st.push([cx + DIRS[d][0] * 2, cy + DIRS[d][1] * 2]);
        last = d;
      }
    }

  // connectors
  const regAt = (x, y) => { const g = grid[I(x, y)]; return g === CORR || g === ROOM ? region[I(x, y)] : -1; };
  const conns = [];
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      if (grid[I(x, y)] !== SOLID) continue;
      const L = regAt(x - 1, y), Rr = regAt(x + 1, y), U = regAt(x, y - 1), D = regAt(x, y + 1);
      if (L >= 0 && Rr >= 0 && L !== Rr && grid[I(x, y - 1)] === SOLID && grid[I(x, y + 1)] === SOLID) conns.push({ x, y, a: L, b: Rr });
      else if (U >= 0 && D >= 0 && U !== D && grid[I(x - 1, y)] === SOLID && grid[I(x + 1, y)] === SOLID) conns.push({ x, y, a: U, b: D });
    }
  for (let i = conns.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [conns[i], conns[j]] = [conns[j], conns[i]]; }
  const par = []; for (let i = 0; i < nreg; i++) par[i] = i;
  const find = (r) => { while (par[r] !== r) { par[r] = par[par[r]]; r = par[r]; } return r; };
  const placed = [];
  const near = (c) => placed.some((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) <= 2);
  const isRoomTile = (x, y) => grid[I(x, y)] === ROOM;
  const place = (c) => {
    const roomy = isRoomTile(c.x - 1, c.y) || isRoomTile(c.x + 1, c.y) || isRoomTile(c.x, c.y - 1) || isRoomTile(c.x, c.y + 1);
    grid[I(c.x, c.y)] = roomy ? DOOR : CORR;
    placed.push(c);
  };
  for (const c of conns) {
    const ra = find(c.a), rb = find(c.b);
    if (ra !== rb) { par[ra] = rb; place(c); }
    else if (R() < 0.05 && !near(c)) place(c);
  }

  const isOpen = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const g = grid[I(x, y)]; return g === CORR || g === ROOM || g === DOOR; };
  const openCount = (x, y) => (isOpen(x + 1, y) ? 1 : 0) + (isOpen(x - 1, y) ? 1 : 0) + (isOpen(x, y + 1) ? 1 : 0) + (isOpen(x, y - 1) ? 1 : 0);
  // trim some dead ends (keeps plenty of long ones so you get lost)
  for (let pass = 0; pass < 3; pass++) {
    const kill = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const g = grid[I(x, y)];
      if ((g === CORR || g === DOOR) && openCount(x, y) <= 1) kill.push(I(x, y));
    }
    for (const k of kill) grid[k] = SOLID;
  }
  // extra loops through thin walls between corridors
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    if (grid[I(x, y)] !== SOLID || R() > 0.06) continue;
    const h = grid[I(x - 1, y)] === CORR && grid[I(x + 1, y)] === CORR && grid[I(x, y - 1)] === SOLID && grid[I(x, y + 1)] === SOLID;
    const v = grid[I(x, y - 1)] === CORR && grid[I(x, y + 1)] === CORR && grid[I(x - 1, y)] === SOLID && grid[I(x + 1, y)] === SOLID;
    if (h || v) grid[I(x, y)] = CORR;
  }
  // connectivity from lift 0
  const seen = new Uint8Array(N);
  const q = [I(LIFTS[0][0] + 1, LIFTS[0][1] + 1)]; seen[q[0]] = 1;
  while (q.length) {
    const k = q.pop(); const x = k % W, y = (k / W) | 0;
    for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (isOpen(nx, ny) && !seen[I(nx, ny)]) { seen[I(nx, ny)] = 1; q.push(I(nx, ny)); } }
  }
  let removed = 0;
  for (let k = 0; k < N; k++) { const g = grid[k]; if ((g === CORR || g === ROOM || g === DOOR) && !seen[k]) { grid[k] = SOLID; roomOf[k] = -1; removed++; } }
  const alive = rooms.filter((r) => seen[I(r.x, r.y)]);

  // doors
  const doors = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (grid[I(x, y)] !== DOOR) continue;
    const axis = isOpen(x - 1, y) && isOpen(x + 1, y) ? 'x' : 'z';
    const nb = axis === 'x' ? [[x - 1, y], [x + 1, y]] : [[x, y - 1], [x, y + 1]];
    const rs = nb.map(([a, b]) => roomOf[I(a, b)]).filter((r) => r >= 0);
    const d = { x, y, axis, rooms: rs };
    doors.push(d);
    for (const r of rs) rooms[r].doors.push(d);
  }
  // names
  const counters = {};
  const letters = 'ABCDEFGHIJKLMNOP';
  const compNames = ['Computer Lab', 'Data Center', 'Navigation Computers', 'Comms Array', 'Sensor Analysis', 'Systems Control'];
  for (const r of alive) {
    const n = (counters[r.type] = (counters[r.type] || 0) + 1);
    const D = deck + 1;
    r.name = {
      lift: `Lift ${'ABCD'[LIFTS.findIndex((l) => l[0] === r.x && l[1] === r.y)]}`,
      bridge: "Captain's Bridge",
      dock: 'Docking Bay',
      reactor: deck === 1 && r.w >= 9 ? 'Main Reactor' : `Reactor Chamber ${D}`,
      cryo: `Cryo Bay ${D}`,
      computer: `${compNames[(n - 1) % compNames.length]} ${D}-${letters[Math.floor((n - 1) / compNames.length)]}`,
      quarters: `Crew Quarters ${D}${String(n).padStart(2, '0')}`,
      supply: `Supply Room ${letters[n - 1]}`,
      engineering: `Engineering Bay ${D}`,
      mess: `Mess Hall ${D}`,
      medbay: `Medical Bay ${D}`,
    }[r.type];
  }
  return { deck, W, H, grid, roomOf, rooms, alive, doors, I, isOpen, openCount, removed, R };
}
