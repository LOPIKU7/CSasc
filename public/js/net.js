// Conexão WebSocket + sincronização de relógio com o servidor.

export class Net {
  constructor() {
    this.ws = null;
    this.onMessage = null;
    this.offset = 0;       // serverTime ≈ performance.now() + offset
    this.target = 0;       // para onde o relógio está deslizando
    this.rtt = 0;
    this.samples = [];
    this.synced = false;
    this.pingTimer = null;
    this.closed = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      let ws;
      try { ws = new WebSocket(`${proto}://${location.host}/ws`); } catch (e) { reject(e); return; }
      this.ws = ws;
      let opened = false;
      ws.onopen = () => { opened = true; resolve(); };
      ws.onerror = () => { if (!opened) reject(new Error('ws error')); };
      ws.onclose = () => {
        this.closed = true;
        clearInterval(this.pingTimer);
        if (opened && this.onMessage) this.onMessage({ t: '_close' });
      };
      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'pong') this.handlePong(m);
        if (m.t === 'welcome') this.setOffset(m.st - performance.now(), true);
        if (this.onMessage) this.onMessage(m);
      };
    });
  }

  startPing() {
    let n = 0;
    const ping = () => {
      this.send({ t: 'ping', c: performance.now(), r: Math.round(this.rtt) });
      n++;
      if (n === 6) { clearInterval(this.pingTimer); this.pingTimer = setInterval(ping, 2000); }
    };
    ping();
    this.pingTimer = setInterval(ping, 400);
  }

  setOffset(off, hard) {
    this.target = off;
    if (hard || !this.synced || Math.abs(off - this.offset) > 80) { this.offset = off; this.synced = true; }
  }

  // Corrige o relógio aos poucos, quadro a quadro: um salto faria o adversário dar um tranco
  slew(dt) {
    this.offset += (this.target - this.offset) * (1 - Math.exp(-dt * 0.8));
  }

  handlePong(m) {
    const now = performance.now();
    const rtt = now - m.c;
    if (rtt < 0 || rtt > 5000) return;
    this.rtt = this.rtt ? this.rtt * 0.7 + rtt * 0.3 : rtt;
    this.samples.push({ rtt, off: m.s + rtt / 2 - now });
    if (this.samples.length > 10) this.samples.shift();
    let best = this.samples[0];
    for (const s of this.samples) if (s.rtt < best.rtt) best = s;
    this.setOffset(best.off, this.samples.length === 1);
  }

  serverNow() {
    return performance.now() + this.offset;
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  close() {
    clearInterval(this.pingTimer);
    this.onMessage = null;
    if (this.ws) try { this.ws.close(); } catch { /* ignore */ }
  }
}
