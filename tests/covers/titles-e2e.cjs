// Corregir los títulos de las canciones (modo desarrollador), de punta a punta: limpieza local, título
// oficial de Apple y MusicBrainz, la IA solo para las que faltan (y solo si un catálogo lo confirma) y
// mayúsculas cuando no hay título oficial. Revisando antes («antes → después») o aplicando directamente.
// El título se escribe en el archivo y se sube a la nube.
// La IA, Apple y MusicBrainz se simulan. Necesita la app en :8765, Supabase en :8766, Oracle en :8769
// (ver README.md) y ffmpeg/ffprobe.
const { chromium } = require('playwright');
const { routeItunes } = require('../itunes/mock.cjs');
const directApple = [];
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const APP = process.env.APP || 'http://localhost:8765/';
const API = process.env.API || 'http://localhost:8766';
const ORACLE = process.env.ORACLE || 'http://localhost:8769';
const SB = 'https://rabhgmnjvxwlttlviywc.supabase.co';
const OWNER_PAR = `${ORACLE}/p/dueno/n/ns/b/musica/o/`;
const KEYS = path.join(__dirname, '..', 'sharing', 'fixtures');
const AI = 'https://ia.prueba/v1';
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fiora-titulos-'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
function song(file, tags, freq) {
  const meta = Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
  const out = path.join(TMP, file);
  ff('-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, ...meta, ...(file.endsWith('.mp3') ? ['-id3v2_version', '3'] : []), out);
  return fs.readFileSync(out);
}
// En la raíz del bucket. Clave: nombre del archivo; valor: etiquetas.
const FILES = {
  'a.mp3': song('a.mp3', { title: '01 - Rosalía - Saoko (Official Video)', artist: 'Rosalía' }, 300),   // limpieza + Apple (ortografía oficial)
  'b.mp3': song('b.mp3', { title: 'dont start now', artist: 'Dua Lipa' }, 320),                           // Apple, con comilla tipográfica
  'c.mp3': song('c.mp3', { title: 'cancion escondida', artist: 'Grupo Raro' }, 340),                      // solo MusicBrainz
  'd.mp3': song('d.mp3', { title: 'Track 03', artist: 'Lunares', album: 'Noches', track: '3' }, 360),       // la IA lo sabe y Apple lo confirma
  'e.mp3': song('e.mp3', { title: 'Track 07', artist: 'Lunares', album: 'Noches', track: '7' }, 380),       // la IA se equivoca de pista: no se pone
  'f.mp3': song('f.mp3', { title: 'MI CANCIÓN PROPIA', artist: 'Banda Local' }, 400),                     // nadie la tiene: solo mayúsculas
  'g.mp3': song('g.mp3', { title: 'Inventada', artist: 'Banda X' }, 420),                                 // la IA se la inventa: no se pone
  'h.mp3': song('h.mp3', { title: 'Hey Jude', artist: 'The Beatles' }, 440),                              // ya estaba bien
  'i.mp3': song('i.mp3', { title: 'Banda Local - Otra Canción_HD', artist: 'Banda Local' }, 460),         // solo limpieza
};
const AI_KNOWS = { 'track 03': { title: 'Luz de Luna', artist: 'Lunares' }, 'track 07': { title: 'Luz de Luna', artist: 'Lunares' }, inventada: { title: 'La Inventada', artist: 'Banda X' } };

(async () => {
  await fetch(ORACLE + '/__reset');
  // El emulador trae tres canciones de ejemplo; se vacían (un archivo vacío cuenta como borrado) para contar solo las de la prueba.
  const pre = (await (await fetch(OWNER_PAR)).json()).objects.filter(x => /\.(wav|mp3|flac|m4a)$/i.test(x.name));
  for (const x of pre) await fetch(OWNER_PAR + x.name.split('/').map(encodeURIComponent).join('/'), { method: 'PUT', body: new Uint8Array(0) });
  for (const [name, buf] of Object.entries(FILES)) await fetch(OWNER_PAR + encodeURIComponent(name), { method: 'PUT', body: buf });
  const b = await chromium.launch();
  const errs = [], aiSongs = [];
  let incompleteAi = false;
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(SB + '/**', async route => { try { await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(SB, API) }) }); } catch { await route.abort('failed').catch(() => {}); } });
  const json = (route, body) => route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  await ctx.route(AI + '/**', route => {
    const body = JSON.parse(route.request().postData() || '{}');
    const songs = JSON.parse(body.messages.find(m => m.role === 'user').content).canciones;
    aiSongs.push(...songs.map(s => s.titulo));
    const out = songs.map(s => { const k = AI_KNOWS[s.titulo.toLowerCase()]; return k ? { i: s.i, known: true, ...k } : { i: s.i, known: false, title: '', artist: '' }; });
    json(route, { choices: [{ message: { content: JSON.stringify(incompleteAi ? { songs: [] } : { songs: out }) }, finish_reason: 'stop' }] });
  });
  // Apple, a través del proxy (Edge Function «itunes»); el navegador nunca habla con Apple directamente.
  await ctx.route('https://itunes.apple.com/**', route => { directApple.push(1); route.abort('failed'); });
  await routeItunes(ctx, SB, ({ term }) => {
    const R = [];
    if (/^Rosalía Saoko$/i.test(term)) R.push({ trackName: 'SAOKO', artistName: 'ROSALÍA', collectionName: 'MOTOMAMI', trackNumber: 3 });
    if (/^Dua Lipa dont start now$/i.test(term)) R.push({ trackName: 'Don’t Start Now', artistName: 'Dua Lipa', collectionName: 'Future Nostalgia', trackNumber: 2 });
    if (/^Lunares Luz de Luna$/i.test(term)) R.push({ trackName: 'Luz de Luna', artistName: 'Lunares', collectionName: 'Noches', trackNumber: 3 });
    if (/^The Beatles hey jude$/i.test(term)) R.push({ trackName: 'Hey Jude (Remastered 2015)', artistName: 'The Beatles', collectionName: '1 (Remastered)', trackNumber: 21 });
    if (/^Banda X La Inventada$/i.test(term)) R.push({ trackName: 'La Inventada', artistName: 'Otra Banda', collectionName: 'Nada', trackNumber: 1 });   // otro artista
    return R;
  });
  await ctx.route('https://musicbrainz.org/**', route => {
    const qy = new URL(route.request().url()).searchParams.get('query') || '';
    const recordings = /"cancion escondida"/i.test(qy) && /"Grupo Raro"/.test(qy) ? [{ title: 'Canción Escondida', score: 100, 'artist-credit': [{ name: 'Grupo Raro', artist: { name: 'Grupo Raro' } }],
      releases: [{ title: 'Rarezas', date: '2001-10-02', 'release-group': { title: 'Rarezas', 'primary-type': 'Album' } }] }] : [];
    json(route, { recordings });
  });
  await ctx.route(/piped|kavin\.rocks|r4fo|coverartarchive/, route => route.abort('failed'));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  const until = async (fn, arg, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(200); } return false; };
  const tracks = () => page.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()].map(t => ({ id: t.id, title: t.title, artist: t.artist, checked: !!t.titleChecked, cloudName: t.cloudName })));
  const allSaved = () => until(async () => { const st = await import('./js/store.js'); return [...st.S.tracks.values()].every(t => !st.fileOutdated(t)); }, null, 60000);
  const tagsOf = async name => {
    const obj = await (await fetch(OWNER_PAR + encodeURIComponent(name))).arrayBuffer();
    const f = path.join(TMP, 'subido-' + name); fs.writeFileSync(f, Buffer.from(obj));
    return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', f]).toString()).format.tags || {};
  };

  // --- cuenta, bucket, clave de API, modo desarrollador y la IA
  await page.goto(APP + '#/ajustes/cuenta'); await page.waitForSelector('[data-form="login"]');
  await page.fill('[data-form="login"] [name=email]', 'titulos@example.com'); await page.fill('[data-form="login"] [name=password]', 'secreta123');
  await page.click('[data-form="login"] button[value="in"]');
  await until(async () => !!(await import('./js/account.js')).user());
  await page.goto(APP + '#/ajustes/nube');
  if (await page.$('details.more summary')) await page.click('details.more summary');
  await page.fill('[data-form="par"] [name=name]', 'Mi música'); await page.fill('[data-form="par"] [name=url]', OWNER_PAR);
  await page.click('[data-form="par"] button');
  await until(async () => (await import('./js/store.js')).S.tracks.size >= 9, null, 30000);
  await page.goto(APP + '#/ajustes/desarrollador');
  await page.click('details.key-steps summary');
  await page.fill('[data-form="oci"] textarea', fs.readFileSync(path.join(KEYS, 'config.txt'), 'utf8'));
  await page.setInputFiles('[data-form="oci"] [name=pem]', path.join(KEYS, 'key.pem'));
  await page.click('[data-form="oci"] button');
  await page.waitForSelector('[data-act="oci-forget"]', { timeout: 15000 });
  await page.evaluate(async ai => {
    const { S, saveKV } = await import('./js/store.js');
    S.settings.dev = true;
    S.settings.ai = { provider: 'custom', url: ai, keys: {}, models: { custom: 'modelo-de-prueba' }, lists: {} };
    await saveKV('settings', false);
  }, AI);
  let all = await tracks();
  check(all.length === 9 && all.every(t => !t.checked), '0. Nueve canciones con el título sin revisar');

  // --- el botón: revisar antes
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-titles"]');
  check(/Corregir títulos de 9 canciones sin revisar/.test(await page.innerText('[data-act="ai-titles"]')), '1. Modo desarrollador: «Corregir títulos de 9 canciones sin revisar»');
  check(/9 títulos sin revisar/.test(await page.innerText('.ai-all')), '   «Completarlo todo» también lo cuenta');
  await page.click('[data-act="ai-titles"]'); await page.waitForSelector('#sheet[open] [data-choice]');
  const warn = await page.innerText('#sheet');
  check(/Apple \(iTunes\) y MusicBrainz/.test(warn) && /comprueba/.test(warn) && /mayúsculas/.test(warn), '   El aviso explica de dónde sale cada corrección');
  check(!!(await page.$('#sheet [data-choice="review"]')) && !!(await page.$('#sheet [data-choice="direct"]')), '   Se elige «Revisar antes» o «Aplicar directamente»');
  await page.click('#sheet [data-choice="review"]');
  check(await until(() => !!document.querySelector('#sheet[open] .tfix-dlg'), null, 60000), '2. Aparece la revisión');
  const rows = await page.$$eval('#sheet .tfix', l => l.map(r => ({ before: r.querySelector('s').textContent, after: r.querySelector('b').textContent, why: r.querySelector('small').textContent, on: r.querySelector('input').checked })));
  const row = a => rows.find(r => r.after === a) || {};
  console.log('     ' + rows.map(r => `${r.before} → ${r.after} [${r.why.split(' · ').slice(1).join(' · ')}]`).join('\n     '));
  check(rows.length === 6 && rows.every(r => r.on), `   Seis cambios propuestos, todos marcados (${rows.length})`);
  check(row('SAOKO').before === '01 - Rosalía - Saoko (Official Video)' && /Apple/.test(row('SAOKO').why), '   Limpieza + Apple: «01 - Rosalía - Saoko (Official Video)» → «SAOKO» (como lo escribe el catálogo)');
  check(row("Don't Start Now").before === 'dont start now' && /Apple/.test(row("Don't Start Now").why), "   Ortografía oficial: «dont start now» → «Don't Start Now» (comilla recta)");
  check(row('Canción Escondida').before === 'cancion escondida' && /MusicBrainz/.test(row('Canción Escondida').why), '   Tildes de MusicBrainz: «cancion escondida» → «Canción Escondida»');
  check(row('Luz de Luna').before === 'Track 03' && /IA \+ Apple/.test(row('Luz de Luna').why), '   IA confirmada en Apple (mismo álbum y pista): «Track 03» → «Luz de Luna»');
  check(row('Mi canción propia').before === 'MI CANCIÓN PROPIA' && /Mayúsculas/.test(row('Mi canción propia').why), '   Sin título oficial, mayúsculas: «MI CANCIÓN PROPIA» → «Mi canción propia»');
  check(row('Otra Canción').before === 'Banda Local - Otra Canción_HD' && /Limpieza/.test(row('Otra Canción').why), '   Solo limpieza: «Banda Local - Otra Canción_HD» → «Otra Canción»');
  check(!rows.some(r => /Track 07|Inventada|Hey Jude/.test(r.before)), '   No se proponen: Track 07 (la IA se equivoca de pista), Inventada (otro artista en el catálogo), Hey Jude (ya bien)');
  if (process.env.SHOT) await page.waitForTimeout(500), await page.screenshot({ path: path.join(process.env.SHOT, 'revision-escritorio.png') });
  // Se descarta uno.
  await page.click('#sheet .tfix:has-text("Otra Canción") input');
  check((await page.innerText('#sheet [data-apply]')).trim() === 'Aplicar 5', '   Al desmarcar uno: «Aplicar 5»');
  await page.click('#sheet [data-apply]');
  check(await until(() => /títulos corregidos/.test(document.querySelector('#toasts').innerText), null, 30000), '3. Termina con un resumen');
  const summary = (await page.innerText('#toasts')).split('\n').find(l => /títulos corregidos/.test(l)) || '';
  check(/5 títulos corregidos \(1 con ayuda de la IA\)/.test(summary) && /1 descartados/.test(summary) && /sin confirmar/.test(summary), `   «${summary.trim()}»`);
  await allSaved();
  all = await tracks();
  const has = t => all.some(x => x.title === t);
  check(['SAOKO', "Don't Start Now", 'Canción Escondida', 'Luz de Luna', 'Mi canción propia'].every(has), '   Aplicados los cinco elegidos');
  check(['Banda Local - Otra Canción_HD', 'Track 07', 'Inventada', 'Hey Jude'].every(has), '   El descartado y los que no tenían corrección siguen igual');
  check(all.every(t => t.checked), '   Todos quedan revisados (no se vuelven a enviar en bloque)');
  check(aiSongs.sort().join() === 'Banda Local - Otra Canción_HD,Inventada,MI CANCIÓN PROPIA,Track 03,Track 07', `4. A la IA solo van las que los catálogos no tienen: ${aiSongs.join(', ')}`);
  const tg = await tagsOf('a.mp3');
  check(tg.title === 'SAOKO' && tg.artist === 'Rosalía', `5. El título se escribe en el archivo y se sube a la nube (${tg.title})`);
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-titles"]');
  check(/Todos los títulos están revisados/.test(await page.innerText('[data-act="ai-titles"]')), '   Después: «Todos los títulos están revisados»');
  await page.click('[data-act="ai-titles"][data-reviewed]');
  check(/9 canciones/.test(await page.innerText('#sheet')), '   Se pueden volver a revisar los títulos ya marcados');
  await page.click('#sheet [data-x]');

  // --- aplicar directamente sin haber configurado ningún servicio de IA
  aiSongs.length = 0;
  await page.evaluate(async () => {
    const st = await import('./js/store.js');
    delete st.S.settings.ai;
    await st.saveKV('settings', false);
    const t = [...st.S.tracks.values()].find(x => x.title === 'Hey Jude');
    await st.setEdit(t, { title: 'The Beatles - 17 - hey jude (Official Audio)', titleChecked: false });
  });
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-titles"]');
  check(!(await page.$('[data-act="ai-all"]')), '   Sin IA, Corregir títulos sigue disponible');
  await page.click('[data-act="ai-titles"]'); await page.waitForSelector('#sheet[open] [data-choice]');
  await page.click('#sheet [data-choice="direct"]');
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].some(t => t.title === 'Hey Jude' && t.titleChecked), null, 30000), '6. Aplicar directamente: «The Beatles - 17 - hey jude (Official Audio)» → «Hey Jude» (sin el «Remastered» del catálogo)');
  check(!(await page.$('#sheet[open] .tfix-dlg')) && !aiSongs.length, '   Sin revisión y sin pasar por la IA');
  check(await allSaved(), '   Se guardaron los cambios de títulos y no quedan escrituras pendientes');

  check((await tagsOf('h.mp3')).title === 'Hey Jude', '   También en el archivo de la nube');

  // --- menú ⋯ de una canción, en el móvil
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP + '#/biblioteca/canciones'); await page.waitForSelector('#lib-list .row');
  await page.fill('#lib-q', 'Otra Canción'); await page.waitForTimeout(400);
  await page.click('#lib-list .row [data-act="more"]'); await page.waitForSelector('#sheet .menu');
  check((await page.$$eval('#sheet .menu button span', l => l.map(x => x.textContent))).includes('Corregir título'), '7. Menú ⋯: «Corregir título»');
  await page.click('#sheet .menu button:has-text("Corregir título")');
  check(await until(() => document.querySelectorAll('#sheet[open] .tfix').length === 1, null, 30000), '   Propone el cambio para revisarlo');
  const fit = await page.evaluate(() => { const d = document.querySelector('#sheet'); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= 391; });
  check(fit, '   La revisión cabe en 390 px sin desbordarse');
  if (process.env.SHOT) await page.waitForTimeout(500), await page.screenshot({ path: path.join(process.env.SHOT, 'revision-movil.png') });
  await page.click('#sheet [data-apply]');
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].some(t => t.title === 'Otra Canción'), null, 20000), '   Aplicado: «Otra Canción»');
  await page.fill('#lib-q', 'Hey Jude'); await page.waitForTimeout(400);
  await page.click('#lib-list .row [data-act="more"]'); await page.waitForSelector('#sheet .menu');
  await page.click('#sheet .menu button:has-text("Corregir título")');
  check(await until(() => /El título ya estaba bien/.test(document.querySelector('#toasts').innerText), null, 20000), '   Si ya está bien, lo dice y no cambia nada');
  check(await allSaved(), '   Revisar un título sin cambiarlo no deja escrituras pendientes');

  // --- una respuesta incompleta se puede reintentar en bloque
  incompleteAi = true;
  await page.evaluate(async ai => {
    const st = await import('./js/store.js');
    st.S.settings.ai = { provider: 'custom', url: ai, keys: {}, models: { custom: 'modelo-de-prueba' }, lists: {} };
    await st.saveKV('settings', false);
    const t = [...st.S.tracks.values()].find(x => x.title === 'Track 07');
    await st.setEdit(t, { titleChecked: false });
  }, AI);
  await page.goto(APP + '#/ajustes/desarrollador');
  await page.click('[data-act="ai-titles"]:not([data-reviewed])');
  await page.click('#sheet [data-choice="direct"]');
  check(await until(() => /sin respuesta de la IA/.test(document.querySelector('#toasts').innerText)), '8. Una respuesta incompleta de la IA se muestra como fallo');
  check((await tracks()).some(t => t.title === 'Track 07' && !t.checked), '   El título queda pendiente para reintentar');

  check(!directApple.length, `Ninguna consulta directa del navegador a Apple (${directApple.length})`);
  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''));
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
