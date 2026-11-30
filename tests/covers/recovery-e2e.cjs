// Catálogos que fallan y se recuperan (portadas, álbumes y títulos). Cuando Apple, MusicBrainz o los
// servidores de Piped limitan las consultas, a menudo contestan sin las cabeceras CORS y el navegador lo
// ve como un fallo de red. Antes eso apagaba Apple y YouTube Music hasta recargar la app; ahora descansan
// un rato y se vuelven a probar, y MusicBrainz se reintenta con espera y se va más despacio. Todo simulado.
// Necesita la app en :8765 y ffmpeg.
const { chromium } = require('playwright');
const { routeItunes } = require('../itunes/mock.cjs');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const APP = process.env.APP || 'http://localhost:8765/';
const API = process.env.API || 'http://localhost:8766';
const SB = 'https://rabhgmnjvxwlttlviywc.supabase.co';
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fiora-recuperar-'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=400x400', '-frames:v', '1', path.join(DIR, 'p.png')]);
const PNG = fs.readFileSync(path.join(DIR, 'p.png'));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext();
  const errs = [], calls = { apple: 0, mb: 0, piped: 0 };
  const mode = { apple: 'fail-once', mb: 'fail-twice', piped: 'down' };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  await ctx.route(SB + '/**', async route => { try { await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(SB, API) }) }); } catch { await route.abort('failed').catch(() => {}); } });
  // Apple a través del proxy: la primera vez contesta que Apple está limitando (503, Retry-After 60).
  await routeItunes(ctx, SB, ({ term }) => {
    calls.apple++;
    if (mode.apple === 'fail-once') { mode.apple = 'ok'; return { status: 503, retry: 60 }; }
    return /DESPECHÁ/.test(term) ? [{ trackName: 'DESPECHÁ', artistName: 'ROSALÍA', collectionName: 'MOTOMAMI +', releaseDate: '2022-07-28T00:00:00Z', trackNumber: 17 }] : [];
  });
  await ctx.route('https://musicbrainz.org/**', route => {
    calls.mb++;
    if (mode.mb === 'down' || (mode.mb === 'fail-twice' && calls.mb <= 2)) return route.abort('failed');
    const qy = new URL(route.request().url()).searchParams.get('query') || '';
    json(route, { recordings: /DESPECH/.test(qy) ? [{ title: 'DESPECHÁ', score: 100, 'artist-credit': [{ name: 'ROSALÍA' }], releases: [{ title: 'MOTOMAMI +', date: '2022', 'release-group': { title: 'MOTOMAMI +', 'primary-type': 'Album' } }] }] : [], 'release-groups': [] });
  });
  await ctx.route(/piped|kavin\.rocks|adminforge|private\.coffee|r4fo/, route => {
    const u = route.request().url();
    if (/piped-instances/.test(u)) return route.abort('failed');
    calls.piped++;
    if (mode.piped === 'down') return route.abort('failed');
    json(route, { items: [{ name: 'Disco Raro', uploaderName: 'Grupo Raro - Topic', url: '/playlist?list=x', thumbnail: 'https://lh3.googleusercontent.com/abc=w120-h120' }] });
  });
  await ctx.route('https://lh3.googleusercontent.com/**', route => route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PNG }));
  await ctx.route(/coverartarchive/, route => route.abort('failed'));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(APP + '#/inicio');
  await page.waitForFunction(() => !!document.querySelector('#view'));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await ev(async () => (await import('./js/account.js')).signIn('recuperar@example.com', 'secreta123'));
  // Adelanta el reloj de la página (las pausas son de minutos).
  const advance = ms => ev(ms => { const real = Date.now.bind(Date), base = window.__shift || 0; window.__shift = base + ms; Date.now = () => real() + ms; }, ms);

  // 1. Apple (a través del proxy) limita una vez y MusicBrainz falla dos: se reintenta con espera.
  let t0 = Date.now();
  const r1 = await ev(async () => { const c = await import('./js/covers.js'); c.resetTrouble(); return { res: await c.albumOf({ title: 'DESPECHÁ', artist: 'ROSALÍA' }), trouble: c.troubles() }; });
  console.log(`     ${JSON.stringify(r1)} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  check(r1.res?.album === 'MOTOMAMI +' && r1.res.from === 'musicbrainz' && calls.mb === 3, `1. MusicBrainz falla dos veces y al tercer intento contesta (${calls.mb} consultas): el álbum se encuentra igual`);
  check(r1.trouble.length === 1 && /^Apple/.test(r1.trouble[0]), `   El resumen puede decir qué catálogo falló: ${r1.trouble.join(', ')}`);
  const appleBefore = calls.apple;
  await ev(async () => (await import('./js/covers.js')).albumOf({ title: 'DESPECHÁ', artist: 'ROSALÍA' }));
  check(calls.apple === appleBefore, '2. Recién fallado, Apple descansa (no se le vuelve a preguntar enseguida)');
  await advance(61000);
  const r3 = await ev(async () => (await import('./js/covers.js')).albumOf({ title: 'DESPECHÁ', artist: 'ROSALÍA' }));
  check(calls.apple === appleBefore + 1 && r3?.from === 'apple', '3. Pasado un minuto, Apple se vuelve a usar y contesta (antes quedaba apagado hasta recargar la app)');

  // 4. YouTube Music (Piped): todos los servidores caídos → descansa; luego vuelve a probarse.
  const r4 = await ev(async () => { const c = await import('./js/covers.js'); c.resetTrouble(); const x = await c.find([{ album: 'Disco Raro', artist: 'Grupo Raro' }]); return { from: x?.from || null, trouble: c.troubles() }; });
  const pipedBefore = calls.piped;
  check(r4.from === null && r4.trouble.some(t => /YouTube Music/.test(t)), `4. Sin servidores de Piped: no hay portada y se sabe por qué (${r4.trouble.join(', ')})`);
  mode.piped = 'ok';
  const r5 = await ev(async () => (await import('./js/covers.js')).find([{ album: 'Disco Raro', artist: 'Grupo Raro' }]));
  check(!r5 && calls.piped === pipedBefore, '   Mientras descansa no se le pregunta');
  await advance(31 * 60000);   // Piped descansa 30 minutos
  const r6 = await ev(async () => { const x = await (await import('./js/covers.js')).find([{ album: 'Disco Raro', artist: 'Grupo Raro' }]); return x?.from || null; });
  check(r6 === 'youtube' && calls.piped > pipedBefore, '5. Pasado el descanso, Piped se vuelve a probar y da la portada');

  // 6. MusicBrainz caído de verdad: tras los reintentos, error claro (la búsqueda de portadas se detiene sin poner portadas provisionales).
  mode.mb = 'down'; const mbBefore = calls.mb; t0 = Date.now();
  const r7 = await ev(async () => { const c = await import('./js/covers.js'); c.resetTrouble(); try { await c.candidates({ album: 'Otro', artist: 'Otro' }); return 'sin error'; } catch (e) { return { msg: e.message, trouble: c.troubles() }; } });
  check(r7.msg === 'No se pudo contactar con MusicBrainz' && calls.mb - mbBefore === 4 && r7.trouble.some(t => /MusicBrainz/.test(t)), `6. MusicBrainz caído: 4 intentos con espera (${((Date.now() - t0) / 1000).toFixed(0)} s) y después error claro`);

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.join(' | ')}` : ''));
  await b.close();
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
