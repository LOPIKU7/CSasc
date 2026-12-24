// Física compartilhada: movimento do jogador (estilo "quake": atrito, aceleração,
// air-strafe), colisão AABB, raycast e hitboxes.

import { MAP_W, MAP_D } from './map.js';

export const P = {
  radius: 0.4,
  standH: 1.8,
  crouchH: 1.3,
  eyeStand: 1.62,
  eyeCrouch: 1.14,
  gravity: 20,
  jumpVel: 6.8,
  stepH: 0.55,
  friction: 6.2,
  stopSpeed: 2.0,
  accel: 8.5,
  airAccel: 14,
  airCap: 0.95,
  walkMul: 0.52,
  crouchMul: 0.34,
  maxFall: 40,
  crouchRate: 7.5,
  coyote: 0.08,       // ainda pode pular logo depois de sair da beirada
  cornerSlip: 0.22,   // contorna a quina se só esta pontinha do corpo encostou
  stepSmooth: 13,     // suavização da câmera em degraus
  // deslizar: agachar correndo para a frente
  slideTime: 0.75,
  slideTop: 1.38,     // velocidade de pico / de saída, em relação à corrida da arma
  slideOut: 0.5,
  slideMinRun: 0.8,   // precisa estar pelo menos a isto da corrida...
  slideMinSpeed: 3.9, // ...e a isto em m/s (mirando de luneta não desliza)
  slideEnd: 2.0,      // abaixo disto acabou o embalo
  slideTurn: 1.4,     // rad/s de curva
  slideBrake: 14,     // S freia
  slideCooldown: 0.8,
  slideBuffer: 0.3,   // apertou agachar caindo: desliza ao tocar o chão
  slideJump: 1.04,    // pular corta o deslize e só leva um pouco do embalo
};

const EPS = 1e-4;

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const eyeHeight = (crouchFrac) => P.eyeStand + (P.eyeCrouch - P.eyeStand) * crouchFrac;

export function overlapAny(boxes, x0, y0, z0, x1, y1, z1) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0 && z0 < b.z1 && z1 > b.z0) return b;
  }
  return null;
}

export function playerOverlaps(boxes, x, y, z, h, shrink = 0) {
  const r = P.radius - shrink;
  return overlapAny(boxes, x - r, y + shrink, z - r, x + r, y + h - shrink, z + r);
}

// Move o corpo `s` ({x,y,z,h}) num eixo (0=x,1=y,2=z) e resolve colisões.
// Retorna true se colidiu.
export function moveAxis(boxes, s, axis, d) {
  if (d === 0) return false;
  const r = P.radius;
  const ox = s.x, oy = s.y, oz = s.z;
  if (axis === 0) s.x += d; else if (axis === 1) s.y += d; else s.z += d;
  let hit = false;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (s.x - r < b.x1 && s.x + r > b.x0 && s.y < b.y1 && s.y + s.h > b.y0 && s.z - r < b.z1 && s.z + r > b.z0) {
      if (axis === 0) {
        if (d > 0) { if (ox + r <= b.x0 + 1e-3) { s.x = b.x0 - r - EPS; hit = true; } }
        else if (ox - r >= b.x1 - 1e-3) { s.x = b.x1 + r + EPS; hit = true; }
      } else if (axis === 1) {
        if (d > 0) { if (oy + s.h <= b.y0 + 1e-3) { s.y = b.y0 - s.h - EPS; hit = true; } }
        else if (oy >= b.y1 - 1e-3) { s.y = b.y1 + EPS; hit = true; }
      } else {
        if (d > 0) { if (oz + r <= b.z0 + 1e-3) { s.z = b.z0 - r - EPS; hit = true; } }
        else if (oz - r >= b.z1 - 1e-3) { s.z = b.z1 + r + EPS; hit = true; }
      }
    }
  }
  return hit;
}

export function isOnGround(boxes, s) {
  const r = P.radius - 0.01;
  return !!overlapAny(boxes, s.x - r, s.y - 0.05, s.z - r, s.x + r, s.y + 0.01, s.z + r);
}

export function createBody(x, y, z) {
  return {
    x, y, z, vx: 0, vy: 0, vz: 0,
    h: P.standH, crouching: false, crouchFrac: 0, onGround: false, stepUp: 0, coyote: 0,
    slide: 0, slideMax: 0, slideCd: 0, slideBuf: 0, crouchHeld: false, // slide = segundos que faltam
  };
}

function updateCrouch(boxes, s, want, dt) {
  const d = P.standH - P.crouchH;
  if (want && !s.crouching) {
    if (s.onGround) {
      s.h = P.crouchH; s.crouching = true;
    } else {
      // No ar: encolhe as pernas mantendo a cabeça no lugar (crouch-jump)
      s.y += d; s.h = P.crouchH; s.crouching = true; s.crouchFrac = 1;
    }
  } else if (!want && s.crouching) {
    if (s.onGround) {
      if (!playerOverlaps(boxes, s.x, s.y, s.z, P.standH)) { s.h = P.standH; s.crouching = false; }
    } else if (!playerOverlaps(boxes, s.x, s.y - d, s.z, P.standH)) {
      s.y -= d; s.h = P.standH; s.crouching = false; s.crouchFrac = 0;
    } else if (!playerOverlaps(boxes, s.x, s.y, s.z, P.standH)) {
      s.h = P.standH; s.crouching = false;
    }
  }
  const target = s.crouching ? 1 : 0;
  const step = P.crouchRate * dt;
  if (s.crouchFrac < target) s.crouchFrac = Math.min(target, s.crouchFrac + step);
  else if (s.crouchFrac > target) s.crouchFrac = Math.max(target, s.crouchFrac - step);
}

function endSlide(s) {
  s.slide = 0;
  s.slideCd = P.slideCooldown;
}

// Começa no aperto da tecla (não ao segurar), correndo para a frente e com os pés no chão.
function startSlide(s, cmd, dt) {
  const press = cmd.crouch && !s.crouchHeld;
  s.crouchHeld = !!cmd.crouch;
  s.slideCd = Math.max(0, s.slideCd - dt);
  // subindo no pulo não conta: é o agachar de quem quer alcançar uma caixa
  if (press) s.slideBuf = s.onGround || s.vy <= 0 ? P.slideBuffer : 0;
  else s.slideBuf = Math.max(0, s.slideBuf - dt);
  if (s.slide > 0) { if (cmd.frozen) endSlide(s); return; }
  if (!s.slideBuf || !s.onGround) return;
  s.slideBuf = 0;
  if (cmd.frozen || cmd.walk || cmd.fwd <= 0 || s.slideCd > 0) return;
  const speed = Math.hypot(s.vx, s.vz);
  if (speed < Math.max(P.slideMinSpeed, cmd.maxSpeed * P.slideMinRun)) return;
  if (-s.vx * Math.sin(cmd.yaw) - s.vz * Math.cos(cmd.yaw) < speed * 0.5) return;
  s.slide = P.slideTime;
  s.slideMax = cmd.maxSpeed;
}

// Arranca rápido, segura o embalo e morre no fim. wx, wz = para onde o jogador quer ir.
function stepSlide(s, wx, wz, steer, dt) {
  const cur = Math.hypot(s.vx, s.vz);
  s.slide -= dt;
  if (s.slide <= 0 || cur < P.slideEnd) { endSlide(s); return; }
  const t = 1 - s.slide / P.slideTime;
  let speed = Math.min(s.slideMax * (P.slideTop - (P.slideTop - P.slideOut) * t * t), t < 0.14 ? cur + 40 * dt : cur);
  let dx = s.vx / cur, dz = s.vz / cur;
  if (steer) {
    const dot = dx * wx + dz * wz;
    if (dot < -0.2) speed = Math.max(0, speed - P.slideBrake * dt);
    else {
      const a = clamp(Math.atan2(dx * wz - dz * wx, dot), -P.slideTurn * dt, P.slideTurn * dt);
      const c = Math.cos(a), n = Math.sin(a), ox = dx;
      dx = ox * c - dz * n; dz = ox * n + dz * c;
    }
  }
  s.vx = dx * speed; s.vz = dz * speed;
}

function applyFriction(s, dt) {
  const speed = Math.hypot(s.vx, s.vz);
  if (speed < 0.02) { s.vx = 0; s.vz = 0; return; }
  const control = speed < P.stopSpeed ? P.stopSpeed : speed;
  const drop = control * P.friction * dt;
  const ns = Math.max(0, speed - drop) / speed;
  s.vx *= ns; s.vz *= ns;
}

function accelerate(s, wx, wz, wish, accel, dt) {
  const cur = s.vx * wx + s.vz * wz;
  const add = wish - cur;
  if (add <= 0) return;
  let acc = accel * wish * dt;
  if (acc > add) acc = add;
  s.vx += acc * wx; s.vz += acc * wz;
}

function airAccelerate(s, wx, wz, wish, accel, dt) {
  const capped = Math.min(wish, P.airCap);
  const cur = s.vx * wx + s.vz * wz;
  const add = capped - cur;
  if (add <= 0) return;
  let acc = accel * wish * dt;
  if (acc > add) acc = add;
  s.vx += acc * wx; s.vz += acc * wz;
}

// Encostou de raspão numa quina: desliza o corpo para o lado livre em vez de travar.
// axis = eixo bloqueado (0=x, 2=z), d = quanto queria andar. Retorna true se contornou.
function slipCorner(boxes, s, axis, d, dt) {
  const along = axis === 0 ? s.vx : s.vz, cross = axis === 0 ? s.vz : s.vx;
  if (Math.abs(along) < 0.8) return false;
  const ahead = Math.sign(d) * Math.max(Math.abs(d), 0.03);
  for (let off = 0.04; off <= P.cornerSlip + 1e-6; off += 0.06) {
    for (const side of cross < 0 ? [-1, 1] : [1, -1]) {
      if (cross * side < -0.6) continue; // está andando para o outro lado de propósito
      const x = s.x + (axis === 0 ? ahead : side * off), z = s.z + (axis === 0 ? side * off : ahead);
      if (playerOverlaps(boxes, x, s.y, z, s.h)) continue;
      const step = Math.min(off + 0.01, Math.abs(along) * dt * 0.85);
      return !moveAxis(boxes, s, axis === 0 ? 2 : 0, side * step);
    }
  }
  return false;
}

function slideMove(boxes, s, dt, jumped) {
  const wasGround = s.onGround;
  const dx = s.vx * dt, dz = s.vz * dt;
  const sx = s.x, sy = s.y, sz = s.z;
  let bx = moveAxis(boxes, s, 0, dx);
  let bz = moveAxis(boxes, s, 2, dz);

  // Subir degraus
  if ((bx || bz) && wasGround) {
    const nx = s.x, nz = s.z;
    const t = { x: sx, y: sy, z: sz, h: s.h };
    moveAxis(boxes, t, 1, P.stepH);
    const raised = t.y - sy;
    if (raised > 0.02) {
      const bx2 = moveAxis(boxes, t, 0, dx);
      const bz2 = moveAxis(boxes, t, 2, dz);
      moveAxis(boxes, t, 1, -(raised + 0.02));
      const d1 = (nx - sx) ** 2 + (nz - sz) ** 2;
      const d2 = (t.x - sx) ** 2 + (t.z - sz) ** 2;
      if (d2 > d1 + 1e-6 && t.y > sy + 0.01) {
        s.stepUp += t.y - sy;
        s.x = t.x; s.y = t.y; s.z = t.z;
        bx = bx2; bz = bz2;
      }
    }
  }
  if (bx && (bz || !slipCorner(boxes, s, 0, dx, dt))) s.vx = 0;
  if (bz && (bx || !slipCorner(boxes, s, 2, dz, dt))) s.vz = 0;

  const dy = s.vy * dt;
  if (dy !== 0) {
    const by = moveAxis(boxes, s, 1, dy);
    if (by) {
      if (s.vy < 0) s.onGround = true;
      s.vy = 0;
    }
  }

  // Grudar no chão ao descer degraus
  if (wasGround && !jumped && s.vy <= 0 && !isOnGround(boxes, s)) {
    const t = { x: s.x, y: s.y, z: s.z, h: s.h };
    if (moveAxis(boxes, t, 1, -P.stepH)) {
      s.stepUp -= s.y - t.y;
      s.y = t.y;
      s.onGround = true;
    }
  }
}

// cmd: { fwd, side (-1..1), jump, crouch, walk, yaw, maxSpeed, frozen }
// Retorna true se pulou neste passo.
export function stepPlayer(boxes, s, cmd, dt) {
  startSlide(s, cmd, dt);
  updateCrouch(boxes, s, cmd.crouch || s.slide > 0, dt);
  s.onGround = s.vy <= 0.001 ? isOnGround(boxes, s) : false;

  let jumped = false;
  if (s.onGround) s.coyote = P.coyote; else s.coyote = Math.max(0, (s.coyote || 0) - dt);
  if (cmd.jump && s.coyote > 0 && !cmd.frozen) {
    s.vy = P.jumpVel; s.onGround = false; s.coyote = 0; jumped = true;
    if (s.slide > 0) {
      const k = (s.slideMax * P.slideJump) / Math.hypot(s.vx, s.vz);
      if (k < 1) { s.vx *= k; s.vz *= k; }
    }
  }
  if (s.slide > 0 && !s.onGround) endSlide(s);
  const sliding = s.slide > 0;
  if (s.onGround && !sliding) applyFriction(s, dt);

  const fwd = cmd.frozen ? 0 : cmd.fwd;
  const side = cmd.frozen ? 0 : cmd.side;
  const sy = Math.sin(cmd.yaw), cy = Math.cos(cmd.yaw);
  let wx = -sy * fwd + cy * side;
  let wz = -cy * fwd - sy * side;
  const len = Math.hypot(wx, wz);
  let wish = 0;
  if (len > 1e-6) {
    wx /= len; wz /= len;
    wish = cmd.maxSpeed;
    if (s.crouching && s.onGround) wish *= P.crouchMul;
    else if (cmd.walk) wish *= P.walkMul;
  }
  if (sliding) stepSlide(s, wx, wz, len > 1e-6, dt);
  else if (s.onGround) accelerate(s, wx, wz, wish, P.accel, dt);
  else airAccelerate(s, wx, wz, wish, P.airAccel, dt);

  if (!s.onGround) {
    s.vy -= P.gravity * dt;
    if (s.vy < -P.maxFall) s.vy = -P.maxFall;
  }
  slideMove(boxes, s, dt, jumped);
  s.stepUp = clamp(s.stepUp * Math.exp(-P.stepSmooth * dt), -0.6, 0.6);

  // limites do mapa (segurança)
  s.x = clamp(s.x, P.radius, MAP_W - P.radius);
  s.z = clamp(s.z, P.radius, MAP_D - P.radius);
  if (s.y < -5) { s.y = 0.5; s.vy = 0; }
  return jumped;
}

// ---------- Raycast ----------

const _hit = { tmin: 0, tmax: 0, axis: -1, sign: 0 };

export function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1, out = _hit) {
  let tmin = -Infinity, tmax = Infinity, axis = -1, sign = 0;
  if (dx !== 0) {
    const inv = 1 / dx;
    let t1 = (x0 - ox) * inv, t2 = (x1 - ox) * inv, sg = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sg = 1; }
    if (t1 > tmin) { tmin = t1; axis = 0; sign = sg; }
    if (t2 < tmax) tmax = t2;
  } else if (ox < x0 || ox > x1) return null;
  if (dy !== 0) {
    const inv = 1 / dy;
    let t1 = (y0 - oy) * inv, t2 = (y1 - oy) * inv, sg = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sg = 1; }
    if (t1 > tmin) { tmin = t1; axis = 1; sign = sg; }
    if (t2 < tmax) tmax = t2;
  } else if (oy < y0 || oy > y1) return null;
  if (dz !== 0) {
    const inv = 1 / dz;
    let t1 = (z0 - oz) * inv, t2 = (z1 - oz) * inv, sg = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; sg = 1; }
    if (t1 > tmin) { tmin = t1; axis = 2; sign = sg; }
    if (t2 < tmax) tmax = t2;
  } else if (oz < z0 || oz > z1) return null;
  if (tmin > tmax || tmax < 0) return null;
  out.tmin = tmin; out.tmax = tmax; out.axis = axis; out.sign = sign;
  return out;
}

// Retorna { t, tExit, box, normal:[x,y,z], point:[x,y,z] } ou null
export function raycastWorld(boxes, o, d, maxDist, ignore = null) {
  let best = null;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b === ignore) continue;
    const h = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
    if (!h) continue;
    const t = Math.max(0, h.tmin);
    if (t > maxDist) continue;
    if (!best || t < best.t) best = { t, tExit: h.tmax, box: b, axis: h.axis, sign: h.sign };
  }
  if (!best) return null;
  const n = [0, 0, 0];
  if (best.axis >= 0) n[best.axis] = best.sign;
  best.normal = n;
  best.point = [o[0] + d[0] * best.t, o[1] + d[1] * best.t, o[2] + d[2] * best.t];
  return best;
}

// Linha de visão livre entre dois pontos?
export function lineClear(boxes, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return true;
  const d = [dx / len, dy / len, dz / len];
  const h = raycastWorld(boxes, a, d, len);
  return !h || h.t >= len - 1e-3;
}

// ---------- Hitboxes (espaço local do jogador, -Z = frente) ----------

export const HB_STAND = [
  { zone: 'head', min: [-0.14, 1.52, -0.15], max: [0.14, 1.80, 0.13] },
  { zone: 'chest', min: [-0.26, 1.12, -0.16], max: [0.26, 1.52, 0.16] },
  { zone: 'stomach', min: [-0.23, 0.86, -0.15], max: [0.23, 1.12, 0.15] },
  { zone: 'legs', min: [-0.23, 0.0, -0.15], max: [0.23, 0.86, 0.15] },
];
export const HB_CROUCH = [
  { zone: 'head', min: [-0.14, 1.03, -0.32], max: [0.14, 1.31, -0.05] },
  { zone: 'chest', min: [-0.26, 0.72, -0.28], max: [0.26, 1.06, 0.05] },
  { zone: 'stomach', min: [-0.23, 0.45, -0.18], max: [0.23, 0.72, 0.13] },
  { zone: 'legs', min: [-0.24, 0.0, -0.45], max: [0.24, 0.48, 0.13] },
];

// pose: { x, y, z, yaw, crouch }
export function raycastPlayer(o, d, pose, maxDist, inflate = 0) {
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  const rx = o[0] - pose.x, ry = o[1] - pose.y, rz = o[2] - pose.z;
  const lox = c * rx - s * rz, loy = ry, loz = s * rx + c * rz;
  const ldx = c * d[0] - s * d[2], ldy = d[1], ldz = s * d[0] + c * d[2];
  const k = clamp(pose.crouch || 0, 0, 1);
  let best = null;
  for (let i = 0; i < HB_STAND.length; i++) {
    const A = HB_STAND[i], B = HB_CROUCH[i];
    const h = rayBox(lox, loy, loz, ldx, ldy, ldz,
      lerp(A.min[0], B.min[0], k) - inflate, lerp(A.min[1], B.min[1], k) - inflate, lerp(A.min[2], B.min[2], k) - inflate,
      lerp(A.max[0], B.max[0], k) + inflate, lerp(A.max[1], B.max[1], k) + inflate, lerp(A.max[2], B.max[2], k) + inflate);
    if (h && h.tmin >= 0 && h.tmin <= maxDist && (!best || h.tmin < best.t)) best = { t: h.tmin, zone: A.zone };
  }
  return best;
}

// ---------- Projéteis (granadas, armas no chão) ----------
// n: { x,y,z, vx,vy,vz, r } ; retorna velocidade do maior impacto (0 = nenhum)
export function stepProjectile(boxes, n, dt, rest = 0.45, fric = 0.7) {
  const r = n.r || 0.08;
  n.vy -= P.gravity * dt;
  let impact = 0;
  n.grounded = false;

  n.x += n.vx * dt;
  let b = overlapAny(boxes, n.x - r, n.y - r, n.z - r, n.x + r, n.y + r, n.z + r);
  if (b) {
    n.x = n.vx > 0 ? b.x0 - r - EPS : b.x1 + r + EPS;
    impact = Math.max(impact, Math.abs(n.vx));
    n.vx = -n.vx * rest; n.vz *= 0.9;
  }
  n.z += n.vz * dt;
  b = overlapAny(boxes, n.x - r, n.y - r, n.z - r, n.x + r, n.y + r, n.z + r);
  if (b) {
    n.z = n.vz > 0 ? b.z0 - r - EPS : b.z1 + r + EPS;
    impact = Math.max(impact, Math.abs(n.vz));
    n.vz = -n.vz * rest; n.vx *= 0.9;
  }
  n.y += n.vy * dt;
  b = overlapAny(boxes, n.x - r, n.y - r, n.z - r, n.x + r, n.y + r, n.z + r);
  if (b) {
    if (n.vy < 0) {
      n.y = b.y1 + r + EPS;
      impact = Math.max(impact, Math.abs(n.vy) > 2 ? Math.abs(n.vy) : 0);
      n.vy = Math.abs(n.vy) < 1.2 ? 0 : -n.vy * rest;
      n.vx *= fric; n.vz *= fric;
      n.grounded = true;
    } else {
      n.y = b.y0 - r - EPS;
      impact = Math.max(impact, Math.abs(n.vy));
      n.vy = -n.vy * rest;
    }
  }
  if (n.grounded) {
    const k = Math.max(0, 1 - 3 * dt);
    n.vx *= k; n.vz *= k;
    if (Math.hypot(n.vx, n.vz) < 0.12) { n.vx = 0; n.vz = 0; }
  }
  // paredes invisíveis infinitas nas bordas do mapa
  if (n.x < r) { n.x = r; n.vx = Math.abs(n.vx) * rest; }
  if (n.x > MAP_W - r) { n.x = MAP_W - r; n.vx = -Math.abs(n.vx) * rest; }
  if (n.z < r) { n.z = r; n.vz = Math.abs(n.vz) * rest; }
  if (n.z > MAP_D - r) { n.z = MAP_D - r; n.vz = -Math.abs(n.vz) * rest; }
  if (n.y < -2) { n.y = 0.2; n.vy = 0; }
  return impact;
}

export function dirFromAngles(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}
