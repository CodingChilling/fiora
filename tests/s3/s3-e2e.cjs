// Buckets compatibles con S3 (segunda opción junto a Oracle), de punta a punta con Playwright:
// conectar con clave de escritura (tuyo) o de solo lectura, sincronizar, reproducir, subir, escribir
// etiquetas, borrar y compartir con accesos de solo lectura creados en «Backblaze B2» (como mucho 10),
// que otra persona conecta pegando el enlace. Usa el emulador s3-server.mjs (firma SigV4 comprobada
// de verdad). Necesita la app en :8765, el emulador en :8771 y ffmpeg.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const APP = process.env.APP || 'http://localhost:8765/';
const S3 = process.env.S3 || 'http://localhost:8771';
const RW = { keyId: 'escritura0001', secret: 'SecretoEscritura/0001' };
const RO = { keyId: 'lectura0001', secret: 'SecretoLectura/0001' };
const MASTER = { keyId: 'maestra0001', secret: 'SecretoMaestro/0001+abc' };
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fiora-s3-'));
const song = (file, tags, freq) => {
  const out = path.join(TMP, file);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=4`, ...Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), '-id3v2_version', '3', out]);
  return fs.readFileSync(out);
};
const FILES = {
  'Rosalía/MOTOMAMI +/01 - Saoko.mp3': song('a.mp3', { title: 'Saoko', artist: 'Rosalía', album: 'MOTOMAMI +' }, 300),
  'Bad Bunny/YHLQMDLG/Safaera.mp3': song('b.mp3', { title: 'Safaera', artist: 'Bad Bunny', album: 'YHLQMDLG' }, 350),
  'Varios/Sueltas/Canción (rara) ¡ñ!.mp3': song('c.mp3', { title: 'Canción rara', artist: 'Alguien' }, 400),
};
const LOCAL = song('local.mp3', { title: 'Mi Maqueta', artist: 'Yo Mismo', album: 'Demos' }, 500);
fs.writeFileSync(path.join(TMP, 'Yo Mismo - Mi Maqueta.mp3'), LOCAL);
const emu = async p => (await fetch(S3 + p)).json();

(async () => {
  await emu('/__reset');
  for (const [n, buf] of Object.entries(FILES)) await fetch(`${S3}/__put/${encodeURIComponent(n)}`, { method: 'PUT', body: buf, headers: { 'Content-Type': 'audio/mpeg' } });
  const b = await chromium.launch();
  const errs = [];
  const device = async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(APP + '#/inicio'); await page.waitForSelector('#nav-links a');
    return page;
  };
  const until = async (page, fn, arg, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(200); } return false; };
  const titles = page => page.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()].filter(t => t.cloudName).map(t => t.title).sort());
  const toastHas = (page, re) => until(page, src => new RegExp(src).test(document.querySelector('#toasts').innerText), re.source);

  // ===================================================================== el dueño conecta su bucket
  const O = await device();
  await O.goto(APP + '#/ajustes/nube'); await O.waitForSelector('.s3-box');
  check(/Otra nube compatible con S3/.test(await O.innerText('.s3-box summary')), '1. Ajustes → Nube ofrece conectar una nube compatible con S3 (además de Oracle)');
  await O.click('.s3-box summary');
  const fill = async (page, f) => { for (const [k, v] of Object.entries(f)) await page.fill(`[data-form="s3"] [name=${k}]`, v); await page.click('[data-form="s3"] button'); };
  await fill(O, { name: 'Mi B2', endpoint: S3, bucket: 'musica', keyId: RW.keyId, secret: 'malísima' });
  check(await toastHas(O, /no aceptó la clave/), '   Con una clave mal escrita lo dice (la firma se comprueba de verdad)');
  await fill(O, { name: 'Mi B2', endpoint: S3, bucket: 'musica', keyId: RW.keyId, secret: RW.secret });
  check(await toastHas(O, /Escritura y borrado comprobados/), '2. Con una clave de escritura y borrado se conecta y confirma ambos permisos');
  check(await until(O, async () => [...(await import('./js/store.js')).S.tracks.values()].filter(t => t.cloudName).length === 3), '   Sincroniza: las 3 canciones del bucket aparecen');
  const meta = await O.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()].map(t => `${t.title}|${t.artist}|${t.album}`).sort());
  check(meta.includes('Saoko|Rosalía|MOTOMAMI +') && meta.includes('Canción rara|Alguien|'), `   con sus datos leídos del propio archivo (por rangos): ${meta.join(' · ')}`);
  const st = await O.evaluate(async () => { const c = await import('./js/cloud.js'); const bk = c.buckets()[0]; return { kind: bk.kind, rw: bk.rw, owns: c.owns(bk), secretInSettings: JSON.stringify((await import('./js/store.js')).S.settings.buckets).includes('SecretoEscritura') }; });
  check(st.kind === 's3' && st.rw && st.owns, '   Guardado como bucket S3 propio');
  await O.goto(APP + '#/inicio'); await O.goto(APP + '#/ajustes/nube'); await O.waitForSelector('.buckets');
  check(/Mi B2[\s\S]*3 canciones · S3 · tuyo/.test(await O.innerText('.buckets')), `   En la lista: «${(await O.innerText('.buckets li')).replace(/\s+/g, ' ')}»`);

  // --- reproducir (URL prefirmada)
  await O.evaluate(async () => { const { S } = await import('./js/store.js'), pl = await import('./js/player.js'); pl.playQueue([[...S.tracks.values()].find(t => t.title === 'Saoko')]); });
  check(await until(O, async () => { const pl = await import('./js/player.js'); return !pl.P.audio.paused && pl.P.audio.currentTime > 0.3; }), '3. Reproduce desde el bucket (URL prefirmada)');
  const src = await O.evaluate(async () => (await import('./js/player.js')).P.audio.src);
  check(/X-Amz-Signature=/.test(src) && !src.includes(RW.secret.split('/')[0]), '   La URL va firmada y no lleva la clave dentro');
  await O.evaluate(async () => (await import('./js/player.js')).toggle());

  // --- subir una canción del dispositivo
  await O.setInputFiles('#pick-files', path.join(TMP, 'Yo Mismo - Mi Maqueta.mp3'));
  await until(O, async () => [...(await import('./js/store.js')).S.tracks.values()].some(t => t.title === 'Mi Maqueta'));
  const up = await O.evaluate(async () => { const { S } = await import('./js/store.js'), c = await import('./js/cloud.js'); const t = [...S.tracks.values()].find(x => x.title === 'Mi Maqueta'); await c.upload(t); return t.cloudName; });
  const objs = (await emu('/__log')).objects.map(([n]) => n);
  check(up === 'Yo Mismo/Demos/Yo Mismo - Mi Maqueta.mp3' && objs.includes(up), `4. Sube una canción del dispositivo: ${up}`);

  // --- modo desarrollador: escribir etiquetas y borrar
  const dev = await O.evaluate(async () => {
    const st = await import('./js/store.js'), c = await import('./js/cloud.js');
    st.S.settings.dev = true;
    const t = [...st.S.tracks.values()].find(x => x.title === 'Safaera');
    await st.setEdit(t, { genres: ['Reggaeton'] });
    const got = await c.writeFile(st.S.tracks.get(t.id) || t);
    return { genre: got?.genre };
  });
  check(dev.genre === 'Reggaeton', '5. Modo desarrollador disponible sin clave de Oracle: escribe las etiquetas en el archivo de la nube y lo comprueba');
  const del = await O.evaluate(async () => { const { S } = await import('./js/store.js'), c = await import('./js/cloud.js'); const t = [...S.tracks.values()].find(x => x.title === 'Mi Maqueta'); return c.deleteRemote(t); });
  check(del === 'deleted' && !(await emu('/__log')).objects.some(([n]) => n.includes('Mi Maqueta')), '   y borra archivos del bucket');

  // ===================================================================== compartir (Backblaze B2)
  await O.evaluate(async api => { const st = await import('./js/store.js'); st.S.settings.buckets[0].b2api = api; await st.saveKV('settings', false); }, S3);   // el emulador hace de API de Backblaze
  await O.goto(APP + '#/inicio'); await O.goto(APP + '#/ajustes/nube'); await O.waitForSelector('[data-share-kind="b2"]');
  check(/como mucho 10 a la vez/.test(await O.innerText('[data-share-kind="b2"]')) && await until(O, () => !!document.querySelector('[data-form="b2-master"]')), '6. Caja «Compartir» de Backblaze: pide la clave maestra (como mucho 10 accesos)');
  check(await O.$eval('[data-share-kind="b2"] [data-form="share"] button', x => x.disabled), '   Sin la clave maestra no se pueden crear');
  await O.fill('[data-form="b2-master"] [name=keyId]', MASTER.keyId); await O.fill('[data-form="b2-master"] [name=secret]', MASTER.secret);
  await O.click('[data-form="b2-master"] button');
  check(await toastHas(O, /Clave maestra guardada/), '   La clave maestra se comprueba con Backblaze y se guarda');
  const sealed = await O.evaluate(async () => { const db = await import('./js/db.js'), st = await import('./js/store.js'); const box = await db.get('kv', `b2master:${st.S.settings.buckets[0].id}`); return { sealed: !!box?.data && !JSON.stringify(box).includes('SecretoMaestro'), inSettings: JSON.stringify(st.S.settings).includes('SecretoMaestro') }; });
  check(sealed.sealed && !sealed.inSettings, '   Cifrada y solo en el dispositivo (no va a la cuenta)');
  await O.waitForSelector('[data-shares] li.muted:has-text("Aún no lo has compartido")', { timeout: 15000 });
  await O.fill('[data-share-kind="b2"] [data-form="share"] [name=who]', 'Ana López'); await O.selectOption('[data-share-kind="b2"] [data-form="share"] [name=days]', '30');
  await O.click('[data-share-kind="b2"] [data-form="share"] button');
  await O.waitForSelector('#sheet [data-share-url]', { timeout: 15000 });
  const anaLink = await O.inputValue('#sheet [data-share-url]');
  const keysNow = (await emu('/__log')).keys.filter(k => k.name?.startsWith('fiora-lectura-'));
  check(/^s3\+http:\/\/003ro[0-9a-f]+:[^@]+@/.test(anaLink) && new URL(anaLink).host === new URL(S3).host && new URL(anaLink).pathname === '/musica' && keysNow.length === 1 && !keysNow[0].rw && keysNow[0].name === 'fiora-lectura-Ana-Lopez', `7. Crea en Backblaze una clave de solo lectura para Ana y da su enlace (${anaLink.slice(0, 32)}…)`);
  await O.click('#sheet [data-x]');
  check(await until(O, () => /Ana Lopez[\s\S]*Solo lectura · caduca el/.test(document.querySelector('[data-shares]').innerText)), '   Aparece en la lista con su caducidad');
  const more = await O.evaluate(async m => { const s3 = await import('./js/s3.js'), st = await import('./js/store.js'); const bk = st.S.settings.buckets[0]; const r = []; for (let i = 0; i < 10; i++) { try { await s3.createShare(bk, m, `Persona ${i}`, 30); r.push('ok'); } catch (e) { r.push(e.message); } } return r; }, MASTER);
  check(more.slice(0, 9).every(x => x === 'ok') && /Ya hay 10 accesos vigentes/.test(more[9]), `   Como mucho 10 accesos vigentes (${more[9]})`);

  // ===================================================================== otra persona conecta el enlace
  const G = await device();
  await G.goto(APP + '#/ajustes/nube'); await G.waitForSelector('[data-form="par"]');
  await G.fill('[data-form="par"] [name=name]', 'Música de Pablo'); await G.fill('[data-form="par"] [name=url]', anaLink); await G.click('[data-form="par"] button');
  check(await until(G, async () => [...(await import('./js/store.js')).S.tracks.values()].filter(t => t.cloudName).length === 3), '8. Ana pega el enlace en el mismo campo que una URL de Oracle y ve las 3 canciones');
  const g = await G.evaluate(async () => { const c = await import('./js/cloud.js'); const bk = c.buckets()[0]; return { rw: bk.rw, owns: c.owns(bk) }; });
  check(!g.rw && !g.owns, '   Para Ana es de solo lectura');
  await G.goto(APP + '#/inicio'); await G.goto(APP + '#/ajustes/nube'); await G.waitForSelector('.buckets');
  check(/solo lectura/.test(await G.innerText('.buckets')) && !(await G.$('[data-form="share"]')), '   y no puede compartirlo');
  const gUp = await G.evaluate(async () => { const c = await import('./js/cloud.js'), { S } = await import('./js/store.js'); try { await c.deleteRemote([...S.tracks.values()].find(t => t.cloudName)); return 'borrado'; } catch (e) { return e.message; } });
  check(/solo lectura/.test(gUp), '   Borrar se rechaza en la app…');
  const gPut = await G.evaluate(async () => { const c = await import('./js/cloud.js'); const r = await fetch(c.objectUrl('intruso.mp3', c.buckets()[0].id, 'PUT'), { method: 'PUT', body: 'x' }); return r.status; });
  check(gPut === 403, '   …y la nube también rechaza escribir con su clave (403)');
  await G.evaluate(async () => { const { S } = await import('./js/store.js'), pl = await import('./js/player.js'); pl.playQueue([[...S.tracks.values()].find(t => t.cloudName)]); });
  check(await until(G, async () => { const pl = await import('./js/player.js'); return !pl.P.audio.paused && pl.P.audio.currentTime > 0.3; }), '   Puede escuchar');

  // --- revocar
  await O.goto(APP + '#/inicio'); await O.goto(APP + '#/ajustes/nube');
  await until(O, () => /Ana Lopez/.test(document.querySelector('[data-shares]')?.innerText || ''));
  await O.locator('[data-shares] li', { hasText: 'Ana Lopez' }).locator('[data-act="share-revoke"]').click();
  await O.click('#sheet [data-ok]');
  check(await toastHas(O, /revocado/i), '9. El dueño revoca el acceso de Ana');
  const after = await G.evaluate(async () => { const c = await import('./js/cloud.js'); return (await c.syncLibrary()).errors.join(' '); });
  check(/no aceptó la clave|InvalidAccessKeyId/.test(after), `   y a Ana deja de funcionarle al momento (${after.slice(0, 70)}…)`);

  // ===================================================================== otra nube S3 (no Backblaze): enlace a mano
  await O.evaluate(async () => { const st = await import('./js/store.js'); delete st.S.settings.buckets[0].b2api; await st.saveKV('settings', false); });
  await O.goto(APP + '#/inicio'); await O.goto(APP + '#/ajustes/nube'); await O.waitForSelector('[data-share-kind="s3"]');
  const manual = await emu('/__key');
  await O.fill('[data-share-kind="s3"] [name=who]', 'Bea'); await O.fill('[data-share-kind="s3"] [name=keyId]', RW.keyId); await O.fill('[data-share-kind="s3"] [name=secret]', RW.secret);
  await O.click('[data-share-kind="s3"] [data-form="s3-ro-link"] button');
  check(await toastHas(O, /puede escribir/), '10. Otra nube S3: con una clave de escritura no prepara el enlace (sería dar acceso total)');
  const anotherWriter = await emu('/__key?rw=1');
  const probe = url => url.origin === new URL(S3).origin && url.pathname.startsWith('/musica/_fiora/acceso-') && url.searchParams.get('X-Amz-Credential')?.startsWith(`${anotherWriter.keyId}/`);
  await O.route(probe, route => route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' }, body: '<Error><Code>SlowDown</Code></Error>' }));
  await O.fill('[data-share-kind="s3"] [name=keyId]', anotherWriter.keyId); await O.fill('[data-share-kind="s3"] [name=secret]', anotherWriter.secret);
  await O.click('[data-share-kind="s3"] [data-form="s3-ro-link"] button');
  check(await toastHas(O, /503/) && !(await O.$('#sheet[open] [data-share-url]')), '    Un fallo temporal al comprobar otra clave de escritura tampoco produce enlace');
  await O.unroute(probe);
  await O.fill('[data-share-kind="s3"] [name=who]', 'Bea'); await O.fill('[data-share-kind="s3"] [name=keyId]', manual.keyId); await O.fill('[data-share-kind="s3"] [name=secret]', manual.secret);
  await O.click('[data-share-kind="s3"] [data-form="s3-ro-link"] button');
  await O.waitForSelector('#sheet [data-share-url]');
  check((await O.innerText('#sheet h3')) === 'Enlace para Bea' && (await O.inputValue('#sheet [data-share-url]')).includes(manual.keyId), '    Con una clave de solo lectura creada a mano, prepara el enlace para Bea');
  await O.click('#sheet [data-x]');

  // ===================================================================== sin la regla CORS
  const N = await device();
  await emu('/__cors?on=0');
  await N.goto(APP + '#/ajustes/nube'); await N.click('.s3-box summary');
  await fill(N, { name: 'x', endpoint: S3, bucket: 'musica', keyId: RO.keyId, secret: RO.secret });
  check(await toastHas(N, /CORS/), '11. Sin la regla CORS en el bucket, el error lo dice y remite a la Ayuda');
  await emu('/__cors?on=1');
  await N.goto(APP + '#/ajustes/ayuda'); await N.click('[data-act="help-path"][data-path="b2"]'); await N.waitForSelector('.code-box', { state: 'attached' });
  const guide = await N.textContent('.tuto');
  check(/Crea tu cuenta de Backblaze B2[\s\S]*Crea el bucket[\s\S]*Deja que Fiora lo use desde el navegador[\s\S]*Crea una clave para Fiora[\s\S]*Conecta el bucket a Fiora[\s\S]*Sube tu música/.test(guide) && (await N.textContent('.code-box')).includes(new URL(APP).origin) && !!(await N.$('.tuto [data-form="s3"]')),
    '12. Ayuda → «Backblaze B2»: guía paso a paso con la regla CORS ya con la dirección de la app y el formulario dentro');

  check(errs.length === 0, `13. Sin errores en consola${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${ok} ok, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
