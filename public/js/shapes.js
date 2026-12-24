// Formas arredondadas para os modelos e o cenário: caixas com quina suave, perfis
// recortados, membros cônicos e corpos "esculpidos" por anéis. Tudo vira poucas malhas.
import * as THREE from 'three';

const cache = new Map();
const memo = (key, make) => {
  let g = cache.get(key);
  if (!g) { g = make(); cache.set(key, g); }
  return g;
};

// Caixa com todas as quinas arredondadas.
export function rbox(w, h, d, r = Math.min(w, h, d) * 0.3, seg = 2) {
  return memo(`rb|${w}|${h}|${d}|${r}|${seg}`, () => {
    r = Math.min(r, w / 2, h / 2, d / 2);
    const n = seg * 2 + 1;
    const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
    const p = g.attributes.position, q = g.attributes.normal, v = new THREE.Vector3(), half = 0.5 / n;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const sx = Math.sign(v.x), sy = Math.sign(v.y), sz = Math.sign(v.z);
      v.set(v.x - sx * half, v.y - sy * half, v.z - sz * half).normalize();
      q.setXYZ(i, v.x, v.y, v.z);
      p.setXYZ(i, sx * (w / 2 - r) + v.x * r, sy * (h / 2 - r) + v.y * r, sz * (d / 2 - r) + v.z * r);
    }
    return g;
  });
}

// Normais suaves até o ângulo dado (acima dele a quina continua marcada).
export function smooth(geo, deg = 48) {
  const p = geo.attributes.position, n = p.count, lim = Math.cos((deg * Math.PI) / 180);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const face = new Float32Array(n * 3), unit = new Float32Array(n * 3), at = new Map();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    b.sub(a); c.sub(a); b.cross(c);
    const l = b.length() || 1;
    for (let k = 0; k < 3; k++) {
      const j = (i + k) * 3;
      face[j] = b.x; face[j + 1] = b.y; face[j + 2] = b.z;
      unit[j] = b.x / l; unit[j + 1] = b.y / l; unit[j + 2] = b.z / l;
      const key = `${Math.round(p.getX(i + k) * 1e5)},${Math.round(p.getY(i + k) * 1e5)},${Math.round(p.getZ(i + k) * 1e5)}`;
      const list = at.get(key);
      if (list) list.push(i + k); else at.set(key, [i + k]);
    }
  }
  const out = new Float32Array(n * 3);
  for (const list of at.values()) {
    for (const i of list) {
      let x = 0, y = 0, z = 0;
      for (const j of list) {
        if (unit[i * 3] * unit[j * 3] + unit[i * 3 + 1] * unit[j * 3 + 1] + unit[i * 3 + 2] * unit[j * 3 + 2] < lim) continue;
        x += face[j * 3]; y += face[j * 3 + 1]; z += face[j * 3 + 2];
      }
      const l = Math.hypot(x, y, z) || 1;
      out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
    }
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return geo;
}

// Silhueta vista de lado [[frente, altura, raio?], ...] com espessura `w` no eixo X.
export function ext(pts, w, bevel = 0.006, r = 0.012, seg = 2) {
  return memo(`ex|${JSON.stringify(pts)}|${w}|${bevel}|${r}|${seg}`, () => {
    const s = new THREE.Shape(), n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], rr = p[2] ?? r;
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
      const ka = Math.min(rr, la * 0.45) / la, kb = Math.min(rr, lb * 0.45) / lb;
      const x1 = p[0] + (a[0] - p[0]) * ka, y1 = p[1] + (a[1] - p[1]) * ka;
      if (i === 0) s.moveTo(x1, y1); else s.lineTo(x1, y1);
      if (rr > 0) s.quadraticCurveTo(p[0], p[1], p[0] + (b[0] - p[0]) * kb, p[1] + (b[1] - p[1]) * kb);
    }
    s.closePath();
    const depth = Math.max(0.0005, w - bevel * 2);
    const g = new THREE.ExtrudeGeometry(s, {
      depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 4,
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(Math.PI / 2);
    return smooth(g);
  });
}

// Sólido de revolução em volta de Y. Perfil [[raio, y], ...]
export function lathe(profile, seg = 16) {
  return memo(`la|${JSON.stringify(profile)}|${seg}`, () => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg));
}

// O mesmo, em volta do eixo do cano: perfil [[raio, frente], ...]
export function turned(profile, seg = 16) {
  return memo(`tu|${JSON.stringify(profile)}|${seg}`, () => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg).rotateX(-Math.PI / 2));
}

const tubeProfile = (r0, r1, a0, a1, b) => [[0, a0], [r0 - b, a0], [r0, a0 + b], [r0, a0 + b * 2], [r1, a1 - b * 2], [r1, a1 - b], [r1 - b, a1], [0, a1]];

// Cilindro chanfrado apontando para a frente, de a0 até a1.
export function rod(r, a0, a1, r1 = r, seg = 16) {
  const b = Math.min(r * 0.3, r1 * 0.3, (a1 - a0) * 0.2);
  return turned(tubeProfile(r, r1, a0, a1, b), seg);
}

// Cilindro chanfrado em pé, de y0 até y1.
export function post(r, y0, y1, r1 = r, seg = 16) {
  const b = Math.min(r * 0.3, r1 * 0.3, (y1 - y0) * 0.2);
  return lathe(tubeProfile(r, r1, y0, y1, b), seg);
}

// Membro cônico com pontas redondas: do ponto (0,0,0) até (0,len,0).
export function bone(r0, r1, len, seg = 12) {
  return memo(`bo|${r0}|${r1}|${len}|${seg}`, () => {
    const pr = [];
    for (let i = 0; i <= 4; i++) { const t = (i / 4) * (Math.PI / 2); pr.push(new THREE.Vector2(Math.sin(t) * r0, -Math.cos(t) * r0)); }
    pr.push(new THREE.Vector2(r0 + (r1 - r0) * 0.5, len * 0.5));
    for (let i = 0; i <= 4; i++) { const t = (i / 4) * (Math.PI / 2); pr.push(new THREE.Vector2(Math.max(0, Math.cos(t) * r1), len + Math.sin(t) * r1)); }
    return new THREE.LatheGeometry(pr, seg);
  });
}

// Tubo por pontos (guarda-mato, alças, fios).
export function tube(pts, r, seg = 12, radial = 6) {
  return memo(`tb|${JSON.stringify(pts)}|${r}|${seg}|${radial}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, radial));
}

// Corpo esculpido por anéis elípticos empilhados: [[y, rx, rz, deslocZ?, deslocX?], ...]
// pow > 2 deixa a seção mais "cheia".
export function loft(rings, seg = 20, pow = 2.3) {
  return memo(`lo|${JSON.stringify(rings)}|${seg}|${pow}`, () => {
    const pos = [], idx = [], e = 2 / pow;
    for (const [y, rx, rz, cz = 0, cx = 0] of rings) {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(cx + Math.sign(c) * Math.abs(c) ** e * rx, y, cz + Math.sign(s) * Math.abs(s) ** e * rz);
      }
    }
    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < seg; i++) {
        const a = k * seg + i, b = k * seg + ((i + 1) % seg);
        idx.push(a, a + seg, b, b, a + seg, b + seg);
      }
    }
    const cap = (k, flip) => {
      const [y, , , cz = 0, cx = 0] = rings[k], c = pos.length / 3;
      pos.push(cx, y, cz);
      for (let i = 0; i < seg; i++) {
        const a = k * seg + i, b = k * seg + ((i + 1) % seg);
        if (flip) idx.push(c, a, b); else idx.push(c, b, a);
      }
    };
    cap(0, true);
    cap(rings.length - 1, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion();
const _s = new THREE.Vector3(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// Junta muitas formas em uma malha por material (poucas chamadas de desenho).
// Se o material tiver userData.tile (metros), a textura é projetada pela posição.
export class Kit {
  constructor() { this.parts = new Map(); this.tint = [1, 1, 1]; }

  part(mat) {
    let t = this.parts.get(mat);
    if (!t) { t = { pos: [], nrm: [], uv: [], col: [], idx: [] }; this.parts.set(mat, t); }
    return t;
  }

  addM(geo, mat, matrix) {
    const t = this.part(mat), base = t.pos.length / 3;
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv, tile = mat.userData.tile;
    _n.getNormalMatrix(matrix);
    const flip = matrix.determinant() < 0;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      _w.fromBufferAttribute(n, i).applyMatrix3(_n).normalize();
      t.pos.push(_v.x, _v.y, _v.z);
      t.nrm.push(_w.x, _w.y, _w.z);
      t.col.push(this.tint[0], this.tint[1], this.tint[2]);
      if (tile) {
        const ax = Math.abs(_w.x), ay = Math.abs(_w.y), az = Math.abs(_w.z);
        if (ay > ax && ay > az) t.uv.push(_v.x / tile, _v.z / tile);
        else if (ax > az) t.uv.push(_v.z / tile, _v.y / tile);
        else t.uv.push(_v.x / tile, _v.y / tile);
      } else if (uv) t.uv.push(uv.getX(i), uv.getY(i));
      else t.uv.push(0, 0);
    }
    const count = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const a = geo.index ? geo.index.getX(i) : i, b = geo.index ? geo.index.getX(i + 1) : i + 1, c = geo.index ? geo.index.getX(i + 2) : i + 2;
      if (flip) t.idx.push(base + a, base + c, base + b); else t.idx.push(base + a, base + b, base + c);
    }
    return this;
  }

  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    return this.addM(geo, mat, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
  }

  // Membro cônico entre dois pontos
  limb(mat, r0, r1, a, b, seg = 12) {
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _v.length();
    _q.setFromUnitVectors(UP, _v.divideScalar(len || 1));
    return this.addM(bone(r0, r1, Math.round(len * 1e4) / 1e4, seg), mat, _m.compose(_p.set(...a), _q, _s.set(1, 1, 1)));
  }

  // Dedo / corrente: vários membros seguidos, afinando
  chain(mats, r0, r1, pts, seg = 8) {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      this.limb(Array.isArray(mats) ? mats[Math.min(i, mats.length - 1)] : mats, r0 + (r1 - r0) * (i / n), r0 + (r1 - r0) * ((i + 1) / n), pts[i], pts[i + 1], seg);
    }
    return this;
  }

  // Geometrias prontas: [{ geo, mat }]
  bake() {
    const out = [];
    for (const [mat, t] of this.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(t.nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
      g.setIndex(t.idx);
      g.computeBoundingSphere();
      out.push({ geo: g, mat });
    }
    return out;
  }

  into(parent) {
    for (const { geo, mat } of this.bake()) parent.add(new THREE.Mesh(geo, mat));
    return parent;
  }
}
