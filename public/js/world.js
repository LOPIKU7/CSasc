// Monta a cena estática do mapa a partir das caixas de colisão compartilhadas.
import * as THREE from 'three';
import { SITES, SIGNS, MAP_W, MAP_D } from '/shared/map.js';
import { TEX_SCALE, letterCanvas, signCanvas } from './textures.js';

class GeoBuilder {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.idx = []; this.n = 0; }

  quad(v, normal, uvs) {
    for (let i = 0; i < 4; i++) {
      this.pos.push(v[i][0], v[i][1], v[i][2]);
      this.nrm.push(normal[0], normal[1], normal[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
    const n = this.n;
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    this.n += 4;
  }

  // Caixa com UV em coordenadas de mundo (S = metros por repetição) ou UV 0-1 por face (S = 0)
  box(b, S) {
    const { x0, y0, z0, x1, y1, z1 } = b;
    const w = S ? (u, v) => [u / S, v / S] : null;
    const U = (a, b2, c, d) => (S ? [w(a[0], a[1]), w(b2[0], b2[1]), w(c[0], c[1]), w(d[0], d[1])] : [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // +X
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], U([-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]));
    // -X
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], U([z0, y0], [z1, y0], [z1, y1], [z0, y1]));
    // +Z
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], U([x0, y0], [x1, y0], [x1, y1], [x0, y1]));
    // -Z
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], U([-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]));
    // +Y
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], U([x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]));
    // -Y (só se estiver acima do chão)
    if (y0 > 0.001) {
      this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], U([x0, z0], [x1, z0], [x1, z1], [x0, z1]));
    }
  }

  floor(f, S) {
    const { x0, z0, x1, z1 } = f;
    this.quad([[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], [0, 1, 0],
      [[x0 / S, -z1 / S], [x1 / S, -z1 / S], [x1 / S, -z0 / S], [x0 / S, -z0 / S]]);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export function buildWorld(scene, map, tex, quality) {
  const shadows = quality !== 'low';
  const builders = {};
  const get = (m) => (builders[m] = builders[m] || new GeoBuilder());

  for (const b of map.boxes) {
    if (b.invisible) continue;
    if (b.mat === 'crate') get('crate').box(b, 0);
    else get(b.mat).box(b, TEX_SCALE[b.mat] || 2);
  }
  for (const f of map.floors) get('floor_' + f.mat).floor(f, TEX_SCALE[f.mat] || 2);

  const meshes = [];
  for (const [key, gb] of Object.entries(builders)) {
    const texKey = key.startsWith('floor_') ? key.slice(6) : key;
    const mat = new THREE.MeshLambertMaterial({ map: tex[texKey] || null, color: 0xffffff });
    const mesh = new THREE.Mesh(gb.geometry(), mat);
    mesh.receiveShadow = shadows;
    mesh.castShadow = shadows && !key.startsWith('floor_');
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    meshes.push(mesh);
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
  for (const sg of SIGNS) {
    const t = tex.make(signCanvas(sg.text));
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const w = sg.text.length > 3 ? 2.4 : 1.8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (160 / 512)),
      new THREE.MeshLambertMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    m.position.set(sg.x, sg.y, sg.z);
    m.rotation.y = sg.ry;
    m.receiveShadow = shadows;
    scene.add(m);
  }

  // Céu
  const skyGeo = new THREE.SphereGeometry(500, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3f7fc8) },
      mid: { value: new THREE.Color(0xa9cbe6) },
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
      void main() {
        float h = vDir.y;
        vec3 col = h > 0.0 ? mix(mid, top, pow(clamp(h, 0.0, 1.0), 0.6)) : mix(mid, bottom, clamp(-h * 4.0, 0.0, 1.0));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.9, 0.7) * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.25);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);

  scene.fog = new THREE.Fog(0xc9d6dd, 90, 320);

  // Luzes
  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x8a6a48, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.4);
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
    sun.shadow.normalBias = 0.04;
  }
  scene.add(sun);

  return { meshes, sun, sky };
}
