// Lobby: criar/entrar em salas, configurações e inicialização do jogo.
import { Net } from './net.js';
import { AudioEngine } from './audio.js';
import { loadSettings, saveSettings } from './settings.js';

const $ = (id) => document.getElementById(id);
const settings = loadSettings();
const audio = new AudioEngine();
audio.setVolume(settings.volume);
let game = null;
let busy = false;

// começa a baixar o jogo (three.js etc.) enquanto o lobby está aberto
const gameModule = import('./game.js');
gameModule.catch(() => {});

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function fatal(msg) {
  $('fatal-msg').textContent = msg;
  $('fatal').hidden = false;
}

// ---------- lobby ----------

const nameIn = $('in-name');
const codeIn = $('in-code');
nameIn.value = settings.name || '';
const sala = (new URLSearchParams(location.search).get('sala') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
if (sala) codeIn.value = sala;
(sala ? nameIn : nameIn.value ? $('btn-create') : nameIn).focus();

codeIn.addEventListener('input', () => {
  codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
});
codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
nameIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') (codeIn.value.length === 4 ? $('btn-join') : $('btn-create')).click();
});

$('btn-create').addEventListener('click', () => start('create'));
$('btn-quick').addEventListener('click', () => start('quick'));
$('btn-join').addEventListener('click', () => {
  const c = codeIn.value.trim();
  if (c.length !== 4) { showError('Digite o código de 4 letras da sala.'); codeIn.focus(); return; }
  start('join', c);
});

function showError(msg) {
  $('lobby-error').textContent = msg || '';
}

function setButtons(enabled) {
  for (const id of ['btn-create', 'btn-quick', 'btn-join']) $(id).disabled = !enabled;
  document.querySelectorAll('.room-item').forEach((b) => { b.disabled = !enabled; });
}

async function start(mode, code) {
  if (busy) return;
  if (!hasWebGL()) { showError('Seu navegador não suporta WebGL (necessário para o jogo).'); return; }
  busy = true;
  setButtons(false);
  showError('Conectando...');
  audio.init();
  audio.resume();
  settings.name = nameIn.value.trim().slice(0, 16);
  saveSettings(settings);
  const net = new Net();
  try {
    await net.connect();
  } catch {
    busy = false;
    setButtons(true);
    showError('Não foi possível conectar ao servidor. Tente de novo em alguns segundos.');
    return;
  }
  const fail = (msg) => {
    clearTimeout(timer);
    net.close();
    busy = false;
    setButtons(true);
    showError(msg);
  };
  const timer = setTimeout(() => { if (!game) fail('O servidor não respondeu. Tente novamente.'); }, 12000);
  net.onMessage = (m) => {
    if (m.t === 'welcome') {
      clearTimeout(timer);
      enterGame(net, m);
    } else if (m.t === 'err') {
      fail(m.msg || 'Erro ao entrar na sala.');
    } else if (m.t === '_close' && !game) {
      fail('Conexão encerrada pelo servidor.');
    }
  };
  net.send({ t: 'hello', name: settings.name, mode, code });
}

function enterGame(net, welcome) {
  const queue = [];
  net.onMessage = (m) => queue.push(m);
  gameModule.then(({ Game }) => {
    stopPolling();
    $('lobby').hidden = true;
    $('game').hidden = false;
    history.replaceState(null, '', '?sala=' + welcome.code);
    try {
      game = new Game({ net, welcome, settings, audio, canvas: $('canvas'), ui: { openSettings, openHelp } });
    } catch (e) {
      console.error(e);
      fatal('Não foi possível iniciar o jogo: ' + (e && e.message ? e.message : e));
      return;
    }
    for (const m of queue) game.onMessage(m);
    net.startPing();
  }).catch((e) => {
    console.error(e);
    fatal('Falha ao carregar o jogo. Recarregue a página.');
  });
}

// ---------- lista de salas ----------

let pollTimer = null;

const PHASE_TXT = { warmup: 'Aguardando', countdown: 'Começando', freeze: 'Em jogo', live: 'Em jogo', planted: 'Em jogo', end: 'Em jogo', gameover: 'Fim de jogo' };

function renderRooms(list) {
  const box = $('room-list');
  box.textContent = '';
  if (!list.length) {
    const d = document.createElement('div');
    d.className = 'room-empty';
    d.textContent = 'Nenhuma sala aberta. Crie uma e chame seu amigo!';
    box.appendChild(d);
    return;
  }
  for (const r of list) {
    const b = document.createElement('button');
    b.className = 'room-item';
    b.disabled = busy;
    const code = document.createElement('span');
    code.className = 'code';
    code.textContent = r.code;
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = r.players.length ? r.players.join(' vs ') : '(vazia)';
    const st = document.createElement('span');
    st.className = 'state';
    const full = r.players.length >= 2;
    st.textContent = full
      ? `${PHASE_TXT[r.phase] || ''} ${r.score.atk}×${r.score.def}${r.spectators ? ` · ${r.spectators} assistindo` : ''} · assistir`
      : 'Aguardando oponente · entrar';
    b.append(code, who, st);
    b.addEventListener('click', () => start('join', r.code));
    box.appendChild(b);
  }
}

async function refreshRooms() {
  try {
    const res = await fetch('/api/rooms', { cache: 'no-store' });
    const list = await res.json();
    renderRooms(Array.isArray(list) ? list : []);
    $('rooms-status').textContent = '';
  } catch {
    $('rooms-status').textContent = 'servidor indisponível';
  }
}

function stopPolling() {
  clearInterval(pollTimer);
  pollTimer = null;
}

refreshRooms();
pollTimer = setInterval(refreshRooms, 4000);

// ---------- modais ----------

function openModal(id) {
  $(id).hidden = false;
}

document.querySelectorAll('.modal').forEach((m) => {
  m.addEventListener('mousedown', (e) => { if (e.target === m) m.hidden = true; });
  m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { m.hidden = true; }));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('.modal').forEach((m) => { m.hidden = true; });
});

function openHelp() { openModal('modal-help'); }

const S = {
  sens: ['s-sens', 'o-sens', (v) => Number(v).toFixed(2)],
  zoomSens: ['s-zsens', 'o-zsens', (v) => Number(v).toFixed(2)],
  fov: ['s-fov', 'o-fov', (v) => v + '°'],
  volume: ['s-vol', 'o-vol', (v) => Math.round(v * 100) + '%'],
  chSize: ['s-chsize', 'o-chsize', (v) => v + 'px'],
  chGap: ['s-chgap', 'o-chgap', (v) => v + 'px'],
};

function openSettings() {
  for (const [key, [inId, outId, fmt]] of Object.entries(S)) {
    $(inId).value = settings[key];
    $(outId).textContent = fmt(settings[key]);
  }
  $('s-quality').value = settings.quality;
  $('s-chcolor').value = settings.chColor;
  $('s-chdot').checked = settings.chDot;
  $('s-raw').checked = settings.raw;
  $('s-invert').checked = settings.invert;
  $('s-fps').checked = settings.showFps;
  openModal('modal-settings');
}

function changed() {
  saveSettings(settings);
  audio.setVolume(settings.volume);
  if (game) game.applySettings(settings);
}

for (const [key, [inId, outId, fmt]] of Object.entries(S)) {
  $(inId).addEventListener('input', () => {
    settings[key] = Number($(inId).value);
    $(outId).textContent = fmt(settings[key]);
    changed();
  });
}
$('s-quality').addEventListener('change', () => { settings.quality = $('s-quality').value; changed(); });
$('s-chcolor').addEventListener('input', () => { settings.chColor = $('s-chcolor').value; changed(); });
$('s-chdot').addEventListener('change', () => { settings.chDot = $('s-chdot').checked; changed(); });
$('s-raw').addEventListener('change', () => { settings.raw = $('s-raw').checked; changed(); });
$('s-invert').addEventListener('change', () => { settings.invert = $('s-invert').checked; changed(); });
$('s-fps').addEventListener('change', () => { settings.showFps = $('s-fps').checked; changed(); });

$('btn-settings').addEventListener('click', openSettings);
$('btn-help').addEventListener('click', openHelp);
