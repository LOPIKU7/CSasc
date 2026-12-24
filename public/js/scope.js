// Luneta dos rifles de precisão desenhada na própria cena (não em CSS): tubo, sombra da lente e cruz.
// Assim o modo escuro ou de alto contraste do navegador não apaga nem troca as cores dela.
import * as THREE from 'three';

const FRAG = /* glsl */`
precision highp float;
uniform vec2 res;    // tamanho da tela em pixels reais
uniform vec2 shift;  // o olho sai do centro quando a mira gira
const float LENS = 0.436, TUBE = 0.486; // raios, em fração do menor lado da tela
float px;

float bar(vec2 p, float half_, float a, float b) { // traço no eixo x, de a até b, dos dois lados do centro
  float h = max(half_, px * 0.55), x = abs(p.x);
  return smoothstep(px, 0.0, abs(p.y) - h + px * 0.5) * smoothstep(px, 0.0, a - x) * smoothstep(px, 0.0, x - b);
}
float cross_(vec2 p, float w, float a, float b) { return max(bar(p, w, a, b), bar(p.yx, w, a, b)); }

void main() {
  float side = min(res.x, res.y);
  px = 1.0 / side;
  vec2 p = (gl_FragCoord.xy - res * 0.5) * px;
  float r = length(p);
  vec3 col = vec3(0.0);
  float a = 0.0;

  // sombra na borda da lente, anda um pouco com o movimento
  a = max(a, smoothstep(LENS - 0.13, LENS + 0.015, length(p - shift)) * 0.75);
  a = max(a, smoothstep(LENS - 0.035, LENS, r));

  // cruz: contorno claro por baixo do traço preto, aparece em fundo claro e escuro
  float halo = max(cross_(p, 0.0021, 0.014, 0.166), cross_(p, 0.0056, 0.1645, LENS));
  float ink = max(cross_(p, 0.0009, 0.014, 0.166), cross_(p, 0.0040, 0.166, LENS));
  for (int i = 2; i <= 5; i++) {
    float d = float(i) * 0.0276;
    vec2 q = abs(p);
    float h = max(0.0009, px * 0.55);
    ink = max(ink, smoothstep(px, 0.0, abs(q.x - d) - h + px * 0.5) * smoothstep(px, 0.0, q.y - 0.0075));
    ink = max(ink, smoothstep(px, 0.0, abs(q.y - d) - h + px * 0.5) * smoothstep(px, 0.0, q.x - 0.0075));
  }
  float hl = halo * 0.42 * (1.0 - a);
  col = mix(col, vec3(1.0), hl / max(hl + a, 1e-4));
  a = a + hl;
  col = mix(col, vec3(0.03), ink);
  a = max(a, ink);
  float red = cross_(p, 0.0013, -1.0, 0.0105);
  col = mix(col, vec3(1.0, 0.16, 0.11), red);
  a = max(a, red);

  // tubo: parede de metal vista por dentro, com roscas e luz vindo de cima
  float t = (r - LENS) / (TUBE - LENS);
  if (t > 0.0) {
    vec2 n = p / r;
    float light = 0.5 + 0.5 * dot(n, normalize(vec2(-0.45, 0.9)));
    float shine = pow(light, 5.0) + 0.35 * pow(1.0 - light, 7.0);
    float ring = 0.86 + 0.14 * sin(t * 6.2832 * 4.0);
    vec3 metal = vec3(0.105, 0.112, 0.128) * (0.45 + 0.75 * light) * mix(0.45, 1.0, t) * ring + vec3(0.21, 0.23, 0.26) * shine * smoothstep(0.1, 0.9, t);
    float lip = smoothstep(0.82, 0.88, t) * smoothstep(1.0, 0.94, t);
    metal += vec3(0.16, 0.17, 0.19) * lip * (0.35 + light);
    metal *= smoothstep(1.0, 1.0 - 2.0 * px / (TUBE - LENS), t);
    col = mix(col, metal, smoothstep(0.0, px * 1.5, r - LENS));
    a = 1.0;
  }
  gl_FragColor = vec4(col, a);
}`;

export class ScopeView {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.uniforms = { res: { value: new THREE.Vector2(1, 1) }, shift: { value: new THREE.Vector2() } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  render(renderer, dx, dy) {
    renderer.getDrawingBufferSize(this.uniforms.res.value);
    this.uniforms.shift.value.set(THREE.MathUtils.clamp(dx, -0.06, 0.06), THREE.MathUtils.clamp(dy, -0.06, 0.06));
    renderer.render(this.scene, this.camera);
  }
}
