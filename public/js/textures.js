// Texturas geradas em canvas (sem arquivos de imagem). Todas repetem sem emenda.
import * as THREE from 'three';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Guarda o desenho na memória comum: na da placa ele se perderia se o vídeo do navegador reiniciasse
const KEEP = { willReadFrequently: true };

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function grain(ctx, w, h, amount, r, tint = [1, 1, 1]) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n * tint[0];
    d[i + 1] += n * tint[1];
    d[i + 2] += n * tint[2];
  }
  ctx.putImageData(img, 0, 0);
}

// desenha com repetição nas bordas (para tiling)
function wrapDraw(w, h, x, y, r, fn) {
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const cx = x + ox * w, cy = y + oy * h;
      if (cx + r < 0 || cx - r > w || cy + r < 0 || cy - r > h) continue;
      fn(cx, cy);
    }
  }
}

function blotches(ctx, w, h, n, rgb, rmin, rmax, amin, amax, r) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = rmin + r() * (rmax - rmin), a = amin + r() * (amax - amin);
    wrapDraw(w, h, x, y, rad, (cx, cy) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(${rgb},${a})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    });
  }
}

function speckles(ctx, w, h, n, colors, smin, smax, r) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    const s = smin + r() * (smax - smin);
    ctx.fillRect(r() * w, r() * h, s, s);
  }
}

function crack(ctx, x, y, len, r, color = 'rgba(40,30,20,0.35)') {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  let a = r() * Math.PI * 2;
  for (let i = 0; i < len; i++) {
    a += (r() - 0.5) * 1.1;
    x += Math.cos(a) * 4;
    y += Math.sin(a) * 4;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, v * k) | 0).join(',')})`;
};

function roundRect(x, px, py, w, h, r) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

// pedra arredondada: luz em cima, sombra embaixo
function pebble(x, px, py, w, h, r, color, light = 0.22, dark = 0.24) {
  roundRect(x, px, py, w, h, r);
  x.fillStyle = color;
  x.fill();
  const g = x.createLinearGradient(0, py, 0, py + h);
  g.addColorStop(0, `rgba(255,246,224,${light})`);
  g.addColorStop(0.35, 'rgba(255,246,224,0)');
  g.addColorStop(0.7, 'rgba(50,34,18,0)');
  g.addColorStop(1, `rgba(50,34,18,${dark})`);
  x.fillStyle = g;
  x.fill();
}

// mancha irregular (contorno ondulado)
function blob(x, cx, cy, rx, ry, r) {
  const n = 14, pts = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 0.72 + r() * 0.42; pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
  x.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n], q = pts[(i + 1) % n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if (i === 0) x.moveTo(mx, my); else x.quadraticCurveTo(p[0], p[1], mx, my);
  }
  x.closePath();
}

function sand() {
  const S = 512, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(11);
  x.fillStyle = '#c6a36e';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 40, '150,115,70', 30, 110, 0.12, 0.3, r);
  blotches(x, S, S, 30, '230,205,160', 20, 90, 0.1, 0.25, r);
  // marcas de vento
  x.globalAlpha = 0.07;
  for (let i = 0; i < 60; i++) {
    x.strokeStyle = r() > 0.5 ? '#6e5434' : '#fff3d6';
    x.lineWidth = 1 + r() * 2;
    const y = r() * S, xx = r() * S;
    x.beginPath(); x.moveTo(xx, y); x.quadraticCurveTo(xx + 40, y + (r() - 0.5) * 12, xx + 80 + r() * 60, y); x.stroke();
  }
  x.globalAlpha = 1;
  speckles(x, S, S, 900, ['#8a6c45', '#e8d4a8', '#9d8058', '#5d4a33'], 1, 3, r);
  grain(x, S, S, 26, r);
  return c;
}

function sandstone() {
  const S = 1024, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(23);
  x.fillStyle = '#b08d5e';
  x.fillRect(0, 0, S, S);
  const rowH = 128;
  for (let row = 0; row < S / rowH; row++) {
    let pos = r() * 240;
    const start = pos;
    while (pos < start + S) {
      let end = pos + 150 + r() * 170;
      if (end > start + S - 110) end = start + S;
      const col = shade(['#dcbf8c', '#d6b57f', '#e2c898', '#cfae7a'][Math.floor(r() * 4)], 0.95 + r() * 0.09);
      for (const ox of [0, -S]) pebble(x, pos + ox + 4, row * rowH + 4, end - pos - 8, rowH - 8, 26, col, 0.25, 0.2);
      pos = end;
    }
  }
  blotches(x, S, S, 34, '130,95,55', 40, 170, 0.05, 0.14, r);
  blotches(x, S, S, 20, '255,240,210', 40, 140, 0.05, 0.12, r);
  for (let i = 0; i < 12; i++) crack(x, r() * S, r() * S, 8 + r() * 12, r);
  speckles(x, S, S, 1100, ['#b8996a', '#f0dcb4', '#9a7c50'], 1, 2.5, r);
  grain(x, S, S, 14, r);
  return c;
}

function brick() {
  const S = 1024, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(37);
  x.fillStyle = '#c9b79c';
  x.fillRect(0, 0, S, S);
  const bw = 128, bh = 64;
  for (let row = 0; row < S / bh; row++) {
    const off = row % 2 ? bw / 2 : 0, ks = [];
    for (let col = 0; col < S / bw; col++) ks.push([['#b8603f', '#c97250', '#a9543a', '#bf6a49', '#d08560'][Math.floor(r() * 5)], 0.92 + r() * 0.14]);
    for (let col = -1; col < S / bw + 1; col++) {
      const [hex, k] = ks[(col + ks.length) % ks.length];
      pebble(x, col * bw + off + 4, row * bh + 4, bw - 8, bh - 8, 13, shade(hex, k), 0.2, 0.22);
    }
  }
  blotches(x, S, S, 26, '80,45,30', 50, 170, 0.05, 0.14, r);
  blotches(x, S, S, 16, '245,225,195', 40, 130, 0.05, 0.14, r);
  speckles(x, S, S, 900, ['#7d3f2a', '#dda07c', '#5e3222'], 1, 2.5, r);
  grain(x, S, S, 16, r);
  return c;
}

function plaster() {
  const S = 1024, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(51);
  x.fillStyle = '#e6d8bd';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 46, '196,168,128', 60, 240, 0.06, 0.18, r);
  blotches(x, S, S, 26, '255,250,236', 50, 190, 0.1, 0.26, r);
  // escorridos de chuva
  for (let i = 0; i < 26; i++) {
    const px = r() * S, py = r() * S, h = 90 + r() * 240, w = 6 + r() * 22, g = x.createLinearGradient(0, py, 0, py + h);
    g.addColorStop(0, 'rgba(140,112,76,0.13)');
    g.addColorStop(1, 'rgba(140,112,76,0)');
    x.fillStyle = g;
    for (const o of [0, -S]) x.fillRect(px, py + o, w, h);
  }
  // reboco caído em manchas irregulares, mostrando tijolo arredondado por baixo
  for (const [px, py, w, h] of [[250, 800, 92, 58], [735, 700, 60, 74]]) {
    const sd = r() * 1e6;
    x.save();
    blob(x, px, py, w + 9, h + 9, rng(sd));
    x.fillStyle = 'rgba(120,92,60,0.55)';
    x.fill();
    blob(x, px, py, w, h, rng(sd));
    x.clip();
    x.fillStyle = '#c2a883';
    x.fillRect(px - w * 1.3, py - h * 1.3, w * 2.6, h * 2.6);
    for (let row = -5; row < 6; row++) for (let col = -4; col < 5; col++) pebble(x, px + col * 58 + (row % 2 ? 29 : 0), py + row * 28, 53, 23, 6, shade('#bd6b49', 0.88 + r() * 0.22), 0.16, 0.2);
    x.restore();
  }
  for (let i = 0; i < 14; i++) crack(x, r() * S, r() * S, 6 + r() * 14, r, 'rgba(120,95,65,0.35)');
  grain(x, S, S, 11, r);
  return c;
}

function concrete() {
  const S = 512, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(67);
  x.fillStyle = '#b3aa9a';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 34, '110,100,86', 20, 110, 0.06, 0.16, r);
  blotches(x, S, S, 24, '226,220,206', 20, 90, 0.06, 0.16, r);
  for (let i = 0; i < 6; i++) crack(x, r() * S, r() * S, 8 + r() * 14, r, 'rgba(70,62,50,0.35)');
  speckles(x, S, S, 420, ['#7d7566', '#d6cfbf'], 1, 2.5, r);
  grain(x, S, S, 16, r);
  return c;
}

function tiles() {
  const S = 1024, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(79);
  x.fillStyle = '#9c835d';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 30, '120,95,62', 20, 80, 0.15, 0.3, r);
  // paralelepípedos gastos, em fiadas desencontradas
  const rowH = 128;
  for (let row = 0; row < 8; row++) {
    let pos = (row % 2) * 80 + r() * 30;
    const start = pos;
    while (pos < start + S) {
      let end = pos + 130 + r() * 80;
      if (end > start + S - 100) end = start + S;
      const col = shade(['#cbb18a', '#c2a67e', '#d3bb95', '#b99d76'][Math.floor(r() * 4)], 0.93 + r() * 0.12);
      for (const ox of [0, -S]) pebble(x, pos + ox + 6, row * rowH + 6, end - pos - 12, rowH - 12, 30, col, 0.16, 0.18);
      pos = end;
    }
  }
  blotches(x, S, S, 30, '110,82,50', 30, 130, 0.05, 0.14, r);
  speckles(x, S, S, 700, ['#8d744f', '#e8d3ac'], 1, 3, r);
  grain(x, S, S, 14, r);
  return c;
}

function stone() {
  const S = 512, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(91);
  x.fillStyle = '#8d816c';
  x.fillRect(0, 0, S, S);
  for (let row = 0; row < 4; row++) {
    for (let col = -1; col < 3; col++) pebble(x, col * 256 + (row % 2 ? 128 : 0) + 4, row * 128 + 4, 248, 120, 24, shade('#c3b69b', 0.92 + ((row * 7 + ((col + 2) % 2) * 5) % 4) * 0.045), 0.18, 0.2);
  }
  blotches(x, S, S, 24, '90,80,62', 20, 90, 0.06, 0.16, r);
  grain(x, S, S, 16, r);
  return c;
}

function planks() {
  const S = 512, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(103), n = 4;
  x.fillStyle = '#4f3218';
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) {
    const w = S / n, px = i * w;
    x.save();
    roundRect(x, px + 3, -20, w - 6, S + 40, 10);
    x.fillStyle = shade(['#c08a4e', '#b67f45', '#c99459', '#ad763d'][i], 0.95 + r() * 0.08);
    x.fill();
    x.clip();
    for (let k = 0; k < 13; k++) {
      x.strokeStyle = `rgba(90,52,20,${0.12 + r() * 0.2})`;
      x.lineWidth = 1 + r() * 2.2;
      const gx = px + 6 + r() * (w - 12), a = 3 + r() * 8, f = 1 + Math.floor(r() * 2), ph = r() * 6;
      x.beginPath();
      for (let y = 0; y <= S; y += 12) { const q = gx + Math.sin((y / S) * Math.PI * 2 * f + ph) * a; if (y) x.lineTo(q, y); else x.moveTo(q, y); }
      x.stroke();
    }
    for (let k = 0; k < 2; k++) {
      const kx = px + 20 + r() * (w - 40), ky = 30 + r() * (S - 60);
      for (let q = 4; q > 0; q--) { x.strokeStyle = 'rgba(84,46,16,0.4)'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(kx, ky, q * 3, q * 5, 0, 0, Math.PI * 2); x.stroke(); }
    }
    const g = x.createLinearGradient(px, 0, px + w, 0);
    g.addColorStop(0, 'rgba(255,235,200,0.16)'); g.addColorStop(0.3, 'rgba(255,235,200,0)'); g.addColorStop(1, 'rgba(50,26,8,0.22)');
    x.fillStyle = g;
    x.fillRect(px, 0, w, S);
    x.restore();
  }
  grain(x, S, S, 12, r);
  return c;
}

function burlap() {
  const S = 256, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(131);
  x.fillStyle = '#c9b48a';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 18, '140,115,74', 20, 70, 0.08, 0.2, r);
  for (let i = 0; i < S; i += 4) {
    x.fillStyle = i % 8 ? 'rgba(95,75,42,0.16)' : 'rgba(255,244,214,0.14)';
    x.fillRect(i, 0, 2, S);
    x.fillRect(0, i, S, 2);
  }
  grain(x, S, S, 16, r);
  return c;
}

function clay() {
  const S = 256, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(149);
  x.fillStyle = '#d2805a';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 26, '120,60,38', 16, 70, 0.08, 0.22, r);
  blotches(x, S, S, 18, '244,196,160', 12, 50, 0.08, 0.2, r);
  speckles(x, S, S, 260, ['#8f4c33', '#eab394', '#6f7a4a'], 1, 3, r);
  grain(x, S, S, 16, r);
  return c;
}

function stripes() {
  const S = 256, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(157);
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f3e7cf' : '#c8553d'; x.fillRect(i * 32, 0, 32, S); }
  blotches(x, S, S, 14, '120,90,60', 20, 80, 0.05, 0.12, r);
  grain(x, S, S, 12, r);
  return c;
}

// folha de palmeira (recorte por transparência)
export function frondCanvas() {
  const W = 512, H = 192, c = canvas(W, H), x = c.getContext('2d', KEEP), r = rng(163);
  x.lineCap = 'round';
  for (let i = 0; i < 92; i++) {
    const t = i / 92, px = 10 + t * 480, L = 88 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.8)) + 8;
    for (const s of [-1, 1]) {
      x.strokeStyle = shade(['#5f8a3a', '#6f9c45', '#4f7731', '#82a850'][Math.floor(r() * 4)], 0.9 + r() * 0.2);
      x.lineWidth = 5.5;
      x.beginPath(); x.moveTo(px, H / 2); x.quadraticCurveTo(px + 16, H / 2 + s * L * 0.55, px + 34 + r() * 10, H / 2 + s * L); x.stroke();
    }
  }
  x.strokeStyle = '#a58d52';
  x.lineWidth = 6;
  x.beginPath(); x.moveTo(0, H / 2); x.lineTo(W - 14, H / 2); x.stroke();
  return c;
}

// ---------- sprites / decais ----------

export function bulletHoleCanvas() {
  const S = 64, c = canvas(S), x = c.getContext('2d', KEEP);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(10,8,6,1)');
  g.addColorStop(0.18, 'rgba(15,12,10,0.95)');
  g.addColorStop(0.35, 'rgba(40,32,24,0.6)');
  g.addColorStop(1, 'rgba(40,32,24,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(20,15,10,0.6)';
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * Math.PI * 2, l = 10 + Math.random() * 16;
    x.beginPath(); x.moveTo(32, 32); x.lineTo(32 + Math.cos(a) * l, 32 + Math.sin(a) * l); x.stroke();
  }
  return c;
}

export function softCanvas(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.5)') {
  const S = 64, c = canvas(S), x = c.getContext('2d', KEEP);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(0.4, mid);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  return c;
}

export function smokeCanvas() {
  const S = 128, c = canvas(S), x = c.getContext('2d', KEEP), r = rng(7);
  for (let i = 0; i < 22; i++) {
    const px = 30 + r() * 68, py = 30 + r() * 68, rad = 18 + r() * 30;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(255,255,255,0.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
  }
  // borda suave
  const img = x.getImageData(0, 0, S, S);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const d = Math.hypot(i - 64, j - 64) / 64;
      const k = Math.max(0, 1 - d * d);
      img.data[(j * S + i) * 4 + 3] *= k;
    }
  }
  x.putImageData(img, 0, 0);
  return c;
}

export function flashCanvas() {
  const S = 128, c = canvas(S), x = c.getContext('2d', KEEP);
  x.translate(64, 64);
  for (let i = 0; i < 9; i++) {
    x.rotate((Math.PI * 2) / 9 + Math.random() * 0.2);
    const g = x.createLinearGradient(0, 0, 60, 0);
    g.addColorStop(0, 'rgba(255,240,190,1)');
    g.addColorStop(1, 'rgba(255,160,40,0)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(0, -6); x.lineTo(40 + Math.random() * 22, 0); x.lineTo(0, 6); x.fill();
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, 'rgba(255,255,230,1)');
  g.addColorStop(1, 'rgba(255,190,80,0)');
  x.fillStyle = g;
  x.fillRect(-64, -64, 128, 128);
  return c;
}

export function letterCanvas(letter) {
  const S = 512, c = canvas(S), x = c.getContext('2d', KEEP);
  x.clearRect(0, 0, S, S);
  x.strokeStyle = 'rgba(190,40,30,0.75)';
  x.lineWidth = 26;
  x.beginPath(); x.arc(256, 256, 200, 0, Math.PI * 2); x.stroke();
  x.fillStyle = 'rgba(200,45,32,0.8)';
  x.font = 'bold 300px Impact, "Arial Black", sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(letter, 256, 270);
  // respingos de tinta
  for (let i = 0; i < 160; i++) {
    const a = Math.random() * Math.PI * 2, d = 150 + Math.random() * 110;
    x.fillStyle = `rgba(200,45,32,${0.2 + Math.random() * 0.5})`;
    x.beginPath(); x.arc(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 1 + Math.random() * 3, 0, Math.PI * 2); x.fill();
  }
  // desgaste
  const img = x.getImageData(0, 0, S, S);
  for (let i = 3; i < img.data.length; i += 4) if (Math.random() < 0.25) img.data[i] *= 0.4;
  x.putImageData(img, 0, 0);
  return c;
}

export function signCanvas(text) {
  const W = 512, H = 160, c = canvas(W, H), x = c.getContext('2d', KEEP);
  x.fillStyle = '#1d2b25';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#e8e0cf';
  x.lineWidth = 8;
  x.strokeRect(10, 10, W - 20, H - 20);
  x.fillStyle = '#f2ead8';
  x.font = 'bold 92px "Arial Black", Impact, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, W / 2, H / 2 + 6);
  const r = rng(text.length * 13);
  grain(x, W, H, 30, r);
  return c;
}

export function createTextures(renderer) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mk = (cv, srgb = true) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return {
    sand: mk(sand()),
    wallA: mk(sandstone()),
    wallB: mk(brick()),
    wallM: mk(plaster()),
    concrete: mk(concrete()),
    tile: mk(tiles()),
    stone: mk(stone()),
    crate: mk(planks()),
    burlap: mk(burlap()),
    clay: mk(clay()),
    stripes: mk(stripes()),
    make: mk,
  };
}

// metros por repetição de cada material (UV em coordenadas de mundo)
export const TEX_SCALE = {
  sand: 5, wallA: 4, wallB: 3, wallM: 9, concrete: 3, tile: 4, stone: 2,
};
