// Servidor de prueba que ejecuta el manejador REAL de la Edge Function «itunes» (core.ts) en Node.
// La base de datos es la del emulador de Supabase (:8766, con el SQL del limitador cargado) y Apple se
// simula aquí mismo: así se prueba todo salvo el runtime de Deno y el Apple real.
// Arranque: node --experimental-strip-types proxy-server.mjs   (puerto 8772)
//   /__apple?mode=ok|delay|slow|limit|html|jsonp|huge|notjson|error   cómo contesta el Apple simulado
//   /__log      peticiones que han llegado al Apple simulado (URL y cabeceras)
//   /__reset    vacía el registro y crea un manejador nuevo (caché vacía); ?nokey: sin clave pública configurada
import http from 'node:http';
import { createHandler } from '../../supabase/functions/itunes/core.ts';

const PORT = +process.env.PORT || 8772;
const SB = process.env.SB || 'http://localhost:8766';
const ORIGINS = (process.env.ORIGINS || 'http://localhost:8765').split(',');
let mode = 'ok', log = [], handler;

const CATALOG = [
  { wrapperType: 'track', kind: 'song', trackId: 11, collectionId: 1, artistId: 5, trackName: 'DESPECHÁ', artistName: 'ROSALÍA', collectionName: 'MOTOMAMI +', collectionArtistName: 'ROSALÍA', releaseDate: '2022-07-28T07:00:00Z', trackNumber: 17, trackCount: 22, discNumber: 1, primaryGenreName: 'Latin',
    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg', previewUrl: 'https://audio-ssl.itunes.apple.com/x.m4a', trackViewUrl: 'https://music.apple.com/x', trackPrice: 1.29, collectionExplicitness: 'notExplicit' },
  { wrapperType: 'track', kind: 'music-video', trackId: 12, trackName: 'DESPECHÁ (vídeo)', artistName: 'ROSALÍA' },      // no es una canción: fuera
  { wrapperType: 'track', kind: 'song', trackId: 13, trackName: 'x'.repeat(400), artistName: 'Largo' },                   // texto demasiado largo: fuera
  { wrapperType: 'track', kind: 'song', trackId: -1, trackName: 'Hola\u0000<script>', artistName: 'Alguien', releaseDate: 'mañana', trackNumber: 5000, artworkUrl100: 'https://evil.example/image/thumb/x/100x100bb.jpg' },
];
const appleFetch = async (url, init) => {
  const u = new URL(url);
  log.push({ url, host: u.host, path: u.pathname, params: Object.fromEntries(u.searchParams), headers: Object.fromEntries(new Headers(init?.headers || {})), redirect: init?.redirect, credentials: init?.credentials });
  const res = (body, status = 200, type = 'text/javascript; charset=utf-8') => new Response(body, { status, headers: { 'Content-Type': type } });
  if (mode === 'error') throw new TypeError('fetch failed');
  if (mode === 'slow') { await new Promise((r, j) => { const t = setTimeout(r, 15000); init?.signal?.addEventListener('abort', () => { clearTimeout(t); j(new Error('aborted')); }); }); }
  if (mode === 'delay') await new Promise(r => setTimeout(r, 600));
  if (mode === 'limit') return res('', 403, 'text/html');
  if (mode === 'html') return res('<html>no</html>', 200, 'text/html');
  if (mode === 'jsonp') return res(`cb(${JSON.stringify({ results: CATALOG })})`);
  if (mode === 'huge') return res(JSON.stringify({ results: [], pad: 'x'.repeat(700 * 1024) }));
  if (mode === 'notjson') return res('{ "results": [ ');
  // Lista de canciones de un disco (id 1: MOTOMAMI +, con una entrada que no es canción y otra con campos de más).
  if (u.pathname === '/lookup') {
    const songs = u.searchParams.get('id') === '1' ? [
      { wrapperType: 'collection', collectionId: 1, collectionName: 'MOTOMAMI +', artistName: 'ROSALÍA', trackCount: 3, collectionViewUrl: 'https://music.apple.com/x' },
      { wrapperType: 'track', kind: 'song', trackId: 21, collectionId: 1, trackName: 'SAOKO', artistName: 'ROSALÍA', collectionName: 'MOTOMAMI +', trackNumber: 1, previewUrl: 'https://x' },
      { wrapperType: 'track', kind: 'song', trackId: 22, collectionId: 1, trackName: 'CANDY', artistName: 'ROSALÍA', collectionName: 'MOTOMAMI +', trackNumber: 2 },
      { wrapperType: 'track', kind: 'music-video', trackId: 23, trackName: 'DESPECHÁ (vídeo)', artistName: 'ROSALÍA' },
    ] : [];
    return res(JSON.stringify({ resultCount: songs.length, results: songs }));
  }
  return res(JSON.stringify({ resultCount: CATALOG.length, results: /despech/i.test(u.searchParams.get('term') || '') ? CATALOG : [] }));
};
// MusicBrainz simulado: conoce «Canción Escondida» de Grupo Raro (con campos de más, que se quitan).
let mbMode = 'ok';
const mbFetch = async (url, init) => {
  const u = new URL(url);
  log.push({ url, host: u.host, path: u.pathname, params: Object.fromEntries(u.searchParams), headers: Object.fromEntries(new Headers(init?.headers || {})), redirect: init?.redirect, at: Date.now(), mb: true });
  if (mbMode === 'limit') return new Response('', { status: 503 });
  const q = u.searchParams.get('query') || '';
  const known = /Canción Escondida/.test(q) && /Grupo Raro/.test(q);
  const body = u.pathname.endsWith('/recording/')
    ? { count: known ? 1 : 0, recordings: known ? [{ id: 'x', title: 'Canción Escondida', score: 100, length: 1234, 'artist-credit': [{ name: 'Grupo Raro', joinphrase: '', artist: { id: 'a', name: 'Grupo Raro', 'sort-name': 'Raro' } }],
      releases: [{ id: 'r', title: 'Rarezas', date: '2001-10-02', status: 'Official', 'release-group': { id: '11111111-2222-3333-4444-555555555555', title: 'Rarezas', 'primary-type': 'Album', 'secondary-types': [] } }] }] : [] }
    : { 'release-groups': /Rarezas/.test(q) ? [{ id: '11111111-2222-3333-4444-555555555555', title: 'Rarezas', score: 100, 'primary-type': 'Album', 'artist-credit': [{ name: 'Grupo Raro', artist: { name: 'Grupo Raro' } }], tags: [{ name: 'x' }] }, { id: 'no-es-un-mbid', title: 'Falso' }] : [] };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
};
// Servidor de imágenes de Apple simulado: ok (JPEG de verdad), html, big (más de 1 MB), fake (dice JPEG y no lo es), missing (404), limit (403).
let artMode = 'ok';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7), Buffer.from([0xff, 0xd9])]);
const artFetch = async (url, init) => {
  const u = new URL(url);
  log.push({ url, host: u.host, path: u.pathname, params: Object.fromEntries(u.searchParams), headers: Object.fromEntries(new Headers(init?.headers || {})), redirect: init?.redirect, credentials: init?.credentials, art: true });
  if (artMode === 'html') return new Response('<html>no</html>', { headers: { 'Content-Type': 'text/html' } });
  if (artMode === 'big') return new Response(Buffer.concat([JPEG, Buffer.alloc(1100 * 1024)]), { headers: { 'Content-Type': 'image/jpeg' } });
  if (artMode === 'fake') return new Response(Buffer.alloc(3000, 65), { headers: { 'Content-Type': 'image/jpeg' } });
  if (artMode === 'missing') return new Response('', { status: 404 });
  if (artMode === 'limit') return new Response('', { status: 403 });
  return new Response(JPEG, { headers: { 'Content-Type': 'image/jpeg' } });
};
const fetchFor = (url, init) => (/^https:\/\/is[1-5]-ssl\.mzstatic\.com\//.test(String(url)) ? artFetch(url, init) : (String(url).startsWith('https://itunes.apple.com/') ? appleFetch(url, init) : String(url).startsWith('https://musicbrainz.org/ws/2/') ? mbFetch(url, init) : String(url).startsWith(SB) ? fetch(url, init) : Promise.reject(new Error(`Salida no permitida en la prueba: ${url}`))));
const fresh = (key = 'clave-publica') => { handler = createHandler({ supabaseUrl: SB, publicKey: key, allowedOrigins: ORIGINS }, { fetch: fetchFor }); };
fresh();

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host}`);
  if (u.pathname === '/__art') { artMode = u.searchParams.get('mode') || 'ok'; res.writeHead(200); return res.end(artMode); }
  if (u.pathname === '/__mb') { mbMode = u.searchParams.get('mode') || 'ok'; res.writeHead(200); return res.end(mbMode); }
  if (u.pathname === '/__apple') { mode = u.searchParams.get('mode') || 'ok'; res.writeHead(200); return res.end(mode); }
  if (u.pathname === '/__log') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ log, stats: handler.stats })); }
  if (u.pathname === '/__reset') { log = []; mode = 'ok'; mbMode = 'ok'; artMode = 'ok'; fresh(u.searchParams.has('nokey') ? '' : 'clave-publica'); res.writeHead(200); return res.end('ok'); }
  const chunks = []; for await (const c of req) chunks.push(c);
  const request = new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks) });
  const r = await handler(request);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log(`Proxy de Apple (manejador real) en :${PORT}`));
