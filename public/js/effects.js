// Efeitos: partículas, marcas de bala, traçantes, fumaça, explosões, luz de disparo.
import * as THREE from 'three';
import { softCanvas, smokeCanvas, bulletHoleCanvas, flashCanvas } from './textures.js';

const PARTICLE_VS = `
  attribute float psize;
  attribute float palpha;
  attribute vec3 pcolor;
  varying float vAlpha;
  varying vec3 vColor;
  uniform float scale;
  void main() {
    vAlpha = palpha;
    vColor = pcolor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(psize * scale / max(-mv.z, 0.05), 1.0, 256.0);
    gl_Position = projectionMatrix * mv;
  }`;
const PARTICLE_FS = `
  uniform sampler2D map;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 t = texture2D(map, gl_PointCoord);
    float a = t.a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * t.rgb, a);
  }`;

class Particles {
  constructor(scene, tex, cap, additive) {
    this.cap = cap;
    this.list = [];
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 500 } },
      vertexShader: PARTICLE_VS,
      fragmentShader: PARTICLE_FS,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }

  // p: { x,y,z, vx,vy,vz, life, s0, s1, a0, color:[r,g,b], g (gravidade), drag }
  add(p) {
    if (this.list.length >= this.cap) this.list.shift();
    p.t = 0;
    this.list.push(p);
  }

  update(dt) {
    const L = this.list;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      const k = p.t / p.life;
      const drag = Math.exp(-(p.drag || 0) * dt);
      p.vx *= drag; p.vy *= drag; p.vz *= drag;
      p.vy -= (p.g || 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor != null && p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      L[n++] = p;
      const j = n - 1;
      this.pos[j * 3] = p.x; this.pos[j * 3 + 1] = p.y; this.pos[j * 3 + 2] = p.z;
      this.col[j * 3] = p.color[0]; this.col[j * 3 + 1] = p.color[1]; this.col[j * 3 + 2] = p.color[2];
      this.size[j] = p.s0 + (p.s1 - p.s0) * k;
      const fadeIn = p.fadeIn ? Math.min(1, p.t / p.fadeIn) : 1;
      this.alpha[j] = p.a0 * (1 - k) * fadeIn;
    }
    L.length = n;
    this.geo.setDrawRange(0, n);
    for (const a of ['position', 'pcolor', 'psize', 'palpha']) this.geo.attributes[a].needsUpdate = true;
  }

  clear() { this.list.length = 0; this.geo.setDrawRange(0, 0); }
}

class Decals {
  constructor(scene, tex, cap = 150) {
    this.cap = cap;
    this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 4 * 3);
    this.uv = new Float32Array(cap * 4 * 2);
    const idx = [];
    for (let q = 0; q < cap; q++) {
      const b = q * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      this.uv.set([0, 0, 1, 0, 1, 1, 0, 1], q * 8);
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      color: 0xffffff, fog: true,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.count = 0;
  }

  add(p, n, size = 0.07) {
    const N = new THREE.Vector3(n[0], n[1], n[2]);
    const up = Math.abs(N.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const T = new THREE.Vector3().crossVectors(up, N).normalize();
    const Bv = new THREE.Vector3().crossVectors(N, T);
    const a = Math.random() * Math.PI * 2;
    const c = Math.cos(a) * size, s = Math.sin(a) * size;
    const t1 = T.clone().multiplyScalar(c).addScaledVector(Bv, s);
    const t2 = T.clone().multiplyScalar(-s).addScaledVector(Bv, c);
    const base = new THREE.Vector3(p[0], p[1], p[2]).addScaledVector(N, 0.004);
    const corners = [
      base.clone().sub(t1).sub(t2), base.clone().add(t1).sub(t2), base.clone().add(t1).add(t2), base.clone().sub(t1).add(t2),
    ];
    const o = this.i * 12;
    corners.forEach((v, k) => { this.pos[o + k * 3] = v.x; this.pos[o + k * 3 + 1] = v.y; this.pos[o + k * 3 + 2] = v.z; });
    this.i = (this.i + 1) % this.cap;
    this.count = Math.min(this.cap, this.count + 1);
    this.geo.attributes.position.needsUpdate = true;
  }

  clear() {
    this.pos.fill(0);
    this.geo.attributes.position.needsUpdate = true;
    this.i = 0;
    this.count = 0;
  }
}

class Tracers {
  constructor(scene, cap = 48) {
    this.cap = cap;
    this.items = [];
    this.pos = new Float32Array(cap * 6);
    this.col = new Float32Array(cap * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 4;
    scene.add(this.lines);
  }

  add(a, b, life = 0.07) {
    if (this.items.length >= this.cap) this.items.shift();
    // segmento que corre do cano até o impacto
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    this.items.push({ a, b, t: 0, life: Math.max(life, Math.min(0.2, len / 350)), len });
  }

  update(dt) {
    let n = 0;
    const keep = [];
    for (const it of this.items) {
      it.t += dt;
      if (it.t >= it.life) continue;
      keep.push(it);
      const k = it.t / it.life;
      const seg = Math.min(1, 6 / Math.max(1, it.len));
      const h = Math.min(1, k * (1 + seg));
      const tl = Math.max(0, h - seg);
      for (let v = 0; v < 2; v++) {
        const f = v === 0 ? tl : h;
        this.pos[n * 6 + v * 3] = it.a[0] + (it.b[0] - it.a[0]) * f;
        this.pos[n * 6 + v * 3 + 1] = it.a[1] + (it.b[1] - it.a[1]) * f;
        this.pos[n * 6 + v * 3 + 2] = it.a[2] + (it.b[2] - it.a[2]) * f;
        const br = (1 - k) * (v === 0 ? 0.25 : 1);
        this.col[n * 6 + v * 3] = 1.0 * br;
        this.col[n * 6 + v * 3 + 1] = 0.85 * br;
        this.col[n * 6 + v * 3 + 2] = 0.5 * br;
      }
      n++;
    }
    this.items = keep;
    this.geo.setDrawRange(0, n * 2);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  clear() { this.items = []; this.geo.setDrawRange(0, 0); }
}

class SmokeCloud {
  constructor(scene, tex, pos, until, now) {
    this.group = new THREE.Group();
    this.center = new THREE.Vector3(pos[0], pos[1], pos[2]);
    this.until = until;
    this.born = now;
    this.sprites = [];
    const N = 42;
    for (let i = 0; i < N; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, color: 0x9b9d9b, transparent: true, depthWrite: false, opacity: 0 });
      mat.rotation = Math.random() * Math.PI * 2;
      const s = new THREE.Sprite(mat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.pow(Math.random(), 0.6) * 3.6;
      const target = new THREE.Vector3(Math.cos(a) * r, 0.4 + Math.random() * 2.6, Math.sin(a) * r);
      s.userData = { target, size: 3.4 + Math.random() * 2.2, spin: (Math.random() - 0.5) * 0.25, shade: 0.82 + Math.random() * 0.2 };
      mat.color.multiplyScalar(s.userData.shade);
      s.position.set(0, 0.3, 0);
      s.scale.setScalar(0.5);
      s.renderOrder = 5;
      this.group.add(s);
      this.sprites.push(s);
    }
    this.group.position.copy(this.center);
    scene.add(this.group);
    this.scene = scene;
  }

  // retorna false quando terminou
  update(dt, now) {
    const age = (now - this.born) / 1000;
    const left = (this.until - now) / 1000;
    if (left <= 0) { this.dispose(); return false; }
    const grow = Math.min(1, age / 1.6);
    const e = 1 - Math.pow(1 - grow, 3);
    const fade = Math.min(1, left / 2.5);
    for (const s of this.sprites) {
      const u = s.userData;
      s.position.set(u.target.x * e, 0.3 + (u.target.y - 0.3) * e, u.target.z * e);
      s.scale.setScalar(0.5 + (u.size - 0.5) * e);
      s.material.opacity = 0.88 * Math.min(1, age * 2.5) * fade;
      s.material.rotation += u.spin * dt;
    }
    return true;
  }

  // densidade de fumaça no ponto (0..1)
  densityAt(p, now) {
    const left = (this.until - now) / 1000;
    if (left <= 0) return 0;
    const age = (now - this.born) / 1000;
    const e = Math.min(1, age / 1.6);
    const d = Math.hypot(p.x - this.center.x, (p.y - this.center.y - 1.5) * 1.3, p.z - this.center.z);
    const R = 4.2 * e;
    if (d > R) return 0;
    return Math.min(1, (1 - d / R) * 2.2) * Math.min(1, left / 2.5);
  }

  dispose() {
    this.scene.remove(this.group);
    for (const s of this.sprites) s.material.dispose();
  }
}

export class Effects {
  constructor(scene, tex) {
    this.scene = scene;
    this.soft = tex.make(softCanvas());
    this.soft.wrapS = this.soft.wrapT = THREE.ClampToEdgeWrapping;
    this.smokeTex = tex.make(smokeCanvas());
    this.smokeTex.wrapS = this.smokeTex.wrapT = THREE.ClampToEdgeWrapping;
    this.flashTex = tex.make(flashCanvas());
    this.flashTex.wrapS = this.flashTex.wrapT = THREE.ClampToEdgeWrapping;
    const holeTex = tex.make(bulletHoleCanvas());
    holeTex.wrapS = holeTex.wrapT = THREE.ClampToEdgeWrapping;

    this.dust = new Particles(scene, this.soft, 900, false);
    this.glow = new Particles(scene, this.soft, 700, true);
    this.puffs = new Particles(scene, this.smokeTex, 220, false);
    this.decals = new Decals(scene, holeTex);
    this.tracers = new Tracers(scene);
    this.smokes = [];
    this.flashes = [];

    this.light = new THREE.PointLight(0xffc27a, 0, 9, 2);
    scene.add(this.light);
    this.lightT = 0;
    this.bigLight = new THREE.PointLight(0xffa04a, 0, 30, 2);
    scene.add(this.bigLight);
    this.bigT = 0;
  }

  setScale(viewportHeight, fovDeg) {
    const s = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.dust.mat.uniforms.scale.value = s;
    this.glow.mat.uniforms.scale.value = s;
    this.puffs.mat.uniforms.scale.value = s;
  }

  muzzleLight(pos) {
    this.light.position.set(pos[0], pos[1], pos[2]);
    this.light.intensity = 6;
    this.lightT = 0.05;
  }

  impact(p, n, surface = 'wall') {
    // tambor e saco de areia são curvos: a marca ficaria flutuando. No rodapé ela sai um pouco da parede.
    if (surface !== 'barrel' && surface !== 'sack') {
      const out = surface === 'wall' && !n[1] && p[1] < 0.46 ? 0.053 : 0;
      this.decals.add([p[0] + n[0] * out, p[1], p[2] + n[2] * out], n, 0.06 + Math.random() * 0.025);
    }
    const col = surface === 'crate' ? [0.55, 0.38, 0.2] : surface === 'sand' || surface === 'sack' ? [0.78, 0.65, 0.45] : surface === 'barrel' ? [0.4, 0.38, 0.36] : [0.72, 0.66, 0.56];
    for (let i = 0; i < 7; i++) {
      this.dust.add({
        x: p[0] + n[0] * 0.05, y: p[1] + n[1] * 0.05, z: p[2] + n[2] * 0.05,
        vx: n[0] * (1 + Math.random() * 2) + (Math.random() - 0.5) * 1.6,
        vy: n[1] * (1 + Math.random() * 2) + Math.random() * 1.4,
        vz: n[2] * (1 + Math.random() * 2) + (Math.random() - 0.5) * 1.6,
        life: 0.5 + Math.random() * 0.5, s0: 0.08, s1: 0.4 + Math.random() * 0.3, a0: 0.55, color: col, g: 1.5, drag: 3,
      });
    }
    for (let i = 0; i < 4; i++) {
      this.glow.add({
        x: p[0], y: p[1], z: p[2],
        vx: n[0] * 3 + (Math.random() - 0.5) * 6, vy: n[1] * 3 + Math.random() * 4, vz: n[2] * 3 + (Math.random() - 0.5) * 6,
        life: 0.15 + Math.random() * 0.15, s0: 0.05, s1: 0.02, a0: 1, color: [1, 0.75, 0.35], g: 12, drag: 1,
      });
    }
  }

  // poeira que sobe dos pés de quem desliza
  slideDust(x, y, z, vx, vz) {
    this.dust.add({
      x: x + (Math.random() - 0.5) * 0.35, y: y + 0.06, z: z + (Math.random() - 0.5) * 0.35,
      vx: vx * 0.25 + (Math.random() - 0.5) * 1.2, vy: 0.4 + Math.random() * 0.7, vz: vz * 0.25 + (Math.random() - 0.5) * 1.2,
      life: 0.45 + Math.random() * 0.4, s0: 0.22, s1: 0.8 + Math.random() * 0.4, a0: 0.55, color: [0.95, 0.88, 0.74], g: 0.6, drag: 2.5,
    });
  }

  blood(p, dir) {
    for (let i = 0; i < 12; i++) {
      this.dust.add({
        x: p[0], y: p[1], z: p[2],
        vx: (dir ? dir[0] * 2 : 0) + (Math.random() - 0.5) * 2.4,
        vy: Math.random() * 2,
        vz: (dir ? dir[2] * 2 : 0) + (Math.random() - 0.5) * 2.4,
        life: 0.35 + Math.random() * 0.35, s0: 0.12, s1: 0.32, a0: 0.9, color: [0.55, 0.03, 0.02], g: 6, drag: 2,
      });
    }
  }

  explosion(p, big = false) {
    const k = big ? 2.4 : 1;
    this.bigLight.position.set(p[0], p[1] + 1, p[2]);
    this.bigLight.intensity = big ? 120 : 60;
    this.bigLight.distance = big ? 45 : 25;
    this.bigT = big ? 0.5 : 0.3;
    for (let i = 0; i < 40 * k; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, sp = (3 + Math.random() * 9) * k;
      const s = Math.sqrt(1 - u * u);
      this.glow.add({
        x: p[0], y: p[1] + 0.3, z: p[2],
        vx: Math.cos(a) * s * sp, vy: Math.abs(u) * sp * 0.8 + 1, vz: Math.sin(a) * s * sp,
        life: 0.25 + Math.random() * 0.3, s0: 1.2 * k, s1: 2.6 * k, a0: 0.9, color: [1, 0.55 + Math.random() * 0.2, 0.2], drag: 4,
      });
    }
    for (let i = 0; i < 30 * k; i++) {
      const a = Math.random() * Math.PI * 2, sp = (6 + Math.random() * 14) * Math.sqrt(k);
      this.glow.add({
        x: p[0], y: p[1] + 0.3, z: p[2],
        vx: Math.cos(a) * sp, vy: Math.random() * 10, vz: Math.sin(a) * sp,
        life: 0.4 + Math.random() * 0.6, s0: 0.12, s1: 0.04, a0: 1, color: [1, 0.8, 0.4], g: 14, drag: 0.8, floor: 0.02,
      });
    }
    for (let i = 0; i < 16 * k; i++) {
      const a = Math.random() * Math.PI * 2, sp = (1 + Math.random() * 3) * k;
      this.puffs.add({
        x: p[0] + (Math.random() - 0.5), y: p[1] + 0.5 + Math.random(), z: p[2] + (Math.random() - 0.5),
        vx: Math.cos(a) * sp, vy: 1 + Math.random() * 2, vz: Math.sin(a) * sp,
        life: 2 + Math.random() * 1.5, s0: 2 * k, s1: 5 * k, a0: 0.6, color: [0.28, 0.26, 0.24], drag: 1.2, fadeIn: 0.15,
      });
    }
  }

  flashBang(p) {
    this.bigLight.position.set(p[0], p[1], p[2]);
    this.bigLight.intensity = 90;
    this.bigLight.distance = 30;
    this.bigT = 0.2;
    this.glow.add({ x: p[0], y: p[1], z: p[2], vx: 0, vy: 0, vz: 0, life: 0.25, s0: 3, s1: 7, a0: 1, color: [1, 1, 1] });
  }

  addSmoke(p, until, now) {
    this.smokes.push(new SmokeCloud(this.scene, this.smokeTex, p, until, now));
    for (let i = 0; i < 10; i++) {
      this.puffs.add({
        x: p[0], y: p[1] + 0.2, z: p[2], vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 4,
        life: 1.5, s0: 0.5, s1: 3, a0: 0.5, color: [0.6, 0.6, 0.6], drag: 2, fadeIn: 0.1,
      });
    }
  }

  smokeDensity(p, now) {
    let d = 0;
    for (const s of this.smokes) d = Math.max(d, s.densityAt(p, now));
    return d;
  }

  update(dt, now) {
    this.dust.update(dt);
    this.glow.update(dt);
    this.puffs.update(dt);
    this.tracers.update(dt);
    this.smokes = this.smokes.filter((s) => s.update(dt, now));
    if (this.lightT > 0) { this.lightT -= dt; if (this.lightT <= 0) this.light.intensity = 0; }
    if (this.bigT > 0) {
      this.bigT -= dt;
      this.bigLight.intensity *= Math.exp(-dt * 9);
      if (this.bigT <= 0) this.bigLight.intensity = 0;
    }
  }

  clearRound() {
    this.dust.clear();
    this.glow.clear();
    this.puffs.clear();
    this.tracers.clear();
    this.decals.clear();
    for (const s of this.smokes) s.dispose();
    this.smokes = [];
  }
}
