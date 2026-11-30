// Buckets compatibles con S3 (Backblaze B2, Cloudflare R2, Wasabi, MinIO…), como segunda opción
// junto a Oracle. El bucket se conecta con una clave (id + secreto) y cada petición se firma aquí
// mismo con AWS Signature V4 en forma de URL prefirmada: así el reproductor, las descargas y la
// lectura de etiquetas usan una URL normal, igual que con Oracle.
//
// Un bucket S3 es «tuyo» si su clave puede escribir (se comprueba al conectarlo). Si es una clave
// de solo lectura (la que alguien te ha dado para compartir su música), solo se escucha y descarga.
//
// Accesos de lectura en Backblaze B2: con la clave maestra de la cuenta (que se guarda solo en el
// dispositivo) se crean, listan y revocan claves de solo lectura para ese bucket, una por persona y
// con caducidad. Se entregan como un «enlace» (s3+https://…) que se pega donde la URL de Oracle.

// ------------------------------------------------------------ SHA-256 y HMAC (síncronos)
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
const te = new TextEncoder();
const bytes = x => (typeof x === 'string' ? te.encode(x) : x);
export function sha256(data) {
  const m = bytes(data), l = m.length, n = ((l + 9 + 63) >> 6) << 6, b = new Uint8Array(n);
  b.set(m); b[l] = 0x80;
  const dv = new DataView(b.buffer);
  dv.setUint32(n - 4, (l * 8) >>> 0); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
  const r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += bb; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer);
  h.forEach((v, i) => ov.setUint32(i * 4, v));
  return out;
}
export function hmac(key, msg) {
  let k = bytes(key);
  if (k.length > 64) k = sha256(k);
  const ipad = new Uint8Array(64 + bytes(msg).length), opad = new Uint8Array(96);
  for (let i = 0; i < 64; i++) { ipad[i] = (k[i] || 0) ^ 0x36; opad[i] = (k[i] || 0) ^ 0x5c; }
  ipad.set(bytes(msg), 64);
  opad.set(sha256(ipad), 64);
  return sha256(opad);
}
export const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

// ------------------------------------------------------------ firma (URL prefirmada, SigV4)
/** Codificación de AWS: como encodeURIComponent pero también !'()*. */
const uri = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
/** Región a partir del punto de acceso: s3.<región>.backblazeb2.com, s3.<región>.amazonaws.com…; R2 usa «auto». */
export function regionOf(endpoint) {
  const h = new URL(endpoint).hostname;
  if (/\.r2\.cloudflarestorage\.com$/.test(h)) return 'auto';
  return (/^s3[.-]([a-z0-9-]+)\.(?:backblazeb2|amazonaws|wasabisys|idrivee2-\d+)\.com/.exec(h) || [])[1] || 'us-east-1';
}
/**
 * URL prefirmada para una operación sobre el bucket `b` ({endpoint, bucket, region, keyId, secret}).
 * `key`: nombre del objeto ('' para el propio bucket). `query`: parámetros extra (p. ej. listar).
 */
export function presign(b, method, key = '', query = {}, { expires = 86400, now = new Date() } = {}) {
  const ep = new URL(b.endpoint);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''), day = amzDate.slice(0, 8);
  const region = b.region || regionOf(b.endpoint);
  const scope = `${day}/${region}/s3/aws4_request`;
  const path = `${ep.pathname.replace(/\/$/, '')}/${uri(b.bucket)}/${key ? key.split('/').map(uri).join('/') : ''}`;
  const q = { ...query, 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${b.keyId}/${scope}`, 'X-Amz-Date': amzDate, 'X-Amz-Expires': String(expires), 'X-Amz-SignedHeaders': 'host' };
  const qs = Object.keys(q).sort().map(k => `${uri(k)}=${uri(q[k])}`).join('&');
  const canonical = [method, path, qs, `host:${ep.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, hex(sha256(canonical))].join('\n');
  let k = hmac('AWS4' + b.secret, day);
  for (const part of [region, 's3', 'aws4_request']) k = hmac(k, part);
  return `${ep.origin}${path}?${qs}&X-Amz-Signature=${hex(hmac(k, toSign))}`;
}
export const objectUrl = (b, name, method = 'GET') => presign(b, method, name);

// ------------------------------------------------------------ operaciones
const errorCode = async r => (/<Code>([^<]+)<\/Code>/.exec(await r.text().catch(() => '')) || [])[1] || '';
const errorOf = async (r, what, code = null) => {
  code ??= await errorCode(r);
  if (r.status === 403 && /SignatureDoesNotMatch|InvalidAccessKeyId|AccessDenied/.test(code || 'AccessDenied'))
    return new Error(`La nube no aceptó la clave al ${what} (${code || 403}). Revisa el id y el secreto de la clave, el nombre del bucket y la hora del dispositivo.`);
  return new Error(`La nube respondió ${r.status}${code ? ` ${code}` : ''} al ${what}`);
};
/** Lista los objetos: [{name, size, etag, timeModified}] (mismo formato que Oracle). */
export async function list(b) {
  const out = [];
  let token = '';
  do {
    let r;
    try { r = await fetch(presign(b, 'GET', '', { 'list-type': '2', 'max-keys': '1000', ...(token ? { 'continuation-token': token } : {}) }), { cache: 'no-store' }); }
    catch (e) { throw new Error(`No se pudo contactar con «${b.name || b.bucket}». Si es la primera vez, revisa que el bucket tenga la regla CORS que explica la Ayuda (${e.message})`); }
    if (!r.ok) throw await errorOf(r, 'listar el bucket');
    const xml = new DOMParser().parseFromString(await r.text(), 'application/xml');
    const tag = (el, n) => el.getElementsByTagName(n)[0]?.textContent || '';
    for (const c of xml.getElementsByTagName('Contents')) {
      out.push({ name: tag(c, 'Key'), size: +tag(c, 'Size') || 0, etag: tag(c, 'ETag').replace(/"/g, ''), timeModified: tag(c, 'LastModified') });
    }
    token = tag(xml, 'IsTruncated') === 'true' ? tag(xml, 'NextContinuationToken') : '';
  } while (token);
  return out;
}
export async function put(b, name, body, type = 'application/octet-stream') {
  const r = await fetch(presign(b, 'PUT', name), { method: 'PUT', body, headers: { 'Content-Type': type } });
  if (!r.ok) throw await errorOf(r, 'subir el archivo');
  return r;
}
export async function del(b, name, etag = '') {
  const r = await fetch(presign(b, 'DELETE', name), { method: 'DELETE', ...(etag ? { headers: { 'If-Match': etag } } : {}) });
  if (!r.ok && r.status !== 404) throw await errorOf(r, 'borrar el archivo');
}
/** Una comprobación solo da false si S3 ha denegado expresamente la operación. */
async function probeAccess(b, method, name, body) {
  const what = method === 'PUT' ? 'comprobar escritura' : 'comprobar borrado';
  let r;
  try { r = await fetch(presign(b, method, name), { method, body, cache: 'no-store' }); }
  catch { throw new Error(`No se pudo ${what} en el bucket. Revisa la conexión y la regla CORS.`); }
  if (r.ok) return true;
  const code = await errorCode(r);
  if (r.status === 403 && code === 'AccessDenied') return false;
  throw await errorOf(r, what, code);
}

/** Comprueba por separado la escritura y el borrado con un objeto propio de esta comprobación. */
export async function checkAccess(b) {
  const name = `_fiora/acceso-${crypto.randomUUID()}.txt`;
  const write = await probeAccess(b, 'PUT', name, 'Fiora comprueba los permisos de esta clave.');
  let conditionalDelete = false;
  if (write) {
    // Algunos proveedores compatibles con S3 ignoran If-Match. Compruébalo con el objeto de prueba.
    const r = await fetch(presign(b, 'DELETE', name), {
      method: 'DELETE', headers: { 'If-Match': `"${crypto.randomUUID()}"` }, cache: 'no-store',
    }).catch(() => null);
    if (r?.ok) return { write, remove: true, conditionalDelete };
    conditionalDelete = !r || r.status === 429 || r.status >= 500 ? null : r.status === 412;
  }
  try { return { write, remove: await probeAccess(b, 'DELETE', name), conditionalDelete }; }
  catch (e) { if (!write) throw e; return { write, remove: null, conditionalDelete: null }; }
}

/** Solo prepara el enlace si se han denegado ambas operaciones con la clave proporcionada. */
export async function verifyReadOnly(b) {
  const { write, remove } = await checkAccess(b);
  if (write || remove !== false) throw new Error('La clave debe tener únicamente permisos de lectura en el proveedor para preparar el enlace');
}

// ------------------------------------------------------------ conectar
/**
 * Datos de un bucket S3 a partir del formulario o de un enlace «s3+https://ID:SECRETO@punto/bucket?region=…».
 * Devuelve {endpoint, bucket, region, keyId, secret}.
 */
export function parse({ link = '', endpoint = '', bucket = '', keyId = '', secret = '', region = '' }) {
  if (link) {
    let u;
    try { u = new URL(link.trim()); } catch { throw new Error('Ese enlace no es válido'); }
    if (u.protocol !== 's3+https:' && u.protocol !== 's3+http:') throw new Error('Ese enlace no es de una nube S3');
    keyId = decodeURIComponent(u.username); secret = decodeURIComponent(u.password);
    endpoint = `${u.protocol.slice(3)}//${u.host}`; bucket = decodeURIComponent(u.pathname.replace(/^\/|\/$/g, ''));
    region = u.searchParams.get('region') || '';
  }
  endpoint = String(endpoint).trim().replace(/\/+$/, '');
  if (!/^https:\/\//.test(endpoint) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(endpoint)) throw new Error('El punto de acceso (endpoint) debe empezar por https://');
  bucket = String(bucket).trim();
  if (!/^[a-z0-9][a-z0-9.-]{1,62}$/i.test(bucket)) throw new Error('Escribe el nombre exacto del bucket');
  keyId = String(keyId).trim(); secret = String(secret).trim();
  if (!keyId || !secret) throw new Error('Faltan el id de la clave y la clave');
  return { endpoint, bucket, region: String(region).trim() || regionOf(endpoint), keyId, secret };
}
/** El enlace con el que otra persona conecta el bucket (incluye la clave: se trata como una contraseña). */
export const link = (b, keyId = b.keyId, secret = b.secret) => {
  const u = new URL(b.endpoint);
  return `s3+${u.protocol}//${uri(keyId)}:${uri(secret)}@${u.host}/${uri(b.bucket)}?region=${uri(b.region || regionOf(b.endpoint))}`;
};
export const isLink = s => /^s3\+https?:\/\//i.test(String(s || '').trim());
export const isB2 = b => /\.backblazeb2\.com$/.test(new URL(b.endpoint).hostname) || !!b.b2api;

// ------------------------------------------------------------ accesos de lectura (Backblaze B2)
// API nativa de B2 (v2): autorizar con la clave maestra, buscar el bucket y crear, listar o borrar claves.
export const MAX_SHARES = 10;
const PREFIX = 'fiora-lectura-';
const b2Api = b => b.b2api || 'https://api.backblazeb2.com';
async function b2(b, master, call, body) {
  let auth;
  try {
    const r = await fetch(`${b2Api(b)}/b2api/v2/b2_authorize_account`, { headers: { Authorization: 'Basic ' + btoa(`${master.keyId}:${master.secret}`) } });
    if (!r.ok) throw new Error(r.status === 401 ? 'Backblaze no aceptó la clave maestra (revisa el id y la clave)' : `Backblaze respondió ${r.status} al autorizar`);
    auth = await r.json();
  } catch (e) { if (e instanceof TypeError) throw new Error('No se pudo contactar con Backblaze desde el navegador. Crea el acceso a mano (ver «Cómo crearlo a mano»)'); throw e; }
  const post = async (name, json) => {
    const r = await fetch(`${auth.apiUrl}/b2api/v2/${name}`, { method: 'POST', headers: { Authorization: auth.authorizationToken, 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.code === 'unauthorized' ? 'La clave maestra no tiene permiso para gestionar claves (writeKeys)' : `Backblaze respondió ${r.status}${j.message ? `: ${j.message}` : ''}`);
    return j;
  };
  const { buckets = [] } = await post('b2_list_buckets', { accountId: auth.accountId, bucketName: b.bucket });
  const bucketId = buckets[0]?.bucketId;
  if (!bucketId) throw new Error(`La clave maestra no ve el bucket «${b.bucket}»`);
  return call(post, auth.accountId, bucketId, body);
}
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'persona';
/** Accesos de lectura creados por Fiora para este bucket: [{id, who, expires, created}]. */
export async function listShares(b, master) {
  return b2(b, master, async (post, accountId, bucketId) => {
    const keys = [];
    let start = null;
    do {
      const j = await post('b2_list_keys', { accountId, maxKeyCount: 1000, ...(start ? { startApplicationKeyId: start } : {}) });
      keys.push(...(j.keys || []));
      start = j.nextApplicationKeyId || null;
    } while (start);
    return keys.filter(k => k.keyName?.startsWith(PREFIX) && k.bucketId === bucketId)
      .map(k => ({ id: k.applicationKeyId, who: k.keyName.slice(PREFIX.length).replace(/-/g, ' '), expires: k.expirationTimestamp || Infinity, readOnly: !(k.capabilities || []).some(c => /write|delete/i.test(c)) }))
      .sort((x, y) => (y.expires > Date.now()) - (x.expires > Date.now()) || x.who.localeCompare(y.who));
  });
}
/** Crea una clave de solo lectura para este bucket que caduca en `days` días. Devuelve el enlace para dársela a esa persona. */
export async function createShare(b, master, who, days) {
  who = String(who || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!who) throw new Error('Escribe para quién es el acceso');
  days = Math.min(365, Math.max(1, Math.round(+days) || 30));
  const live = (await listShares(b, master)).filter(s => s.expires > Date.now());
  if (live.length >= MAX_SHARES) throw new Error(`Ya hay ${MAX_SHARES} accesos vigentes: revoca alguno antes de crear otro`);
  return b2(b, master, async (post, accountId, bucketId) => {
    const k = await post('b2_create_key', { accountId, bucketId, keyName: PREFIX + slug(who), validDurationInSeconds: days * 86400, capabilities: ['listBuckets', 'listFiles', 'readFiles'] });
    if ((k.capabilities || []).some(c => /write|delete/i.test(c))) throw new Error('Backblaze no creó la clave como de solo lectura');
    return link(b, k.applicationKeyId, k.applicationKey);
  });
}
/** Revoca un acceso: la clave deja de funcionar al momento. */
export async function revokeShare(b, master, id) {
  return b2(b, master, async post => { await post('b2_delete_key', { applicationKeyId: id }).catch(e => { if (!/400|404/.test(e.message)) throw e; }); });
}
