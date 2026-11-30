// Seguridad y funcionamiento del proxy de Apple (Edge Function «itunes»), con su manejador real
// (proxy-server.mjs, :8772), la base de datos del emulador de Supabase (:8766, con el SQL del
// limitador) y Apple simulado. Peticiones HTTP directas, como haría cualquiera desde fuera.
const PROXY = process.env.PROXY || 'http://localhost:8772';
const API = process.env.API || 'http://localhost:8766';
const ORIGIN = 'http://localhost:8765';
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const login = async email => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email, password: 'secreta123' }) })).json()).access_token;
const ask = (params, { token, origin = ORIGIN, method = 'GET', headers = {} } = {}) => fetch(`${PROXY}/?${typeof params === 'string' ? params : new URLSearchParams(params)}`, {
  method, headers: { ...(origin ? { Origin: origin } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
});
const log = async () => (await fetch(`${PROXY}/__log`)).json();
const reset = () => fetch(`${PROXY}/__reset`);
const apple = mode => fetch(`${PROXY}/__apple?mode=${mode}`);
const sql = q => fetch(`${API}/__sql`, { method: 'POST', body: q }).then(r => r.json());

(async () => {
  await reset();
  const A = await login('proxy-a@example.com'), B = await login('proxy-b@example.com');
  const Q = { term: 'Rosalía DESPECHÁ', entity: 'song', country: 'es', limit: '15' };

  // --- 1. Orígenes y métodos
  let r = await ask(Q, { token: A, origin: null });
  check(r.status === 403 && !r.headers.get('access-control-allow-origin'), '1. Sin Origin: 403 (no es un proxy para cualquiera)');
  r = await ask(Q, { token: A, origin: 'https://otra-web.example' });
  check(r.status === 403 && !r.headers.get('access-control-allow-origin'), '   Otro origen: 403 y sin cabeceras CORS');
  r = await ask(Q, { origin: ORIGIN, method: 'OPTIONS' });
  check(r.status === 204 && r.headers.get('access-control-allow-origin') === ORIGIN && /authorization/.test(r.headers.get('access-control-allow-headers')) && r.headers.get('access-control-allow-methods') === 'GET, OPTIONS', '   Preflight del origen de Fiora: 204, solo GET y las cabeceras necesarias');
  r = await ask(Q, { token: A, method: 'POST' });
  check(r.status === 405, '   POST: 405');

  // --- 2. Parámetros: nada libre
  const bad = [
    [{ ...Q, callback: 'x' }, 'callback (JSONP)'], [{ ...Q, url: 'https://evil.example' }, 'url'], [{ ...Q, media: 'podcast' }, 'media'],
    [{ ...Q, attribute: 'artistTerm' }, 'attribute'], [{ ...Q, term: '' }, 'term vacío'], [{ ...Q, term: 'a'.repeat(121) }, 'term de 121 caracteres'],
    [{ ...Q, term: 'hola\u0000' }, 'carácter de control'], [{ ...Q, entity: 'podcast' }, 'entity'], [{ ...Q, entity: 'allTrack' }, 'entity allTrack'],
    [{ ...Q, limit: '50' }, 'limit 50'], [{ ...Q, limit: '1.5' }, 'limit decimal'], [{ ...Q, country: 'esp' }, 'country de 3 letras'],
    ['term=a&term=b&entity=song', 'parámetro repetido'],
  ];
  const statuses = [];
  for (const [p] of bad) statuses.push((await ask(p, { token: A })).status);
  check(statuses.every(s => s === 400), `2. Parámetros no permitidos o no válidos: 400 en los ${bad.length} casos (${bad.map(b => b[1]).join(', ')})`);
  check((await log()).log.length === 0, '   Ninguno llega a Apple');

  // --- 3. Autenticación
  const noAuth = await ask(Q);
  const badAuth = await ask(Q, { headers: { Authorization: 'Bearer no-es-un-jwt' } });
  const fake = await ask(Q, { token: 'eyJhbGciOiJub25lIn0.inventado.firma' });
  check(noAuth.status === 401 && badAuth.status === 401 && fake.status === 401, `3. Sin sesión, con un token mal formado o con uno falso: 401 (${noAuth.status}, ${badAuth.status}, ${fake.status})`);
  check(noAuth.headers.get('access-control-allow-origin') === ORIGIN, '   Los errores llevan CORS para el origen de Fiora (la app puede leerlos)');
  check((await fake.json()).code === 'session', '   Con un token falso, el error dice que es la sesión (code: session)');
  check((await log()).log.length === 0, '   Tampoco llegan a Apple');

  // --- 4. Consulta correcta: solo JSON saneado, y a Apple no le llega nada de la petición original
  r = await ask(Q, { token: A, headers: { Cookie: 'sesion=secreta', 'X-B2-Key': 'K003secretoB2', 'X-Oci-Key': 'oci-secreta', apikey: 'clave-publica' } });
  const body = await r.json();
  check(r.status === 200 && r.headers.get('access-control-allow-origin') === ORIGIN && /application\/json/.test(r.headers.get('content-type')) && r.headers.get('x-content-type-options') === 'nosniff', '4. Respuesta 200, JSON, con CORS solo para Fiora');
  const items = body.results || [];
  console.log('     ' + JSON.stringify(items));
  check(items.length === 2 && items[0].trackName === 'DESPECHÁ' && items[0].collectionName === 'MOTOMAMI +' && items[0].trackNumber === 17 && items[0].releaseDate === '2022-07-28T07:00:00Z', '   Datos de la canción: título, álbum, pista y fecha');
  const leaked = items.flatMap(Object.keys).filter(k => k !== 'artworkUrl100' && /artwork|preview|Url|Price|Explicit/i.test(k));
  check(!leaked.length, `   Sin enlaces, vistas previas ni precios (${leaked.join(', ') || 'ninguno'})`);
  check(items[0].artworkUrl100 === 'https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg' && !items.find(i => i.artistName === 'Alguien')?.artworkUrl100, '   La carátula solo si es de los servidores de imágenes de Apple (la de otra web se quita)');
  check(!items.some(i => i.trackName === 'DESPECHÁ (vídeo)') && !items.some(i => (i.trackName || '').length > 300), '   Fuera lo que no es una canción y los textos anómalos');
  const odd = items.find(i => i.artistName === 'Alguien') || {};
  check(odd.trackName === 'Hola<script>' && !('trackId' in odd) && !('releaseDate' in odd) && !('trackNumber' in odd), '   Valores no válidos (id negativo, fecha y pista imposibles, caracteres de control) se descartan');
  let L = (await log()).log;
  const call = L[0] || {};
  check(L.length === 1 && call.host === 'itunes.apple.com' && call.path === '/search', `   A Apple: una petición a itunes.apple.com/search (${L.length})`);
  check(JSON.stringify(Object.keys(call.params || {}).sort()) === '["country","entity","limit","media","term"]' && call.params.media === 'music', '   Solo con term, media=music, entity, country y limit');
  check(JSON.stringify(call.headers) === '{"accept":"application/json"}' && call.redirect === 'error' && call.credentials === 'omit', `   Sin cookies, tokens ni claves de nada (cabeceras: ${JSON.stringify(call.headers)}), sin seguir redirecciones`);

  // --- 5. Caché y deduplicación
  r = await ask({ ...Q, term: 'rosalía   despechá' }, { token: A });
  L = await log();
  check(r.status === 200 && L.log.length === 1 && L.stats.cacheHits === 1, '5. La misma búsqueda (otras mayúsculas y espacios) sale de la caché, sin preguntar a Apple');
  await reset(); await apple('delay');
  const many = await Promise.all(Array.from({ length: 5 }, () => ask(Q, { token: A })));
  L = await log();
  check(many.every(x => x.status === 200) && L.log.length === 1 && L.stats.deduped === 4, `   Cinco búsquedas iguales a la vez: una sola a Apple (${L.log.length}), las otras esperan esa respuesta`);

  // --- 6. Respuestas de Apple que no se aceptan
  const upstream = {};
  for (const m of ['html', 'jsonp', 'huge', 'notjson']) { await reset(); await apple(m); upstream[m] = (await ask(Q, { token: A })).status; }
  check(Object.values(upstream).every(s => s === 502), `6. Si Apple no devuelve JSON válido (HTML, JSONP, demasiado grande, roto): 502 (${JSON.stringify(upstream)})`);
  await reset(); await apple('slow');
  let t0 = Date.now(); r = await ask(Q, { token: A });
  check(r.status === 504 && Date.now() - t0 < 10000, `   Apple no contesta: 504 a los ${((Date.now() - t0) / 1000).toFixed(1)} s (no se queda colgado)`);
  await reset(); await apple('limit');
  r = await ask(Q, { token: A });
  check(r.status === 503 && r.headers.get('retry-after') === '60' && /Retry-After/.test(r.headers.get('access-control-expose-headers')), '   Apple limita (403): 503 con Retry-After: 60, legible desde Fiora');
  await apple('ok');
  r = await ask({ ...Q, term: 'otra búsqueda' }, { token: A });
  check(r.status === 503 && (await log()).log.length === 1, '   Durante ese minuto no se le vuelve a preguntar a Apple');

  // --- 6b. Proyectos con claves nuevas: sin clave pública en la función, se usa la que envía Fiora
  await fetch(`${PROXY}/__reset?nokey=1`);
  r = await ask({ ...Q, term: 'con clave del navegador' }, { token: A, headers: { apikey: 'sb_publishable_prueba_1234567890' } });
  check(r.status === 200, '6b. Sin clave pública configurada, usa la clave sb_publishable_ que envía Fiora');
  r = await ask({ ...Q, term: 'sin ninguna clave' }, { token: A, headers: { apikey: 'no-es-una-clave' } });
  const nk = await r.json();
  check(r.status === 500 && nk.code === 'key' && /FIORA_PUBLIC_KEY/.test(nk.error), `   Sin ninguna clave válida, lo dice claramente («${nk.error}»)`);

  // --- 6e. Lista de canciones de un disco (?src=lookup): una consulta para todo el disco
  await fetch(`${PROXY}/__reset`);
  r = await ask({ src: 'lookup', id: '1', country: 'es' }, { token: A });
  const lk = (await r.json()).results || [];
  L = await log();
  const lkCall = L.log.find(x => x.path === '/lookup') || {};
  check(r.status === 200 && lk.length === 3 && lk[0].wrapperType === 'collection' && lk.filter(x => x.wrapperType === 'track').map(x => x.trackName).join() === 'SAOKO,CANDY', `6e. Lista de canciones de un disco: el disco y sus canciones (${lk.map(x => x.trackName || x.collectionName).join(', ')})`);
  check(!lk.some(x => 'previewUrl' in x || 'collectionViewUrl' in x), '   Saneada: sin enlaces ni vistas previas, y fuera lo que no es una canción');
  check(lkCall.host === 'itunes.apple.com' && JSON.stringify(Object.keys(lkCall.params).sort()) === '["country","entity","id","limit"]' && lkCall.params.entity === 'song' && lkCall.params.limit === '200' && lkCall.redirect === 'error', `   A Apple: /lookup con id, entity=song, country y limit=200, sin redirecciones (${JSON.stringify(lkCall.params)})`);
  r = await ask({ src: 'lookup', id: '1', country: 'es' }, { token: A });
  check(r.status === 200 && (await log()).log.filter(x => x.path === '/lookup').length === 1, '   La segunda vez sale de la caché');
  const lkBad = [];
  for (const p of [{ src: 'lookup', id: 'abc' }, { src: 'lookup', id: '0' }, { src: 'lookup', id: '1234567890123' }, { src: 'lookup', id: '1', entity: 'album' }, { src: 'lookup', id: '1', term: 'x' }, { src: 'lookup' }, 'src=lookup&id=1&id=2', { src: 'lookup', id: '1', country: 'esp' }]) lkBad.push((await ask(p, { token: A })).status);
  check(lkBad.every(x => x === 400) && (await log()).log.filter(x => x.path === '/lookup').length === 1, `   id no numérico, cero, demasiado largo, repetido, o parámetros de más: 400 sin salir a Apple (${lkBad.join(', ')})`);
  check((await ask({ src: 'lookup', id: '1' })).status === 401, '   Sin sesión: 401');

  // --- 6d. Carátulas de Apple a través de la función (?src=art)
  await fetch(`${PROXY}/__reset`);
  const ART_URL = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/ab/cd/x.jpg/100x100bb.jpg';
  r = await ask({ src: 'art', url: ART_URL }, { token: A, headers: { Cookie: 'sesion=secreta', 'X-B2-Key': 'K003secreto' } });
  const img = Buffer.from(await r.arrayBuffer());
  L = await log();
  const artCall = L.log.find(x => x.art) || {};
  check(r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && img[0] === 0xff && img[1] === 0xd8 && r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('access-control-allow-origin') === ORIGIN, '6d. Carátula de Apple a través de la función: JPEG, con nosniff y CORS solo para Fiora');
  check(artCall.path === '/image/thumb/Music/v4/ab/cd/x.jpg/600x600bb.jpg' && artCall.redirect === 'error' && artCall.credentials === 'omit' && !Object.keys(artCall.headers).some(h => /cookie|authorization|b2|apikey/i.test(h)), `   Se pide a 600 px, sin seguir redirecciones y sin ninguna cabecera de la petición original (${JSON.stringify(artCall.headers)})`);
  r = await ask({ src: 'art', url: ART_URL }, { token: A });
  check(r.status === 200 && (await log()).log.filter(x => x.art).length === 1, '   La segunda vez sale de la caché');
  const artBad = [];
  for (const u of ['https://evil.example/image/thumb/x/100x100bb.jpg', 'https://is1-ssl.mzstatic.com.evil.example/image/thumb/x/100x100bb.jpg', 'http://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg',
    'https://is1-ssl.mzstatic.com/image/thumb/../../x/100x100bb.jpg', 'https://is1-ssl.mzstatic.com/otra/ruta/x.jpg', 'https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg?redirect=evil', 'https://localhost/image/thumb/x/100x100bb.jpg']) artBad.push((await ask({ src: 'art', url: u }, { token: A })).status);
  artBad.push((await ask({ src: 'art', url: ART_URL, extra: '1' }, { token: A })).status);
  check(artBad.every(x => x === 400) && !(await log()).log.some(x => x.art && !/^\/image\/thumb\/Music/.test(x.path)), `   Otras webs, http, rutas con «..», otros caminos, parámetros o hosts parecidos: 400 sin salir a ningún sitio (${artBad.join(', ')})`);
  check((await ask({ src: 'art', url: ART_URL })).status === 401, '   Sin sesión: 401');
  const artUp = {};
  for (const m of ['html', 'big', 'fake', 'missing']) { await fetch(`${PROXY}/__reset`); await fetch(`${PROXY}/__art?mode=${m}`); artUp[m] = (await ask({ src: 'art', url: ART_URL }, { token: A })).status; }
  check(artUp.html === 502 && artUp.big === 502 && artUp.fake === 502 && artUp.missing === 404, `   Lo que no es una imagen JPEG/PNG de verdad, o pesa más de 1 MB, se rechaza; si no existe, 404 (${JSON.stringify(artUp)})`);

  // --- 6c. MusicBrainz a través de la función (cuando al navegador lo rechaza)
  await fetch(`${PROXY}/__reset`);
  const MBQ = { src: 'mb', type: 'recording', query: 'recording:"Canción Escondida" AND artist:"Grupo Raro"', limit: '8' };
  r = await ask(MBQ, { token: A });
  const mbBody = await r.json();
  L = await log();
  const mbCall = L.log.find(x => x.mb) || {};
  check(r.status === 200 && mbBody.recordings?.[0]?.releases?.[0]?.['release-group']?.title === 'Rarezas', '6c. MusicBrainz a través de la función: la grabación y su disco');
  check(mbCall.host === 'musicbrainz.org' && mbCall.path === '/ws/2/recording/' && /^Fiora\/1\.0 /.test(mbCall.headers['user-agent'] || '') && JSON.stringify(Object.keys(mbCall.params).sort()) === '["fmt","limit","query"]', `   Se identifica como Fiora (User-Agent «${mbCall.headers['user-agent']}») y solo envía query, fmt y limit`);
  const rec = mbBody.recordings[0];
  check(!('id' in rec) && !('length' in rec) && !('sort-name' in rec['artist-credit'][0].artist) && !('status' in rec.releases[0]), '   Solo los campos que usa Fiora');
  r = await ask({ ...MBQ, type: 'release-group', query: 'releasegroup:"Rarezas"' }, { token: A });
  const rg = (await r.json())['release-groups'];
  check(rg.length === 1 && rg[0].id === '11111111-2222-3333-4444-555555555555', '   Los identificadores que no son de MusicBrainz se descartan');
  L = await log();
  const mbAt = L.log.filter(x => x.mb).map(x => x.at);
  check(mbAt.length === 2 && mbAt[1] - mbAt[0] >= 1000, `   Como mucho una consulta por segundo a MusicBrainz (${mbAt[1] - mbAt[0]} ms entre ellas)`);
  const mbBad = [];
  for (const p of [{ ...MBQ, type: 'artist' }, { ...MBQ, type: 'release' }, { ...MBQ, path: '../x' }, { ...MBQ, query: '' }, { ...MBQ, limit: '100' }, { ...MBQ, url: 'https://x' }]) mbBad.push((await ask(p, { token: A })).status);
  check(mbBad.every(x => x === 400), `   Otros tipos, parámetros o rutas: 400 (${mbBad.join(', ')})`);
  check((await ask(MBQ)).status === 401, '   Sin sesión: 401');
  await fetch(`${PROXY}/__mb?mode=limit`);
  r = await ask({ ...MBQ, query: 'recording:"Otra"' }, { token: A });
  check(r.status === 503 && (await r.json()).code === 'mb', '   Si MusicBrainz también limita a la función: 503 con su causa');

  // --- 7. Límites (en la base de datos, por persona y en total)
  await reset(); await sql('delete from public.itunes_usage');
  while (new Date().getSeconds() > 35) await sleep(1000);         // que la prueba no cruce el cambio de minuto
  const st = [];
  for (let i = 1; i <= 19; i++) st.push((await ask({ ...Q, term: `búsqueda ${i}` }, { token: A })).status);
  L = await log();
  check(st.slice(0, 18).every(s => s === 200) && st[18] === 429 && L.log.length === 18, `7. Hacia Apple, como mucho 18 por minuto: la 19.ª da 429 y no llega a Apple (${L.log.length} a Apple)`);
  r = await ask({ ...Q, term: 'búsqueda 3' }, { token: A });
  check(r.status === 200, '   Lo que ya está en caché sigue funcionando (no gasta cupo de Apple)');
  const sb = [];
  for (let i = 0; i < 31; i++) sb.push((await ask({ ...Q, term: 'búsqueda 3' }, { token: B })).status);
  r = await ask({ ...Q, term: 'búsqueda 3' }, { token: B });
  check(sb.slice(0, 30).every(s => s === 200) && sb[30] === 429 && Number(r.headers.get('retry-after')) > 0, `   Por persona, como mucho 30 por minuto (también desde la caché): la 31.ª da 429 con Retry-After ${r.headers.get('retry-after')} s`);
  const rows = await sql('select bucket from public.itunes_usage order by 1');
  check(rows.every(x => /^(global:m|u:[0-9a-f-]{36}:[md])$/.test(x.bucket)), '   La base de datos solo guarda contadores por minuto y día (ni búsquedas ni correos)');

  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
