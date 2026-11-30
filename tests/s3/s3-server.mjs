// Emulador mínimo de una nube compatible con S3 (y de la API nativa de Backblaze B2 para las claves),
// para las pruebas. Comprueba de verdad la firma AWS SigV4 de las URL prefirmadas (como un servidor real),
// la caducidad y los permisos de cada clave. Estilo de ruta: /{bucket}/{objeto}.
//   GET /{bucket}/?list-type=2  listar (XML, con paginación)     GET/PUT/DELETE /{bucket}/{objeto}
//   /b2api/v2/b2_authorize_account, b2_list_buckets, b2_create_key, b2_list_keys, b2_delete_key
//   /__reset, /__log, /__put/{objeto} (sembrar sin firma), /__key (crear clave directamente), /__cors?on=0|1
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = +process.env.PORT || 8771;
const BUCKET = 'musica';
const MASTER = { keyId: 'maestra0001', secret: 'SecretoMaestro/0001+abc' };
let objects, keys, log, cors, enforceIfMatch;
function reset() {
  objects = new Map();
  keys = new Map([
    ['escritura0001', { secret: 'SecretoEscritura/0001', rw: true, name: 'escritura' }],
    ['lectura0001', { secret: 'SecretoLectura/0001', rw: false, name: 'lectura' }],
  ]);
  log = []; cors = true; enforceIfMatch = true;
}
reset();
const uri = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const hmac = (k, m) => crypto.createHmac('sha256', k).update(m).digest();
const sha = m => crypto.createHash('sha256').update(m).digest('hex');
const xmlErr = (res, status, code) => { res.writeHead(status, { 'Content-Type': 'application/xml' }); res.end(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${code}</Message></Error>`); };

/** Comprueba la firma de una URL prefirmada. Devuelve la clave o un código de error. */
function verify(req, u) {
  const q = u.searchParams, cred = q.get('X-Amz-Credential') || '';
  const [keyId, day, region, service] = cred.split('/');
  const k = keys.get(keyId);
  if (!k || (k.expires && k.expires < Date.now())) return 'InvalidAccessKeyId';
  const amzDate = q.get('X-Amz-Date') || '';
  const when = Date.parse(`${amzDate.slice(0, 4)}-${amzDate.slice(4, 6)}-${amzDate.slice(6, 8)}T${amzDate.slice(9, 11)}:${amzDate.slice(11, 13)}:${amzDate.slice(13, 15)}Z`);
  if (!when || when + (+q.get('X-Amz-Expires') || 0) * 1000 < Date.now()) return 'AccessDenied';   // caducada
  const params = [...q.entries()].filter(([n]) => n !== 'X-Amz-Signature').map(([n, v]) => [uri(n), uri(v)]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const canonical = [req.method, u.pathname, params.map(([n, v]) => `${n}=${v}`).join('&'), `host:${req.headers.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha(canonical)].join('\n');
  let sk = hmac('AWS4' + k.secret, day);
  for (const p of [region, service, 'aws4_request']) sk = hmac(sk, p);
  return hmac(sk, toSign).toString('hex') === q.get('X-Amz-Signature') ? k : 'SignatureDoesNotMatch';
}
const body = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const json = (res, status, j) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host}`);
  if (cors && !u.pathname.startsWith('/__')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, HEAD, POST');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Length, Content-Range');
  }
  if (u.pathname.startsWith('/__')) res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') { res.writeHead(cors ? 204 : 403); return res.end(); }
  // ---- ayudas de las pruebas
  if (u.pathname === '/__reset') { reset(); return json(res, 200, { ok: true }); }
  if (u.pathname === '/__log') return json(res, 200, { log, objects: [...objects].map(([n, o]) => [n, o.data.length]), keys: [...keys].map(([id, k]) => ({ id, rw: k.rw, name: k.name })) });
  if (u.pathname === '/__cors') { cors = u.searchParams.get('on') !== '0'; return json(res, 200, { cors }); }
  if (u.pathname === '/__if-match') { enforceIfMatch = u.searchParams.get('on') !== '0'; return json(res, 200, { enforceIfMatch }); }
  if (u.pathname === '/__key') { const id = 'ro' + crypto.randomBytes(4).toString('hex'); const secret = crypto.randomBytes(12).toString('base64'); keys.set(id, { secret, rw: u.searchParams.get('rw') === '1', name: 'a mano' }); return json(res, 200, { keyId: id, secret }); }
  if (u.pathname.startsWith('/__put/')) {
    const name = decodeURIComponent(u.pathname.slice(7)), data = await body(req);
    objects.set(name, { data, type: req.headers['content-type'] || 'application/octet-stream', etag: crypto.createHash('md5').update(data).digest('hex'), modified: new Date() });
    return json(res, 200, { ok: true });
  }
  // ---- API nativa de Backblaze B2 (claves)
  if (u.pathname.startsWith('/b2api/v2/')) {
    const call = u.pathname.slice(10);
    if (call === 'b2_authorize_account') {
      const [id, secret] = Buffer.from((req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(':');
      log.push(`B2 authorize ${id}`);
      if (id !== MASTER.keyId || secret !== MASTER.secret) return json(res, 401, { code: 'unauthorized', message: 'bad key' });
      return json(res, 200, { accountId: 'cuenta1', apiUrl: `http://${req.headers.host}`, authorizationToken: 'token-maestro', s3ApiUrl: `http://${req.headers.host}` });
    }
    if (req.headers.authorization !== 'token-maestro') return json(res, 401, { code: 'unauthorized', message: 'bad token' });
    const j = JSON.parse((await body(req)).toString() || '{}');
    log.push(`B2 ${call}`);
    if (call === 'b2_list_buckets') return json(res, 200, { buckets: j.bucketName === BUCKET ? [{ bucketId: 'bucket-1', bucketName: BUCKET }] : [] });
    if (call === 'b2_create_key') {
      const id = '003ro' + crypto.randomBytes(5).toString('hex'), secret = 'K003' + crypto.randomBytes(14).toString('base64').replace(/[^A-Za-z0-9]/g, 'x');
      const rw = (j.capabilities || []).some(c => /write|delete/i.test(c));
      keys.set(id, { secret, rw, name: j.keyName, bucketId: j.bucketId, capabilities: j.capabilities, expires: j.validDurationInSeconds ? Date.now() + j.validDurationInSeconds * 1000 : 0 });
      return json(res, 200, { applicationKeyId: id, applicationKey: secret, keyName: j.keyName, capabilities: j.capabilities, bucketId: j.bucketId, expirationTimestamp: keys.get(id).expires || null });
    }
    if (call === 'b2_list_keys') return json(res, 200, { keys: [...keys].filter(([, k]) => k.bucketId).map(([id, k]) => ({ applicationKeyId: id, keyName: k.name, capabilities: k.capabilities, bucketId: k.bucketId, expirationTimestamp: k.expires || null })), nextApplicationKeyId: null });
    if (call === 'b2_delete_key') { const ok = keys.delete(j.applicationKeyId); return ok ? json(res, 200, { applicationKeyId: j.applicationKeyId }) : json(res, 400, { code: 'bad_request', message: 'no existe' }); }
    return json(res, 404, { code: 'not_found' });
  }
  // ---- S3
  const m = /^\/([^/]+)\/(.*)$/.exec(u.pathname);
  if (!m || decodeURIComponent(m[1]) !== BUCKET) return xmlErr(res, 404, 'NoSuchBucket');
  const key = verify(req, u);
  const name = m[2].split('/').map(decodeURIComponent).join('/');
  log.push(`S3 ${req.method} ${name || '(lista)'} ${typeof key === 'string' ? key : key.name}`);
  if (typeof key === 'string') return xmlErr(res, 403, key);
  if (!name && req.method === 'GET') {
    const max = +u.searchParams.get('max-keys') || 1000, start = u.searchParams.get('continuation-token') || '';
    const all = [...objects.keys()].sort().filter(n => !start || n > start), page = all.slice(0, Math.min(max, +process.env.PAGE || 1000)), more = all.length > page.length;
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    return res.end(`<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>${BUCKET}</Name><KeyCount>${page.length}</KeyCount><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${esc(page[page.length - 1])}</NextContinuationToken>` : ''}${page.map(n => { const o = objects.get(n); return `<Contents><Key>${esc(n)}</Key><LastModified>${o.modified.toISOString()}</LastModified><ETag>"${o.etag}"</ETag><Size>${o.data.length}</Size></Contents>`; }).join('')}</ListBucketResult>`);
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    const o = objects.get(name);
    if (!o) return xmlErr(res, 404, 'NoSuchKey');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      const a = +range[1], z = Math.min(o.data.length - 1, range[2] ? +range[2] : o.data.length - 1);
      res.writeHead(206, { 'Content-Type': o.type, 'Content-Range': `bytes ${a}-${z}/${o.data.length}`, 'Content-Length': z - a + 1, ETag: `"${o.etag}"`, 'Accept-Ranges': 'bytes' });
      return res.end(req.method === 'HEAD' ? undefined : o.data.subarray(a, z + 1));
    }
    res.writeHead(200, { 'Content-Type': o.type, 'Content-Length': o.data.length, ETag: `"${o.etag}"`, 'Accept-Ranges': 'bytes' });
    return res.end(req.method === 'HEAD' ? undefined : o.data);
  }
  if (!key.rw) return xmlErr(res, 403, 'AccessDenied');
  if (req.method === 'PUT') {
    const data = await body(req);
    objects.set(name, { data, type: req.headers['content-type'] || 'application/octet-stream', etag: crypto.createHash('md5').update(data).digest('hex'), modified: new Date() });
    res.writeHead(200, { ETag: `"${objects.get(name).etag}"` }); return res.end();
  }
  if (req.method === 'DELETE') {
    if (enforceIfMatch && req.headers['if-match'] && req.headers['if-match'] !== `"${objects.get(name)?.etag}"`) return xmlErr(res, 412, 'PreconditionFailed');
    objects.delete(name); res.writeHead(204); return res.end();
  }
  xmlErr(res, 405, 'MethodNotAllowed');
}).listen(PORT, () => console.log(`S3 de prueba en :${PORT}`));
