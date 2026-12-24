// Interface (DOM) sobre o canvas do jogo.
import { WEAPONS, EQUIPMENT, BUY_MENU, itemName, itemPrice, isGun } from '/shared/weapons.js';
import { TEAM_INFO, PHASE, MAX_PER_TEAM } from '/shared/constants.js';
import { GRID, CELL, SITES, BUY_ZONES, MAP_W, MAP_D } from '/shared/map.js';

const $ = (id) => document.getElementById(id);

const PHASE_LABEL = {
  [PHASE.WARMUP]: 'Aquecimento',
  [PHASE.COUNTDOWN]: 'Começando',
  [PHASE.FREEZE]: 'Compra',
  [PHASE.LIVE]: 'Rodada',
  [PHASE.PLANTED]: 'Bomba!',
  [PHASE.END]: 'Fim da rodada',
  [PHASE.GAMEOVER]: 'Fim de jogo',
};

export class HUD {
  constructor() {
    this.e = {};
    for (const id of [
      'hud', 'minimap', 'score-atk', 'score-def', 'tag-atk', 'tag-def', 'timer', 'phase-label', 'killfeed', 'netinfo',
      'crosshair', 'hitmarker', 'target-name', 'center-msg', 'hint', 'progress', 'hp-val', 'armor-val', 'armor-ico',
      'money-val', 'money-delta', 'team-badge', 'inv-slots', 'weapon-name', 'ammo-mag', 'ammo-res', 'chat', 'chat-log',
      'chat-input', 'flash', 'smoke-overlay', 'dmg-vignette', 'dmg-dir', 'dead-overlay', 'dead-title', 'dead-sub', 'pips-atk', 'pips-def', 'mates', 'team-menu', 'team-room', 'team-error', 'buy-menu',
      'buy-grid', 'buy-money', 'buy-close', 'scoreboard', 'sb-body', 'sb-room', 'sb-specs', 'pause', 'pause-title',
      'pause-room', 'share-link',
    ]) this.e[id] = $(id);
    this.cache = {};
    this.mm = this.e.minimap.getContext('2d');
    this.mmBase = this.buildMinimapBase();
    this.dmgCtx = this.e['dmg-dir'].getContext('2d');
    this.dmgMarks = [];
    this.kf = [];
    this.chat = [];
    this.centerUntil = 0;
    this.hitUntil = 0;
    this.moneyDeltaTimer = 0;
    this.lastMoney = null;
    this.buyCat = -1;
    this.onBuy = null;
    this.mateTags = [];
    this.buildBuyMenu();
  }

  setText(key, el, v) {
    if (this.cache[key] === v) return;
    this.cache[key] = v;
    el.textContent = v;
  }

  setClass(el, cls, on) {
    el.classList.toggle(cls, !!on);
  }

  // ---------- vitais ----------

  setHP(hp) {
    this.setText('hp', this.e['hp-val'], String(Math.max(0, Math.round(hp))));
    this.setClass(this.e['hp-val'].parentElement, 'low', hp <= 25);
  }

  setArmor(a, helmet) {
    this.setText('armor', this.e['armor-val'], String(Math.round(a)));
    this.setClass(this.e['armor-ico'].parentElement, 'helmet', helmet && a > 0);
    this.setText('armorIco', this.e['armor-ico'], helmet && a > 0 ? '⛑' : '◈');
  }

  setMoney(m) {
    if (this.lastMoney != null && m !== this.lastMoney) {
      const d = m - this.lastMoney;
      const el = this.e['money-delta'];
      el.textContent = (d > 0 ? '+$' : '-$') + Math.abs(d);
      el.classList.toggle('neg', d < 0);
      el.classList.add('show');
      clearTimeout(this.moneyDeltaTimer);
      this.moneyDeltaTimer = setTimeout(() => el.classList.remove('show'), 1600);
    }
    this.lastMoney = m;
    this.setText('money', this.e['money-val'], String(m));
    this.setText('buyMoney', this.e['buy-money'], String(m));
  }

  setTeam(team, spectator) {
    const el = this.e['team-badge'];
    const txt = spectator ? 'Espectador' : TEAM_INFO[team] ? TEAM_INFO[team].name : '';
    this.setText('team', el, txt);
    el.style.color = spectator ? 'var(--muted)' : TEAM_INFO[team] ? TEAM_INFO[team].css : '';
  }

  setWeapon(name, mag, res, showAmmo, lowAmmo) {
    this.setText('wname', this.e['weapon-name'], name);
    const box = this.e['ammo-mag'].parentElement;
    box.style.display = showAmmo ? '' : 'none';
    if (showAmmo) {
      this.setText('mag', this.e['ammo-mag'], String(mag));
      this.setText('res', this.e['ammo-res'], '/ ' + res);
      this.setClass(this.e['ammo-mag'], 'low', lowAmmo);
    }
  }

  setSlots(list) {
    // list: [{label, cur, cls}]
    const key = JSON.stringify(list);
    if (this.cache.slots === key) return;
    this.cache.slots = key;
    const box = this.e['inv-slots'];
    box.textContent = '';
    for (const s of list) {
      const d = document.createElement('div');
      d.className = 'slot' + (s.cur ? ' cur' : '') + (s.cls ? ' ' + s.cls : '');
      d.textContent = s.label;
      box.appendChild(d);
    }
  }

  // ---------- topo ----------

  setTimer(sec, phase, bomb) {
    const s = Math.max(0, Math.ceil(sec));
    const txt = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    this.setText('timer', this.e.timer, phase === PHASE.WARMUP ? '—' : txt);
    this.setText('phase', this.e['phase-label'], PHASE_LABEL[phase] || '');
    this.setClass(this.e.timer, 'urgent', phase === PHASE.LIVE && s <= 10);
    this.setClass(this.e.timer, 'bomb', !!bomb);
  }

  // alive: { atk: [true, false...], def: [...] }
  setScore(score, myTeam, alive) {
    this.setText('satk', this.e['score-atk'], String(score.atk));
    this.setText('sdef', this.e['score-def'], String(score.def));
    for (const t of ['atk', 'def']) {
      this.setClass(this.e['tag-' + t], 'mine', myTeam === t);
      const key = alive[t].join();
      if (this.cache['pips' + t] === key) continue;
      this.cache['pips' + t] = key;
      const box = this.e['pips-' + t];
      box.textContent = '';
      for (const on of alive[t]) {
        const i = document.createElement('i');
        if (!on) i.className = 'out';
        box.appendChild(i);
      }
    }
  }

  // ---------- times ----------

  // Nome em cima dos aliados: [{ x, y, name, team, far }] em pixels
  setMates(list) {
    while (this.mateTags.length < list.length) {
      const el = document.createElement('div');
      this.e.mates.appendChild(el);
      this.mateTags.push({ el, text: '', team: '' });
    }
    this.mateTags.forEach((tag, i) => {
      const m = list[i];
      tag.el.hidden = !m;
      if (!m) return;
      if (tag.text !== m.name) { tag.text = m.name; tag.el.textContent = m.name; }
      if (tag.team !== m.team) { tag.team = m.team; tag.el.className = m.team; }
      tag.el.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px) translate(-50%, -100%)`;
      tag.el.style.opacity = m.alpha.toFixed(2);
    });
  }

  updateTeamMenu(players, myId, myTeam) {
    for (const card of this.e['team-menu'].querySelectorAll('.team-card')) {
      const t = card.dataset.team, list = players.filter((p) => p.team === t && p.role === 'player');
      card.querySelector('.count').textContent = `${list.length} de ${MAX_PER_TEAM}`;
      card.querySelector('.names').textContent = list.map((p) => (p.id === myId ? `${p.name} (você)` : p.name)).join('\n');
      card.classList.toggle('mine', t === myTeam);
      card.disabled = list.length >= MAX_PER_TEAM && t !== myTeam;
    }
  }

  setNetInfo(text) {
    this.setText('net', this.e.netinfo, text);
  }

  // ---------- mensagens ----------

  center(big, small = '', ms = 2500, color = '') {
    const el = this.e['center-msg'];
    el.querySelector('.big').textContent = big;
    el.querySelector('.small').textContent = small;
    el.querySelector('.big').style.color = color;
    el.classList.add('show');
    this.centerUntil = performance.now() + ms;
  }

  hint(text) {
    const el = this.e.hint;
    if (!text) { el.classList.remove('show'); this.cache.hint = ''; return; }
    this.setText('hint', el, text);
    el.classList.add('show');
  }

  progress(label, frac) {
    const el = this.e.progress;
    if (frac == null) { el.hidden = true; return; }
    el.hidden = false;
    this.setText('plabel', el.querySelector('.label'), label);
    el.querySelector('.fill').style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(1) + '%';
  }

  killfeed(killer, victim, weapon, hs, involvesMe) {
    const el = document.createElement('div');
    el.className = 'kf' + (involvesMe ? ' me' : '');
    const a = document.createElement('span');
    if (killer) {
      a.textContent = killer.name;
      a.className = killer.team;
      el.appendChild(a);
    }
    const w = document.createElement('span');
    w.className = 'w';
    w.textContent = '▸ ' + (WEAPONS[weapon] ? WEAPONS[weapon].name : weapon) + ' ▸';
    el.appendChild(w);
    if (hs) {
      const h = document.createElement('span');
      h.className = 'hs';
      h.textContent = 'HS';
      el.appendChild(h);
    }
    const b = document.createElement('span');
    b.textContent = victim ? victim.name : '?';
    b.className = victim ? victim.team : '';
    el.appendChild(b);
    this.e.killfeed.appendChild(el);
    this.kf.push({ el, until: performance.now() + 7000 });
    while (this.kf.length > 5) this.kf.shift().el.remove();
  }

  addChat(name, team, text, sys = false) {
    const line = document.createElement('div');
    line.className = 'chat-line' + (sys ? ' sys' : '');
    if (!sys) {
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = name + ':';
      n.style.color = TEAM_INFO[team] ? TEAM_INFO[team].css : '#ccc';
      line.appendChild(n);
    }
    line.appendChild(document.createTextNode(text));
    this.e['chat-log'].appendChild(line);
    this.chat.push({ el: line, t: performance.now() });
    while (this.chat.length > 8) this.chat.shift().el.remove();
  }

  // ---------- mira / efeitos de tela ----------

  crosshair(gap, visible, color, size, dot) {
    const el = this.e.crosshair;
    this.setClass(el, 'hidden', !visible);
    if (!visible) return;
    const g = Math.round(gap), s = size;
    const key = `${g}|${s}|${color}|${dot}`;
    if (this.cache.ch === key) return;
    this.cache.ch = key;
    el.style.setProperty('--ch', color);
    this.setClass(el, 'with-dot', dot);
    const [t, b, l, r] = ['t', 'b', 'l', 'r'].map((c) => el.querySelector('.' + c));
    t.style.cssText = `width:2px;height:${s}px;left:-1px;top:${-g - s}px`;
    b.style.cssText = `width:2px;height:${s}px;left:-1px;top:${g}px`;
    l.style.cssText = `width:${s}px;height:2px;top:-1px;left:${-g - s}px`;
    r.style.cssText = `width:${s}px;height:2px;top:-1px;left:${g}px`;
  }

  hitmarker(head) {
    const el = this.e.hitmarker;
    el.classList.toggle('head', !!head);
    el.classList.add('show');
    this.hitUntil = performance.now() + 90;
  }

  targetName(name) {
    this.setText('target', this.e['target-name'], name || '');
  }

  damage(angle) {
    this.dmgMarks.push({ a: angle, t: performance.now() });
    const v = this.e['dmg-vignette'];
    v.classList.add('show');
    clearTimeout(this.vigTimer);
    this.vigTimer = setTimeout(() => v.classList.remove('show'), 120);
  }

  setFlash(a) {
    const v = Math.max(0, Math.min(1, a));
    if (this.cache.flash !== v) { this.cache.flash = v; this.e.flash.style.opacity = v.toFixed(3); }
  }

  setSmoke(a) {
    const v = Math.max(0, Math.min(1, a));
    if (this.cache.smoke !== v) { this.cache.smoke = v; this.e['smoke-overlay'].style.opacity = v.toFixed(3); }
  }

  setDead(show, sub, title = 'Você morreu') {
    this.setClass(this.e['dead-overlay'], 'show', show);
    if (show) {
      this.setText('deadsub', this.e['dead-sub'], sub || '');
      this.setText('deadtitle', this.e['dead-title'], title);
    }
  }

  // ---------- menu de compra ----------

  buildBuyMenu() {
    const grid = this.e['buy-grid'];
    grid.textContent = '';
    this.buyButtons = [];
    BUY_MENU.forEach((cat, ci) => {
      const box = document.createElement('div');
      box.className = 'buy-cat';
      const h = document.createElement('h3');
      const k = document.createElement('kbd');
      k.textContent = String(ci + 1);
      h.appendChild(k);
      h.appendChild(document.createTextNode(cat.name));
      box.appendChild(h);
      cat.items.forEach((id, ii) => {
        const btn = document.createElement('button');
        btn.className = 'buy-item';
        btn.dataset.item = id;
        const nm = document.createElement('span');
        nm.className = 'nm';
        nm.textContent = itemName(id);
        const w = WEAPONS[id];
        if (w && isGun(w)) {
          const st = document.createElement('span');
          st.className = 'stats';
          const rpm = Math.round(60 / w.rate);
          st.textContent = `Dano ${w.dmg}${w.pellets ? '×' + w.pellets : ''} · ${rpm}/min · Pente ${w.mag}`;
          nm.appendChild(st);
        } else if (id === 'kit') {
          const st = document.createElement('span');
          st.className = 'stats';
          st.textContent = 'Só CT · desarme em 5s';
          nm.appendChild(st);
        }
        const kk = document.createElement('span');
        kk.className = 'k';
        kk.textContent = `${ci + 1}-${ii + 1}`;
        const pr = document.createElement('span');
        pr.className = 'pr';
        pr.textContent = '$' + itemPrice(id);
        btn.append(kk, nm, pr);
        btn.addEventListener('click', () => { if (this.onBuy) this.onBuy(id); });
        box.appendChild(btn);
        this.buyButtons.push({ btn, id, cat: ci, pr });
      });
      grid.appendChild(box);
    });
  }

  updateBuyMenu(money, owns, team, armor, helmet) {
    for (const b of this.buyButtons) {
      let price = itemPrice(b.id);
      if (b.id === 'vesthelm' && armor >= 100 && !helmet) price = EQUIPMENT.vesthelm.helmetOnly;
      b.pr.textContent = '$' + price;
      const teamBlocked = b.id === 'kit' && team !== 'def';
      b.btn.classList.toggle('cant', price > money || teamBlocked);
      b.btn.classList.toggle('owned', !!owns(b.id));
    }
    const cats = this.e['buy-grid'].children;
    for (let i = 0; i < cats.length; i++) cats[i].classList.toggle('sel', i === this.buyCat);
  }

  // retorna o id do item se o número completar uma compra
  buyKey(n) {
    if (n === 0) { this.buyCat = -1; return null; }
    if (this.buyCat < 0) {
      if (n <= BUY_MENU.length) this.buyCat = n - 1;
      return null;
    }
    const cat = BUY_MENU[this.buyCat];
    const id = cat.items[n - 1];
    if (id) { this.buyCat = -1; return id; }
    return null;
  }

  // ---------- placar ----------

  scoreboard(players, myId, code, specs) {
    const body = this.e['sb-body'];
    body.textContent = '';
    let group = null;
    for (const p of players) {
      if (p.team !== group && TEAM_INFO[p.team]) {
        group = p.team;
        const head = document.createElement('tr'), td = document.createElement('td');
        head.className = 'team ' + group;
        td.colSpan = 5;
        td.textContent = `${TEAM_INFO[group].name} · ${players.filter((x) => x.team === group).length} de ${MAX_PER_TEAM}`;
        head.appendChild(td);
        body.appendChild(head);
      }
      const tr = document.createElement('tr');
      if (p.id === myId) tr.className = 'me';
      const cells = [p.name, TEAM_INFO[p.team] ? TEAM_INFO[p.team].short : '-', p.kills, p.deaths, p.ping != null ? p.ping : '-'];
      cells.forEach((c, i) => {
        const td = document.createElement('td');
        td.textContent = String(c);
        if (i === 0 && !p.alive) td.className = 'dead';
        if (i === 1 && TEAM_INFO[p.team]) td.style.color = TEAM_INFO[p.team].css;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    }
    this.e['sb-room'].textContent = 'Sala ' + code;
    this.e['sb-specs'].textContent = specs.length ? 'Espectadores: ' + specs.join(', ') : '';
  }

  // ---------- minimapa ----------

  buildMinimapBase() {
    const c = document.createElement('canvas');
    const px = 5;
    c.width = GRID[0].length * px;
    c.height = GRID.length * px;
    const x = c.getContext('2d', { willReadFrequently: true });
    const colors = {
      '#': '#26221d', ' ': '#26221d', '.': '#8b7b62', d: '#6f6555', w: '#4a4239', h: '#76705f',
      c: '#5e4a33', C: '#4e3c28', x: '#3f3020', 1: '#968a74', 2: '#a19580', 3: '#ab9f8a', 4: '#b5a993',
    };
    for (let z = 0; z < GRID.length; z++) {
      for (let i = 0; i < GRID[z].length; i++) {
        x.fillStyle = colors[GRID[z][i]] || '#8b7b62';
        x.fillRect(i * px, z * px, px, px);
      }
    }
    const k = px / CELL;
    for (const s of SITES) {
      x.fillStyle = 'rgba(210,50,35,0.22)';
      x.fillRect(s.x0 * k, s.z0 * k, (s.x1 - s.x0) * k, (s.z1 - s.z0) * k);
      x.fillStyle = 'rgba(255,215,200,0.95)';
      x.font = 'bold 22px sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(s.name, ((s.x0 + s.x1) / 2) * k, ((s.z0 + s.z1) / 2) * k);
    }
    for (const [team, z] of Object.entries(BUY_ZONES)) {
      x.fillStyle = team === 'atk' ? 'rgba(239,143,60,0.22)' : 'rgba(74,144,240,0.22)';
      x.fillRect(z.x0 * k, z.z0 * k, (z.x1 - z.x0) * k, (z.z1 - z.z0) * k);
    }
    return c;
  }

  // me: {x,z,yaw,team}; enemies: [{x,z,team}]; bomb: {x,z}|null
  drawMinimap(me, enemies, bomb, blink, dropped = null) {
    const ctx = this.mm;
    const W = this.e.minimap.width, H = this.e.minimap.height;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(this.mmBase, 0, 0, W, H);
    ctx.globalAlpha = 1;
    const sx = W / MAP_W, sz = H / MAP_D;
    if (bomb && blink) {
      ctx.fillStyle = '#ff3b2f';
      ctx.beginPath(); ctx.arc(bomb.x * sx, bomb.z * sz, 4, 0, Math.PI * 2); ctx.fill();
    }
    if (dropped) {
      ctx.fillStyle = '#ffd34d'; ctx.strokeStyle = '#000';
      ctx.fillRect(dropped.x * sx - 3.5, dropped.z * sz - 3.5, 7, 7); ctx.strokeRect(dropped.x * sx - 3.5, dropped.z * sz - 3.5, 7, 7);
    }
    for (const e of enemies) {
      if (e.bomb) { ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(e.x * sx, e.z * sz, 6, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = e.team === 'def' ? '#4a90f0' : '#ef8f3c';
      ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.arc(e.x * sx, e.z * sz, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (me) {
      ctx.save();
      ctx.translate(me.x * sx, me.z * sz);
      ctx.rotate(-me.yaw);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- atualização por quadro ----------

  tick(now, yaw) {
    if (this.centerUntil && now > this.centerUntil) { this.e['center-msg'].classList.remove('show'); this.centerUntil = 0; }
    if (this.hitUntil && now > this.hitUntil) { this.e.hitmarker.classList.remove('show'); this.hitUntil = 0; }
    while (this.kf.length && this.kf[0].until < now) this.kf.shift().el.remove();
    for (const c of this.chat) if (now - c.t > 9000) c.el.classList.add('old');

    // indicadores de direção de dano
    const cv = this.e['dmg-dir'];
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = this.dmgCtx;
    if (this.dmgMarks.length || this.cache.dmgDrawn) {
      ctx.clearRect(0, 0, w, h);
      this.cache.dmgDrawn = false;
      this.dmgMarks = this.dmgMarks.filter((m) => now - m.t < 1200);
      for (const m of this.dmgMarks) {
        const a = 1 - (now - m.t) / 1200;
        const ang = m.a - yaw;
        ctx.strokeStyle = `rgba(255,40,25,${0.85 * a})`;
        ctx.lineWidth = 7;
        ctx.beginPath();
        const R = Math.min(w, h) * 0.16;
        const c = -Math.PI / 2 - ang;
        ctx.arc(w / 2, h / 2, R, c - 0.35, c + 0.35);
        ctx.stroke();
        this.cache.dmgDrawn = true;
      }
    }
  }
}
