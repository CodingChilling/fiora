// Nube: uno o varios buckets de Oracle Cloud Object Storage, cada uno mediante una
// "Pre-Authenticated Request" (PAR) de bucket: una URL secreta que permite listar, leer y
// escribir objetos sin firmar peticiones.
//   GET  {par}            -> lista de objetos (JSON)
//   GET  {par}{nombre}    -> descarga (admite Range)
//   PUT  {par}{nombre}    -> subida
// Las PAR no permiten borrar: para eso se usa la API de Oracle con una clave de API (oci.js).
//
// Un bucket es «tuyo» en este dispositivo cuando la clave de API de Oracle guardada aquí tiene
// permiso sobre él. Solo entonces la app sube, cambia o borra archivos en él; si no, es de solo
// lectura (por ejemplo, el bucket que otra persona comparte contigo con un enlace de lectura).
// En el bucket solo hay música y portadas de canciones: playlists, favoritos, escuchas y ediciones
// viven en el dispositivo y en la cuenta de cada persona (Supabase), nunca en el bucket.
//
// Segunda opción: buckets compatibles con S3 (Backblaze B2, Cloudflare R2…), en s3.js. Se guardan
// como {kind: 's3', endpoint, bucket, region, keyId, secret, rw} y cada petición va prefirmada; son
// «tuyos» si su clave puede escribir (rw).
import * as db from './db.js';
import { S, saveTrack, saveKV, emit, albumArtistOf, fileSig, tagFields } from './store.js';
import { buildTrack, trackId, rekey, setRemoteCover, moodsFrom } from './library.js';
import { isAudioName, shrinkCover, splitArtistTag, splitGenres, splitMoods } from './tags.js';
import { wavToFlac } from './flac.js';
import * as oci from './oci.js';
import * as s3 from './s3.js';
import { writeTags, canWrite, readFileTags, blobReader, writableKind } from './tagwrite.js';

// Copia de playlists, favoritos, escuchas y ediciones que guardaban versiones anteriores en el
// primer bucket. Ya no se usa: quien tuviera la URL del bucket podía leerla. Se elimina al sincronizar.
const LEGACY_DATA = '_fiora/datos.json';
const HEAD_BYTES = 768 * 1024;   // suficiente para las etiquetas y la carátula en casi todos los archivos

/** Buckets conectados: [{id, name, url}]. */
export const buckets = () => S.settings.buckets || [];
export const configured = () => buckets().length > 0;
const bucket = id => buckets().find(b => b.id === id) || buckets()[0];
/** Bucket donde está el archivo de una pista. */
export const trackBucket = t => (t.bucketId ? buckets().find(b => b.id === t.bucketId) : buckets()[0]) || null;

// --- Permisos de los buckets en este dispositivo -----
const keyOf = b => `${b.id}|${b.url}`;
export const isS3 = b => b?.kind === 's3';
/** ¿Se puede escribir en este bucket desde este dispositivo? (Oracle: con la clave de API; S3: si su clave escribe) */
export const owns = b => !!b && (isS3(b) ? !!b.rw : !!oci.keyForBucket(keyOf(b)));
// Para firmar las peticiones de un bucket de Oracle con la clave que tiene permiso sobre él.
oci.setBucketKeyOf(url => { const b = buckets().find(x => !isS3(x) && x.url === url); return b ? keyOf(b) : ''; });
export const ownedBuckets = () => buckets().filter(owns);
export const ownsTrack = t => !!t.cloudName && owns(trackBucket(t));
export const canDeleteBucket = b => owns(b) && (!isS3(b) || b.canDelete === true);
export function canDeleteTrack(t, { ifUnchanged = false } = {}) {
  if (!t.cloudName) return !!t.hasBlob;
  const b = trackBucket(t);
  return canDeleteBucket(b) && (!ifUnchanged || !isS3(b) || b.conditionalDelete === true);
}
/** Bucket al que se sube por defecto (solo uno propio), o null. */
export const uploadTarget = () => { const own = ownedBuckets(); return own.find(b => b.id === S.settings.uploadBucket) || own[0] || null; };
const readOnly = b => new Error(`${b ? `«${b.name}»` : 'Ese bucket'} es de solo lectura en este dispositivo. ${isS3(b) ? 'Comprueba que la clave del bucket tenga permiso de escritura.' : 'Comprueba que la URL de Oracle permita escribir y que la clave de API tenga permiso sobre ese bucket.'}`);

/**
 * Comprueba con las claves de API sobre qué buckets de Oracle conectados tienen permiso para escribir
 * y borrar. Cada bucket se queda con la primera clave que puede (primero la que ya lo tenía). Con
 * `keyId`, solo se prueba esa clave (al añadirla), en los buckets que aún no son de otra.
 * Si Oracle no contesta, se conserva lo que se sabía. Lanza el error si no vale para ninguno.
 */
export async function verifyKey(only = null, keyId = null) {
  if (!oci.configured()) return [];
  const list = oci.keys();
  const verified = new Map(list.map(k => [k.id, new Set(k.verified || [])]));
  const holder = bk => list.find(k => verified.get(k.id).has(bk));
  const gained = [];
  let firstError = null;
  for (const b of (only ? [only] : buckets()).filter(x => !isS3(x))) {
    const bk = keyOf(b);
    if (keyId && holder(bk) && holder(bk).id !== keyId) continue;       // ya es tuyo con otra clave
    const order = keyId ? list.filter(k => k.id === keyId) : [...list].sort((x, y) => verified.get(y.id).has(bk) - verified.get(x.id).has(bk));
    for (const k of order) {
      try {
        await oci.checkAccess(b.url, k.id);
        for (const set of verified.values()) set.delete(bk);
        verified.get(k.id).add(bk);
        gained.push(b);
        break;
      } catch (e) {
        if (!(e instanceof TypeError || e.status === 429 || e.status >= 500)) verified.get(k.id).delete(bk);
        firstError ||= e;
      }
    }
  }
  if (S.settings.ociKeys !== list) return [];
  for (const k of list) k.verified = [...verified.get(k.id)].filter(bk => buckets().some(b => !isS3(b) && keyOf(b) === bk));
  await saveKV('settings', false);
  if (keyId) {
    if (!gained.length && firstError) throw firstError;
    return gained;
  }
  const oracle = ownedBuckets().filter(b => !isS3(b));
  if (!only && !oracle.length && firstError) throw firstError;
  return oracle;
}

/** Convierte la configuración antigua (un solo bucket) a la lista de buckets. */
export function migrate() {
  const s = S.settings;
  if (s.parUrl && !buckets().length) { s.buckets = [{ id: 'b1', name: 'Principal', url: s.parUrl }]; s.bucketsAt = s.parAt || 1; }
  delete s.parUrl; delete s.parAt;
}

/** Normaliza lo que pegue el usuario para que termine en ".../o/". */
export function normalizePar(url) {
  url = (url || '').trim();
  if (!url) return '';
  const u = new URL(url);   // lanza si no es una URL
  if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') throw new Error('La URL debe empezar por https://');
  const m = u.pathname.match(/^(.*\/o)(\/.*)?$/);
  if (!m || !u.pathname.includes('/p/')) throw new Error('No parece una URL de Pre-Authenticated Request de bucket (debe contener /p/…/o/)');
  return `${u.origin}${m[1]}/`;
}

const encodeName = name => name.split('/').map(encodeURIComponent).join('/');
/** Dirección de un archivo del bucket para `method` (en S3, prefirmada; en Oracle, la de la PAR). */
export const objectUrl = (name, bucketId, method = 'GET') => { const b = bucket(bucketId); return isS3(b) ? s3.objectUrl(b, name, method) : b.url + encodeName(name); };
/** Borra un archivo: en S3 con su clave; en Oracle con la API (las PAR no permiten borrar). */
const removeObject = (b, name, etag) => (isS3(b) ? s3.del(b, name, etag) : oci.deleteObject(b.url, name, etag));

async function listObjects(b) {
  if (isS3(b)) return s3.list(b);
  const out = [];
  let start = '';
  do {
    const r = await fetch(`${b.url}?fields=name,size,etag,timeModified&limit=1000${start ? `&start=${encodeURIComponent(start)}` : ''}`);
    if (!r.ok) throw new Error(`«${b.name}» respondió ${r.status} al listar. Revisa que la URL tenga activado el listado de objetos y no haya caducado ni la hayan revocado.`);
    const j = await r.json();
    out.push(...(j.objects || []));
    start = j.nextStartWith || '';
  } while (start);
  return out;
}

/** Comprueba que una URL de bucket funciona. */
export async function test(url) {
  const r = await fetch(`${url}?limit=1`);
  if (!r.ok) throw new Error(`Respuesta ${r.status}`);
  await r.json();
}

/** Conecta un bucket nuevo (tras comprobarlo). También acepta un enlace de un bucket S3 (s3+https://…). */
export async function addBucket(name, rawUrl) {
  if (s3.isLink(rawUrl)) return addS3Bucket(name, s3.parse({ link: rawUrl }));
  const url = normalizePar(rawUrl);
  if (buckets().some(b => b.url === url)) throw new Error('Ese bucket ya está conectado');
  await test(url);
  const b = { id: 'b' + Date.now().toString(36), name: name.trim() || `Bucket ${buckets().length + 1}`, url };
  S.settings.buckets = [...buckets(), b];
  await touchBuckets();
  if (oci.configured()) await verifyKey(b).catch(() => {});
  return b;
}

/**
 * Conecta un bucket S3 ({endpoint, bucket, region, keyId, secret}): comprueba que se puede listar y si
 * la clave puede escribir (entonces es «tuyo»; si no, de solo lectura).
 */
export async function addS3Bucket(name, f) {
  f = s3.parse(f);
  if (buckets().some(b => isS3(b) && b.endpoint === f.endpoint && b.bucket === f.bucket)) throw new Error('Ese bucket ya está conectado');
  const probe = { ...f, name: name || f.bucket };
  await s3.list(probe);
  const { write: rw, remove: canDelete, conditionalDelete } = await s3.checkAccess(probe);
  const b = { id: 'b' + Date.now().toString(36), kind: 's3', name: String(name || '').trim() || f.bucket, ...f, rw, canDelete, conditionalDelete };
  S.settings.buckets = [...buckets(), b];
  await touchBuckets();
  return b;
}

/** Comprueba el borrado en buckets S3 guardados antes de validar ese permiso por separado. */
export async function verifySavedS3Access() {
  let changed = false;
  for (const b of buckets().filter(b => isS3(b) && b.rw && (typeof b.canDelete !== 'boolean' || typeof b.conditionalDelete !== 'boolean'))) {
    try {
      const { write, remove, conditionalDelete } = await s3.checkAccess(b);
      if (!buckets().includes(b)) continue;
      b.rw = write;
      b.canDelete = remove;
      b.conditionalDelete = conditionalDelete;
      changed = true;
    } catch { /* la verificación se podrá repetir al volver a conectarse */ }
  }
  if (changed) await saveKV('settings', false);
}

/** Desconecta un bucket. No borra nada en la nube. */
export async function removeBucket(id) {
  const wasFirst = buckets()[0]?.id === id;
  S.settings.buckets = buckets().filter(b => b.id !== id);
  if (S.settings.uploadBucket === id) delete S.settings.uploadBucket;
  await touchBuckets();
  // Solo se tocan las pistas de ese bucket: las descargadas se quedan en el dispositivo.
  for (const t of [...S.tracks.values()]) {
    if (!t.cloudName || !(t.bucketId === id || (!t.bucketId && wasFirst))) continue;
    if (t.hasBlob || t.url) { t.cloudName = ''; delete t.bucketId; await saveTrack(t); }
    else { S.tracks.delete(t.id); await db.del('tracks', t.id); }
  }
  emit('library');
}

export async function setUploadTarget(id) {
  S.settings.uploadBucket = id;
  await touchBuckets();
}

async function touchBuckets() {
  S.settings.bucketsAt = Date.now();
  await saveKV('settings', false);
  emit('dirty');
}

/** Quita (o deja solo en local) las pistas cuyo archivo ya no está en ningún bucket consultado. */
async function dropMissing(found, failed) {
  let removed = 0;
  const known = new Set(buckets().map(b => b.id));
  for (const t of [...S.tracks.values()]) {
    if (!t.cloudName) continue;
    const bid = t.bucketId && known.has(t.bucketId) ? t.bucketId : (t.bucketId ? null : buckets()[0]?.id);
    if (bid && (failed.has(bid) || found.get(t.id) === bid)) continue;
    if (t.hasBlob || t.url) { t.cloudName = ''; delete t.bucketId; await saveTrack(t); }
    else { S.tracks.delete(t.id); await db.del('tracks', t.id); removed++; }
  }
  if (removed) emit('library');
  return removed;
}

/** Trae a la biblioteca las canciones nuevas de todos los buckets y quita las que ya no existen. */
export async function syncLibrary(onProgress = () => {}) {
  const found = new Map();      // id de pista -> id del bucket donde está
  const failed = new Set();     // buckets que no se pudieron consultar: sus pistas no se tocan
  const errors = [];
  let added = 0, updated = 0;
  const redownload = [];
  // Pistas por objeto de la nube: si un archivo cambia de tamaño (p. ej. se le escribieron
  // metadatos desde otro dispositivo), sigue siendo la misma canción.
  const byName = new Map();
  for (const t of S.tracks.values()) if (t.cloudName) byName.set(`${t.bucketId || buckets()[0]?.id}|${t.cloudName}`, t);

  for (const b of buckets()) {
    let objects;
    try {
      const all = await listObjects(b);
      if (all.some(o => o.name === LEGACY_DATA && (o.size > 0 || owns(b)))) await dropLegacyData(b);
      objects = all.filter(o => o.size > 0 && isAudioName(o.name));   // los vacíos son canciones borradas
    } catch (e) { failed.add(b.id); errors.push(e.message); continue; }
    let n = 0;
    for (const o of objects) {
      n++;
      const id = trackId(o.size, o.name.split('/').pop());
      if (found.has(id)) continue;          // el mismo archivo en dos buckets: vale el primero
      found.set(id, b.id);
      const old = S.tracks.get(id);
      if (old) {
        if (old.cloudName !== o.name || old.bucketId !== b.id) { old.cloudName = o.name; old.bucketId = b.id; await saveTrack(old); }
        if (fileChanged(old, o)) {
          // Mismo tamaño pero contenido distinto (p. ej. «Rock» -> «Folk» desde otro dispositivo).
          onProgress(n, objects.length, o.name);
          try {
            const got = await readFileTags(rangeReader(objectUrl(o.name, b.id), o.size), o.size, o.name);
            await takeFromFile(old, tagsAsTrack(got), o);
            if (old.hasBlob) redownload.push(old);
            updated++;
          } catch (e) { console.warn('No se pudieron leer las etiquetas de', o.name, e); }
        } else if (o.etag && old.etag !== o.etag) { old.etag = o.etag; old.tagsAt ||= Date.now(); await saveTrack(old); }
        continue;
      }
      onProgress(n, objects.length, o.name);
      let blob = new Blob();
      try {
        const r = await fetch(objectUrl(o.name, b.id), { headers: { Range: `bytes=0-${HEAD_BYTES - 1}` } });
        if (r.ok) blob = await r.blob();
      } catch { /* sin etiquetas: se usa el nombre del archivo */ }
      const prev = byName.get(`${b.id}|${o.name}`);
      if (prev && prev.id !== id) {
        // Archivo actualizado: la canción cambia de id (y la siguen playlists, me gusta y escuchas),
        // toma las etiquetas nuevas y, si estaba descargada, se vuelve a descargar.
        const fresh = await buildTrack({ id, blob, path: o.name, size: o.size });
        const had = prev.hasBlob;
        await rekey(prev, id, { blob: null, fileName: prev.fileName, size: o.size });
        if (fresh.lyrics) prev.lyrics = fresh.lyrics;
        prev.coverId = fresh.coverId || prev.coverId;
        Object.assign(prev, { hasBlob: false, cloudName: o.name, bucketId: b.id });
        await takeFromFile(prev, fresh, o);
        if (had) redownload.push(prev);
        updated++;
        continue;
      }
      const t = await buildTrack({ id, blob, path: o.name, size: o.size });
      Object.assign(t, { cloudName: o.name, bucketId: b.id, etag: o.etag || '', tagsAt: Date.now() });
      await saveTrack(t);
      added++;
    }
  }
  for (const t of redownload) { onProgress(0, 0, `Descargando de nuevo ${t.fileName}`); await download(t).catch(e => console.warn('No se pudo volver a descargar', e)); }
  const removed = await dropMissing(found, failed);
  if (added || removed || updated) emit('library');
  S.settings.lastSync = Date.now();
  saveKV('settings', false);
  return { added, removed, updated, total: found.size, errors };
}
export const syncAll = syncLibrary;

/**
 * Quita del bucket la copia de datos personales de versiones anteriores. Con la clave de API se
 * borra; sin ella se sobrescribe vacía (si la URL lo permite), que basta para que no se pueda leer.
 */
async function dropLegacyData(b) {
  try {
    if (owns(b)) await removeObject(b, LEGACY_DATA);
    else if (!isS3(b)) await fetch(objectUrl(LEGACY_DATA, b.id, 'PUT'), { method: 'PUT', body: new Blob([]), headers: { 'Content-Type': 'application/octet-stream' } });
  } catch (e) { console.warn('No se pudo quitar la copia antigua de datos del bucket', e); }
}

// --- Cambios hechos en los archivos desde otros dispositivos ------------------
/**
 * ¿Ha cambiado el archivo desde que se leyeron sus etiquetas? Se mira el etag del objeto (cambia
 * con cada subida) y, si aún no se conocía, su fecha de modificación.
 */
function fileChanged(t, o) {
  if (o.etag && t.etag) return o.etag !== t.etag;
  const mod = Date.parse(o.timeModified || '');
  return !!mod && mod > (t.tagsAt || t.addedAt || 0) + 5000;
}
/** Etiquetas leídas del archivo con la forma de una pista. */
function tagsAsTrack(got) {
  const out = { genres: splitGenres(got.genre), moods: moodsFrom(splitMoods(got.mood)) };
  if (got.title) out.title = got.title;
  if (got.artist) out.artists = splitArtistTag(got.artist);
  if (got.album) out.album = got.album;
  if (got.albumArtist) out.albumArtist = got.albumArtist;
  const y = String(got.year || '').match(/\d{4}/); if (y) out.year = +y[0];
  if (parseInt(got.track, 10)) out.trackNo = parseInt(got.track, 10);
  return out;
}
const sameVal = (a, b) => JSON.stringify(Array.isArray(a) ? a.map(x => String(x).toLowerCase()) : a ?? '') === JSON.stringify(Array.isArray(b) ? b.map(x => String(x).toLowerCase()) : b ?? '');
/**
 * Toma de un archivo actualizado sus etiquetas. Lo que dice el archivo gana a las ediciones que ya
 * se escribieron en algún archivo (son más antiguas que él); las ediciones de este dispositivo que
 * aún no están en ningún archivo se mantienen encima, para no perderlas.
 */
async function takeFromFile(t, fresh, o) {
  for (const k of ['title', 'artists', 'albumArtist', 'album', 'genres', 'moods', 'year', 'trackNo']) if (k in fresh) t[k] = fresh[k];
  t.artist = (t.artists || []).join(', ');
  t.genre = t.genres?.[0] || '';
  const e = S.edits[t.id];
  if (e && e.fileSig && e.fileSig === fileSig(e)) {
    let changed = false;
    for (const k of Object.keys(e.f)) if (k in fresh && !sameVal(e.f[k], fresh[k])) { delete e.f[k]; changed = true; }
    if (changed) { e.fileSig = fileSig(e); await saveKV('edits', false); }
  }
  Object.assign(t, { etag: o.etag || '', tagsAt: Date.now(), editAt: 0 });
  await saveTrack(t);   // aplica encima lo que quede de las ediciones
}

/**
 * Sube a la nube una pista que solo está en este dispositivo.
 * Con la opción "reducir tamaño" activada, los WAV se convierten antes a FLAC (sin pérdida).
 * Devuelve los bytes ahorrados.
 */
export async function upload(t, bucketId, onStage = () => {}) {
  const b = bucketId ? buckets().find(x => x.id === bucketId) : uploadTarget();
  if (!b) throw new Error('No hay ningún bucket tuyo conectado: hace falta un bucket S3 con clave de escritura o la clave de API de Oracle (Ajustes → Modo desarrollador)');
  if (!owns(b)) throw readOnly(b);
  let blob = await db.get('blobs', t.id);
  if (!blob) throw new Error('No hay copia local que subir');
  let saved = 0;

  if (S.settings.shrink && /\.wav$/i.test(t.fileName)) {
    try {
      onStage('Comprimiendo sin pérdida');
      const flac = await wavToFlac(blob, t);
      const fileName = t.fileName.replace(/\.wav$/i, '.flac');
      const id = trackId(flac?.size, fileName);
      if (flac && flac.size < blob.size && !S.tracks.has(id)) {
        saved = blob.size - flac.size;
        await rekey(t, id, { blob: flac, fileName, size: flac.size });
        blob = flac;
      }
    } catch (e) { console.warn('No se pudo comprimir; se sube el original', e); }
  }

  // Las pistas de catálogos externos pasan a identificarse como cualquier archivo de la nube
  // (tamaño + nombre), para que otros dispositivos las reconozcan como la misma canción.
  const cloudId = trackId(blob.size, t.fileName);
  if (t.id !== cloudId && !S.tracks.has(cloudId)) await rekey(t, cloudId, { blob, fileName: t.fileName, size: blob.size });

  onStage('Subiendo');
  const safe = s => (s || '').replace(/[\\/:*?"<>|]/g, '_').trim();
  const name = [safe(albumArtistOf(t)) || 'Varios', safe(t.album) || 'Sueltas', t.fileName].join('/');
  const r = await fetch(objectUrl(name, b.id, 'PUT'), { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream' } });
  if (!r.ok) throw new Error(`«${b.name}» respondió ${r.status} al subir. ¿${isS3(b) ? 'La clave' : 'La PAR'} permite escritura?`);
  t.cloudName = name; t.bucketId = b.id;
  await saveTrack(t);
  emit('library');
  return saved;
}

/**
 * Borra de su bucket el archivo de una pista (Oracle: con su API, porque las PAR no permiten borrar).
 * Solo en buckets propios: sin permiso de escritura no se toca nada.
 */
export async function deleteRemote(t, etag) {
  if (!t.cloudName) return null;
  const b = trackBucket(t);
  if (!b) throw new Error('El bucket de esta canción no está conectado');
  if (!owns(b)) throw readOnly(b);
  if (!canDeleteTrack(t, { ifUnchanged: !!etag })) throw new Error(`No se ha comprobado el permiso de borrado necesario en «${b.name}»`);
  await removeObject(b, t.cloudName, etag);
  return 'deleted';
}

/** Borra del todo los archivos de audio vacíos (canciones que versiones anteriores dejaban vacías al borrarlas). */
export async function purgeEmpty(onProgress = () => {}) {
  let deleted = 0;
  for (const b of buckets().filter(canDeleteBucket)) {
    const empty = (await listObjects(b)).filter(o => !o.size && isAudioName(o.name));
    for (const o of empty) { onProgress(deleted + 1, o.name); await removeObject(b, o.name); deleted++; }
  }
  return deleted;
}

/**
 * Se puede escribir en el archivo de esta canción: formato compatible y, si está en la nube, en un
 * bucket propio (si no, el archivo de la nube se quedaría distinto de la copia del dispositivo).
 */
export const canWriteFile = t => canWrite(t.fileName) && (t.cloudName ? ownsTrack(t) : !!t.hasBlob);

/** Por qué una pista de la nube se excluye de la revisión de etiquetas. */
export function cloudFileSkip(t) {
  const b = trackBucket(t);
  if (!b) return 'su bucket no está conectado';
  if (!owns(b)) return `su bucket «${b.name}» es de solo lectura`;
  if (!canWrite(t.fileName)) return `formato ${(t.fileName.match(/\.(\w+)$/) || [, '?'])[1].toUpperCase()} sin escritura de etiquetas`;
  return '';
}

/**
 * Escribe los metadatos editados dentro del archivo de la canción y, si está en la nube, lo sube
 * en lugar del anterior. Como cambia el tamaño, cambia el id: playlists, me gusta, escuchas y
 * ediciones pasan al nuevo. Los demás dispositivos lo reconocen al sincronizar.
 */
const remoteWrites = new Map(), localWrites = new WeakMap();
export function writeFile(t, onStage = () => {}, fields = null) {
  const inCloud = !!t.cloudName;
  const key = inCloud ? JSON.stringify([trackBucket(t)?.id || t.bucketId, t.cloudName]) : t;
  const queue = inCloud ? remoteWrites : localWrites;
  const prev = queue.get(key);
  const job = (prev ? prev.catch(() => {}) : Promise.resolve()).then(() => writeFileNow(t, onStage, fields));
  queue.set(key, job);
  const cleanup = () => { if (queue.get(key) === job) queue.delete(key); };
  job.then(cleanup, cleanup);
  return job;
}

async function writeFileNow(t, onStage, fields) {
  const e = S.edits[t.id];
  if (!e && !fields) return false;
  if (t.cloudName && !ownsTrack(t)) throw readOnly(trackBucket(t));
  const f = structuredClone(fields || tagFields(e));
  const written = fileSig({ f });
  if (written === '[]' || (!fields && e.fileSig === written)) return false;
  const cover = await coverToWrite(t, f);
  onStage(t.hasBlob ? 'Preparando' : 'Descargando');
  const blob = await fetchBlob(t, { remote: true });
  onStage('Escribiendo las etiquetas');
  const out = await writeTags(blob, t.fileName, f, cover);
  if (!out) throw new Error('Este formato no permite escribir etiquetas');
  if (t.cloudName) {
    onStage('Subiendo');
    const b = t.bucketId ? buckets().find(x => x.id === t.bucketId) : buckets()[0];
    const r = await fetch(objectUrl(t.cloudName, b.id, 'PUT'), { method: 'PUT', body: out, headers: { 'Content-Type': out.type || 'application/octet-stream' } });
    if (!r.ok) throw new Error(`«${b.name}» respondió ${r.status} al subir`);
  }
  // Comprobación: se vuelve a leer el archivo (de la nube si se subió) y deben estar los cambios.
  onStage('Comprobando');
  const got = await readFileTags(t.cloudName ? remoteReader(t, out.size, out.tagRange) : blobReader(out), out.size, t.fileName, { cover: !!cover });
  const wrong = mismatch(f, got) || await coverMismatch(cover, got);
  if (wrong) throw new Error(`al comprobar el archivo${t.cloudName ? ' de la nube' : ''} no aparece ${wrong}`);
  const keep = !!t.hasBlob;
  const newId = trackId(out.size, t.fileName);
  if (newId !== t.id && !S.tracks.has(newId)) await rekey(t, newId, { blob: keep ? out : null, fileName: t.fileName, size: out.size });
  else if (keep) await db.put('blobs', t.id, out);
  t.hasBlob = keep;
  // Una edición llegada durante la escritura se verá en la app, pero seguirá pendiente de grabar.
  if (S.edits[t.id]) { S.edits[t.id].fileSig = written; await saveKV('edits'); }
  Object.assign(t, { etag: '', tagsAt: Date.now() });   // el etag nuevo se apunta en la próxima sincronización
  await saveTrack(t);
  emit('library');
  return got;
}

/** Lee por rangos un archivo de la nube: pide ventanas de 64 KB y las reutiliza. */
function remoteReader(t, size, preload = null) {
  const b = t.bucketId ? buckets().find(x => x.id === t.bucketId) : buckets()[0];
  return rangeReader(objectUrl(t.cloudName, b.id), size, preload);
}
function rangeReader(url, size, preload = null) {
  const get = async (a, z) => {
    const r = await fetch(url, { headers: { Range: `bytes=${a}-${z - 1}` }, cache: 'no-store' });
    if (!r.ok) throw new Error(`respuesta ${r.status} al leer el archivo`);
    const buf = new Uint8Array(await r.arrayBuffer());
    return r.status === 206 ? buf : buf.subarray(a, z);   // si ignora el rango, llega el archivo entero
  };
  const windows = [];
  let first = preload;
  return async (a, z) => {
    z = Math.min(z, size);
    if (z <= a) return new Uint8Array(0);
    if (first) { const [pa, pz] = first; first = null; windows.push({ a: pa, d: await get(pa, Math.min(pz, size)) }); }
    for (const w of windows) if (a >= w.a && z <= w.a + w.d.length) return w.d.subarray(a - w.a, z - w.a);
    const d = await get(a, Math.min(size, Math.max(z, a + 65536)));
    windows.push({ a, d });
    if (windows.length > 6) windows.shift();
    return d.subarray(0, z - a);
  };
}
/** Qué campo no coincide entre lo que debería tener el archivo y lo leído ('' si todo está bien). */
export function mismatch(f, got) {
  const low = l => l.map(v => v.toLowerCase());
  const same = (x, y) => JSON.stringify(low(x)) === JSON.stringify(low(y));
  // los dos lados pasan por la misma separación (así «Hip-Hop/Rap» se compara igual que se lee)
  if ('genres' in f && !same(splitGenres(got.genre), splitGenres((f.genres || []).join('; ')))) return `el género (se leyó «${got.genre || ''}»)`;
  if ('moods' in f && !same(moodsFrom(splitMoods(got.mood)), f.moods || [])) return `lo que transmite (se leyó «${got.mood || ''}»)`;
  if ('title' in f && (got.title || '') !== (f.title || '')) return 'el título';
  if ('artists' in f && !same(splitArtistTag(got.artist), f.artists || [])) return 'los artistas';
  if ('album' in f && (got.album || '') !== (f.album || '')) return 'el álbum';
  if ('albumArtist' in f && (got.albumArtist || '') !== (f.albumArtist || '')) return 'el artista del álbum';
  if ('year' in f && (+(String(got.year || '').match(/\d{4}/) || [0])[0] || 0) !== (+f.year || 0)) return 'el año';
  if ('trackNo' in f && (parseInt(got.track, 10) || 0) !== (+f.trackNo || 0)) return 'el número de pista';
  return '';
}

/**
 * Lo que debería estar dentro del archivo: todo lo editado en la app (a mano o con IA), también
 * antes de que se escribiera en los archivos. Lo que la app leyó del propio archivo no se vuelve
 * a escribir: ya está en él.
 */
export function desiredTags(t) {
  return S.edits[t.id] ? tagFields(S.edits[t.id]) : {};
}

async function coverToWrite(t, fields) {
  if (!fields.coverId) return null;
  const blob = await coverBlob(fields.coverId, t);
  const cover = await imageBlob(blob) || (blob && await shrinkCover(blob, 600));
  if (!cover) throw new Error('No se encontró la imagen de la portada pendiente');
  return cover;
}

async function coverMismatch(cover, got) {
  if (!cover) return '';
  if (got.picture?.length !== cover.size) return 'la portada';
  const expected = new Uint8Array(await cover.arrayBuffer());
  return expected.every((b, i) => b === got.picture[i]) ? '' : 'la portada correcta';
}

/** Qué le falta al archivo de la nube ('' si ya tiene todo). Solo lee la parte de las etiquetas. */
export async function cloudFileGap(t) {
  const f = desiredTags(t);
  if (!Object.keys(f).length) return '';
  const expected = fileSig({ f });
  const markPending = async () => {
    const e = S.edits[t.id];
    if (e?.fileSig === expected && fileSig(e) === expected) { delete e.fileSig; await saveKV('edits'); }
  };
  const read = t.hasBlob && !t.cloudName ? blobReader(await db.get('blobs', t.id)) : remoteReader(t, t.size);
  if (!(await writableKind(read, t.fileName))) { const e = new Error('este archivo no admite escribir etiquetas (p. ej. un FLAC con una etiqueta ID3 delante)'); e.unsupported = true; throw e; }
  let cover;
  try { cover = await coverToWrite(t, f); }
  catch (e) { await markPending(); throw e; }
  const got = await readFileTags(read, t.size, t.fileName, { cover: !!cover });
  const gap = mismatch(f, got) || await coverMismatch(cover, got);
  if (gap) await markPending();
  else {
    const e = S.edits[t.id];
    if (e && e.fileSig !== expected && fileSig(e) === expected) { e.fileSig = expected; await saveKV('edits'); }
  }
  return gap;
}

/** Lo que hay ahora mismo escrito en el archivo de la canción (o null si no se puede saber). */
export async function fileTags(t, fromCloud = false) {
  if (!canWrite(t.fileName)) return null;
  if (t.hasBlob && !(fromCloud && t.cloudName && configured())) {
    const blob = await db.get('blobs', t.id);
    if (blob) return readFileTags(blobReader(blob), blob.size, t.fileName);
  }
  if (t.cloudName && configured() && t.size) return readFileTags(remoteReader(t, t.size), t.size, t.fileName);
  return null;
}

/** Archivo con los metadatos editados ya escritos (para guardarlo en el dispositivo). */
export async function taggedBlob(t, blob) {
  const e = S.edits[t.id];
  if (!e || !canWrite(t.fileName) || fileSig(e) === '[]') return blob;
  const f = tagFields(e);
  const cover = f.coverId ? await coverBlob(f.coverId, t).catch(() => null) : null;
  try { return (await writeTags(blob, t.fileName, f, cover)) || blob; } catch { return blob; }
}

// Portadas editadas: cada bucket propio con pistas afectadas conserva su imagen.
const coverName = cid => `_fiora/portadas/${cid}.jpg`;
const distinctBuckets = list => [...new Map(list.filter(Boolean).map(b => [b.id, b])).values()];

async function imageBlob(blob) {
  if (!blob?.size) return null;
  const h = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const mime = h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff ? 'image/jpeg'
    : String.fromCharCode(...h) === '\x89PNG\r\n\x1a\n' ? 'image/png' : '';
  return mime ? (blob.type === mime ? blob : blob.slice(0, blob.size, mime)) : null;
}

export async function coverBlob(cid, t = null) {
  if (!cid) return null;
  const cached = await db.get('covers', cid);
  if (!/^u[\w-]+$/.test(cid)) return cached?.size ? cached : null;
  const local = await imageBlob(cached);
  if (local) return local;
  const candidates = distinctBuckets([t?.cloudName && trackBucket(t), uploadTarget(), ...buckets()]);
  for (const b of candidates) {
    try {
      const r = await fetch(objectUrl(coverName(cid), b.id));
      const blob = r.ok && await imageBlob(await r.blob());
      if (blob) { db.put('covers', cid, blob).catch(() => {}); return blob; }
    } catch { /* puede estar en otro bucket, incluidos los de versiones anteriores */ }
  }
  return null;
}
setRemoteCover(coverBlob);

export async function uploadCover(cid, blob, tracks = []) {
  const targets = distinctBuckets(tracks.filter(ownsTrack).map(trackBucket));
  if (!targets.length && uploadTarget()) targets.push(uploadTarget());
  if (!targets.length) return false;
  const results = await Promise.allSettled(targets.map(async b => {
    const r = await fetch(objectUrl(coverName(cid), b.id, 'PUT'), { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type || 'image/jpeg' } });
    return r.ok;
  }));
  return results.every(r => r.status === 'fulfilled' && r.value);
}

/** Devuelve el archivo de audio de una pista: la copia del dispositivo o, si no hay, lo descarga. */
export async function fetchBlob(t, { remote = false } = {}) {
  if (t.hasBlob && !(remote && t.cloudName)) { const b = await db.get('blobs', t.id); if (b) return b; }
  if (t.noDownload) throw new Error('El artista no permite descargar esta canción');
  const src = t.cloudName && configured() ? objectUrl(t.cloudName, t.bucketId) : (t.dl || t.url);
  if (!src) throw new Error('Esta canción no está disponible');
  const r = await fetch(src, t.cloudName ? { cache: 'no-store' } : undefined);
  if (!r.ok) throw new Error(`Respuesta ${r.status} al descargar`);
  return r.blob();
}

/** Identificador del archivo, aunque el mismo objeto se haya conectado con dos enlaces distintos. */
export function duplicateFileKey(t) {
  if (!t.cloudName) return t.hasBlob ? JSON.stringify(['local', t.id]) : '';
  const b = trackBucket(t);
  if (!b) return '';
  if (isS3(b)) return JSON.stringify(['s3', b.endpoint, b.bucket, t.cloudName]);
  try {
    const { base, ns, bucket } = oci.target(b.url);
    return JSON.stringify(['oracle', base, ns, bucket, t.cloudName]);
  } catch { return ''; }
}

/** Lee el contenido actual: para un archivo de nube no vale una copia sin conexión antigua. */
export async function duplicateFingerprint(t) {
  let blob, etag = '';
  if (t.cloudName) {
    const b = trackBucket(t);
    if (!b) return null;
    const r = await fetch(objectUrl(t.cloudName, b.id), { cache: 'no-store' });
    if (!r.ok) throw new Error(`Respuesta ${r.status} al comprobar el archivo`);
    etag = r.headers.get('etag') || '';
    blob = await r.blob();
  } else if (t.hasBlob) {
    blob = await db.get('blobs', t.id);
  }
  if (!blob?.size) return null;
  const digest = s3.hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())));
  return { digest, etag };
}

/** Descarga una pista de la nube (o de una URL) para escucharla sin conexión. */
export async function download(t) {
  const r = await fetch(t.cloudName ? objectUrl(t.cloudName, t.bucketId) : (t.dl || t.url));
  if (!r.ok) throw new Error(`Respuesta ${r.status} al descargar`);
  const blob = await r.blob();
  navigator.storage?.persist?.().catch(() => {});
  await db.put('blobs', t.id, blob);
  t.hasBlob = true;
  if (!t.size) t.size = blob.size;
  await saveTrack(t);
  emit('library');
}
