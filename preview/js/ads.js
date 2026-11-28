// Adboard Racer feed + in-world ads (banner slots on room walls, flashing text panels in corridors).
// A missing or failed feed just means no ads: the ship always loads.
import * as THREE from '../vendor/three.module.js';

export const N_SLOTS = 5;
const DEFAULT_BOARD = 'https://adboardracer.com/';
const FEED_BASE = 'https://adboardracer.com/api/ship-ads';
const REFRESH_MS = 60000;      // refresh every 60 s (+ a little jitter)
const MAX_FLASH = 24;

export const httpUrl = (u) => {
  if (typeof u !== 'string' || u.length > 2048) return null;
  try { const x = new URL(u.trim()); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch (e) { return null; }
};
const hexOk = (c) => typeof c === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim()) ? c.trim() : null;
const clean = (s, max) => (typeof s === 'string' ? s : '').replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\uFE0F]/gu, '\u2022').replace(/\s+/g, ' ').trim().slice(0, max);

function colourOf(hex, name, fallback) {
  const h = hexOk(hex);
  if (h) return h;
  if (typeof name === 'string' && /^[a-z]{3,20}$/i.test(name)) {
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = '#010203'; c.fillStyle = name.toLowerCase();
    if (c.fillStyle !== '#010203') return c.fillStyle;
  }
  return fallback;
}

function wrapLines(ctx, text, maxW) {
  const words = text.split(' '); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width <= maxW || !line) { line = t; } else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}
function ellipsize(ctx, line, maxW) {
  let s = line;
  while (s.length > 1 && ctx.measureText(s + '\u2026').width > maxW) s = s.slice(0, -1);
  return s.replace(/[\s,.;:]+$/, '') + '\u2026';
}

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';

// the adboard look: coloured card, bold heading, body copy
function drawTextAd(ad, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const bg = hexOk(ad.bg) || '#16324a', fg = hexOk(ad.fg) || '#ffffff';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.28; ctx.strokeStyle = fg; ctx.lineWidth = Math.max(2, h * 0.012);
  const ins = h * 0.035; ctx.strokeRect(ins, ins, w - ins * 2, h - ins * 2); ctx.globalAlpha = 1;
  const pad = h * 0.085, maxW = w - pad * 2;
  ctx.fillStyle = fg; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  // heading (bold, up to 2 lines)
  let hs = h * 0.2, hl = [];
  const heading = clean(ad.heading, 100);
  if (heading) {
    for (; hs >= h * 0.11; hs -= 3) { ctx.font = `800 ${hs}px ${FONT}`; hl = wrapLines(ctx, heading, maxW); if (hl.length <= 2) break; }
    if (hl.length > 2) { hl = hl.slice(0, 2); hl[1] = ellipsize(ctx, hl[1], maxW); }
  }
  let y = pad;
  hl.forEach((ln) => { y += hs * 1.02; ctx.font = `800 ${hs}px ${FONT}`; ctx.fillText(ln, pad, y); y += hs * 0.1; });
  // body copy
  const body = clean(ad.text, 420);
  if (body) {
    y += h * 0.035;
    const avail = h - pad - y;
    let bs = h * 0.1, bl = [];
    for (; bs >= h * 0.072; bs -= 2) {
      ctx.font = `500 ${bs}px ${FONT}`; bl = wrapLines(ctx, body, maxW);
      if (bl.length * bs * 1.26 <= avail) break;
    }
    const maxLines = Math.max(1, Math.floor(avail / (bs * 1.26)));
    if (bl.length > maxLines) { bl = bl.slice(0, maxLines); bl[maxLines - 1] = ellipsize(ctx, bl[maxLines - 1], maxW); }
    ctx.globalAlpha = 0.94;
    bl.forEach((ln) => { y += bs * 1.26; ctx.font = `500 ${bs}px ${FONT}`; ctx.fillText(ln, pad, y - bs * 0.18); });
    ctx.globalAlpha = 1;
  }
  return c;
}

function haloTexture() {
  const w = 512, h = 304, c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  // the glow ring hugs the panel bezel (see PANEL_* in world.js: bezel 2.3 x 1.2 inside a 2.95 x 1.75 halo)
  const x0 = w * 0.11, y0 = h * 0.157;
  ctx.fillStyle = '#fff';
  for (const [blur, a] of [[46, 0.55], [26, 0.8], [10, 1]]) {
    ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = blur; ctx.globalAlpha = a;
    ctx.fillRect(x0, y0, w - x0 * 2, h - y0 * 2); ctx.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class AdManager {
  constructor({ mobile, params }) {
    this.mobile = !!mobile;
    const ref = (params.get('ref') || '').trim();
    this.ref = /^\d{1,12}$/.test(ref) ? ref : null;
    const override = params.get('feed');
    // honour &feed= even with no ref; otherwise always hit the default endpoint (with or without ?ref=)
    this.feedUrl = override ? httpUrl(override) : (this.ref ? `${FEED_BASE}?ref=${encodeURIComponent(this.ref)}` : FEED_BASE);
    this.status = { feed: this.feedUrl ? 'pending' : 'off', feedUrl: this.feedUrl, ref: this.ref, fetches: 0, slots: {}, flashing: 0, retried: false };
    this.retryFromFail = false;
    this.inFlight = null;
    this.mats = Array.from({ length: N_SLOTS + 1 }, () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    this.blank = new THREE.MeshBasicMaterial({ color: 0x101820, toneMapped: false });
    this.halo = haloTexture();
    this.desired = new Array(N_SLOTS + 1).fill(null); // from the feed
    this.live = new Array(N_SLOTS + 1).fill(null);    // loaded textures
    this.tok = new Array(N_SLOTS + 1).fill(0);
    this.flashing = [];
    this.shareUrl = null;
    this.decks = [];
    this.panelCache = new Map();
    this.lastAnim = 0;
    this.pool = document.createElement('div');
    this.pool.style.cssText = 'position:fixed;left:0;top:0;width:468px;height:60px;overflow:hidden;opacity:.01;pointer-events:none;z-index:-1';
    document.body.appendChild(this.pool);
    this.timer = 0; this.lastFetch = 0;
  }

  slotMat(n) { return this.mats[n]; }
  boardUrl() { return this.shareUrl || (this.ref ? `https://adboardracer.com/${this.ref}` : DEFAULT_BOARD); }
  haloMat() { return new THREE.MeshBasicMaterial({ map: this.halo, color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }); }

  // ---------- feed ----------
  start() {
    if (!this.feedUrl) return;
    this.fetchFeed();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && performance.now() - this.lastFetch > REFRESH_MS) this.fetchFeed();
    });
  }
  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (document.hidden) this.schedule(); else this.fetchFeed(); }, REFRESH_MS + Math.random() * 15000);
  }
  fetchFeed(opts = {}) {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this._fetchFeed(opts).finally(() => { this.inFlight = null; });
    return this.inFlight;
  }
  async _fetchFeed(opts = {}) {
    const reason = opts.reason || 'refresh';
    if (reason !== 'image-fail') this.retryFromFail = false;
    this.lastFetch = performance.now(); this.status.fetches++; this.status.retried = this.retryFromFail;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = setTimeout(() => ctl && ctl.abort(), 9000);
    try {
      let url = this.feedUrl;
      const init = { mode: 'cors', credentials: 'omit', signal: ctl ? ctl.signal : undefined };
      if (reason === 'image-fail') {
        init.cache = 'no-store';
        try { const u = new URL(url); u.searchParams.set('_', String(Date.now())); url = u.href; } catch (e) {}
      }
      const res = await fetch(url, init);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      this.ingest(data);
      this.status.feed = 'ok';
    } catch (e) {
      this.status.feed = 'error: ' + (e && e.message ? e.message : e); // keep whatever we already had
    } finally { clearTimeout(to); this.schedule(); }
  }
  // one extra feed fetch if a slot image fails or redirects (the new v= cache-busts the image URL)
  onImageFail() {
    if (this.retryFromFail || !this.feedUrl) return;
    this.retryFromFail = true; this.status.retried = true;
    this.fetchFeed({ reason: 'image-fail' });
  }

  ingest(data) {
    if (!data || typeof data !== 'object') throw new Error('bad json');
    const want = new Array(N_SLOTS + 1).fill(null);
    const rawSlots = Array.isArray(data.slots) ? data.slots : [];
    for (const s of rawSlots) {
      if (!s || typeof s !== 'object' || !s.source) continue;
      const n = Math.floor(+s.slot);
      if (!(n >= 1 && n <= N_SLOTS)) continue;
      // mode:'frame' slots are used only when they also carry a proxied img; skip if img is null
      const img = httpUrl(s.img);
      if (!img) continue;
      want[n] = { img, link: httpUrl(s.link), mode: s.mode }; // never fall back to ref.banners[].img (upstream, no CORS)
    }
    this.desired = want;
    const fl = [];
    for (const f of (Array.isArray(data.flashing) ? data.flashing : [])) {
      if (!f || typeof f !== 'object') continue;
      const url = httpUrl(f.url); const heading = clean(f.heading, 100), text = clean(f.text, 420);
      if (!url || !(heading || text)) continue;
      fl.push({ code: f.code, heading, text, url, bg: hexOk(f.bg) || '#16324a', fg: hexOk(f.fg) || '#ffffff', glow: colourOf(f.flash_hex, f.color, '#ffffff') });
      if (fl.length >= MAX_FLASH) break;
    }
    this.flashing = fl; this.status.flashing = fl.length;
    const share = data.ref && typeof data.ref === 'object' ? httpUrl(data.ref.share_url) : null;
    this.shareUrl = share || null;
    this.applySlots(); this.decks.forEach((W) => this.applyPanels(W));
    this.sweepPanels();
  }

  // ---------- banner slots ----------
  applySlots() {
    for (let n = 1; n <= N_SLOTS; n++) {
      const want = this.desired[n], have = this.live[n];
      if (!want) { this.dropSlot(n); continue; }
      if (have && have.img === want.img) { have.link = want.link; this.syncSites(); continue; }
      this.loadSlot(n, want);
    }
    this.syncSites();
  }
  dropSlot(n) {
    this.tok[n]++;
    const h = this.live[n]; if (h) this.freeSlot(h);
    this.live[n] = null; this.mats[n].map = null; this.mats[n].needsUpdate = true; this.status.slots[n] = 'empty';
    this.syncSites();
  }
  // fetch the proxied image ourselves so we can see redirects and the real content-type
  // (the /api/ship-img URLs have no .gif/.png extension).
  async fetchImageBytes(src) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = setTimeout(() => ctl && ctl.abort(), 15000);
    try {
      const res = await fetch(src, { mode: 'cors', credentials: 'omit', redirect: 'follow', signal: ctl ? ctl.signal : undefined });
      if (res.redirected) throw Object.assign(new Error('redirect'), { kind: 'redirect' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const typ = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (typ && typ !== 'application/octet-stream' && !typ.startsWith('image/')) throw new Error('not an image');
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 16 || buf.byteLength > 3 * 1024 * 1024) throw new Error('bad size');
      const u8 = new Uint8Array(buf);
      const isGif = typ === 'image/gif' || (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46);
      return { buf, typ: typ || (isGif ? 'image/gif' : 'image/png'), isGif };
    } finally { clearTimeout(to); }
  }
  async decodeGifBuffer(buf, typ = 'image/gif') {
    const dec = new ImageDecoder({ data: buf, type: typ || 'image/gif' });
    await dec.tracks.ready;
    const count = Math.min(dec.tracks.selectedTrack.frameCount || 1, 120);
    const frames = []; let total = 0;
    for (let i = 0; i < count; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      const dur = Math.max(60, (image.duration || 100000) / 1000);
      const bmp = await createImageBitmap(image); image.close();
      frames.push({ bmp, dur }); total += dur;
    }
    dec.close();
    return { frames, total };
  }
  async bitmapFromBuffer(buf, typ) {
    const blob = new Blob([buf], { type: typ || 'image/png' });
    try { return await createImageBitmap(blob); } catch (e) {}
    const url = URL.createObjectURL(blob);
    try {
      const im = await new Promise((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous'; el.decoding = 'async';
        const t = setTimeout(() => { el.onload = el.onerror = null; reject(new Error('timeout')); }, 15000);
        el.onload = () => { clearTimeout(t); if (el.naturalWidth > 0 && el.naturalWidth <= 4096) resolve(el); else reject(new Error('bad size')); };
        el.onerror = () => { clearTimeout(t); reject(new Error('load')); };
        el.src = url;
      });
      return im;
    } finally { URL.revokeObjectURL(url); }
  }
  async loadSlot(n, want) {
    const tok = ++this.tok[n];
    this.status.slots[n] = 'loading';
    let got = null, mode = 'static', payload = null, failKind = null;
    try {
      got = await this.fetchImageBytes(want.img);
      if (got.isGif && typeof ImageDecoder !== 'undefined') {
        try { payload = await this.decodeGifBuffer(got.buf, got.typ); mode = 'frames'; } catch (e) { payload = null; }
      }
      if (!payload) { payload = await this.bitmapFromBuffer(got.buf, got.typ); mode = 'static'; }
    } catch (e) { failKind = e && e.kind === 'redirect' ? 'redirect' : 'failed'; }
    if (tok !== this.tok[n]) {
      if (payload && payload.frames) payload.frames.forEach((f) => f.bmp.close());
      else if (payload && payload.close) try { payload.close(); } catch (e) {}
      return;
    }
    if (!payload) {
      this.status.slots[n] = (failKind || 'failed') + ' (skipped)';
      this.dropSlotKeep(n);
      this.onImageFail();
      return;
    }
    const cw = 468, ch = 60;
    const canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    const first = mode === 'frames' ? payload.frames[0].bmp : payload;
    try { ctx.drawImage(first, 0, 0, cw, ch); ctx.getImageData(0, 0, 1, 1); }
    catch (e) {
      if (payload.frames) payload.frames.forEach((f) => f.bmp.close());
      this.status.slots[n] = 'tainted (skipped)'; this.dropSlotKeep(n); this.onImageFail(); return;
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.mobile ? 2 : 6;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    const old = this.live[n];
    const h = { img: want.img, link: want.link, tex, canvas, ctx, via: 'direct', mode, anim: mode === 'frames', el: null, frames: mode === 'frames' ? payload.frames : null, total: mode === 'frames' ? payload.total : 0, t0: performance.now(), idx: 0 };
    if (h.frames && h.frames.length < 2) h.anim = false;
    if (mode === 'static' && payload && payload.close) try { payload.close(); } catch (e) {}
    this.live[n] = h;
    this.mats[n].map = tex; this.mats[n].needsUpdate = true;
    if (old) this.freeSlot(old);
    this.status.slots[n] = 'ok (direct, ' + mode + (mode === 'frames' ? ' x' + h.frames.length : '') + ')';
    this.syncSites();
  }
  freeSlot(h) { h.tex.dispose(); h.el && h.el.remove(); h.frames && h.frames.forEach((f) => f.bmp.close()); }
  dropSlotKeep(n) { // load failed: show nothing for this slot
    const h = this.live[n]; if (h) this.freeSlot(h);
    this.live[n] = null; this.mats[n].map = null; this.mats[n].needsUpdate = true; this.syncSites();
  }
  syncSites() {
    for (const W of this.decks) for (const s of W.adSlots) {
      const h = this.live[s.slot];
      s.group.visible = !!h;
      s.screen.userData.url = h ? h.link : null;
    }
  }

  // ---------- flashing corridor panels ----------
  panelEntry(ad) {
    const key = [ad.heading, ad.text, ad.bg, ad.fg].join('\u0001');
    let e = this.panelCache.get(key);
    if (!e) {
      const w = this.mobile ? 640 : 1024, h = w / 2;
      const tex = new THREE.CanvasTexture(drawTextAd(ad, w, h));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.mobile ? 2 : 8;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      e = { tex, mat: new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), used: 0 };
      this.panelCache.set(key, e);
    }
    return { key, e };
  }
  applyPanels(W) {
    const n = this.flashing.length; const deck = W.D.deck;
    W.adPanels.forEach((p, k) => {
      if (!n) { p.group.visible = false; p.panel.userData.url = null; p.ad = null; return; }
      const ad = this.flashing[(deck * 3 + k) % n];
      const { key, e } = this.panelEntry(ad);
      p.panel.material = e.mat; p.panelKey = key; p.ad = ad;
      p.halo.material.color.set(ad.glow);
      p.panel.userData.url = ad.url;
      p.group.visible = true;
    });
  }
  sweepPanels() {
    const used = new Set();
    for (const W of this.decks) for (const p of W.adPanels) if (p.panelKey && p.ad) used.add(p.panelKey);
    for (const [k, e] of this.panelCache) if (!used.has(k)) { e.tex.dispose(); e.mat.dispose(); this.panelCache.delete(k); }
  }

  attachDeck(W) {
    this.decks.push(W);
    for (const p of W.adPanels) { p.halo.material = this.haloMat(); p.panel.material = this.blank; }
    this.syncSites(); this.applyPanels(W);
  }

  // per-frame: pulse the corridor glow, step animated GIF banners that are close to the player
  update(nowMs, W, player) {
    if (!W) return;
    const t = nowMs / 1000;
    for (const p of W.adPanels) {
      if (!p.group.visible) continue;
      const k = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.4 + p.phase);
      p.halo.material.opacity = 0.18 + 0.82 * k * k;
    }
    if (nowMs - this.lastAnim < 50) return;
    this.lastAnim = nowMs;
    for (let n = 1; n <= N_SLOTS; n++) {
      const h = this.live[n]; if (!h || !h.anim) continue;
      let near = false;
      for (const s of W.adSlots) if (s.slot === n && s.group.visible && Math.hypot(s.x - player.x, s.z - player.z) < 16) { near = true; break; }
      if (!near) continue;
      try {
        if (h.frames) {
          let tt = (nowMs - h.t0) % h.total, i = 0;
          while (i < h.frames.length - 1 && tt >= h.frames[i].dur) { tt -= h.frames[i].dur; i++; }
          if (i === h.idx) continue;
          h.idx = i; h.ctx.drawImage(h.frames[i].bmp, 0, 0, h.canvas.width, h.canvas.height);
        } else h.ctx.drawImage(h.el, 0, 0, h.canvas.width, h.canvas.height);
        h.tex.needsUpdate = true;
      } catch (e) {}
    }
  }
}
