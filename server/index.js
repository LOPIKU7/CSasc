// Servidor HTTP (arquivos estáticos) + WebSocket (jogo).
// No Render: Build Command `npm install`, Start Command `npm start`.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';
import { MAX_ACTIVE_PLAYERS } from '../shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 60;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const ROUTES = [
  { prefix: '/shared/', dir: path.join(ROOT, 'shared'), cache: 'no-cache' },
  { prefix: '/vendor/', dir: path.join(ROOT, 'node_modules', 'three', 'build'), cache: 'public, max-age=604800' },
  { prefix: '/', dir: path.join(ROOT, 'public'), cache: 'no-cache' },
];

const fileCache = new Map();

function loadFile(file) {
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  if (!st.isFile()) return null;
  const hit = fileCache.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit;
  const raw = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const textual = /^(text\/|application\/(json|manifest)|image\/svg)/.test(type);
  const entry = {
    mtimeMs: st.mtimeMs, size: st.size, raw, type,
    gz: textual && raw.length > 1024 ? zlib.gzipSync(raw, { level: 9 }) : null,
    etag: `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`,
  };
  fileCache.set(file, entry);
  return entry;
}

function serveStatic(req, res, urlPath) {
  for (const r of ROUTES) {
    if (!urlPath.startsWith(r.prefix)) continue;
    let rel = urlPath.slice(r.prefix.length);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(r.dir, rel));
    if (!file.startsWith(r.dir + path.sep)) { res.writeHead(403); res.end(); return true; }
    const entry = loadFile(file);
    if (!entry) continue;
    const headers = {
      'Content-Type': entry.type,
      'Cache-Control': r.cache,
      ETag: entry.etag,
      'X-Content-Type-Options': 'nosniff',
    };
    if (req.headers['if-none-match'] === entry.etag) { res.writeHead(304, headers); res.end(); return true; }
    const acceptGz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    let body = entry.raw;
    if (entry.gz && acceptGz) { body = entry.gz; headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding'; }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  }
  return false;
}

// ---------- salas ----------

const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const manager = {
  removeRoom(room) {
    room.destroy();
    rooms.delete(room.code);
    console.log(`[sala ${room.code}] removida (${rooms.size} ativas)`);
  },
};

function createRoom() {
  if (rooms.size >= MAX_ROOMS) return null;
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  } while (rooms.has(code));
  const room = new Room(code, manager);
  rooms.set(code, room);
  console.log(`[sala ${code}] criada (${rooms.size} ativas)`);
  return room;
}

function findQuickRoom() {
  let best = null;
  for (const r of rooms.values()) {
    // a mais cheia que ainda tenha vaga
    if (r.players().length < MAX_ACTIVE_PLAYERS && r.clients.size > 0 && (!best || r.players().length > best.players().length)) best = r;
  }
  return best;
}

function sanitizeName(n) {
  const s = String(n || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
  return s || 'Jogador' + Math.floor(100 + Math.random() * 900);
}

// ---------- HTTP ----------

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400); res.end(); return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }

  if (urlPath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    res.end('ok');
    return;
  }
  if (urlPath === '/api/rooms') {
    const list = [...rooms.values()].map((r) => r.summary()).sort((a, b) => (a.full - b.full) || (b.players.length - a.players.length));
    const body = JSON.stringify(list);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
    return;
  }
  if (serveStatic(req, res, urlPath)) return;
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404 - não encontrado');
});

// ---------- WebSocket ----------

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  let client = null;
  let room = null;
  const joinTimeout = setTimeout(() => { if (!client) ws.close(4000, 'timeout'); }, 20000);

  const fail = (code, msg) => {
    if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'err', code, msg }));
  };

  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (!client) {
      if (msg.t !== 'hello') return;
      const name = sanitizeName(msg.name);
      let r = null;
      if (msg.mode === 'create') r = createRoom();
      else if (msg.mode === 'quick') r = findQuickRoom() || createRoom();
      else {
        const code = String(msg.code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
        r = rooms.get(code);
        if (!r) return fail('notfound', 'Sala não encontrada. Confira o código.');
      }
      if (!r) return fail('full', 'Servidor cheio, tente mais tarde.');
      const c = r.addClient(ws, name);
      if (!c) {
        if (r.clients.size === 0) manager.removeRoom(r);
        return fail('full', 'Sala cheia.');
      }
      client = c;
      room = r;
      clearTimeout(joinTimeout);
      return;
    }
    try {
      room.onMessage(client, msg);
    } catch (e) {
      console.error('[ws] erro ao processar mensagem', msg && msg.t, e);
    }
  });

  ws.on('close', () => {
    clearTimeout(joinTimeout);
    if (room && client) room.removeClient(client.id);
  });
  ws.on('error', () => {});
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 15000);

server.listen(PORT, () => {
  console.log(`Duelo Tático rodando em http://localhost:${PORT}`);
});

function shutdown() {
  clearInterval(heartbeat);
  for (const r of rooms.values()) r.destroy();
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
