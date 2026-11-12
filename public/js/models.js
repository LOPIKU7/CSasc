// Modelos low-poly feitos de caixas: jogadores, armas (3Âª e 1Âª pessoa), bomba, granadas.
import * as THREE from 'three';
import { WEAPONS } from '/shared/weapons.js';
import { TEAM_INFO } from '/shared/constants.js';

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

export const MAT = {
  dark: lam(0x3a3c42),
  mid: lam(0x4b4e54),
  light: lam(0xa3a7ad),
  poly: lam(0x2a2a2f),
  wood: lam(0x7a4a24),
  woodLight: lam(0x9a6534),
  olive: lam(0x4f5a34),
  tan: lam(0xb59a6a),
  green: lam(0x3e4c38),
  skin: lam(0xc69a76),
  glove: lam(0x2a2925),
  nade: lam(0x4b5a2d),
  flashNade: lam(0x7b8a99),
  smokeNade: lam(0x6b6f5a),
  red: lam(0xb3261e),
  screen: new THREE.MeshBasicMaterial({ color: 0x5dff7a }),
  lens: new THREE.MeshBasicMaterial({ color: 0x0c1a24 }),
};

const boxGeoCache = new Map();
function boxGeo(w, h, d) {
  const k = `${w}|${h}|${d}`;
  let g = boxGeoCache.get(k);
  if (!g) { g = new THREE.BoxGeometry(w, h, d); boxGeoCache.set(k, g); }
  return g;
}

function B(parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function C(parent, r, len, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// Caixa ligando dois pontos (no espaÃ§o do pai)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
function limb(parent, t, from, to, mat) {
  _a.set(...from);
  _b.set(...to);
  const len = _a.distanceTo(_b);
  const m = new THREE.Mesh(boxGeo(t, t, len), mat);
  m.position.copy(_a).add(_b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(_z, _b.sub(_a).normalize());
  parent.add(m);
  return m;
}

// ---------- armas (origem no punho, cano para -Z) ----------

const GUN_BUILDERS = {
  vespa(g) {
    B(g, 0.034, 0.038, 0.19, 0, 0.036, -0.055, MAT.dark);
    B(g, 0.03, 0.026, 0.15, 0, 0.004, -0.045, MAT.poly);
    B(g, 0.03, 0.105, 0.046, 0, -0.046, 0.014, MAT.poly, 0.22);
    B(g, 0.01, 0.012, 0.012, 0, 0.06, -0.14, MAT.dark);
    return [0, 0.036, -0.155];
  },
  cascavel(g) {
    B(g, 0.042, 0.05, 0.25, 0, 0.04, -0.075, MAT.light);
    B(g, 0.03, 0.012, 0.22, 0, 0.071, -0.075, MAT.mid);
    B(g, 0.036, 0.03, 0.17, 0, 0.0, -0.05, MAT.dark);
    B(g, 0.036, 0.115, 0.05, 0, -0.05, 0.016, MAT.wood, 0.2);
    return [0, 0.045, -0.205];
  },
  marimbondo(g) {
    B(g, 0.05, 0.07, 0.32, 0, 0.02, -0.09, MAT.poly);
    B(g, 0.026, 0.026, 0.13, 0, 0.03, -0.31, MAT.dark);
    B(g, 0.032, 0.17, 0.045, 0, -0.1, -0.13, MAT.dark, -0.08);
    B(g, 0.035, 0.1, 0.042, 0, -0.06, 0.03, MAT.poly, 0.25);
    B(g, 0.03, 0.05, 0.17, 0, 0.0, 0.16, MAT.mid);
    B(g, 0.012, 0.02, 0.02, 0, 0.065, -0.2, MAT.dark);
    return [0, 0.03, -0.38];
  },
  trovao(g) {
    B(g, 0.034, 0.034, 0.62, 0, 0.04, -0.29, MAT.dark);
    B(g, 0.03, 0.03, 0.46, 0, 0.005, -0.24, MAT.mid);
    B(g, 0.05, 0.05, 0.17, 0, 0.0, -0.33, MAT.woodLight);
    B(g, 0.05, 0.075, 0.2, 0, 0.02, 0.0, MAT.dark);
    B(g, 0.036, 0.1, 0.045, 0, -0.055, 0.06, MAT.wood, 0.3);
    B(g, 0.045, 0.085, 0.3, 0, -0.01, 0.24, MAT.wood, -0.08);
    return [0, 0.04, -0.6];
  },
  onca(g) {
    B(g, 0.05, 0.08, 0.36, 0, 0.02, -0.05, MAT.dark);
    B(g, 0.056, 0.06, 0.22, 0, 0.01, -0.33, MAT.wood);
    B(g, 0.022, 0.022, 0.2, 0, 0.025, -0.53, MAT.dark);
    B(g, 0.012, 0.04, 0.012, 0, 0.06, -0.6, MAT.dark);
    B(g, 0.036, 0.12, 0.06, 0, -0.08, -0.13, MAT.mid, -0.2);
    B(g, 0.034, 0.1, 0.058, 0, -0.17, -0.1, MAT.mid, -0.55);
    B(g, 0.036, 0.1, 0.045, 0, -0.06, 0.05, MAT.poly, 0.28);
    B(g, 0.045, 0.08, 0.3, 0, -0.01, 0.27, MAT.wood, -0.06);
    return [0, 0.025, -0.64];
  },
  gaviao(g) {
    B(g, 0.05, 0.08, 0.36, 0, 0.02, -0.05, MAT.poly);
    B(g, 0.02, 0.035, 0.16, 0, 0.08, -0.06, MAT.dark);
    B(g, 0.058, 0.062, 0.26, 0, 0.012, -0.35, MAT.dark);
    B(g, 0.022, 0.022, 0.18, 0, 0.025, -0.56, MAT.mid);
    B(g, 0.034, 0.16, 0.056, 0, -0.1, -0.11, MAT.dark, -0.08);
    B(g, 0.036, 0.1, 0.045, 0, -0.06, 0.05, MAT.poly, 0.28);
    B(g, 0.04, 0.09, 0.28, 0, -0.005, 0.25, MAT.mid);
    return [0, 0.025, -0.66];
  },
  coruja(g) {
    B(g, 0.045, 0.06, 0.3, 0, 0.015, -0.04, MAT.dark);
    B(g, 0.024, 0.024, 0.55, 0, 0.025, -0.45, MAT.dark);
    C(g, 0.026, 0.26, 0, 0.085, -0.06, MAT.poly);
    C(g, 0.03, 0.04, 0, 0.085, -0.2, MAT.poly);
    B(g, 0.03, 0.1, 0.05, 0, -0.07, -0.08, MAT.dark);
    B(g, 0.04, 0.085, 0.32, 0, -0.02, 0.24, MAT.olive, -0.05);
    return [0, 0.025, -0.73];
  },
  harpia(g) {
    B(g, 0.055, 0.075, 0.36, 0, 0.015, -0.03, MAT.green);
    B(g, 0.032, 0.032, 0.66, 0, 0.03, -0.52, MAT.dark);
    B(g, 0.046, 0.046, 0.08, 0, 0.03, -0.86, MAT.dark);
    C(g, 0.034, 0.34, 0, 0.1, -0.06, MAT.poly);
    C(g, 0.042, 0.05, 0, 0.1, -0.25, MAT.poly);
    C(g, 0.04, 0.05, 0, 0.1, 0.12, MAT.poly);
    B(g, 0.036, 0.11, 0.07, 0, -0.08, -0.1, MAT.dark);
    B(g, 0.052, 0.12, 0.38, 0, -0.03, 0.27, MAT.green, -0.04);
    return [0, 0.03, -0.92];
  },
  knife(g) {
    B(g, 0.03, 0.032, 0.11, 0, 0, 0.02, MAT.poly);
    B(g, 0.06, 0.014, 0.014, 0, 0, -0.04, MAT.mid);
    B(g, 0.007, 0.036, 0.19, 0, 0.004, -0.14, MAT.light);
    B(g, 0.006, 0.02, 0.05, 0, 0.012, -0.245, MAT.light);
    return [0, 0, -0.26];
  },
  he(g) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), MAT.nade);
    m.scale.set(1, 1.2, 1);
    g.add(m);
    B(g, 0.02, 0.03, 0.02, 0, 0.055, 0, MAT.mid);
    B(g, 0.012, 0.07, 0.016, 0.03, 0.03, 0, MAT.mid, 0, 0, -0.2);
    return [0, 0, 0];
  },
  flash(g) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 10), MAT.flashNade);
    g.add(m);
    B(g, 0.02, 0.025, 0.02, 0, 0.065, 0, MAT.mid);
    B(g, 0.012, 0.08, 0.016, 0.032, 0.02, 0, MAT.mid);
    return [0, 0, 0];
  },
  smoke(g) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 10), MAT.smokeNade);
    g.add(m);
    B(g, 0.02, 0.025, 0.02, 0, 0.07, 0, MAT.mid);
    B(g, 0.012, 0.08, 0.016, 0.034, 0.02, 0, MAT.mid);
    return [0, 0, 0];
  },
  bomb(g) {
    B(g, 0.22, 0.09, 0.15, 0, 0, 0, MAT.tan);
    B(g, 0.09, 0.012, 0.06, -0.04, 0.05, 0, MAT.screen);
    B(g, 0.06, 0.012, 0.06, 0.06, 0.05, 0, MAT.dark);
    B(g, 0.2, 0.02, 0.02, 0, 0.03, 0.07, MAT.red);
    return [0, 0, 0];
  },
};

export function buildGun(wid) {
  const g = new THREE.Group();
  const fn = GUN_BUILDERS[wid] || GUN_BUILDERS.knife;
  const muzzle = fn(g);
  g.userData.muzzle = new THREE.Vector3(...muzzle);
  return g;
}

// ---------- jogador (3Âª pessoa) ----------

const flashTexCache = { tex: null };
export function setFlashTexture(t) { flashTexCache.tex = t; }

export class PlayerModel {
  constructor(team) {
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.mBody = lam(0xffffff);
    this.mVest = lam(0xffffff);
    this.mHead = lam(0xffffff);
    const pants = lam(0x3c3a33), boots = lam(0x1e1b17);

    this.hips = new THREE.Group();
    this.hips.position.y = 0.86;
    this.root.add(this.hips);

    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.115, 0, 0);
      this.hips.add(hip);
      B(hip, 0.17, 0.46, 0.2, 0, -0.22, 0, pants);
      const knee = new THREE.Group();
      knee.position.y = -0.44;
      hip.add(knee);
      B(knee, 0.15, 0.42, 0.17, 0, -0.21, 0, pants);
      B(knee, 0.17, 0.1, 0.28, 0, -0.39, -0.04, boots);
      this.legs.push({ hip, knee, side });
    }

    this.torso = new THREE.Group();
    this.hips.add(this.torso);
    B(this.torso, 0.5, 0.64, 0.3, 0, 0.32, 0, this.mBody);
    B(this.torso, 0.53, 0.4, 0.33, 0, 0.38, 0, this.mVest);
    B(this.torso, 0.51, 0.06, 0.31, 0, 0.03, 0, pants);

    this.neck = new THREE.Group();
    this.neck.position.y = 0.64;
    this.torso.add(this.neck);
    B(this.neck, 0.24, 0.27, 0.26, 0, 0.135, 0, MAT.skin);
    B(this.neck, 0.27, 0.11, 0.29, 0, 0.235, 0, this.mHead);
    B(this.neck, 0.2, 0.05, 0.02, 0, 0.15, -0.135, MAT.poly);

    this.arms = new THREE.Group();
    this.arms.position.y = 0.52;
    this.torso.add(this.arms);
    limb(this.arms, 0.11, [0.27, 0.02, 0], [0.1, -0.12, -0.3], this.mBody);
    limb(this.arms, 0.11, [-0.27, 0.02, 0], [0.0, -0.08, -0.46], this.mBody);
    B(this.arms, 0.08, 0.08, 0.08, 0.09, -0.13, -0.31, MAT.glove);
    B(this.arms, 0.08, 0.08, 0.08, 0.0, -0.09, -0.47, MAT.glove);
    this.gunHolder = new THREE.Group();
    this.gunHolder.position.set(0.09, -0.11, -0.32);
    this.arms.add(this.gunHolder);

    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexCache.tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    this.flash.scale.set(0.5, 0.5, 0.5);
    this.flash.visible = false;
    this.flashUntil = 0;

    this.wid = null;
    this.gun = null;
    this.walkPhase = 0;
    this.deadT = 0;
    this.dead = false;
    this.setTeam(team);
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  }

  setTeam(team) {
    this.team = team;
    const base = new THREE.Color(team === 'def' ? 0x3a6fb8 : 0xc4742f);
    this.mBody.color.copy(base);
    this.mVest.color.copy(base).multiplyScalar(0.55);
    this.mHead.color.set(team === 'def' ? 0x26354a : 0x5a3a22);
  }

  setWeapon(wid) {
    if (wid === this.wid) return;
    this.wid = wid;
    if (this.gun) this.gunHolder.remove(this.gun);
    this.gun = buildGun(wid);
    this.gun.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (wid === 'bomb') this.gun.position.set(-0.05, -0.05, -0.05);
    this.gunHolder.add(this.gun);
    this.gun.add(this.flash);
    this.flash.position.copy(this.gun.userData.muzzle);
  }

  muzzleFlash(now) {
    this.flash.visible = true;
    this.flash.material.rotation = Math.random() * Math.PI;
    this.flashUntil = now + 55;
  }

  muzzleWorld(out) {
    if (!this.gun) return out.copy(this.root.position).setY(this.root.position.y + 1.4);
    this.root.updateMatrixWorld(true);
    return out.copy(this.gun.userData.muzzle).applyMatrix4(this.gun.matrixWorld);
  }

  // s: { x,y,z,yaw,pitch,crouch,speed,ground,alive,planting,defusing }
  update(dt, s, now) {
    this.root.position.set(s.x, s.y, s.z);
    this.root.rotation.y = s.yaw;
    if (!s.alive) {
      if (!this.dead) { this.dead = true; this.deadT = 0; }
      this.deadT = Math.min(1, this.deadT + dt * 2.4);
      const e = 1 - Math.pow(1 - this.deadT, 3);
      this.root.rotation.x = e * Math.PI / 2;
      this.root.position.y = s.y + e * 0.12;
      this.flash.visible = false;
      return;
    }
    this.dead = false;
    this.root.rotation.x = 0;
    const c = s.crouch;
    const bent = s.planting || s.defusing ? 1 : c;
    const moveAmt = Math.min(1, s.speed / 5.5);
    if (s.ground) this.walkPhase += s.speed * dt * 2.3;
    const swing = Math.sin(this.walkPhase) * 0.6 * moveAmt * (1 - bent * 0.5);
    this.hips.position.y = 0.86 + (0.43 - 0.86) * bent;
    const thigh = 1.25 * bent;
    const knee = -2.0 * bent;
    const air = s.ground ? 0 : 1;
    this.legs[0].hip.rotation.x = thigh + swing + air * 0.5;
    this.legs[1].hip.rotation.x = thigh - swing + air * 0.2;
    this.legs[0].knee.rotation.x = knee - Math.max(0, -Math.sin(this.walkPhase)) * 0.7 * moveAmt - air * 0.8;
    this.legs[1].knee.rotation.x = knee - Math.max(0, Math.sin(this.walkPhase)) * 0.7 * moveAmt - air * 0.5;
    const lean = -0.28 * bent;
    this.torso.rotation.x = lean;
    const pitch = s.planting || s.defusing ? -0.9 : s.pitch;
    this.neck.rotation.x = -lean + pitch * 0.6;
    this.arms.rotation.x = -lean + pitch;
    if (this.flash.visible && now > this.flashUntil) this.flash.visible = false;
  }
}

// ---------- viewmodel (1Âª pessoa) ----------

// [x, y, z, rotX, rotY] do punho da arma relativo à câmera do viewmodel
const VM_OFFSET = {
  pistol: [0.11, -0.125, -0.37, 0.02, 0.06],
  smg: [0.14, -0.155, -0.4, 0.02, 0.05],
  rifle: [0.15, -0.165, -0.44, 0.02, 0.05],
  shotgun: [0.15, -0.165, -0.42, 0.02, 0.05],
  sniper: [0.15, -0.17, -0.44, 0.02, 0.045],
  knife: [0.16, -0.15, -0.36, 0.25, -0.35],
  grenade: [0.15, -0.15, -0.34, 0, 0],
  bomb: [0.0, -0.18, -0.36, 0.6, 0],
};

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.01, 20);
    this.scene.add(new THREE.HemisphereLight(0xdde8ff, 0x5a4636, 2.2));
    const d = new THREE.DirectionalLight(0xfff0d6, 2.6);
    d.position.set(-0.6, 1, 0.7);
    this.scene.add(d);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.holder = new THREE.Group();
    this.root.add(this.holder);
    this.sleeve = lam(0xc4742f);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexCache.tex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
    this.flash.scale.set(0.22, 0.22, 0.22);
    this.flash.visible = false;
    this.flash.renderOrder = 10;
    this.flashUntil = 0;
    this.wid = null;
    this.gun = null;
    this.kind = 'pistol';
    this.kick = 0;
    this.drawT = 1; this.drawDur = 0.5;
    this.reloadT = 0; this.reloadDur = 0; this.reloading = false;
    this.swingT = 1; this.swingAlt = false;
    this.primeT = 0; this.primed = false;
    this.throwT = 1;
    this.bobT = 0;
    this.swayX = 0; this.swayY = 0;
    this.land = 0;
    this.visible = true;
  }

  setTeam(team) {
    this.sleeve.color.set(team === 'def' ? 0x2f5a94 : 0x9a5a2a);
  }

  setWeapon(wid, drawDur = 0.5) {
    this.wid = wid;
    if (this.gun) this.holder.remove(this.gun);
    const w = WEAPONS[wid];
    const t = w ? w.type : 'knife';
    this.kind = t === 'grenade' ? 'grenade' : t;
    this.gun = buildGun(wid);
    this.addArms(this.gun, this.kind);
    this.holder.add(this.gun);
    this.gun.add(this.flash);
    this.flash.position.copy(this.gun.userData.muzzle);
    const o = VM_OFFSET[this.kind] || VM_OFFSET.pistol;
    this.holder.position.set(o[0], o[1], o[2]);
    this.holder.rotation.set(o[3], o[4], 0);
    this.drawT = 0; this.drawDur = Math.max(0.2, drawDur);
    this.reloading = false; this.reloadT = 0;
    this.swingT = 1; this.primeT = 0; this.primed = false; this.throwT = 1;
    this.gun.visible = true;
  }

  addArms(g, kind) {
    const skin = MAT.glove;
    if (kind === 'knife' || kind === 'grenade') {
      limb(g, 0.065, [0.0, -0.03, 0.03], [0.1, -0.2, 0.42], this.sleeve);
      B(g, 0.07, 0.08, 0.09, 0, -0.02, 0.02, skin);
      return;
    }
    if (kind === 'bomb') {
      limb(g, 0.065, [0.1, -0.03, 0.03], [0.22, -0.2, 0.42], this.sleeve);
      limb(g, 0.065, [-0.1, -0.03, 0.03], [-0.22, -0.2, 0.42], this.sleeve);
      B(g, 0.06, 0.07, 0.08, 0.1, -0.02, 0.02, skin);
      B(g, 0.06, 0.07, 0.08, -0.1, -0.02, 0.02, skin);
      return;
    }
    // mÃ£o direita no punho
    limb(g, 0.065, [0.01, -0.07, 0.05], [0.1, -0.25, 0.46], this.sleeve);
    B(g, 0.06, 0.08, 0.08, 0.005, -0.05, 0.03, skin);
    // mÃ£o esquerda na frente
    const fz = kind === 'pistol' ? 0.0 : kind === 'smg' ? -0.2 : -0.3;
    const fy = kind === 'pistol' ? -0.06 : -0.025;
    limb(g, 0.065, [-0.01, fy - 0.02, fz + 0.02], [-0.17, -0.26, 0.32], this.sleeve);
    B(g, 0.065, 0.07, 0.09, -0.005, fy, fz, skin);
  }

  fire(now) {
    this.kick = 1;
    if (this.kind !== 'knife' && this.kind !== 'grenade' && this.kind !== 'bomb') {
      this.flash.visible = true;
      this.flash.material.rotation = Math.random() * Math.PI;
      const s = this.kind === 'sniper' || this.kind === 'shotgun' ? 0.32 : 0.22;
      this.flash.scale.set(s, s, s);
      this.flashUntil = now + 45;
    }
  }

  startReload(dur) { this.reloading = true; this.reloadT = 0; this.reloadDur = dur; }
  stopReload() { this.reloading = false; }
  swing(alt) { this.swingT = 0; this.swingAlt = alt; }
  prime() { this.primed = true; }
  throwIt() { this.primed = false; this.throwT = 0; }
  landed(v) { this.land = Math.min(1, v / 10); }

  update(dt, now, o) {
    if (this.flash.visible && now > this.flashUntil) this.flash.visible = false;
    this.root.visible = this.visible;
    if (!this.gun) return;
    const moveFrac = Math.min(1, o.speed / 5.5) * (o.ground ? 1 : 0.3);
    this.bobT += dt * (2 + o.speed * 1.7);
    const bobX = Math.sin(this.bobT) * 0.011 * moveFrac;
    const bobY = -Math.abs(Math.cos(this.bobT)) * 0.009 * moveFrac;
    const tx = Math.max(-0.07, Math.min(0.07, -o.dx * 0.0011));
    const ty = Math.max(-0.07, Math.min(0.07, -o.dy * 0.0011));
    const k = Math.min(1, dt * 10);
    this.swayY += (tx - this.swayY) * k;
    this.swayX += (ty - this.swayX) * k;
    this.kick *= Math.exp(-dt * 13);
    this.land *= Math.exp(-dt * 8);
    if (this.drawT < 1) this.drawT = Math.min(1, this.drawT + dt / this.drawDur);
    if (this.reloading) this.reloadT = Math.min(1, this.reloadT + dt / Math.max(0.1, this.reloadDur));
    if (this.swingT < 1) this.swingT = Math.min(1, this.swingT + dt / (this.swingAlt ? 0.5 : 0.3));
    if (this.throwT < 1) this.throwT = Math.min(1, this.throwT + dt / 0.45);
    this.primeT += ((this.primed ? 1 : 0) - this.primeT) * Math.min(1, dt * 10);

    const draw = 1 - Math.pow(1 - this.drawT, 3);
    const rl = this.reloading ? Math.sin(Math.PI * this.reloadT) : 0;
    const r = this.root;
    r.position.set(bobX, bobY - (1 - draw) * 0.25 - rl * 0.07 - this.land * 0.035 + o.crouchBob, this.kick * 0.045);
    r.rotation.set(this.swayX + this.kick * 0.08 - (1 - draw) * 0.8 - rl * 0.35, this.swayY, rl * 0.5);

    if (this.kind === 'knife' && this.swingT < 1) {
      const s = Math.sin(Math.PI * this.swingT);
      if (this.swingAlt) {
        r.position.z -= s * 0.12;
        r.rotation.x += s * 0.25;
      } else {
        r.rotation.y += (this.swingT - 0.5) * -1.6 * s;
        r.rotation.z += s * 0.7;
        r.position.x -= s * 0.06;
      }
    }
    if (this.kind === 'grenade') {
      r.position.z += this.primeT * 0.06;
      r.rotation.x += this.primeT * 0.3;
      if (this.throwT < 1) {
        const s = Math.sin(Math.PI * this.throwT);
        r.position.z -= s * 0.15;
        r.rotation.x -= s * 0.9;
        this.gun.visible = this.throwT < 0.35;
      }
    }
  }
}

// ---------- outros objetos ----------

export function buildBombModel() {
  const g = buildGun('bomb');
  g.scale.setScalar(1.6);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
  light.position.set(0.06, 0.06, -0.02);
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
  gun.rotation.z = Math.PI / 2;
  gun.scale.setScalar(1.15);
  g.add(gun);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export { TEAM_INFO };
