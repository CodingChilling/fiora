// Peticiones firmadas a la API de Oracle Cloud Object Storage, hechas desde el navegador.
// Las URL de bucket (PAR) no permiten borrar objetos, así que para borrar de verdad hace falta
// una clave de API del usuario de Oracle. La firma sigue
// https://docs.oracle.com/en-us/iaas/Content/API/Concepts/signingrequests.htm
// (RSA-SHA256 sobre "(request-target)", "host" y "x-date").
// La clave privada se importa como CryptoKey NO exportable y se guarda solo en este dispositivo.
// Puede haber varias claves (una por cuenta de Oracle): cada bucket usa la que tiene permiso sobre él.
import * as db from './db.js';
import { S, saveKV } from './store.js';

const OLD_KEY = 'oci-key';               // versión anterior: una sola clave
const keyName = id => `oci-key:${id}`;

/** Lee el texto de «Configuration file preview» que muestra Oracle al crear la clave de API. */
export function parseConfig(text) {
  const get = k => (String(text || '').match(new RegExp(`^\\s*${k}\\s*=\\s*(\\S+)`, 'mi')) || [])[1] || '';
  const c = { user: get('user'), fingerprint: get('fingerprint').toLowerCase(), tenancy: get('tenancy'), region: get('region') };
  if (!/^ocid1\.user\./.test(c.user)) throw new Error('Falta la línea «user=ocid1.user…» de la configuración');
  if (!/^ocid1\.tenancy\./.test(c.tenancy)) throw new Error('Falta la línea «tenancy=ocid1.tenancy…» de la configuración');
  if (!/^([0-9a-f]{2}:){15}[0-9a-f]{2}$/.test(c.fingerprint)) throw new Error('Falta la línea «fingerprint=xx:xx:…» de la configuración');
  return c;
}

// --- Clave privada (PEM) -----------------------------------------------------
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const derLen = n => (n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]);
const der = (tag, bytes) => new Uint8Array([tag, ...derLen(bytes.length), ...bytes]);
/** Envuelve una clave RSA en formato PKCS#1 («BEGIN RSA PRIVATE KEY») en PKCS#8, que es lo que entiende WebCrypto. */
function pkcs1to8(pkcs1) {
  const algo = new Uint8Array([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  return der(0x30, [0x02, 0x01, 0x00, ...algo, ...der(0x04, pkcs1)]);
}
export async function importPem(pem) {
  pem = String(pem || '');
  if (/ENCRYPTED/.test(pem)) throw new Error('La clave privada tiene contraseña. Usa la que descarga Oracle al generar la clave (sin contraseña).');
  const m = pem.match(/-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]+?)-----END \1?PRIVATE KEY-----/);
  if (!m) throw new Error('El archivo no parece una clave privada (.pem)');
  let bytes = b64(m[2].replace(/[^A-Za-z0-9+/=]/g, ''));
  if (m[1]) bytes = pkcs1to8(bytes);
  try {
    return await crypto.subtle.importKey('pkcs8', bytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch { throw new Error('No se pudo leer la clave privada'); }
}

// --- Claves guardadas en el dispositivo ------------------------------------------
// S.settings.ociKeys = [{id, user, fingerprint, tenancy, verified: [bucket…]}]; cada CryptoKey, en
// IndexedDB como «oci-key:<id>». `verified` son los buckets (id|url) en los que esa clave ha podido
// escribir y borrar. Nada de esto se sincroniza con la cuenta.
export const keys = () => S.settings.ociKeys || [];
export const configured = () => keys().length > 0;
/** Clave que tiene comprobado el bucket (por su id|url), o undefined. */
export const keyForBucket = bucketKey => keys().find(k => (k.verified || []).includes(bucketKey));
const cache = new Map();
async function cryptoKey(id) {
  if (!cache.has(id)) {
    const k = await db.get('kv', keyName(id));
    if (!k) throw new Error('Falta la clave privada de Oracle en este dispositivo: vuelve a añadirla');
    cache.set(id, k);
  }
  return cache.get(id);
}
/** Convierte la configuración antigua (una sola clave en S.settings.oci) a la lista. Sin volver a subir el .pem. */
export async function migrate() {
  const old = S.settings.oci;
  if (!old?.user) { if (old) { delete S.settings.oci; await saveKV('settings', false); } return; }
  const k = await db.get('kv', OLD_KEY).catch(() => null);
  if (!k) { delete S.settings.oci; await saveKV('settings', false); return; }
  const id = 'k1';
  await db.put('kv', keyName(id), k);
  S.settings.ociKeys = [...keys().filter(x => x.id !== id), { id, user: old.user, fingerprint: old.fingerprint, tenancy: old.tenancy, verified: old.verified || [] }];
  delete S.settings.oci;
  await saveKV('settings', false);
  await db.del('kv', OLD_KEY).catch(() => {});
}
/**
 * Guarda una clave. Si ya hay una del mismo usuario con la misma huella, la sustituye (conserva lo
 * comprobado); si no, se añade a la lista. Devuelve su id.
 */
export async function save(cfg, key) {
  const same = keys().find(k => k.user === cfg.user && k.fingerprint === cfg.fingerprint);
  const id = same?.id || `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await db.put('kv', keyName(id), key);
  cache.set(id, key);
  const entry = { id, user: cfg.user, fingerprint: cfg.fingerprint, tenancy: cfg.tenancy, verified: same?.verified || [] };
  S.settings.ociKeys = [...keys().filter(k => k.id !== id), entry];
  await saveKV('settings', false);
  return id;
}
/** Quita una clave (o todas, sin id) de este dispositivo. */
export async function forget(id = null) {
  const gone = id ? keys().filter(k => k.id === id) : keys();
  for (const k of gone) { await db.del('kv', keyName(k.id)).catch(() => {}); cache.delete(k.id); }
  if (!id) await db.del('kv', OLD_KEY).catch(() => {});
  S.settings.ociKeys = id ? keys().filter(k => k.id !== id) : [];
  delete S.settings.oci;
  await saveKV('settings', false);
}
/** Nombre corto de una clave para la interfaz: huella abreviada y cuenta. */
export const keyLabel = k => `huella …${String(k.fingerprint || '').slice(-5)} · cuenta …${String(k.tenancy || '').slice(-6)}`;

// --- Firma ---------------------------------------------------------------------
// Codificación estricta de RFC 3986 (encodeURIComponent deja sin codificar !'()*).
export const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/**
 * Texto que se firma y cabecera Authorization. Sin cuerpo (GET, DELETE) se firman
 * "(request-target)", "host" y "x-date"; con cuerpo JSON (POST) además "x-content-sha256",
 * "content-type" y "content-length", como pide Oracle.
 */
export async function sign(method, url, cfg, cryptoKey, date = new Date().toUTCString(), body = null) {
  const u = new URL(url);
  let signing = `(request-target): ${method.toLowerCase()} ${u.pathname}${u.search}\nhost: ${u.host}\nx-date: ${date}`;
  let names = '(request-target) host x-date';
  const headers = { 'x-date': date };
  if (body !== null) {
    const bytes = new TextEncoder().encode(body);
    const sha = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))));
    signing += `\nx-content-sha256: ${sha}\ncontent-type: application/json\ncontent-length: ${bytes.length}`;
    names += ' x-content-sha256 content-type content-length';
    Object.assign(headers, { 'x-content-sha256': sha, 'content-type': 'application/json' });   // content-length lo pone el navegador
  }
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, new TextEncoder().encode(signing));
  const s64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  headers.authorization = `Signature version="1",keyId="${cfg.tenancy}/${cfg.user}/${cfg.fingerprint}",algorithm="rsa-sha256",headers="${names}",signature="${s64}"`;
  return { signing, headers };
}

/** Punto de acceso de la API y nombres de namespace/bucket a partir de la URL de la PAR. */
export function target(parUrl) {
  const u = new URL(parUrl);
  const m = u.pathname.match(/\/n\/([^/]+)\/b\/([^/]+)\/o\/?$/);
  if (!m) throw new Error('No se reconoce el bucket en la URL de la PAR');
  const region = u.hostname.match(/(?:^|\.)objectstorage\.([a-z0-9-]+)\./)?.[1];
  // El punto de acceso clásico sirve para cualquier namespace; en pruebas locales se usa el mismo origen.
  return { base: region ? `https://objectstorage.${region}.oraclecloud.com` : u.origin, ns: decodeURIComponent(m[1]), bucket: decodeURIComponent(m[2]) };
}

// Qué clave firma las peticiones de cada bucket: la que se indique al comprobarlo o la que lo tiene
// comprobado. `bucketKeyOf(parUrl)` lo da cloud.js (id|url del bucket conectado con esa URL).
let bucketKeyOf = () => '';
export const setBucketKeyOf = fn => { bucketKeyOf = fn; };
function keyForUrl(parUrl, keyId) {
  if (keyId) return keys().find(k => k.id === keyId);
  return keyForBucket(bucketKeyOf(parUrl)) || (keys().length === 1 ? keys()[0] : undefined);
}
async function call(method, url, json, extraHeaders, cfg) {
  if (!cfg?.user) throw new Error(configured() ? 'Ninguna de tus claves de Oracle tiene permiso sobre este bucket' : 'No hay clave de API de Oracle');
  const body = json === undefined ? null : JSON.stringify(json);
  const { headers } = await sign(method, url, cfg, await cryptoKey(cfg.id), undefined, body);
  const r = await fetch(url, { method, headers: { ...headers, ...extraHeaders }, body, cache: 'no-store' });
  let code = '';
  if (!r.ok) { try { code = (await r.json()).code || ''; } catch { /* sin cuerpo */ } }
  return { r, code };
}
const explain = (r, code, what) => {
  if (r.status === 401) return `Oracle no aceptó la clave de API (401${code ? ` ${code}` : ''}). Revisa que la configuración y el archivo .pem sean de la misma clave, que sea la de la cuenta de este bucket y que la hora del dispositivo sea correcta.`;
  if (r.status === 404 || r.status === 403) return `Oracle no te deja ${what} (${r.status}${code ? ` ${code}` : ''}): tu usuario no tiene permiso sobre ese bucket o no existe.`;
  return `Oracle respondió ${r.status}${code ? ` ${code}` : ''} al ${what}`;
};
function accessError(r, code, what) {
  return Object.assign(new Error(explain(r, code, what)), { status: r.status });
}

/** Comprueba la clave leyendo los datos del bucket. */
export async function check(parUrl, keyId = null) {
  const { base, ns, bucket } = target(parUrl);
  const { r, code } = await call('GET', `${base}/n/${enc(ns)}/b/${enc(bucket)}`, undefined, undefined, keyForUrl(parUrl, keyId));
  if (!r.ok) throw accessError(r, code, 'leer el bucket');
}

/** Verifica la PAR de escritura y la clave de borrado con un nombre reservado y único. */
export async function checkAccess(parUrl, keyId = null) {
  await check(parUrl, keyId);
  const name = `_fiora/acceso-${crypto.randomUUID()}.txt`;
  await deleteObject(parUrl, name, '', keyId);   // comprueba que podemos limpiar el objeto antes de crear nada
  const url = parUrl + name.split('/').map(enc).join('/');
  try {
    const r = await fetch(url, { method: 'PUT', body: 'Fiora comprueba los permisos de este bucket.', cache: 'no-store' });
    if (!r.ok) throw Object.assign(new Error(`La URL del bucket de Oracle no permitió escribir (${r.status}). Comprueba que su acceso incluya escritura.`), { status: r.status });
  } catch (e) {
    // Si se perdió la respuesta después de subir, Oracle aún puede haber recibido el objeto.
    await deleteObject(parUrl, name, '', keyId).catch(() => {});
    throw e;
  }
  await deleteObject(parUrl, name, '', keyId);
}

/** Borra un objeto. Si ya no existía, también cuenta como borrado. */
export async function deleteObject(parUrl, name, etag = '', keyId = null) {
  const { base, ns, bucket } = target(parUrl);
  const { r, code } = await call('DELETE', `${base}/n/${enc(ns)}/b/${enc(bucket)}/o/${enc(name)}`, undefined, etag ? { 'If-Match': etag } : undefined, keyForUrl(parUrl, keyId));
  if (r.ok || code === 'ObjectNotFound') return;
  throw accessError(r, code, 'borrar el archivo');
}

// --- Enlaces de solo lectura para compartir el bucket -------------------------------
// Cada persona recibe su propia PAR de bucket con acceso «AnyObjectRead» y listado: puede listar
// y leer las canciones, pero Oracle le rechaza cualquier escritura o borrado. Se revoca borrándola.
// Solo se gestionan las que creó Fiora (por el prefijo del nombre); las demás no se tocan.
const SHARE = 'fiora-compartir:';
export const MAX_SHARES = 10;
const parBase = parUrl => { const { base, ns, bucket } = target(parUrl); return `${base}/n/${enc(ns)}/b/${enc(bucket)}/p`; };

/** Enlaces creados por Fiora para este bucket: [{id, who, expires, created}], los vigentes primero. */
export async function listShares(parUrl) {
  const { r, code } = await call('GET', `${parBase(parUrl)}?limit=1000`, undefined, undefined, keyForUrl(parUrl));
  if (!r.ok) throw new Error(explain(r, code, 'ver los enlaces del bucket'));
  const list = await r.json();
  return (Array.isArray(list) ? list : [])
    .filter(p => typeof p.name === 'string' && p.name.startsWith(SHARE))
    .map(p => ({ id: p.id, who: p.name.slice(SHARE.length), expires: Date.parse(p.timeExpires) || 0, created: Date.parse(p.timeCreated) || 0, readOnly: p.accessType === 'AnyObjectRead' }))
    .sort((a, b) => (b.expires > Date.now()) - (a.expires > Date.now()) || b.created - a.created);
}
export const activeShares = list => list.filter(p => p.expires > Date.now());

/** Crea un enlace de solo lectura (con listado) que caduca en `days` días. Devuelve su URL completa. */
export async function createShare(parUrl, who, days) {
  who = String(who || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!who) throw new Error('Escribe para quién es el enlace');
  days = Math.min(366, Math.max(1, Math.round(+days) || 30));
  if (activeShares(await listShares(parUrl)).length >= MAX_SHARES) throw new Error(`Ya hay ${MAX_SHARES} enlaces vigentes: revoca alguno antes de crear otro`);
  const { r, code } = await call('POST', parBase(parUrl), {
    name: SHARE + who, accessType: 'AnyObjectRead', bucketListingAction: 'ListObjects',
    timeExpires: new Date(Date.now() + days * 86400000).toISOString(),
  }, undefined, keyForUrl(parUrl));
  if (!r.ok) throw new Error(explain(r, code, 'crear el enlace'));
  const j = await r.json();
  if (j.accessType && j.accessType !== 'AnyObjectRead') throw new Error('Oracle no creó el enlace como de solo lectura');
  const url = j.fullPath || (j.accessUri ? target(parUrl).base + j.accessUri : '');
  if (!/^https?:\/\/[^/]+\/p\/.+\/n\/[^/]+\/b\/[^/]+\/o\/$/.test(url)) throw new Error('Oracle no devolvió la URL del enlace');
  return url;
}

/** Revoca un enlace: deja de funcionar al momento. Si ya no existía, también cuenta como revocado. */
export async function revokeShare(parUrl, id) {
  const { r, code } = await call('DELETE', `${parBase(parUrl)}/${enc(id)}`, undefined, undefined, keyForUrl(parUrl));
  if (r.ok || r.status === 404) return;
  throw new Error(explain(r, code, 'revocar el enlace'));
}
