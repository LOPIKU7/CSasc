// Armas e equipamentos modelados por silhueta. Origem no punho, cano para -Z.
// Cada arma tem partes móveis: corpo, carregador (mag) e ferrolho/telha (slide).
import * as THREE from 'three';
import { Kit, rbox, ext, rod, post, tube, turned, lathe } from './shapes.js';

const std = (color, rough, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: true });

export const MAT = {
  dark: std(0x34373d, 0.42, 0.75),
  mid: std(0x565a62, 0.4, 0.8),
  light: std(0xb4b8bf, 0.28, 0.9),
  poly: std(0x24252a, 0.72),
  polySoft: std(0x3a3b41, 0.85),
  wood: std(0x7d4520, 0.5),
  woodLight: std(0xa5682f, 0.5),
  olive: std(0x59663c, 0.7),
  tan: std(0xb79c6c, 0.75),
  green: std(0x44583d, 0.6),
  skin: std(0xb07a55, 0.8),
  glove: std(0x4a4138, 0.9),
  nade: std(0x4f6130, 0.6),
  flashNade: std(0x8b99a8, 0.4, 0.5),
  smokeNade: std(0x6f7560, 0.6, 0.2),
  red: std(0xb3261e, 0.5),
  brass: std(0xc79a45, 0.35, 0.85),
  screen: new THREE.MeshBasicMaterial({ color: 0x5dff7a }),
  dot: new THREE.MeshBasicMaterial({ color: 0xff3a2a }),
  bead: new THREE.MeshBasicMaterial({ color: 0x6dff5a }),
  white: new THREE.MeshBasicMaterial({ color: 0xf2f2e6 }),
  lens: std(0x1b3a52, 0.08, 0.6),
};

const M = MAT;

function guard(k, a, y, mat = M.dark) {
  k.add(tube([[0, y, -a - 0.075], [0, y - 0.022, -a - 0.077], [0, y - 0.036, -a - 0.062], [0, y - 0.038, -a - 0.03], [0, y - 0.028, -a - 0.004], [0, y - 0.002, -a + 0.014]], 0.0032, 16), mat);
  k.add(tube([[0, y + 0.004, -a - 0.04], [0, y - 0.012, -a - 0.034], [0, y - 0.024, -a - 0.04]], 0.0032, 8), M.mid);
}

const GRIP = [[0.026, 0.004], [-0.04, 0.006, 0.01], [-0.05, -0.02, 0.02], [-0.08, -0.104, 0.012], [-0.038, -0.114, 0.012], [-0.016, -0.06, 0.02], [0.004, -0.026, 0.015]];

// Carregador curvo: desce de (a0, y0) dobrando para a frente
function curved(a0, y0, len, half, bend, tilt = 0.1, n = 7) {
  const front = [], back = [];
  let a = a0, y = y0;
  for (let i = 0; i <= n; i++) {
    const t = tilt + bend * (i / n), dx = Math.sin(t), dy = -Math.cos(t);
    front.push([+(a - dy * half).toFixed(4), +(y + dx * half).toFixed(4), i === n ? 0.006 : 0.002]);
    back.push([+(a + dy * half).toFixed(4), +(y - dx * half).toFixed(4), i === n ? 0.006 : 0.002]);
    a += dx * (len / n); y += dy * (len / n);
  }
  return [...front, ...back.reverse()];
}

// Alça de mira em U: dois ressaltos com a fresta no meio, topo na altura `top`
function notch(k, a, base, top, gap = 0.0065) {
  k.add(rbox(gap * 2 + 0.012, 0.006, 0.011, 0.002), M.poly, 0, base, -a);
  for (const s of [-1, 1]) {
    k.add(rbox(0.0055, top - base + 0.003, 0.009, 0.0015), M.poly, s * (gap * 0.5 + 0.00325), (top + base) / 2 - 0.0015, -a);
    k.add(new THREE.SphereGeometry(0.0011, 8, 6), M.white, s * (gap * 0.5 + 0.00325), top - 0.004, -a + 0.0043);
  }
}

// Massa de mira: lâmina fina com um ponto colorido na ponta, topo na altura `top`
function blade(k, a, base, top, w = 0.0038) {
  k.add(rbox(w, top - base, 0.006, 0.0012), M.poly, 0, (top + base) / 2, -a);
  k.add(new THREE.SphereGeometry(w * 0.62, 12, 10), M.bead, 0, top - w * 0.5, -a + 0.0026);
}

// Caixa da culatra aberta no alto à direita, por onde a cápsula sai e se vê a próxima bala
function receiver(k, r, wall, y, a0, p0, p1, a1) {
  k.add(rod(r, a0, p0), M.dark, 0, y, 0);
  k.add(rod(r, p1, a1), M.dark, 0, y, 0);
  const from = 1.75, len = Math.PI * 2 - 2.1, ri = r - wall, L = [p0 - 0.004, p1 + 0.004];
  const shell = new THREE.LatheGeometry([[ri, L[1]], [ri, L[0]], [r, L[0]], [r, L[1]]].map(([x, h]) => new THREE.Vector2(x, h)), 20, from, len).rotateX(-Math.PI / 2);
  k.add(shell, M.dark, 0, y, 0);
  for (const f of [from, from + len]) k.add(rod(wall * 0.62, L[0], L[1], wall * 0.62, 8), M.mid, Math.sin(f) * (r - wall / 2), y + Math.cos(f) * (r - wall / 2), 0);
}

// Ferrolho: cilindro que corre dentro da culatra, com a alavanca atrás. Devolve os dados da animação.
function bolt(sl, rd, mat, r, y, front, back, arm, knob) {
  sl.add(rod(r, back + 0.014, front), mat, 0, y, 0);
  sl.add(rod(r * 1.18, back, back + 0.022), M.dark, 0, y, 0);
  const z = -back - 0.011, ball = [arm, y - arm * 0.52, z + 0.006];
  sl.limb(mat, r * 0.42, r * 0.4, [r * 0.6, y - 0.002, z], ball);
  sl.add(new THREE.SphereGeometry(knob, 16, 12), M.poly, ...ball);
  // próxima bala, escondida pelo ferrolho fechado
  rd.add(rod(r * 0.4, front - 0.062, front - 0.02), M.brass, 0, y - r * 0.42, 0);
  rd.add(rod(r * 0.34, front - 0.022, front - 0.003, r * 0.12), M.red, 0, y - r * 0.42, 0);
  return { y, pull: 0.068, ball, port: [r, y + r * 0.8, -(front - 0.035)], shell: r };
}

function scope(k, a0, a1, y, r) {
  const L = a1 - a0;
  k.add(turned([[0, a0], [r * 1.12, a0], [r * 1.3, a0 + 0.008], [r * 1.3, a0 + 0.04], [r, a0 + 0.07], [r, a0 + L * 0.42], [r, a0 + L * 0.68], [r * 1.45, a0 + L * 0.84], [r * 1.5, a1 - 0.008], [r * 1.36, a1], [r * 1.3, a1 - 0.012], [0, a1 - 0.012]], 22), M.poly, 0, y, 0);
  k.add(turned([[0, a0 - 0.0005], [r * 1.02, a0 - 0.001], [r * 1.02, a0 + 0.004]], 18), M.lens, 0, y, 0);
  k.add(turned([[r * 1.28, a1 - 0.012], [r * 1.0, a1 - 0.007], [0, a1 - 0.004]], 18), M.lens, 0, y, 0);
  const mid = a0 + L * 0.5;
  k.add(post(r * 0.6, 0, r * 1.5), M.poly, 0, y + r * 0.4, -mid);
  k.add(post(r * 0.55, 0, r * 1.4), M.poly, r * 0.4, y, -mid, 0, 0, -Math.PI / 2);
  for (const a of [a0 + L * 0.3, a0 + L * 0.64]) {
    k.add(rod(r * 1.18, a - 0.012, a + 0.012), M.dark, 0, y, 0);
    k.add(rbox(0.016, 0.034, 0.022, 0.004), M.dark, 0, y - r - 0.012, -a);
  }
}

// f(corpo, carregador, telha) → { muzzle, hold: [x, y, z] da mão esquerda, mag: [x,y,z],
//   sight: [altura da linha de mira, distância do punho ao olho ao mirar, campo de visão da arma?] }
const BUILD = {
  vespa(k, mag, sl) {
    sl.add(ext([[-0.05, 0.02, 0.003], [-0.052, 0.053, 0.01], [0.142, 0.053, 0.012], [0.15, 0.022, 0.004]], 0.029, 0.006), M.dark);
    for (let i = 0; i < 6; i++) sl.add(rbox(0.0302, 0.022, 0.0032, 0.001, 1), M.poly, 0, 0.037, 0.04 - i * 0.0065, 0.15);
    sl.add(rbox(0.0305, 0.012, 0.034, 0.003), M.mid, 0.0004, 0.044, -0.05);
    notch(sl, -0.04, 0.053, 0.062);
    blade(sl, 0.132, 0.05, 0.062);
    k.add(rod(0.0072, 0.12, 0.158), M.mid, 0, 0.038, 0);
    k.add(ext([[-0.048, 0.022, 0.004], [0.138, 0.022, 0.006], [0.138, 0.004, 0.008], [0.02, -0.002], [-0.046, 0.0]], 0.026, 0.006), M.polySoft);
    k.add(ext(GRIP, 0.031, 0.011), M.polySoft);
    guard(k, 0.0, 0.002, M.polySoft);
    mag.add(rbox(0.021, 0.084, 0.026, 0.006), M.mid, 0, -0.06, 0.036, -0.32);
    mag.add(rbox(0.029, 0.011, 0.047, 0.004), M.poly, 0, -0.1105, 0.06, -0.24);
    return { sight: [0.0605, 0.4], muzzle: [0, 0.036, -0.155], hold: [0, 0, 0], mag: [0, -0.12, 0.055] };
  },
  cascavel(k, mag, sl) {
    sl.add(ext([[-0.056, 0.016, 0.004], [-0.058, 0.062, 0.012], [0.18, 0.066, 0.01], [0.2, 0.05, 0.012], [0.198, 0.018, 0.006]], 0.036, 0.009), M.light);
    sl.add(ext([[-0.045, 0.054, 0.003], [-0.045, 0.073, 0.003], [0.178, 0.073, 0.004], [0.186, 0.054, 0.003]], 0.014, 0.002), M.mid);
    for (let i = 0; i < 6; i++) sl.add(rbox(0.0372, 0.026, 0.004, 0.001, 1), M.mid, 0, 0.038, 0.044 - i * 0.008, 0.2);
    notch(sl, -0.036, 0.074, 0.084);
    blade(sl, 0.166, 0.07, 0.084, 0.0042);
    k.add(rod(0.0115, 0.15, 0.206), M.dark, 0, 0.045, 0);
    k.add(ext([[-0.052, 0.018, 0.004], [0.17, 0.018, 0.01], [0.16, -0.004, 0.012], [0.02, -0.006], [-0.05, 0.0]], 0.031, 0.008), M.light);
    k.add(ext(GRIP, 0.026, 0.008), M.light);
    k.add(ext([[0.012, -0.004, 0.008], [-0.036, -0.004, 0.01], [-0.07, -0.098, 0.014], [-0.036, -0.104, 0.014], [-0.012, -0.05, 0.02]], 0.038, 0.013), M.wood);
    guard(k, 0.0, 0.0, M.light);
    mag.add(rbox(0.02, 0.084, 0.026, 0.006), M.mid, 0, -0.06, 0.036, -0.32);
    mag.add(rbox(0.031, 0.011, 0.047, 0.004), M.dark, 0, -0.1105, 0.06, -0.24);
    return { sight: [0.0822, 0.42], muzzle: [0, 0.045, -0.205], hold: [0, 0, 0], mag: [0, -0.12, 0.055] };
  },
  marimbondo(k, mag, sl) {
    k.add(ext([[-0.12, -0.012, 0.02], [-0.125, 0.05, 0.02], [0.17, 0.056, 0.02], [0.2, 0.04, 0.02], [0.2, -0.004, 0.02], [0.09, -0.02, 0.02]], 0.044, 0.014), M.poly);
    k.add(rod(0.02, -0.12, 0.2), M.dark, 0, 0.038, 0);
    k.add(ext([[0.15, -0.016, 0.02], [0.15, 0.036, 0.02], [0.29, 0.034, 0.02], [0.3, 0.004, 0.02], [0.26, -0.018, 0.03]], 0.054, 0.019), M.polySoft);
    for (let i = 0; i < 4; i++) k.add(rbox(0.056, 0.005, 0.018, 0.002, 1), M.poly, 0, 0.004, -0.19 - i * 0.026);
    k.add(rod(0.0095, 0.28, 0.372), M.dark, 0, 0.03, 0);
    k.add(rod(0.014, 0.345, 0.38), M.mid, 0, 0.03, 0);
    k.add(ext([[0.258, 0.026, 0.003], [0.268, 0.066, 0.004], [0.284, 0.066, 0.004], [0.296, 0.026, 0.003]], 0.013, 0.003), M.dark);
    k.add(new THREE.TorusGeometry(0.0135, 0.0026, 8, 24), M.dark, 0, 0.0785, -0.276);
    blade(k, 0.276, 0.062, 0.0785, 0.003);
    k.add(rbox(0.022, 0.016, 0.02, 0.004), M.dark, 0, 0.06, 0.085);
    k.add(new THREE.TorusGeometry(0.0085, 0.0024, 8, 24), M.dark, 0, 0.0785, 0.085);
    for (const x of [-0.016, 0.016]) k.add(rod(0.0055, -0.29, -0.1), M.mid, x, 0.03, 0);
    k.add(ext([[-0.285, 0.05, 0.014], [-0.31, 0.046, 0.014], [-0.312, -0.075, 0.016], [-0.288, -0.07, 0.016]], 0.042, 0.011), M.polySoft);
    k.add(ext(GRIP, 0.033, 0.012), M.polySoft, 0, -0.012, 0.022);
    guard(k, -0.022, -0.014, M.poly);
    sl.add(rod(0.0055, -0.014, 0.014), M.mid, 0.026, 0.052, -0.14, 0, Math.PI / 2);
    mag.add(ext(curved(0.13, -0.004, 0.18, 0.021, 0.5), 0.028, 0.007), M.dark);
    for (let i = 0; i < 3; i++) mag.add(rbox(0.0295, 0.003, 0.034, 0.001, 1), M.mid, 0, -0.06 - i * 0.032, -0.144 - i * 0.012, 0.2 + i * 0.12);
    return { sight: [0.0778, 0.3], muzzle: [0, 0.03, -0.38], hold: [0, -0.012, -0.225], mag: [0, -0.12, -0.16] };
  },
  trovao(k, mag, sl) {
    k.add(rod(0.0145, 0.06, 0.605), M.dark, 0, 0.042, 0);
    k.add(rod(0.0128, 0.08, 0.5), M.mid, 0, 0.008, 0);
    k.add(rod(0.0155, 0.48, 0.505), M.dark, 0, 0.008, 0);
    k.add(rbox(0.02, 0.052, 0.018, 0.005), M.dark, 0, 0.026, -0.46);
    blade(k, 0.588, 0.052, 0.076, 0.0055);
    k.add(rbox(0.02, 0.02, 0.018, 0.004), M.dark, 0, 0.058, -0.05);
    k.add(new THREE.TorusGeometry(0.0105, 0.0026, 8, 24), M.dark, 0, 0.076, -0.05);
    k.add(ext([[-0.1, -0.03, 0.014], [-0.11, 0.046, 0.03], [0.09, 0.062, 0.016], [0.12, 0.05, 0.012], [0.12, -0.02, 0.014]], 0.046, 0.013), M.dark);
    k.add(rbox(0.048, 0.022, 0.07, 0.006), M.light, 0.0006, 0.026, -0.03);
    sl.add(ext([[0.2, -0.018, 0.02], [0.2, 0.026, 0.016], [0.39, 0.026, 0.016], [0.4, -0.012, 0.02]], 0.052, 0.018), M.woodLight);
    for (let i = 0; i < 7; i++) sl.add(ext([[0.222 + i * 0.022, -0.0195, 0.004], [0.222 + i * 0.022, 0.012, 0.004], [0.228 + i * 0.022, 0.012, 0.002], [0.228 + i * 0.022, -0.0195, 0.002]], 0.0535, 0.002, 0.002), M.wood);
    k.add(ext([[-0.085, 0.04, 0.012], [-0.13, 0.03, 0.03], [-0.24, 0.024, 0.04], [-0.42, 0.008, 0.02], [-0.432, -0.118, 0.022], [-0.3, -0.085, 0.05], [-0.175, -0.066, 0.05], [-0.1, -0.095, 0.03], [-0.062, -0.08, 0.02], [-0.045, -0.024, 0.02]], 0.042, 0.017), M.wood);
    k.add(ext([[-0.418, 0.008, 0.01], [-0.44, 0.007, 0.01], [-0.452, -0.119, 0.012], [-0.43, -0.119, 0.01]], 0.043, 0.012), M.poly);
    guard(k, -0.02, -0.022, M.dark);
    return { sight: [0.0745, 0.24], muzzle: [0, 0.04, -0.6], hold: [0, -0.014, -0.3], mag: [0, -0.03, -0.05], shells: true };
  },
  onca(k, mag, sl) {
    k.add(ext([[-0.14, -0.014, 0.008], [-0.14, 0.034, 0.01], [0.2, 0.036, 0.008], [0.22, -0.01, 0.01]], 0.042, 0.007), M.dark);
    k.add(ext([[-0.142, 0.03, 0.004], [-0.136, 0.058, 0.02], [0.1, 0.062, 0.014], [0.12, 0.03, 0.004]], 0.036, 0.015), M.dark);
    for (let i = 0; i < 3; i++) k.add(ext([[-0.1 + i * 0.07, 0.034, 0.002], [-0.1 + i * 0.07, 0.063, 0.006], [-0.09 + i * 0.07, 0.063, 0.006], [-0.09 + i * 0.07, 0.034, 0.002]], 0.0375, 0.012), M.mid);
    k.add(ext([[0.2, -0.022, 0.02], [0.2, 0.034, 0.012], [0.4, 0.03, 0.012], [0.42, -0.004, 0.018], [0.3, -0.026, 0.05]], 0.05, 0.018), M.woodLight);
    k.add(ext([[0.215, 0.044, 0.008], [0.225, 0.074, 0.012], [0.38, 0.07, 0.012], [0.385, 0.044, 0.008]], 0.034, 0.014), M.woodLight);
    k.add(rod(0.011, 0.12, 0.47), M.mid, 0, 0.058, 0);
    k.add(rod(0.0088, 0.4, 0.62), M.dark, 0, 0.025, 0);
    k.add(rbox(0.02, 0.052, 0.024, 0.006), M.dark, 0, 0.042, -0.462);
    k.add(rod(0.0125, 0.585, 0.645, 0.0135), M.mid, 0, 0.025, 0);
    k.add(ext([[0.545, 0.03, 0.004], [0.556, 0.072, 0.004], [0.57, 0.072, 0.004], [0.58, 0.03, 0.004]], 0.012, 0.003), M.dark);
    k.add(new THREE.TorusGeometry(0.0125, 0.0026, 8, 24), M.dark, 0, 0.0825, -0.563);
    blade(k, 0.563, 0.068, 0.0835, 0.0034);
    notch(k, 0.128, 0.0745, 0.0835, 0.006);
    k.add(ext([[0.1, 0.06, 0.003], [0.12, 0.078, 0.004], [0.165, 0.07, 0.004], [0.18, 0.04, 0.003], [0.12, 0.04, 0.003]], 0.022, 0.004), M.dark);
    k.add(rbox(0.004, 0.012, 0.1, 0.0018), M.mid, 0.0225, 0.012, 0.03, 0.12);
    sl.add(rod(0.005, -0.012, 0.016), M.mid, 0.03, 0.034, -0.075, 0, Math.PI / 2 + 0.3);
    k.add(ext(GRIP, 0.034, 0.013), M.wood, 0, -0.008, 0.026);
    guard(k, -0.026, -0.012, M.dark);
    k.add(ext([[-0.13, 0.034, 0.008], [-0.2, 0.03, 0.03], [-0.41, 0.012, 0.018], [-0.425, -0.112, 0.018], [-0.36, -0.092, 0.05], [-0.2, -0.026, 0.05], [-0.13, -0.014, 0.01]], 0.04, 0.016), M.wood);
    k.add(ext([[-0.406, 0.013, 0.008], [-0.424, 0.012, 0.008], [-0.44, -0.112, 0.01], [-0.42, -0.113, 0.008]], 0.041, 0.01), M.mid);
    mag.add(ext(curved(0.115, 0.0, 0.225, 0.03, 0.75, 0.06), 0.028, 0.007), M.mid);
    for (const x of [-0.0135, 0.0135]) mag.add(ext(curved(0.115, -0.03, 0.18, 0.012, 0.65, 0.1), 0.005, 0.002), M.dark, x);
    return { sight: [0.082, 0.27], muzzle: [0, 0.025, -0.64], hold: [0, -0.022, -0.29], mag: [0, -0.14, -0.15] };
  },
  gaviao(k, mag, sl) {
    k.add(ext([[-0.13, 0.014, 0.01], [-0.135, 0.054, 0.014], [0.19, 0.056, 0.008], [0.19, 0.012, 0.008]], 0.04, 0.009), M.poly);
    k.add(ext([[-0.12, 0.02, 0.006], [-0.13, -0.004, 0.016], [0.06, -0.018, 0.012], [0.08, -0.05, 0.008], [0.15, -0.046, 0.008], [0.16, 0.016, 0.006]], 0.036, 0.008), M.poly);
    k.add(rbox(0.022, 0.01, 0.31, 0.003), M.dark, 0, 0.061, -0.035);
    for (let i = 0; i < 12; i++) k.add(rbox(0.026, 0.006, 0.011, 0.002, 1), M.dark, 0, 0.066, 0.105 - i * 0.025);
    k.add(turned([[0, 0.18], [0.026, 0.18], [0.031, 0.19], [0.031, 0.215], [0.028, 0.22], [0.028, 0.455], [0.025, 0.47], [0, 0.47]], 10), M.polySoft, 0, 0.024, 0);
    for (const [x, y, rz] of [[0, 0.031, 0], [0.031, 0, -Math.PI / 2], [-0.031, 0, Math.PI / 2], [0, -0.031, Math.PI]]) {
      for (let i = 0; i < 6; i++) k.add(rbox(0.018, 0.008, 0.024, 0.003, 1), M.dark, x * 0.94, 0.024 + y * 0.94, -0.245 - i * 0.038, 0, 0, rz);
    }
    k.add(rod(0.0088, 0.46, 0.6), M.mid, 0, 0.025, 0);
    k.add(ext([[0.485, 0.03, 0.004], [0.505, 0.086, 0.004], [0.52, 0.086, 0.004], [0.535, 0.03, 0.004]], 0.012, 0.003), M.dark);
    k.add(rod(0.0125, 0.59, 0.665, 0.0115), M.dark, 0, 0.025, 0);
    // mira holográfica redonda
    k.add(rbox(0.034, 0.02, 0.07, 0.005), M.dark, 0, 0.076, -0.03);
    k.add(turned([[0.02, 0.0], [0.024, 0.0], [0.025, 0.006], [0.025, 0.062], [0.023, 0.068], [0.02, 0.066], [0.019, 0.034], [0.02, 0.0]], 24), M.poly, 0, 0.108, 0);
    k.add(new THREE.SphereGeometry(0.0018, 8, 6), M.dot, 0, 0.108, -0.05);
    k.add(ext(GRIP, 0.032, 0.012), M.polySoft, 0, -0.012, 0.026);
    guard(k, -0.026, -0.014, M.poly);
    k.add(rod(0.0145, -0.27, -0.12), M.mid, 0, 0.032, 0);
    k.add(ext([[-0.19, 0.052, 0.014], [-0.36, 0.05, 0.014], [-0.375, -0.074, 0.016], [-0.345, -0.074, 0.02], [-0.29, -0.01, 0.04], [-0.19, 0.008, 0.014]], 0.04, 0.014), M.polySoft);
    k.add(rbox(0.038, 0.12, 0.012, 0.005), M.poly, 0, -0.01, 0.374, -0.1);
    sl.add(rbox(0.03, 0.01, 0.02, 0.003), M.mid, 0, 0.05, 0.142);
    mag.add(ext(curved(0.112, -0.03, 0.17, 0.028, 0.3, 0.1), 0.027, 0.007), M.dark);
    for (const x of [-0.0125, 0.0125]) mag.add(ext(curved(0.115, -0.06, 0.12, 0.014, 0.24, 0.13), 0.005, 0.002), M.poly, x);
    return { sight: [0.108, 0.15, 54], muzzle: [0, 0.025, -0.66], hold: [0, -0.012, -0.32], mag: [0, -0.14, -0.13] };
  },
  coruja(k, mag, sl, rd) {
    k.add(ext([[-0.12, -0.02, 0.012], [-0.12, 0.026, 0.012], [0.28, 0.022, 0.02], [0.3, 0.0, 0.016], [0.16, -0.022, 0.05]], 0.044, 0.016), M.olive);
    receiver(k, 0.0165, 0.0035, 0.03, -0.12, 0.0, 0.07, 0.16);
    k.add(rod(0.0125, 0.15, 0.71, 0.0085), M.dark, 0, 0.027, 0);
    k.add(rod(0.0125, 0.66, 0.735), M.mid, 0, 0.027, 0);
    scope(k, -0.12, 0.2, 0.086, 0.0165);
    k.add(ext([[-0.045, -0.006, 0.012], [-0.1, 0.02, 0.02], [-0.2, 0.02, 0.03], [-0.4, 0.018, 0.02], [-0.412, -0.1, 0.02], [-0.33, -0.092, 0.04], [-0.24, -0.04, 0.05], [-0.15, -0.045, 0.03], [-0.118, -0.12, 0.014], [-0.078, -0.12, 0.014], [-0.05, -0.05, 0.03]], 0.04, 0.016), M.olive);
    k.add(rbox(0.03, 0.026, 0.13, 0.012), M.polySoft, 0, 0.024, 0.28);
    k.add(ext([[-0.396, 0.019, 0.008], [-0.424, 0.018, 0.012], [-0.434, -0.1, 0.012], [-0.41, -0.101, 0.008]], 0.042, 0.013), M.poly);
    guard(k, -0.026, -0.016, M.dark);
    const bo = bolt(sl, rd, M.light, 0.0115, 0.03, 0.074, -0.142, 0.054, 0.0105);
    mag.add(rbox(0.026, 0.09, 0.062, 0.007), M.dark, 0, -0.05, -0.105, -0.06);
    return { bolt: bo, muzzle: [0, 0.025, -0.73], hold: [0, -0.02, -0.25], mag: [0, -0.1, -0.105] };
  },
  harpia(k, mag, sl, rd) {
    k.add(ext([[-0.42, 0.024, 0.02], [-0.14, 0.03, 0.04], [-0.06, 0.012, 0.03], [0.02, 0.034, 0.02], [0.34, 0.03, 0.02], [0.36, 0.004, 0.02], [0.2, -0.03, 0.04], [0.02, -0.03, 0.02], [-0.05, -0.05, 0.03], [-0.085, -0.125, 0.018], [-0.135, -0.125, 0.018], [-0.15, -0.06, 0.03], [-0.24, -0.066, 0.04], [-0.34, -0.12, 0.03], [-0.43, -0.12, 0.02]], 0.05, 0.02), M.green);
    k.add(ext([[-0.418, 0.024, 0.008], [-0.446, 0.022, 0.012], [-0.456, -0.12, 0.012], [-0.43, -0.12, 0.008]], 0.052, 0.015), M.poly);
    k.add(rbox(0.036, 0.024, 0.15, 0.011), M.polySoft, 0, 0.034, 0.3);
    receiver(k, 0.021, 0.004, 0.036, -0.13, 0.0, 0.08, 0.2);
    k.add(rod(0.0165, 0.18, 0.84, 0.0115), M.dark, 0, 0.032, 0);
    for (let i = 0; i < 5; i++) k.add(rbox(0.0035, 0.003, 0.3, 0.001, 1), M.poly, Math.cos(i * 1.2566) * 0.0142, 0.032 + Math.sin(i * 1.2566) * 0.0142, -0.44);
    k.add(turned([[0, 0.82], [0.018, 0.82], [0.023, 0.83], [0.023, 0.852], [0.017, 0.857], [0.017, 0.864], [0.023, 0.869], [0.023, 0.89], [0.017, 0.896], [0.021, 0.902], [0.018, 0.918], [0, 0.918]], 16), M.mid, 0, 0.032, 0);
    scope(k, -0.15, 0.27, 0.104, 0.021);
    // bipé recolhido
    for (const x of [-0.021, 0.021]) k.limb(M.dark, 0.0058, 0.005, [x, -0.012, -0.35], [x * 1.1, -0.03, -0.17]);
    k.add(rbox(0.05, 0.02, 0.026, 0.006), M.dark, 0, -0.004, -0.35);
    guard(k, -0.026, -0.022, M.dark);
    const bo = bolt(sl, rd, M.light, 0.015, 0.036, 0.084, -0.154, 0.062, 0.0125);
    mag.add(rbox(0.032, 0.09, 0.088, 0.008), M.dark, 0, -0.055, -0.115, -0.05);
    return { bolt: bo, muzzle: [0, 0.03, -0.92], hold: [0, -0.024, -0.27], mag: [0, -0.11, -0.115] };
  },
  knife(k) {
    k.add(ext([[-0.075, -0.012, 0.012], [-0.078, 0.014, 0.012], [-0.03, 0.017, 0.02], [0.035, 0.014, 0.008], [0.036, -0.014, 0.008], [0.012, -0.012, 0.012], [-0.012, -0.019, 0.014], [-0.036, -0.012, 0.014]], 0.027, 0.01), M.polySoft);
    k.add(rod(0.011, -0.088, -0.07), M.mid);
    k.add(ext([[0.032, -0.026, 0.005], [0.034, 0.026, 0.005], [0.046, 0.024, 0.005], [0.044, -0.028, 0.005]], 0.018, 0.005), M.mid);
    k.add(ext([[0.04, -0.014, 0.002], [0.04, 0.018, 0.002], [0.19, 0.02, 0.03], [0.265, -0.004, 0.0], [0.21, -0.018, 0.04]], 0.0055, 0.0024, 0.004, 1), M.light);
    k.add(ext([[0.06, 0.004, 0.002], [0.06, 0.01, 0.002], [0.18, 0.011, 0.003], [0.18, 0.005, 0.002]], 0.0064, 0.001, 0.002, 1), M.mid);
    return { muzzle: [0, 0, -0.26], hold: null };
  },
  he(k) {
    k.add(lathe([[0, -0.052], [0.02, -0.051], [0.034, -0.04], [0.0425, -0.018], [0.0435, 0.004], [0.038, 0.026], [0.024, 0.04], [0.0165, 0.044], [0, 0.045]], 22), M.nade);
    for (let i = 0; i < 3; i++) k.add(new THREE.TorusGeometry([0.0385, 0.0435, 0.041][i], 0.0016, 6, 24), M.olive, 0, [-0.03, -0.006, 0.018][i], 0, Math.PI / 2);
    k.add(post(0.013, 0.04, 0.064), M.mid);
    k.add(tube([[0.0, 0.066, 0], [0.022, 0.064, 0], [0.042, 0.044, 0], [0.05, 0.006, 0], [0.046, -0.026, 0]], 0.0042, 14), M.mid);
    k.add(new THREE.TorusGeometry(0.0125, 0.0018, 8, 18), M.light, -0.022, 0.054, 0, 0, 0.5);
    return { muzzle: [0, 0, 0], hold: null };
  },
  flash(k) {
    k.add(lathe([[0, -0.058], [0.025, -0.058], [0.03, -0.053], [0.03, 0.04], [0.026, 0.048], [0.016, 0.052], [0, 0.052]], 20), M.flashNade);
    for (let i = 0; i < 6; i++) for (const y of [-0.028, 0.0, 0.028]) k.add(new THREE.SphereGeometry(0.0058, 8, 6), M.poly, Math.cos(i * 1.047) * 0.0275, y, Math.sin(i * 1.047) * 0.0275);
    k.add(post(0.0125, 0.048, 0.07), M.mid);
    k.add(tube([[0.0, 0.072, 0], [0.02, 0.07, 0], [0.035, 0.05, 0], [0.037, -0.02, 0]], 0.004, 12), M.mid);
    k.add(new THREE.TorusGeometry(0.0115, 0.0018, 8, 18), M.light, -0.02, 0.06, 0, 0, 0.5);
    return { muzzle: [0, 0, 0], hold: null };
  },
  smoke(k) {
    k.add(lathe([[0, -0.062], [0.028, -0.062], [0.033, -0.056], [0.033, 0.046], [0.028, 0.054], [0.017, 0.058], [0, 0.058]], 20), M.smokeNade);
    for (const y of [-0.03, 0.03]) k.add(lathe([[0.0325, -0.006], [0.0345, -0.004], [0.0345, 0.004], [0.0325, 0.006]], 20), M.red, 0, y, 0);
    k.add(post(0.0125, 0.054, 0.076), M.mid);
    k.add(tube([[0.0, 0.078, 0], [0.022, 0.076, 0], [0.038, 0.055, 0], [0.04, -0.022, 0]], 0.004, 12), M.mid);
    k.add(new THREE.TorusGeometry(0.0115, 0.0018, 8, 18), M.light, -0.02, 0.066, 0, 0, 0.5);
    return { muzzle: [0, 0, 0], hold: null };
  },
  bomb(k) {
    k.add(rbox(0.23, 0.05, 0.15, 0.02, 3), M.tan, 0, -0.012, 0);
    for (let i = 0; i < 4; i++) k.add(turned([[0, -0.066], [0.016, -0.066], [0.0185, -0.062], [0.0185, 0.062], [0.016, 0.066], [0, 0.066]], 14), M.red, -0.084 + i * 0.04, 0.022, 0);
    for (const z of [-0.04, 0.04]) k.add(rbox(0.168, 0.034, 0.012, 0.005), M.poly, -0.025, 0.026, z);
    k.add(rbox(0.066, 0.034, 0.11, 0.009), M.polySoft, 0.076, 0.026, 0);
    k.add(rbox(0.05, 0.006, 0.028, 0.002), M.screen, 0.076, 0.043, -0.028);
    for (let i = 0; i < 9; i++) k.add(rbox(0.011, 0.006, 0.011, 0.0025, 1), M.light, 0.062 + (i % 3) * 0.014, 0.044, 0.002 + Math.floor(i / 3) * 0.015);
    k.add(tube([[-0.08, 0.03, 0.062], [-0.05, 0.06, 0.07], [0.02, 0.055, 0.066], [0.06, 0.036, 0.05]], 0.0026, 16), M.red);
    k.add(tube([[-0.04, 0.03, 0.062], [0.0, 0.052, 0.078], [0.04, 0.05, 0.06], [0.07, 0.036, 0.05]], 0.0026, 16), M.brass);
    return { muzzle: [0, 0, 0], hold: null };
  },
};

// Geometria pronta por arma: trocar de arma no meio do jogo não pode engasgar.
const baked = new Map();
function bakedGun(wid) {
  const id = BUILD[wid] ? wid : 'knife';
  let b = baked.get(id);
  if (!b) {
    const k = new Kit(), mag = new Kit(), sl = new Kit(), rd = new Kit();
    const info = BUILD[id](k, mag, sl, rd);
    b = { info, body: k.bake(), mag: mag.bake(), slide: sl.bake(), round: rd.bake() };
    baked.set(id, b);
  }
  return b;
}

export const GUN_IDS = Object.keys(BUILD);

export function buildGun(wid) {
  const b = bakedGun(wid), g = new THREE.Group();
  const sub = (list, name) => {
    const s = new THREE.Group();
    s.name = name;
    for (const { geo, mat } of list) s.add(new THREE.Mesh(geo, mat));
    g.add(s);
    return s;
  };
  sub(b.body, 'body');
  g.userData.mag = sub(b.mag, 'mag');
  g.userData.slide = sub(b.slide, 'slide');
  g.userData.round = sub(b.round, 'round');
  g.userData.bolt = b.info.bolt || null;
  g.userData.muzzle = new THREE.Vector3(...b.info.muzzle);
  g.userData.hold = b.info.hold;
  g.userData.magAt = b.info.mag || null;
  g.userData.shells = !!b.info.shells;
  g.userData.sight = b.info.sight || null;
  return g;
}
