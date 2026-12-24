// Lógica de uma sala de até 5x5 (servidor autoritativo para dano, economia, rodadas e bomba).

import {
  PHASE, RULES, ECON, SERVER_TICK_HZ, MAX_REWIND_MS, MAX_ACTIVE_PLAYERS, MAX_PER_TEAM, MAX_SPECTATORS,
  otherTeam, PF, TEAM_INFO,
} from '../shared/constants.js';
import {
  WEAPONS, GRENADE_TYPES, MAX_GRENADES, DEFAULT_PISTOL, SLOT_ORDER, isGun, ZONE_MULT,
} from '../shared/weapons.js';
import { buildMap, SPAWNS, BUY_ZONES, inRect, siteAt, MAP_W, MAP_D } from '../shared/map.js';
import {
  P, playerOverlaps, raycastWorld, raycastPlayer, stepProjectile, eyeHeight, lineClear,
  clamp, lerp, dirFromAngles,
} from '../shared/physics.js';

const MAP = buildMap();
const BOXES = MAP.boxes;
const now = () => performance.now();
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

let nextId = 1;

function makeGun(wid) {
  const w = WEAPONS[wid];
  return { wid, mag: w.mag, res: w.reserve };
}

function newInventory() {
  return { primary: null, secondary: makeGun(DEFAULT_PISTOL), he: 0, flash: 0, smoke: 0, bomb: false };
}

function emptyInventory() {
  return { primary: null, secondary: null, he: 0, flash: 0, smoke: 0, bomb: false };
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function normDir(d) {
  if (!Array.isArray(d) || d.length !== 3 || !d.every(finite)) return null;
  const l = Math.hypot(d[0], d[1], d[2]);
  if (l < 1e-6) return null;
  return [d[0] / l, d[1] / l, d[2] / l];
}

function hasSlot(c, slot) {
  if (!c.inv) return false;
  if (slot === 'primary' || slot === 'secondary') return !!c.inv[slot];
  if (slot === 'knife') return true;
  if (slot === 'bomb') return !!c.inv.bomb;
  if (GRENADE_TYPES.includes(slot)) return c.inv[slot] > 0;
  return false;
}

function weaponOfSlot(c, slot) {
  if (slot === 'primary' || slot === 'secondary') return c.inv[slot] ? WEAPONS[c.inv[slot].wid] : null;
  return WEAPONS[slot] || null;
}

function bestSlot(c) {
  for (const s of ['primary', 'secondary', 'knife']) if (hasSlot(c, s)) return s;
  return 'knife';
}

export class Room {
  constructor(code, manager) {
    this.code = code;
    this.manager = manager;
    this.clients = new Map();
    this.phase = PHASE.WARMUP;
    this.phaseEnd = 0;
    this.buyEnd = 0;
    this.roundNum = 0;
    this.score = { atk: 0, def: 0 };
    this.lossStreak = { atk: 0, def: 0 };
    this.items = [];
    this.nades = [];
    this.smokes = [];
    this.bomb = null;
    this.lastBoard = 0;
    this.lastTick = now();
    this.createdAt = Date.now();
    this.timer = setInterval(() => {
      try { this.tick(); } catch (e) { console.error('[room ' + code + '] tick error', e); }
    }, 1000 / SERVER_TICK_HZ);
  }

  destroy() {
    clearInterval(this.timer);
  }

  // ---------- utilidades de envio ----------

  send(c, obj) {
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify(obj));
  }

  broadcast(obj, except = null) {
    const s = JSON.stringify(obj);
    for (const c of this.clients.values()) if (c !== except && c.ws.readyState === 1) c.ws.send(s);
  }

  players() {
    const out = [];
    for (const c of this.clients.values()) if (c.role === 'player') out.push(c);
    return out;
  }

  teamPlayers(team) {
    return this.players().filter((p) => p.team === team);
  }

  bothTeams() {
    return this.teamPlayers('atk').length > 0 && this.teamPlayers('def').length > 0;
  }

  isWarm() {
    return this.phase === PHASE.WARMUP || this.phase === PHASE.COUNTDOWN;
  }

  summary() {
    return {
      code: this.code,
      players: this.players().map((p) => p.name),
      teams: { atk: this.teamPlayers('atk').length, def: this.teamPlayers('def').length },
      full: this.players().length >= MAX_ACTIVE_PLAYERS,
      spectators: this.clients.size - this.players().length,
      phase: this.phase,
      score: this.score,
    };
  }

  publicPlayer(c) {
    return { id: c.id, name: c.name, team: c.team, role: c.role, alive: c.alive, kills: c.kills, deaths: c.deaths, ping: c.ping };
  }

  sendInv(c, force = false) {
    this.send(c, { t: 'inv', inv: c.inv, cur: c.cur, kit: c.kit, force });
  }

  sendStat(c) {
    this.send(c, { t: 'stat', hp: Math.max(0, Math.round(c.hp)), armor: Math.round(c.armor), helmet: c.helmet, money: c.money, alive: c.alive });
  }

  roundInfo() {
    return {
      t: 'round', phase: this.phase, phaseEnd: this.phaseEnd, buyEnd: this.buyEnd,
      round: this.roundNum, score: this.score,
      teams: this.players().map((p) => [p.id, p.team]),
    };
  }

  broadcastRound() {
    this.broadcast(this.roundInfo());
  }

  sysChat(text) {
    this.broadcast({ t: 'chat', id: 0, name: '', team: null, m: text, sys: true });
  }

  // ---------- entrada / saída ----------

  addClient(ws, name) {
    // todo mundo entra olhando o mapa e depois escolhe o time (handleTeam)
    if (this.clients.size >= MAX_ACTIVE_PLAYERS + MAX_SPECTATORS) return null;
    const c = {
      id: nextId++, name, ws, role: 'spec', team: null, lastTeam: -1e9,
      alive: false, hp: 100, armor: 0, helmet: false, kit: false, money: RULES.startMoney,
      kills: 0, deaths: 0, ping: 0,
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, onGround: true, slide: false, vx: 0, vy: 0, vz: 0, scoped: 0,
      inv: emptyInventory(), cur: 'knife',
      tp: 0, lastFire: 0, lastThrow: 0, reloading: false, reloadEnd: 0, reloadNext: 0, drawEnd: 0,
      planting: null, defusing: null, hist: [], stT: 0, respawnAt: 0, rejects: 0,
      rateWindow: 0, rateCount: 0, lastChat: 0,
    };
    this.clients.set(c.id, c);

    this.send(c, {
      t: 'welcome', id: c.id, code: this.code, role: c.role, team: c.team, st: now(),
      phase: this.phase, phaseEnd: this.phaseEnd, buyEnd: this.buyEnd, round: this.roundNum, score: this.score,
      players: [...this.clients.values()].map((x) => this.publicPlayer(x)),
      bomb: this.bomb ? this.bombInfo() : null,
      smokes: this.smokes.map((s) => ({ x: s.x, y: s.y, z: s.z, until: s.until })),
    });
    this.broadcast({ t: 'join', p: this.publicPlayer(c) }, c);
    return c;
  }

  // Escolha de time: 'atk' (TR), 'def' (CT), 'auto' ou 'spec'
  handleTeam(c, want) {
    const t = now();
    if (t - c.lastTeam < 700) { this.sendTeam(c); return; }
    let team = want;
    if (team === 'auto') {
      const n = (x) => this.teamPlayers(x).filter((p) => p !== c).length;
      team = n('atk') === n('def') ? (Math.random() < 0.5 ? 'atk' : 'def') : n('atk') < n('def') ? 'atk' : 'def';
    }
    if (team !== 'atk' && team !== 'def' && team !== 'spec') return;
    if (team === 'spec' ? c.role === 'spec' && c.lastTeam > 0 : c.team === team) { this.sendTeam(c); return; }
    if (team !== 'spec' && this.teamPlayers(team).length >= MAX_PER_TEAM) {
      this.send(c, { t: 'teamFail', msg: `O time ${TEAM_INFO[team].short} está cheio.` });
      return;
    }
    c.lastTeam = t;
    const wasPlayer = c.role === 'player';
    if (wasPlayer) this.takeOut(c);
    if (team === 'spec') {
      c.role = 'spec'; c.team = null;
      this.sysChat(`${c.name} está assistindo.`);
    } else {
      this.initPlayer(c, team, wasPlayer);
      this.sysChat(`${c.name} entrou no time ${TEAM_INFO[team].short}.`);
    }
    this.sendTeam(c);
    this.broadcast({ t: 'join', p: this.publicPlayer(c) }, c);

    if (this.isWarm() || (wasPlayer && !this.bothTeams())) { this.afterRosterChange(c); return; }
    if (c.role === 'player' && this.phase === PHASE.FREEZE) this.spawnRound(c); // rodada ainda não começou: entra já
    this.checkRoundEnd();
    this.sendBoard();
  }

  sendTeam(c) {
    this.send(c, { t: 'team', team: c.team, role: c.role, wait: c.role === 'player' && !c.alive && !this.isWarm() && this.phase !== PHASE.FREEZE });
  }

  // Tira o jogador do mapa sem contar morte: larga a bomba e a arma para o time
  takeOut(c) {
    if (c.alive && !this.isWarm()) {
      if (c.inv.bomb) this.dropBomb(c, true);
      const slot = c.inv.primary ? 'primary' : null;
      if (slot) this.dropItem(c, slot, true);
    }
    if (c.defusing) this.broadcast({ t: 'defuse', id: c.id, on: false });
    c.alive = false; c.respawnAt = 0;
    c.planting = null; c.defusing = null; c.reloading = false; c.scoped = 0;
    c.inv = emptyInventory(); c.cur = 'knife';
  }

  // Alguém entrou, saiu ou trocou de lado: decide se a partida pode começar ou precisa esperar
  afterRosterChange(joined = null) {
    if (this.isWarm()) {
      if (joined && joined.role === 'player') this.spawnWarm(joined);
      if (!this.bothTeams()) { if (this.phase === PHASE.COUNTDOWN) this.resetToWarmup(); } else if (this.phase === PHASE.WARMUP) this.startCountdown();
    } else if (!this.bothTeams()) this.resetToWarmup();
    else this.checkRoundEnd();
  }

  initPlayer(c, team, keepScore = false) {
    c.role = 'player';
    c.team = team;
    c.alive = false;
    if (!keepScore) { c.kills = 0; c.deaths = 0; }
    c.money = this.isWarm() ? RULES.maxMoney : RULES.startMoney;
    c.inv = newInventory();
    c.armor = 0; c.helmet = false; c.kit = false;
  }

  removeClient(id) {
    const c = this.clients.get(id);
    if (!c) return;
    const wasPlayer = c.role === 'player';
    if (wasPlayer) this.takeOut(c);
    this.clients.delete(id);
    this.broadcast({ t: 'leave', id });
    if (c.name) this.sysChat(`${c.name} saiu.`);
    if (wasPlayer && this.clients.size) this.afterRosterChange();
    if (this.clients.size === 0) this.manager.removeRoom(this);
  }

  // ---------- fases ----------

  resetToWarmup() {
    this.phase = PHASE.WARMUP;
    this.phaseEnd = 0;
    this.buyEnd = 0;
    this.roundNum = 0;
    this.score = { atk: 0, def: 0 };
    this.lossStreak = { atk: 0, def: 0 };
    this.items = []; this.nades = []; this.smokes = []; this.bomb = null;
    this.broadcast({ t: 'clear' });
    for (const p of this.players()) {
      p.money = RULES.maxMoney;
      p.inv = newInventory(); p.armor = 0; p.helmet = false; p.kit = false;
      this.spawnWarm(p);
    }
    this.broadcastRound();
  }

  startCountdown() {
    this.phase = PHASE.COUNTDOWN;
    this.phaseEnd = now() + RULES.matchStartCountdown * 1000;
    this.broadcastRound();
    this.sysChat('Os dois times têm gente. A partida vai começar!');
  }

  startMatch() {
    this.score = { atk: 0, def: 0 };
    this.lossStreak = { atk: 0, def: 0 };
    this.roundNum = 0;
    for (const p of this.players()) {
      p.money = RULES.startMoney;
      p.kills = 0; p.deaths = 0;
      p.alive = false; // força reset completo do inventário
    }
    this.broadcast({ t: 'matchStart' });
    this.startRound();
  }

  startRound() {
    const t = now();
    this.roundNum = this.score.atk + this.score.def + 1;
    this.phase = PHASE.FREEZE;
    this.phaseEnd = t + RULES.freezeTime * 1000;
    this.buyEnd = this.phaseEnd + RULES.buyTime * 1000;
    this.items = []; this.nades = []; this.smokes = []; this.bomb = null;
    this.broadcast({ t: 'clear' });
    // um só TR leva a bomba, sorteado a cada rodada
    const atk = this.teamPlayers('atk');
    const carrier = atk[Math.floor(Math.random() * atk.length)];
    const idx = { atk: 0, def: 0 };
    this.broadcastRound();
    for (const p of this.players()) this.spawnRound(p, p === carrier, idx[p.team]++);
    this.sendBoard();
  }

  spawnRound(p, bomb = false, index = this.freeSpawn(p)) {
    if (!p.alive) {
      p.inv = newInventory();
      p.armor = 0; p.helmet = false; p.kit = false;
    }
    p.hp = 100;
    p.alive = true;
    p.inv.bomb = bomb;
    p.planting = null; p.defusing = null; p.reloading = false; p.scoped = 0;
    p.cur = p.inv.primary ? 'primary' : 'secondary';
    this.spawnAt(p, index);
    this.sendInv(p, true);
    this.sendStat(p);
  }

  // Primeiro ponto do time sem ninguém em cima
  freeSpawn(p) {
    const list = SPAWNS[p.team] || SPAWNS.atk;
    const i = list.findIndex((s) => !this.players().some((q) => q !== p && q.alive && Math.hypot(q.x - s.x, q.z - s.z) < 1));
    return i < 0 ? Math.floor(Math.random() * list.length) : i;
  }

  spawnAt(p, index = 0) {
    const list = SPAWNS[p.team] || SPAWNS.atk;
    const sp = list[index % list.length];
    p.x = sp.x; p.y = 0.02; p.z = sp.z; p.yaw = sp.yaw; p.pitch = 0; p.crouch = 0;
    p.vx = 0; p.vy = 0; p.vz = 0; p.onGround = true;
    p.tp++;
    p.hist = [];
    p.stT = now();
    p.rejects = 0;
    this.send(p, { t: 'spawn', x: p.x, y: p.y, z: p.z, yaw: p.yaw, tp: p.tp });
  }

  spawnWarm(p) {
    p.alive = true;
    p.hp = 100;
    p.planting = null; p.defusing = null; p.reloading = false; p.scoped = 0;
    if (!p.inv.secondary && !p.inv.primary) p.inv = newInventory();
    p.inv.bomb = false;
    p.cur = bestSlot(p);
    p.money = RULES.maxMoney;
    this.spawnAt(p, this.freeSpawn(p));
    this.sendInv(p, true);
    this.sendStat(p);
  }

  nextRound() {
    const done = this.score.atk + this.score.def;
    if (done === RULES.halftimeAfter) {
      for (const p of this.players()) {
        p.team = otherTeam(p.team);
        p.money = RULES.startMoney;
        p.alive = false; // reset de inventário
      }
      this.score = { atk: this.score.def, def: this.score.atk };
      this.lossStreak = { atk: 0, def: 0 };
      this.broadcast({ t: 'halftime' });
      this.sysChat('Intervalo: troca de lados!');
    }
    this.startRound();
  }

  endRound(winner, reason) {
    if (this.phase !== PHASE.LIVE && this.phase !== PHASE.PLANTED) return;
    const t = now();
    const loser = otherTeam(winner);
    const wasPlanted = !!this.bomb;
    this.score[winner]++;
    for (const p of this.players()) {
      if (p.planting) p.planting = null;
      if (p.defusing) p.defusing = null;
    }
    const winReward = { elim: ECON.winElimination, bomb: ECON.winBomb, defuse: ECON.winDefuse, time: ECON.winTime }[reason] || ECON.winElimination;
    const lossReward = Math.min(ECON.lossMax, ECON.lossBase + ECON.lossStep * this.lossStreak[loser]);
    for (const p of this.players()) {
      if (p.team === winner) this.addMoney(p, winReward);
      else this.addMoney(p, lossReward + (loser === 'atk' && wasPlanted ? ECON.plantedLossBonus : 0));
    }
    this.lossStreak[loser] = Math.min(4, this.lossStreak[loser] + 1);
    this.lossStreak[winner] = 0;
    const matchOver = this.score[winner] >= RULES.roundsToWin;
    this.phase = matchOver ? PHASE.GAMEOVER : PHASE.END;
    this.phaseEnd = t + (matchOver ? RULES.gameOverDelay : RULES.roundEndDelay) * 1000;
    const winners = this.players().filter((p) => p.team === winner).map((p) => p.name);
    this.broadcast({ t: 'roundEnd', winner, reason, score: this.score, matchOver, winners });
    this.broadcastRound();
    for (const p of this.players()) this.sendStat(p);
    this.sendBoard();
  }

  checkRoundEnd() {
    if (this.phase !== PHASE.LIVE && this.phase !== PHASE.PLANTED) return;
    const ps = this.players();
    const atkAlive = ps.filter((p) => p.team === 'atk' && p.alive).length;
    const defAlive = ps.filter((p) => p.team === 'def' && p.alive).length;
    if (this.phase === PHASE.LIVE) {
      if (defAlive === 0) return this.endRound('atk', 'elim');
      if (atkAlive === 0) return this.endRound('def', 'elim');
    } else if (defAlive === 0) {
      return this.endRound('atk', 'elim');
    }
  }

  addMoney(p, amount) {
    if (this.isWarm()) { p.money = RULES.maxMoney; return; }
    p.money = clamp(Math.round(p.money + amount), 0, RULES.maxMoney);
  }

  sendBoard() {
    this.broadcast({ t: 'board', p: this.players().map((p) => [p.id, p.kills, p.deaths, Math.round(p.ping)]) });
  }

  // ---------- tick ----------

  tick() {
    const t = now();
    const dt = Math.min(0.1, (t - this.lastTick) / 1000);
    this.lastTick = t;

    switch (this.phase) {
      case PHASE.COUNTDOWN:
        if (t >= this.phaseEnd) this.startMatch();
        break;
      case PHASE.FREEZE:
        if (t >= this.phaseEnd) {
          this.phase = PHASE.LIVE;
          this.phaseEnd = t + RULES.roundTime * 1000;
          this.broadcastRound();
          this.checkRoundEnd();
        }
        break;
      case PHASE.LIVE:
        if (t >= this.phaseEnd) this.endRound('def', 'time');
        break;
      case PHASE.END:
        if (t >= this.phaseEnd) this.nextRound();
        break;
      case PHASE.GAMEOVER:
        if (t >= this.phaseEnd) {
          if (this.bothTeams()) this.startMatch();
          else this.resetToWarmup();
        }
        break;
      default:
        break;
    }
    if (this.bomb && !this.bomb.done && t >= this.bomb.explodeAt) this.explodeBomb();

    if (this.isWarm()) {
      for (const p of this.players()) if (!p.alive && p.respawnAt && t >= p.respawnAt) { p.respawnAt = 0; this.spawnWarm(p); }
    }

    for (const p of this.players()) {
      this.updateReload(p, t);
      this.updatePlant(p, t);
      this.updateDefuse(p, t);
    }
    this.updateNades(dt, t);
    this.updateItems(dt, t);
    if (this.smokes.length) this.smokes = this.smokes.filter((s) => s.until > t);

    // snapshot (cada jogador leva a hora em que aquela posição valia no computador dele)
    const players = [];
    for (const p of this.players()) {
      let f = 0;
      if (p.alive) f |= PF.ALIVE;
      if (p.onGround) f |= PF.GROUND;
      if (p.alive && p.onGround && p.crouch < 0.5 && Math.hypot(p.vx, p.vz) > 3.4) f |= PF.STEP;
      if (p.planting) f |= PF.PLANT;
      if (p.defusing) f |= PF.DEFUSE;
      if (p.scoped) f |= PF.SCOPED;
      if (p.reloading) f |= PF.RELOAD;
      if (p.alive && p.inv.bomb) f |= PF.BOMB;
      if (p.alive && p.onGround && p.slide) f |= PF.SLIDE;
      const w = weaponOfSlot(p, p.cur);
      players.push([p.id, r3(p.x), r3(p.y), r3(p.z), r3(p.yaw), r3(p.pitch), r2(p.crouch), f, w ? w.id : 'knife', Math.round(p.stT * 10) / 10]);
    }
    const snap = {
      t: 's', st: Math.round(t * 10) / 10, p: players,
      n: this.nades.map((n) => [n.id, n.type, r2(n.x), r2(n.y), r2(n.z)]),
      i: this.items.map((i) => [i.id, i.wid, r2(i.x), r2(i.y), r2(i.z), r2(i.yaw)]),
    };
    this.broadcast(snap);
    if (t - this.lastBoard > 2000) { this.lastBoard = t; this.sendBoard(); }
  }

  // ---------- mensagens ----------

  onMessage(c, m) {
    const t = now();
    if (t - c.rateWindow > 1000) { c.rateWindow = t; c.rateCount = 0; }
    if (++c.rateCount > 260) return;
    switch (m.t) {
      case 'st': return this.handleState(c, m);
      case 'fire': return this.handleFire(c, m);
      case 'throw': return this.handleThrow(c, m);
      case 'rl': return this.handleReload(c);
      case 'sw': return this.handleSwitch(c, m.s);
      case 'buy': return this.handleBuy(c, m.i);
      case 'drop': return this.handleDrop(c);
      case 'use': return this.handleUse(c);
      case 'team': return this.handleTeam(c, m.team);
      case 'plant': return this.handlePlant(c, !!m.on);
      case 'defuse': return this.handleDefuse(c, !!m.on);
      case 'scope': c.scoped = clamp(m.z | 0, 0, 2); return;
      case 'chat': return this.handleChat(c, m);
      case 'ping': return this.handlePing(c, m);
      default: return;
    }
  }

  handlePing(c, m) {
    if (finite(m.r)) c.ping = clamp(m.r, 0, 999);
    this.send(c, { t: 'pong', c: m.c, s: now() });
  }

  handleState(c, m) {
    if (c.role !== 'player' || !c.alive) return;
    if (m.tp !== c.tp) return;
    if (!Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(finite)) return;
    if (finite(m.yaw)) c.yaw = m.yaw % (Math.PI * 2);
    if (finite(m.pitch)) c.pitch = clamp(m.pitch, -1.56, 1.56);
    if (finite(m.c)) c.crouch = clamp(m.c, 0, 1);
    c.onGround = !!m.g;
    c.slide = m.sl === 1 && c.crouch > 0;
    if (Array.isArray(m.v) && m.v.length === 3 && m.v.every(finite)) {
      c.vx = clamp(m.v[0], -30, 30); c.vy = clamp(m.v[1], -40, 30); c.vz = clamp(m.v[2], -30, 30);
    }
    // hora da amostra segundo o cliente, limitada: é ela que deixa o movimento liso para o outro lado
    const t = now();
    c.stT = Math.min(t, Math.max(c.stT + 0.5, finite(m.ct) ? clamp(m.ct, t - 250, t) : t));
    if (this.phase === PHASE.FREEZE) { c.vx = 0; c.vz = 0; this.record(c); return; }
    const [x, y, z] = m.p;
    const bad = x < 0 || x > MAP_W || z < 0 || z > MAP_D || y < -1 || y > 12
      || Math.hypot(x - c.x, z - c.z) > 2.5 || Math.abs(y - c.y) > 3
      || playerOverlaps(BOXES, x, y, z, P.crouchH, 0.08);
    if (bad) {
      if (++c.rejects > 20) {
        // dessincronizado: corrige o cliente
        c.tp++;
        c.rejects = 0;
        this.send(c, { t: 'spawn', x: c.x, y: c.y, z: c.z, yaw: c.yaw, tp: c.tp, fix: true });
      }
      return;
    }
    c.rejects = 0;
    c.x = x; c.y = y; c.z = z;
    this.record(c);
  }

  // Histórico de posições para a compensação de lag
  record(c) {
    const h = c.hist;
    h.push({ t: c.stT, x: c.x, y: c.y, z: c.z, yaw: c.yaw, crouch: c.crouch });
    while (h.length > 2 && c.stT - h[0].t > 1000) h.shift();
  }

  poseAt(p, rt) {
    const h = p.hist;
    if (!h.length || rt >= h[h.length - 1].t) return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, crouch: p.crouch };
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (a.t <= rt) {
        const k = b.t > a.t ? clamp((rt - a.t) / (b.t - a.t), 0, 1) : 1;
        return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: lerpAngle(a.yaw, b.yaw, k), crouch: lerp(a.crouch, b.crouch, k) };
      }
    }
    const f = h[0];
    return { x: f.x, y: f.y, z: f.z, yaw: f.yaw, crouch: f.crouch };
  }

  eye(c) {
    return [c.x, c.y + eyeHeight(c.crouch), c.z];
  }

  shotOrigin(c, o) {
    const e = this.eye(c);
    if (Array.isArray(o) && o.length === 3 && o.every(finite) && Math.hypot(o[0] - e[0], o[1] - e[1], o[2] - e[2]) < 1.6) return o;
    return e;
  }

  rewindTime(rt) {
    const t = now();
    return finite(rt) ? clamp(rt, t - MAX_REWIND_MS, t) : t;
  }

  enemiesOf(c) {
    return this.players().filter((q) => q !== c && q.alive && q.team !== c.team);
  }

  handleFire(c, m) {
    if (c.role !== 'player' || !c.alive || this.phase === PHASE.FREEZE) return;
    if (c.cur === 'knife') return this.handleKnife(c, m);
    const g = c.inv[c.cur];
    if (!g || (c.cur !== 'primary' && c.cur !== 'secondary')) return;
    const w = WEAPONS[g.wid];
    if (!isGun(w) || (m.w && m.w !== g.wid)) return;
    const t = now();
    if (t < c.drawEnd) return;
    if (t - c.lastFire < w.rate * 1000 * 0.72) return;
    if (c.reloading) {
      if (w.reloadType === 'shell' && g.mag > 0) c.reloading = false;
      else return;
    }
    if (g.mag <= 0) return;
    g.mag--;
    c.lastFire = t;
    if (c.planting) c.planting = null;

    const o = this.shotOrigin(c, m.o);
    const pellets = w.pellets || 1;
    let dirs = Array.isArray(m.d) ? m.d.slice(0, pellets).map(normDir).filter(Boolean) : [];
    if (!dirs.length) dirs = [dirFromAngles(c.yaw, c.pitch)];
    const rt = this.rewindTime(m.rt);
    const enemies = this.enemiesOf(c).map((q) => ({ q, pose: this.poseAt(q, rt) }));
    const ends = [];
    const dmgMap = new Map();
    for (const d of dirs) {
      const res = this.traceBullet(o, d, w, enemies);
      ends.push([r2(res.end[0]), r2(res.end[1]), r2(res.end[2]), res.kind]);
      if (res.victim) {
        const dmg = this.calcDamage(w.dmg * ZONE_MULT[res.zone] * Math.pow(w.falloff || 1, res.dist / 10) * res.mul, w.armorPen, res.zone, res.victim);
        const acc = dmgMap.get(res.victim) || { hp: 0, armor: 0, zone: res.zone };
        acc.hp += dmg.hp; acc.armor += dmg.armor;
        if (res.zone === 'head') acc.zone = 'head';
        dmgMap.set(res.victim, acc);
      }
    }
    this.broadcast({ t: 'shot', id: c.id, w: w.id, o: o.map(r2), e: ends }, c);
    for (const [victim, acc] of dmgMap) {
      this.applyDamage(victim, c, Math.max(1, Math.round(acc.hp)), Math.round(acc.armor), w.id, acc.zone, o);
    }
  }

  traceBullet(o, d, w, enemies) {
    let origin = o;
    let traveled = 0;
    let pen = w.pen || 0;
    let mul = 1;
    const maxRange = 250;
    for (let iter = 0; iter < 4; iter++) {
      const left = maxRange - traveled;
      const wall = raycastWorld(BOXES, origin, d, left);
      const wallT = wall ? wall.t : left;
      let best = null;
      for (const e of enemies) {
        if (!e.q.alive) continue;
        const h = raycastPlayer(origin, d, e.pose, wallT);
        if (h && (!best || h.t < best.t)) best = { q: e.q, t: h.t, zone: h.zone };
      }
      if (best) {
        return {
          end: [origin[0] + d[0] * best.t, origin[1] + d[1] * best.t, origin[2] + d[2] * best.t],
          kind: 1, victim: best.q, zone: best.zone, dist: traveled + best.t, mul,
        };
      }
      if (!wall) return { end: [origin[0] + d[0] * left, origin[1] + d[1] * left, origin[2] + d[2] * left], kind: 2 };
      const thickness = wall.tExit - wall.t;
      if (pen > 0 && wall.box.pen && thickness < 2.6) {
        pen--;
        mul *= w.pen >= 2 ? 0.75 : 0.5;
        const step = wall.tExit + 0.02;
        traveled += step;
        origin = [origin[0] + d[0] * step, origin[1] + d[1] * step, origin[2] + d[2] * step];
        continue;
      }
      return { end: wall.point, kind: 0 };
    }
    return { end: origin, kind: 0 };
  }

  calcDamage(raw, armorPen, zone, victim) {
    let hp = raw;
    let armorDmg = 0;
    const protectedZone = zone !== 'legs' && (zone !== 'head' || victim.helmet);
    if (victim.armor > 0 && protectedZone) {
      hp = raw * armorPen;
      armorDmg = (raw - hp) * 0.5;
      if (armorDmg > victim.armor) {
        hp += (armorDmg - victim.armor) * 2;
        armorDmg = victim.armor;
      }
    }
    return { hp, armor: armorDmg };
  }

  applyDamage(victim, attacker, hp, armorDmg, wid, zone, fromPos) {
    if (!victim.alive) return;
    victim.hp -= hp;
    victim.armor = Math.max(0, victim.armor - armorDmg);
    const from = fromPos ? [r2(fromPos[0]), r2(fromPos[2])] : null;
    this.send(victim, { t: 'dmg', hp: Math.max(0, Math.round(victim.hp)), armor: Math.round(victim.armor), amt: hp, zone, from, by: attacker ? attacker.id : 0 });
    if (attacker && attacker !== victim) this.send(attacker, { t: 'hit', zone, amt: hp, kill: victim.hp <= 0, v: victim.id });
    if (victim.hp <= 0) this.killPlayer(victim, attacker, wid, zone === 'head');
    else this.sendStat(victim);
  }

  killPlayer(victim, killer, wid, hs) {
    victim.alive = false;
    victim.hp = 0;
    victim.deaths++;
    victim.planting = null; victim.defusing = null; victim.reloading = false; victim.scoped = 0;
    const slot = victim.inv.primary ? 'primary' : victim.inv.secondary ? 'secondary' : null;
    if (slot && !this.isWarm()) this.dropItem(victim, slot, true);
    if (victim.inv.bomb && !this.isWarm()) this.dropBomb(victim, true);
    victim.inv = emptyInventory();
    victim.kit = false;
    victim.cur = 'knife';
    if (killer && killer !== victim) {
      killer.kills++;
      const w = WEAPONS[wid];
      this.addMoney(killer, w && w.reward != null ? w.reward : 300);
      this.sendStat(killer);
    }
    this.broadcast({ t: 'kill', k: killer ? killer.id : 0, v: victim.id, w: wid, hs: !!hs });
    this.sendStat(victim);
    this.sendInv(victim, true);
    this.sendBoard();
    if (this.isWarm()) victim.respawnAt = now() + RULES.warmupRespawn * 1000;
    else this.checkRoundEnd();
  }

  handleKnife(c, m) {
    const w = WEAPONS.knife;
    const alt = !!m.alt;
    const t = now();
    if (t < c.drawEnd) return;
    if (t - c.lastFire < (alt ? w.rate2 : w.rate) * 1000 * 0.72) return;
    c.lastFire = t;
    const o = this.shotOrigin(c, m.o);
    const d = (Array.isArray(m.d) && normDir(m.d[0])) || dirFromAngles(c.yaw, c.pitch);
    const rt = this.rewindTime(m.rt);
    let best = null;
    for (const q of this.enemiesOf(c)) {
      const pose = this.poseAt(q, rt);
      const h = raycastPlayer(o, d, pose, w.range, 0.12);
      if (h && (!best || h.t < best.t)) best = { q, t: h.t, zone: h.zone, pose };
    }
    const wall = raycastWorld(BOXES, o, d, w.range);
    if (best && (!wall || wall.t > best.t)) {
      let dmg = alt ? w.dmg2 : w.dmg;
      const vf = [-Math.sin(best.pose.yaw), -Math.cos(best.pose.yaw)];
      const tx = best.pose.x - c.x, tz = best.pose.z - c.z;
      const tl = Math.hypot(tx, tz) || 1;
      const back = (vf[0] * tx + vf[1] * tz) / tl > 0.45;
      if (back) dmg *= alt ? 3 : 2;
      const res = this.calcDamage(dmg, w.armorPen, best.zone === 'legs' ? 'chest' : best.zone, best.q);
      this.broadcast({ t: 'shot', id: c.id, w: 'knife', alt, hit: 1 }, c);
      this.applyDamage(best.q, c, Math.round(res.hp), Math.round(res.armor), 'knife', best.zone, o);
    } else {
      this.broadcast({ t: 'shot', id: c.id, w: 'knife', alt, hit: wall ? 2 : 0 }, c);
    }
  }

  handleReload(c) {
    if (!c.alive || (c.cur !== 'primary' && c.cur !== 'secondary')) return;
    const g = c.inv[c.cur];
    if (!g) return;
    const w = WEAPONS[g.wid];
    if (c.reloading || g.mag >= w.mag || g.res <= 0) return;
    const t = now();
    c.reloading = true;
    c.scoped = 0;
    if (w.reloadType === 'shell') c.reloadNext = t + (w.reloadStart + w.shellTime) * 1000 * 0.9;
    else c.reloadEnd = t + w.reload * 1000 * 0.9;
  }

  updateReload(c, t) {
    if (!c.reloading) return;
    const g = (c.cur === 'primary' || c.cur === 'secondary') ? c.inv[c.cur] : null;
    if (!g || !c.alive) { c.reloading = false; return; }
    const w = WEAPONS[g.wid];
    if (w.reloadType === 'shell') {
      while (c.reloading && t >= c.reloadNext) {
        if (g.mag < w.mag && g.res > 0) { g.mag++; g.res--; c.reloadNext += w.shellTime * 1000 * 0.9; }
        if (g.mag >= w.mag || g.res <= 0) c.reloading = false;
      }
    } else if (t >= c.reloadEnd) {
      const take = Math.min(w.mag - g.mag, g.res);
      g.mag += take; g.res -= take;
      c.reloading = false;
    }
  }

  handleSwitch(c, slot) {
    if (!c.alive || !SLOT_ORDER.includes(slot) || !hasSlot(c, slot) || c.cur === slot) return;
    c.cur = slot;
    c.reloading = false;
    c.scoped = 0;
    c.planting = null;
    const w = weaponOfSlot(c, slot);
    c.drawEnd = now() + (w && w.draw ? w.draw : 0.5) * 1000 * 0.75;
  }

  canBuy(c) {
    if (c.role !== 'player' || !c.alive) return false;
    if (this.isWarm()) return true;
    if (this.phase !== PHASE.FREEZE && this.phase !== PHASE.LIVE) return false;
    if (now() > this.buyEnd) return false;
    return inRect(BUY_ZONES[c.team], c.x, c.z);
  }

  handleBuy(c, item) {
    const deny = (msg) => this.send(c, { t: 'buyFail', i: item, msg });
    if (typeof item !== 'string') return;
    if (!this.canBuy(c)) return deny('Fora da zona ou do tempo de compra.');
    const w = WEAPONS[item];
    let price = 0;
    let force = false;
    if (w && w.type === 'grenade') {
      const total = c.inv.he + c.inv.flash + c.inv.smoke;
      if (c.inv[item] >= w.max || total >= MAX_GRENADES) return deny('Limite de granadas.');
      price = w.price;
      if (c.money < price) return deny('Dinheiro insuficiente.');
      c.inv[item]++;
    } else if (w && isGun(w)) {
      price = w.price;
      if (c.money < price) return deny('Dinheiro insuficiente.');
      if (c.inv[w.slot]) {
        if (this.isWarm()) c.inv[w.slot] = null;
        else this.dropItem(c, w.slot, false);
      }
      c.inv[w.slot] = makeGun(item);
      c.cur = w.slot;
      c.reloading = false;
      c.drawEnd = now() + w.draw * 1000 * 0.75;
      force = true;
    } else if (item === 'vest') {
      if (c.armor >= 100) return deny('Você já tem colete.');
      price = 650;
      if (c.money < price) return deny('Dinheiro insuficiente.');
      c.armor = 100;
    } else if (item === 'vesthelm') {
      if (c.armor >= 100 && c.helmet) return deny('Você já tem colete e capacete.');
      price = c.armor >= 100 ? 350 : 1000;
      if (c.money < price) return deny('Dinheiro insuficiente.');
      c.armor = 100; c.helmet = true;
    } else if (item === 'kit') {
      if (c.team !== 'def') return deny('Só CT usa kit.');
      if (c.kit) return deny('Você já tem kit.');
      price = 400;
      if (c.money < price) return deny('Dinheiro insuficiente.');
      c.kit = true;
    } else {
      return deny('Item inválido.');
    }
    c.money -= price;
    if (this.isWarm()) c.money = RULES.maxMoney;
    this.sendInv(c, force);
    this.sendStat(c);
    this.send(c, { t: 'bought', i: item });
  }

  dropItem(c, slot, fromDeath) {
    const g = c.inv[slot];
    if (!g) return null;
    c.inv[slot] = null;
    if (this.items.length >= 30) this.items.splice(this.items.findIndex((i) => i.wid !== 'bomb'), 1);
    return this.throwItem(c, slot, { wid: g.wid, mag: g.mag, res: g.res }, fromDeath);
  }

  dropBomb(c, fromDeath) {
    c.inv.bomb = false;
    c.planting = null;
    this.throwItem(c, 'bomb', { wid: 'bomb', mag: 0, res: 0 }, fromDeath);
    for (const p of this.teamPlayers('atk')) if (p !== c) this.send(p, { t: 'bombDrop', by: c.id });
  }

  throwItem(c, slot, what, fromDeath) {
    const d = dirFromAngles(c.yaw, 0);
    const sp = fromDeath ? 1.2 : 4.2;
    const it = {
      id: nextId++, ...what,
      x: c.x, y: c.y + (fromDeath ? 0.7 : 1.3), z: c.z,
      vx: d[0] * sp + clamp(c.vx, -6, 6) * 0.5, vy: fromDeath ? 1 : 2, vz: d[2] * sp + clamp(c.vz, -6, 6) * 0.5,
      r: 0.12, born: now(), dropper: c.id, yaw: c.yaw + (Math.random() - 0.5), resting: false,
    };
    this.items.push(it);
    if (c.cur === slot) c.cur = bestSlot(c);
    return it;
  }

  handleDrop(c) {
    if (c.alive && c.cur === 'bomb' && c.inv.bomb) { this.dropBomb(c, false); this.sendInv(c, true); return; }
    if (!c.alive || (c.cur !== 'primary' && c.cur !== 'secondary')) return;
    if (!c.inv[c.cur]) return;
    c.reloading = false;
    this.dropItem(c, c.cur, false);
    this.sendInv(c, true);
  }

  giveItem(c, it) {
    const w = WEAPONS[it.wid];
    if (it.wid === 'bomb') c.inv.bomb = true;
    else c.inv[w.slot] = { wid: it.wid, mag: it.mag, res: it.res };
    this.items = this.items.filter((x) => x !== it);
    this.sendInv(c, false);
    this.send(c, { t: 'pickup', w: it.wid });
  }

  handleUse(c) {
    if (!c.alive) return;
    let best = null, bd = 1.7;
    for (const it of this.items) {
      if (it.wid === 'bomb') continue; // essa se pega passando por cima
      const d = Math.hypot(it.x - c.x, it.z - c.z);
      if (d < bd && it.y > c.y - 0.6 && it.y < c.y + 1.9) { bd = d; best = it; }
    }
    if (!best) return;
    const w = WEAPONS[best.wid];
    if (c.inv[w.slot]) {
      c.reloading = false;
      this.dropItem(c, w.slot, false);
    }
    this.giveItem(c, best);
    c.cur = w.slot;
    this.sendInv(c, true);
  }

  updateItems(dt, t) {
    for (const it of this.items) {
      if (it.resting) continue;
      for (let i = 0; i < 3; i++) stepProjectile(BOXES, it, dt / 3, 0.15, 0.5);
      if (it.grounded && it.vx === 0 && it.vz === 0 && Math.abs(it.vy) < 0.01) it.resting = true;
    }
    for (const c of this.players()) {
      if (!c.alive) continue;
      for (const it of this.items) {
        if (t - it.born < 350) continue;
        if (it.dropper === c.id && t - it.born < 1500) continue;
        const w = WEAPONS[it.wid];
        if (it.wid === 'bomb' ? c.team !== 'atk' || (this.phase !== PHASE.LIVE && this.phase !== PHASE.FREEZE) : c.inv[w.slot]) continue;
        if (Math.hypot(it.x - c.x, it.z - c.z) < 1.0 && it.y > c.y - 0.6 && it.y < c.y + 1.9) {
          this.giveItem(c, it);
          break;
        }
      }
    }
  }

  // ---------- granadas ----------

  handleThrow(c, m) {
    if (!c.alive || this.phase === PHASE.FREEZE) return;
    const type = m.g;
    if (!GRENADE_TYPES.includes(type) || c.cur !== type || c.inv[type] <= 0) return;
    const t = now();
    if (t - c.lastThrow < 450) return;
    c.lastThrow = t;
    c.inv[type]--;
    const w = WEAPONS[type];
    const eye = this.eye(c);
    const d = normDir(m.d) || dirFromAngles(c.yaw, c.pitch);
    const strength = finite(m.s) ? clamp(m.s, 0.3, 1) : 1;
    const speed = 15.5 * strength + 2;
    const hit = raycastWorld(BOXES, eye, d, 0.7);
    const st = hit ? Math.max(0, hit.t - 0.2) : 0.5;
    const n = {
      id: nextId++, type, owner: c.id,
      x: eye[0] + d[0] * st, y: eye[1] + d[1] * st, z: eye[2] + d[2] * st,
      vx: d[0] * speed + clamp(c.vx, -7, 7) * 0.8,
      vy: d[1] * speed + 1.8 + clamp(c.vy, -5, 7) * 0.5,
      vz: d[2] * speed + clamp(c.vz, -7, 7) * 0.8,
      r: 0.08, born: t, detonate: t + w.fuse * 1000, stillSince: 0, lastBounce: 0,
    };
    this.nades.push(n);
    if (c.inv[type] <= 0) c.cur = bestSlot(c);
    this.sendInv(c, false);
    this.broadcast({ t: 'throw', id: c.id, g: type }, c);
  }

  updateNades(dt, t) {
    if (!this.nades.length) return;
    const keep = [];
    for (const n of this.nades) {
      for (let i = 0; i < 4; i++) {
        const impact = stepProjectile(BOXES, n, dt / 4, 0.42, 0.65);
        if (impact > 2.2 && t - n.lastBounce > 120) {
          n.lastBounce = t;
          this.broadcast({ t: 'bounce', x: r2(n.x), y: r2(n.y), z: r2(n.z), v: r2(Math.min(impact, 15)) });
        }
      }
      let boom = false;
      if (n.type === 'smoke') {
        const still = n.grounded && Math.hypot(n.vx, n.vz) < 0.25;
        if (still && !n.stillSince) n.stillSince = t;
        if ((n.stillSince && t - n.stillSince > 350) || t - n.born > 4500) boom = true;
      } else if (t >= n.detonate) boom = true;
      if (boom) this.detonate(n, t);
      else keep.push(n);
    }
    this.nades = keep;
  }

  detonate(n, t) {
    const pos = [n.x, n.y, n.z];
    if (n.type === 'he') {
      this.broadcast({ t: 'boom', kind: 'he', x: r2(n.x), y: r2(n.y), z: r2(n.z) });
      const owner = this.clients.get(n.owner) || null;
      const R = WEAPONS.he.radius;
      for (const q of this.players()) {
        if (!q.alive) continue;
        if (owner && q !== owner && q.team === owner.team) continue; // granada não machuca aliado
        const cpos = [q.x, q.y + 1.0, q.z];
        const dist = Math.hypot(cpos[0] - pos[0], cpos[1] - pos[1], cpos[2] - pos[2]);
        if (dist > R) continue;
        const pts = [[q.x, q.y + 0.3, q.z], cpos, [q.x, q.y + 1.6, q.z]];
        if (!pts.some((pt) => lineClear(BOXES, pos, pt))) continue;
        const raw = WEAPONS.he.dmg * Math.pow(1 - dist / R, 1.2);
        if (raw < 1) continue;
        let hp = raw, armor = 0;
        if (q.armor > 0) { hp = raw * 0.6; armor = raw * 0.25; }
        this.applyDamage(q, owner && owner.role === 'player' ? owner : null, Math.round(hp), Math.round(armor), 'he', 'chest', pos);
      }
    } else if (n.type === 'flash') {
      this.broadcast({ t: 'flash', x: r2(n.x), y: r2(n.y), z: r2(n.z), owner: n.owner });
    } else if (n.type === 'smoke') {
      const until = t + WEAPONS.smoke.duration * 1000;
      this.smokes.push({ x: n.x, y: n.y, z: n.z, until });
      this.broadcast({ t: 'smoke', x: r2(n.x), y: r2(n.y), z: r2(n.z), until });
    }
  }

  // ---------- bomba ----------

  bombInfo() {
    const b = this.bomb;
    return { x: r2(b.x), y: r2(b.y), z: r2(b.z), site: b.site, explodeAt: b.explodeAt, done: !!b.done };
  }

  handlePlant(c, on) {
    if (!on) { if (c.planting) { c.planting = null; } return; }
    if (c.planting || !c.alive || this.phase !== PHASE.LIVE || c.team !== 'atk') return;
    if (!c.inv.bomb || c.cur !== 'bomb' || !siteAt(c.x, c.z)) return;
    c.planting = { start: now(), x: c.x, z: c.z };
  }

  updatePlant(c, t) {
    if (!c.planting) return;
    const ok = c.alive && this.phase === PHASE.LIVE && c.cur === 'bomb' && c.inv.bomb
      && Math.hypot(c.x - c.planting.x, c.z - c.planting.z) < 0.7 && siteAt(c.x, c.z);
    if (!ok) { c.planting = null; this.send(c, { t: 'plantCancel' }); return; }
    if (t - c.planting.start >= RULES.plantTime * 1000) this.plantBomb(c, t);
  }

  plantBomb(c, t) {
    c.planting = null;
    c.inv.bomb = false;
    c.cur = bestSlot(c);
    const site = siteAt(c.x, c.z);
    this.bomb = { x: c.x, y: c.y, z: c.z, site, plantedAt: t, explodeAt: t + RULES.bombTime * 1000, planter: c.id, done: false };
    this.phase = PHASE.PLANTED;
    this.phaseEnd = this.bomb.explodeAt;
    this.addMoney(c, ECON.plantReward);
    this.broadcast({ t: 'planted', ...this.bombInfo(), by: c.id });
    this.broadcastRound();
    this.sendInv(c, true);
    this.sendStat(c);
  }

  handleDefuse(c, on) {
    if (!on) {
      if (c.defusing) { c.defusing = null; this.broadcast({ t: 'defuse', id: c.id, on: false }); }
      return;
    }
    if (c.defusing || !c.alive || this.phase !== PHASE.PLANTED || c.team !== 'def' || !this.bomb || this.bomb.done) return;
    if (Math.hypot(c.x - this.bomb.x, c.z - this.bomb.z) > 2.0 || Math.abs(c.y - this.bomb.y) > 1.5) return;
    const dur = c.kit ? RULES.defuseKitTime : RULES.defuseTime;
    c.defusing = { start: now(), dur };
    this.broadcast({ t: 'defuse', id: c.id, on: true, dur });
  }

  updateDefuse(c, t) {
    if (!c.defusing) return;
    const b = this.bomb;
    const ok = c.alive && this.phase === PHASE.PLANTED && b && !b.done
      && Math.hypot(c.x - b.x, c.z - b.z) < 2.3 && Math.abs(c.y - b.y) < 1.8;
    if (!ok) { c.defusing = null; this.broadcast({ t: 'defuse', id: c.id, on: false }); return; }
    if (t - c.defusing.start >= c.defusing.dur * 1000) {
      c.defusing = null;
      b.done = true;
      this.addMoney(c, ECON.defuseReward);
      this.broadcast({ t: 'defused', by: c.id });
      this.endRound('def', 'defuse');
    }
  }

  explodeBomb() {
    const b = this.bomb;
    b.done = true;
    this.broadcast({ t: 'boom', kind: 'bomb', x: r2(b.x), y: r2(b.y), z: r2(b.z) });
    const planter = this.clients.get(b.planter) || null;
    for (const q of this.players()) {
      if (!q.alive) continue;
      const dist = Math.hypot(q.x - b.x, q.y + 1 - b.y, q.z - b.z);
      if (dist > 22) continue;
      let dmg = 230 * Math.pow(1 - dist / 22, 1.5);
      if (q.armor > 0) dmg *= 0.82;
      if (dmg < 1) continue;
      this.applyDamage(q, planter && planter.role === 'player' && planter.team !== q.team ? planter : null, Math.round(dmg), 0, 'bomb', 'chest', [b.x, b.y, b.z]);
    }
    if (this.phase === PHASE.PLANTED) this.endRound('atk', 'bomb');
  }

  // ---------- chat ----------

  handleChat(c, m) {
    const t = now();
    if (t - c.lastChat < 400) return;
    c.lastChat = t;
    const text = String(m.m || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
    if (!text) return;
    if (text === '/reiniciar' || text === '/restart') {
      if (c.role === 'player' && this.bothTeams()) {
        this.sysChat(`${c.name} reiniciou a partida.`);
        this.resetToWarmup();
        this.startCountdown();
      }
      return;
    }
    this.broadcast({ t: 'chat', id: c.id, name: c.name, team: c.team, m: text });
  }
}
