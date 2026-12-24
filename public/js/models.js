// Jogadores (3ª pessoa), braços e armas em 1ª pessoa, bomba e granadas.
import * as THREE from 'three';
import { WEAPONS } from '/shared/weapons.js';
import { TEAM_INFO } from '/shared/constants.js';
import { Kit, rbox, loft, tube, turned, bone, rod } from './shapes.js';
import { MAT, GUN_IDS, buildGun } from './guns.js';

export { MAT, buildGun, TEAM_INFO };

const std = (color, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, vertexColors: true });
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const span = (t, a, b) => smooth((t - a) / (b - a));
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// Mola amortecida, estável em qualquer FPS
export class Spring {
  constructor(stiff, dampRatio = 1) { this.k = stiff; this.c = 2 * Math.sqrt(stiff) * dampRatio; this.x = 0; this.v = 0; }

  step(target, dt) {
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (this.k * (target - this.x) - this.c * this.v) * h; this.x += this.v * h; }
    return this.x;
  }

  reset() { this.x = 0; this.v = 0; }
}

// Reflexo suave do céu para metal e lentes (gerado, sem arquivos)
export function makeEnvironment(renderer) {
  const sc = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 24, 16), p = g.attributes.position, c = [];
  const top = new THREE.Color(0x9cc4ec), mid = new THREE.Color(0xf3ead6), low = new THREE.Color(0x6b5338), o = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 10;
    o.copy(mid).lerp(h > 0 ? top : low, Math.min(1, Math.abs(h) * 1.8));
    c.push(o.r, o.g, o.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  sc.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sun = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8, 6.4) }));
  sun.position.set(-4, 7, -4.2);
  sc.add(sun);
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(sc, 0.03).texture;
  pm.dispose();
  return tex;
}

// ---------- mãos ----------

// Mão fechada no punho da arma. side = 1 direita, -1 esquerda por cima da direita.
function gripHand(k, side = 1, s = 1, trigger = true, dy = 0) {
  const X = (x, y, z) => [x * side * s, y * s + dy, z * s];
  const G = MAT.glove, F = MAT.skin;
  k.limb(G, 0.021 * s, 0.024 * s, X(0.021, -0.034, 0.046), X(0.018, -0.068, 0.062));
  k.limb(G, 0.019 * s, 0.023 * s, X(0.007, -0.018, 0.062), X(0.012, -0.062, 0.084));
  for (let i = 0; i < 4; i++) {
    if (i === 0 && trigger) {
      k.chain([G, G, F, F], 0.0112 * s, 0.0082 * s, [X(0.027, -0.016, 0.034), X(0.029, -0.01, -0.006), X(0.024, -0.013, -0.036), X(0.006, -0.016, -0.05)]);
      continue;
    }
    const y = -0.022 - i * 0.0205, zc = 0.02 - 0.33 * y;
    k.chain([G, G, F, F], 0.0118 * s, 0.0088 * s, [X(0.03, y, zc + 0.012), X(0.029, y + 0.001, zc - 0.03), X(0.006, y - 0.001, zc - 0.05), X(-0.02, y - 0.002, zc - 0.036), X(-0.024, y - 0.003, zc - 0.014)]);
  }
  k.chain([G, G, F], 0.0135 * s, 0.0098 * s, [X(0.012, -0.004, 0.066), X(-0.014, 0.006, 0.048), X(-0.024, 0.004, 0.018), X(-0.0235, 0.002, -0.008)]);
}

// Punho fechado na bolinha do ferrolho (centro em FIST)
function boltHand(k) {
  const G = MAT.glove, F = MAT.skin;
  k.limb(G, 0.021, 0.022, [0.02, -0.036, 0.044], [0.018, -0.066, 0.052]);
  k.limb(G, 0.019, 0.022, [0.006, -0.03, 0.05], [0.012, -0.06, 0.08]);
  for (let i = 0; i < 4; i++) {
    const y = -0.024 - i * 0.0175, z = 0.03 + i * 0.003;
    k.chain([G, G, G, F], 0.0116, 0.0088, [[0.03, y, z + 0.012], [0.029, y, z - 0.018], [0.01, y, z - 0.031], [-0.009, y, z - 0.02], [-0.008, y, z + 0.002]]);
  }
  k.chain([G, G, F], 0.0132, 0.0098, [[0.008, -0.014, 0.056], [-0.013, -0.012, 0.038], [-0.014, -0.022, 0.018], [-0.004, -0.032, 0.004]]);
}

// Mão aberta segurando por baixo (apoio do cano)
function supportHand(k, w = 0.028) {
  const G = MAT.glove, F = MAT.skin;
  k.add(rbox(w * 2 + 0.012, 0.028, 0.092, 0.013), G, -0.002, -0.02, 0);
  k.limb(G, 0.02, 0.022, [-0.012, -0.024, 0.026], [-0.022, -0.036, 0.056]);
  for (let i = 0; i < 4; i++) {
    const z = 0.03 - i * 0.0215;
    k.chain([G, F, F], 0.0112, 0.0085, [[w * 0.5, -0.022, z], [w + 0.007, -0.014, z - 0.001], [w + 0.009, 0.008, z - 0.002], [w - 0.001, 0.024, z - 0.002]]);
  }
  k.chain([G, F, F], 0.0128, 0.0095, [[-w * 0.5, -0.018, 0.03], [-w - 0.008, -0.008, 0.014], [-w - 0.01, 0.01, -0.006], [-w - 0.003, 0.024, -0.02]]);
}

// Antebraço com manga e punho da luva
function forearm(k, wrist, elbow, sleeve) {
  const d = new THREE.Vector3(elbow[0] - wrist[0], elbow[1] - wrist[1], elbow[2] - wrist[2]), L = d.length();
  d.divideScalar(L);
  const at = (t) => [wrist[0] + d.x * t, wrist[1] + d.y * t, wrist[2] + d.z * t];
  k.limb(MAT.glove, 0.0245, 0.031, wrist, at(0.055));
  k.limb(MAT.poly, 0.0325, 0.0325, at(0.046), at(0.054));
  k.limb(sleeve, 0.036, 0.0365, at(0.068), at(0.082));
  k.limb(sleeve, 0.0335, 0.043, at(0.09), at(L * 0.5));
  k.limb(sleeve, 0.0425, 0.055, at(L * 0.5), at(L));
}

// ---------- jogador (3ª pessoa) ----------

const flashTexCache = { tex: null };
export function setFlashTexture(t) { flashTexCache.tex = t; }

const flashSprite = (extra = {}) => new THREE.Sprite(new THREE.SpriteMaterial({
  map: flashTexCache.tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, ...extra,
}));

const ARM_A = 0.29, ARM_B = 0.27;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();

// Cotovelo a partir do ombro e da mão (dois ossos), apontando para `pole`
function solveArm(upper, lower, shoulder, hand, pole) {
  _a.copy(hand).sub(shoulder);
  let len = _a.length();
  const max = (ARM_A + ARM_B) * 0.998;
  _a.divideScalar(len || 1);
  if (len > max) len = max;
  _e.copy(shoulder).addScaledVector(_a, len);
  const along = (ARM_A * ARM_A - ARM_B * ARM_B + len * len) / (2 * len);
  const out = Math.sqrt(Math.max(0, ARM_A * ARM_A - along * along));
  _b.copy(pole).addScaledVector(_a, -pole.dot(_a)).normalize();
  _c.copy(shoulder).addScaledVector(_a, along).addScaledVector(_b, out);
  upper.position.copy(shoulder);
  upper.quaternion.setFromUnitVectors(Y_AXIS, _d.copy(_c).sub(shoulder).normalize());
  lower.position.copy(_c);
  lower.quaternion.setFromUnitVectors(Y_AXIS, _d.copy(_e).sub(_c).normalize());
}

// Onde a arma fica em relação ao peito, por tipo
const HOLD = {
  pistol: [0.05, -0.02, -0.46], smg: [0.09, -0.06, -0.36], rifle: [0.1, -0.06, -0.35], shotgun: [0.1, -0.06, -0.36],
  sniper: [0.1, -0.055, -0.35], knife: [0.19, -0.14, -0.36], grenade: [0.17, -0.06, -0.36], bomb: [0, -0.16, -0.34],
};

const kindOf = (wid) => { const w = WEAPONS[wid]; return w ? w.type : 'knife'; };

export class PlayerModel {
  constructor(team) {
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.mBody = std(0xffffff, 0.9);
    this.mVest = std(0xffffff, 0.8);
    this.mHead = std(0xffffff, 0.65);
    this.mPants = std(0x4a463c, 0.92);
    const boots = std(0x2a241e, 0.7), pad = MAT.polySoft, pants = this.mPants;

    this.hips = new THREE.Group();
    this.hips.rotation.order = 'YXZ';
    this.hips.position.y = 0.86;
    this.root.add(this.hips);
    let k = new Kit();
    k.add(loft([[-0.09, 0.09, 0.085], [-0.05, 0.145, 0.108], [0.02, 0.163, 0.115], [0.09, 0.155, 0.108], [0.11, 0.14, 0.098]]), pants);
    k.add(loft([[0.062, 0.158, 0.112], [0.068, 0.166, 0.12], [0.1, 0.166, 0.12], [0.106, 0.158, 0.112]]), MAT.poly);
    k.add(rbox(0.045, 0.034, 0.014, 0.005), MAT.mid, 0, 0.084, -0.12);
    k.add(rbox(0.05, 0.09, 0.08, 0.02), MAT.poly, 0.178, 0.02, 0.01);
    k.into(this.hips);

    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.092, 0, 0);
      this.hips.add(hip);
      k = new Kit();
      k.add(loft([[-0.45, 0.054, 0.058, 0.002], [-0.4, 0.062, 0.066, 0.0], [-0.25, 0.077, 0.084, 0.002], [-0.1, 0.09, 0.098, 0.004], [0.02, 0.085, 0.092, 0.004], [0.06, 0.05, 0.06, 0.004]], 18), pants);
      k.add(rbox(0.032, 0.13, 0.11, 0.014), pants, side * 0.077, -0.22, 0.004);
      k.add(rbox(0.036, 0.04, 0.114, 0.012), pants, side * 0.078, -0.165, 0.004);
      k.into(hip);
      const knee = new THREE.Group();
      knee.position.y = -0.42;
      hip.add(knee);
      k = new Kit();
      k.add(loft([[-0.36, 0.045, 0.05, 0.004], [-0.3, 0.052, 0.058, 0.006], [-0.16, 0.06, 0.07, 0.012], [-0.06, 0.057, 0.062, 0.004], [0.03, 0.056, 0.058, 0.0], [0.055, 0.03, 0.034]], 18), pants);
      k.add(loft([[-0.07, 0.03, 0.012, -0.052], [-0.055, 0.047, 0.03, -0.044], [0.02, 0.05, 0.036, -0.04], [0.055, 0.03, 0.014, -0.05]], 16), pad);
      // coturno: cano + pé com bico redondo
      k.add(loft([[-0.42, 0.048, 0.06, 0.006], [-0.37, 0.05, 0.058, 0.006], [-0.27, 0.054, 0.06, 0.006], [-0.25, 0.05, 0.055, 0.006]], 18), boots);
      k.add(loft([[-0.445, 0.05, 0.125, -0.052], [-0.425, 0.054, 0.13, -0.052], [-0.395, 0.052, 0.12, -0.046], [-0.365, 0.043, 0.085, -0.022], [-0.34, 0.034, 0.05, 0.0]], 20), boots);
      k.add(loft([[-0.455, 0.052, 0.13, -0.052], [-0.451, 0.056, 0.135, -0.052], [-0.432, 0.056, 0.135, -0.052], [-0.428, 0.052, 0.13, -0.052]], 20), MAT.poly);
      k.into(knee);
      this.legs.push({ hip, knee, side });
    }

    this.torso = new THREE.Group();
    this.torso.rotation.order = 'YXZ';
    this.hips.add(this.torso);
    // tronco virado de lado, ombro esquerdo à frente (postura de tiro)
    this.chest = new THREE.Group();
    this.chest.rotation.y = -0.42;
    this.torso.add(this.chest);
    k = new Kit();
    k.add(loft([[0.06, 0.142, 0.1], [0.12, 0.148, 0.106], [0.24, 0.158, 0.115], [0.36, 0.185, 0.125], [0.46, 0.2, 0.122], [0.53, 0.188, 0.108], [0.585, 0.13, 0.085], [0.62, 0.07, 0.066], [0.66, 0.056, 0.058]], 24), this.mBody);
    for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(0.074, 16, 12), this.mBody, s * 0.19, 0.505, 0);
    k.add(loft([[0.1, 0.14, 0.11], [0.12, 0.168, 0.137], [0.2, 0.172, 0.143], [0.36, 0.19, 0.15], [0.47, 0.178, 0.143], [0.53, 0.13, 0.118], [0.545, 0.11, 0.1]], 24, 2.8), this.mVest);
    for (const s of [-1, 1]) k.add(tube([[s * 0.115, 0.44, -0.135], [s * 0.122, 0.56, -0.075], [s * 0.12, 0.585, 0], [s * 0.122, 0.55, 0.08], [s * 0.115, 0.44, 0.135]], 0.02, 14, 8), this.mVest);
    for (let i = -1; i <= 1; i++) {
      k.add(rbox(0.074, 0.118, 0.042, 0.014), this.mVest, i * 0.082, 0.21, -0.148 + Math.abs(i) * 0.014, 0, -i * 0.24);
      k.add(rbox(0.076, 0.036, 0.047, 0.012), MAT.poly, i * 0.082, 0.262, -0.149 + Math.abs(i) * 0.014, 0, -i * 0.24);
    }
    k.add(rbox(0.12, 0.05, 0.018, 0.007), MAT.poly, 0, 0.42, -0.146);
    k.add(rbox(0.05, 0.086, 0.034, 0.011), MAT.poly, 0.145, 0.4, -0.115, 0, -0.5);
    k.limb(MAT.poly, 0.004, 0.0025, [0.16, 0.44, -0.112], [0.168, 0.62, -0.09], 6);
    k.add(rbox(0.24, 0.29, 0.1, 0.04, 3), this.mVest, 0, 0.35, 0.175);
    k.add(rbox(0.18, 0.12, 0.05, 0.02), MAT.polySoft, 0, 0.29, 0.232);
    k.add(turned([[0, -0.13], [0.04, -0.13], [0.048, -0.12], [0.048, 0.12], [0.04, 0.13], [0, 0.13]], 14), this.mPants, 0, 0.53, 0.17, 0, Math.PI / 2);
    k.into(this.chest);

    this.neck = new THREE.Group();
    this.neck.position.y = 0.64;
    this.torso.add(this.neck);
    k = new Kit();
    k.add(loft([[-0.05, 0.052, 0.056, 0.008], [0.03, 0.052, 0.056, 0.008], [0.045, 0.058, 0.07, -0.012], [0.07, 0.072, 0.09, -0.014], [0.12, 0.08, 0.1, -0.008], [0.17, 0.08, 0.1, 0.0], [0.22, 0.066, 0.085, 0.004], [0.245, 0.03, 0.04, 0.004]], 22), MAT.skin);
    k.limb(MAT.skin, 0.0125, 0.017, [0, 0.142, -0.104], [0, 0.112, -0.114], 10);
    for (const s of [-1, 1]) {
      k.add(new THREE.SphereGeometry(0.0115, 12, 10), MAT.light, s * 0.031, 0.143, -0.092);
      k.add(new THREE.SphereGeometry(0.0062, 10, 8), MAT.poly, s * 0.031, 0.143, -0.1005);
    }
    k.into(this.neck);
    // defensor: capacete, óculos e fones / atacante: boné, bandana e lenço no rosto
    this.gearDef = new THREE.Group();
    k = new Kit();
    k.add(loft([[0.125, 0.098, 0.114, 0.012], [0.135, 0.107, 0.128, 0.008], [0.165, 0.108, 0.128, 0.004], [0.21, 0.103, 0.121, 0.002], [0.25, 0.084, 0.1, 0.002], [0.274, 0.05, 0.06, 0.002], [0.281, 0.02, 0.024, 0.002]], 26), this.mHead);
    k.add(rbox(0.036, 0.03, 0.02, 0.006), MAT.poly, 0, 0.215, -0.118, -0.25);
    for (const s of [-1, 1]) {
      k.add(rbox(0.012, 0.022, 0.1, 0.005), MAT.poly, s * 0.108, 0.178, 0.004);
      k.add(turned([[0, -0.016], [0.03, -0.016], [0.037, -0.008], [0.037, 0.01], [0.028, 0.018], [0, 0.018]], 16), MAT.polySoft, s * 0.09, 0.118, 0.01, 0, Math.PI / 2);
      k.add(tube([[s * 0.088, 0.13, -0.03], [s * 0.074, 0.07, -0.05], [s * 0.03, 0.036, -0.082], [0, 0.032, -0.088]], 0.0055, 10), MAT.poly);
    }
    k.add(loft([[0.112, 0.066, 0.05, -0.062], [0.122, 0.078, 0.06, -0.06], [0.156, 0.08, 0.062, -0.06], [0.168, 0.07, 0.052, -0.062]], 24, 2.8), MAT.poly);
    k.add(loft([[0.12, 0.058, 0.046, -0.076], [0.126, 0.064, 0.05, -0.076], [0.152, 0.065, 0.051, -0.076], [0.159, 0.058, 0.045, -0.076]], 22, 2.8), MAT.lens);
    k.into(this.gearDef);
    this.neck.add(this.gearDef);
    this.gearAtk = new THREE.Group();
    k = new Kit();
    k.add(loft([[0.02, 0.066, 0.08, -0.002], [0.035, 0.076, 0.098, -0.012], [0.075, 0.084, 0.106, -0.014], [0.115, 0.087, 0.112, -0.009], [0.124, 0.08, 0.103, -0.007]], 24), this.mVest);
    k.add(loft([[-0.03, 0.078, 0.078, 0.004], [-0.018, 0.1, 0.098, 0.002], [0.01, 0.1, 0.1, 0.0], [0.034, 0.08, 0.084, -0.002]], 22), this.mVest);
    k.add(loft([[0.165, 0.086, 0.106, 0.002], [0.172, 0.093, 0.113, 0.002], [0.205, 0.093, 0.113, 0.002], [0.24, 0.083, 0.1, 0.002], [0.266, 0.05, 0.062, 0.002], [0.274, 0.015, 0.02, 0.002]], 26), this.mHead);
    k.add(loft([[-0.006, 0.05, 0.058], [0, 0.06, 0.068], [0.006, 0.052, 0.06]], 22, 2.6), this.mHead, 0, 0.176, -0.112, 0.16);
    k.add(new THREE.SphereGeometry(0.008, 10, 8), this.mHead, 0, 0.276, 0.002);
    for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(0.018, 10, 8), MAT.skin, s * 0.082, 0.138, 0.006, 0, 0, 0, 0.55, 1.2, 0.9);
    k.into(this.gearAtk);
    this.neck.add(this.gearAtk);

    this.arms = new THREE.Group();
    this.arms.position.y = 0.505;
    this.torso.add(this.arms);
    this.limbs = [];
    for (const side of [1, -1]) {
      const upper = new THREE.Group(), lower = new THREE.Group();
      k = new Kit();
      k.add(loft([[-0.05, 0.045, 0.045], [-0.02, 0.066, 0.066], [0.05, 0.067, 0.066], [0.17, 0.056, 0.056], [ARM_A, 0.047, 0.047], [ARM_A + 0.03, 0.03, 0.03]], 16), this.mBody);
      k.into(upper);
      k = new Kit();
      k.add(loft([[-0.035, 0.03, 0.03], [0.0, 0.049, 0.049], [0.1, 0.05, 0.05], [0.185, 0.041, 0.041], [0.195, 0.034, 0.034]], 16), this.mBody);
      k.add(bone(0.034, 0.03, 0.05), MAT.glove, 0, 0.19, 0);
      k.add(loft([[-0.03, 0.03, 0.018, 0.048], [0.0, 0.042, 0.03, 0.036], [0.04, 0.036, 0.022, 0.04], [0.055, 0.02, 0.01, 0.046]], 14), pad);
      k.into(lower);
      this.arms.add(upper, lower);
      this.limbs.push({ upper, lower, side });
    }
    this.gunHolder = new THREE.Group();
    this.arms.add(this.gunHolder);
    this.handR = new THREE.Group();
    k = new Kit(); gripHand(k); k.into(this.handR);
    this.gunHolder.add(this.handR);
    this.handL = new THREE.Group();
    k = new Kit(); supportHand(k); k.into(this.handL);
    this.arms.add(this.handL);

    this.flash = flashSprite();
    this.flash.scale.setScalar(0.5);
    this.flash.visible = false;
    this.flashUntil = 0;

    this.wid = null;
    this.gun = null;
    this.kind = 'pistol';
    this.phase = Math.random() * 6;
    this.stride = 0;
    this.fwd = 0; this.lat = 0;
    this.legYaw = 0; this.footYaw = null; this.turning = false;
    this.airAmt = 0; this.bent = 0; this.pitch = 0; this.slide = 0;
    this.squash = new Spring(240, 0.75);
    this.recoil = new Spring(420, 0.6);
    this.wasGround = true; this.vy = 0;
    this.last = null;
    this.reloadT = 0; this.reloadAmt = 0;
    this.deadT = 0;
    this.dead = false;
    this.fall = 1;
    this.setTeam(team);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  setTeam(team) {
    this.team = team;
    const def = team === 'def';
    this.mBody.color.set(def ? 0x3f78c2 : 0xd07f38);
    this.mVest.color.set(def ? 0x26406a : 0x7a4522);
    this.mHead.color.set(def ? 0x2f4568 : 0x6d3f22);
    this.mPants.color.set(def ? 0x3b4252 : 0x6a5c43);
    this.gearDef.visible = def;
    this.gearAtk.visible = !def;
  }

  setWeapon(wid) {
    if (wid === this.wid) return;
    this.wid = wid;
    if (this.gun) this.gunHolder.remove(this.gun);
    this.gun = buildGun(wid);
    this.gun.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.kind = kindOf(wid);
    if (this.kind === 'grenade') this.gun.position.set(-0.004, -0.045, 0.004);
    if (this.kind === 'bomb') this.gun.position.set(-0.03, 0.02, -0.03);
    this.gunHolder.add(this.gun);
    this.gun.add(this.flash);
    this.flash.position.copy(this.gun.userData.muzzle);
    this.reloadT = 0;
  }

  muzzleFlash(now) {
    this.flash.visible = true;
    this.flash.material.rotation = Math.random() * Math.PI;
    this.flashUntil = now + 55;
    this.recoil.v += 1.5;
  }

  muzzleWorld(out) {
    if (!this.gun) return out.copy(this.root.position).setY(this.root.position.y + 1.4);
    this.root.updateMatrixWorld(true);
    return out.copy(this.gun.userData.muzzle).applyMatrix4(this.gun.matrixWorld);
  }

  // s: { x,y,z,yaw,pitch,crouch,slide,speed,ground,alive,planting,defusing,reloading, vx?,vz? }
  update(dt, s, now) {
    const root = this.root;
    root.position.set(s.x, s.y, s.z);
    root.rotation.y = s.yaw;
    if (this.flash.visible && now > this.flashUntil) this.flash.visible = false;

    if (!s.alive) {
      if (!this.dead) { this.dead = true; this.deadT = 0; this.fall = Math.random() < 0.5 ? 1 : -1; }
      this.deadT = Math.min(1, this.deadT + dt * 1.55);
      const t = this.deadT, buckle = span(t, 0, 0.45), drop = t * t * (2.2 - 1.2 * t);
      // joelhos cedem, depois o corpo tomba
      this.hips.position.z = damp(this.hips.position.z, 0, 8, dt);
      this.hips.position.y = 0.86 - 0.3 * buckle * (1 - drop) - 0.02 * drop;
      root.rotation.x = drop * Math.PI * 0.5;
      root.rotation.z = Math.sin(t * Math.PI) * 0.16 * this.fall;
      root.position.y = s.y + drop * 0.13;
      this.hips.rotation.y = damp(this.hips.rotation.y, 0.25 * this.fall, 6, dt);
      this.legs[0].hip.rotation.x = damp(this.legs[0].hip.rotation.x, 0.5 * buckle * (1 - drop) + 0.32, 10, dt);
      this.legs[1].hip.rotation.x = damp(this.legs[1].hip.rotation.x, 0.4 * buckle * (1 - drop) + 0.06, 10, dt);
      this.legs[0].knee.rotation.x = damp(this.legs[0].knee.rotation.x, -1.1 * buckle * (1 - drop) - 0.55, 10, dt);
      this.legs[1].knee.rotation.x = damp(this.legs[1].knee.rotation.x, -0.9 * buckle * (1 - drop) - 0.12, 10, dt);
      this.torso.rotation.set(damp(this.torso.rotation.x, 0.05, 6, dt), -this.hips.rotation.y, 0.1 * this.fall * drop);
      this.neck.rotation.x = damp(this.neck.rotation.x, 0.35, 7, dt);
      this.neck.rotation.z = damp(this.neck.rotation.z, 0.4 * this.fall, 5, dt);
      this.arms.rotation.x = damp(this.arms.rotation.x, -0.75, 5, dt);
      this.last = null;
      return;
    }
    if (this.dead) { this.dead = false; this.slide = 0; this.neck.rotation.z = 0; this.footYaw = null; }
    root.rotation.x = 0;
    root.rotation.z = 0;

    // velocidade no referencial do corpo
    let vx = s.vx, vz = s.vz, vy = 0;
    if (this.last && dt > 0) {
      if (vx === undefined) { vx = (s.x - this.last.x) / dt; vz = (s.z - this.last.z) / dt; }
      vy = (s.y - this.last.y) / dt;
    }
    if (vx === undefined || Math.hypot(vx, vz) > 14) { vx = 0; vz = 0; }
    this.last = this.last || { x: 0, y: 0, z: 0 };
    this.last.x = s.x; this.last.y = s.y; this.last.z = s.z;
    const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
    this.fwd = damp(this.fwd, -vx * sy - vz * cy, 14, dt);
    this.lat = damp(this.lat, vx * cy - vz * sy, 14, dt);
    const spd = Math.hypot(this.fwd, this.lat), run = Math.min(1, spd / 5.2);

    if (s.ground && !this.wasGround) this.squash.v -= clamp(-this.vy, 0, 12) * 0.17;
    if (!s.ground) this.vy = vy;
    this.wasGround = s.ground;
    this.airAmt = damp(this.airAmt, s.ground ? 0 : 1, 12, dt);
    const dip = clamp(this.squash.step(0, dt), -0.16, 0.05);
    const busy = s.planting || s.defusing;
    this.bent = damp(this.bent, busy ? 1 : s.crouch, 22, dt);
    const bent = clamp(this.bent - dip * 1.7, 0, 1);
    this.slide = damp(this.slide, s.slide && !busy ? 1 : 0, s.slide ? 18 : 11, dt);
    const sl = this.slide;

    // as pernas apontam para onde ele anda; de costas, a passada inverte
    let dirYaw = 0, sense = 1;
    if (spd > 0.4) {
      dirYaw = -Math.atan2(this.lat, this.fwd);
      if (Math.abs(dirYaw) > 1.75) { dirYaw = wrap(dirYaw + Math.PI); sense = -1; }
      dirYaw = clamp(dirYaw, -1.05, 1.05);
    }
    if (this.footYaw === null) this.footYaw = s.yaw;
    let off = wrap(this.footYaw - s.yaw);
    if (spd > 0.4) { off = damp(off, dirYaw, 11, dt); this.turning = false; } else {
      if (Math.abs(off) > 0.7) this.turning = true;
      if (this.turning) { off = damp(off, 0, 9, dt); if (Math.abs(off) < 0.06) this.turning = false; }
    }
    off = clamp(off, -1.1, 1.1);
    this.footYaw = s.yaw + off;
    this.hips.rotation.y = off;

    this.stride = damp(this.stride, Math.max(run, this.turning ? 0.28 : 0), 10, dt);
    if (s.ground) this.phase += (spd * 2.55 * sense + (this.turning ? 9 : 0)) * dt;
    const amt = this.stride * (1 - this.airAmt) * (1 - sl), reach = 0.72 * amt * (1 - bent * 0.55);
    this.hips.position.y = 0.86 - 0.43 * bent - 0.045 * amt * (1 - bent) + Math.abs(Math.sin(this.phase)) * 0.05 * amt;
    // deslizando: senta, um pé estendido na frente e o outro dobrado; a cabeça fica onde a do agachado está
    this.hips.position.y += (0.33 - this.hips.position.y) * sl;
    this.hips.position.z = -0.27 * sl;
    this.hips.rotation.z = Math.sin(this.phase) * 0.045 * amt;
    const pose = [[0.16, -0.24], [-0.1, -0.12]]; // base parada, um pé à frente
    for (let i = 0; i < 2; i++) {
      const ph = this.phase + i * Math.PI, leg = this.legs[i], still = 1 - amt;
      const lift = Math.max(0, Math.cos(ph) * sense) ** 1.3;
      leg.hip.rotation.x = 1.25 * bent + Math.sin(ph) * reach + lift * 0.28 * amt + pose[i][0] * still * (1 - bent * 0.5) + this.airAmt * (i ? 0.25 : 0.75);
      leg.knee.rotation.x = -2.0 * bent - (0.16 + lift * 1.25) * amt * (1 - bent * 0.6) + pose[i][1] * still * (1 - bent) - this.airAmt * (i ? 0.6 : 1.15);
      leg.hip.rotation.z = leg.side * (0.05 + 0.1 * bent) * (1 - amt * 0.6);
      if (sl > 0.001) {
        leg.hip.rotation.x += ((i ? 1.72 : 1.38) - leg.hip.rotation.x) * sl;
        leg.knee.rotation.x += ((i ? -1.5 : -0.14) - leg.knee.rotation.x) * sl;
      }
    }

    const breath = Math.sin(now * 0.0019 + this.fall) * 0.012;
    const lean = (-0.3 * bent - clamp(this.fwd * 0.021, -0.07, 0.13)) * (1 - sl) + 0.18 * sl;
    this.torso.rotation.x = lean + breath;
    this.torso.rotation.y = -off + Math.sin(this.phase) * 0.07 * amt;
    this.torso.rotation.z = -clamp(this.lat * 0.018, -0.1, 0.1) - this.hips.rotation.z;
    this.pitch = busy ? damp(this.pitch, -0.95, 10, dt) : damp(this.pitch, s.pitch, 40, dt);
    this.neck.rotation.x = -lean + this.pitch * 0.62;
    this.neck.rotation.y = -Math.sin(this.phase) * 0.07 * amt;
    this.arms.rotation.x = -lean + this.pitch - breath * 2;
    this.arms.rotation.y = -Math.sin(this.phase) * 0.05 * amt;

    // arma, recuo e recarga
    const kick = this.recoil.step(0, dt), h = HOLD[this.kind] || HOLD.rifle;
    this.reloadAmt = damp(this.reloadAmt, s.reloading ? 1 : 0, 12, dt);
    this.reloadT = s.reloading ? this.reloadT + dt : 0;
    const bobY = Math.sin(this.phase * 2) * 0.012 * amt, rl = this.reloadAmt;
    this.gunHolder.position.set(h[0], h[1] + bobY - 0.03 * rl, h[2] + kick);
    this.gunHolder.rotation.set(kick * 1.6 + 0.24 * rl, 0, -0.32 * rl);

    const g = this.gun, hold = g && g.userData.hold, L = this.handL;
    L.visible = true;
    L.rotation.set(0, 0, 0);
    if (this.kind === 'pistol') { L.position.set(h[0] - 0.018, this.gunHolder.position.y - 0.056, h[2] + kick + 0.012); L.rotation.set(0.5, -0.5, 0.55); }
    else if (hold) L.position.set(h[0], this.gunHolder.position.y + hold[1] - 0.004, h[2] + kick + Math.max(-0.22, hold[2]));
    else if (this.kind === 'bomb') { L.position.set(-0.13, this.gunHolder.position.y - 0.01, h[2]); L.rotation.z = -0.5; }
    else { L.position.set(-0.17, -0.2, -0.3); L.rotation.set(0.3, -0.3, -0.9); }
    if (rl > 0.01 && g) {
      const t = (Math.sin(this.reloadT * 4.2 - 1.2) + 1) / 2, m = g.userData.magAt || [0, -0.1, -0.05];
      _a.set(h[0] + m[0] - 0.02, this.gunHolder.position.y + m[1] * 0.8, h[2] + m[2]);
      _b.set(-0.1, -0.36, -0.17);
      L.position.lerp(_c.copy(_a).lerp(_b, t), rl);
    }
    // ombros acompanham o tronco virado
    const tw = this.chest.rotation.y;
    for (const l of this.limbs) {
      _d.set(Math.cos(tw) * 0.19 * l.side, 0, -Math.sin(tw) * 0.19 * l.side);
      const sh = l.shoulder || (l.shoulder = new THREE.Vector3());
      sh.copy(_d);
      const hd = l.hand || (l.hand = new THREE.Vector3()), pole = l.pole || (l.pole = new THREE.Vector3());
      if (l.side > 0) { hd.set(h[0] + 0.014, this.gunHolder.position.y - 0.05, h[2] + kick + 0.085); pole.set(0.75, -1, 0.2); } else {
        hd.set(-0.02, -0.034, 0.055).applyEuler(L.rotation).add(L.position); pole.set(-0.65, -1, 0.1);
      }
      solveArm(l.upper, l.lower, sh, hd, pole);
    }
  }
}

// ---------- viewmodel (1ª pessoa) ----------

// [x, y, z, rotX, rotY] do punho da arma relativo à câmera do viewmodel
const VM_OFFSET = {
  pistol: [0.115, -0.125, -0.4, 0.02, 0.05],
  smg: [0.13, -0.15, -0.38, 0.02, 0.045],
  rifle: [0.135, -0.16, -0.4, 0.02, 0.04],
  shotgun: [0.135, -0.155, -0.4, 0.02, 0.04],
  sniper: [0.135, -0.17, -0.4, 0.02, 0.035],
  knife: [0.16, -0.14, -0.37, 0.3, 0.22],
  grenade: [0.15, -0.13, -0.36, 0, 0.1],
  bomb: [0.0, -0.17, -0.4, 0.55, 0],
};

const FIST = new THREE.Vector3(0.008, -0.046, 0.024); // centro da mão fechada, onde fica o que ela segura
// Quanto tempo o ferrolho leva: termina antes do próximo tiro
export const boltTime = (w) => w.rate * 0.88;
// Braços prontos por tipo de pega; a cor da manga é do time.
const armCache = new Map();
function bakedArms(kind, hold, sleeve) {
  const key = `${kind}|${hold}`;
  let a = armCache.get(key);
  if (!a) {
    const r = new Kit(), l = new Kit();
    if (kind === 'bomb') {
      r.add(rbox(0.05, 0.03, 0.09, 0.014), MAT.glove, 0.124, -0.02, 0.012, 0, 0, 0.3);
      for (let i = 0; i < 4; i++) r.chain([MAT.glove, MAT.skin, MAT.skin], 0.0112, 0.0085, [[0.14, -0.018, 0.042 - i * 0.021], [0.13, 0.012, 0.038 - i * 0.021], [0.108, 0.026, 0.036 - i * 0.021], [0.09, 0.022, 0.034 - i * 0.021]]);
      forearm(r, [0.13, -0.034, 0.055], [0.25, -0.24, 0.4], sleeve);
      l.add(rbox(0.05, 0.03, 0.09, 0.014), MAT.glove, -0.124, -0.02, 0.012, 0, 0, -0.3);
      for (let i = 0; i < 4; i++) l.chain([MAT.glove, MAT.skin, MAT.skin], 0.0112, 0.0085, [[-0.14, -0.018, 0.042 - i * 0.021], [-0.13, 0.012, 0.038 - i * 0.021], [-0.108, 0.026, 0.036 - i * 0.021], [-0.09, 0.022, 0.034 - i * 0.021]]);
      forearm(l, [-0.13, -0.034, 0.055], [-0.25, -0.24, 0.4], sleeve);
    } else {
      gripHand(r, 1, 1, kind !== 'knife' && kind !== 'grenade');
      const far = kind === 'knife' || kind === 'grenade';
      forearm(r, [0.014, -0.06, 0.088], far ? [0.2, -0.5, 0.95] : [0.1, -0.27, 0.46], sleeve);
      if (kind === 'pistol') {
        gripHand(l, -1, 1.1, false, -0.008);
        forearm(l, [-0.022, -0.082, 0.082], [-0.2, -0.27, 0.42], sleeve);
      } else if (hold) {
        supportHand(l);
        forearm(l, [-0.022, -0.04, 0.058], [-0.17, -0.27, 0.47], sleeve);
      }
    }
    a = { r: r.bake(), l: l.bake() };
    if (kind === 'sniper') { // a mesma mão, sem o dedo no gatilho, para puxar o ferrolho
      const f = new Kit();
      boltHand(f);
      forearm(f, [0.013, -0.056, 0.082], [0.1, -0.27, 0.46], sleeve);
      a.fist = f.bake();
    }
    armCache.set(key, a);
  }
  return a;
}

const meshes = (list, into) => { for (const { geo, mat } of list) into.add(new THREE.Mesh(geo, mat)); return into; };

export class ViewModel {
  constructor(env = null) {
    this.scene = new THREE.Scene();
    this.scene.environment = env;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.01, 20);
    this.hemi = new THREE.HemisphereLight(0xdde8ff, 0x8a6b4c, env ? 1.1 : 2.4);
    this.scene.add(this.hemi);
    const d = new THREE.DirectionalLight(0xfff0d6, 2.7);
    d.position.set(-0.6, 1, 0.55);
    this.scene.add(d);
    const rim = new THREE.DirectionalLight(0xbcd4ff, 0.9);
    rim.position.set(0.9, 0.35, -0.7);
    this.scene.add(rim);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.holder = new THREE.Group();
    this.root.add(this.holder);
    this.sleeve = std(0xc4742f, 0.92);
    this.flash = flashSprite({ depthTest: false });
    this.flash.scale.setScalar(0.22);
    this.flash.visible = false;
    this.flash.renderOrder = 10;
    this.flashUntil = 0;
    this.wid = null;
    this.gun = null;
    this.left = null;
    this.kind = 'pistol';
    this.drawT = 1; this.drawDur = 0.5;
    this.reloadT = 0; this.reloadDur = 0; this.reloading = false; this.reloadAmt = 0;
    this.swingT = 1; this.swingAlt = false;
    this.primeT = 0; this.primed = false;
    this.throwT = 1;
    this.bobT = 0; this.bobAmt = 0;
    this.slideT = 1; this.chambered = true;
    // cápsula que pula da culatra
    this.shell = new THREE.Group();
    this.shell.add(new THREE.Mesh(rod(0.006, -0.026, 0.026, 0.0052), new THREE.MeshStandardMaterial({ color: 0xd2a24c, roughness: 0.3, metalness: 0.8 })));
    this.shell.visible = false;
    this.shellV = new THREE.Vector3();
    this.scene.add(this.shell);
    this.aim = 0; // 0 = arma ao lado, 1 = olho na mira
    this.air = 0; this.idle = 0;
    // molas: atraso da mira, inércia do corpo, recuo
    this.swayYaw = new Spring(130, 0.62); this.swayPitch = new Spring(130, 0.62);
    this.moveX = new Spring(75, 0.8); this.moveZ = new Spring(75, 0.8); this.moveY = new Spring(120, 0.6);
    this.back = new Spring(330, 0.62); this.rise = new Spring(230, 0.6); this.twist = new Spring(260, 0.5);
    this.visible = true;
  }

  // Monta tudo uma vez, para a primeira troca de arma não engasgar
  warmup() {
    const g = new THREE.Group();
    for (const id of GUN_IDS) {
      const gun = buildGun(id), kind = kindOf(id), a = bakedArms(kind, !!gun.userData.hold, this.sleeve);
      g.add(gun);
      meshes(a.r, g); meshes(a.l, g);
    }
    g.position.set(0, 0, -3);
    g.scale.setScalar(0.01);
    return g;
  }

  setTeam(team) {
    this.sleeve.color.set(team === 'def' ? 0x3a69ab : 0xb96f34);
  }

  setWeapon(wid, drawDur = 0.5) {
    this.wid = wid;
    if (this.gun) this.holder.remove(this.gun);
    this.kind = kindOf(wid);
    this.gun = buildGun(wid);
    const a = bakedArms(this.kind, !!this.gun.userData.hold, this.sleeve);
    this.right = meshes(a.r, new THREE.Group());
    this.gun.add(this.right);
    this.fist = a.fist ? meshes(a.fist, new THREE.Group()) : null;
    if (this.fist) { this.fist.visible = false; this.gun.add(this.fist); }
    this.chambered = true;
    this.shell.visible = false;
    this.left = meshes(a.l, new THREE.Group());
    this.gun.add(this.left);
    if (this.kind === 'grenade') for (const n of ['body']) this.gun.getObjectByName(n).position.set(-0.004, -0.04, 0.004);
    const hold = this.gun.userData.hold;
    this.leftHome = hold && this.kind !== 'pistol' ? new THREE.Vector3(...hold) : new THREE.Vector3();
    this.left.position.copy(this.leftHome);
    this.holder.add(this.gun);
    this.gun.add(this.flash);
    this.flash.position.copy(this.gun.userData.muzzle);
    const o = VM_OFFSET[this.kind] || VM_OFFSET.pistol;
    this.holder.position.set(o[0], o[1], o[2]);
    this.holder.rotation.set(o[3], o[4], 0);
    this.home = o;
    this.aim = 0;
    this.drawT = 0; this.drawDur = Math.max(0.2, drawDur);
    this.reloading = false; this.reloadT = 0; this.reloadAmt = 0;
    this.swingT = 1; this.primeT = 0; this.primed = false; this.throwT = 1; this.slideT = 1;
    this.gun.visible = true;
  }

  fire(now, left = 1) {
    if (this.kind === 'knife' || this.kind === 'grenade' || this.kind === 'bomb') return;
    const heavy = this.kind === 'sniper' || this.kind === 'shotgun', big = heavy || this.wid === 'cascavel';
    this.back.v += big ? 2.1 : this.kind === 'pistol' ? 1.15 : 0.95;
    this.rise.v += big ? 3.6 : this.kind === 'pistol' ? 2.2 : 0.8;
    this.twist.v += (Math.random() - 0.5) * (big ? 2.4 : 1.4);
    this.slideT = 0; this.chambered = left > 0;
    this.flash.visible = true;
    this.flash.material.rotation = Math.random() * Math.PI;
    this.flash.scale.setScalar((heavy ? 0.34 : 0.2 + Math.random() * 0.06) * (1 - this.aim * 0.5));
    this.flashUntil = now + 45;
  }

  startReload(dur) { this.reloading = true; this.reloadT = 0; this.reloadDur = dur; }
  stopReload() { this.reloading = false; }
  swing(alt) { this.swingT = 0; this.swingAlt = alt; }
  prime() { this.primed = true; }
  throwIt() { this.primed = false; this.throwT = 0; }
  landed(v) { this.moveY.v -= Math.min(1, v / 9) * 0.62; }
  jumped() { this.moveY.v -= 0.2; }

  // o: { aim, speed, ground, dx, dy (radianos girados no quadro), fwd, lat, vy (m/s), crouch }
  update(dt, now, o) {
    if (this.flash.visible && now > this.flashUntil) this.flash.visible = false;
    this.root.visible = this.visible;
    if (!this.gun || dt <= 0) return;

    // a arma fica para trás do giro e alcança, sem depender do FPS
    const yawV = clamp(o.dx / dt, -9, 9), pitV = clamp(o.dy / dt, -7, 7);
    const sYaw = this.swayYaw.step(-yawV * 0.0125, dt), sPit = this.swayPitch.step(-pitV * 0.0115, dt);

    const run = Math.min(1, o.speed / 5.5);
    this.air = damp(this.air, o.ground ? 0 : 1, 10, dt);
    this.bobAmt = damp(this.bobAmt, (o.ground ? run : run * 0.12) * (1 - o.slide), 9, dt);
    this.bobT += dt * (1.2 + o.speed * 1.62);
    const w = this.bobAmt, bobX = Math.sin(this.bobT) * 0.0105 * w, bobY = (Math.cos(this.bobT * 2) - 1) * 0.0046 * w;
    this.idle += dt;
    const calm = 1 - w, br = Math.sin(this.idle * 1.7) * 0.0016 * calm, br2 = Math.sin(this.idle * 0.9) * 0.0022 * calm;

    const mx = this.moveX.step(clamp(-o.lat * 0.0026, -0.018, 0.018), dt);
    const mz = this.moveZ.step(clamp(o.fwd * 0.0032, -0.014, 0.02), dt);
    const my = this.moveY.step(clamp(-o.vy * 0.0042, -0.03, 0.03) * this.air - 0.012 * o.crouch, dt);
    const back = this.back.step(0, dt), rise = this.rise.step(0, dt), twist = this.twist.step(0, dt);

    if (this.drawT < 1) this.drawT = Math.min(1, this.drawT + dt / this.drawDur);
    if (this.reloading) this.reloadT = Math.min(1, this.reloadT + dt / Math.max(0.1, this.reloadDur));
    this.reloadAmt = damp(this.reloadAmt, this.reloading && this.reloadT < 0.9 ? 1 : 0, 9, dt);
    if (this.swingT < 1) this.swingT = Math.min(1, this.swingT + dt / (this.swingAlt ? 0.55 : 0.34));
    if (this.throwT < 1) this.throwT = Math.min(1, this.throwT + dt / 0.45);
    this.primeT = damp(this.primeT, this.primed ? 1 : 0, 12, dt);

    // mirando: a linha de mira da arma vai para o centro exato da tela e o balanço quase some,
    // para a ponta da mira continuar mostrando onde a bala vai
    const sight = this.gun.userData.sight, home = this.home;
    this.aim = damp(this.aim, o.aim && sight ? 1 : 0, 17, dt);
    if (this.aim < 0.001) this.aim = 0; else if (this.aim > 0.999) this.aim = 1;
    const am = smooth(this.aim), q = 1 - am * 0.94;
    if (sight) {
      this.holder.position.set(home[0] * (1 - am), home[1] + (-sight[0] - home[1]) * am, home[2] + (-sight[1] - home[2]) * am);
      this.holder.rotation.set(home[3] * (1 - am), home[4] * (1 - am), 0);
    }
    const fov = 62 + ((sight && sight[2]) || 38) * am - 62 * am; // a arma chega perto do olho
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    const e = 1 - this.drawT, draw = 1 - e * e * e, up = 1 - draw, rl = this.reloadAmt;
    const r = this.root;
    r.position.set((bobX + mx + sYaw * 0.13) * q, (bobY + my + br - sPit * 0.1) * q - up * 0.24 - rl * 0.028, back * (1 - am * 0.45) + mz * q + up * 0.05);
    r.rotation.set((sPit + rise + br2 - my * 0.7) * q - up * 0.85 + rl * 0.16, (sYaw - mx * 0.6) * q + up * 0.3 + rl * 0.1, (twist + mx * 2.4 - sYaw * 0.5 + bobX * 0.9) * (1 - am * 0.75) - up * 0.35 - rl * 0.36);

    if (o.slide > 0.001) { // deitada para o lado, como quem se apoia no deslize
      const k = o.slide * (1 - am);
      r.position.x -= 0.02 * k;
      r.position.y -= 0.012 * k;
      r.rotation.z += 0.3 * k;
    }

    this.animateReload(rl);
    this.animateSlide(dt);
    this.animateShell(dt);

    if (this.kind === 'knife' && this.swingT < 1) {
      const t = this.swingT;
      if (this.swingAlt) { // estocada: recolhe e avança
        const wind = span(t, 0, 0.2) * (1 - span(t, 0.2, 0.36)), hit = span(t, 0.2, 0.36) * (1 - span(t, 0.45, 1));
        r.position.z += wind * 0.07 - hit * 0.2;
        r.position.x -= hit * 0.07;
        r.rotation.x += wind * 0.25 - hit * 0.12;
        r.rotation.y += hit * 0.2;
      } else { // corte em arco
        const hit = span(t, 0, 0.42), ret = span(t, 0.5, 1), a = hit * (1 - ret);
        r.rotation.y += Math.sin(t * Math.PI) * 0.25 + a * 0.75;
        r.rotation.z += a * 0.95;
        r.position.x -= a * 0.13;
        r.position.z -= Math.sin(Math.min(1, t * 1.7) * Math.PI) * 0.09;
        r.position.y += Math.sin(t * Math.PI) * 0.02;
      }
    }
    if (this.kind === 'grenade') {
      r.position.z += this.primeT * 0.07;
      r.position.y += this.primeT * 0.03;
      r.rotation.x += this.primeT * 0.42;
      if (this.throwT < 1) {
        const t = this.throwT, a = span(t, 0, 0.35) * (1 - span(t, 0.6, 1));
        r.position.z -= a * 0.22;
        r.position.y -= t * 0.12;
        r.rotation.x -= a * 1.15;
        this.gun.getObjectByName('body').visible = t < 0.25;
        if (t > 0.92) this.gun.visible = false;
      }
    }
  }

  // Mão esquerda solta o cano, puxa o carregador, encaixa outro e volta
  animateReload(rl) {
    const g = this.gun, m = g.userData.mag, L = this.left, at = g.userData.magAt;
    if (!L) return;
    L.position.copy(this.leftHome);
    L.rotation.set(0, 0, 0);
    m.position.set(0, 0, 0);
    m.visible = true;
    if (!at || (rl < 0.004 && !this.reloading)) return;
    const pistol = this.kind === 'pistol', t = this.reloadT;
    // ponto da mão na base do carregador (a mão da pistola tem outra origem)
    const px = at[0] - this.leftHome.x, py = at[1] - this.leftHome.y + (pistol ? 0.02 : 0.03), pz = at[2] - this.leftHome.z;
    if (g.userData.shells) {
      const per = 0.5, cyc = ((t * this.reloadDur) % per) / per, push = span(cyc, 0.35, 0.8);
      const a = this.reloading ? span(t * this.reloadDur, 0, 0.3) : 0, k = a * rl;
      L.position.x += (px - 0.01) * k;
      L.position.y += (py - 0.1 + push * 0.1) * k;
      L.position.z += (pz + 0.05 * (1 - push)) * k;
      return;
    }
    const reach = span(t, 0.06, 0.22) * (1 - span(t, 0.7, 0.86));
    const out = span(t, 0.24, 0.4) * (1 - span(t, 0.5, 0.66));
    const tap = Math.sin(clamp((t - 0.66) / 0.08, 0, 1) * Math.PI) * 0.012;
    const drop = out * 0.26;
    L.position.x += (px - out * 0.05) * reach;
    L.position.y += (py - drop + tap) * reach;
    L.position.z += (pz + out * 0.05) * reach;
    L.rotation.x = -0.25 * reach;
    if (t > 0.24 && t < 0.68) {
      m.position.set(-out * 0.05, -drop + tap, out * 0.05);
      m.rotation.x = -out * 0.25;
    } else m.rotation.x = 0;
    m.visible = !(t > 0.4 && t < 0.49);
  }

  // Ferrolho dos rifles de precisão: a mão sai do punho, destrava a alavanca, puxa (a cápsula pula),
  // empurra a próxima bala para dentro, trava e volta para o gatilho
  animateBolt(t, was) {
    const g = this.gun, b = g.userData.bolt, s = g.userData.slide;
    if (this.reloading) { // depois de trocar o carregador, engatilha
      t = this.reloadT > 0.7 ? clamp(0.06 + (this.reloadT - 0.7) / 0.27, 0, 1) : t;
      if (this.reloadT > 0.5) this.chambered = true;
    }
    const hand = span(t, 0.08, 0.24) * (1 - span(t, 0.84, 1));
    const lift = span(t, 0.24, 0.35) * (1 - span(t, 0.73, 0.82)), pull = span(t, 0.36, 0.5) * (1 - span(t, 0.58, 0.72));
    const a = lift * 0.95, sn = Math.sin(a), cs = Math.cos(a);
    s.rotation.z = a; // gira no próprio eixo, não no do punho
    s.position.set(sn * b.y, b.y - cs * b.y, pull * b.pull);
    g.userData.round.visible = this.chambered;
    g.userData.round.position.y = -0.006 * (1 - span(t, 0.44, 0.56));

    // a mão acompanha a bolinha da alavanca
    const F = this.fist, R = this.right, dy = b.ball[1] - b.y;
    F.visible = hand > 0.02;
    R.visible = !F.visible;
    if (F.visible) {
      _a.set(b.ball[0] * cs - dy * sn, b.y + b.ball[0] * sn + dy * cs, b.ball[2] + pull * b.pull);
      _b.copy(FIST).lerp(_a, hand);
      _b.x += Math.sin(hand * Math.PI) * 0.035; // contorna a coronha
      F.rotation.set(0, 0, hand * (0.55 + lift * 0.35));
      F.position.copy(_b).sub(_c.copy(FIST).applyEuler(F.rotation));
    }
    // deita a arma para mostrar a culatra
    const show = span(t, 0.12, 0.34) * (1 - span(t, 0.74, 0.98)) * (this.reloading ? 0.4 : 1);
    this.root.rotation.z += show * 0.3;
    this.root.rotation.x += pull * 0.045 + show * 0.05;
    this.root.position.x -= show * 0.085;
    this.root.position.z -= show * 0.03;

    if (was < 0.47 && this.slideT >= 0.47) {
      g.updateWorldMatrix(true, false);
      this.shell.position.set(...b.port).applyMatrix4(g.matrixWorld);
      g.getWorldQuaternion(this.shell.quaternion);
      this.shell.scale.setScalar(b.shell / 0.0135);
      this.shellV.set(0.55 + Math.random() * 0.15, 0.95, 0.12);
      this.shell.visible = true;
    }
  }

  animateShell(dt) {
    const c = this.shell;
    if (!c.visible) return;
    this.shellV.y -= 4.6 * dt;
    c.position.addScaledVector(this.shellV, dt);
    c.rotateX(13 * dt); c.rotateY(7 * dt);
    if (c.position.y < -0.7) c.visible = false;
  }

  // Ferrolho da pistola, bombeio da 12 e ferrolho dos rifles de precisão
  animateSlide(dt) {
    const g = this.gun, s = g.userData.slide, k = this.kind;
    if (!s.children.length) return;
    const dur = k === 'shotgun' ? 0.75 : k === 'sniper' ? boltTime(WEAPONS[this.wid]) : 0.13, was = this.slideT;
    if (this.slideT < 1) this.slideT = Math.min(1, this.slideT + dt / dur);
    const t = this.slideT;
    s.position.set(0, 0, 0);
    s.rotation.set(0, 0, 0);
    if (k === 'shotgun') {
      const p = span(t, 0.3, 0.55) * (1 - span(t, 0.62, 0.85));
      s.position.z = p * 0.1;
      if (!this.reloading) this.left.position.z += p * 0.1;
      this.root.rotation.x += p * 0.03;
    } else if (k === 'sniper') {
      this.animateBolt(t, was);
    } else {
      let p = Math.sin(Math.min(1, t) * Math.PI);
      // puxa o ferrolho no fim da recarga
      if (this.reloading) p = Math.max(p, span(this.reloadT, 0.82, 0.88) * (1 - span(this.reloadT, 0.89, 0.93)));
      s.position.z = p * (k === 'pistol' ? 0.036 : 0.05);
    }
  }
}

// ---------- outros objetos ----------

export function buildBombModel() {
  const g = buildGun('bomb');
  g.scale.setScalar(1.6);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
  light.position.set(0.076, 0.05, 0.05);
  g.add(light);
  g.userData.light = light;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function buildNadeModel(type) {
  const g = buildGun(type);
  g.scale.setScalar(1.3);
  return g;
}

export function buildItemModel(wid) {
  const g = new THREE.Group();
  const gun = buildGun(wid);
  if (wid === 'bomb') gun.scale.setScalar(1.6);
  else {
    gun.rotation.z = Math.PI / 2;
    gun.scale.setScalar(1.15);
  }
  g.add(gun);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
