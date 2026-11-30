// Simula, en las pruebas del navegador, la Edge Function «itunes» (el proxy de Apple), con su mismo
// contrato: GET {SB}/functions/v1/itunes?term&entity&country&limit con la sesión → JSON {results}, o un
// error con Retry-After. El manejador real se prueba aparte (proxy-e2e.cjs) y en proxy-browser-e2e.cjs.
//   answer({term, entity, id, auth}) → [resultados] | {status, retry}   (entity 'lookup': canciones del disco `id`)
//   answerMb({type, query}) → respuesta de MusicBrainz | null (null: 503, como si también limitara)
//   answerArt({url}) → Buffer con la imagen | null (404) — carátulas de Apple a través de la función (?src=art)
exports.routeItunes = (ctx, SB, answer, answerMb = null, answerArt = null) => ctx.route(url => url.href.startsWith(`${SB}/functions/v1/itunes`), async route => {
  const req = route.request(), h = req.headers();
  const cors = { 'Access-Control-Allow-Origin': h.origin || '*', 'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Expose-Headers': 'Retry-After', Vary: 'Origin' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const u = new URL(req.url());
  if (u.searchParams.get('src') === 'art') {
    const img = answerArt ? await answerArt({ url: u.searchParams.get('url') || '' }) : null;
    if (img) return route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: img });
    return route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: 'Apple no tiene esa carátula', code: 'art' }) });
  }
  // Búsquedas de MusicBrainz a través de la función (?src=mb): por defecto, «MusicBrainz también limita».
  if (u.searchParams.get('src') === 'mb') {
    const mbOut = answerMb ? await answerMb({ type: u.searchParams.get('type'), query: u.searchParams.get('query') || '' }) : null;
    if (mbOut) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(mbOut) });
    return route.fulfill({ status: 503, contentType: 'application/json', headers: { ...cors, 'Retry-After': '5' }, body: JSON.stringify({ error: 'MusicBrainz también limita al servidor', code: 'mb' }) });
  }
  // Lista de canciones de un disco (?src=lookup&id=…): se pregunta a `answer` con entity 'lookup' y su id.
  const lookup = u.searchParams.get('src') === 'lookup';
  const out = await answer({ term: u.searchParams.get('term') || '', entity: lookup ? 'lookup' : u.searchParams.get('entity') || '', id: u.searchParams.get('id') || '', auth: h.authorization || '' });
  if (out && !Array.isArray(out)) {
    return route.fulfill({ status: out.status, contentType: 'application/json', headers: { ...cors, ...(out.retry ? { 'Retry-After': String(out.retry) } : {}) }, body: JSON.stringify({ error: 'simulado' }) });
  }
  return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ results: out || [] }) });
});
