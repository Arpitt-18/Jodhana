#!/usr/bin/env node
/**
 * जोधाणा बाज़ार - LAN server.
 *
 * Serves the built site (build/) and the tiny event relay the game needs, so a
 * table can play on the same WiFi with no internet and no Firebase.
 *
 *   npm run build
 *   node scripts/lan-server.mjs            # then open the printed URL
 *
 * The Android app (android/) runs the same protocol in Java; this file is the
 * reference implementation and the laptop option.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'build');
const PORT = Number(process.env.PORT ?? 8080);

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error('build/ not found - run `npm run build` first.');
  process.exit(1);
}

/** room code -> events[] */
const rooms = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

const sendJson = (res, status, body) => {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store'
  });
  res.end(text);
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 256 * 1024) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

/** LAN addresses other devices can reach. */
function lanUrls(port) {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) urls.push(`http://${net.address}:${port}`);
    }
  }
  return urls;
}

function serveStatic(res, pathname) {
  // "/" -> index.html, "/multi" -> multi.html, otherwise the file itself
  const clean = decodeURIComponent(pathname).replace(/^\/+/, '');
  const candidates = clean === '' ? ['index.html'] : [clean, `${clean}.html`, path.join(clean, 'index.html')];
  for (const candidate of candidates) {
    const file = path.join(ROOT, candidate);
    if (!file.startsWith(ROOT)) continue;
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      const ext = path.extname(file);
      res.writeHead(200, {
        'content-type': MIME[ext] ?? 'application/octet-stream',
        'cache-control': ext === '.html' ? 'no-store' : 'public, max-age=3600'
      });
      fs.createReadStream(file).pipe(res);
      return true;
    }
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://lan.local');
  const pathname = url.pathname;

  // --- API ------------------------------------------------------------
  if (pathname === '/api/ping') {
    sendJson(res, 200, { ok: true, url: lanUrls(PORT)[0] ?? `http://localhost:${PORT}` });
    return;
  }

  const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,8})(\/events)?$/);
  if (roomMatch) {
    const code = roomMatch[1].toUpperCase();
    const isEvents = Boolean(roomMatch[2]);

    if (!isEvents && req.method === 'GET') {
      sendJson(res, 200, { exists: rooms.has(code) });
      return;
    }

    if (isEvents && req.method === 'GET') {
      sendJson(res, 200, { events: rooms.get(code) ?? [] });
      return;
    }

    if (isEvents && req.method === 'POST') {
      try {
        const raw = await readBody(req);
        const body = JSON.parse(raw);
        if (!body || typeof body.type !== 'string') {
          sendJson(res, 400, { error: 'bad event' });
          return;
        }
        const list = rooms.get(code) ?? [];
        const event = {
          id: `${body.actorUid}-${String(body.clientSeq ?? list.length + 1).padStart(8, '0')}`,
          type: body.type,
          payload: body.payload ?? {},
          actorUid: String(body.actorUid ?? ''),
          clientSeq: Number(body.clientSeq ?? 0),
          createdAtMillis: Date.now(),
          schemaVersion: 1,
          reducerVersion: 1
        };
        list.push(event);
        rooms.set(code, list);
        sendJson(res, 200, { ok: true, id: event.id });
      } catch {
        sendJson(res, 400, { error: 'bad request' });
      }
      return;
    }

    sendJson(res, 405, { error: 'method not allowed' });
    return;
  }

  // --- static ---------------------------------------------------------
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (serveStatic(res, pathname)) return;
    // SvelteKit's fallback page, so client routes still load
    const fallback = path.join(ROOT, '404.html');
    if (fs.existsSync(fallback)) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      fs.createReadStream(fallback).pipe(res);
      return;
    }
  }

  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('not found');
});

server.listen(PORT, '0.0.0.0', () => {
  const urls = lanUrls(PORT);
  console.log(`\n  जोधाणा बाज़ार - LAN server`);
  console.log(`  इस डिवाइस पर:   http://localhost:${PORT}`);
  for (const url of urls) console.log(`  दूसरे फ़ोन पर:   ${url}`);
  console.log('\n  दूसरे फ़ोन उसी WiFi पर हों, फिर ऊपर वाला पता ब्राउज़र में खोलें।\n');
});
