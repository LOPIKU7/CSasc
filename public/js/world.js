// Monta o cenário a partir da grade do mapa. A colisão continua sendo a das caixas em
// shared/map.js; aqui as paredes viram contornos com quinas redondas, cornija, telhas e arcos.
import * as THREE from 'three';
import { SITES, SIGNS, MAP_W, MAP_D, GRID, CELL, WALL_H, DOOR_H, WIN_LO, WIN_HI, HALF_H, cellAt, wallMat, siteAt } from '/shared/map.js';
import { TEX_SCALE, letterCanvas, signCanvas, frondCanvas } from './textures.js';
import { Kit, rbox, lathe, tube, post, smooth } from './shapes.js';

const ROUND = 0.2; // raio das quinas das paredes
const H = GRID.length, W = GRID[0].length;
const hash = (a, b = 0, c = 0) => { const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return n - Math.floor(n); };
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const isStep = (c) => c >= '1' && c <= '4';

function solidAt(cx, cz, y) {
  const c = cellAt(cx, cz);
  if (c === '#' || c === ' ') return y < WALL_H;
  if (c === 'd') return y > DOOR_H && y < WALL_H;
  if (c === 'w') return y < WIN_LO || (y > WIN_HI && y < WALL_H);
  if (c === 'h') return y < HALF_H;
  if (isStep(c)) return y < Number(c) * 0.5;
  return false;
}

const matOf = (cx, cz) => { const c = cellAt(cx, cz); return c === 'h' ? 'concrete' : isStep(c) ? 'stone' : wallMat(cx); };

// Malha simples com cor por vértice (sombra de contato)
class Mesh3 {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.idx = []; }

  v(x, y, z, nx, ny, nz, u, w, c = 1) {
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.uv.push(u, w);
    if (typeof c === 'number') this.col.push(c, c, c); else this.col.push(c[0], c[1], c[2]);
    return this.pos.length / 3 - 1;
  }

  // triângulo virado para o lado da normal do primeiro vértice
  tri(a, b, c) {
    const p = this.pos, A = a * 3, B = b * 3, C = c * 3;
    const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const d = (uy * vz - uz * vy) * this.nrm[A] + (uz * vx - ux * vz) * this.nrm[A + 1] + (ux * vy - uy * vx) * this.nrm[A + 2];
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }

  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// Contorno das células sólidas numa altura, em faixas: trechos retos e quinas redondas.
// Cada ponto guarda a normal para fora, a coordenada da textura e a sombra de canto.
function outline(y) {
  const from = new Map(), edges = [];
  const put = (x0, z0, x1, z1, cx, cz, ox, oz) => {
    const e = { x0, z0, x1, z1, dx: x1 - x0, dz: z1 - z0, cx, cz, ox, oz, mat: matOf(cx, cz), solid: cellAt(cx, cz), out: cellAt(ox, oz) };
    e.nx = e.dz; e.nz = -e.dx;
    edges.push(e);
    const k = `${x0},${z0}`;
    if (from.has(k)) from.get(k).push(e); else from.set(k, [e]);
  };
  for (let cz = 0; cz < H; cz++) {
    for (let cx = 0; cx < W; cx++) {
      if (!solidAt(cx, cz, y)) continue;
      if (!solidAt(cx, cz - 1, y)) put(cx, cz, cx + 1, cz, cx, cz, cx, cz - 1);
      if (!solidAt(cx + 1, cz, y)) put(cx + 1, cz, cx + 1, cz + 1, cx, cz, cx + 1, cz);
      if (!solidAt(cx, cz + 1, y)) put(cx + 1, cz + 1, cx, cz + 1, cx, cz, cx, cz + 1);
      if (!solidAt(cx - 1, cz, y)) put(cx, cz + 1, cx, cz, cx, cz, cx - 1, cz);
    }
  }
  const turn = (a, b) => a.dx * b.dz - a.dz * b.dx; // 1 = quina para fora, -1 = canto
  for (const e of edges) {
    const opts = from.get(`${e.x1},${e.z1}`);
    e.next = opts.length > 1 ? opts.find((o) => turn(e, o) > 0) : opts[0];
    e.next.prev = e;
  }
  const strips = [];
  for (const e of edges) {
    const a = turn(e.prev, e), b = turn(e, e.next);
    const t0 = a > 0 ? ROUND : 0, t1 = CELL - (b > 0 ? ROUND : 0);
    const ts = [t0];
    if (a < 0) ts.push(0.45);
    ts.push(CELL / 2);
    if (b < 0) ts.push(CELL - 0.45);
    ts.push(t1);
    const X = e.x0 * CELL, Z = e.z0 * CELL;
    const u = (t) => (e.dx ? X + e.dx * t : Z + e.dz * t);
    strips.push({
      ...e, corner: false, prevTurn: a, nextTurn: b,
      pts: ts.map((t) => ({ x: X + e.dx * t, z: Z + e.dz * t, nx: e.nx, nz: e.nz, u: u(t), ao: (a < 0 && t === 0) || (b < 0 && t === CELL) ? 0.74 : 1 })),
    });
    if (b > 0) {
      const n = e.next, cx = e.x1 * CELL - ROUND * (e.nx + n.nx), cz = e.z1 * CELL - ROUND * (e.nz + n.nz), pts = [];
      for (let i = 0; i <= 5; i++) {
        const f = (i / 5) * Math.PI / 2, nx = Math.cos(f) * e.nx + Math.sin(f) * n.nx, nz = Math.cos(f) * e.nz + Math.sin(f) * n.nz;
        pts.push({ x: cx + nx * ROUND, z: cz + nz * ROUND, nx, nz, u: u(t1) + (e.dx + e.dz) * f * ROUND, ao: 1 });
      }
      strips.push({ ...e, corner: true, pts });
    }
  }
  return strips;
}

// Passa um perfil [[para fora, altura], ...] (de baixo para cima) ao longo do contorno
function sweep(strips, profile, getMesh, opt = {}) {
  const { scale = 2, shade = () => 1, grow = null, flat = false, planar = false } = opt;
  const seg = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [o0, y0] = profile[i], [o1, y1] = profile[i + 1], l = Math.hypot(o1 - o0, y1 - y0) || 1;
    seg.push([(y1 - y0) / l, -(o1 - o0) / l, l]);
  }
  const nAt = (i, side) => { // normal no ponto i vista do segmento `side`
    if (flat) return seg[side];
    const a = seg[i - 1], b = seg[i];
    if (!a || !b || a[0] * b[0] + a[1] * b[1] < 0.45) return seg[side];
    const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z);
    return [x / l, z / l];
  };
  for (const s of strips) {
    const m = getMesh(s);
    if (!m) continue;
    const sc = typeof scale === 'function' ? scale(s) : scale;
    let run = 0;
    for (let i = 0; i < profile.length - 1; i++) {
      let pa = -1, pb = -1;
      const n0 = nAt(i, i), n1 = nAt(i + 1, i), l = seg[i][2];
      for (const p of s.pts) {
        const k = grow ? grow(p.x, p.z) : 1;
        const mk = (q, n, w) => {
          const x = p.x + p.nx * q[0] * k, z = p.z + p.nz * q[0] * k, y = q[1] * (grow ? k : 1);
          return m.v(x, y, z, p.nx * n[0], n[1], p.nz * n[0], (planar ? x : p.u) / sc, (planar ? z : w === null ? y : w) / sc, shade(y, p, s));
        };
        const steep = Math.abs(seg[i][0]) > 0.6;
        const a = mk(profile[i], n0, steep ? null : profile[0][1] + run), b = mk(profile[i + 1], n1, steep ? null : profile[0][1] + run + l);
        if (pa >= 0) m.quad(pa, a, b, pb);
        pa = a; pb = b;
      }
      run += l;
    }
  }
}

// Divide uma malha grande em blocos do mapa: o que está atrás do jogador nem é desenhado
function chunks(geo, size = 26) {
  const idx = geo.index.array, p = geo.attributes.position, by = new Map();
  if (idx.length < 9000) return [geo];
  for (let i = 0; i < idx.length; i += 3) {
    const k = `${Math.floor(p.getX(idx[i]) / size)},${Math.floor(p.getZ(idx[i]) / size)}`;
    const l = by.get(k);
    if (l) l.push(idx[i], idx[i + 1], idx[i + 2]); else by.set(k, [idx[i], idx[i + 1], idx[i + 2]]);
  }
  return [...by.values()].map((list) => {
    const g = new THREE.BufferGeometry(), map = new Map(), ni = list.map((v) => { let n = map.get(v); if (n === undefined) { n = map.size; map.set(v, n); } return n; });
    for (const [name, a] of Object.entries(geo.attributes)) {
      const out = new Float32Array(map.size * a.itemSize);
      for (const [v, n] of map) for (let j = 0; j < a.itemSize; j++) out[n * a.itemSize + j] = a.array[v * a.itemSize + j];
      g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
    }
    g.setIndex(ni);
    g.computeBoundingSphere();
    return g;
  });
}

export function buildWorld(scene, map, tex, quality) {
  const shadows = quality !== 'low', rich = quality !== 'low';
  const lam = (t, extra = {}) => new THREE.MeshLambertMaterial({ map: t || null, vertexColors: true, ...extra });
  const mats = {
    wallA: lam(tex.wallA), wallB: lam(tex.wallB), wallM: lam(tex.wallM), concrete: lam(tex.concrete), stone: lam(tex.stone),
    sand: lam(tex.sand), tile: lam(tex.tile), clay: lam(tex.clay), trim: lam(tex.concrete, { color: 0xfff3dd }),
  };
  const parts = {};
  const get = (k) => (parts[k] = parts[k] || new Mesh3());
  const S = (m) => TEX_SCALE[m] || 2;
  const foot = (y) => 0.6 + 0.4 * ease(y / 1.2); // paredes escurecem perto do chão

  // ---------- paredes ----------
  const cuts = [0, 0.5, 1.0, WIN_LO, HALF_H, 1.5, 2.0, WIN_HI, DOOR_H, 4.4, WALL_H];
  const layers = [];
  for (let i = 0; i < cuts.length - 1; i++) layers.push({ y0: cuts[i], y1: cuts[i + 1], strips: outline((cuts[i] + cuts[i + 1]) / 2) });
  for (const { y0, y1, strips } of layers) {
    // sob a cornija e sob a verga das portas a parede também pega sombra
    const shade = (y, p) => p.ao * foot(y) * (y > WALL_H - 0.1 ? 0.78 : 1);
    sweep(strips, y0 === 0 ? [[0, 0], [0, 0.22], [0, y1]] : [[0, y0], [0, y1]], (s) => get(s.mat), { scale: (s) => S(s.mat), shade });
  }
  const layerAt = (y) => layers.find((l) => y > l.y0 && y < l.y1).strips;

  // tampos e forros
  for (let cz = 0; cz < H; cz++) {
    for (let cx = 0; cx < W; cx++) {
      const c = cellAt(cx, cz), m = matOf(cx, cz), x = cx * CELL, z = cz * CELL;
      const face = (y, up, mat, sh) => {
        const g = get(mat), k = S(mat);
        const v = [[x, z], [x + CELL, z], [x + CELL, z + CELL], [x, z + CELL]].map(([a, b]) => g.v(a, y, b, 0, up, 0, a / k, b / k, sh));
        g.quad(...v);
      };
      if (c === '#' || c === 'd' || c === 'w') face(WALL_H, 1, 'concrete', 0.9);
      if (c === 'd') face(DOOR_H, -1, m, 0.72);
      if (c === 'w') { face(WIN_LO, 1, 'stone', 0.95); face(WIN_HI, -1, m, 0.72); }
      if (c === 'h') face(HALF_H, 1, 'concrete', 1);
      if (isStep(c)) face(Number(c) * 0.5, 1, 'stone', 1);
    }
  }

  // bordas abauladas: muretas, degraus e peitoris
  const nose = (y) => [[0, y - 0.13], [0.045, y - 0.12], [0.066, y - 0.085], [0.07, y - 0.045], [0.056, y - 0.012], [0.03, y + 0.004], [-0.06, y + 0.005]];
  const lip = (y, ok) => sweep(layerAt(y - 0.01).filter((s) => ok(s.solid)), nose(y), () => get('trim'), { scale: 2, shade: (yy, p) => p.ao * 0.98 });
  lip(HALF_H, (c) => c === 'h');
  lip(WIN_LO, (c) => c === 'w');
  for (let n = 1; n <= 4; n++) lip(n * 0.5, (c) => c === String(n));

  // rodapé e areia acumulada
  const base = layers[0].strips;
  const walls = base.filter((s) => s.solid === '#' || s.solid === 'w');
  sweep(walls, [[0.05, 0], [0.05, 0.4], [0.036, 0.45], [0, 0.47]], () => get('stone'), { scale: 2, shade: (y, p) => p.ao * (0.62 + y * 0.6) });
  const drift = (x, z) => 0.55 + 0.75 * (0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) * Math.cos(z * 0.8 - x * 0.23));
  sweep(base.filter((s) => s.out !== 'd'), [[0.75, 0.003], [0.5, 0.03], [0.3, 0.085], [0.14, 0.17], [0.045, 0.25]], () => get('sand'), { scale: S('sand'), planar: true, grow: drift, shade: (y, p) => p.ao * (0.92 - y * 0.35) });

  // cornija + telhado
  const crown = layerAt(5).filter((s) => s.solid !== 'h');
  const house = crown.filter((s) => s.mat !== 'wallB'), brickTop = crown.filter((s) => s.mat === 'wallB');
  sweep(house, [[0, 5.4], [0.05, 5.42], [0.062, 5.5], [0.09, 5.58], [0.15, 5.64], [0.21, 5.67], [0.215, 5.76], [0.12, 5.79], [0, 5.8]], () => get('trim'), { shade: (y, p) => p.ao * (0.8 + (y - 5.4) * 0.5) });
  sweep(house, [[0.27, 5.8], [-0.42, 6.12]], () => get('clay'), { scale: 1.2, shade: () => 0.5 });
  sweep(house, [[-0.4, 6.0], [-0.36, 6.17], [-0.42, 6.23], [-0.52, 6.21], [-0.56, 6.0]], () => get('clay'), { scale: 1.2 });
  sweep(brickTop, [[0, 5.62], [0.05, 5.64], [0.06, 5.72], [0.11, 5.78], [0.13, 5.88], [0.11, 5.98], [0.04, 6.06], [-0.1, 6.09], [-0.4, 6.09], [-0.42, 6.0]], () => get('trim'), { shade: (y, p) => p.ao * (0.84 + (y - 5.6) * 0.35) });

  // ---------- arcos nas passagens ----------
  const arch = (px, pz, ux, uz, ix, iz, mat) => { // canto do vão; u = para o meio do vão, i = para dentro
    const g = get(mat), k = S(mat), R = 0.85, in0 = ROUND, T = 0.6, n = 10, at = [];
    for (let i = 0; i <= n; i++) { const f = (i / n) * Math.PI / 2; at.push([R - R * Math.sin(f), R - R * Math.cos(f), Math.sin(f), Math.cos(f)]); }
    const P = (u, d, t) => [px + ux * u + ix * t, DOOR_H - d, pz + uz * u + iz * t];
    for (const [t, s] of [[in0, -1], [T, 1]]) {
      const v = (u, d) => { const q = P(u, d, t); return g.v(q[0], q[1], q[2], ix * s, 0, iz * s, (q[0] + q[2]) / k, q[1] / k, 0.86); };
      const c0 = v(0, 0);
      for (let i = 0; i < n; i++) g.tri(c0, v(at[i][0], at[i][1]), v(at[i + 1][0], at[i + 1][1]));
    }
    let a0 = -1, b0 = -1;
    for (const [u, d, su, cd] of at) {
      const q = P(u, d, in0), r = P(u, d, T);
      const a = g.v(q[0], q[1], q[2], ux * su, -cd, uz * su, in0 / k, (u + d) / k, 0.8), b = g.v(r[0], r[1], r[2], ux * su, -cd, uz * su, T / k, (u + d) / k, 0.7);
      if (a0 >= 0) g.quad(a0, a, b, b0);
      a0 = a; b0 = b;
    }
  };
  const kit = new Kit(), shade = new Kit(); // shade = só projeta sombra
  const wood = lam(tex.crate); wood.userData.tile = 1.5;
  const metal = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const sackMat = lam(tex.burlap); sackMat.userData.tile = 0.5;
  const plain = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const small = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); // miudezas, sem sombra
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd79a });
  for (let cz = 0; cz < H; cz++) {
    for (let cx = 0; cx < W; cx++) {
      if (cellAt(cx, cz) !== 'd') continue;
      for (const [nx, nz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        if (solidAt(cx + nx, cz + nz, DOOR_H + 0.5)) continue;
        for (const s of [-1, 1]) {
          const tx = nz ? s : 0, tz = nx ? s : 0; // ao longo do vão
          if (cellAt(cx + tx, cz + tz) !== '#') continue;
          const px = (cx + 0.5 + nx * 0.5 + tx * 0.5) * CELL, pz = (cz + 0.5 + nz * 0.5 + tz * 0.5) * CELL;
          arch(px, pz, -tx, -tz, -nx, -nz, wallMat(cx));
        }
      }
    }
  }
  // vigas redondas e lanternas nos trechos cobertos
  for (const b of map.boxes) {
    if (b.y0 !== DOOR_H) continue;
    const w = b.x1 - b.x0, d = b.z1 - b.z0, alongX = w >= d, len = alongX ? w : d, wide = alongX ? d : w;
    const n = Math.max(1, Math.round((len - 1.2) / 1.5));
    kit.tint = [0.62, 0.5, 0.4];
    for (let i = 0; i < n; i++) {
      const t = len * (i + 0.5) / n, x = alongX ? b.x0 + t : (b.x0 + b.x1) / 2, z = alongX ? (b.z0 + b.z1) / 2 : b.z0 + t;
      kit.add(post(0.1, -wide / 2, wide / 2, 0.1, 10), wood, x, DOOR_H - 0.04, z, alongX ? Math.PI / 2 : 0, 0, alongX ? 0 : Math.PI / 2);
    }
    const lx = (b.x0 + b.x1) / 2, lz = (b.z0 + b.z1) / 2;
    kit.tint = [0.16, 0.13, 0.1];
    kit.add(post(0.012, 0, 0.3, 0.012, 6), plain, lx, DOOR_H - 0.36, lz);
    kit.add(lathe([[0, 0.16], [0.05, 0.15], [0.12, 0.08], [0.13, 0.06], [0, 0.06]], 14), plain, lx, DOOR_H - 0.5, lz);
    kit.add(lathe([[0, -0.15], [0.07, -0.15], [0.09, -0.12], [0.075, -0.1], [0, -0.1]], 14), plain, lx, DOOR_H - 0.5, lz);
    kit.tint = [1, 1, 1];
    kit.add(new THREE.SphereGeometry(0.085, 14, 10), glowMat, lx, DOOR_H - 0.51, lz);
  }

  // ---------- caixotes, barris e sacos ----------
  const sacks = [];
  const looks = map.boxes.filter((b) => b.mat === 'crate');
  for (const b of looks) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, cz = (b.z0 + b.z1) / 2;
    const r = hash(cx, cz, b.y0);
    if (b.y0 === 0 && h === 1 && w > 1.8 && d > 1.8 && r < 0.62) {
      if (r < 0.32) { // quatro tambores
        b.look = 'barrel';
        for (let i = 0; i < 4; i++) {
          const x = cx + (i % 2 ? 0.475 : -0.475), z = cz + (i > 1 ? 0.475 : -0.475), c = hash(x, z);
          kit.tint = c < 0.35 ? [0.52, 0.2, 0.12] : c < 0.65 ? [0.16, 0.33, 0.42] : c < 0.85 ? [0.3, 0.38, 0.2] : [0.62, 0.46, 0.16];
          kit.add(lathe([[0, 0], [0.45, 0], [0.47, 0.02], [0.47, 0.05], [0.445, 0.07], [0.445, 0.31], [0.47, 0.34], [0.445, 0.37], [0.445, 0.63], [0.47, 0.66], [0.445, 0.69], [0.445, 0.93], [0.47, 0.95], [0.47, 0.985], [0.45, 1], [0.43, 0.985], [0.42, 0.955], [0, 0.955]], 24), metal, x, 0, z, 0, c * 6, 0);
          kit.tint = [0.15, 0.14, 0.13];
          kit.add(post(0.045, 0, 0.03, 0.04, 10), metal, x + Math.cos(c * 9) * 0.28, 0.955, z + Math.sin(c * 9) * 0.28);
        }
      } else { // sacos de areia empilhados
        b.look = 'sack';
        const rows = 5, rh = h / rows;
        for (let j = 0; j < rows; j++) {
          const inset = 0.13, top = j === rows - 1;
          for (const [ax, az, len, ry] of [[0, -1, w, 0], [0, 1, w, 0], [-1, 0, d, Math.PI / 2], [1, 0, d, Math.PI / 2]]) {
            const n = 3, off = (j % 2 ? 0.16 : -0.16);
            for (let i = 0; i < n; i++) {
              const t = ((i + 0.5) / n - 0.5) * (len - 0.3) + off * (1 - Math.abs(i - 1) * 0.6);
              sacks.push([cx + ax * (w / 2 - inset - 0.02) + (az ? t : 0), (j + 0.5) * rh, cz + az * (d / 2 - inset - 0.02) + (ax ? t : 0), ry + (hash(i, j, cx) - 0.5) * 0.14, len / n / 0.62, rh]);
            }
          }
          if (top) for (let i = 0; i < 9; i++) sacks.push([cx + (i % 3 - 1) * 0.5, (j + 0.5) * rh - 0.01, cz + (Math.floor(i / 3) - 1) * 0.42, (hash(i, cx, cz) - 0.5) * 0.3, 0.95, rh]);
        }
      }
      shade.add(new THREE.BoxGeometry(w - 0.35, h - 0.12, d - 0.35), plain, cx, cy - 0.06, cz);
      continue;
    }
    // caixote com ripas, moldura e travessa de verdade
    const T = Math.min(0.17, h * 0.15), k = 0.94 + r * 0.14, dark = [0.74 * k, 0.66 * k, 0.58 * k], th = 0.055;
    kit.tint = [k, k * 0.98, k * 0.94];
    kit.add(rbox(w - th, h - th, d - th, 0.03, 1), wood, cx, cy, cz);
    kit.tint = dark;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.add(rbox(T, h, T, 0.028, 1), wood, cx + sx * (w - T) / 2, cy, cz + sz * (d - T) / 2);
    const levels = h > 1.5 ? [-1, 0, 1] : [-1, 1];
    for (const s of levels) {
      const y = cy + s * (h - T) / 2;
      for (const q of [-1, 1]) {
        kit.add(rbox(w - T, T, T * 0.92, 0.026, 1), wood, cx, y, cz + q * (d - T * 0.94) / 2);
        kit.add(rbox(T * 0.92, T, d - T, 0.026, 1), wood, cx + q * (w - T * 0.94) / 2, y, cz);
      }
    }
    const cells = levels.length - 1, ph = h / cells, L = Math.hypot(w - T * 1.6, ph - T * 1.6);
    for (let c = 0; c < cells; c++) {
      const y = b.y0 + ph * (c + 0.5), a = Math.atan2(ph - T * 1.6, w - T * 1.6) * ((c + Math.round(r * 9)) % 2 ? 1 : -1);
      for (const q of [-1, 1]) {
        kit.add(rbox(L, T * 0.72, 0.05, 0.02, 1), wood, cx, y, cz + q * (d / 2 - 0.028), 0, 0, a);
        kit.add(rbox(0.05, T * 0.72, L, 0.02, 1), wood, cx + q * (w / 2 - 0.028), y, cz, a, 0, 0);
      }
    }
    kit.tint = [0.2, 0.18, 0.16];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) kit.add(new THREE.BoxGeometry(T * 1.1, T * 0.55, T * 1.1), small, cx + sx * (w - T) / 2, cy + sy * (h - T * 0.5) / 2, cz + sz * (d - T) / 2);
    shade.add(new THREE.BoxGeometry(w - 0.14, h - 0.07, d - 0.14), plain, cx, cy - 0.035, cz);
  }
  if (sacks.length) {
    const g = new THREE.SphereGeometry(1, 10, 8), p = g.attributes.position; // almofada: esfera "cheia"
    for (let i = 0; i < p.count; i++) {
      const f = (v, e) => Math.sign(v) * Math.abs(v) ** e;
      p.setXYZ(i, f(p.getX(i), 0.55) * 0.335, f(p.getY(i), 0.8) * 0.5, f(p.getZ(i), 0.6) * 0.2);
    }
    g.computeVertexNormals();
    const im = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ map: tex.burlap }), sacks.length);
    const o = new THREE.Object3D(), c = new THREE.Color();
    sacks.forEach(([x, y, z, ry, sx, rh], i) => {
      o.position.set(x, y, z); o.rotation.set(0, ry, (hash(i, 3) - 0.5) * 0.06); o.scale.set(sx, rh * 1.24, 1); o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      const k = (0.82 + hash(i, 7) * 0.24) * (0.72 + Math.min(1, y) * 0.3);
      im.setColorAt(i, c.setRGB(k, k * 0.98, k * 0.93));
    });
    im.receiveShadow = shadows;
    scene.add(im);
  }

  // ---------- fachadas: janelas, toldos, trepadeiras ----------
  const spots = crown.filter((s) => !s.corner && s.prevTurn === 0 && s.nextTurn === 0 && s.solid === '#' && s.out !== 'd' && s.out !== 'w');
  const place = (s, y, out = 0) => new THREE.Matrix4().makeBasis(new THREE.Vector3(-s.dx, 0, -s.dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(s.nx, 0, s.nz))
    .setPosition((s.x0 + s.dx / 2) * CELL + s.nx * out, y, (s.z0 + s.dz / 2) * CELL + s.nz * out);
  const nearSign = (s) => SIGNS.some((g) => Math.hypot(g.x - (s.x0 + s.dx / 2) * CELL, g.z - (s.z0 + s.dz / 2) * CELL) < 2.4);
  const free = (cx, cz) => '.dw'.includes(cellAt(cx, cz));
  if (rich) {
    const path = (w, h, r) => { const p = new THREE.Shape(); p.moveTo(-w / 2, 0); p.lineTo(w / 2, 0); p.lineTo(w / 2, h); p.absarc(0, h, r, 0, Math.PI, false); p.lineTo(-w / 2, 0); return p; };
    const ring = path(1.06, 1.0, 0.53); ring.holes.push(path(0.82, 1.0, 0.41));
    const frame = smooth(new THREE.ExtrudeGeometry(ring, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 12 }), 40);
    const pane = new THREE.ShapeGeometry(path(0.84, 1.0, 0.42), 12);
    const leaf = new Kit();
    leaf.add(rbox(0.44, 1.32, 0.045, 0.018, 1), small, 0, 0, 0);
    for (let i = 0; i < 9; i++) leaf.add(new THREE.BoxGeometry(0.34, 0.075, 0.022), small, 0, -0.52 + i * 0.13, 0.022, 0.5);
    const shutter = leaf.bake()[0].geo;
    const local = new THREE.Matrix4(), M = new THREE.Matrix4();
    const colors = [[0.12, 0.3, 0.36], [0.2, 0.34, 0.22], [0.42, 0.16, 0.1], [0.14, 0.22, 0.42]];
    let last = -9;
    spots.forEach((s, i) => {
      const r = hash(s.x0, s.z0, 5);
      if (r > 0.42 || i - last < 2 || nearSign(s)) return;
      last = i;
      const at = place(s, 3.45), put = (geo, mat, x, y, z, ry = 0) => kit.addM(geo, mat, M.multiplyMatrices(at, local.makeRotationY(ry).setPosition(x, y, z)));
      kit.tint = [0.05, 0.06, 0.08]; put(pane, small, 0, 0, 0.012);
      kit.tint = [0.82, 0.76, 0.64]; put(frame, small, 0, 0, -0.01);
      put(rbox(1.3, 0.09, 0.2, 0.035, 1), small, 0, -0.06, 0.06);
      kit.tint = [0.5, 0.42, 0.32]; put(new THREE.BoxGeometry(0.04, 1.36, 0.04), small, 0, 0.68, 0.03); put(new THREE.BoxGeometry(0.8, 0.04, 0.04), small, 0, 0.86, 0.03);
      kit.tint = colors[Math.floor(hash(s.z0, s.x0) * 4)];
      put(shutter, small, -0.76, 0.7, 0.07, 0.28 + r * 0.4); put(shutter, small, 0.76, 0.7, 0.07, -0.28 - r * 0.3);
    });

    // toldos de pano acima da cabeça, longe de onde dá para subir
    const cloth = lam(tex.stripes, { side: THREE.DoubleSide }), aw = get('awning');
    mats.awning = cloth;
    let n = 0;
    for (const s of base) {
      if (n >= 9) break;
      if (s.corner || s.solid !== '#' || s.prevTurn || s.nextTurn || hash(s.x0, s.z0, 11) > 0.09 || nearSign(s)) continue;
      if (!free(s.ox, s.oz) || s.out === 'd' || !free(s.ox + s.nx, s.oz + s.nz) || !free(s.ox + s.dx, s.oz + s.dz) || !free(s.ox - s.dx, s.oz - s.dz)) continue;
      n++;
      const at = place(s, 0), v = new THREE.Vector3(), nn = new THREE.Vector3(), cols = 18, rows = 7, wide = 2.5;
      const P = (i, j) => {
        const u = i / cols, f = j / rows, sag = Math.sin(u * Math.PI * 4) ** 2 * 0.035 * f;
        if (j === rows) { const q = P(i, rows - 1); return [q[0], q[1] - 0.12 - Math.abs(Math.sin(u * Math.PI * 9)) * 0.1, q[2] + 0.015]; }
        return [(u - 0.5) * wide, 3.2 - 0.52 * (f * f * 0.5 + f * 0.5) - sag, 0.03 + f * 1.25];
      };
      const id = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const q = P(i, j); v.set(...q).applyMatrix4(at); nn.set(0, j === rows ? 0.2 : 0.88, j === rows ? 0.98 : 0.47).transformDirection(at);
        id.push(aw.v(v.x, v.y, v.z, nn.x, nn.y, nn.z, (i / cols) * 1.25, j / rows, 1));
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i; aw.quad(id[a], id[a + 1], id[a + cols + 2], id[a + cols + 1]); }
      kit.tint = [0.25, 0.2, 0.15];
      const M2 = new THREE.Matrix4();
      for (const x of [-wide / 2 + 0.05, wide / 2 - 0.05]) kit.addM(tube([[x, 2.6, 0.02], [x, 2.66, 0.6], [x, 2.7, 1.1]], 0.018, 8, 6), plain, M2.copy(at));
      kit.addM(tube([[-wide / 2, 2.78, 1.08], [0, 2.77, 1.08], [wide / 2, 2.78, 1.08]], 0.02, 8, 6), plain, M2.copy(at));
    }

    // trepadeiras floridas caindo do alto
    const leaves = [];
    for (const s of spots) {
      const r = hash(s.x0, s.z0, 23);
      if (r > 0.1) continue;
      const mx = (s.x0 + s.dx / 2) * CELL, mz = (s.z0 + s.dz / 2) * CELL, drop = 0.9 + r * 14, pink = hash(s.z0, 9) < 0.6;
      for (let i = 0; i < 46; i++) {
        const t = (hash(i, s.x0, 1) - 0.5) * 2.3, f = hash(i, s.z0, 2) ** 1.4, dn = f * drop * (1 - Math.abs(t) * 0.55);
        leaves.push([mx + s.dx * t + s.nx * (0.1 + 0.16 * hash(i, 4)), 5.95 - dn, mz + s.dz * t + s.nz * (0.1 + 0.16 * hash(i, 4)), 0.09 + 0.12 * hash(i, 5) * (1 - f * 0.5), hash(i, s.x0 + s.z0, 6) < (pink ? 0.4 : 0.12)]);
      }
    }
    const lm = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), new THREE.MeshLambertMaterial(), Math.max(1, leaves.length));
    const o = new THREE.Object3D(), c = new THREE.Color();
    leaves.forEach(([x, y, z, r, flower], i) => {
      o.position.set(x, y, z); o.rotation.set(i, i * 2.1, i * 0.7); o.scale.set(r * 1.2, r * 0.75, r); o.updateMatrix();
      lm.setMatrixAt(i, o.matrix);
      const k = 0.7 + hash(i, 8) * 0.5;
      lm.setColorAt(i, flower ? c.setRGB(0.72 * k, 0.1 * k, 0.3 * k) : c.setRGB(0.13 * k, 0.27 * k, 0.07 * k));
    });
    lm.count = leaves.length;
    lm.receiveShadow = shadows;
    scene.add(lm);

    // telhas de barro, uma a uma
    const list = [];
    for (const s of house) {
      if (s.corner) { const p = s.pts[2]; list.push([p.x, p.z, p.nx, p.nz]); continue; }
      const count = Math.round(CELL / 0.25);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) * (CELL / count);
        list.push([s.x0 * CELL + s.dx * t, s.z0 * CELL + s.dz * t, s.nx, s.nz]);
      }
    }
    const tg = new THREE.CylinderGeometry(0.095, 0.125, 0.82, 7, 1, true, -Math.PI / 2, Math.PI);
    const tm = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ map: tex.clay, side: THREE.DoubleSide }), list.length);
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), mm = new THREE.Matrix4();
    list.forEach(([x, z, nx, nz], i) => {
      // eixo da telha desce para fora; barriga para cima
      Y.set(-nx * 0.905, 0.425, -nz * 0.905); Z.set(nx * 0.425, 0.905, nz * 0.425); X.crossVectors(Y, Z);
      mm.makeBasis(X, Y, Z).setPosition(x - nx * 0.04, 6.0 + (hash(i, 2) - 0.5) * 0.02, z - nz * 0.04);
      tm.setMatrixAt(i, mm);
      const k = 0.78 + hash(i, 1) * 0.34;
      tm.setColorAt(i, c.setRGB(k, k * (0.9 + hash(i, 3) * 0.12), k * 0.9));
    });
    tm.receiveShadow = shadows;
    scene.add(tm);

    // varais de bandeirinhas e lâmpadas
    const flags = get('flags');
    mats.flags = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const tones = [[0.75, 0.16, 0.1], [0.9, 0.62, 0.14], [0.12, 0.42, 0.44], [0.86, 0.8, 0.66], [0.2, 0.3, 0.58]];
    for (const [ax, az, bx, bz, y, sag] of [[26, 61, 46, 67, 5.3, 1.1], [26, 68, 46, 60, 5.2, 0.9], [28, 5, 44, 11, 5.3, 0.9], [28, 24, 40, 28, 5.3, 0.7], [2, 5, 16, 24, 5.4, 1.3], [58, 24, 70, 5, 5.4, 1.2], [26, 36, 40, 33, 5.2, 0.7]]) {
      const L = Math.hypot(bx - ax, bz - az), at = (t) => [ax + (bx - ax) * t, y - sag * 4 * t * (1 - t), az + (bz - az) * t], pts = [];
      for (let i = 0; i <= 10; i++) pts.push(at(i / 10));
      kit.tint = [0.2, 0.18, 0.15];
      kit.add(tube(pts, 0.011, 40, 5), plain);
      const n = Math.round(L / 0.42), dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let i = 1; i < n; i++) {
        const p = at(i / n), k = tones[(i + Math.round(ax)) % 5], w = 0.15, wob = (hash(i, ax) - 0.5) * 0.12;
        const e = [[-w, 0, 0], [w, 0, 0], [w * 0.5, -0.17, wob * 0.6], [0, -0.34, wob], [-w * 0.5, -0.17, wob * 0.6]]
          .map(([u, v, q]) => flags.v(p[0] + dx * u - dz * q, p[1] + v, p[2] + dz * u + dx * q, -dz, 0.25, dx, 0, 0, k));
        flags.quad(e[0], e[1], e[2], e[4]); flags.tri(e[4], e[2], e[3]);
      }
    }
  }

  // ---------- telhados ao longe: cúpulas, torre, caixas d'água, palmeiras, morros ----------
  const white = [0.86, 0.79, 0.66], roof = lam(tex.clay); roof.userData.tile = 1.2;
  const dome = (x, z, r, y = WALL_H) => {
    kit.tint = white;
    kit.add(lathe([[r * 1.08, 0], [r * 1.08, 0.25], [r * 1.0, 0.36], [r * 1.0, 1.5], [r * 1.1, 1.62], [r * 1.1, 1.8], [r * 0.98, 1.88]], 32), plain, x, y, z);
    const pr = [];
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI / 2; pr.push([Math.cos(a) * r * 0.98, 1.88 + Math.sin(a) * r * 1.05]); }
    kit.tint = [0.95, 0.9, 0.85];
    kit.add(lathe(pr, 32), roof, x, y, z);
    kit.tint = [0.6, 0.42, 0.14];
    kit.add(lathe([[0.1, 0], [0.16, 0.12], [0.1, 0.24], [0.04, 0.34], [0.09, 0.46], [0.04, 0.58], [0, 0.95]], 14), plain, x, y + 1.86 + r * 1.05, z);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; kit.tint = [0.12, 0.12, 0.14]; kit.add(rbox(0.42, 0.75, 0.12, 0.06, 2), plain, x + Math.cos(a) * r, y + 0.95, z + Math.sin(a) * r, 0, Math.PI / 2 - a, 0); }
  };
  dome(18, 45, 2.7);
  dome(57, 32, 1.9);
  const tower = (x, z) => {
    kit.tint = white;
    kit.add(lathe([[1.5, 0], [1.45, 0.4], [1.3, 0.6], [1.24, 5.4], [1.5, 5.7], [1.5, 5.95], [1.26, 6.0]], 28), plain, x, WALL_H, z);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; kit.add(post(0.13, 6, 8, 0.12, 12), plain, x + Math.cos(a) * 1.06, WALL_H, z + Math.sin(a) * 1.06); }
    kit.add(lathe([[0.9, 7.85], [1.4, 7.95], [1.44, 8.15], [1.2, 8.25]], 28), plain, x, WALL_H, z);
    kit.tint = [0.55, 0.4, 0.14];
    kit.add(lathe([[0.4, 6.75], [0.36, 6.85], [0.28, 7.15], [0.2, 7.4], [0, 7.46]], 18), plain, x, WALL_H, z);
    kit.tint = [0.95, 0.9, 0.85];
    kit.add(lathe([[1.22, 8.2], [1.16, 8.6], [0.9, 9.2], [0.5, 9.8], [0.12, 10.3], [0, 10.4]], 28), roof, x, WALL_H, z);
  };
  tower(53, 49);
  for (const [x, z] of [[45, 31], [13, 28], [30, 15], [58, 45]]) {
    kit.tint = [0.42, 0.52, 0.56];
    kit.add(lathe([[0, 0.7], [0.72, 0.7], [0.78, 0.78], [0.78, 1.1], [0.81, 1.14], [0.78, 1.18], [0.78, 1.75], [0.7, 1.86], [0.3, 2.02], [0.12, 2.06], [0, 2.06]], 24), plain, x, WALL_H, z);
    kit.tint = [0.24, 0.2, 0.17];
    for (let i = 0; i < 4; i++) kit.limb(plain, 0.05, 0.05, [x + (i % 2 ? 0.6 : -0.6), WALL_H, z + (i > 1 ? 0.6 : -0.6)], [x + (i % 2 ? 0.5 : -0.5), WALL_H + 0.75, z + (i > 1 ? 0.5 : -0.5)], 8);
  }
  const palms = [[14, 40, 4.2], [22, 52, 5.2], [49, 45, 4.4], [57, 53, 5], [-3, 18, 6], [-4, 52, 7], [76, 12, 6.4], [75, 46, 7], [20, 77, 6.5], [58, 77, 6.2], [36, -4, 6.6], [57, 28, 4.2], [13, 33, 4.6]];
  const fr = get('frond'), ft = tex.make(frondCanvas());
  ft.wrapS = ft.wrapT = THREE.ClampToEdgeWrapping;
  mats.frond = new THREE.MeshLambertMaterial({ map: ft, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.45 });
  for (const [x, z, h] of palms) {
    const lx = (hash(x, z) - 0.5) * 2.4, lz = (hash(z, x) - 0.5) * 2.4, y0 = WALL_H - 0.4, tx = x + lx, ty = y0 + h, tz = z + lz;
    kit.tint = [0.42, 0.33, 0.22];
    for (let i = 0; i < 9; i++) { // tronco em anéis
      const a = i / 9, b = (i + 1) / 9, q = (t) => [x + lx * t * t, y0 + h * t, z + lz * t * t];
      kit.limb(plain, 0.23 - a * 0.09, 0.19 - a * 0.08, q(a), q(b), 10);
    }
    kit.tint = [0.3, 0.17, 0.08];
    for (let i = 0; i < 5; i++) kit.add(new THREE.SphereGeometry(0.13, 10, 8), plain, tx + Math.cos(i * 1.26) * 0.2, ty - 0.12, tz + Math.sin(i * 1.26) * 0.2);
    const n = rich ? 15 : 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + hash(i, x) * 0.5, rise = 0.25 + (i % 3) * 0.42, L = 2.7 + hash(i, z) * 0.9, ca = Math.cos(a), sa = Math.sin(a), k = 0.72 + hash(i, h) * 0.4;
      let pr = null;
      for (let j = 0; j <= 7; j++) {
        const t = j / 7, d = L * (t - 0.12 * t * t), y = ty + rise * L * 0.42 * t * (1.25 - t) - 1.5 * t * t * t, wd = 0.62, fold = 0.2;
        const row = [-1, 0, 1].map((s) => fr.v(tx + ca * d - sa * s * wd, y - Math.abs(s) * fold, tz + sa * d + ca * s * wd, -sa * s * 0.35, 0.9, ca * s * 0.35, 0.01 + t * 0.98, (s + 1) / 2, k * (0.75 + t * 0.35)));
        if (pr) { fr.quad(pr[0], row[0], row[1], pr[1]); fr.quad(pr[1], row[1], row[2], pr[2]); }
        pr = row;
      }
    }
  }
  const hills = get('hills');
  mats.hills = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  for (const [R, top, c] of [[300, 44, [0.6, 0.66, 0.72]], [230, 25, [0.62, 0.58, 0.5]]]) {
    let pr = null;
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * Math.PI * 2, y = top * (0.42 + 0.24 * Math.sin(a * 5 + R) + 0.16 * Math.sin(a * 11 + 1) + 0.09 * Math.sin(a * 23) + 0.05 * Math.sin(a * 41));
      const x = MAP_W / 2 + Math.cos(a) * R, z = MAP_D / 2 + Math.sin(a) * R;
      const row = [hills.v(x, -4, z, -Math.cos(a), 0, -Math.sin(a), 0, 0, c.map((v) => v * 1.12)), hills.v(x, y, z, -Math.cos(a), 0, -Math.sin(a), 0, 0, c)];
      if (pr) hills.quad(pr[0], row[0], row[1], pr[1]);
      pr = row;
    }
  }

  // ---------- chão ----------
  const wallsNear = (x, z) => { // distância até o sólido mais próximo
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = cellAt(cx + i, cz + j);
      if (c === '.' || c === 'd') continue;
      const x0 = (cx + i) * CELL, z0 = (cz + j) * CELL, soft = 'cCx'.includes(c) ? 0.12 : 0;
      best = Math.min(best, soft + Math.hypot(Math.max(x0 - x, 0, x - x0 - CELL), Math.max(z0 - z, 0, z - z0 - CELL)));
    }
    return best;
  };
  const N = 4;
  for (let cz = 0; cz < H; cz++) {
    for (let cx = 0; cx < W; cx++) {
      const c = cellAt(cx, cz);
      if (c === '#' || c === 'w' || c === 'h' || isStep(c)) continue;
      const m = siteAt(cx * CELL + 1, cz * CELL + 1) ? 'tile' : c === 'd' ? 'concrete' : 'sand', g = get('floor_' + m), k = S(m), id = [];
      mats['floor_' + m] = mats[m];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const x = (cx + i / N) * CELL, z = (cz + j / N) * CELL;
        const patch = 1 + 0.07 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2.1) * Math.cos(z * 0.27 + 1.3);
        const lit = (0.62 + 0.38 * ease(wallsNear(x, z) / 1.1)) * patch * (c === 'd' ? 0.86 : 1);
        id.push(g.v(x, 0, z, 0, 1, 0, x / k, -z / k, [lit, lit * 0.995, lit * 0.98]));
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; g.quad(id[a], id[a + 1], id[a + N + 2], id[a + N + 1]); }
    }
  }

  // ---------- malhas finais ----------
  const meshes = [];
  const push = (geo, mat, cast) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = shadows && !mat.isMeshBasicMaterial;
    mesh.castShadow = shadows && cast;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  const casts = new Set(['wallA', 'wallB', 'wallM', 'concrete', 'stone', 'awning', 'frond']);
  for (const [key, m] of Object.entries(parts)) if (m.idx.length) push(m.geometry(), mats[key], casts.has(key));
  for (const { geo, mat } of kit.bake()) for (const g of chunks(geo)) push(g, mat, mat === metal || mat === roof || mat === plain);
  if (shadows) {
    const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (const { geo } of shade.bake()) push(geo, hidden, true);
  }

  // Letras dos bombsites no chão
  for (const s of SITES) {
    const t = tex.make(letterCanvas(s.name));
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6),
      new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set((s.x0 + s.x1) / 2, 0.02, (s.z0 + s.z1) / 2 + 2);
    m.receiveShadow = shadows;
    scene.add(m);
  }

  // Placas de direção
  const board = new THREE.MeshLambertMaterial({ color: 0x5a3b20 });
  for (const sg of SIGNS) {
    const t = tex.make(signCanvas(sg.text));
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const w = sg.text.length > 3 ? 2.4 : 1.8, h = w * (160 / 512), g = new THREE.Group();
    const back = new THREE.Mesh(rbox(w + 0.12, h + 0.12, 0.07, 0.03), board);
    back.position.z = 0.035;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t }));
    m.position.z = 0.0725;
    g.add(back, m);
    g.position.set(sg.x, sg.y, sg.z);
    g.rotation.y = sg.ry;
    back.receiveShadow = m.receiveShadow = shadows;
    scene.add(g);
  }

  // Céu com nuvens
  const skyGeo = new THREE.SphereGeometry(500, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3b7fcb) },
      mid: { value: new THREE.Color(0xb4d6ee) },
      bottom: { value: new THREE.Color(0xe9d6b3) },
      sunDir: { value: new THREE.Vector3(-0.45, 0.75, -0.48).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sunDir;
      varying vec3 vDir;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(mid, top, pow(clamp(h, 0.0, 1.0), 0.6)) : mix(mid, bottom, clamp(-h * 4.0, 0.0, 1.0));
        float s = max(dot(d, sunDir), 0.0);
        if (h > 0.02) {
          vec2 uv = d.xz / (h + 0.16) * 1.35;
          float c = smoothstep(0.5, 0.78, fbm(uv + 3.0)), lit = smoothstep(0.45, 0.85, fbm(uv + 3.0 + sunDir.xz * 0.18));
          col = mix(col, mix(vec3(1.0, 0.985, 0.95), vec3(0.76, 0.81, 0.88), lit), c * 0.86 * smoothstep(0.02, 0.2, h));
        }
        col += vec3(1.0, 0.9, 0.7) * (pow(s, 900.0) * 3.0 + pow(s, 14.0) * 0.2);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = 1; // depois do cenário: só pinta onde o céu aparece mesmo
  sky.frustumCulled = false;
  scene.add(sky);

  scene.fog = new THREE.Fog(0xd3dbdc, 70, 330);

  // Luzes
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0xb08a5e, 1.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffedcc, 2.7);
  const cx = MAP_W / 2, cz = MAP_D / 2;
  const sd = skyMat.uniforms.sunDir.value;
  sun.position.set(cx + sd.x * 120, sd.y * 120, cz + sd.z * 120);
  sun.target.position.set(cx, 0, cz);
  scene.add(sun.target);
  if (shadows) {
    sun.castShadow = true;
    const size = quality === 'high' ? 4096 : 2048;
    sun.shadow.mapSize.set(size, size);
    const s = 56;
    sun.shadow.camera.left = -s; sun.shadow.camera.right = s; sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
    sun.shadow.camera.near = 10; sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
  }
  scene.add(sun);

  return { meshes, sun, sky };
}
