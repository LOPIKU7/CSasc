// Jogo no cliente: renderização, predição local, armas, interpolação dos outros jogadores.
import * as THREE from 'three';
import {
  PHASE, RULES, TEAM_INFO, INTERP_DELAY_MS, INTERP_MIN_MS, INTERP_MAX_MS, CLIENT_SEND_HZ, PF,
} from '/shared/constants.js';
import { WEAPONS, GRENADE_TYPES, isGun, weaponMoveSpeed, itemName } from '/shared/weapons.js';
import { buildMap, BUY_ZONES, inRect, siteAt } from '/shared/map.js';
import {
  createBody, stepPlayer, eyeHeight, raycastWorld, raycastPlayer, lineClear, clamp, lerp, dirFromAngles,
} from '/shared/physics.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { createTextures } from './textures.js';
import { buildWorld } from './world.js';
import {
  PlayerModel, ViewModel, Spring, makeEnvironment, buildBombModel, buildNadeModel, buildItemModel, setFlashTexture,
  boltTime,
} from './models.js';
import { ScopeView } from './scope.js';
import { GPU_OFF } from './gpu.js';
import { Effects } from './effects.js';

const STEP = 1 / 120;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 10000) / 10000;

const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
// altura dos olhos: agachar acelera e freia em vez de andar em linha reta; degraus são diluídos
const eyeOffset = (b) => eyeHeight(b.crouchFrac * b.crouchFrac * (3 - 2 * b.crouchFrac)) - b.stepUp;

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dirOffset(yaw, pitch, ox, oy) {
  const f = dirFromAngles(yaw, pitch);
  const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const tx = Math.tan(ox), ty = Math.tan(oy);
  const d = [f[0] + r[0] * tx + u[0] * ty, f[1] + r[1] * tx + u[1] * ty, f[2] + r[2] * tx + u[2] * ty];
  const l = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / l, d[1] / l, d[2] / l];
}

const surfaceOf = (box) => (box.mat === 'crate' ? box.look || 'crate' : box.mat === 'ground' ? 'sand' : 'wall');

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export class Game {
  constructor(o) {
    this.net = o.net;
    this.settings = o.settings;
    this.audio = o.audio;
    this.ui = o.ui; // { openSettings, openHelp }
    this.canvas = o.canvas;
    const w = o.welcome;
    this.myId = w.id;
    this.code = w.code;
    this.role = w.role;
    this.team = w.team;
    this.phase = w.phase;
    this.phaseEnd = w.phaseEnd;
    this.buyEnd = w.buyEnd;
    this.round = w.round;
    this.score = w.score;
    this.players = new Map();
    for (const p of w.players) this.players.set(p.id, { ...p });

    this.map = buildMap();
    this.boxes = this.map.boxes;

    this.body = createBody(36, 0.02, 64);
    this.resetView();
    this.yaw = 0;
    this.pitch = 0;
    this.tp = -1;
    this.alive = false;
    this.hp = 100; this.armor = 0; this.helmet = false; this.money = 0; this.kit = false;
    this.inv = { primary: null, secondary: null, he: 0, flash: 0, smoke: 0, bomb: false };
    this.cur = 'knife';
    this.prevSlot = 'knife';
    this.ws = this.freshWeaponState();
    this.accum = 0;
    this.jumpBuf = 0;
    this.stepDist = 0;
    this.lastSend = 0;
    this.snaps = [];
    this.interpDelay = INTERP_DELAY_MS;
    this.wantDelay = INTERP_DELAY_MS;
    this.zoomVis = 1;
    this.chGap = 0;
    this.camDip = new Spring(170, 0.7);
    this.camRoll = 0;
    this.slideVis = 0;
    this.slideDustT = 0;
    this.remote = new Map();
    this.itemMeshes = new Map();
    this.nadeMeshes = new Map();
    this.bomb = w.bomb ? { ...w.bomb } : null;
    this.lastBeep = 0;
    this.flash = { start: 0, dur: 0, amt: 0 };
    this.shake = 0;
    this.deathAt = 0;
    this.killerId = 0;
    this.deathEye = new THREE.Vector3();
    this.buyOpen = false;
    this.chatOpen = false;
    this.sbOpen = false;
    this.teamOpen = false;
    this.specTarget = 0;
    this.specFree = false;
    this.free = { x: 36, y: 14, z: 70, yaw: 0, pitch: -0.45 };
    this.fps = 60;
    this.lastHintFlash = 0;
    this.hintFlash = '';
    this.disposed = false;

    // ---------- three.js ----------
    const q = this.settings.quality;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: q !== 'low', powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.03, 700);
    this.camera.rotation.order = 'YXZ';
    this.tex = createTextures(this.renderer);
    this.effects = new Effects(this.scene, this.tex);
    setFlashTexture(this.effects.flashTex);
    this.world = buildWorld(this.scene, this.map, this.tex, q);
    const env = makeEnvironment(this.renderer);
    this.scene.environment = env;
    this.vm = new ViewModel(env);
    this.vm.setTeam(this.team || 'atk');
    this.scopeView = new ScopeView();
    this.bombModel = buildBombModel();
    this.bombModel.visible = false;
    this.scene.add(this.bombModel);

    this.hud = new HUD();
    this.hud.onBuy = (id) => this.buy(id);
    this.input = new Input(this.canvas);
    this.input.raw = this.settings.raw;
    this.input.onKey = (code, e) => this.onUIKey(code, e);
    this.input.onLockChange = (l) => this.onLockChange(l);

    if (w.smokes) {
      const sn = this.net.serverNow(), now = performance.now();
      for (const s of w.smokes) this.effects.addSmoke([s.x, s.y, s.z], now + (s.until - sn), now - 2000);
    }

    this.bindUI();
    this.net.onMessage = (m) => this.onMessage(m);
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();
    this.hud.setTeam(this.team, this.role === 'spec');
    this.hud.e['pause-room'].textContent = `Sala ${this.code}`;
    this.hud.e['share-link'].value = `${location.origin}/?sala=${this.code}`;
    this.openTeam();

    this.beforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', this.beforeUnload);
    this.keepAlive = setInterval(() => { fetch('/healthz', { cache: 'no-store' }).catch(() => {}); }, 240000);

    this.watchGpu();
    this.warmup();
    this.lastFrame = 0;
    this.frame = this.frame.bind(this);
    this.raf = requestAnimationFrame(this.frame);
    window.__game = this;
  }

  // Se o vídeo do navegador cair no meio da partida, espera voltar em vez de deixar a tela preta
  watchGpu() {
    const note = document.getElementById('gpu-lost');
    let timer = null;
    this.canvas.addEventListener('webglcontextlost', () => {
      if (this.disposed) return;
      note.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => { note.hidden = true; this.fatal(GPU_OFF); }, 8000);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(timer);
      // texturas e modelos o three.js reenvia; o reflexo do céu foi gerado na placa e precisa ser refeito
      const env = makeEnvironment(this.renderer);
      this.scene.environment = env;
      this.vm.scene.environment = env;
      note.hidden = true;
    });
  }

  // Sobe modelos e shaders para a placa de vídeo antes de começar, para não engasgar
  // quando o adversário aparece ou na primeira troca de arma
  warmup() {
    const guns = this.vm.warmup();
    this.vm.scene.add(guns);
    this.modelPool = ['atk', 'def'].map((t) => new PlayerModel(t));
    this.modelPool.forEach((m, i) => { m.root.position.set(34 + i * 4, 0, 56); this.scene.add(m.root); });
    this.camera.position.set(36, 1.6, 64);
    try {
      this.renderer.render(this.scene, this.camera);
      this.renderer.render(this.vm.scene, this.vm.camera);
      this.scopeView.render(this.renderer, 0, 0);
    } catch (e) { console.error('[warmup]', e); }
    this.vm.scene.remove(guns);
    for (const m of this.modelPool) this.scene.remove(m.root);
  }

  // Ponto de partida da câmera entre dois passos da física
  resetView() {
    const b = this.body;
    this.prev = { x: b.x, y: b.y, z: b.z, eye: eyeOffset(b) };
    this.view = [b.x, b.y + this.prev.eye, b.z];
  }

  freshWeaponState() {
    return {
      nextFire: 0, drawEnd: 0, reloading: false, reloadEnd: 0, reloadNext: 0, spray: 0, shots: 0,
      punchP: 0, punchY: 0, kickP: 0, kickY: 0, scoped: 0, ads: false, lastZoom: 1, lastShot: 0, rescopeAt: 0, autoReloadAt: 0,
      primed: null, afterThrowAt: 0, planting: null, defusing: null,
    };
  }

  // ---------- UI ----------

  bindUI() {
    const $ = (id) => document.getElementById(id);
    this.uiHandlers = [];
    this.hud.e['team-menu'].querySelectorAll('[data-team]').forEach((b) => b.addEventListener('click', () => this.chooseTeam(b.dataset.team)));
    const on = (el, ev, fn) => { el.addEventListener(ev, fn); this.uiHandlers.push([el, ev, fn]); };
    on($('btn-resume'), 'click', () => { this.audio.init(); this.audio.resume(); this.input.lock(); });
    on($('btn-fullscreen'), 'click', () => {
      const el = document.documentElement;
      const p = el.requestFullscreen ? el.requestFullscreen() : null;
      if (p && p.then) p.then(() => { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => {}); }).catch(() => {});
    });
    on($('btn-team'), 'click', () => this.openTeam());
    on($('btn-settings2'), 'click', () => this.ui.openSettings());
    on($('btn-help2'), 'click', () => this.ui.openHelp());
    on($('btn-leave'), 'click', () => this.leave());
    on($('btn-copy'), 'click', () => {
      const inp = $('share-link');
      inp.select();
      const done = () => { $('btn-copy').textContent = 'Copiado!'; setTimeout(() => { $('btn-copy').textContent = 'Copiar link'; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(inp.value).then(done, () => { document.execCommand('copy'); done(); });
      else { document.execCommand('copy'); done(); }
    });
    on($('buy-close'), 'click', () => this.closeBuy(true));
    const chatInput = $('chat-input');
    on(chatInput, 'keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); this.closeChat(true); } else if (e.key === 'Escape') { e.preventDefault(); this.closeChat(false); }
    });
    on(document, 'keyup', (e) => {
      if (e.code === 'Tab') { this.sbOpen = false; this.hud.e.scoreboard.hidden = true; }
    });
    on($('buy-menu'), 'mousedown', (e) => e.stopPropagation());
    on($('pause'), 'mousedown', (e) => {
      if (e.target === $('pause')) { this.audio.init(); this.audio.resume(); this.input.lock(); }
    });
  }

  onUIKey(code, e) {
    if (e.repeat && code !== 'Tab') return code === 'KeyB' || code === 'Tab';
    if (code === 'Tab') {
      e.preventDefault();
      this.sbOpen = true;
      this.refreshScoreboard();
      this.hud.e.scoreboard.hidden = false;
      return true;
    }
    if (this.teamOpen) {
      if ((code === 'KeyM' || code === 'Escape') && this.chosen) { this.closeTeam(); if (code === 'KeyM') this.input.lock(); return true; }
      return false;
    }
    if (code === 'KeyM' && !this.buyOpen && !this.chatOpen) { this.openTeam(); return true; }
    if (this.buyOpen) {
      if (code === 'KeyB' || code === 'Escape') { this.closeBuy(code === 'KeyB'); return true; }
      const m = /^Digit(\d)$/.exec(code);
      if (m) {
        const id = this.hud.buyKey(Number(m[1]));
        if (id) this.buy(id);
        this.updateBuyMenu();
        return true;
      }
      if (code === 'Backspace') { this.hud.buyKey(0); this.updateBuyMenu(); return true; }
      return false;
    }
    if (code === 'KeyB' && this.input.locked) { this.openBuy(); return true; }
    if ((code === 'KeyY' || code === 'KeyT' || code === 'Enter') && !this.chatOpen) {
      this.openChat();
      return true;
    }
    return false;
  }

  onLockChange(locked) {
    if (locked) {
      this.showPause(false);
      this.audio.resume();
    } else if (!this.buyOpen && !this.chatOpen) {
      this.showPause(true);
    }
  }

  // ---------- escolha de time ----------

  openTeam() {
    this.teamOpen = true;
    this.showPause(false);
    this.hud.e['team-room'].textContent = `Sala ${this.code} — chame a galera com esse código`;
    this.hud.e['team-error'].textContent = '';
    this.refreshTeams();
    this.hud.e['team-menu'].classList.add('show');
    this.input.unlock();
  }

  closeTeam() {
    this.teamOpen = false;
    this.hud.e['team-menu'].classList.remove('show');
    if (!this.input.locked) this.showPause(true); // some sozinho quando o mouse prender
  }

  chooseTeam(team) {
    this.chosen = true;
    this.net.send({ t: 'team', team });
    this.audio.init();
    this.audio.resume();
    this.closeTeam();
    this.input.lock();
  }

  refreshTeams() {
    if (this.teamOpen) this.hud.updateTeamMenu([...this.players.values()], this.myId, this.team);
  }

  onTeam(m) {
    const changed = this.role !== m.role || this.team !== m.team;
    this.role = m.role;
    this.team = m.team;
    const me = this.players.get(this.myId);
    if (me) { me.role = m.role; me.team = m.team; }
    this.hud.setTeam(m.team, m.role === 'spec');
    if (m.team) this.vm.setTeam(m.team);
    this.refreshTeams();
    if (!changed) return;
    // sai do mapa até o servidor mandar nascer
    if (this.alive && this.ws.planting) this.cancelPlant();
    this.alive = false;
    if (me) me.alive = false;
    this.vm.visible = false;
    this.ws = this.freshWeaponState();
    this.closeBuy(false);
    this.killerId = 0;
    this.deathAt = -1e9;
    this.deathEye.copy(this.camera.position);
    this.specTarget = 0;
    this.specFree = false;
    this.hud.setDead(!!m.wait, 'Você entra na próxima rodada', m.team ? `Time ${TEAM_INFO[m.team].short}` : '');
    if (m.role === 'player' && this.phase === PHASE.WARMUP) this.hud.center('Aquecimento', `Esperando alguém no outro time — sala ${this.code}`, 6000);
  }

  showPause(show, first = false) {
    if (show && this.teamOpen) return;
    const el = this.hud.e.pause;
    el.classList.toggle('show', show);
    this.hud.e['pause-title'].textContent = first ? 'Clique para jogar' : 'Pausado';
  }

  openChat() {
    this.chatOpen = true;
    this.input.typing = true;
    this.input.releaseAll();
    const c = this.hud.e.chat;
    c.classList.add('open');
    const inp = this.hud.e['chat-input'];
    inp.value = '';
    setTimeout(() => inp.focus(), 0);
  }

  closeChat(send) {
    const inp = this.hud.e['chat-input'];
    const text = inp.value.trim();
    if (send && text) this.net.send({ t: 'chat', m: text });
    inp.blur();
    this.chatOpen = false;
    this.input.typing = false;
    this.hud.e.chat.classList.remove('open');
    if (!this.input.locked) this.showPause(true);
  }

  canBuyHere() {
    if (this.role !== 'player' || !this.alive) return false;
    if (this.phase === PHASE.WARMUP || this.phase === PHASE.COUNTDOWN) return true;
    if (this.phase !== PHASE.FREEZE && this.phase !== PHASE.LIVE) return false;
    if (this.net.serverNow() > this.buyEnd) return false;
    return inRect(BUY_ZONES[this.team], this.body.x, this.body.z);
  }

  openBuy() {
    if (this.role !== 'player' || !this.alive) return;
    if (!this.canBuyHere()) { this.flashHint('Você só pode comprar no seu spawn, no começo da rodada.'); this.audio.deny(); return; }
    this.buyOpen = true;
    this.hud.buyCat = -1;
    this.updateBuyMenu();
    this.hud.e['buy-menu'].hidden = false;
    this.input.unlock();
  }

  closeBuy(relock) {
    if (!this.buyOpen) return;
    this.buyOpen = false;
    this.hud.e['buy-menu'].hidden = true;
    if (relock) this.input.lock();
    setTimeout(() => { if (!this.input.locked && !this.buyOpen && !this.chatOpen) this.showPause(true); }, 300);
  }

  owns(id) {
    const inv = this.inv;
    if (WEAPONS[id] && isGun(WEAPONS[id])) return (inv.primary && inv.primary.wid === id) || (inv.secondary && inv.secondary.wid === id);
    if (GRENADE_TYPES.includes(id)) return inv[id] > 0;
    if (id === 'vest') return this.armor > 0;
    if (id === 'vesthelm') return this.helmet && this.armor > 0;
    if (id === 'kit') return this.kit;
    return false;
  }

  updateBuyMenu() {
    this.hud.updateBuyMenu(this.money, (id) => this.owns(id), this.team, this.armor, this.helmet);
  }

  buy(id) {
    if (!this.canBuyHere()) { this.audio.deny(); return; }
    this.net.send({ t: 'buy', i: id });
  }

  flashHint(text) {
    this.hintFlash = text;
    this.lastHintFlash = performance.now();
  }

  refreshScoreboard() {
    const list = [];
    const specs = [];
    for (const p of this.players.values()) {
      if (p.role === 'spec') { specs.push(p.name); continue; }
      if (!p.team) continue;
      const r = this.remote.get(p.id);
      list.push({ ...p, alive: p.id === this.myId ? this.alive : r ? r.alive : p.alive });
    }
    // meu time primeiro, depois por abates
    const first = this.team || 'atk';
    list.sort((a, b) => (a.team !== b.team ? (a.team === first ? -1 : 1) : b.kills - a.kills || a.deaths - b.deaths));
    this.hud.scoreboard(list, this.myId, this.code, specs);
  }

  applySettings(s) {
    this.settings = s;
    this.input.raw = s.raw;
    this.audio.setVolume(s.volume);
    this.resize();
  }

  // ---------- rede ----------

  onMessage(m) {
    const now = performance.now();
    switch (m.t) {
      case 's': {
        m.map = new Map();
        for (const e of m.p) { m.map.set(e[0], e); this.bufferPose(e, now); }
        this.snaps.push(m);
        if (this.snaps.length > 90) this.snaps.shift();
        break;
      }
      case 'round': this.onRound(m); break;
      case 'spawn': this.onSpawn(m); break;
      case 'inv': this.onInv(m); break;
      case 'stat': this.onStat(m); break;
      case 'shot': this.onRemoteShot(m, now); break;
      case 'hit':
        this.hud.hitmarker(m.zone === 'head');
        this.audio.hitMarker(m.zone === 'head');
        break;
      case 'dmg': this.onDamage(m); break;
      case 'kill': this.onKill(m, now); break;
      case 'throw': {
        const r = this.remote.get(m.id);
        if (r && r.pose) this.audio.throwNade([r.pose.x, r.pose.y + 1.5, r.pose.z]);
        break;
      }
      case 'bounce': this.audio.bounce([m.x, m.y, m.z], m.v); break;
      case 'boom': {
        const p = [m.x, m.y, m.z];
        const big = m.kind === 'bomb';
        this.effects.explosion(p, big);
        this.audio.explosion(p, big);
        const d = this.camera.position.distanceTo(_v1.set(m.x, m.y, m.z));
        this.shake = Math.max(this.shake, clamp((big ? 40 : 18) / (d + 2), 0, 1.2));
        if (big && this.bomb) this.bomb.done = true;
        break;
      }
      case 'flash': this.onFlash(m, now); break;
      case 'smoke': {
        const until = now + (m.until - this.net.serverNow());
        this.effects.addSmoke([m.x, m.y, m.z], until, now);
        this.audio.smoke([m.x, m.y, m.z]);
        break;
      }
      case 'planted': {
        this.bomb = { x: m.x, y: m.y, z: m.z, site: m.site, explodeAt: m.explodeAt, done: false };
        if (m.by === this.myId) { this.ws.planting = null; }
        this.hud.center('Bomba plantada!', `Ponto ${m.site} — ${this.team === 'def' ? 'desarme com E!' : 'proteja a bomba!'}`, 3000, '#ff6b57');
        this.audio.planted();
        break;
      }
      case 'defuse': {
        if (m.id === this.myId) { if (!m.on) this.ws.defusing = null; } else if (m.on && this.bomb) this.audio.defuseTick([this.bomb.x, this.bomb.y, this.bomb.z]);
        break;
      }
      case 'defused':
        if (this.bomb) this.bomb.done = true;
        this.audio.defused();
        break;
      case 'plantCancel': this.ws.planting = null; break;
      case 'roundEnd': this.onRoundEnd(m); break;
      case 'matchStart':
        this.hud.center('A partida começou!', `Primeiro a vencer ${RULES.roundsToWin} rodadas`, 3000);
        break;
      case 'halftime':
        this.hud.center('Intervalo', 'Troca de lados! Dinheiro reiniciado.', 4000, 'var(--accent-2)');
        break;
      case 'clear':
        this.effects.clearRound();
        this.bomb = null;
        for (const mesh of this.itemMeshes.values()) this.scene.remove(mesh);
        this.itemMeshes.clear();
        for (const mesh of this.nadeMeshes.values()) this.scene.remove(mesh);
        this.nadeMeshes.clear();
        break;
      case 'join':
        this.players.set(m.p.id, { ...m.p });
        this.refreshTeams();
        break;
      case 'leave': {
        this.players.delete(m.id);
        if (this.poses) this.poses.delete(m.id);
        const r = this.remote.get(m.id);
        if (r) { this.scene.remove(r.model.root); this.modelPool.push(r.model); this.remote.delete(m.id); }
        this.refreshTeams();
        break;
      }
      case 'team': this.onTeam(m); break;
      case 'teamFail':
        this.chosen = !!this.team;
        this.openTeam();
        this.hud.e['team-error'].textContent = m.msg;
        break;
      case 'bombDrop':
        this.flashHint('A bomba caiu! Veja o quadrado amarelo no mapa.');
        break;
      case 'board':
        for (const [id, k, d, ping] of m.p) {
          const p = this.players.get(id);
          if (p) { p.kills = k; p.deaths = d; p.ping = ping; }
        }
        if (this.sbOpen) this.refreshScoreboard();
        break;
      case 'chat':
        this.hud.addChat(m.name, m.team, m.m, !!m.sys);
        break;
      case 'bought':
        this.audio.buy();
        if (this.buyOpen) setTimeout(() => this.updateBuyMenu(), 0);
        break;
      case 'buyFail':
        this.audio.deny();
        this.flashHint(m.msg);
        break;
      case 'pickup':
        this.audio.draw();
        this.flashHint('Pegou: ' + itemName(m.w));
        break;
      case 'err':
        this.flashHint(m.msg || 'Erro');
        break;
      case '_close':
        this.fatal('Conexão com o servidor perdida.');
        break;
      default:
        break;
    }
  }

  onRound(m) {
    const prev = this.phase;
    this.phase = m.phase;
    this.phaseEnd = m.phaseEnd;
    this.buyEnd = m.buyEnd;
    this.round = m.round;
    this.score = m.score;
    for (const [id, team] of m.teams) {
      const p = this.players.get(id);
      if (p) p.team = team;
      if (id === this.myId) {
        if (this.team !== team) { this.team = team; this.vm.setTeam(team); this.hud.setTeam(team, false); }
      }
      const r = this.remote.get(id);
      if (r && r.model.team !== team) r.model.setTeam(team);
    }
    this.refreshTeams();
    if (m.phase === PHASE.FREEZE && prev !== PHASE.FREEZE) {
      const goal = this.role === 'spec' ? '' : this.team === 'atk' ? 'Plante a bomba no ponto A ou B' : 'Defenda os pontos A e B';
      this.hud.center(`Rodada ${m.round}`, goal + (this.role === 'spec' ? '' : ' · B para comprar'), 3500);
      this.audio.roundStart();
    } else if (m.phase === PHASE.LIVE && prev === PHASE.FREEZE) {
      this.hud.center('Valendo!', '', 1100);
    } else if (m.phase === PHASE.COUNTDOWN && prev !== PHASE.COUNTDOWN) {
      this.hud.center('Vai começar!', 'Os dois times já têm gente', 3000);
    } else if (m.phase === PHASE.WARMUP && prev !== PHASE.WARMUP) {
      this.hud.center('Aquecimento', `Esperando alguém no outro time — sala ${this.code}`, 5000);
    }
  }

  onRoundEnd(m) {
    const reasons = {
      elim: 'Time inimigo eliminado', bomb: 'A bomba explodiu', defuse: 'A bomba foi desarmada', time: 'O tempo acabou',
    };
    const mine = this.role === 'player' && m.winner === this.team;
    const tname = TEAM_INFO[m.winner].name;
    if (m.matchOver) {
      this.hud.center(mine ? 'VITÓRIA!' : this.role === 'spec' ? `${tname} venceram!` : 'Derrota', `Placar final ${m.score.atk} × ${m.score.def} — nova partida em instantes`, 8000, mine ? '#63d471' : '#ff6b57');
    } else {
      this.hud.center(`${tname} venceram a rodada`, reasons[m.reason] || '', 3500, TEAM_INFO[m.winner].css);
    }
    if (this.role === 'player') this.audio.fanfare(mine);
  }

  onSpawn(m) {
    this.tp = m.tp;
    if (m.fix) {
      this.body.x = m.x; this.body.y = m.y; this.body.z = m.z;
      this.body.vx = this.body.vy = this.body.vz = 0;
      this.resetView();
      return;
    }
    this.body = createBody(m.x, m.y, m.z);
    this.resetView();
    this.accum = 0;
    this.yaw = m.yaw;
    this.pitch = 0;
    this.alive = true;
    const keepZoom = this.ws.lastZoom;
    this.ws = this.freshWeaponState();
    this.ws.lastZoom = keepZoom;
    this.flash.amt = 0;
    this.deathAt = 0;
    this.hud.setDead(false);
    this.vm.visible = true;
    const me = this.players.get(this.myId);
    if (me) me.alive = true;
  }

  onInv(m) {
    const old = this.inv;
    const inv = m.inv;
    if (!m.force) {
      for (const s of ['primary', 'secondary']) {
        if (old[s] && inv[s] && old[s].wid === inv[s].wid) inv[s] = old[s];
      }
    }
    this.inv = inv;
    if (inv.bomb && !old.bomb && this.alive) this.flashHint('Você está com a bomba (tecla 5). G larga para um aliado.');
    this.kit = m.kit;
    if (!this.alive) { this.cur = m.cur; return; }
    if (m.force) this.switchTo(m.cur, { force: true, silent: true });
    else if (!this.hasSlot(this.cur)) this.switchTo(this.bestSlot());
    if (this.buyOpen) this.updateBuyMenu();
  }

  onStat(m) {
    this.hp = m.hp;
    this.armor = m.armor;
    this.helmet = m.helmet;
    this.money = m.money;
    if (this.buyOpen) this.updateBuyMenu();
  }

  onDamage(m) {
    this.hp = m.hp;
    this.armor = m.armor;
    if (m.from) {
      const dx = m.from[0] - this.body.x, dz = m.from[1] - this.body.z;
      if (Math.hypot(dx, dz) > 0.3) this.hud.damage(Math.atan2(-dx, -dz));
    }
    this.audio.hurt(m.zone === 'head', this.helmet);
    if (m.by && m.by !== this.myId) {
      this.ws.kickP += Math.min(0.045, m.amt * 0.0011);
      this.body.vx *= 0.5;
      this.body.vz *= 0.5;
    }
  }

  onKill(m, now) {
    const killer = this.players.get(m.k);
    const victim = this.players.get(m.v);
    this.hud.killfeed(killer && m.k !== m.v ? killer : null, victim, m.w, m.hs, m.k === this.myId || m.v === this.myId);
    if (victim) victim.alive = false;
    if (m.v === this.myId) {
      this.alive = false;
      this.deathAt = now;
      this.killerId = m.k !== m.v ? m.k : 0;
      this.deathEye.copy(this.camera.position);
      if (this.ws.planting) this.cancelPlant();
      this.ws = this.freshWeaponState();
      this.closeBuy(false);
      this.vm.visible = false;
      const wn = WEAPONS[m.w] ? WEAPONS[m.w].name : m.w;
      const sub = killer && m.k !== this.myId ? `${killer.name} te pegou com ${wn}${m.hs ? ' (na cabeça)' : ''}` : 'Você se matou';
      this.hud.setDead(true, sub);
    }
  }

  onRemoteShot(m, now) {
    const r = this.remote.get(m.id);
    const pos = r && r.pose ? [r.pose.x, r.pose.y + 1.5, r.pose.z] : m.o || [0, 0, 0];
    if (m.w === 'knife') {
      this.audio.knifeSwing(pos);
      if (m.hit === 1) this.audio.knifeHit(pos, true);
      else if (m.hit === 2) this.audio.knifeHit(pos, false);
      return;
    }
    const w = WEAPONS[m.w];
    if (!w) return;
    this.audio.shot(w.sound, pos);
    if (w.type === 'sniper') this.audio.bolt(pos, boltTime(w));
    if (w.type === 'shotgun') this.audio.pump(pos);
    let muzzle = m.o;
    if (r && r.model.root.visible) {
      r.model.muzzleFlash(now);
      const mz = r.model.muzzleWorld(_v1);
      muzzle = [mz.x, mz.y, mz.z];
      this.effects.muzzleLight(muzzle);
    }
    let i = 0;
    for (const e of m.e) {
      const end = [e[0], e[1], e[2]];
      if (i++ < 3) this.effects.tracers.add(muzzle, end);
      if (e[3] === 1) {
        this.effects.blood(end, null);
      } else if (e[3] === 0 && m.o) {
        const d = [end[0] - m.o[0], end[1] - m.o[1], end[2] - m.o[2]];
        const len = Math.hypot(d[0], d[1], d[2]);
        if (len > 0.01) {
          d[0] /= len; d[1] /= len; d[2] /= len;
          const h = raycastWorld(this.boxes, m.o, d, len + 0.3);
          if (h) this.effects.impact(h.point, h.normal, surfaceOf(h.box));
        }
      }
    }
  }

  onFlash(m, now) {
    const p = [m.x, m.y, m.z];
    this.effects.flashBang(p);
    this.audio.flashPop(p);
    if (this.role === 'player' && !this.alive) return;
    const cam = this.camera.position;
    const eye = [cam.x, cam.y, cam.z];
    if (!lineClear(this.boxes, eye, p)) return;
    const dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2];
    const d = Math.hypot(dx, dy, dz);
    if (d > 32) return;
    const f = dirFromAngles(this.yaw, this.pitch);
    const dot = (dx * f[0] + dy * f[1] + dz * f[2]) / Math.max(d, 0.001);
    let amt = dot > 0.6 ? 1 : dot > 0.2 ? 0.75 : dot > -0.3 ? 0.45 : 0.2;
    amt *= clamp(1.3 - d / 32, 0, 1);
    if (this.effects.smokeDensity(new THREE.Vector3(...p), now) > 0.5) amt *= 0.3;
    if (amt < 0.05) return;
    const dur = (0.4 + amt * 4.3) * 1000;
    if (amt >= this.flash.amt * this.flashRemaining(now)) {
      this.flash = { start: now, dur, amt: Math.min(1, amt * 1.1) };
    }
    this.audio.ring(amt, dur / 1000);
  }

  flashRemaining(now) {
    if (!this.flash.dur) return 0;
    const t = (now - this.flash.start) / this.flash.dur;
    return t >= 1 ? 0 : 1 - t;
  }

  fatal(msg) {
    if (this.disposed) return;
    window.removeEventListener('beforeunload', this.beforeUnload);
    this.input.unlock();
    const f = document.getElementById('fatal');
    document.getElementById('fatal-msg').textContent = msg;
    f.hidden = false;
  }

  leave() {
    window.removeEventListener('beforeunload', this.beforeUnload);
    this.disposed = true;
    try { this.net.close(); } catch { /* ignore */ }
    location.href = location.pathname;
  }

  // ---------- inventário / armas ----------

  hasSlot(slot) {
    const inv = this.inv;
    if (slot === 'primary' || slot === 'secondary') return !!inv[slot];
    if (slot === 'knife') return true;
    if (slot === 'bomb') return !!inv.bomb;
    if (GRENADE_TYPES.includes(slot)) return inv[slot] > 0;
    return false;
  }

  bestSlot() {
    for (const s of ['primary', 'secondary', 'knife']) if (this.hasSlot(s)) return s;
    return 'knife';
  }

  weaponOf(slot) {
    if (slot === 'primary' || slot === 'secondary') return this.inv[slot] ? WEAPONS[this.inv[slot].wid] : WEAPONS.knife;
    return WEAPONS[slot] || WEAPONS.knife;
  }

  curWeapon() { return this.weaponOf(this.cur); }

  switchTo(slot, o = {}) {
    if (!this.alive || !this.hasSlot(slot)) return;
    if (slot === this.cur && !o.force) return;
    if (this.ws.planting) this.cancelPlant();
    if (this.ws.defusing) { this.ws.defusing = null; this.net.send({ t: 'defuse', on: false }); }
    if (slot !== this.cur) this.prevSlot = this.cur;
    this.cur = slot;
    const w = this.curWeapon();
    const ws = this.ws;
    ws.reloading = false; ws.primed = null; ws.autoReloadAt = 0; ws.rescopeAt = 0; ws.afterThrowAt = 0;
    if (ws.scoped) { ws.scoped = 0; this.net.send({ t: 'scope', z: 0 }); }
    ws.drawEnd = performance.now() + (w.draw || 0.5) * 1000;
    ws.shots = 0;
    ws.spray = 0;
    this.vm.setWeapon(w.id, w.draw || 0.5);
    this.audio.draw();
    if (!o.silent) this.net.send({ t: 'sw', s: slot });
  }

  cycleGrenade() {
    const order = GRENADE_TYPES.filter((g) => this.inv[g] > 0);
    if (!order.length) return;
    const i = order.indexOf(this.cur);
    this.switchTo(order[(i + 1) % order.length]);
  }

  cycleWeapon(dir) {
    const order = ['primary', 'secondary', 'knife', 'he', 'flash', 'smoke', 'bomb'].filter((s) => this.hasSlot(s));
    if (order.length < 2) return;
    let i = order.indexOf(this.cur);
    if (i < 0) i = 0;
    this.switchTo(order[(i + dir + order.length) % order.length]);
  }

  // A bala sai exatamente de onde a câmera está
  eyePos() {
    return this.view.slice();
  }

  // Instante do servidor em que os outros jogadores estão sendo desenhados
  renderTime() {
    return this.rt || this.net.serverNow() - this.interpDelay;
  }

  muzzleWorld() {
    const c = this.camera;
    const f = _v1.set(0, 0, -1).applyQuaternion(c.quaternion);
    const r = _v2.set(1, 0, 0).applyQuaternion(c.quaternion);
    return [
      c.position.x + f.x * 0.55 + r.x * 0.12, c.position.y + f.y * 0.55 - 0.1, c.position.z + f.z * 0.55 + r.z * 0.12,
    ];
  }

  currentSpread(w) {
    const b = this.body;
    const ws = this.ws;
    if (!isGun(w)) return 0;
    const scoped = ws.scoped > 0 && !!w.zoom;
    let sp = w.type === 'sniper' ? (scoped ? w.scopeSpread : w.spread) : w.spread;
    const speed = Math.hypot(b.vx, b.vz);
    sp += w.moveSpread * clamp((speed - 0.6) / Math.max(1, w.speed * 0.85), 0, 1);
    if (!b.onGround) sp += w.airSpread;
    sp += ws.spray;
    if (ws.ads && w.ads) sp *= w.ads.spread;
    if (b.crouching && b.onGround && !b.slide) sp *= w.crouchMul || 1;
    return sp;
  }

  startReload(now) {
    const ws = this.ws;
    if (this.cur !== 'primary' && this.cur !== 'secondary') return;
    const g = this.inv[this.cur];
    if (!g) return;
    const w = WEAPONS[g.wid];
    if (ws.reloading || g.mag >= w.mag || g.res <= 0 || now < ws.drawEnd) return;
    ws.reloading = true;
    ws.rescopeAt = 0;
    if (ws.scoped) { ws.scoped = 0; this.net.send({ t: 'scope', z: 0 }); }
    if (w.reloadType === 'shell') {
      ws.reloadNext = now + (w.reloadStart + w.shellTime) * 1000;
      this.vm.startReload(w.reloadStart + w.shellTime * (w.mag - g.mag));
    } else {
      ws.reloadEnd = now + w.reload * 1000;
      this.vm.startReload(w.reload);
      this.audio.reload(w.reload);
    }
    this.net.send({ t: 'rl' });
  }

  progressReload(now) {
    const ws = this.ws;
    const g = (this.cur === 'primary' || this.cur === 'secondary') ? this.inv[this.cur] : null;
    if (!g) { ws.reloading = false; return; }
    const w = WEAPONS[g.wid];
    if (w.reloadType === 'shell') {
      while (ws.reloading && now >= ws.reloadNext) {
        if (g.mag < w.mag && g.res > 0) { g.mag++; g.res--; this.audio.shell(); ws.reloadNext += w.shellTime * 1000; }
        if (g.mag >= w.mag || g.res <= 0) { ws.reloading = false; this.vm.stopReload(); this.audio.pump(); }
      }
    } else if (now >= ws.reloadEnd) {
      const take = Math.min(w.mag - g.mag, g.res);
      g.mag += take;
      g.res -= take;
      ws.reloading = false;
      this.vm.stopReload();
    }
  }

  shoot(now, w) {
    const ws = this.ws;
    const g = this.inv[this.cur];
    if (!g || this.phase === PHASE.FREEZE) return;
    if (now < ws.drawEnd || now < ws.nextFire) return;
    if (ws.reloading) {
      if (w.reloadType === 'shell' && g.mag > 0) { ws.reloading = false; this.vm.stopReload(); } else return;
    }
    if (g.mag <= 0) {
      this.audio.dry();
      ws.nextFire = now + 250;
      if (g.res > 0) this.startReload(now);
      return;
    }
    g.mag--;
    ws.nextFire = now + w.rate * 1000;
    ws.lastShot = now;
    ws.shots++;
    const sp = this.currentSpread(w);
    const scoped = ws.scoped > 0 && !!w.zoom;
    const eye = this.eyePos();
    const aimYaw = this.yaw + ws.punchY, aimPitch = this.pitch + ws.punchP;
    const n = w.pellets || 1;
    const dirs = [];
    for (let i = 0; i < n; i++) {
      const rr = sp * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
      dirs.push(dirOffset(aimYaw, aimPitch, Math.cos(a) * rr, Math.sin(a) * rr));
    }
    // recuo
    const grow = 1 + (w.recoilGrow || 0) * Math.min(ws.shots - 1, 10);
    ws.kickP += Math.max(0, Math.min(0.26 - ws.punchP - ws.kickP, w.recoil * grow));
    const side = ws.shots > 5 ? Math.sin(ws.shots * 0.75) * 0.9 : Math.random() * 2 - 1;
    ws.kickY += side * (w.recoilH || 0) * (1 + Math.min(ws.shots, 10) * 0.12);
    ws.spray = Math.min(w.sprayMax || 0, ws.spray + (w.sprayGrow || 0));

    this.net.send({ t: 'fire', o: eye.map(r3), d: dirs.map((d) => d.map(r4)), rt: Math.round(this.renderTime()), w: g.wid });

    this.vm.fire(now, g.mag);
    this.audio.shot(w.sound, null);
    const muzzle = this.muzzleWorld();
    this.effects.muzzleLight(muzzle);
    dirs.forEach((d, i) => this.localTrace(eye, d, muzzle, i < 3));
    if (w.type === 'sniper') this.audio.bolt(null, boltTime(w));
    if (w.type === 'shotgun') this.audio.pump();
    if (scoped) {
      ws.lastZoom = ws.scoped;
      ws.scoped = 0;
      this.net.send({ t: 'scope', z: 0 });
      ws.rescopeAt = now + w.rate * 1000 * 0.92;
    }
    if (g.mag === 0 && g.res > 0) ws.autoReloadAt = now + 380;
  }

  localTrace(eye, d, muzzle, tracer) {
    const wall = raycastWorld(this.boxes, eye, d, 250);
    const wallT = wall ? wall.t : 250;
    let best = null;
    for (const r of this.remote.values()) {
      if (!r.alive || !r.pose) continue;
      const h = raycastPlayer(eye, d, r.pose, wallT);
      if (h && (!best || h.t < best.t)) best = h;
    }
    const t = best ? best.t : wallT;
    const end = [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t];
    if (best) this.effects.blood(end, d);
    else if (wall) this.effects.impact(wall.point, wall.normal, surfaceOf(wall.box));
    if (tracer) this.effects.tracers.add(muzzle, end);
  }

  knife(now, alt) {
    const ws = this.ws;
    const w = WEAPONS.knife;
    if (now < ws.drawEnd || now < ws.nextFire || this.phase === PHASE.FREEZE) return;
    ws.nextFire = now + (alt ? w.rate2 : w.rate) * 1000;
    ws.lastShot = now;
    this.vm.swing(alt);
    this.audio.knifeSwing();
    const eye = this.eyePos();
    const d = dirFromAngles(this.yaw, this.pitch);
    const wall = raycastWorld(this.boxes, eye, d, w.range);
    let best = null;
    for (const r of this.remote.values()) {
      if (!r.alive || !r.pose) continue;
      const h = raycastPlayer(eye, d, r.pose, w.range, 0.12);
      if (h && (!best || h.t < best.t)) best = h;
    }
    if (best && (!wall || best.t < wall.t)) {
      this.effects.blood([eye[0] + d[0] * best.t, eye[1] + d[1] * best.t, eye[2] + d[2] * best.t], d);
      this.audio.knifeHit(null, true);
    } else if (wall) {
      this.effects.impact(wall.point, wall.normal, surfaceOf(wall.box));
      this.audio.knifeHit(null, false);
    }
    this.net.send({ t: 'fire', o: eye.map(r3), d: [d.map(r4)], rt: Math.round(this.renderTime()), alt });
  }

  handleGrenade(now, p0, p1, m0, m1) {
    const ws = this.ws;
    if (this.inv[this.cur] <= 0) return;
    if (!ws.primed) {
      if ((p0 || p1) && now >= ws.drawEnd && now >= ws.nextFire && this.phase !== PHASE.FREEZE) {
        ws.primed = { strength: p0 ? 1 : 0.42, button: p0 ? 0 : 2, t: now };
        this.vm.prime();
        this.audio.pin();
      }
    } else {
      const held = ws.primed.button === 0 ? m0 : m1;
      if (!held && now - ws.primed.t > 120) {
        const d = dirFromAngles(this.yaw, Math.min(1.5, this.pitch + 0.09));
        this.net.send({ t: 'throw', g: this.cur, d: d.map(r4), s: ws.primed.strength });
        this.inv[this.cur]--;
        ws.primed = null;
        ws.nextFire = now + 600;
        this.vm.throwIt();
        this.audio.throwNade();
        ws.afterThrowAt = now + 450;
      }
    }
  }

  cancelPlant() {
    if (this.ws.planting) {
      this.ws.planting = null;
      this.net.send({ t: 'plant', on: false });
    }
  }

  handlePlant(now, m0) {
    const ws = this.ws;
    if (!ws.planting) {
      if (m0 && this.inv.bomb && this.phase === PHASE.LIVE && this.body.onGround && siteAt(this.body.x, this.body.z) && now >= ws.drawEnd) {
        ws.planting = { start: now, lastBeep: 0 };
        this.body.vx = 0; this.body.vz = 0;
        this.net.send({ t: 'plant', on: true });
      }
    } else if (!m0) {
      this.cancelPlant();
    } else if (now - ws.planting.lastBeep > 380) {
      ws.planting.lastBeep = now;
      this.audio.plantKey();
    }
  }

  nearBomb() {
    const b = this.bomb;
    if (!b || b.done || this.team !== 'def' || this.phase !== PHASE.PLANTED || !this.alive) return false;
    return Math.hypot(this.body.x - b.x, this.body.z - b.z) < 1.9 && Math.abs(this.body.y - b.y) < 1.5;
  }

  handleUseKey(now) {
    const inp = this.input;
    const ws = this.ws;
    const eDown = inp.locked && inp.isDown('KeyE');
    const near = this.nearBomb();
    if (ws.defusing) {
      if (!eDown || !near) {
        ws.defusing = null;
        this.net.send({ t: 'defuse', on: false });
      } else if (now - ws.defusing.lastTick > 450) {
        ws.defusing.lastTick = now;
        this.audio.defuseTick(null);
      }
    } else if (eDown && near && this.body.onGround) {
      ws.defusing = { start: now, dur: (this.kit ? RULES.defuseKitTime : RULES.defuseTime) * 1000, lastTick: 0 };
      this.body.vx = 0; this.body.vz = 0;
      this.net.send({ t: 'defuse', on: true });
    } else if (inp.wasPressed('KeyE') && !near) {
      this.net.send({ t: 'use' });
    }
  }

  toggleScope(now, w) {
    const ws = this.ws;
    if (now < ws.drawEnd || ws.reloading) return;
    ws.scoped = (ws.scoped + 1) % (w.zoom.length + 1);
    ws.rescopeAt = 0;
    this.audio.zoom();
    this.net.send({ t: 'scope', z: ws.scoped });
  }

  // ---------- quadro ----------

  // ts = hora do quadro dada pelo navegador, alinhada ao monitor. Medir com performance.now()
  // aqui dentro oscila alguns ms e faz o movimento tremer mesmo com FPS cheio.
  frame(ts) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const now = performance.now();
    if (!this.lastFrame) this.lastFrame = ts - 16;
    let dt = (ts - this.lastFrame) / 1000;
    if (dt <= 0) return;
    this.lastFrame = ts;
    if (dt > 0.1) dt = 0.1;
    this.net.slew(dt);
    this.turnX = 0;
    this.turnY = 0;
    this.fps = this.fps * 0.95 + (1 / dt) * 0.05;
    try {
      this.processInput(now, dt);
      this.simulate(now, dt);
      this.updateView(dt);
      this.updateWeapon(now, dt);
      this.sendState(now);
      this.updateRemotes(dt, now);
      this.updateWorldObjects(dt, now);
      this.updateCamera(now, dt);
      this.effects.update(dt, now);
      const b = this.body, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      this.vm.update(dt, now, {
        aim: this.alive && this.ws.ads,
        speed: this.alive ? Math.hypot(b.vx, b.vz) : 0, ground: b.onGround, dx: this.turnX, dy: this.turnY,
        fwd: -b.vx * sy - b.vz * cy, lat: b.vx * cy - b.vz * sy, vy: b.vy, crouch: b.crouchFrac, slide: this.alive ? this.slideVis : 0,
      });
      this.updateListener();
      this.updateHUD(now, dt);
      this.render();
    } catch (e) {
      this.errCount = (this.errCount || 0) + 1;
      if (this.errCount <= 5) console.error('[frame]', e);
    }
    this.input.endFrame();
  }

  processInput(now, dt) {
    const inp = this.input;
    if (inp.locked && !this.buyOpen) {
      let sens = this.settings.sens * 0.000384;
      const w = this.curWeapon();
      // acompanha o zoom que está na tela, inclusive durante a transição
      if (this.alive && this.zoomVis > 1.001) sens *= (this.ws.scoped || this.ws.ads ? this.settings.zoomSens : 1) / this.zoomVis;
      this.turnX = inp.dx * sens;
      this.yaw = wrapAngle(this.yaw - this.turnX);
      const before = this.pitch;
      this.pitch = clamp(this.pitch - inp.dy * sens * (this.settings.invert ? -1 : 1), -1.55, 1.55);
      this.turnY = before - this.pitch;
    }
    if (this.role !== 'player' || !this.alive) {
      if (this.role === 'spec' || !this.alive) {
        if (inp.mousePressed[0]) this.nextSpecTarget();
        if (inp.mousePressed[2] && this.role === 'spec') {
          this.specFree = !this.specFree;
          if (this.specFree) { this.free.x = this.camera.position.x; this.free.y = this.camera.position.y; this.free.z = this.camera.position.z; }
        }
      }
      return;
    }
    if (this.buyOpen) return;
    if (inp.wasPressed('Digit1')) this.switchTo('primary');
    if (inp.wasPressed('Digit2')) this.switchTo('secondary');
    if (inp.wasPressed('Digit3')) this.switchTo('knife');
    if (inp.wasPressed('Digit4')) this.cycleGrenade();
    if (inp.wasPressed('Digit5')) this.switchTo('bomb');
    if (inp.wasPressed('KeyQ')) this.switchTo(this.hasSlot(this.prevSlot) ? this.prevSlot : this.bestSlot());
    if (inp.wheel) this.cycleWeapon(inp.wheel > 0 ? 1 : -1);
    if (inp.wasPressed('KeyG') && (this.cur === 'primary' || this.cur === 'secondary' || this.cur === 'bomb')) {
      this.net.send({ t: 'drop' });
    }
    if (inp.wasPressed('Space')) this.jumpBuf = now + 130;
  }

  simulate(now, dt) {
    if (this.role !== 'player' || !this.alive) { this.accum = 0; return; }
    const inp = this.input;
    const frozen = this.phase === PHASE.FREEZE || !!this.ws.planting || !!this.ws.defusing;
    const fwd = (inp.isDown('KeyW') ? 1 : 0) - (inp.isDown('KeyS') ? 1 : 0);
    const side = (inp.isDown('KeyD') ? 1 : 0) - (inp.isDown('KeyA') ? 1 : 0);
    const crouch = inp.isDown('KeyC') || inp.isDown('ControlLeft') || inp.isDown('ControlRight');
    const walk = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
    const maxSpeed = weaponMoveSpeed(this.curWeapon().id, this.ws.scoped > 0 || this.ws.ads);
    this.accum += dt;
    let steps = 0;
    while (this.accum >= STEP && steps < 24) {
      this.prev.x = this.body.x; this.prev.y = this.body.y; this.prev.z = this.body.z;
      this.prev.eye = eyeOffset(this.body);
      const wasGround = this.body.onGround;
      const vy = this.body.vy;
      const wasSlide = this.body.slide > 0;
      const jumped = stepPlayer(this.boxes, this.body, {
        fwd, side, jump: now < this.jumpBuf, crouch, walk, yaw: this.yaw, maxSpeed, frozen,
      }, STEP);
      if (jumped) { this.jumpBuf = 0; this.vm.jumped(); }
      if (!wasSlide && this.body.slide > 0) { this.audio.slide(null, 0.4); this.camDip.v -= 0.6; }
      if (!wasGround && this.body.onGround && vy < -2.5) {
        if (vy < -5) this.audio.land(null, Math.min(0.5, -vy * 0.04));
        this.vm.landed(-vy);
        this.camDip.v -= Math.min(0.85, -vy * 0.085);
      }
      this.accum -= STEP;
      steps++;
    }
    if (steps >= 24) this.accum = 0;
    const sp = Math.hypot(this.body.vx, this.body.vz);
    if (this.body.onGround && sp > 3.3 && !this.body.crouching && !walk) {
      this.stepDist += sp * dt;
      if (this.stepDist > 1.8) { this.stepDist = 0; this.audio.step(null, 0.18); }
    }
  }

  // Olhos do jogador entre o passo anterior e o atual da física
  updateView(dt) {
    if (this.role !== 'player' || !this.alive) return;
    const b = this.body, p = this.prev, a = clamp(this.accum / STEP, 0, 1);
    this.view[0] = lerp(p.x, b.x, a);
    this.view[1] = lerp(p.y + p.eye, b.y + eyeOffset(b), a) + clamp(this.camDip.step(0, dt), -0.07, 0.02);
    this.view[2] = lerp(p.z, b.z, a);
    const lat = b.vx * Math.cos(this.yaw) - b.vz * Math.sin(this.yaw);
    this.camRoll = damp(this.camRoll, b.slide > 0 ? 0.03 : b.onGround ? -lat * 0.0014 : 0, 9, dt);
    this.slideVis = damp(this.slideVis, b.slide > 0 ? 1 : 0, b.slide > 0 ? 14 : 8, dt);
    if (b.slide > 0) this.slideDust(b, b.vx, b.vz, dt);
  }

  slideDust(p, vx, vz, dt) {
    this.slideDustT += dt;
    if (this.slideDustT < 0.03) return;
    this.slideDustT = 0;
    this.effects.slideDust(p.x, p.y, p.z, vx, vz);
  }

  updateWeapon(now, dt) {
    const ws = this.ws;
    const w = this.curWeapon();
    // o coice sobe a mira em ~50 ms em vez de teleportar
    const kf = 1 - Math.exp(-44 * dt);
    ws.punchP += ws.kickP * kf; ws.kickP *= 1 - kf;
    ws.punchY += ws.kickY * kf; ws.kickY *= 1 - kf;
    const rec = w.recoilRecover || 6;
    const firing = now - ws.lastShot < (w.rate || 0.1) * 1000 * 1.3;
    const k = Math.exp(-rec * dt * (firing ? 0.3 : 1));
    ws.punchP *= k;
    ws.punchY *= k;
    if (!firing) {
      ws.spray = Math.max(0, ws.spray - (w.sprayRecover || 0.2) * dt);
      if (now - ws.lastShot > (w.rate || 0.1) * 1000 * 2.5) ws.shots = 0;
    }
    if (!this.alive || this.role !== 'player') return;
    if (ws.reloading) this.progressReload(now);
    if (ws.autoReloadAt && now >= ws.autoReloadAt) { ws.autoReloadAt = 0; this.startReload(now); }
    if (ws.rescopeAt && now >= ws.rescopeAt) {
      ws.rescopeAt = 0;
      if (w.zoom && !ws.reloading && !this.buyOpen) {
        ws.scoped = Math.min(ws.lastZoom || 1, w.zoom.length);
        this.net.send({ t: 'scope', z: ws.scoped });
      }
    }
    if (ws.afterThrowAt && now >= ws.afterThrowAt) {
      ws.afterThrowAt = 0;
      if (this.inv[this.cur] > 0) this.switchTo(this.cur, { force: true, silent: true });
      else this.switchTo(this.bestSlot());
    }
    const inp = this.input;
    const can = inp.locked && !this.buyOpen && !this.chatOpen;
    const m0 = can && inp.mouseDown[0], m1 = can && inp.mouseDown[2];
    const p0 = can && inp.mousePressed[0], p1 = can && inp.mousePressed[2];
    if (can && inp.wasPressed('KeyR')) this.startReload(now);
    // segurar o botão direito: olho na mira da arma (as de precisão usam a luneta)
    ws.ads = !!w.ads && m1 && !ws.reloading && now >= ws.drawEnd;
    if (isGun(w)) {
      if (w.auto ? m0 : p0) this.shoot(now, w);
      if (p1 && w.zoom) this.toggleScope(now, w);
    } else if (w.type === 'knife') {
      if (m0) this.knife(now, false);
      else if (m1) this.knife(now, true);
    } else if (w.type === 'grenade') {
      this.handleGrenade(now, p0, p1, m0, m1);
    } else if (w.type === 'bomb') {
      this.handlePlant(now, m0);
    }
    if (can) this.handleUseKey(now);
    else if (ws.defusing) { ws.defusing = null; this.net.send({ t: 'defuse', on: false }); }
  }

  sendState(now) {
    if (!this.alive || this.role !== 'player' || this.tp < 0) return;
    // cadência fixa: o que passou do intervalo desconta do próximo
    const every = 1000 / CLIENT_SEND_HZ;
    if (now - this.lastSend < every - 1.5) return;
    this.lastSend = now - this.lastSend > every * 3 ? now : this.lastSend + every;
    const b = this.body;
    this.net.send({
      t: 'st', tp: this.tp, p: [r3(b.x), r3(b.y), r3(b.z)], v: [r2(b.vx), r2(b.vy), r2(b.vz)],
      yaw: r3(this.yaw), pitch: r3(this.pitch), c: r2(b.crouchFrac), g: b.onGround ? 1 : 0, sl: b.slide > 0 ? 1 : 0,
      ct: Math.round((this.lastFrame + this.net.offset - this.accum * 1000) * 10) / 10,
    });
  }

  // ---------- outros jogadores ----------

  interpPair() {
    const S = this.snaps;
    if (!S.length) return null;
    const rt = this.renderTime();
    let a = null, b = null;
    for (let i = S.length - 1; i >= 0; i--) {
      if (S[i].st <= rt) { a = S[i]; b = S[i + 1] || S[i]; break; }
    }
    if (!a) { a = S[0]; b = S[0]; }
    const k = b.st > a.st ? clamp((rt - a.st) / (b.st - a.st), 0, 1) : 0;
    return { a, b, k };
  }

  // Guarda as posições de cada adversário na linha do tempo dele. O servidor recolhe as
  // amostras em outro ritmo; usar a hora da amostra (e não a do pacote) tira os trancos.
  bufferPose(e, now) {
    if (e[0] === this.myId) return;
    this.poses = this.poses || new Map();
    let buf = this.poses.get(e[0]);
    if (!buf) { buf = []; this.poses.set(e[0], buf); }
    const t = e[9], last = buf[buf.length - 1];
    if (last && t <= last[9]) { buf[buf.length - 1] = e; return; }
    const lag = now + this.net.offset - t;
    if (e[7] & PF.ALIVE) { const l = buf.lags || (buf.lags = []); l.push(lag); if (l.length > 150) l.shift(); }
    buf.push(e);
    while (buf.length > 90) buf.shift();
  }

  // Par de amostras em volta do instante desenhado
  posePair(id, rt) {
    const buf = this.poses && this.poses.get(id);
    if (!buf || !buf.length) return null;
    let i = buf.length - 1;
    while (i > 0 && buf[i][9] > rt) i--;
    const a = buf[i], b = buf[i + 1] || a, before = buf[i - 1];
    // o próximo pacote atrasou: segue no mesmo rumo por um instante em vez de congelar
    if (a === b && before && rt > a[9] && (a[7] & PF.ALIVE) && a[9] - before[9] < 80 && Math.hypot(a[1] - before[1], a[3] - before[3]) < 1) {
      return { a: before, b: a, k: 1 + Math.min(60, rt - a[9]) / (a[9] - before[9]) };
    }
    // renasceu ou foi corrigido: pula direto, sem atravessar o mapa
    if (Math.hypot(a[1] - b[1], a[3] - b[3]) > 3 || (a[7] & PF.ALIVE) !== (b[7] & PF.ALIVE)) return { a: b, b, k: 0 };
    return { a, b, k: b[9] > a[9] ? clamp((rt - a[9]) / (b[9] - a[9]), 0, 1) : 0 };
  }

  updateRemotes(dt, now) {
    // atraso do desenho: o bastante para 98% das amostras recentes chegarem a tempo (um pico
    // isolado não conta). Curto em rede boa, maior em rede ruim, e muda devagar.
    // Com vários jogadores, quem tem a pior internet não atrasa a imagem de todo mundo.
    if (this.poses && now - (this.lagAt || 0) > 250) {
      this.lagAt = now;
      const each = [];
      for (const { lags } of this.poses.values()) {
        if (!lags || lags.length <= 20) continue;
        const sorted = [...lags].sort((p, q) => p - q);
        each.push(sorted[Math.floor(sorted.length * 0.98)]);
      }
      each.sort((p, q) => p - q);
      if (each.length) this.wantDelay = clamp(each[Math.ceil((each.length - 1) * 0.7)] + 1000 / 60 + 4, INTERP_MIN_MS, INTERP_MAX_MS);
    }
    this.interpDelay += clamp(this.wantDelay - this.interpDelay, -dt * 50, dt * 80);
    this.rt = this.lastFrame + this.net.offset - this.interpDelay;
    const ip = this.interpPair();
    if (!ip) return;
    const { a, b, k } = ip;
    const seen = new Set();
    for (const id of b.map.keys()) {
      if (id === this.myId) continue;
      const pp = this.posePair(id, this.rt);
      if (!pp) continue;
      const pa = pp.a, pb = pp.b, k = pp.k;
      seen.add(id);
      let r = this.remote.get(id);
      const info = this.players.get(id);
      if (!r) {
        const model = this.modelPool.pop() || new PlayerModel('atk');
        model.setTeam(info ? info.team : 'atk');
        this.scene.add(model.root);
        r = { model, pose: null, alive: true, flags: 0, stepDist: 0, airT: 0, lastPos: null, speed: 0, defuseTick: 0 };
        this.remote.set(id, r);
      }
      const pose = {
        x: lerp(pa[1], pb[1], k), y: lerp(pa[2], pb[2], k), z: lerp(pa[3], pb[3], k),
        yaw: lerpAngle(pa[4], pb[4], k), pitch: lerp(pa[5], pb[5], k), crouch: lerp(pa[6], pb[6], k),
      };
      const flags = pb[7];
      const alive = !!(flags & PF.ALIVE);
      if (r.lastPos) {
        const moved = Math.hypot(pose.x - r.lastPos.x, pose.z - r.lastPos.z);
        if ((flags & PF.STEP) && alive) {
          r.stepDist += moved;
          if (r.stepDist > 1.8) { r.stepDist = 0; this.audio.step([pose.x, pose.y + 0.1, pose.z], 1.1); }
        }
        if (!(r.flags & PF.GROUND) && (flags & PF.GROUND) && r.airT > 0.3 && alive) this.audio.land([pose.x, pose.y, pose.z], 1);
        if (!(r.flags & PF.SLIDE) && (flags & PF.SLIDE) && alive) this.audio.slide([pose.x, pose.y + 0.1, pose.z], 1.1);
      }
      r.airT = flags & PF.GROUND ? 0 : r.airT + dt;
      if ((flags & PF.DEFUSE) && now - r.defuseTick > 500) { r.defuseTick = now; this.audio.defuseTick([pose.x, pose.y + 0.3, pose.z]); }
      if ((flags & PF.PLANT) && now - r.defuseTick > 400) { r.defuseTick = now; this.audio.beep([pose.x, pose.y + 0.5, pose.z], 0.25); }
      r.lastPos = { x: pose.x, z: pose.z };
      r.flags = flags;
      r.alive = alive;
      r.pose = pose;
      if (info) info.alive = alive;
      if (info && r.model.team !== info.team) r.model.setTeam(info.team);
      r.model.root.visible = true;
      r.model.setWeapon(pb[8]);
      const span = (pb[9] - pa[9]) / 1000;
      if (span > 0.001) { r.vx = (pb[1] - pa[1]) / span; r.vz = (pb[3] - pa[3]) / span; } else if (!(pb[7] & PF.STEP)) { r.vx = 0; r.vz = 0; }
      r.speed = Math.hypot(r.vx || 0, r.vz || 0);
      if ((flags & PF.SLIDE) && alive) {
        r.dustT = (r.dustT || 0) + dt;
        if (r.dustT > 0.03) { r.dustT = 0; this.effects.slideDust(pose.x, pose.y, pose.z, r.vx || 0, r.vz || 0); }
      }
      r.model.update(dt, {
        x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, pitch: pose.pitch, crouch: pose.crouch,
        speed: r.speed, ground: !!(flags & PF.GROUND), alive, planting: !!(flags & PF.PLANT), defusing: !!(flags & PF.DEFUSE),
        reloading: !!(flags & PF.RELOAD), slide: !!(flags & PF.SLIDE), vx: r.vx || 0, vz: r.vz || 0,
      }, now);
    }
    for (const [id, r] of this.remote) {
      if (!seen.has(id)) { r.model.root.visible = false; r.alive = false; }
    }

    // granadas no ar (interpoladas)
    const na = new Map((a.n || []).map((n) => [n[0], n]));
    const nseen = new Set();
    for (const nb of b.n || []) {
      const n0 = na.get(nb[0]) || nb;
      nseen.add(nb[0]);
      let mesh = this.nadeMeshes.get(nb[0]);
      if (!mesh) {
        mesh = buildNadeModel(nb[1]);
        this.scene.add(mesh);
        this.nadeMeshes.set(nb[0], mesh);
      }
      mesh.position.set(lerp(n0[2], nb[2], k), lerp(n0[3], nb[3], k), lerp(n0[4], nb[4], k));
      mesh.rotation.x += dt * 8;
      mesh.rotation.z += dt * 5;
    }
    for (const [id, mesh] of this.nadeMeshes) {
      if (!nseen.has(id)) { this.scene.remove(mesh); this.nadeMeshes.delete(id); }
    }

    // armas no chão (último snapshot)
    const last = this.snaps[this.snaps.length - 1];
    const iseen = new Set();
    for (const it of last.i || []) {
      iseen.add(it[0]);
      let mesh = this.itemMeshes.get(it[0]);
      if (!mesh) {
        mesh = buildItemModel(it[1]);
        mesh.userData.wid = it[1];
        this.scene.add(mesh);
        this.itemMeshes.set(it[0], mesh);
      }
      mesh.position.set(it[2], it[3] - 0.08, it[4]);
      mesh.rotation.y = it[5];
    }
    for (const [id, mesh] of this.itemMeshes) {
      if (!iseen.has(id)) { this.scene.remove(mesh); this.itemMeshes.delete(id); }
    }
  }

  updateWorldObjects(dt, now) {
    const b = this.bomb;
    if (b) {
      this.bombModel.visible = true;
      this.bombModel.position.set(b.x, b.y + 0.07, b.z);
      const light = this.bombModel.userData.light;
      if (!b.done) {
        const total = RULES.bombTime * 1000;
        const left = b.explodeAt - this.net.serverNow();
        const frac = clamp(1 - left / total, 0, 1);
        const interval = lerp(1000, 110, Math.pow(frac, 1.7));
        if (now - this.lastBeep > interval) {
          this.lastBeep = now;
          this.audio.beep([b.x, b.y + 0.2, b.z], 0.55);
        }
        light.visible = now - this.lastBeep < 90;
      } else {
        light.visible = false;
      }
    } else {
      this.bombModel.visible = false;
    }
  }

  // Quem dá para assistir: morto só vê aliado vivo (sem entregar a posição do inimigo).
  // Sem nenhum aliado vivo, ou só assistindo, vê todo mundo.
  watchable() {
    const all = [...this.remote.entries()].filter(([, r]) => r.alive && r.pose);
    if (this.role !== 'player') return all;
    const mates = all.filter(([id]) => { const p = this.players.get(id); return p && p.team === this.team; });
    return mates.length ? mates : all;
  }

  nextSpecTarget() {
    const alive = this.watchable().map(([id]) => id);
    if (!alive.length) return;
    const i = alive.indexOf(this.specTarget);
    this.specTarget = alive[(i + 1) % alive.length];
    this.specFree = false;
  }

  chaseCam(r, dt) {
    const p = r.pose;
    const f = dirFromAngles(p.yaw, clamp(p.pitch, -0.6, 0.6));
    const head = [p.x, p.y + eyeHeight(p.crouch), p.z];
    const back = [-f[0], 0.35, -f[2]];
    const bl = Math.hypot(back[0], back[1], back[2]);
    back[0] /= bl; back[1] /= bl; back[2] /= bl;
    const h = raycastWorld(this.boxes, head, back, 3.2);
    const dist = h ? Math.max(0.3, h.t - 0.25) : 3.2;
    const want = _v1.set(head[0] + back[0] * dist, head[1] + back[1] * dist, head[2] + back[2] * dist);
    this.camera.position.lerp(want, Math.min(1, dt * 10));
    this.camera.lookAt(head[0] + f[0] * 6, head[1] + f[1] * 6, head[2] + f[2] * 6);
  }

  updateCamera(now, dt) {
    const cam = this.camera;
    const ws = this.ws;
    if (this.role === 'player' && this.alive) {
      cam.position.set(this.view[0], this.view[1], this.view[2]);
      cam.rotation.set(this.pitch + ws.punchP, this.yaw + ws.punchY, this.camRoll);
    } else if (this.role === 'player') {
      const t = now - this.deathAt;
      const killer = this.remote.get(this.killerId);
      const can = this.watchable(), follow = (can.find(([id]) => id === this.specTarget) || can[0] || [])[1];
      if (t < 2800 || !follow) {
        cam.position.set(this.deathEye.x, this.deathEye.y - 0.9 * Math.min(1, t / 500) + 0.2, this.deathEye.z);
        if (killer && killer.pose) {
          _v2.set(killer.pose.x, killer.pose.y + 1.4, killer.pose.z);
          const m = new THREE.Matrix4().lookAt(cam.position, _v2, new THREE.Vector3(0, 1, 0));
          const q = new THREE.Quaternion().setFromRotationMatrix(m);
          cam.quaternion.slerp(q, Math.min(1, dt * 4));
        } else {
          cam.rotation.set(this.pitch, this.yaw, 0);
        }
      } else {
        this.chaseCam(follow, dt);
      }
    } else {
      // espectador
      const target = this.remote.get(this.specTarget);
      if (!this.specFree && target && target.alive && target.pose) {
        this.chaseCam(target, dt);
      } else if (!this.specFree && [...this.remote.values()].some((r) => r.alive)) {
        this.nextSpecTarget();
      } else {
        const f = this.free;
        const inp = this.input;
        const sp = (inp.isDown('ShiftLeft') ? 22 : 10) * dt;
        const d = dirFromAngles(this.yaw, this.pitch);
        const rgt = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
        const fw = (inp.isDown('KeyW') ? 1 : 0) - (inp.isDown('KeyS') ? 1 : 0);
        const sd = (inp.isDown('KeyD') ? 1 : 0) - (inp.isDown('KeyA') ? 1 : 0);
        f.x += (d[0] * fw + rgt[0] * sd) * sp;
        f.y += (d[1] * fw + (inp.isDown('Space') ? 1 : 0) - (inp.isDown('KeyC') ? 1 : 0)) * sp;
        f.z += (d[2] * fw + rgt[2] * sd) * sp;
        f.y = clamp(f.y, 0.5, 30);
        cam.position.set(f.x, f.y, f.z);
        cam.rotation.set(this.pitch, this.yaw, 0);
      }
    }
    // tremor de explosões
    if (this.shake > 0.001) {
      cam.rotation.x += (Math.random() - 0.5) * this.shake * 0.05;
      cam.rotation.y += (Math.random() - 0.5) * this.shake * 0.05;
      this.shake *= Math.exp(-dt * 5);
    }
    // FOV (zoom)
    const w = this.curWeapon();
    const zoom = this.alive && ws.scoped && w.zoom ? w.zoom[ws.scoped - 1] : this.alive && ws.ads && w.ads ? w.ads.zoom : 1;
    const base = this.settings.fov + (this.alive ? 6 * this.slideVis : 0); // abre um pouco ao deslizar
    this.zoomVis = Math.exp(damp(Math.log(this.zoomVis), Math.log(zoom), 24, dt));
    if (Math.abs(this.zoomVis - zoom) < 0.002) this.zoomVis = zoom;
    const fov = this.zoomVis > 1 ? (2 * Math.atan(Math.tan((base * Math.PI) / 360) / this.zoomVis) * 180) / Math.PI : base;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
      this.effects.setScale(this.canvas.clientHeight * this.renderer.getPixelRatio(), fov);
    }
  }

  updateListener() {
    const c = this.camera;
    const f = _v1.set(0, 0, -1).applyQuaternion(c.quaternion);
    const u = _v2.set(0, 1, 0).applyQuaternion(c.quaternion);
    this.audio.setListener(c.position, f, u);
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const q = this.settings.quality;
    const pr = q === 'low' ? Math.min(1, window.devicePixelRatio) * 0.75 : q === 'high' ? Math.min(1.5, window.devicePixelRatio) : Math.min(1, window.devicePixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.vm.camera.aspect = w / h;
    this.vm.camera.updateProjectionMatrix();
    this.effects.setScale(h * pr, this.camera.fov);
  }

  render() {
    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    const w = this.curWeapon();
    const scopedSniper = this.ws.scoped && w.type === 'sniper';
    if (this.role !== 'player' || !this.alive) return;
    if (scopedSniper) this.scopeView.render(r, this.vm.swayYaw.x * 0.8, this.vm.swayPitch.x * 0.8);
    else {
      r.clearDepth();
      r.render(this.vm.scene, this.vm.camera);
    }
  }

  // ---------- HUD ----------

  updateHUD(now, dt) {
    const hud = this.hud;
    const ws = this.ws;
    const w = this.curWeapon();
    const sn = this.net.serverNow();
    hud.setHP(this.role === 'player' && this.alive ? this.hp : 0);
    hud.setArmor(this.armor, this.helmet);
    hud.setMoney(this.money);
    const up = { atk: [], def: [] };
    for (const p of this.players.values()) if (up[p.team]) up[p.team].push(p.id === this.myId ? this.alive : !!p.alive);
    for (const l of Object.values(up)) l.sort((a, b) => b - a);
    hud.setScore(this.score, this.role === 'player' ? this.team : null, up);
    const left = this.phase === PHASE.PLANTED && this.bomb ? (this.bomb.explodeAt - sn) / 1000 : (this.phaseEnd - sn) / 1000;
    hud.setTimer(left, this.phase, this.phase === PHASE.PLANTED);

    // arma / munição
    if (this.role === 'player' && this.alive) {
      const g = isGun(w) ? this.inv[this.cur] : null;
      let name = w.name;
      if (w.type === 'grenade') name += ` ×${this.inv[this.cur]}`;
      hud.setWeapon(name, g ? g.mag : 0, g ? g.res : 0, !!g, g ? g.mag <= Math.ceil(w.mag * 0.2) : false);
      const slots = [];
      if (this.inv.primary) slots.push({ label: '1 ' + WEAPONS[this.inv.primary.wid].name, cur: this.cur === 'primary' });
      if (this.inv.secondary) slots.push({ label: '2 ' + WEAPONS[this.inv.secondary.wid].name, cur: this.cur === 'secondary' });
      slots.push({ label: '3 Faca', cur: this.cur === 'knife' });
      for (const gt of GRENADE_TYPES) if (this.inv[gt] > 0) slots.push({ label: `4 ${WEAPONS[gt].name}${this.inv[gt] > 1 ? '×' + this.inv[gt] : ''}`, cur: this.cur === gt });
      if (this.inv.bomb) slots.push({ label: '5 Bomba', cur: this.cur === 'bomb', cls: 'bomb' });
      if (this.kit) slots.push({ label: 'Kit', cur: false });
      hud.setSlots(slots);
    } else {
      hud.setWeapon(this.role === 'spec' ? 'Espectador' : '', 0, 0, false, false);
      hud.setSlots([]);
    }

    // mira
    const scoped = this.ws.scoped > 0 && !!w.zoom;
    const showCh = this.role === 'player' && this.alive && !scoped && this.vm.aim < 0.5;
    let gap = this.settings.chGap;
    if (showCh && isGun(w)) {
      const sp = this.currentSpread(w);
      const H = this.canvas.clientHeight;
      gap += (Math.tan(sp) * (H / 2)) / Math.tan((this.camera.fov * Math.PI) / 360);
    }
    this.chGap = damp(this.chGap, gap, 26, dt);
    hud.crosshair(this.chGap, showCh, this.settings.chColor, this.settings.chSize, this.settings.chDot);

    // inimigo na mira + minimapa
    let targetName = '';
    const camPos = this.camera.position;
    const eye = [camPos.x, camPos.y, camPos.z];
    const fwd = _v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const fd = [fwd.x, fwd.y, fwd.z];
    const enemies = [], tags = [];
    const mateUp = !this.alive && this.watchable().some(([id]) => { const p = this.players.get(id); return p && p.team === this.team; });
    for (const [id, r] of this.remote) {
      if (!r.alive || !r.pose) continue;
      const info = this.players.get(id);
      const enemy = this.role !== 'player' || !info || info.team !== this.team;
      const head = [r.pose.x, r.pose.y + eyeHeight(r.pose.crouch), r.pose.z];
      const chest = [r.pose.x, r.pose.y + 1.0, r.pose.z];
      if (this.role === 'player' && !enemy) {
        // aliado: sempre no mapa, com o nome em cima (mais fraco atrás de parede)
        const bomb = !!(r.flags & PF.BOMB);
        enemies.push({ x: r.pose.x, z: r.pose.z, team: info.team, bomb });
        _v2.set(head[0], head[1] + 0.42, head[2]).project(this.camera);
        if (_v2.z < 1 && Math.abs(_v2.x) < 1.1 && Math.abs(_v2.y) < 1.1) {
          const c = this.canvas;
          tags.push({
            x: (_v2.x * 0.5 + 0.5) * c.clientWidth, y: (0.5 - _v2.y * 0.5) * c.clientHeight,
            name: bomb ? `${info.name} · bomba` : info.name, team: info.team, alpha: lineClear(this.boxes, eye, head) ? 0.95 : 0.4,
          });
        }
        continue;
      }
      const seen = this.role !== 'player' || (!this.alive && !mateUp) || lineClear(this.boxes, eye, head) || lineClear(this.boxes, eye, chest);
      if (seen && this.effects.smokeDensity(new THREE.Vector3(...head), now) < 0.6) {
        enemies.push({ x: r.pose.x, z: r.pose.z, team: info ? info.team : 'atk' });
        if (enemy && this.alive) {
          const h = raycastPlayer(eye, fd, r.pose, 80);
          if (h) {
            const wall = raycastWorld(this.boxes, eye, fd, h.t);
            if (!wall && info) targetName = info.name;
          }
        }
      }
    }
    hud.targetName(targetName);
    hud.setMates(tags);
    const me = this.role === 'player' && this.alive ? { x: this.body.x, z: this.body.z, yaw: this.yaw } : { x: camPos.x, z: camPos.z, yaw: this.yaw };
    const showBomb = this.bomb && !this.bomb.done && (this.team === 'atk' || this.role !== 'player' || this.phase === PHASE.PLANTED);
    let dropped = null;
    if (this.team === 'atk' || this.role !== 'player') for (const mesh of this.itemMeshes.values()) if (mesh.userData.wid === 'bomb') dropped = mesh.position;
    hud.drawMinimap(me, enemies, showBomb ? this.bomb : null, Math.floor(now / 400) % 2 === 0, dropped);

    // progresso
    if (ws.planting) {
      hud.progress('Plantando a bomba...', (now - ws.planting.start) / (RULES.plantTime * 1000));
    } else if (ws.defusing) {
      hud.progress(this.kit ? 'Desarmando (kit)...' : 'Desarmando...', (now - ws.defusing.start) / ws.defusing.dur);
    } else if (ws.reloading && isGun(w) && w.reloadType !== 'shell') {
      hud.progress('Recarregando', 1 - (ws.reloadEnd - now) / (w.reload * 1000));
    } else {
      hud.progress(null, null);
    }

    // dicas
    let hint = '';
    if (this.hintFlash && now - this.lastHintFlash < 2200) hint = this.hintFlash;
    else if (this.role === 'player' && this.alive) {
      if (this.nearBomb() && !ws.defusing) hint = `Segure E para desarmar${this.kit ? ' (kit: 5s)' : ' (10s)'}`;
      else if (this.inv.bomb && this.phase === PHASE.LIVE && siteAt(this.body.x, this.body.z) && !ws.planting) {
        hint = this.cur === 'bomb' ? 'Segure o botão esquerdo para plantar' : 'Você está no ponto! Aperte 5 e segure o botão esquerdo';
      } else if (this.phase === PHASE.FREEZE || ((this.phase === PHASE.WARMUP || this.phase === PHASE.COUNTDOWN) && this.money > 0 && !this.inv.primary)) {
        if (this.canBuyHere() && !this.buyOpen) hint = 'Aperte B para comprar';
      }
      if (!hint) {
        for (const mesh of this.itemMeshes.values()) {
          const d = Math.hypot(mesh.position.x - this.body.x, mesh.position.z - this.body.z);
          if (d < 1.6) {
            const iw = WEAPONS[mesh.userData.wid];
            if (iw && isGun(iw) && this.inv[iw.slot]) { hint = `E — trocar por ${iw.name}`; break; }
          }
        }
      }
    } else if (this.role === 'spec') {
      hint = 'Clique: próximo jogador · Botão direito: câmera livre · M: escolher time';
    }
    hud.hint(hint);

    // flash / fumaça / morte
    let fl = 0;
    if (this.flash.dur) {
      const t = (now - this.flash.start) / this.flash.dur;
      if (t < 1) {
        const hold = this.flash.amt > 0.8 ? 0.45 : 0.15;
        fl = this.flash.amt * (t < hold ? 1 : 1 - (t - hold) / (1 - hold));
      } else this.flash.dur = 0;
    }
    hud.setFlash(fl);
    const sd = this.effects.smokeDensity(this.camera.position, now);
    hud.setSmoke(sd * 0.92);
    if (this.role === 'player' && this.alive) hud.setDead(false);

    if (this.settings.showFps) hud.setNetInfo(`${Math.round(this.fps)} fps · ${Math.round(this.net.rtt)} ms`);
    else hud.setNetInfo('');

    if (this.buyOpen && !this.canBuyHere()) this.closeBuy(false);
    hud.tick(now, this.yaw);
  }
}
