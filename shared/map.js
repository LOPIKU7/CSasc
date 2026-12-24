// Mapa "Vila Ocre" — layout original, definido em grade.
// Cada célula = CELL metros. Linhas = eixo Z (norte = z pequeno), colunas = eixo X.
//
// Legenda:
//  #  parede alta          .  chão livre
//  d  passagem coberta (teto/viga a partir de DOOR_H)
//  w  janela (parede com abertura entre WIN_LO e WIN_HI)
//  h  mureta (meia parede, dá pra atirar por cima)
//  c  caixote baixo (1 m)  C  caixote alto (2 m)  x  pilha de caixotes (3 m)
//  1..4 plataforma de pedra com altura n * 0.5 m

export const CELL = 2;
export const WALL_H = 6;
export const DOOR_H = 3;
export const WIN_LO = 1.3;
export const WIN_HI = 2.4;
export const HALF_H = 1.35;

export const MAP_NAME = 'Vila Ocre';

export const GRID = [
  '####################################', // 0
  '#2221.......##........##ddddd......#', // 1
  '#2221....xx.##........##ddddd..cCC.#', // 2
  '#1111....xC.dd........dd........CC.#', // 3
  '#......c....dd........dd..x........#', // 4
  '#.....CC....dd........dd..xC.......#', // 5
  '#.....CCc...##........##...........#', // 6
  '#...........ww........ww......hhh..#', // 7
  '#..hh.....c.####dddd####...........#', // 8
  '#.........C.####....####........c..#', // 9
  '#...........####...c####...........#', // 10
  '#...........####....####...........#', // 11
  '#....###...#####....####...###....##', // 12
  '#....###............####...###....##', // 13
  '#C...###............####...###...c##', // 14
  '#c...###....c.......####...###....##', // 15
  '#....###########....####...###....##', // 16
  '#....###########...........###....##', // 17
  '#....###########...........###dddd##', // 18
  '#....###########.CC........###dddd##', // 19
  '#....###########....##########dd####', // 20
  '#....########.c........#######dd####', // 21  pátio do meio
  '#dd##########...####...#######dddd##', // 22
  '#dd##########...####..c#######dddd##', // 23
  '#....########C..####...#######dddd##', // 24
  '#....########...####...#######dddd##', // 25
  '#....########........C.#######dddd##', // 26
  '#...x###########....##########dddd##', // 27
  '#....###########....##########....##', // 28
  '#...........#..........#.........x##', // 29
  '#......C....d..........d..........##', // 30
  '#...........d..........d..........##', // 31
  '#############.......C..#############', // 32
  '#############..c.......#############', // 33
  '#############..........#############', // 34
  '####################################', // 35
];

export const MAP_W = GRID[0].length * CELL;
export const MAP_D = GRID.length * CELL;

// Zonas de plantio (coordenadas de mundo, retângulos no plano XZ)
export const SITES = [
  { name: 'A', x0: 2, z0: 2, x1: 22, z1: 22 },
  { name: 'B', x0: 50, z0: 2, x1: 70, z1: 22 },
];

export const BUY_ZONES = {
  atk: { x0: 26, z0: 58, x1: 46, z1: 70 },
  def: { x0: 28, z0: 2, x1: 44, z1: 16 },
};

// yaw 0 = olhando para -Z (norte); PI = olhando para +Z (sul)
export const SPAWNS = {
  atk: [{ x: 36, z: 65.5, yaw: 0 }, { x: 33.5, z: 66.5, yaw: 0 }, { x: 38.5, z: 66.5, yaw: 0 }, { x: 34.5, z: 68.6, yaw: 0 }, { x: 37.5, z: 68.6, yaw: 0 }],
  def: [{ x: 36, z: 6.5, yaw: Math.PI }, { x: 33.5, z: 5.5, yaw: Math.PI }, { x: 38.5, z: 5.5, yaw: Math.PI }, { x: 34.5, z: 3.4, yaw: Math.PI }, { x: 37.5, z: 3.4, yaw: Math.PI }],
};

// Placas de orientação (ry: rotação Y do plano; o plano olha para +Z quando ry=0)
export const SIGNS = [
  { x: 28, y: 2.3, z: 26.02, ry: 0, text: '← A' },
  { x: 42, y: 2.3, z: 34.02, ry: 0, text: 'B →' },
  { x: 2.02, y: 2.3, z: 61, ry: Math.PI / 2, text: 'A →' },
  { x: 67.98, y: 2.3, z: 61, ry: -Math.PI / 2, text: '← B' },
  { x: 28.02, y: 4.3, z: 9, ry: Math.PI / 2, text: 'A' },
  { x: 43.98, y: 4.3, z: 9, ry: -Math.PI / 2, text: 'B' },
  { x: 26.02, y: 4.3, z: 62, ry: Math.PI / 2, text: 'A' },
  { x: 45.98, y: 4.3, z: 62, ry: -Math.PI / 2, text: 'B' },
  { x: 29, y: 2.6, z: 58.02, ry: 0, text: 'MEIO ↑' },
];

export const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export function siteAt(x, z) {
  for (const s of SITES) if (inRect(s, x, z)) return s.name;
  return null;
}

export function cellAt(cx, cz) {
  if (cz < 0 || cz >= GRID.length || cx < 0 || cx >= GRID[0].length) return '#';
  return GRID[cz][cx];
}

export function wallMat(cx) {
  if (cx <= 12) return 'wallA';
  if (cx >= 23) return 'wallB';
  return 'wallM';
}

// Junta células vizinhas com a mesma chave em retângulos maiores.
function greedy(W, H, keyFn) {
  const used = new Uint8Array(W * H);
  const out = [];
  for (let cz = 0; cz < H; cz++) {
    for (let cx = 0; cx < W; cx++) {
      if (used[cz * W + cx]) continue;
      const key = keyFn(cx, cz);
      if (key == null) continue;
      let w = 1;
      while (cx + w < W && !used[cz * W + cx + w] && keyFn(cx + w, cz) === key) w++;
      let h = 1;
      outer: while (cz + h < H) {
        for (let i = 0; i < w; i++) {
          if (used[(cz + h) * W + cx + i] || keyFn(cx + i, cz + h) !== key) break outer;
        }
        h++;
      }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[(cz + j) * W + cx + i] = 1;
      out.push({ cx0: cx, cz0: cz, cx1: cx + w, cz1: cz + h, key });
    }
  }
  return out;
}

const box = (x0, y0, z0, x1, y1, z1, mat, extra) => ({ x0, y0, z0, x1, y1, z1, mat, ...(extra || {}) });

// Constrói a geometria de colisão (caixas AABB) + dados visuais (pisos).
export function buildMap() {
  const H = GRID.length;
  const W = GRID[0].length;
  const boxes = [];

  const solidKey = (cx, cz) => {
    const c = cellAt(cx, cz);
    if (c === '#' || c === ' ') return 'W:' + wallMat(cx);
    if (c === 'd') return 'D:' + wallMat(cx);
    if (c === 'w') return 'N:' + wallMat(cx);
    if (c === 'h') return 'H:concrete';
    if (c >= '1' && c <= '4') return 'P' + c + ':stone';
    return null;
  };

  for (const r of greedy(W, H, solidKey)) {
    const x0 = r.cx0 * CELL, x1 = r.cx1 * CELL, z0 = r.cz0 * CELL, z1 = r.cz1 * CELL;
    const [kind, mat] = r.key.split(':');
    if (kind === 'W') boxes.push(box(x0, 0, z0, x1, WALL_H, z1, mat));
    else if (kind === 'D') boxes.push(box(x0, DOOR_H, z0, x1, WALL_H, z1, mat));
    else if (kind === 'N') {
      boxes.push(box(x0, 0, z0, x1, WIN_LO, z1, mat));
      boxes.push(box(x0, WIN_HI, z0, x1, WALL_H, z1, mat));
    } else if (kind === 'H') boxes.push(box(x0, 0, z0, x1, HALF_H, z1, mat));
    else if (kind[0] === 'P') boxes.push(box(x0, 0, z0, x1, Number(kind[1]) * 0.5, z1, mat));
  }

  // Caixotes: individuais (podem ser atravessados por balas fortes)
  const crates = [];
  const isCrate = (c) => c === 'c' || c === 'C' || c === 'x';
  for (let cz = 0; cz < H; cz++) {
    for (let cx = 0; cx < W; cx++) {
      const c = cellAt(cx, cz);
      if (!isCrate(c)) continue;
      const bx0 = cx * CELL, bz0 = cz * CELL;
      // recuo de 5 cm nas bordas, exceto quando encosta em outro caixote (sem frestas)
      const ins = 0.05;
      const x0 = bx0 + (isCrate(cellAt(cx - 1, cz)) ? 0 : ins);
      const x1 = bx0 + CELL - (isCrate(cellAt(cx + 1, cz)) ? 0 : ins);
      const z0 = bz0 + (isCrate(cellAt(cx, cz - 1)) ? 0 : ins);
      const z1 = bz0 + CELL - (isCrate(cellAt(cx, cz + 1)) ? 0 : ins);
      const hgt = c === 'c' ? 1.0 : 2.0;
      crates.push(box(x0, 0, z0, x1, hgt, z1, 'crate', { pen: true }));
      if (c === 'x') {
        const mx = bx0 + CELL / 2, mz = bz0 + CELL / 2, t = 0.75;
        crates.push(box(mx - t, 2.0, mz - t, mx + t, 3.0, mz + t, 'crate', { pen: true }));
      }
    }
  }
  boxes.push(...crates);

  // Chão (colisão) — invisível, o visual vem dos "floors"
  boxes.push(box(-20, -2, -20, MAP_W + 20, 0, MAP_D + 20, 'ground', { invisible: true }));

  // Pisos visuais
  const floorKey = (cx, cz) => {
    const c = cellAt(cx, cz);
    if (c === '#' || c === ' ' || c === 'w' || c === 'h' || (c >= '1' && c <= '4')) return null;
    const x = cx * CELL + 1, z = cz * CELL + 1;
    if (siteAt(x, z)) return 'tile';
    if (c === 'd') return 'concrete';
    return 'sand';
  };
  const floors = greedy(W, H, floorKey).map((r) => ({
    x0: r.cx0 * CELL, z0: r.cz0 * CELL, x1: r.cx1 * CELL, z1: r.cz1 * CELL, mat: r.key,
  }));

  return { boxes, floors, width: MAP_W, depth: MAP_D };
}
