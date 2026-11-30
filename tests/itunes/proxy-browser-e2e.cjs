// Cadena completa en el navegador: Fiora (covers.js) → Edge Function «itunes» con su manejador real
// (proxy-server.mjs, :8772) → límite en la base de datos del emulador de Supabase (:8766) → Apple
// simulado. Comprueba también que la CSP sigue siendo restrictiva y que no se ejecuta nada de Apple.
// Necesita la app en :8765, el emulador en :8766 (con el SQL del limitador) y el proxy en :8772.
const { chromium } = require('playwright');

const APP = process.env.APP || 'http://localhost:8765/';
const API = process.env.API || 'http://localhost:8766';
const PROXY = process.env.PROXY || 'http://localhost:8772';
const SB = 'https://rabhgmnjvxwlttlviywc.supabase.co';
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };
const plog = async () => (await fetch(`${PROXY}/__log`)).json();

(async () => {
  await fetch(`${PROXY}/__reset`);
  await fetch(`${API}/__sql`, { method: 'POST', body: 'delete from public.itunes_usage' });
  const b = await chromium.launch();
  const errs = [], toProxy = [], direct = [], scripts = [];
  let mbDirect = 'ok', mbDirectCalls = 0;
  const setup = async ctx => {
    await ctx.route(SB + '/**', async route => { try { await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(SB, API) }) }); } catch { await route.abort('failed').catch(() => {}); } });
    // La Edge Function: se reenvía tal cual (cabeceras incluidas) al manejador real.
    await ctx.route(url => url.href.startsWith(`${SB}/functions/v1/itunes`), async route => {
      const u = new URL(route.request().url());
      toProxy.push({ method: route.request().method(), q: u.search });
      await route.fulfill({ response: await route.fetch({ url: `${PROXY}/${u.search}` }) });
    });
    await ctx.route(url => /(^|\.)(itunes\.apple\.com|mzstatic\.com)$/.test(url.hostname), route => { direct.push(route.request().url()); route.abort('failed'); });
    // MusicBrainz directo: no conoce nada (contesta vacío) o, con mbDirect = 'limit', rechaza (503).
    await ctx.route('https://musicbrainz.org/**', route => {
      mbDirectCalls++;
      if (mbDirect === 'limit') return route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
      route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"recordings":[],"release-groups":[]}' });
    });
    await ctx.route(/piped|kavin\.rocks|coverartarchive/, route => route.abort('failed'));
  };
  const ctx = await b.newContext();
  await setup(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  page.on('request', r => { if (r.resourceType() === 'script' && !r.url().startsWith(APP)) scripts.push(r.url()); });
  await page.goto(APP + '#/inicio');
  await page.waitForFunction(() => !!document.querySelector('#view'));
  await page.evaluate(async () => (await import('./js/account.js')).signIn('cadena@example.com', 'secreta123'));

  // --- 1. Álbum de una canción, con Apple a través del proxy
  const r1 = await page.evaluate(async () => (await import('./js/covers.js')).albumOf({ title: 'DESPECHÁ', artist: 'ROSALÍA' }));
  let L = await plog();
  check(r1?.album === 'MOTOMAMI +' && r1.from === 'apple' && r1.trackNo === 17 && r1.year === 2022, `1. Álbum identificado por Apple a través del proxy: ${JSON.stringify(r1)}`);
  check(toProxy.filter(x => x.method === 'GET').length === 1, '   Una sola consulta al proxy');
  // (Playwright no deja ver el preflight del navegador: se comprueba con las mismas cabeceras que manda Fiora)
  const pre = await fetch(`${PROXY}/?term=x&entity=song`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:8765', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'apikey,authorization' } });
  const allowH = pre.headers.get('access-control-allow-headers') || '';
  check(pre.status === 204 && pre.headers.get('access-control-allow-origin') === 'http://localhost:8765' && /apikey/.test(allowH) && /authorization/.test(allowH), '   El preflight CORS con las cabeceras de Fiora (apikey, authorization) se acepta');
  check(L.log.length === 1 && JSON.stringify(L.log[0].headers) === '{"accept":"application/json"}', `   A Apple llega una petición limpia (cabeceras: ${JSON.stringify(L.log[0]?.headers)})`);
  check(!direct.length && !scripts.length, `   Nada directo a Apple ni scripts de fuera (${direct.length}, ${scripts.length})`);

  // --- 2. Caché en el dispositivo y consultas iguales compartidas
  const before = toProxy.length;
  const r2 = [await page.evaluate(async () => (await import('./js/covers.js')).albumOf({ title: 'DESPECHÁ', artist: 'ROSALÍA' }))];
  check(r2[0]?.album === 'MOTOMAMI +' && toProxy.length === before, '2. La misma búsqueda sale de la caché del dispositivo, sin volver al proxy');
  r2.push(await page.evaluate(async () => (await import('./js/covers.js')).titleOf({ title: 'despecha', artist: 'ROSALÍA' })));
  check(r2[1]?.title === 'DESPECHÁ' && r2[1].from === 'apple', '   (y sirve también para el título oficial: «despecha» → «DESPECHÁ»)');
  await fetch(`${PROXY}/__reset`);
  const n0 = toProxy.filter(x => x.method === 'GET').length;
  await page.evaluate(async () => { const c = await import('./js/covers.js'); await Promise.all([1, 2, 3].map(() => c.albumOf({ title: 'Hola', artist: 'Nadie' }))); });
  check(toProxy.filter(x => x.method === 'GET').length - n0 === 1, '   Tres búsquedas iguales a la vez: una sola consulta al proxy');

  // --- 2b. Portada de Apple a través de la función (búsqueda y carátula)
  const cov = await page.evaluate(async () => { const c = await import('./js/covers.js'); c.resetTrouble(); const r = await c.find([{ album: 'MOTOMAMI +', artist: 'ROSALÍA', title: 'DESPECHÁ' }], { direct: true }); return r ? { from: r.from, type: r.blob.type, size: r.blob.size } : { t: c.troubles() }; });
  L = await plog();
  const artReq = L.log.find(x => x.art);
  check(cov?.from === 'apple' && cov.type === 'image/jpeg' && cov.size > 500, `2b. Portada de Apple, buscada y descargada a través de la función (${JSON.stringify(cov)})`);
  check(artReq && /\/600x600bb\.jpg$/.test(artReq.path) && !direct.length, '   La carátula se pide a 600 px desde la función; el navegador no contacta con Apple');

  // --- 3. El límite de la base de datos llega hasta Fiora: deja descansar a Apple y sigue sin él
  await fetch(`${API}/__sql`, { method: 'POST', body: "update public.itunes_usage set hits = 18 where bucket = 'global:m'" });
  const r3 = await page.evaluate(async () => { const c = await import('./js/covers.js'); c.resetTrouble(); const a = await c.albumOf({ title: 'Otra', artist: 'Distinta' }); return { a, t: c.troubles() }; });
  L = await plog();
  check(r3.a === null && r3.t.some(x => /Apple \(Apple admite pocas consultas por minuto/.test(x)) && !L.log.some(x => /Distinta/.test(x.params.term)), `3. Cupo de Apple agotado (18/min): el proxy no consulta a Apple y Fiora lo explica (${r3.t.join(', ')})`);
  const n1 = toProxy.length;
  await page.evaluate(async () => (await import('./js/covers.js')).albumOf({ title: 'Otra más', artist: 'Distinta' }));
  check(toProxy.length === n1, '   Y durante el descanso no vuelve a preguntar');

  // --- 3b. MusicBrainz rechaza al navegador (503): la búsqueda se repite a través de la función
  mbDirect = 'limit';
  await new Promise(r => setTimeout(r, 1500));
  const r3b = await page.evaluate(async () => { const c = await import('./js/covers.js'); c.resetTrouble(); const a = await c.albumOf({ title: 'Canción Escondida', artist: 'Grupo Raro' }); return { a, t: c.troubles() }; });
  L = await plog();
  check(r3b.a?.album === 'Rarezas' && r3b.a.from === 'musicbrainz' && !r3b.t.some(x => /MusicBrainz/.test(x)), `3b. MusicBrainz rechaza al navegador y el álbum sale igualmente, a través de la función (${JSON.stringify(r3b.a)})`);
  check(L.log.some(x => x.mb && /^Fiora\//.test(x.headers['user-agent'] || '')), '   La función hace la búsqueda identificándose como Fiora');
  const directBefore = mbDirectCalls;
  await page.evaluate(async () => (await import('./js/covers.js')).albumOf({ title: 'Canción Escondida', artist: 'Grupo Raro', album: 'Rarezas' }).catch(() => null));
  check(mbDirectCalls === directBefore, '   Después, durante un rato, va directamente por la función (sin volver a chocar con el bloqueo)');

  mbDirect = 'ok';
  // --- 3c. «Comprobar catálogos»: una prueba real de cada fuente desde el dispositivo
  await fetch(`${API}/__sql`, { method: 'POST', body: 'delete from public.itunes_usage' });
  await fetch(`${PROXY}/__reset`);
  mbDirect = 'ok';
  const diag = await page.evaluate(async () => (await import('./js/covers.js')).diagnose());
  console.log('     ' + diag.map(d => `${d.ok ? '✓' : '✕'} ${d.name}: ${d.detail}`).join('\n     '));
  const dn = n => diag.find(d => d.name.startsWith(n)) || {};
  check(diag.length === 6 && dn('Apple (búsqueda').ok === false && /Apple no devolvió nada/.test(dn('Apple (búsqueda').detail), '3c. Comprobar catálogos: seis fuentes; Apple sin resultados para la prueba lo dice');
  check(dn('MusicBrainz (directo').ok && dn('MusicBrainz (a través').ok, '   MusicBrainz directo y a través de la función, comprobados por separado');
  check(dn('YouTube Music').ok === false && /Piped/.test(dn('YouTube Music').detail), '   Piped caído: lo dice');
  check(diag.every(d => typeof d.ms === 'number' && d.detail), '   Cada fuente con su motivo y su tiempo');

  // --- 4. Sin sesión no se usa (y el proxy no lo permitiría)
  const ctx2 = await b.newContext();
  await setup(ctx2);
  const p2 = await ctx2.newPage();
  await p2.goto(APP + '#/inicio');
  const n2 = toProxy.length;
  const r4 = await p2.evaluate(async () => (await import('./js/covers.js')).albumOf({ title: 'DESPECHÁ', artist: 'ROSALÍA' }));
  check(r4 === null && toProxy.length === n2, '4. Sin sesión, Fiora no llama al proxy');
  const raw = await fetch(`${PROXY}/?term=x&entity=song`, { headers: { Origin: 'http://localhost:8765' } });
  check(raw.status === 401, '   y el proxy rechaza a quien llame sin sesión (401)');

  // --- 5. La política de seguridad sigue igual de cerrada
  const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
  const scriptSrc = (/script-src ([^;]+)/.exec(csp) || [])[1];
  check(scriptSrc === "'self'" && !/itunes|apple|unsafe-eval/.test(csp), `5. CSP: script-src '${scriptSrc}' (sin Apple, sin eval)`);
  const tags = await page.evaluate(() => [...document.querySelectorAll('script[src]')].map(s => s.src).filter(s => !s.startsWith(location.origin)));
  check(!tags.length, '   Ninguna etiqueta script de fuera en la página');

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.join(' | ')}` : ''));
  await b.close();
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
