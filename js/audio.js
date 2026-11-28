// All sound is synthesized with the Web Audio API.
export class ShipAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.vol = 0.9;
    this.pa = {}; this.announceOn = true; this.paPlaying = false;
  }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.vol;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    // noise buffers
    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0); for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.startAmbience();
    this.startBeds();
    this.loadPA();
  }
  get t() { return this.ctx.currentTime; }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol, this.t, 0.05); }
  startAmbience() {
    const ctx = this.ctx;
    const amb = ctx.createGain(); amb.gain.value = 0.0; amb.connect(this.master);
    amb.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; lp.Q.value = 3; lp.connect(amb);
    const mk = (type, f, g, dest = lp) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const gg = ctx.createGain(); gg.gain.value = g; o.connect(gg).connect(dest); o.start(); return o; };
    mk('sawtooth', 50, 0.10); mk('sawtooth', 50.4, 0.08); mk('sine', 100.3, 0.05, amb); mk('sine', 33, 0.12, amb);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 50; lfo.connect(lg).connect(lp.frequency); lfo.start();
    const air = ctx.createBufferSource(); air.buffer = this.brown; air.loop = true;
    const alp = ctx.createBiquadFilter(); alp.type = 'lowpass'; alp.frequency.value = 500;
    const ag = ctx.createGain(); ag.gain.value = 0.10; air.connect(alp).connect(ag).connect(amb); air.start();
    const hiss = ctx.createBufferSource(); hiss.buffer = this.white; hiss.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3500; hp.Q.value = 0.7;
    const hg = ctx.createGain(); hg.gain.value = 0.006; hiss.connect(hp).connect(hg).connect(amb); hiss.start();
    // occasional distant metal groan
    const groan = () => {
      if (!this.ctx) return;
      const t = this.t, o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(70 + Math.random() * 40, t); o.frequency.linearRampToValueAtTime(40 + Math.random() * 30, t + 2.5);
      f.type = 'bandpass'; f.frequency.value = 220; f.Q.value = 8;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.8); g.gain.linearRampToValueAtTime(0, t + 2.6);
      o.connect(f).connect(g).connect(amb); o.start(t); o.stop(t + 2.7);
      setTimeout(groan, 12000 + Math.random() * 20000);
    };
    setTimeout(groan, 8000);
  }
  setListener(x, y, z, fx, fz) {
    if (!this.ctx) return; const L = this.ctx.listener;
    if (L.positionX) { L.positionX.value = x; L.positionY.value = y; L.positionZ.value = z; L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(x, y, z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
  }
  panner(p, ref = 1.5, roll = 1.4) {
    const pn = this.ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse';
    pn.refDistance = ref; pn.rolloffFactor = roll; pn.maxDistance = 60;
    if (pn.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y; pn.positionZ.value = p.z; } else pn.setPosition(p.x, p.y, p.z);
    pn.connect(this.master); setTimeout(() => pn.disconnect(), 4000); return pn;
  }
  noiseSrc(dur, buf = this.white) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loopStart = 0; s.start(this.t, Math.random() * 1.5, dur); return s; }
  step(run) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const out = ctx.createGain(); out.gain.value = run ? 0.32 : 0.24; out.connect(this.master);
    const n = this.noiseSrc(0.12); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 900; bp.Q.value = 2.5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    n.connect(bp).connect(g).connect(out);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110 + Math.random() * 20, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.1);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.8, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.13);
    // metallic grate ring
    const r = ctx.createOscillator(); r.type = 'triangle'; r.frequency.value = 2400 + Math.random() * 1600;
    const rg = ctx.createGain(); rg.gain.setValueAtTime(0.05, t); rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    r.connect(rg).connect(out); r.start(t); r.stop(t + 0.16);
  }
  whoosh(p, opening = true) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t; const dest = this.panner(p, 2, 1.2);
    const n = this.noiseSrc(0.7); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(opening ? 300 : 1400, t); bp.frequency.exponentialRampToValueAtTime(opening ? 1600 : 250, t + 0.45);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    n.connect(bp).connect(g).connect(dest);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(opening ? 90 : 70, t + (opening ? 0 : 0.42)); o.frequency.exponentialRampToValueAtTime(40, t + (opening ? 0.2 : 0.6));
    const og = ctx.createGain(); og.gain.setValueAtTime(0, t); og.gain.setValueAtTime(0.7, t + (opening ? 0 : 0.42)); og.gain.exponentialRampToValueAtTime(0.001, t + (opening ? 0.25 : 0.65));
    o.connect(og).connect(dest); o.start(t); o.stop(t + 0.7);
  }
  crackle(p, dur = 0.6) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t; const dest = this.panner(p, 1.5, 1.3);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200; hp.connect(dest);
    const n = Math.floor(18 + Math.random() * 30);
    for (let i = 0; i < n; i++) {
      const st = t + Math.random() * dur, d = 0.002 + Math.random() * 0.012;
      const s = ctx.createBufferSource(); s.buffer = this.white; const g = ctx.createGain(); g.gain.value = 0.3 + Math.random() * 0.9;
      s.connect(g).connect(hp); s.start(st, Math.random() * 1.5, d);
    }
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120; const og = ctx.createGain();
    og.gain.setValueAtTime(0.0, t); og.gain.linearRampToValueAtTime(0.06, t + 0.02); og.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(og).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  beep(p) {
    if (!this.ctx) return; const ctx = this.ctx; let t = this.t; const dest = this.panner(p, 1, 1.6);
    const n = 1 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = [660, 880, 990, 1320, 1760][Math.floor(Math.random() * 5)];
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.005); g.gain.setValueAtTime(0.12, t + 0.06); g.gain.linearRampToValueAtTime(0, t + 0.075);
      o.connect(g).connect(dest); o.start(t); o.stop(t + 0.09); t += 0.1 + Math.random() * 0.05;
    }
  }
  chirp(p) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t; const dest = this.panner(p, 2, 1.2);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500; lp.connect(dest);
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator(); o.type = 'square'; const st = t + i * 0.22;
      o.frequency.setValueAtTime(1100, st); o.frequency.linearRampToValueAtTime(760, st + 0.18);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.08, st + 0.01); g.gain.linearRampToValueAtTime(0, st + 0.19);
      o.connect(g).connect(lp); o.start(st); o.stop(st + 0.2);
    }
  }
  lift(up) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(up ? 60 : 180, t); o.frequency.exponentialRampToValueAtTime(up ? 180 : 60, t + 1.4);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.3); g.gain.linearRampToValueAtTime(0, t + 1.6);
    o.connect(lp).connect(g).connect(this.master); o.start(t); o.stop(t + 1.7);
    const ding = ctx.createOscillator(); ding.frequency.value = 1046; const dg = ctx.createGain();
    dg.gain.setValueAtTime(0, t + 1.5); dg.gain.linearRampToValueAtTime(0.15, t + 1.51); dg.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
    ding.connect(dg).connect(this.master); ding.start(t + 1.5); ding.stop(t + 2.5);
  }

  async loadPA() {
    const keys = ['chime','hull-breach','asteroid','life-support','black-hole','cryo-temp','reactor','dock-doors','unidentified','stasis','gravity','oxygen','autopilot','fuel','radiation','engineering'];
    const load = async (key) => {
      try {
        const res = await fetch('audio/pa-' + key + '.mp3');
        if (!res.ok) throw new Error(res.status);
        const buf = await res.arrayBuffer();
        if (!this.ctx) return;
        this.pa[key] = await this.ctx.decodeAudioData(buf.slice(0));
      } catch (e) { console.warn('PA load failed', key, e); }
    };
    await Promise.all(keys.map(load));
  }
  playBuf(buf, dest, when = 0, gain = 1) {
    if (!this.ctx || !buf) return null;
    const t = this.t + when;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(g).connect(dest); src.start(t); return src;
  }
  announce(key) {
    if (!this.ctx) return 0;
    const voice = this.pa[key], chime = this.pa.chime;
    if (!voice) { console.warn('PA missing', key); return 0; }
    const t = this.t;
    // slight radio/PA colour on top of the already-processed file
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.7;
    const g = this.ctx.createGain(); g.gain.value = 0.85;
    bp.connect(g).connect(this.master);
    const chimeDur = chime ? chime.duration : 0.45;
    if (chime) this.playBuf(chime, this.master, 0, 0.7);
    this.playBuf(voice, bp, chimeDur * 0.85, 1);
    this.paPlaying = true;
    const total = chimeDur * 0.85 + voice.duration + 0.05;
    setTimeout(() => { this.paPlaying = false; }, total * 1000);
    return total;
  }
  startBeds() {
    const ctx = this.ctx;
    this.reactorGain = ctx.createGain(); this.reactorGain.gain.value = 0; this.reactorGain.connect(this.master);
    const rlp = ctx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 220; rlp.Q.value = 2; rlp.connect(this.reactorGain);
    const ro = ctx.createOscillator(); ro.type = 'sawtooth'; ro.frequency.value = 42;
    const ro2 = ctx.createOscillator(); ro2.type = 'sine'; ro2.frequency.value = 84;
    const rg = ctx.createGain(); rg.gain.value = 0.22; ro.connect(rg); ro2.connect(rg); rg.connect(rlp);
    ro.start(); ro2.start();
    const rn = ctx.createBufferSource(); rn.buffer = this.brown; rn.loop = true;
    const rnp = ctx.createBiquadFilter(); rnp.type = 'lowpass'; rnp.frequency.value = 180;
    const rng = ctx.createGain(); rng.gain.value = 0.35; rn.connect(rnp).connect(rng).connect(this.reactorGain); rn.start();

    this.cryoGain = ctx.createGain(); this.cryoGain.gain.value = 0; this.cryoGain.connect(this.master);
    const tick = () => {
      if (!this.ctx) return;
      const t = this.t;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 52;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      o.connect(g).connect(this.cryoGain); o.start(t); o.stop(t + 0.3);
      const blip = ctx.createOscillator(); blip.type = 'sine'; blip.frequency.value = 880;
      const bg = ctx.createGain(); bg.gain.setValueAtTime(0, t + 0.08); bg.gain.linearRampToValueAtTime(0.18, t + 0.09); bg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      blip.connect(bg).connect(this.cryoGain); blip.start(t + 0.08); blip.stop(t + 0.18);
      this._cryoTimer = setTimeout(tick, 920);
    };
    this._cryoTimer = setTimeout(tick, 400);
  }
  setReactorHum(v) { if (this.reactorGain) this.reactorGain.gain.setTargetAtTime(Math.max(0, v) * 0.22, this.t, 0.25); }
  setCryoBeat(v) { if (this.cryoGain) this.cryoGain.gain.setTargetAtTime(Math.max(0, v) * 0.16, this.t, 0.3); }
  rumble(dur = 3.2) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.t;
    const n = this.noiseSrc(dur + 0.2, this.brown);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 90; lp.Q.value = 2;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(28, t); o.frequency.linearRampToValueAtTime(18, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7, t + 0.2); g.gain.linearRampToValueAtTime(0.35, t + dur * 0.5); g.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(lp).connect(g).connect(this.master);
    const og = ctx.createGain(); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.35, t + 0.15); og.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
}
