// Proxy cerrado de la iTunes Search API para Fiora (lógica sin dependencias de Deno, para probarla).
//
// Qué hace y qué no:
//   · Solo consulta https://itunes.apple.com/search, con parámetros fijos y validados (no es un proxy
//     abierto: no acepta URL, hosts ni parámetros libres, y no sigue redirecciones).
//   · Solo devuelve JSON, y solo campos de texto y números comprobados. No devuelve carátulas ni
//     enlaces: las condiciones de Apple solo permiten usar su arte promocional para promocionar su
//     tienda, así que Fiora usa Apple solo para identificar canciones (título, álbum, año, pista).
//   · CORS solo para los orígenes autorizados de Fiora.
//   · Exige sesión de Supabase: el token del usuario se reenvía solo a la base de datos del propio
//     proyecto (RPC itunes_take), que comprueba la sesión y lleva el límite de peticiones. A Apple no
//     le llega ninguna cabecera de la petición original (ni credenciales de nada).
//   · Caché en memoria y deduplicación de consultas iguales en curso.

export type Env = { supabaseUrl: string; publicKey: string; allowedOrigins: string[] };
export type Deps = { fetch: typeof fetch; now?: () => number };

const APPLE_SEARCH = 'https://itunes.apple.com/search';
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
};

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
    };
    if (!item.artistName || !(item.trackName || item.collectionName)) continue;
    for (const k of Object.keys(item) as (keyof Item)[]) if (item[k] === undefined) delete item[k];
    out.push(item);
  }
  return out;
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
  let appleRestUntil = 0;
  const stats = { upstream: 0, cacheHits: 0, deduped: 0 };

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
    const url = `${APPLE_SEARCH}?${new URLSearchParams({ term: q.term, media: 'music', entity: q.entity, country: q.country, limit: String(q.limit) })}`;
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
    return sanitize(data, q.limit);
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
      const q = parseQuery(new URL(req.url));
      const m = JWT.exec(req.headers.get('Authorization') || '');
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
