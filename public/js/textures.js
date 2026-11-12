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
  const c = new THREE.Color(hex);
  return `rgb(${Math.min(255, c.r * 255 * k) | 0},${Math.min(255, c.g * 255 * k) | 0},${Math.min(255, c.b * 255 * k) | 0})`;
};

function sand() {
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = rng(11);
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
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = rng(23);
  x.fillStyle = '#8b7352';
  x.fillRect(0, 0, S, S);
  const rowH = 64;
  for (let row = 0; row < S / rowH; row++) {
    let pos = r() * 120;
    const start = pos;
    while (pos < start + S) {
      const w = 90 + r() * 90;
      const end = Math.min(pos + w, start + S);
      const base = 0.88 + r() * 0.2;
      const col = shade('#d4b788', base);
      const y = row * rowH;
      for (const ox of [0, -S]) {
        const bx = pos + ox;
        x.fillStyle = col;
        x.fillRect(bx + 2, y + 2, end - pos - 4, rowH - 4);
        // sombreado da pedra
        const g = x.createLinearGradient(0, y, 0, y + rowH);
        g.addColorStop(0, 'rgba(255,245,220,0.18)');
        g.addColorStop(1, 'rgba(60,40,20,0.18)');
        x.fillStyle = g;
        x.fillRect(bx + 2, y + 2, end - pos - 4, rowH - 4);
      }
      pos = end;
    }
  }
  blotches(x, S, S, 25, '120,90,55', 20, 80, 0.06, 0.18, r);
  for (let i = 0; i < 14; i++) crack(x, r() * S, r() * S, 6 + r() * 10, r);
  speckles(x, S, S, 500, ['#a88b60', '#e6cfa3', '#7a6040'], 1, 2.5, r);
  grain(x, S, S, 22, r);
  return c;
}

function brick() {
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = rng(37);
  x.fillStyle = '#9d907d';
  x.fillRect(0, 0, S, S);
  const bw = 64, bh = 24;
  for (let row = 0; row < S / bh + 1; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let col = -1; col < S / bw + 1; col++) {
      const bx = col * bw + off, by = row * bh;
      const k = 0.75 + r() * 0.35;
      const hue = r();
      const baseHex = hue < 0.15 ? '#7b3f2a' : hue < 0.3 ? '#a5583a' : '#93492f';
      x.fillStyle = shade(baseHex, k);
      x.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
      x.fillStyle = 'rgba(255,220,190,0.08)';
      x.fillRect(bx + 2, by + 2, bw - 4, 3);
    }
  }
  blotches(x, S, S, 20, '60,40,30', 30, 90, 0.08, 0.2, r);
  blotches(x, S, S, 10, '220,210,190', 20, 60, 0.05, 0.12, r);
  speckles(x, S, S, 400, ['#5b2e1e', '#c27a55', '#3e2418'], 1, 2.5, r);
  grain(x, S, S, 24, r);
  return c;
}

function plaster() {
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = rng(51);
  x.fillStyle = '#d6c9b1';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 40, '170,150,120', 30, 120, 0.08, 0.22, r);
  blotches(x, S, S, 20, '245,238,222', 20, 90, 0.1, 0.25, r);
  // reboco caído mostrando tijolo
  for (let i = 0; i < 4; i++) {
    const px = r() * S, py = r() * S, w = 40 + r() * 70, h = 24 + r() * 40;
    wrapDraw(S, S, px, py, Math.max(w, h), (cx, cy) => {
      x.fillStyle = '#9b5a3c';
      x.fillRect(cx, cy, w, h);
      x.strokeStyle = 'rgba(60,35,20,0.6)';
      x.lineWidth = 2;
      for (let yy = cy + 10; yy < cy + h; yy += 10) { x.beginPath(); x.moveTo(cx, yy); x.lineTo(cx + w, yy); x.stroke(); }
      x.strokeStyle = 'rgba(80,60,40,0.5)';
      x.strokeRect(cx, cy, w, h);
    });
  }
  for (let i = 0; i < 18; i++) crack(x, r() * S, r() * S, 5 + r() * 12, r, 'rgba(90,70,50,0.35)');
  grain(x, S, S, 16, r);
  return c;
}

function concrete() {
  const S = 256, c = canvas(S), x = c.getContext('2d'), r = rng(67);
  x.fillStyle = '#8f8b83';
  x.fillRect(0, 0, S, S);
  blotches(x, S, S, 30, '60,58,55', 10, 50, 0.08, 0.2, r);
  blotches(x, S, S, 20, '200,196,186', 10, 40, 0.06, 0.15, r);
  x.fillStyle = 'rgba(40,38,35,0.25)';
  for (let y = 0; y < S; y += 64) x.fillRect(0, y, S, 2);
  speckles(x, S, S, 300, ['#5a5751', '#b9b4aa', '#3d3b37'], 1, 2.5, r);
  grain(x, S, S, 28, r);
  return c;
}

function tiles() {
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = rng(79);
  x.fillStyle = '#6d6150';
  x.fillRect(0, 0, S, S);
  const t = 128;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const k = 0.85 + r() * 0.25;
      const base = r() < 0.5 ? '#b49d7c' : '#a99070';
      x.fillStyle = shade(base, k);
      x.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      const g = x.createLinearGradient(i * t, j * t, i * t + t, j * t + t);
      g.addColorStop(0, 'rgba(255,240,210,0.12)');
      g.addColorStop(1, 'rgba(50,35,20,0.15)');
      x.fillStyle = g;
      x.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
    }
  }
  blotches(x, S, S, 25, '90,70,45', 20, 70, 0.06, 0.16, r);
  for (let i = 0; i < 8; i++) crack(x, r() * S, r() * S, 4 + r() * 8, r);
  grain(x, S, S, 20, r);
  return c;
}

function stone() {
  const S = 256, c = canvas(S), x = c.getContext('2d'), r = rng(91);
  x.fillStyle = '#5d564b';
  x.fillRect(0, 0, S, S);
  const rowH = 64;
  for (let row = 0; row < 4; row++) {
    const off = row % 2 ? 64 : 0;
    for (let col = -1; col < 3; col++) {
      x.fillStyle = shade('#9a8f7c', 0.8 + r() * 0.3);
      x.fillRect(col * 128 + off + 3, row * rowH + 3, 122, rowH - 6);
    }
  }
  blotches(x, S, S, 20, '50,45,38', 10, 40, 0.08, 0.2, r);
  grain(x, S, S, 26, r);
  return c;
}

function crate() {
  const S = 256, c = canvas(S), x = c.getContext('2d'), r = rng(103);
  x.fillStyle = '#a3743f';
  x.fillRect(0, 0, S, S);
  // tábuas verticais
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const px = (i * S) / planks;
    x.fillStyle = shade('#a87842', 0.85 + r() * 0.25);
    x.fillRect(px + 1, 0, S / planks - 2, S);
    x.strokeStyle = 'rgba(70,40,15,0.35)';
    for (let k = 0; k < 7; k++) {
      x.lineWidth = 0.6 + r();
      x.beginPath();
      let gx = px + 4 + r() * (S / planks - 8);
      x.moveTo(gx, 0);
      for (let y = 0; y <= S; y += 16) { gx += (r() - 0.5) * 2.2; x.lineTo(gx, y); }
      x.stroke();
    }
    x.fillStyle = 'rgba(40,22,8,0.55)';
    x.fillRect(px, 0, 2, S);
  }
  // moldura + travessa diagonal
  const fr = 24;
  x.fillStyle = '#7a5229';
  x.fillRect(0, 0, S, fr); x.fillRect(0, S - fr, S, fr); x.fillRect(0, 0, fr, S); x.fillRect(S - fr, 0, fr, S);
  x.save();
  x.translate(S / 2, S / 2);
  x.rotate(-Math.PI / 4);
  x.fillRect(-S * 0.7, -fr / 2, S * 1.4, fr);
  x.restore();
  x.strokeStyle = 'rgba(30,16,5,0.6)';
  x.lineWidth = 2;
  x.strokeRect(fr, fr, S - fr * 2, S - fr * 2);
  x.strokeRect(1, 1, S - 2, S - 2);
  x.fillStyle = '#3a2a1a';
  for (const [px, py] of [[12, 12], [S - 12, 12], [12, S - 12], [S - 12, S - 12], [S / 2, 12], [S / 2, S - 12], [12, S / 2], [S - 12, S / 2]]) {
    x.beginPath(); x.arc(px, py, 3, 0, Math.PI * 2); x.fill();
  }
  x.fillStyle = 'rgba(20,20,20,0.55)';
  x.font = 'bold 22px monospace';
  x.textAlign = 'center';
  x.fillText('FRÁGIL', S / 2, S / 2 + 60);
  grain(x, S, S, 18, r);
  return c;
}

// ---------- sprites / decais ----------

export function bulletHoleCanvas() {
  const S = 64, c = canvas(S), x = c.getContext('2d');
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
  const S = 64, c = canvas(S), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(0.4, mid);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  return c;
}

export function smokeCanvas() {
  const S = 128, c = canvas(S), x = c.getContext('2d'), r = rng(7);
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
  const S = 128, c = canvas(S), x = c.getContext('2d');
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
  const S = 512, c = canvas(S), x = c.getContext('2d');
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
  const W = 512, H = 160, c = canvas(W, H), x = c.getContext('2d');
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
    crate: mk(crate()),
    make: mk,
  };
}

// metros por repetição de cada material (UV em coordenadas de mundo)
export const TEX_SCALE = {
  sand: 4, wallA: 4, wallB: 2, wallM: 4, concrete: 2, tile: 2, stone: 2,
};
