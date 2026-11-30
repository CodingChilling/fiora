// Proxy cerrado de la iTunes Search API para Fiora (lógica sin dependencias de Deno, para probarla).
//
// Qué hace y qué no:
//   · Solo consulta https://itunes.apple.com/search, con parámetros fijos y validados (no es un proxy
//     abierto: no acepta URL, hosts ni parámetros libres, y no sigue redirecciones).
//   · Solo devuelve JSON, y solo campos de texto y números comprobados, más la dirección de la carátula
//     si es de los servidores de imágenes de Apple. Con ?src=art descarga esa carátula (solo de esos
//     servidores, solo JPEG/PNG y como mucho 1 MB). Nota: las condiciones de Apple solo permiten usar su
//     arte promocional para promocionar su tienda; el dueño de Fiora decidió usarlo para uso personal.
//   · CORS solo para los orígenes autorizados de Fiora.
//   · Exige sesión de Supabase: el token del usuario se reenvía solo a la base de datos del propio
//     proyecto (RPC itunes_take), que comprueba la sesión y lleva el límite de peticiones. A Apple no
//     le llega ninguna cabecera de la petición original (ni credenciales de nada).
//   · Caché en memoria y deduplicación de consultas iguales en curso.
//   · Con ?src=lookup&id=<collectionId>, la lista de canciones de un disco (una consulta para todo el
//     disco en vez de una por canción, para corregir títulos).
//   · También, con ?src=mb, búsquedas en MusicBrainz para cuando el navegador recibe 503: MusicBrainz
//     pide que cada app se identifique con su User-Agent (un navegador no puede) y limita por IP. Solo
//     búsquedas de «recording» y «release-group», una por segundo, y solo los campos que usa Fiora.

export type Env = { supabaseUrl: string; publicKey: string; allowedOrigins: string[] };
export type Deps = { fetch: typeof fetch; now?: () => number };

const APPLE_SEARCH = 'https://itunes.apple.com/search';
const APPLE_LOOKUP = 'https://itunes.apple.com/lookup';
const LOOKUP_LIMIT = 200;               // canciones de un disco (?src=lookup)
const PARAMS = new Set(['term', 'entity', 'country', 'limit']);
const ENTITIES = new Set(['song', 'album']);
const MAX_TERM = 120;
const MAX_LIMIT = 15;
const MAX_BYTES = 512 * 1024;           // una respuesta de 15 resultados ocupa unos 15 KB
const UPSTREAM_WAIT = 8000;
const RPC_WAIT = 5000;
const CACHE_TTL = 24 * 3600 * 1000;
const CACHE_MAX = 500;
const APPLE_COOLDOWN = 60 * 1000;       // si Apple limita (403/429), se le deja descansar
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const JWT = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

export type Query = { term: string; entity: string; country: string; limit: number };
export type Item = {
  wrapperType: 'track' | 'collection'; trackId?: number; collectionId?: number; artistId?: number;
  trackName?: string; artistName?: string; collectionName?: string; collectionArtistName?: string;
  primaryGenreName?: string; releaseDate?: string; trackNumber?: number; trackCount?: number; discNumber?: number;
  artworkUrl100?: string;
};
// Carátulas: solo de los servidores de imágenes de Apple, con esta forma de dirección.
const ART = /^https:\/\/is[1-5]-ssl\.mzstatic\.com\/image\/thumb\/[A-Za-z0-9._~%\/+=-]{1,400}\/(\d{2,4})x(\d{2,4})(bb)?\.(jpg|png)$/;
const ART_MAX = 1024 * 1024;
/** Dirección de carátula válida, o undefined. */
export const artUrl = (v: unknown) => (typeof v === 'string' && v.length <= 600 && ART.test(v) && !v.includes('..') ? v : undefined);
/** La misma carátula a 600 px (Apple pone el tamaño en la dirección). */
export const art600 = (u: string) => u.replace(/\/\d{2,4}x\d{2,4}(bb)?\.(jpg|png)$/, '/600x600bb.jpg');

class HttpError extends Error {
  status: number; retry: number; code: string;
  constructor(status: number, message: string, retry = 0, code = '') { super(message); this.status = status; this.retry = retry; this.code = code; }
}
// La clave pública que el navegador ya envía (la misma que está en el código de Fiora).
const PUBLISHABLE = /^sb_publishable_[A-Za-z0-9_-]{10,100}$/;

/** Valida los parámetros. Cualquier parámetro desconocido (p. ej. «callback») se rechaza. */
export function parseQuery(url: URL): Query {
  for (const k of url.searchParams.keys()) if (!PARAMS.has(k)) throw new HttpError(400, `Parámetro no permitido: ${k.slice(0, 30)}`);
  for (const k of PARAMS) if (url.searchParams.getAll(k).length > 1) throw new HttpError(400, `Parámetro repetido: ${k}`);
  const term = String(url.searchParams.get('term') || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!term || term.length > MAX_TERM || CONTROL.test(term)) throw new HttpError(400, 'Búsqueda vacía, demasiado larga o con caracteres no válidos');
  const entity = String(url.searchParams.get('entity') || '');
  if (!ENTITIES.has(entity)) throw new HttpError(400, 'entity debe ser song o album');
  const country = String(url.searchParams.get('country') || 'us').toLowerCase();
  if (!/^[a-z]{2}$/.test(country)) throw new HttpError(400, 'country debe ser un código de dos letras');
  const rawLimit = url.searchParams.get('limit');
  const limit = rawLimit === null ? MAX_LIMIT : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw new HttpError(400, `limit debe estar entre 1 y ${MAX_LIMIT}`);
  return { term, entity, country, limit };
}

const text = (v: unknown, max = 300): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();
  return s && s.length <= max ? s : undefined;
};
const id = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : undefined);
const small = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 999 ? v : undefined);
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z)?$/.test(v) ? v : undefined);

/** Se queda solo con canciones y discos, y solo con los campos que Fiora usa, comprobados. */
export function sanitize(data: unknown, limit = MAX_LIMIT): Item[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(502, 'Apple devolvió una respuesta inesperada');
  const results = (data as { results?: unknown }).results;
  if (!Array.isArray(results)) throw new HttpError(502, 'Apple devolvió una respuesta inesperada');
  const out: Item[] = [];
  for (const r of results.slice(0, limit)) {
    if (!r || typeof r !== 'object') continue;
    const x = r as Record<string, unknown>;
    const wrapperType = x.wrapperType === 'track' && x.kind === 'song' ? 'track' : x.wrapperType === 'collection' ? 'collection' : null;
    if (!wrapperType) continue;
    const item: Item = {
      wrapperType, trackId: id(x.trackId), collectionId: id(x.collectionId), artistId: id(x.artistId),
      trackName: text(x.trackName), artistName: text(x.artistName), collectionName: text(x.collectionName),
      collectionArtistName: text(x.collectionArtistName), primaryGenreName: text(x.primaryGenreName, 80),
      releaseDate: date(x.releaseDate), trackNumber: small(x.trackNumber), trackCount: small(x.trackCount), discNumber: small(x.discNumber),
      artworkUrl100: artUrl(x.artworkUrl100),
    };
    if (!item.artistName || !(item.trackName || item.collectionName)) continue;
    for (const k of Object.keys(item) as (keyof Item)[]) if (item[k] === undefined) delete item[k];
    out.push(item);
  }
  return out;
}

// --- MusicBrainz -----------------------------------------------------------
const MB_SEARCH = 'https://musicbrainz.org/ws/2/';
const MB_TYPES = new Set(['recording', 'release-group']);
const MB_PARAMS = new Set(['src', 'type', 'query', 'limit']);
const MB_AGENT = 'Fiora/1.0 ( https://github.com/CodingChilling/fiora )';
const MB_GAP = 1100;                    // MusicBrainz: como mucho una consulta por segundo
const MB_MAX_WAIT = 8000;
const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type MbQuery = { type: string; query: string; limit: number };

export function parseMb(url: URL): MbQuery {
  for (const k of url.searchParams.keys()) if (!MB_PARAMS.has(k)) throw new HttpError(400, `Parámetro no permitido: ${k.slice(0, 30)}`);
  for (const k of MB_PARAMS) if (url.searchParams.getAll(k).length > 1) throw new HttpError(400, `Parámetro repetido: ${k}`);
  const type = String(url.searchParams.get('type') || '');
  if (!MB_TYPES.has(type)) throw new HttpError(400, 'type debe ser recording o release-group');
  const query = String(url.searchParams.get('query') || '').normalize('NFC').trim();
  if (!query || query.length > 300 || CONTROL.test(query)) throw new HttpError(400, 'Búsqueda vacía, demasiado larga o con caracteres no válidos');
  const rawLimit = url.searchParams.get('limit');
  const limit = rawLimit === null ? 8 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 25) throw new HttpError(400, 'limit debe estar entre 1 y 25');
  return { type, query, limit };
}

const mbType = (v: unknown) => (typeof v === 'string' && v.length <= 40 ? v : undefined);
const mbCredit = (v: unknown) => (Array.isArray(v) ? v.slice(0, 10).map(c => {
  const x = (c || {}) as Record<string, unknown>, a = (x.artist || {}) as Record<string, unknown>;
  return { name: text(x.name), artist: { name: text(a.name) } };
}).filter(c => c.name || c.artist.name) : []);
type MbGroup = { id?: string; title?: string; 'primary-type'?: string; 'secondary-types': string[] };
const mbGroup = (v: unknown): MbGroup => {
  const g = (v || {}) as Record<string, unknown>;
  const out: MbGroup = { 'secondary-types': Array.isArray(g['secondary-types']) ? g['secondary-types'].slice(0, 6).map(mbType).filter((x): x is string => !!x) : [] };
  if (typeof g.id === 'string' && MBID.test(g.id)) out.id = g.id;
  const title = text(g.title), type = mbType(g['primary-type']);
  if (title) out.title = title;
  if (type) out['primary-type'] = type;
  return out;
};
const score = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 100 ? v : undefined);
const mbDate = (v: unknown) => (typeof v === 'string' && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v) ? v : undefined);

/** Solo los campos que usa Fiora, comprobados. */
export function sanitizeMb(type: string, data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(502, 'MusicBrainz devolvió una respuesta inesperada');
  const d = data as Record<string, unknown>;
  if (type === 'release-group') {
    const list = Array.isArray(d['release-groups']) ? d['release-groups'] : [];
    return { 'release-groups': list.slice(0, 25).map(g => ({ ...mbGroup(g), score: score((g as Record<string, unknown>)?.score), 'artist-credit': mbCredit((g as Record<string, unknown>)?.['artist-credit']) })).filter(g => g.id && g.title) };
  }
  const list = Array.isArray(d.recordings) ? d.recordings : [];
  return {
    recordings: list.slice(0, 25).map(r => {
      const x = (r || {}) as Record<string, unknown>;
      return {
        title: text(x.title), score: score(x.score), 'artist-credit': mbCredit(x['artist-credit']),
        releases: (Array.isArray(x.releases) ? x.releases : []).slice(0, 25).map(rel => {
          const y = (rel || {}) as Record<string, unknown>;
          return { title: text(y.title), date: mbDate(y.date), 'artist-credit': mbCredit(y['artist-credit']), 'release-group': mbGroup(y['release-group']) };
        }),
      };
    }).filter(r => r.title),
  };
}

/** Lee el cuerpo con un tamaño máximo (una respuesta enorme no es de Apple o no la queremos). */
async function readCapped(r: Response, max: number): Promise<string> {
  const reader = r.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); throw new HttpError(502, 'Respuesta de Apple demasiado grande'); }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), ms);
  try { return await fn(ac.signal); } finally { clearTimeout(timer); }
}

export function createHandler(env: Env, deps: Deps) {
  const now = deps.now || (() => Date.now());
  const allowed = new Set(env.allowedOrigins);
  const cache = new Map<string, { at: number; items: Item[] }>();
  const inflight = new Map<string, Promise<Item[]>>();
  let appleRestUntil = 0, mbNext = 0, mbRestUntil = 0;
  const mbCache = new Map<string, { at: number; body: unknown }>();
  const mbInflight = new Map<string, Promise<unknown>>();
  const stats = { upstream: 0, cacheHits: 0, deduped: 0, mb: 0, art: 0 };
  const artCache = new Map<string, { at: number; type: string; bytes: Uint8Array }>();
  const artInflight = new Map<string, Promise<{ type: string; bytes: Uint8Array }>>();
  const ART_CACHE_MAX = 60;   // imágenes en memoria (unos 6 MB como mucho)

  const cors = (origin: string): Record<string, string> => ({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin' });
  const json = (status: number, body: unknown, origin: string | null, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
        ...(origin ? cors(origin) : {}), ...extra,
      },
    });

  /**
   * Pide a la base de datos del proyecto, con el token del usuario, permiso para una petición.
   * Clave pública: la configurada en la función y, si falla o no hay, la que envía el navegador
   * (en los proyectos con claves nuevas, la antigua «anon» puede no existir).
   */
  async function take(jwt: string, upstream: boolean, clientKey: string) {
    const keys = [...new Set([env.publicKey, PUBLISHABLE.test(clientKey) ? clientKey : ''].filter(Boolean))];
    if (!keys.length) throw new HttpError(500, 'La función no tiene la clave pública del proyecto: añade el secreto FIORA_PUBLIC_KEY', 0, 'key');
    let r: Response | null = null, detail = '';
    for (const key of keys) {
      try {
        r = await withTimeout(RPC_WAIT, signal => deps.fetch(`${env.supabaseUrl}/rest/v1/rpc/itunes_take`, {
          method: 'POST', signal, redirect: 'error',
          headers: { apikey: key, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_upstream: upstream }),
        }));
      } catch { throw new HttpError(503, 'La función no pudo contactar con la base de datos del proyecto', 10, 'db'); }
      if (r.status !== 401) break;
      detail = String(((await r.clone().json().catch(() => null)) as { message?: string } | null)?.message || '');
      if (/jwt|token|expired|signature/i.test(detail)) break;      // el problema es la sesión, no la clave
    }
    if (!r) throw new HttpError(503, 'La función no pudo contactar con la base de datos del proyecto', 10, 'db');
    if (r.status === 401 || r.status === 403) {
      if (/jwt|token|expired|signature/i.test(detail) || r.status === 403) throw new HttpError(401, 'Tu sesión no es válida o ha caducado: vuelve a iniciar sesión en Fiora', 0, 'session');
      throw new HttpError(500, `La base de datos no acepta la clave pública de la función (${detail.slice(0, 80) || 401}): añade el secreto FIORA_PUBLIC_KEY con tu clave sb_publishable_…`, 0, 'key');
    }
    if (r.status === 404) throw new HttpError(500, 'Falta el SQL del límite (función itunes_take) en la base de datos', 0, 'sql');
    if (!r.ok) throw new HttpError(503, `La base de datos respondió ${r.status} al comprobar el límite`, 10, 'db');
    const v = await r.json().catch(() => null) as { ok?: boolean; reason?: string; retry?: number } | null;
    if (v?.ok === true) return;
    if (v?.reason === 'auth') throw new HttpError(401, 'Inicia sesión en Fiora para usar la búsqueda de Apple', 0, 'session');
    const retry = Math.max(1, Math.min(86400, Number(v?.retry) || 60));
    throw new HttpError(429, v?.reason === 'global' ? 'Apple admite pocas consultas por minuto: espera un momento' : 'Has hecho demasiadas búsquedas seguidas: espera un momento', retry, 'limit');
  }

  async function askApple(q: Query): Promise<Item[]> {
    return askAppleUrl(`${APPLE_SEARCH}?${new URLSearchParams({ term: q.term, media: 'music', entity: q.entity, country: q.country, limit: String(q.limit) })}`, q.limit);
  }
  async function askAppleUrl(url: string, limit: number): Promise<Item[]> {
    stats.upstream++;
    let r: Response;
    try {
      // Petición nueva: ninguna cabecera, cookie ni credencial de la petición original llega a Apple.
      r = await withTimeout(UPSTREAM_WAIT, signal => deps.fetch(url, { method: 'GET', headers: { Accept: 'application/json' }, redirect: 'error', credentials: 'omit', signal }));
    } catch { throw new HttpError(504, 'Apple no ha respondido a tiempo (o no deja conectar desde el servidor de Supabase)', 30, 'apple'); }
    if (r.status === 403 || r.status === 429) {
      appleRestUntil = now() + APPLE_COOLDOWN;
      throw new HttpError(503, `Apple rechaza las consultas desde el servidor (${r.status})`, APPLE_COOLDOWN / 1000, 'apple');
    }
    if (!r.ok) throw new HttpError(502, `Apple respondió ${r.status}`, 30, 'apple');
    const body = (await readCapped(r, MAX_BYTES)).trim();
    // Solo JSON: nada envuelto en una función (JSONP) ni otro contenido.
    if (!body.startsWith('{')) throw new HttpError(502, 'Apple no devolvió JSON');
    let data: unknown;
    try { data = JSON.parse(body); } catch { throw new HttpError(502, 'Apple no devolvió JSON válido'); }
    return sanitize(data, limit);
  }

  /** Lista de canciones de un disco de Apple (por su identificador numérico). */
  async function handleLookup(url: URL, jwt: string, clientKey: string, origin: string): Promise<Response> {
    for (const k of url.searchParams.keys()) if (k !== 'src' && k !== 'id' && k !== 'country') throw new HttpError(400, `Parámetro no permitido: ${k.slice(0, 30)}`);
    if (url.searchParams.getAll('id').length !== 1 || url.searchParams.getAll('country').length > 1) throw new HttpError(400, 'Parámetro repetido o ausente: id');
    const id = String(url.searchParams.get('id') || '');
    if (!/^[1-9]\d{0,11}$/.test(id)) throw new HttpError(400, 'id debe ser el número de un disco de Apple', 0, 'lookup');
    const country = String(url.searchParams.get('country') || 'us').toLowerCase();
    if (!/^[a-z]{2}$/.test(country)) throw new HttpError(400, 'country debe ser un código de dos letras');
    const key = `lookup|${country}|${id}`;
    const hit = cache.get(key);
    const fresh = hit && now() - hit.at < CACHE_TTL ? hit : null;
    const shared = inflight.get(key);
    let items: Item[];
    if (fresh || shared) {
      await take(jwt, false, clientKey);
      if (fresh) { stats.cacheHits++; items = fresh.items; }
      else { stats.deduped++; items = await (shared as Promise<Item[]>); }
    } else {
      const p = (async () => {
        await take(jwt, true, clientKey);
        if (now() < appleRestUntil) throw new HttpError(503, 'Apple está limitando las consultas', Math.ceil((appleRestUntil - now()) / 1000), 'apple');
        const got = await askAppleUrl(`${APPLE_LOOKUP}?${new URLSearchParams({ id, entity: 'song', country, limit: String(LOOKUP_LIMIT) })}`, LOOKUP_LIMIT + 1);
        cache.set(key, { at: now(), items: got });
        while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
        return got;
      })();
      inflight.set(key, p);
      try { items = await p; } finally { if (inflight.get(key) === p) inflight.delete(key); }
    }
    return json(200, { results: items }, origin, { 'Cache-Control': 'private, max-age=3600' });
  }

  /** Una búsqueda en MusicBrainz, a su ritmo (una por segundo) y con su User-Agent. */
  async function askMb(q: MbQuery): Promise<unknown> {
    const t = now();
    if (t < mbRestUntil) throw new HttpError(503, 'MusicBrainz también limita al servidor: inténtalo dentro de un rato', Math.ceil((mbRestUntil - t) / 1000), 'mb');
    const at = Math.max(t, mbNext);
    if (at - t > MB_MAX_WAIT) throw new HttpError(503, 'Demasiadas búsquedas en MusicBrainz a la vez: espera un momento', Math.ceil((at - t) / 1000), 'mb');
    mbNext = at + MB_GAP;
    if (at > t) await new Promise(r => setTimeout(r, at - t));
    stats.mb++;
    const url = `${MB_SEARCH}${q.type}/?${new URLSearchParams({ query: q.query, fmt: 'json', limit: String(q.limit) })}`;
    let r: Response;
    try {
      r = await withTimeout(UPSTREAM_WAIT, signal => deps.fetch(url, { method: 'GET', headers: { Accept: 'application/json', 'User-Agent': MB_AGENT }, redirect: 'error', credentials: 'omit', signal }));
    } catch { throw new HttpError(504, 'MusicBrainz no ha respondido a tiempo', 10, 'mb'); }
    if (r.status === 503 || r.status === 429) { mbRestUntil = now() + 5000; throw new HttpError(503, 'MusicBrainz también limita al servidor: inténtalo dentro de un rato', 5, 'mb'); }
    if (!r.ok) throw new HttpError(502, `MusicBrainz respondió ${r.status}`, 10, 'mb');
    const body = (await readCapped(r, MAX_BYTES)).trim();
    if (!body.startsWith('{')) throw new HttpError(502, 'MusicBrainz no devolvió JSON', 10, 'mb');
    let data: unknown;
    try { data = JSON.parse(body); } catch { throw new HttpError(502, 'MusicBrainz no devolvió JSON válido', 10, 'mb'); }
    return sanitizeMb(q.type, data);
  }

  async function handleMb(url: URL, jwt: string, clientKey: string, origin: string): Promise<Response> {
    const q = parseMb(url);
    // Cuenta contra el límite de la persona (no contra el de Apple).
    await take(jwt, false, clientKey);
    const key = `${q.type}|${q.limit}|${q.query.toLowerCase()}`;
    const hit = mbCache.get(key);
    let body: unknown;
    if (hit && now() - hit.at < CACHE_TTL) { stats.cacheHits++; body = hit.body; }
    else {
      let p = mbInflight.get(key);
      if (p) stats.deduped++;
      else {
        p = askMb(q).then(b => { mbCache.set(key, { at: now(), body: b }); while (mbCache.size > CACHE_MAX) mbCache.delete(mbCache.keys().next().value as string); return b; });
        mbInflight.set(key, p);
        p.finally(() => mbInflight.delete(key)).catch(() => {});
      }
      body = await p;
    }
    return json(200, body, origin, { 'Cache-Control': 'private, max-age=3600' });
  }

  /** Descarga una carátula de Apple (ya validada) y comprueba que es una imagen JPEG o PNG pequeña. */
  async function askArt(url: string): Promise<{ type: string; bytes: Uint8Array }> {
    if (now() < appleRestUntil) throw new HttpError(503, 'Apple está limitando las consultas', Math.ceil((appleRestUntil - now()) / 1000), 'apple');
    stats.art++;
    let r: Response;
    try {
      r = await withTimeout(UPSTREAM_WAIT, signal => deps.fetch(url, { method: 'GET', headers: { Accept: 'image/jpeg, image/png' }, redirect: 'error', credentials: 'omit', signal }));
    } catch { throw new HttpError(504, 'Apple no ha respondido a tiempo con la carátula', 30, 'apple'); }
    if (r.status === 403 || r.status === 429) { appleRestUntil = now() + APPLE_COOLDOWN; throw new HttpError(503, `Apple rechaza la descarga de carátulas (${r.status})`, APPLE_COOLDOWN / 1000, 'apple'); }
    if (r.status === 404) throw new HttpError(404, 'Apple no tiene esa carátula', 0, 'art');
    if (!r.ok) throw new HttpError(502, `Apple respondió ${r.status} con la carátula`, 30, 'apple');
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (type !== 'image/jpeg' && type !== 'image/png') { await r.body?.cancel().catch(() => {}); throw new HttpError(502, 'Apple no devolvió una imagen', 30, 'apple'); }
    const reader = r.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > ART_MAX) { await reader.cancel().catch(() => {}); throw new HttpError(502, 'Carátula demasiado grande', 0, 'art'); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
    // Comprueba la firma del archivo, no solo lo que dice la cabecera.
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    if (size < 100 || !(jpeg || png)) throw new HttpError(502, 'Apple no devolvió una imagen válida', 30, 'apple');
    return { type: jpeg ? 'image/jpeg' : 'image/png', bytes };
  }

  async function handleArt(url: URL, jwt: string, clientKey: string, origin: string): Promise<Response> {
    for (const k of url.searchParams.keys()) if (k !== 'src' && k !== 'url') throw new HttpError(400, `Parámetro no permitido: ${k.slice(0, 30)}`);
    if (url.searchParams.getAll('url').length !== 1) throw new HttpError(400, 'Falta la dirección de la carátula');
    const raw = artUrl(url.searchParams.get('url'));
    if (!raw) throw new HttpError(400, 'Solo se admiten carátulas de los servidores de imágenes de Apple', 0, 'art');
    const target = art600(raw);
    // Cuenta en el límite de la persona (no en el cupo de búsquedas a Apple).
    await take(jwt, false, clientKey);
    const hit = artCache.get(target);
    let img: { type: string; bytes: Uint8Array };
    if (hit && now() - hit.at < CACHE_TTL) { stats.cacheHits++; img = hit; }
    else {
      let p = artInflight.get(target);
      if (p) stats.deduped++;
      else {
        p = askArt(target).then(v => { artCache.set(target, { at: now(), ...v }); while (artCache.size > ART_CACHE_MAX) artCache.delete(artCache.keys().next().value as string); return v; });
        artInflight.set(target, p);
        p.finally(() => artInflight.delete(target)).catch(() => {});
      }
      img = await p;
    }
    return new Response(img.bytes, {
      status: 200,
      headers: { 'Content-Type': img.type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400', 'Content-Security-Policy': "default-src 'none'", ...cors(origin) },
    });
  }

  async function handle(req: Request): Promise<Response> {
    const origin = req.headers.get('Origin');
    if (!origin || !allowed.has(origin)) return json(403, { error: 'Origen no autorizado' }, null);
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...cors(origin), 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info', 'Access-Control-Max-Age': '86400' },
      });
    }
    if (req.method !== 'GET') return json(405, { error: 'Método no permitido' }, origin, { Allow: 'GET, OPTIONS' });
    try {
      const url = new URL(req.url);
      const m = JWT.exec(req.headers.get('Authorization') || '');
      if (url.searchParams.get('src') === 'lookup') {
        if (!m) throw new HttpError(401, 'Inicia sesión en Fiora para usar la búsqueda de Apple', 0, 'session');
        return await handleLookup(url, m[1], req.headers.get('apikey') || '', origin);
      }
      if (url.searchParams.get('src') === 'art') {
        if (!m) throw new HttpError(401, 'Inicia sesión en Fiora para usar las carátulas de Apple', 0, 'session');
        return await handleArt(url, m[1], req.headers.get('apikey') || '', origin);
      }
      if (url.searchParams.get('src') === 'mb') {
        if (!m) throw new HttpError(401, 'Inicia sesión en Fiora para usar este servicio', 0, 'session');
        return await handleMb(url, m[1], req.headers.get('apikey') || '', origin);
      }
      const q = parseQuery(url);
      if (!m) throw new HttpError(401, 'Inicia sesión en Fiora para usar la búsqueda de Apple', 0, 'session');
      const clientKey = req.headers.get('apikey') || '';
      const key = `${q.entity}|${q.country}|${q.limit}|${q.term.toLowerCase()}`;
      const hit = cache.get(key);
      const fresh = hit && now() - hit.at < CACHE_TTL ? hit : null;
      if (hit && !fresh) cache.delete(key);
      const shared = inflight.get(key);
      // La consulta a Apple se registra como «en curso» antes de esperar a nada: así las iguales que
      // lleguen a la vez la comparten en lugar de lanzar otra.
      const lead = async (): Promise<Item[]> => {
        const p = (async () => {
          await take(m[1], true, clientKey);
          if (now() < appleRestUntil) throw new HttpError(503, 'Apple está limitando las consultas', Math.ceil((appleRestUntil - now()) / 1000));
          const got = await askApple(q);
          cache.set(key, { at: now(), items: got });
          while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
          return got;
        })();
        inflight.set(key, p);
        try { return await p; } finally { if (inflight.get(key) === p) inflight.delete(key); }
      };
      let items: Item[];
      if (fresh || shared) {
        // Lo que ya está en caché o en curso no cuenta contra el límite de Apple (sí contra el del usuario).
        await take(m[1], false, clientKey);
        if (fresh) { stats.cacheHits++; items = fresh.items; }
        else {
          stats.deduped++;
          // Si la consulta compartida falló por la sesión o el límite de otra persona, se hace la propia.
          items = await (shared as Promise<Item[]>).catch(e => (e instanceof HttpError && (e.status === 401 || e.status === 429) ? lead() : Promise.reject(e)));
        }
      } else items = await lead();
      return json(200, { results: items }, origin, { 'Cache-Control': 'private, max-age=3600' });
    } catch (e) {
      const err = e instanceof HttpError ? e : new HttpError(500, 'Error interno');
      return json(err.status, { error: err.message, code: err.code || undefined }, origin, err.retry ? { 'Retry-After': String(err.retry), 'Access-Control-Expose-Headers': 'Retry-After' } : {});
    }
  }
  return Object.assign(handle, { stats });
}
