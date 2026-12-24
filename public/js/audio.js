// Áudio 100% procedural (WebAudio), com som posicional (HRTF) para eventos do mundo.

const SHOT = {
  pistol: { f: 5200, f1: 900, dur: 0.16, body: 2200, thump: [190, 60], td: 0.07, vol: 0.7, wet: 0.25 },
  heavy: { f: 4200, f1: 600, dur: 0.32, body: 1600, thump: [150, 45], td: 0.12, vol: 0.95, wet: 0.35 },
  smg: { f: 6000, f1: 1200, dur: 0.11, body: 2600, thump: [210, 70], td: 0.05, vol: 0.55, wet: 0.2 },
  shotgun: { f: 3200, f1: 300, dur: 0.45, body: 1100, thump: [120, 38], td: 0.16, vol: 1.05, wet: 0.4 },
  rifle: { f: 4800, f1: 700, dur: 0.24, body: 1800, thump: [160, 50], td: 0.09, vol: 0.85, wet: 0.3 },
  rifle2: { f: 5600, f1: 900, dur: 0.2, body: 2300, thump: [175, 55], td: 0.08, vol: 0.75, wet: 0.28 },
  scout: { f: 5000, f1: 700, dur: 0.36, body: 2000, thump: [150, 45], td: 0.1, vol: 0.95, wet: 0.45 },
  sniper: { f: 4000, f1: 400, dur: 0.6, body: 1400, thump: [110, 32], td: 0.18, vol: 1.2, wet: 0.55 },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.vol = 0.7;
    this.listener = [0, 0, 0];
    this.ringNode = null;
  }

  init() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { this.ctx = new AC(); } catch { return false; }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.vol;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.2;
    comp.connect(this.master);
    this.master.connect(ctx.destination);
    this.bus = comp;
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(1.8, 2.8);
    const vg = ctx.createGain();
    vg.gain.value = 0.32;
    this.verb.connect(vg);
    vg.connect(this.bus);
    this.noiseBuf = this.makeNoise(2);
    return true;
  }

  resume() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  setVolume(v) {
    this.vol = v;
    if (this.master) this.master.gain.value = v;
  }

  get ok() { return !!this.ctx && this.ctx.state === 'running'; }

  makeNoise(sec) {
    const ctx = this.ctx;
    const n = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  impulse(sec, decay) {
    const ctx = this.ctx;
    const n = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return buf;
  }

  setListener(pos, fwd, up) {
    if (!this.ctx) return;
    this.listener = [pos.x, pos.y, pos.z];
    const L = this.ctx.listener;
    if (L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setValueAtTime(pos.x, t); L.positionY.setValueAtTime(pos.y, t); L.positionZ.setValueAtTime(pos.z, t);
      L.forwardX.setValueAtTime(fwd.x, t); L.forwardY.setValueAtTime(fwd.y, t); L.forwardZ.setValueAtTime(fwd.z, t);
      L.upX.setValueAtTime(up.x, t); L.upY.setValueAtTime(up.y, t); L.upZ.setValueAtTime(up.z, t);
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  // Nó de saída: posicional (pos = [x,y,z]) ou 2D (pos = null).
  dest(pos, vol = 1, wet = 0.2) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = vol;
    let out = g;
    if (pos) {
      const dx = pos[0] - this.listener[0], dy = pos[1] - this.listener[1], dz = pos[2] - this.listener[2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 22) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = Math.max(1200, 16000 * (22 / dist));
        g.connect(lp);
        out = lp;
      }
      const p = ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 3;
      p.maxDistance = 160;
      p.rolloffFactor = 1.1;
      if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; } else p.setPosition(pos[0], pos[1], pos[2]);
      out.connect(p);
      out = p;
    }
    out.connect(this.bus);
    if (wet > 0) {
      const s = ctx.createGain();
      s.gain.value = wet;
      out.connect(s);
      s.connect(this.verb);
    }
    return g;
  }

  noise(dest, t, dur, o = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 2000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    f.Q.value = o.q != null ? o.q : 0.7;
    const g = ctx.createGain();
    const a = o.a || 0.002;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.peak || 1, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.2);
    src.stop(t + dur + 0.05);
  }

  tone(dest, t, dur, o = {}) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0 || 440, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = ctx.createGain();
    const a = o.a || 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.peak || 0.5, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  click(d, t, f, peak = 0.8) {
    this.noise(d, t, 0.03, { type: 'bandpass', f0: f, q: 4, a: 0.001, peak });
    this.tone(d, t, 0.03, { type: 'square', f0: f * 0.5, peak: peak * 0.08 });
  }

  // ---------- armas ----------

  shot(kind, pos) {
    if (!this.ok) return;
    const p = SHOT[kind] || SHOT.pistol;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, p.vol * (pos ? 1.5 : 1), p.wet);
    this.noise(d, t, p.dur, { type: 'lowpass', f0: p.f, f1: p.f1, q: 0.5, a: 0.001, peak: 1, rate: 0.9 + Math.random() * 0.25 });
    this.noise(d, t, p.dur * 0.6, { type: 'bandpass', f0: p.body, f1: p.body * 0.5, q: 1.2, a: 0.001, peak: 0.8 });
    this.tone(d, t, p.td, { f0: p.thump[0], f1: p.thump[1], a: 0.001, peak: 0.9 });
  }

  dry() {
    if (!this.ok) return;
    this.click(this.dest(null, 0.5, 0), this.ctx.currentTime, 3800, 0.6);
  }

  draw() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.25, 0);
    this.noise(d, t, 0.12, { type: 'bandpass', f0: 2600, f1: 1400, q: 2, peak: 0.6 });
    this.click(d, t + 0.1, 2900, 0.4);
  }

  zoom() {
    if (!this.ok) return;
    this.click(this.dest(null, 0.35, 0), this.ctx.currentTime, 2400, 0.5);
  }

  reload(dur, pos = null) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, pos ? 0.6 : 0.45, 0.05);
    this.click(d, t + 0.12, 2600);
    this.noise(d, t + 0.22, 0.14, { type: 'bandpass', f0: 1200, f1: 700, q: 2, peak: 0.45 });
    this.click(d, t + dur * 0.6, 1900);
    this.click(d, t + dur * 0.6 + 0.045, 2500);
    this.noise(d, t + dur * 0.82, 0.1, { type: 'bandpass', f0: 1800, f1: 3200, q: 3, peak: 0.5 });
    this.click(d, t + dur * 0.92, 3300);
  }

  shell(pos = null) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, 0.45, 0.05);
    this.click(d, t, 1700);
    this.noise(d, t + 0.03, 0.08, { type: 'lowpass', f0: 900, q: 1, peak: 0.5 });
  }

  pump(pos = null) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + 0.25;
    const d = this.dest(pos, 0.5, 0.05);
    this.noise(d, t, 0.1, { type: 'bandpass', f0: 1500, f1: 900, q: 2, peak: 0.6 });
    this.noise(d, t + 0.14, 0.09, { type: 'bandpass', f0: 1100, f1: 1900, q: 2, peak: 0.6 });
  }

  // dur = tempo do ferrolho na animação: destrava, puxa, empurra, trava
  bolt(pos = null, dur = 1.1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, 0.5, 0.05);
    this.click(d, t + dur * 0.27, 2100);
    this.noise(d, t + dur * 0.37, 0.12, { type: 'bandpass', f0: 1300, f1: 2200, q: 2, peak: 0.45 });
    this.noise(d, t + dur * 0.59, 0.12, { type: 'bandpass', f0: 2100, f1: 1200, q: 2, peak: 0.45 });
    this.click(d, t + dur * 0.8, 2800);
  }

  knifeSwing(pos = null) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this.noise(this.dest(pos, pos ? 0.7 : 0.45, 0.05), t, 0.17, { type: 'bandpass', f0: 600, f1: 3200, q: 1.4, a: 0.03, peak: 0.6 });
  }

  knifeHit(pos, flesh) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, 0.8, 0.1);
    if (flesh) {
      this.noise(d, t, 0.14, { type: 'lowpass', f0: 1100, f1: 300, peak: 0.9 });
      this.tone(d, t, 0.1, { f0: 150, f1: 70, peak: 0.6 });
    } else {
      this.click(d, t, 3400, 0.9);
      this.noise(d, t, 0.18, { type: 'bandpass', f0: 4200, f1: 2500, q: 6, peak: 0.35 });
    }
  }

  // ---------- movimento ----------

  step(pos, vol = 0.5) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, vol, 0.04);
    this.noise(d, t, 0.1, { type: 'bandpass', f0: 420 + Math.random() * 380, f1: 180, q: 0.9, a: 0.004, peak: 1 });
    this.noise(d, t + 0.02, 0.06, { type: 'highpass', f0: 2600 + Math.random() * 1600, q: 0.5, a: 0.002, peak: 0.22 });
    this.tone(d, t, 0.06, { f0: 110, f1: 55, peak: 0.45 });
  }

  slide(pos, vol = 0.6) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, vol, 0.05);
    this.noise(d, t, 0.62, { type: 'bandpass', f0: 1500, f1: 420, q: 0.6, a: 0.05, peak: 0.9 });
    this.noise(d, t, 0.5, { type: 'highpass', f0: 3800, q: 0.5, a: 0.04, peak: 0.16 });
    this.noise(d, t, 0.14, { type: 'lowpass', f0: 600, f1: 140, q: 0.8, peak: 0.8 });
  }

  land(pos, vol = 0.7) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, vol, 0.05);
    this.noise(d, t, 0.16, { type: 'lowpass', f0: 900, f1: 150, q: 0.8, peak: 1 });
    this.tone(d, t, 0.1, { f0: 95, f1: 45, peak: 0.6 });
  }

  // ---------- dano ----------

  hitMarker(head) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.35, 0);
    this.tone(d, t, 0.05, { type: 'triangle', f0: head ? 2600 : 1800, peak: 0.5 });
    if (head) this.tone(d, t + 0.03, 0.12, { f0: 3600, peak: 0.25 });
  }

  hurt(head, helmet) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.7, 0.05);
    if (head && helmet) {
      this.tone(d, t, 0.35, { f0: 3100, peak: 0.35 });
      this.tone(d, t, 0.25, { f0: 4700, peak: 0.2 });
    }
    this.noise(d, t, 0.16, { type: 'lowpass', f0: 700, f1: 150, peak: 1 });
    this.tone(d, t, 0.12, { f0: 95, f1: 45, peak: 0.7 });
  }

  // ---------- granadas ----------

  throwNade(pos = null) {
    if (!this.ok) return;
    this.noise(this.dest(pos, 0.4, 0.05), this.ctx.currentTime, 0.22, { type: 'bandpass', f0: 900, f1: 380, q: 1, a: 0.04, peak: 0.6 });
  }

  pin() {
    if (!this.ok) return;
    this.click(this.dest(null, 0.4, 0), this.ctx.currentTime, 3600, 0.6);
  }

  bounce(pos, v) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, Math.min(1, v / 8) * 0.7, 0.1);
    this.tone(d, t, 0.09, { f0: 1900 + Math.random() * 900, peak: 0.4 });
    this.click(d, t, 3000, 0.4);
  }

  explosion(pos, big) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const dur = big ? 2.6 : 1.5;
    const d = this.dest(pos, big ? 2.2 : 1.6, 0.6);
    this.noise(d, t, dur, { type: 'lowpass', f0: 3800, f1: 110, q: 0.6, a: 0.003, peak: 1 });
    this.noise(d, t, dur * 0.7, { type: 'bandpass', f0: 420, f1: 70, q: 0.8, a: 0.003, peak: 0.9 });
    this.tone(d, t, dur * 0.6, { f0: 72, f1: 26, a: 0.003, peak: 1 });
  }

  flashPop(pos) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(pos, 1.4, 0.4);
    this.noise(d, t, 0.14, { type: 'highpass', f0: 2800, q: 0.6, a: 0.001, peak: 1 });
    this.noise(d, t, 0.5, { type: 'lowpass', f0: 1600, f1: 200, a: 0.001, peak: 0.8 });
  }

  ring(amount, dur) {
    if (!this.ok || amount < 0.05) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 1, 0);
    this.tone(d, t, dur, { f0: 3700, a: 0.01, peak: 0.12 * amount });
  }

  smoke(pos) {
    if (!this.ok) return;
    this.noise(this.dest(pos, 0.7, 0.2), this.ctx.currentTime, 2.6, { type: 'bandpass', f0: 1700, f1: 700, q: 0.7, a: 0.06, peak: 0.5 });
  }

  // ---------- bomba ----------

  beep(pos, vol = 0.5) {
    if (!this.ok) return;
    this.tone(this.dest(pos, vol, 0.1), this.ctx.currentTime, 0.08, { type: 'square', f0: 2050, peak: 0.25 });
  }

  plantKey() {
    if (!this.ok) return;
    this.tone(this.dest(null, 0.4, 0), this.ctx.currentTime, 0.06, { type: 'square', f0: 1100 + Math.random() * 700, peak: 0.2 });
  }

  planted() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.45, 0.1);
    for (let i = 0; i < 3; i++) {
      this.tone(d, t + i * 0.32, 0.16, { type: 'square', f0: 980, peak: 0.25 });
      this.tone(d, t + i * 0.32 + 0.16, 0.14, { type: 'square', f0: 740, peak: 0.25 });
    }
  }

  defuseTick(pos) {
    if (!this.ok) return;
    this.click(this.dest(pos, 0.5, 0.05), this.ctx.currentTime, 2700, 0.5);
  }

  defused() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.5, 0.1);
    this.tone(d, t, 0.12, { type: 'square', f0: 1500, peak: 0.25 });
    this.tone(d, t + 0.15, 0.25, { type: 'square', f0: 2000, peak: 0.25 });
  }

  // ---------- interface ----------

  buy() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.35, 0);
    this.tone(d, t, 0.07, { f0: 1500, peak: 0.4 });
    this.tone(d, t + 0.07, 0.14, { f0: 2250, peak: 0.4 });
  }

  deny() {
    if (!this.ok) return;
    this.tone(this.dest(null, 0.3, 0), this.ctx.currentTime, 0.15, { type: 'square', f0: 220, peak: 0.2 });
  }

  roundStart() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.35, 0.2);
    this.tone(d, t, 0.18, { type: 'triangle', f0: 660, peak: 0.5 });
    this.tone(d, t + 0.16, 0.3, { type: 'triangle', f0: 990, peak: 0.5 });
  }

  fanfare(win) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const d = this.dest(null, 0.35, 0.35);
    const notes = win ? [523, 659, 784, 1046] : [392, 370, 311, 262];
    notes.forEach((f, i) => this.tone(d, t + i * 0.13, 0.5, { type: 'triangle', f0: f, peak: 0.45 }));
  }
}
