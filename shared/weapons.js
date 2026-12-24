// Armas e equipamentos (nomes e números originais deste jogo).
// Ângulos em radianos, distâncias em metros, tempos em segundos.
// ads = mirar pela mira da arma (segurar botão direito): zoom e quanto o tiro abre em relação ao normal.

export const WEAPONS = {
  knife: {
    id: 'knife', name: 'Faca', slot: 'knife', type: 'knife', price: 0,
    dmg: 34, dmg2: 65, rate: 0.42, rate2: 1.05, range: 1.8, armorPen: 0.85,
    speed: 6.2, reward: 1500, draw: 0.35, sound: 'knife',
  },
  vespa: {
    id: 'vespa', name: 'Vespa P9', slot: 'secondary', type: 'pistol', price: 200,
    dmg: 27, armorPen: 0.5, rate: 0.14, auto: false, mag: 15, reserve: 60, reload: 2.1,
    ads: { zoom: 1.2, spread: 0.65 }, scopedSpeedMul: 0.8, speed: 6.0, falloff: 0.84,
    spread: 0.005, moveSpread: 0.028, airSpread: 0.12, crouchMul: 0.8,
    recoil: 0.018, recoilH: 0.006, recoilGrow: 0.1, recoilRecover: 7,
    sprayGrow: 0.012, sprayMax: 0.045, sprayRecover: 0.15,
    reward: 300, draw: 0.5, sound: 'pistol', pen: 0,
  },
  cascavel: {
    id: 'cascavel', name: 'Cascavel .50', slot: 'secondary', type: 'pistol', price: 700,
    dmg: 52, armorPen: 0.93, rate: 0.27, auto: false, mag: 7, reserve: 35, reload: 2.3,
    ads: { zoom: 1.25, spread: 0.65 }, scopedSpeedMul: 0.8, speed: 5.9, falloff: 0.88,
    spread: 0.004, moveSpread: 0.06, airSpread: 0.18, crouchMul: 0.8,
    recoil: 0.05, recoilH: 0.012, recoilGrow: 0.05, recoilRecover: 6,
    sprayGrow: 0.03, sprayMax: 0.07, sprayRecover: 0.15,
    reward: 300, draw: 0.6, sound: 'heavy', pen: 1,
  },
  marimbondo: {
    id: 'marimbondo', name: 'Marimbondo SMG', slot: 'primary', type: 'smg', price: 1300,
    dmg: 25, armorPen: 0.6, rate: 0.075, auto: true, mag: 30, reserve: 120, reload: 2.4,
    ads: { zoom: 1.25, spread: 0.65 }, scopedSpeedMul: 0.8, speed: 5.9, falloff: 0.78,
    spread: 0.009, moveSpread: 0.018, airSpread: 0.12, crouchMul: 0.85,
    recoil: 0.009, recoilH: 0.006, recoilGrow: 0.06, recoilRecover: 7,
    sprayGrow: 0.004, sprayMax: 0.04, sprayRecover: 0.2,
    reward: 600, draw: 0.6, sound: 'smg', pen: 0,
  },
  trovao: {
    id: 'trovao', name: 'Trovão 12', slot: 'primary', type: 'shotgun', price: 1800,
    dmg: 19, pellets: 9, armorPen: 0.75, rate: 0.85, auto: false, mag: 7, reserve: 28,
    reloadType: 'shell', reloadStart: 0.35, shellTime: 0.5, reload: 3.8,
    ads: { zoom: 1.2, spread: 0.8 }, scopedSpeedMul: 0.8, speed: 5.6, falloff: 0.55,
    spread: 0.06, moveSpread: 0.02, airSpread: 0.06, crouchMul: 0.9,
    recoil: 0.07, recoilH: 0.01, recoilGrow: 0, recoilRecover: 5,
    sprayGrow: 0, sprayMax: 0, sprayRecover: 1,
    reward: 900, draw: 0.7, sound: 'shotgun', pen: 0,
  },
  onca: {
    id: 'onca', name: 'Onça AR-7', slot: 'primary', type: 'rifle', price: 2700,
    dmg: 36, armorPen: 0.78, rate: 0.1, auto: true, mag: 30, reserve: 90, reload: 2.5,
    ads: { zoom: 1.4, spread: 0.6 }, scopedSpeedMul: 0.8, speed: 5.45, falloff: 0.92,
    spread: 0.0035, moveSpread: 0.085, airSpread: 0.2, crouchMul: 0.75,
    recoil: 0.017, recoilH: 0.007, recoilGrow: 0.12, recoilRecover: 5,
    sprayGrow: 0.005, sprayMax: 0.05, sprayRecover: 0.18,
    reward: 300, draw: 0.8, sound: 'rifle', pen: 1,
  },
  gaviao: {
    id: 'gaviao', name: 'Gavião K4', slot: 'primary', type: 'rifle', price: 3000,
    dmg: 31, armorPen: 0.72, rate: 0.09, auto: true, mag: 30, reserve: 90, reload: 2.6,
    ads: { zoom: 1.5, spread: 0.6 }, scopedSpeedMul: 0.8, speed: 5.55, falloff: 0.95,
    spread: 0.0028, moveSpread: 0.075, airSpread: 0.18, crouchMul: 0.75,
    recoil: 0.013, recoilH: 0.005, recoilGrow: 0.1, recoilRecover: 5.5,
    sprayGrow: 0.004, sprayMax: 0.04, sprayRecover: 0.2,
    reward: 300, draw: 0.8, sound: 'rifle2', pen: 1,
  },
  coruja: {
    id: 'coruja', name: 'Coruja SR', slot: 'primary', type: 'sniper', price: 1700,
    dmg: 74, armorPen: 0.85, rate: 1.2, auto: false, mag: 10, reserve: 30, reload: 2.1,
    speed: 5.9, scopedSpeedMul: 0.8, falloff: 0.98,
    spread: 0.035, scopeSpread: 0.0008, moveSpread: 0.05, airSpread: 0.03, crouchMul: 0.9,
    recoil: 0.03, recoilH: 0.004, recoilGrow: 0, recoilRecover: 6,
    sprayGrow: 0, sprayMax: 0, sprayRecover: 1,
    zoom: [2.2, 4.5], reward: 300, draw: 0.8, sound: 'scout', pen: 1,
  },
  harpia: {
    id: 'harpia', name: 'Harpia .338', slot: 'primary', type: 'sniper', price: 4750,
    dmg: 115, armorPen: 0.97, rate: 1.45, auto: false, mag: 5, reserve: 20, reload: 3.4,
    speed: 5.1, scopedSpeedMul: 0.7, falloff: 0.99,
    spread: 0.1, scopeSpread: 0.0004, moveSpread: 0.15, airSpread: 0.3, crouchMul: 0.9,
    recoil: 0.06, recoilH: 0.006, recoilGrow: 0, recoilRecover: 5,
    sprayGrow: 0, sprayMax: 0, sprayRecover: 1,
    zoom: [2.4, 6.5], reward: 100, draw: 1.1, sound: 'sniper', pen: 2,
  },
  he: {
    id: 'he', name: 'Granada', slot: 'he', type: 'grenade', price: 300, max: 1,
    dmg: 100, radius: 9, fuse: 1.6, speed: 6.0, reward: 300, draw: 0.45,
  },
  flash: {
    id: 'flash', name: 'Flash', slot: 'flash', type: 'grenade', price: 200, max: 2,
    radius: 32, fuse: 1.5, speed: 6.0, reward: 0, draw: 0.45,
  },
  smoke: {
    id: 'smoke', name: 'Fumaça', slot: 'smoke', type: 'grenade', price: 300, max: 1,
    radius: 4.6, duration: 18, fuse: 1.8, speed: 6.0, reward: 0, draw: 0.45,
  },
  bomb: {
    id: 'bomb', name: 'Bomba', slot: 'bomb', type: 'bomb', price: 0,
    speed: 5.8, draw: 0.6,
  },
};

export const EQUIPMENT = {
  vest: { id: 'vest', name: 'Colete', price: 650 },
  vesthelm: { id: 'vesthelm', name: 'Colete + Capacete', price: 1000, helmetOnly: 350 },
  kit: { id: 'kit', name: 'Kit de desarme', price: 400, team: 'def' },
};

export const BUY_MENU = [
  { name: 'Pistolas', items: ['vespa', 'cascavel'] },
  { name: 'Pesadas', items: ['marimbondo', 'trovao'] },
  { name: 'Fuzis', items: ['onca', 'gaviao'] },
  { name: 'Precisão', items: ['coruja', 'harpia'] },
  { name: 'Equipamento', items: ['vest', 'vesthelm', 'kit'] },
  { name: 'Granadas', items: ['he', 'flash', 'smoke'] },
];

export const GRENADE_TYPES = ['he', 'flash', 'smoke'];
export const SLOT_ORDER = ['primary', 'secondary', 'knife', 'he', 'flash', 'smoke', 'bomb'];
export const MAX_GRENADES = 4;
export const DEFAULT_PISTOL = 'vespa';

export const isGun = (w) => !!w && (w.type === 'pistol' || w.type === 'smg' || w.type === 'shotgun' || w.type === 'rifle' || w.type === 'sniper');

export const itemPrice = (id) => (WEAPONS[id] ? WEAPONS[id].price : EQUIPMENT[id] ? EQUIPMENT[id].price : Infinity);
export const itemName = (id) => (WEAPONS[id] ? WEAPONS[id].name : EQUIPMENT[id] ? EQUIPMENT[id].name : id);

// Velocidade máxima de movimento do jogador com a arma atual.
export function weaponMoveSpeed(wid, scoped) {
  const w = WEAPONS[wid] || WEAPONS.knife;
  let s = w.speed || 6;
  if (scoped && w.scopedSpeedMul) s *= w.scopedSpeedMul;
  return s;
}

// Multiplicadores de dano por região do corpo.
export const ZONE_MULT = { head: 4, chest: 1, stomach: 1.25, legs: 0.75 };
