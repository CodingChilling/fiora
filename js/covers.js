// Portadas, álbumes y títulos que faltan (modo desarrollador), con catálogos públicos y gratuitos:
//   · Apple (iTunes Search API): una consulta da el disco, su portada (600 px) y los datos de la canción.
//     Se consulta, y su carátula se descarga, a través de la Edge Function «itunes» del proyecto de
//     Supabase (un proxy cerrado: el navegador nunca habla con Apple ni ejecuta nada suyo), con la
//     sesión iniciada. Sus condiciones solo permiten usar su arte para promocionar su tienda: el dueño
//     de Fiora decidió usarlo para uso personal. Apple pide no pasar de unas 20 consultas por minuto.
//   · YouTube Music, a través de Piped: servidores públicos de voluntarios que replican YouTube y
//     dejan consultarlo desde el navegador. Tiene casi todo, pero sus servidores van y vienen: se
//     prueban varios y, si ninguno contesta, se sigue sin ellos. Solo se aceptan imágenes cuadradas
//     (portadas de YouTube Music, no fotogramas de vídeos).
//   · MusicBrainz y su Cover Art Archive: una consulta por segundo e imágenes de archive.org (lento),
//     pero con discos que los demás no tienen.
// Si el navegador no deja leer las respuestas de alguno, se sigue con los otros.
import * as db from './db.js';
import * as account from './account.js';

const MB = 'https://musicbrainz.org/ws/2';
const CAA = 'https://coverartarchive.org';
const ITUNES_FN = '/functions/v1/itunes';   // Edge Function del proyecto de Supabase
// Lista pública de servidores de Piped (la que usa su propia web) y, por si no responde, algunos conocidos.
const PIPED_LIST = 'https://piped-instances.kavin.rocks/';
const PIPED_WAIT = 8000;     // los servidores de Piped que no contestan en 8 s se descartan
const PIPED_KNOWN = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de', 'https://api.piped.private.coffee', 'https://pipedapi.r4fo.com'];
const GAP = 1100;            // ms entre consultas a MusicBrainz
const MIN_SCORE = 85;        // puntuación mínima de MusicBrainz para aceptar un resultado
const APPLE_GAP = Math.ceil(60000 / 18);   // como mucho 18 consultas a Apple por minuto (pide unas 20)
const APPLE_MAX_WAIT = 20000;              // si en la cola habría que esperar más, se sigue sin Apple
const APPLE_TTL = 30 * 86400000;           // respuestas de Apple guardadas en el dispositivo: 30 días
const ART = 600;             // tamaño de la portada que se pide (px)
const WAIT = 20000;          // ms como mucho por consulta o descarga (si no, se da por fallida)

/** fetch con tiempo máximo: un servidor que no contesta no deja la búsqueda colgada. */
async function get(url, opts = {}) {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), opts.wait || WAIT);
  try {
    const r = await fetch(url, { ...opts, signal: ac.signal });
    const body = await (opts.as === 'blob' ? r.blob() : r.json().catch(() => null));
    return { ok: r.ok, status: r.status, body };
  } finally { clearTimeout(timer); }
}

// --- Problemas de los catálogos ---------------------------------------------
// Cuando un catálogo limita las consultas, muchas veces contesta sin las cabeceras que el navegador
// necesita (CORS), y el navegador lo ve como un fallo de red. Por eso un fallo no lo apaga para
// siempre: se deja descansar un rato (cada vez más, hasta 10 minutos) y se vuelve a probar.
const trouble = new Map();   // catálogo → motivo del último problema (para el resumen final)
/** Problemas de los catálogos desde la última llamada a resetTrouble(): ['Apple (…)', …]. */
export const troubles = () => [...trouble].map(([k, why]) => `${k} (${why})`);
export const resetTrouble = () => trouble.clear();
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Pausa creciente: 1, 2, 4, 8 y como mucho 10 minutos. */
const backoff = fails => Math.min(10, 2 ** Math.max(0, fails - 1)) * 60000;

/** Conserva los alfabetos y sus marcas. En texto latino se igualan las tildes y los apóstrofos. */
export const norm = s => String(s || '').normalize('NFD').toLowerCase().replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
  .replace(/['‘’ʼ`´]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{M}\p{N}+#]+/gu, ' ').replace(/\s*([+#])/g, ' $1').trim().normalize('NFC');
/** Quita añadidos habituales que no forman parte del título del disco: «(Deluxe)», «- Single», «[Remastered]». */
const core = s => norm(String(s || '').replace(/\s*[([][^)\]]*(deluxe|remaster|edition|edición|version|versión|bonus|expanded)[^)\]]*[)\]]/gi, '').replace(/\s*-\s*(single|ep)$/i, ''));
/** Clave de un disco para agrupar canciones: «YHLQMDLG (Deluxe)» y «YHLQMDLG» son el mismo. */
export const discKey = (album, artist) => `${core(album)}|${norm(artist)}`;
/** Títulos que no dicen nada de la canción («Track 01», «Pista 3», «Sin título»…): no sirven para buscar. */
const placeholderTitle = /^(track|pista|audio|cancion|song|untitled|sin titulo|unknown|desconocid[ao])( ?\d+)?$/;
export const junkTitle = t => !norm(t) || placeholderTitle.test(norm(t));
/** ¿Los datos del archivo bastan para buscar directamente, sin la IA? */
export const searchable = (title, artist) => !junkTitle(title) && !unknownArtist(artist);

/** ¿Son el mismo título? Iguales una vez quitados tildes, signos y añadidos como «(Deluxe)». Nada aproximado. */
export function sameTitle(a, b) {
  const x = core(a), y = core(b);
  return !!x && x === y;
}
/** Un crédito individual o una lista completa de colaboradores puede identificar al artista. */
export function sameArtist(credit, artist, artists = []) {
  const want = norm(artist);
  if (!want) return false;
  const names = artists.filter(a => !unknownArtist(a)).map(norm);
  const combined = names.length > 1 ? [' ', ' and ', ' y ', ' x ', ' feat ', ' ft ', ' featuring ', ' con ', ' with ', ' + '].map(separator => names.join(separator)) : [];
  return (credit || []).some(c => [c.name, c.artist?.name].some(n => {
    const key = norm(n);
    return key === want || combined.includes(key);
  }));
}
/** Escapa los caracteres especiales de las consultas de MusicBrainz (Lucene). */
const q = s => `"${String(s).replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, '\\$1')}"`;

// Las consultas a MusicBrainz pasan de una en una por esta cola (aunque se busquen varios discos a la vez).
let mbQueue = Promise.resolve();
// El ritmo se frena solo si MusicBrainz limita (hasta una consulta cada 4 s) y se recupera poco a poco.
let mbGap = GAP, mbOk = 0;
const mbSlot = () => { const p = mbQueue.then(() => new Promise(r => setTimeout(r, mbGap))); mbQueue = p; return mbQueue.then(() => {}); };
let firstMb = true;
// Si MusicBrainz limita (503/429, o un fallo de red, que es como se ve cuando contesta sin CORS), se
// espera y se reintenta, frenando toda la cola: 5, 15 y 30 s, y desde entonces se va más despacio.
// Solo si sigue así se da por fallido.
const MB_RETRIES = [5000, 15000, 30000];
const mbPause = ms => { mbQueue = mbQueue.then(() => sleep(ms)); };
// Si MusicBrainz rechaza al navegador (pide que cada app se identifique con su User-Agent, y un
// navegador no puede), la búsqueda se repite a través de la Edge Function del proyecto, que sí se
// identifica y sale desde otra IP. Tras un rechazo se sigue por ahí 10 minutos.
const mbProxy = { until: 0, off: false };
async function mbViaProxy(path) {
  if (mbProxy.off || !account.user()) return undefined;
  const m = /^(recording|release-group)\/\?(.*)$/.exec(path);
  const p = m && new URLSearchParams(m[2]), query = p?.get('query');
  if (!query) return undefined;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), WAIT);
  let r;
  try { r = await account.authFetch(`${ITUNES_FN}?${new URLSearchParams({ src: 'mb', type: m[1], query, limit: p.get('limit') || '8' })}`, { signal: ac.signal }); }
  catch { return undefined; }
  finally { clearTimeout(timer); }
  if (r.status === 404) { mbProxy.off = true; return undefined; }     // la función no está instalada
  if (r.status === 400) { const b = await r.json().catch(() => null); if (/src|type/.test(b?.error || '')) mbProxy.off = true; return undefined; }   // versión antigua de la función
  if (!r.ok) return undefined;
  const body = await r.json().catch(() => null);
  return body && typeof body === 'object' ? body : undefined;
}
const MB_TTL = 30 * 86400000;     // búsquedas de MusicBrainz guardadas en el dispositivo: 30 días
async function mb(path) {
  const key = `mb:${path}`;
  const saved = await db.get('kv', key).catch(() => null);
  if (saved && Date.now() - saved.at < MB_TTL && saved.body && typeof saved.body === 'object') return saved.body;
  const body = await mbNow(path);
  if (body && typeof body === 'object') db.put('kv', key, { at: Date.now(), body }).catch(() => {});
  return body;
}
async function mbNow(path) {
  for (let attempt = 0; ; attempt++) {
    if (firstMb) firstMb = false; else await mbSlot();
    if (Date.now() < mbProxy.until) {
      const via = await mbViaProxy(path);
      if (via !== undefined) { trouble.delete('MusicBrainz'); return via; }
    }
    let r, err = '';
    try { r = await get(`${MB}/${path}`, { headers: { Accept: 'application/json' } }); }
    catch (e) { err = e?.name === 'AbortError' ? 'MusicBrainz no responde. Inténtalo dentro de un rato' : navigator.onLine ? 'No se pudo contactar con MusicBrainz' : 'No hay conexión a internet'; }
    if (!err && (r.status === 503 || r.status === 429)) err = 'MusicBrainz está limitando las consultas. Inténtalo dentro de un rato';
    if (!err) {
      trouble.delete('MusicBrainz');
      if (mbGap > GAP && ++mbOk >= 30) { mbGap = Math.max(GAP, Math.round(mbGap * 0.75)); mbOk = 0; }
      return r.ok ? r.body : null;
    }
    // Rechazado: se prueba enseguida a través de la función del proyecto.
    const via = await mbViaProxy(path);
    if (via !== undefined) { mbProxy.until = Date.now() + 10 * 60000; trouble.delete('MusicBrainz'); return via; }
    mbGap = Math.min(mbGap * 2, 4000); mbOk = 0;
    if (attempt < MB_RETRIES.length && navigator.onLine) { mbPause(MB_RETRIES[attempt]); continue; }
    trouble.set('MusicBrainz', /limitando/.test(err) ? 'limita las consultas' : 'no responde');
    throw new Error(err);
  }
}

// --- Apple ---------------------------------------------------------------
const apple = { pause: 0, fails: 0, next: 0, off: '', imgOff: false };
/** Apple ha fallado: descansa un rato (1, 2, 4… hasta 10 minutos) y se sigue con los demás catálogos. */
function appleFailed(why, retryS = 0) { apple.fails++; apple.pause = Date.now() + Math.max(retryS * 1000, backoff(apple.fails)); trouble.set('Apple', why); }
/**
 * Turno en la cola de Apple: una consulta cada APPLE_GAP ms como mucho, para todas las búsquedas a la
 * vez. Si el turno queda demasiado lejos (o Apple descansa), false: se sigue con los demás catálogos.
 */
async function appleSlot({ wait = false } = {}) {
  const now = Date.now();
  if (now < apple.pause) return false;
  const at = Math.max(now, apple.next);
  // Con `wait` (corrección de títulos, que ya cuenta con tardar) se espera el turno aunque sea largo.
  if (!wait && at - now > APPLE_MAX_WAIT) return false;
  apple.next = at + APPLE_GAP;
  if (at > now) await sleep(at - now);
  return Date.now() >= apple.pause;
}
const country = () => { const m = /-([A-Za-z]{2})\b/.exec(navigator.language || ''); return (m ? m[1] : 'us').toLowerCase(); };
const appleAsking = new Map();   // consultas iguales en curso: se comparten
/**
 * Busca en Apple (canciones o discos) a través del proxy. Devuelve sus resultados (solo datos, sin
 * carátulas), [] si no hay, o undefined si no se ha podido consultar (sin sesión, sin cupo, o el
 * proxy no contesta): entonces se sigue con MusicBrainz. Lo que contesta se guarda 30 días en el
 * dispositivo, y las consultas iguales se hacen una sola vez.
 */
function itunes({ term, entity, wait = false }) {
  const q = { term: String(term || '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 120), entity, country: country(), limit: '15' };
  if (!q.term || (entity !== 'song' && entity !== 'album') || !account.user()) return Promise.resolve(undefined);
  return appleAsk(q, `itunes:${entity}|${q.country}|${q.term.toLowerCase()}`, wait);
}
/** Canciones de un disco de Apple (una sola consulta para todo el disco), a través de la función. */
function appleLookup(id, wait = false) {
  if (!Number.isInteger(id) || id <= 0 || !account.user()) return Promise.resolve(undefined);
  const q = { src: 'lookup', id: String(id), country: country() };
  return appleAsk(q, `itunes:lookup|${q.country}|${id}`, wait);
}
function appleAsk(q, key, wait) {
  if (!appleAsking.has(key)) {
    const job = itunesNow(q, key, wait);
    appleAsking.set(key, job);
    job.finally(() => appleAsking.delete(key));
  }
  return appleAsking.get(key);
}
async function itunesNow(q, key, wait = false) {
  const saved = await db.get('kv', key).catch(() => null);
  if (saved && Date.now() - saved.at < APPLE_TTL && Array.isArray(saved.results)) return saved.results;
  if (apple.off || !(await appleSlot({ wait }))) return undefined;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), WAIT);
  let r;
  try { r = await account.authFetch(`${ITUNES_FN}?${new URLSearchParams(q)}`, { signal: ac.signal }); }
  catch { appleFailed(navigator.onLine ? 'el proxy de Apple no responde' : 'sin conexión'); return undefined; }
  finally { clearTimeout(timer); }
  const retry = +r.headers.get('Retry-After') || 0;
  if (r.status === 404) { apple.off = 'el proxy de Apple no está instalado en el proyecto de Supabase'; trouble.set('Apple', apple.off); return undefined; }
  const body = await r.json().catch(() => null);
  // El proxy dice el motivo exacto (sesión, clave, SQL, Apple…): se enseña tal cual en el aviso final.
  const why = typeof body?.error === 'string' ? body.error.replace(/[<>]/g, '').slice(0, 160) : '';
  if (r.status === 401) { appleFailed(why || 'inicia sesión para usarlo'); return undefined; }
  if (r.status === 429) { appleFailed(why || 'limita las consultas', retry); return undefined; }
  if (!r.ok) { appleFailed(why || `el proxy respondió ${r.status}`, retry); return undefined; }
  if (!Array.isArray(body?.results)) { appleFailed('respuesta no válida'); return undefined; }
  // Solo los campos que se usan, y como texto o número: lo que llega no se ejecuta ni se pinta como HTML.
  const str = v => (typeof v === 'string' ? v.slice(0, 300) : undefined), num = v => (Number.isInteger(v) ? v : undefined);
  const results = body.results.slice(0, q.src === 'lookup' ? 201 : 15).filter(x => x && typeof x === 'object').map(x => ({
    trackName: str(x.trackName), artistName: str(x.artistName), collectionName: str(x.collectionName), collectionArtistName: str(x.collectionArtistName),
    releaseDate: str(x.releaseDate), trackNumber: num(x.trackNumber), trackCount: num(x.trackCount), collectionId: num(x.collectionId),
    artworkUrl100: APPLE_ART.test(x.artworkUrl100 || '') ? x.artworkUrl100 : undefined,
  }));
  apple.fails = 0;
  db.put('kv', key, { at: Date.now(), results }).catch(() => {});
  return results;
}
/** Disco (nombre oficial) en el que Apple tiene la canción, para buscar después su portada. */
async function appleRelease({ artist, artists, title }) {
  const res = await itunes({ term: `${artist} ${lessFeat(title)}`, entity: 'song' });
  const hits = (res || []).filter(x => matchingRecording(x.trackName, title) && sameArtist([{ name: x.artistName }], artist, artists) && x.collectionName);
  hits.sort((a, b) => /-\s*(Single|EP)$/i.test(a.collectionName) - /-\s*(Single|EP)$/i.test(b.collectionName));
  return hits[0] ? releaseName(hits[0].collectionName) : '';
}
// Cada imagen se descarga una sola vez aunque la pidan a la vez varias canciones del mismo disco.
const images = new Map();
const once = (key, fn) => { if (!images.has(key)) images.set(key, fn()); return images.get(key); };

// Carátulas de Apple: solo de sus servidores de imágenes, y siempre a través de la función.
const APPLE_ART = /^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\/[A-Za-z0-9._~%/+=-]{1,400}\/\d{2,4}x\d{2,4}(bb)?\.(jpg|png)$/;
function appleImage(url) { return APPLE_ART.test(url || '') ? once(`apple:${url}`, () => appleImageNow(url)) : Promise.resolve(null); }
async function appleImageNow(url) {
  if (apple.off || Date.now() < apple.pause || !account.user()) return null;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), WAIT);
  let r;
  try { r = await account.authFetch(`${ITUNES_FN}?${new URLSearchParams({ src: 'art', url })}`, { signal: ac.signal }); }
  catch { appleFailed(navigator.onLine ? 'el proxy de Apple no responde' : 'sin conexión'); return null; }
  finally { clearTimeout(timer); }
  if (r.status === 404) return null;                     // Apple no tiene esa carátula
  if (!r.ok) {
    const body = await r.json().catch(() => null);
    const why = typeof body?.error === 'string' ? body.error.replace(/[<>]/g, '').slice(0, 160) : `el proxy respondió ${r.status}`;
    // Una versión antigua de la función no conoce las carátulas: no se insiste.
    if (r.status === 400 && /src|url/.test(why)) { apple.imgOff = true; trouble.set('Apple', 'la función no descarga carátulas: vuelve a desplegar la última versión'); return null; }
    appleFailed(why, +r.headers.get('Retry-After') || 0);
    return null;
  }
  const blob = await r.blob().catch(() => null);
  return blob && /^image\/(jpeg|png)$/.test(blob.type) && blob.size > 500 ? blob : null;
}
/** Portada en Apple de un disco (o, sin disco, del single o disco donde está la canción). undefined: no se ha podido consultar. */
async function appleFind({ album, artist, artists, title = '' }) {
  const credit = x => [{ name: x.artistName }];
  if (album) {
    const res = await itunes({ term: `${artist} ${album}`, entity: 'album' });
    if (res === undefined) return undefined;
    const hit = res.find(x => sameTitle(x.collectionName, album) && sameArtist(credit(x), artist, artists) && x.artworkUrl100);
    if (hit) return { url: hit.artworkUrl100, id: `apple:${hit.collectionId || hit.collectionName}`, title: hit.collectionName };
  }
  if (title) {
    const res = await itunes({ term: `${artist} ${lessFeat(title)}`, entity: 'song' });
    if (res === undefined) return undefined;
    const hit = res.find(x => matchingRecording(x.trackName, title) && sameArtist(credit(x), artist, artists) && (!album || sameTitle(x.collectionName, album) || sameTitle(x.collectionName, title)) && x.artworkUrl100);
    if (hit) return { url: hit.artworkUrl100, id: `apple:${hit.collectionId || hit.collectionName}`, title: hit.collectionName };
  }
  return null;
}

/**
 * Grupos de lanzamiento de MusicBrainz que encajan con un álbum (o single) y su artista, del más
 * probable al menos. Solo los que coinciden de verdad en título y artista: nada aproximado.
 */
export async function candidates({ album, artist, artists, title = '' }) {
  const out = [];
  const add = (id, name) => { if (id && !out.some(c => c.id === id)) out.push({ id, title: name }); };
  if (album && artist) {
    const d = await mb(`release-group/?query=${encodeURIComponent(`releasegroup:${q(album)} AND artist:${q(artist)}`)}&fmt=json&limit=8`);
    for (const g of d?.['release-groups'] || []) if ((g.score ?? 100) >= MIN_SCORE && sameTitle(g.title, album) && sameArtist(g['artist-credit'], artist, artists)) add(g.id, g.title);
  }
  // Sin álbum fiable: el single o el disco donde aparece la grabación con ese título.
  if (!out.length && title && artist) {
    const d = await mb(`recording/?query=${encodeURIComponent(`recording:${q(title)} AND artist:${q(artist)}`)}&fmt=json&limit=5`);
    for (const rec of d?.recordings || []) {
      if ((rec.score ?? 100) < MIN_SCORE || !matchingRecording(rec.title, title) || !sameArtist(rec['artist-credit'], artist, artists)) continue;
      for (const rel of rec.releases || []) {
        const g = rel['release-group'];
        if (g && (!album || sameTitle(g.title || rel.title, album) || sameTitle(g.title || rel.title, title))) add(g.id, g.title || rel.title);
      }
    }
  }
  return out.slice(0, 4);
}

/** Descarga la portada delantera de un grupo de lanzamiento (500 px). null si no tiene. */
export function frontCover(groupId) { return once(`caa:${groupId}`, () => frontCoverNow(groupId)); }
async function frontCoverNow(groupId) {
  let r;
  try { r = await get(`${CAA}/release-group/${encodeURIComponent(groupId)}/front-500`, { as: 'blob' }); }
  catch { return null; }
  if (!r.ok) return null;
  const blob = r.body;
  return /^image\//.test(blob.type) && blob.size > 500 ? blob : null;
}

// --- YouTube Music (Piped) -------------------------------------------------
const piped = { list: null, bad: new Set(), offUntil: 0, imgOffUntil: 0, fails: 0 };
/** ¿Está Piped en pausa? Al terminar la pausa se vuelven a probar todos los servidores. */
function pipedResting() {
  if (!piped.offUntil) return false;
  if (Date.now() < piped.offUntil) return true;
  piped.offUntil = 0; piped.list = null; piped.bad.clear(); pipedCur = null;
  return false;
}
async function pipedServers() {
  if (!piped.list) {
    piped.list = (async () => {
      try {
        const r = await get(PIPED_LIST, { wait: PIPED_WAIT });
        const urls = (Array.isArray(r.body) ? r.body : []).map(x => x?.api_url).filter(u => /^https:\/\//.test(u || ''));
        return [...new Set([...urls.slice(0, 6), ...PIPED_KNOWN])];
      } catch { return PIPED_KNOWN.slice(); }
    })();
  }
  return (await piped.list).filter(u => !piped.bad.has(u));
}
// Servidor en uso: se elige uno que conteste (de uno en uno, aunque haya varias búsquedas a la vez)
// y se usa mientras funcione; si falla, se elige otro.
let pipedCur = null;
function pipedPick(q2, filter) {
  if (!pipedCur) {
    pipedCur = (async () => {
      for (const base of (await pipedServers()).slice(0, 4)) {
        try {
          const r = await get(`${base}/search?${new URLSearchParams({ q: q2, filter })}`, { wait: PIPED_WAIT });
          if (r.ok && Array.isArray(r.body?.items)) return { base, first: r.body.items };
        } catch { /* no contesta o el navegador no deja leerlo */ }
        piped.bad.add(base);
      }
      piped.fails++; piped.offUntil = Date.now() + Math.max(30 * 60000, backoff(piped.fails));   // sus servidores públicos caen a menudo
      trouble.set('YouTube Music', 'ningún servidor de Piped responde');
      return null;
    })();
  }
  return pipedCur;
}
/** Busca en YouTube Music. undefined: ningún servidor ha contestado (se sigue sin Piped). */
async function pipedSearch(q2, filter) {
  for (let tries = 0; tries < 3 && !pipedResting(); tries++) {
    const was = pipedCur, cur = await pipedPick(q2, filter);
    if (!cur) return undefined;
    piped.fails = 0;
    if (!was) return cur.first;                    // esta búsqueda fue la que eligió el servidor
    try {
      const r = await get(`${cur.base}/search?${new URLSearchParams({ q: q2, filter })}`, { wait: PIPED_WAIT });
      if (r.ok && Array.isArray(r.body?.items)) return r.body.items;
    } catch { /* se elige otro */ }
    piped.bad.add(cur.base);
    if (pipedCur === was) pipedCur = null;
  }
  return undefined;
}
const ytArtist = s => String(s || '').replace(/\s*-\s*Topic$/i, '');
/** Las miniaturas de YouTube Music llevan el tamaño en la dirección (=w120-h120): se piden de 600 px. */
const ytArt = u => String(u || '').replace(/=w\d+-h\d+/, `=w${ART}-h${ART}`).replace(/([?&])(w|h)=\d+/g, `$1$2=${ART}`);
/** ¿Es cuadrada? (las portadas sí; los fotogramas de un vídeo, 16:9, no). */
async function square(blob) {
  try { const b = await createImageBitmap(blob); const ok = b.width >= 300 && Math.abs(b.width / b.height - 1) < 0.08; b.close?.(); return ok; }
  catch { return false; }
}
function pipedImage(url) {
  if (!url || Date.now() < piped.imgOffUntil) return Promise.resolve(null);
  return once(`yt:${url}`, async () => {
    let r;
    try { r = await get(url, { as: 'blob' }); } catch (e) { if (e?.name !== 'AbortError') piped.imgOffUntil = Date.now() + 5 * 60000; return null; }
    const blob = r.ok ? r.body : null;
    return blob && /^image\//.test(blob.type) && blob.size > 500 && (await square(blob)) ? blob : null;
  });
}
/** Portada de YouTube Music para un disco o una canción. undefined: Piped no ha contestado. */
async function pipedFind({ album, artist, artists, title = '' }) {
  if (album) {
    const items = await pipedSearch(`${artist} ${album}`, 'music_albums');
    if (items === undefined) return undefined;
    for (const x of items.filter(x => sameTitle(x.name || x.title, album) && sameArtist([{ name: ytArtist(x.uploaderName) }], artist, artists)).slice(0, 2)) {
      const blob = await pipedImage(ytArt(x.thumbnail));
      if (blob) return { blob, id: `yt:${x.url || x.name}`, title: x.name || x.title, from: 'youtube' };
    }
  }
  if (title) {
    const items = await pipedSearch(`${artist} ${title}`, 'music_songs');
    if (items === undefined) return undefined;
    for (const x of items.filter(x => matchingRecording(x.title, title) && sameArtist([{ name: ytArtist(x.uploaderName) }], artist, artists)).slice(0, 2)) {
      const blob = await pipedImage(ytArt(x.thumbnail));
      if (blob) return { blob, id: `yt:${x.url}`, title: x.title, from: 'youtube' };
    }
  }
  return null;
}

/**
 * Busca la portada de un lanzamiento. Prueba con cada consulta (lo que dijo la IA, lo que traía el
 * archivo), primero en Apple (a través de la función), luego en YouTube Music y por último en
 * MusicBrainz (Cover Art Archive), que solo se consulta para lo que Apple y YouTube Music no tienen.
 * Devuelve {blob, id, title, from: 'apple'|'youtube'|'musicbrainz'} o null.
 * Con `direct`, MusicBrainz se salta si Apple ha contestado (la app no lo usa: su segunda pasada solo
 * busca con lo que identifica la IA).
 */
export async function find(queries, { direct = false } = {}) {
  const seen = new Set(), list = [];
  const push = query => {
    const key = JSON.stringify([norm(query.album), norm(query.artist), norm(query.title), query.artists?.map(norm)]);
    if (!seen.has(key)) { seen.add(key); list.push(query); }
  };
  for (const query of queries) {
    if (!query?.artist || unknownArtist(query.artist) || !(query.album || query.title)) continue;
    push(query);
  }
  const asked = [];
  for (const query of [...list]) {
    const a = await appleFind(query);
    if (a !== undefined) asked.push(query);
    if (!a) continue;
    const blob = apple.imgOff ? null : await appleImage(a.url);
    if (blob) return { blob, id: a.id, title: a.title, from: 'apple' };
    // Apple sabe el disco pero no se ha podido descargar su carátula: se busca ese disco en los demás.
    if (!query.album && a.title) push({ ...query, album: releaseName(a.title) });
  }
  for (const query of list) {
    const y = await pipedFind(query);
    if (y) return y;
  }
  for (const query of list) {
    if (direct && asked.includes(query)) continue;
    for (const c of await candidates(query)) {
      const blob = await frontCover(c.id);
      if (blob) return { blob, id: c.id, title: c.title, from: 'musicbrainz' };
    }
  }
  return null;
}

/** Nombre de artista que no sirve para buscar («Artista desconocido», vacío…). */
const placeholderArtist = /^(artista desconocido|unknown artist|desconocido|various artists|varios artistas|va)$/;
export const unknownArtist = a => !norm(a) || placeholderArtist.test(norm(a));

/**
 * Portada de otro disco del mismo artista (en Apple, YouTube Music o MusicBrainz), cuando la del disco de la canción no
 * existe. Prefiere álbumes a singles. Devuelve {blob, id, title} o null.
 */
export async function artistCover(artist) {
  if (unknownArtist(artist)) return null;
  const res = await itunes({ term: artist, entity: 'album' });
  for (const x of (res || []).filter(x => norm(x.artistName) === norm(artist) && x.artworkUrl100).sort((p, q2) => (q2.trackCount || 0) - (p.trackCount || 0)).slice(0, 3)) {
    const blob = await appleImage(x.artworkUrl100);
    if (blob) return { blob, id: `apple:${x.collectionId || x.collectionName}`, title: x.collectionName, from: 'apple' };
  }
  const yt = await pipedSearch(artist, 'music_albums');
  for (const x of (yt || []).filter(x => norm(ytArtist(x.uploaderName)) === norm(artist)).slice(0, 3)) {
    const blob = await pipedImage(ytArt(x.thumbnail));
    if (blob) return { blob, id: `yt:${x.url || x.name}`, title: x.name, from: 'youtube' };
  }
  const d = await mb(`release-group/?query=${encodeURIComponent(`artist:${q(artist)}`)}&fmt=json&limit=15`);
  const groups = (d?.['release-groups'] || []).filter(g => (g.score ?? 100) >= MIN_SCORE && sameArtist(g['artist-credit'], artist) && norm(g['artist-credit']?.[0]?.name || g['artist-credit']?.[0]?.artist?.name) === norm(artist));
  const rank = g => (g['primary-type'] === 'Album' ? 0 : g['primary-type'] === 'EP' ? 1 : 2);
  for (const g of groups.sort((a, b) => rank(a) - rank(b)).slice(0, 5)) {
    const blob = await frontCover(g.id);
    if (blob) return { blob, id: g.id, title: g.title, from: 'musicbrainz' };
  }
  return null;
}

/**
 * Portada generada en el dispositivo (sin ningún servicio) para las canciones de las que no se
 * conoce ni el disco ni el artista: un degradado con el título y el artista. Siempre da una imagen.
 */
export async function generated({ title = '', artist = '' }) {
  const size = 600, c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  let h = 0;
  for (const ch of `${artist}|${title}`) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const hue = h % 360, hue2 = (hue + 40 + (h >> 9) % 80) % 360;
  const grad = g.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, `hsl(${hue} 55% 42%)`); grad.addColorStop(1, `hsl(${hue2} 60% 22%)`);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.beginPath(); g.arc(size * 0.78, size * 0.26, size * 0.32, 0, Math.PI * 2); g.fill();
  const lines = (text, font, y, max = 2) => {
    g.font = font; const words = String(text).split(/\s+/).filter(Boolean); const out = []; let line = '';
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > size - 96 && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    return out.slice(0, max).map((l, i, a) => (i === max - 1 && out.length > max ? `${l}…` : l)).map((l, i) => [l, y + i * parseInt(font.match(/(\d+)px/)[1], 10) * 1.15]);
  };
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  const tl = lines(title || 'Sin título', '700 58px system-ui, sans-serif', size - 150);
  const shift = (tl.length - 1) * 66;
  for (const [l, y] of tl) g.fillText(l, 48, y - shift);
  g.fillStyle = 'rgba(255,255,255,0.78)';
  for (const [l, y] of lines(unknownArtist(artist) ? '' : artist, '500 32px system-ui, sans-serif', size - 64, 1)) g.fillText(l, 48, y);
  return new Promise(r => c.toBlob(b => r(b), 'image/jpeg', 0.9));
}

// --- álbum de las canciones que no lo tienen -------------------------------
const lessFeat = s => String(s || '').replace(/\s*[([](feat|ft|with|con)\.?\s[^)\]]*[)\]]/gi, '').trim();
const releaseName = s => String(s || '').replace(/\s*-\s*(Single|EP)$/i, '').trim();
/**
 * Disco en el que salió una canción: {album, albumArtist, year, trackNo, single, from}. Solo si un
 * catálogo la tiene con el mismo título y artista (y, si se pasa `album`, en un disco con ese
 * título: así se comprueba lo que propone la IA). Prefiere el álbum al single. null si no aparece;
 * undefined si no ha contestado ningún catálogo (se puede reintentar más tarde).
 */
export async function albumOf({ title, artist, artists, album = '' }) {
  if (!searchable(title, artist)) return null;
  const okAlbum = name => !album || sameTitle(releaseName(name), album);
  let answered = false;
  const res = await itunes({ term: `${artist} ${lessFeat(title)}`, entity: 'song' });
  if (res !== undefined) {
    answered = true;
    const hits = res.filter(x => releaseName(x.collectionName) && matchingRecording(x.trackName, title) && sameArtist([{ name: x.artistName }], artist, artists) && okAlbum(x.collectionName));
    hits.sort((a, b) => /-\s*(Single|EP)$/i.test(a.collectionName) - /-\s*(Single|EP)$/i.test(b.collectionName));
    const h = hits[0];
    if (h) return { album: releaseName(h.collectionName), albumArtist: h.collectionArtistName || h.artistName || '', year: +(String(h.releaseDate || '').slice(0, 4)) || 0, trackNo: h.trackNumber || 0, single: /-\s*(Single|EP)$/i.test(h.collectionName), from: 'apple' };
  }
  let d;
  try { d = await mb(`recording/?query=${encodeURIComponent(`recording:${q(lessFeat(title))} AND artist:${q(artist)}`)}&fmt=json&limit=8`); answered ||= Array.isArray(d?.recordings); }
  catch { /* MusicBrainz no contesta */ }
  const groups = [];
  for (const rec of Array.isArray(d?.recordings) ? d.recordings : []) {
    if ((rec.score ?? 100) < MIN_SCORE || !matchingRecording(rec.title, title) || !sameArtist(rec['artist-credit'], artist, artists)) continue;
    for (const rel of rec.releases || []) {
      const g = rel['release-group'] || {}, name = g.title || rel.title;
      if (!name || !okAlbum(name) || (g['secondary-types'] || []).some(x => /compilation|live|remix|dj-mix|soundtrack/i.test(x))) continue;
      groups.push({ name, type: g['primary-type'] || '', year: +(String(rel.date || '').slice(0, 4)) || 0, artist: rel['artist-credit']?.[0]?.name || rec['artist-credit']?.[0]?.name || artist });
    }
  }
  const rank = t => (t === 'Album' ? 0 : t === 'EP' ? 1 : t === 'Single' ? 2 : 3);
  groups.sort((a, b) => rank(a.type) - rank(b.type) || (a.year || 9999) - (b.year || 9999));
  const g = groups[0];
  if (g) return { album: g.name, albumArtist: g.artist, year: g.year, trackNo: 0, single: g.type === 'Single', from: 'musicbrainz' };
  return answered ? null : undefined;
}

// --- título oficial ------------------------------------------------------
const plainQuotes = s => String(s || '').replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');
export const titleKey = s => norm(String(s || '').replace(/\b(?:ft|featuring)\b\.?/gi, 'feat'));
const withoutRemaster = s => s.replace(/\s*(?:\((?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?\)|\[(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?\]|\s+[-–—]\s+(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?)$/i, '').trim();
const matchingRecording = (found, want) => !!respell(lessFeat(found), lessFeat(want), false);
/** De lo que da un catálogo, la forma que coincide con `want` (mismo texto salvo tildes, mayúsculas y signos). */
function respell(found, want, confirm) {
  const title = plainQuotes(found);
  const key = titleKey(want);
  if (title && titleKey(title) === key) return title;
  if (confirm) return '';
  const base = withoutRemaster(title);
  return base && titleKey(base) === key ? base : '';
}
/**
 * Título oficial de una canción según Apple (iTunes) y, si no, MusicBrainz: {title, from}.
 * - Sin `confirm`: la ortografía oficial del mismo título (solo cambian tildes, mayúsculas y signos:
 *   «dont start now» → «Don't Start Now»). Nunca cambia el contenido.
 * - Con `confirm` (lo que propone la IA): el catálogo tiene que tener esa canción de ese artista y, si se
 *   conocen, en ese álbum y con ese número de pista. Si no, no se acepta.
 * null si no se encontró; undefined si falta la respuesta de un catálogo disponible.
 */
export async function titleOf({ title, artist, artists = [], album = '', trackNo = 0, confirm = false, wait = false }) {
  if (!searchable(title, artist)) return null;
  const albumKeys = name => {
    const release = releaseName(name);
    return [norm(release), norm(withoutRemaster(release).replace(/\s*(?:\(deluxe(?: edition)?\)|\[deluxe(?: edition)?\])$/i, ''))];
  };
  const expectedAlbum = albumKeys(album).filter(Boolean);
  const okAlbum = (...names) => !album || names.some(n => albumKeys(n).some(k => expectedAlbum.includes(k)));
  const sameNumber = no => Number(no) === Number(trackNo);
  const hasTrack = rel => rel.media?.some(m => m.track?.some(t => sameNumber(t.number) || (!t.number && sameNumber(t.position))));
  const res = await itunes({ term: `${artist} ${lessFeat(title)}`, entity: 'song', wait });
  for (const x of res || []) {
    if (!sameArtist([{ name: x.artistName }], artist, artists)) continue;
    if (confirm && (!okAlbum(x.collectionName) || (trackNo && !sameNumber(x.trackNumber)))) continue;
    const t = respell(x.trackName, title, confirm);
    if (t) return { title: t, from: 'apple' };
  }
  let d;
  try { d = await mb(`recording/?query=${encodeURIComponent(`recording:${q(lessFeat(title))} AND artist:${q(artist)}`)}&fmt=json&limit=8`); }
  catch { return undefined; }
  if (!Array.isArray(d?.recordings)) { trouble.set('MusicBrainz', 'respuesta no válida o servicio no disponible'); return undefined; }
  for (const rec of d.recordings) {
    if ((rec.score ?? 100) < MIN_SCORE || !sameArtist(rec['artist-credit'], artist, artists)) continue;
    if (confirm && (album || trackNo) && !rec.releases?.some(rel => okAlbum(rel.title, rel['release-group']?.title) && (!trackNo || hasTrack(rel)))) continue;
    const t = respell(rec.title, title, confirm);
    if (t) return { title: t, from: 'musicbrainz' };
  }
  return res === undefined && account.user() && !apple.off ? undefined : null;
}

/**
 * Títulos oficiales de un disco en Apple, con dos consultas para todo el disco (buscar el disco y pedir
 * su lista de canciones) en lugar de una por canción. Devuelve {album, titles: [nombre oficial]} si
 * Apple tiene ese disco de ese artista, null si no lo tiene, o undefined si no se ha podido consultar.
 */
export async function albumTitles({ album, artist, artists = [], wait = false }) {
  if (!album || unknownArtist(artist)) return null;
  const res = await itunes({ term: `${artist} ${releaseName(album)}`, entity: 'album', wait });
  if (res === undefined) return undefined;
  const hit = res.find(x => x.collectionId && (sameTitle(x.collectionName, album) || sameTitle(releaseName(x.collectionName), releaseName(album))) && sameArtist([{ name: x.artistName }], artist, artists));
  if (!hit) return null;
  const songs = await appleLookup(hit.collectionId, wait);
  if (songs === undefined) return undefined;
  return { album: hit.collectionName, titles: songs.filter(x => x.trackName && x.collectionId === hit.collectionId).map(x => x.trackName) };
}
/** De los títulos oficiales, el que es la misma canción que `title` (solo cambian tildes, mayúsculas y signos). */
export function officialSpelling(titles, title) {
  for (const found of titles || []) { const t = respell(found, title, false); if (t) return t; }
  return '';
}

// --- Diagnóstico («Comprobar catálogos», modo desarrollador) ------------------
/**
 * Prueba cada fuente con una consulta real desde este dispositivo, sin caché ni cola, y dice si
 * funciona y por qué no: [{name, ok, detail, ms}]. No cambia nada de la biblioteca.
 */
export async function diagnose() {
  const out = [];
  const run = async (name, fn) => {
    const t0 = Date.now();
    try { const r = await fn(); out.push({ name, ok: !!r.ok, detail: r.detail, ms: Date.now() - t0 }); }
    catch (e) { out.push({ name, ok: false, detail: e?.name === 'AbortError' ? 'no ha respondido en 20 s' : (e?.message || 'error'), ms: Date.now() - t0 }); }
  };
  const timed = (fn) => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), WAIT); return fn(ac.signal).finally(() => clearTimeout(t)); };
  const proxy = async params => {
    const r = await timed(signal => account.authFetch(`${ITUNES_FN}?${new URLSearchParams(params)}`, { signal }));
    const isJson = /json/.test(r.headers.get('content-type') || '');
    return { r, body: isJson ? await r.json().catch(() => null) : null };
  };
  const reason = (r, body) => (body?.error ? `${r.status}: ${String(body.error).slice(0, 140)}` : `respuesta ${r.status}`);
  let art = '', rg = '';
  const logged = !!account.user();
  await run('Apple (búsqueda, a través de tu función)', async () => {
    if (!logged) return { ok: false, detail: 'sin sesión: inicia sesión en Ajustes → Cuenta' };
    const { r, body } = await proxy({ term: 'Rosalía Saoko', entity: 'song', country: country(), limit: '5' });
    if (r.status === 404) return { ok: false, detail: 'la función «itunes» no está desplegada en tu proyecto (404)' };
    if (!r.ok) return { ok: false, detail: reason(r, body) };
    const list = Array.isArray(body?.results) ? body.results : [];
    art = (list.find(x => APPLE_ART.test(x.artworkUrl100 || '')) || {}).artworkUrl100 || '';
    return { ok: list.length > 0, detail: list.length ? `${list.length} resultados${art ? ', con carátula' : ', sin carátula (despliega la última versión de la función)'}` : 'Apple no devolvió nada' };
  });
  await run('Apple (carátula, a través de tu función)', async () => {
    if (!logged) return { ok: false, detail: 'sin sesión' };
    if (!art) return { ok: false, detail: 'no se puede probar: la búsqueda no dio ninguna carátula' };
    const { r, body } = await proxy({ src: 'art', url: art });
    if (!r.ok) return { ok: false, detail: reason(r, body) };
    const blob = await r.blob();
    return { ok: /^image\//.test(blob.type) && blob.size > 500, detail: `${blob.type}, ${Math.round(blob.size / 1024)} KB` };
  });
  const MBQ = 'releasegroup:"MOTOMAMI" AND artist:"ROSALÍA"';
  await run('MusicBrainz (directo desde el navegador)', async () => {
    const r = await timed(signal => fetch(`${MB}/release-group/?${new URLSearchParams({ query: MBQ, fmt: 'json', limit: '3' })}`, { headers: { Accept: 'application/json' }, signal }));
    if (r.status === 503 || r.status === 429) return { ok: false, detail: `${r.status}: MusicBrainz rechaza al navegador (limita las consultas)` };
    if (!r.ok) return { ok: false, detail: `respuesta ${r.status}` };
    const body = await r.json();
    rg = body?.['release-groups']?.[0]?.id || '';
    return { ok: true, detail: `${body?.['release-groups']?.length || 0} discos` };
  });
  await run('MusicBrainz (a través de tu función)', async () => {
    if (!logged) return { ok: false, detail: 'sin sesión' };
    const { r, body } = await proxy({ src: 'mb', type: 'release-group', query: MBQ, limit: '3' });
    if (!r.ok) return { ok: false, detail: r.status === 400 ? 'la función no admite MusicBrainz: despliega la última versión' : reason(r, body) };
    rg ||= body?.['release-groups']?.[0]?.id || '';
    return { ok: true, detail: `${body?.['release-groups']?.length || 0} discos` };
  });
  await run('Cover Art Archive (imagen)', async () => {
    if (!rg) return { ok: false, detail: 'no se puede probar: MusicBrainz no dio ningún disco' };
    const r = await timed(signal => fetch(`${CAA}/release-group/${encodeURIComponent(rg)}/front-250`, { signal }));
    if (!r.ok) return { ok: false, detail: `respuesta ${r.status}` };
    const blob = await r.blob();
    return { ok: /^image\//.test(blob.type), detail: `${blob.type}, ${Math.round(blob.size / 1024)} KB` };
  });
  await run('YouTube Music (servidores de Piped)', async () => {
    piped.offUntil = 0; piped.list = null; piped.bad.clear(); pipedCur = null;
    const items = await pipedSearch('Rosalía Saoko', 'music_songs');
    return items === undefined ? { ok: false, detail: 'ningún servidor público de Piped responde' } : { ok: true, detail: `${items.length} resultados` };
  });
  return out;
}

// Consultas a MusicBrainz en la misma cola (una por segundo), para el perfil de artistas y canciones.
export { mb as musicbrainz };
