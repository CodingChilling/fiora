// Corregir artistas en toda la biblioteca (modo desarrollador), sin IA: posibles erratas, unificar,
// renombrar (uniendo con otro artista), quitar un artista de sus canciones y hacerlo desde la página
// del artista. Los cambios se escriben en los archivos de la nube.
// Necesita la app en :8765, Supabase en :8766, Oracle en :8769 y ffmpeg/ffprobe.
const { chromium } = require('playwright');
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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fiora-artistas-'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
function song(file, tags, freq) {
  const meta = Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
  const out = path.join(TMP, file);
  ff('-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, ...meta, ...(file.endsWith('.mp3') ? ['-id3v2_version', '3'] : []), out);
  return fs.readFileSync(out);
}
const FILES = {
  'a.mp3': song('a.mp3', { title: 'Malamente', artist: 'Rosalía' }, 300),
  'b.mp3': song('b.mp3', { title: 'Bagdad', artist: 'Rosalia', album_artist: 'Rosalia', album: 'El Mal Querer' }, 320),
  'c.mp3': song('c.mp3', { title: 'Saoko', artist: 'ROSALÍA' }, 340),
  'd.mp3': song('d.mp3', { title: 'La Noche de Anoche', artist: 'Bad Bunny, Rosalía' }, 360),
  'e.mp3': song('e.mp3', { title: 'Titi Me Preguntó', artist: 'Bad Buny' }, 380),
  'f.mp3': song('f.mp3', { title: 'Hey Mor', artist: 'Ozuna, Feid, ZZZ' }, 400),
  'g.mp3': song('g.mp3', { title: 'Solo ZZZ', artist: 'ZZZ' }, 420),
  'h.mp3': song('h.mp3', { title: 'All the Small Things', artist: 'Blink-182' }, 440),
  'i.mp3': song('i.mp3', { title: 'Falsa', artist: 'Blink 183' }, 460),
};

(async () => {
  await fetch(ORACLE + '/__reset');
  const pre = (await (await fetch(OWNER_PAR)).json()).objects.filter(x => /\.(wav|mp3|flac|m4a)$/i.test(x.name));
  for (const x of pre) await fetch(OWNER_PAR + x.name.split('/').map(encodeURIComponent).join('/'), { method: 'PUT', body: new Uint8Array(0) });
  for (const [name, buf] of Object.entries(FILES)) await fetch(OWNER_PAR + encodeURIComponent(name), { method: 'PUT', body: buf });
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(SB + '/**', async route => { try { await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(SB, API) }) }); } catch { await route.abort('failed').catch(() => {}); } });
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  await ctx.route(/itunes\.apple|musicbrainz|piped|kavin\.rocks|r4fo|coverartarchive|wikipedia|wikidata|theaudiodb/, route => route.abort('failed'));
  const aiCalls = [];
  await ctx.route(/ia\.prueba|api\.anthropic\.com|api\.openai\.com|generativelanguage|huggingface/, route => { aiCalls.push(route.request().url()); route.abort('failed'); });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  const until = async (fn, arg, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(200); } return false; };
  const allSaved = () => until(async () => { const st = await import('./js/store.js'); return [...st.S.tracks.values()].every(t => !st.fileOutdated(t)); }, null, 60000);
  const tagsOf = async name => {
    const obj = await (await fetch(OWNER_PAR + encodeURIComponent(name))).arrayBuffer();
    const f = path.join(TMP, 'subido-' + name); fs.writeFileSync(f, Buffer.from(obj));
    return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', f]).toString()).format.tags || {};
  };

  // --- cuenta, bucket, clave de API, modo desarrollador y la IA
  await page.goto(APP + '#/ajustes/cuenta'); await page.waitForSelector('[data-form="login"]');
  await page.fill('[data-form="login"] [name=email]', 'artistas@example.com'); await page.fill('[data-form="login"] [name=password]', 'secreta123');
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
  const arts = () => page.evaluate(async () => Object.fromEntries([...(await import('./js/store.js')).S.tracks.values()].map(t => [t.title, { artists: t.artists, albumArtist: t.albumArtist || '' }])));
  await page.evaluate(async () => { const { S, saveKV } = await import('./js/store.js'); S.settings.dev = true; await saveKV('settings', false); });
  let A = await arts();
  check(A['La Noche de Anoche'].artists.join('|') === 'Bad Bunny|Rosalía' && A['Hey Mor'].artists.length === 3, '0. Nueve canciones, algunas con varios artistas');

  // --- Modo desarrollador: el apartado, sin IA configurada
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="artists-fix"]');
  const panel = await page.innerText('section.panel:has([data-act="artists-fix"])');
  check(/Corregir artistas/.test(panel) && /Sin IA/.test(panel) && /2 posibles casos/.test(panel), '1. Ajustes → Modo desarrollador → «Corregir artistas» (sin IA): «Hay 2 posibles casos»');
  await page.click('[data-act="artists-fix"]'); await page.waitForSelector('#sheet[open] .art-dlg');
  if (process.env.SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(process.env.SHOT, 'artistas.png') }); await page.setViewportSize({ width: 1280, height: 900 }); }
  const typos = await page.$$eval('#sheet .art-typo', l => l.map(x => x.innerText.replace(/\s+/g, ' ')));
  console.log('     ' + typos.join('\n     '));
  check(typos.length === 2 && /Unificar como «Rosalía»/.test(typos[0]) && /Rosalia/.test(typos[0]) && /ROSALÍA/.test(typos[0]), '2. Posibles erratas: Rosalía / Rosalia / ROSALÍA → «Unificar como «Rosalía»» (el más usado)');
  check(/Bad Buny/.test(typos[1]) && /Unificar como «Bad Bunny»/.test(typos[1]), '   Bad Bunny / Bad Buny (a una letra)');
  check(!typos.some(t => /Blink/.test(t)), '   Blink-182 y Blink 183 no se proponen (cambia un número: son nombres distintos)');
  check((await page.$$('#sheet .art-row')).length === 10, `   Lista de artistas con renombrar y quitar (${(await page.$$('#sheet .art-row')).length})`);
  const fit = await page.evaluate(() => document.querySelector('#sheet').scrollWidth <= document.querySelector('#sheet').clientWidth + 1);
  check(fit, '   La hoja no se desborda');

  // --- unificar
  await page.click('#sheet .art-typo:first-child [data-act="artist-unify"]');
  await page.waitForSelector('#sheet[open] [data-ok]');
  check(/«Rosalia», «ROSALÍA» pasan a ser «Rosalía» en 2 canciones/.test(await page.innerText('#sheet')), '3. Confirmación: «Rosalia», «ROSALÍA» pasan a ser «Rosalía» en 2 canciones');
  await page.click('#sheet [data-ok]');
  check(await until(() => !!document.querySelector('#sheet[open] .art-dlg') && /Unificado como «Rosalía» en 2 canciones/.test(document.querySelector('#toasts').innerText), null, 60000), '   Hecho, y vuelve a la hoja');
  A = await arts();
  check(['Malamente', 'Bagdad', 'Saoko'].every(t => A[t].artists.join() === 'Rosalía') && A['La Noche de Anoche'].artists.join('|') === 'Bad Bunny|Rosalía', '   Las tres canciones son ahora de «Rosalía»');
  check(A.Bagdad.albumArtist === 'Rosalía', '   También el artista del álbum');
  check((await page.$$('#sheet .art-typo')).length === 1, '   Queda una posible errata');

  // --- renombrar (une con otro artista)
  await page.fill('#art-q', 'buny');
  check((await page.$$('#sheet .art-row')).length === 1, '4. El buscador encuentra «Bad Buny» (sin tildes ni mayúsculas)');
  await page.click('#sheet .art-row [data-act="artist-rename"]');
  await page.waitForSelector('#sheet[open] form [name=v]');
  check(await page.inputValue('#sheet [name=v]') === 'Bad Buny', '   Renombrar: el campo trae el nombre actual');
  await page.fill('#sheet [name=v]', 'Bad Bunny'); await page.click('#sheet form button.primary');
  check(await until(() => /Unido con «Bad Bunny» en 1 canción/.test(document.querySelector('#toasts').innerText), null, 60000), '   «Unido con «Bad Bunny» en 1 canción»');
  A = await arts();
  check(A['Titi Me Preguntó'].artists.join() === 'Bad Bunny', '   Titi Me Preguntó es ahora de Bad Bunny');
  await page.waitForSelector('#sheet[open] .art-dlg');
  check(!(await page.$('#sheet .art-typo')), '   Ya no quedan posibles erratas');

  // --- quitar
  await page.fill('#art-q', 'zzz');
  await page.click('#sheet .art-row [data-act="artist-remove"]');
  await page.waitForSelector('#sheet[open] [data-ok]');
  check(/Se quita de 1 canción/.test(await page.innerText('#sheet')) && /único artista de 1 otra canción, donde se conserva/.test(await page.innerText('#sheet')) && /acceso de escritura/.test(await page.innerText('#sheet')), '5. Quitar «ZZZ»: avisa de que se conserva como artista único y qué archivos se pueden escribir');
  await page.click('#sheet [data-ok]');
  check(await until(() => /«ZZZ» quitado de 1 canción/.test(document.querySelector('#toasts').innerText), null, 60000), '   «ZZZ» quitado de 1 canción');
  A = await arts();
  check(A['Hey Mor'].artists.join('|') === 'Ozuna|Feid' && A['Solo ZZZ'].artists.join() === 'ZZZ', '   Hey Mor: Ozuna y Feid; Solo ZZZ no se queda sin artista');
  await allSaved();
  const tb = await tagsOf('b.mp3'), te = await tagsOf('e.mp3'), tf = await tagsOf('f.mp3');
  console.log('     ' + JSON.stringify([tb.artist, tb.album_artist, te.artist, tf.artist]));
  check(tb.artist === 'Rosalía' && tb.album_artist === 'Rosalía' && te.artist === 'Bad Bunny' && /Ozuna/.test(tf.artist) && /Feid/.test(tf.artist) && !/ZZZ/.test(tf.artist), '6. Se escribe en los archivos de la nube (artista y artista del álbum)');
  check(!aiCalls.length, `   Ninguna llamada a servicios de IA (${aiCalls.length})`);
  await page.click('#sheet [data-x]');

  // --- desde la página del artista (móvil)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP + '#/artista/Feid'); await page.waitForSelector('.art-dev');
  check(!!(await page.$('.art-dev [data-act="artist-rename"]')) && !!(await page.$('.art-dev [data-act="artist-remove"]')), '7. Página del artista (modo desarrollador): «Renombrar» y «Quitar de sus canciones»');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= 391), '   Cabe en 390 px');
  await page.click('.art-dev [data-act="artist-rename"]'); await page.waitForSelector('#sheet[open] form [name=v]');
  await page.fill('#sheet [name=v]', 'Ferxxo'); await page.click('#sheet form button.primary');
  check(await until(() => decodeURIComponent(location.hash) === '#/artista/Ferxxo', null, 60000), '   Renombrado: lleva a la página de «Ferxxo»');
  await page.waitForSelector('.hero h1');
  check(/Ferxxo/.test(await page.innerText('.hero h1')) && /Hey Mor/.test(await page.innerText('#view')), '   …con su canción');
  await allSaved();
  await page.evaluate(async () => { const { S, saveKV } = await import('./js/store.js'); S.settings.dev = false; await saveKV('settings', false); });
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/artista/Ozuna'); await page.waitForSelector('.hero h1');
  check(!(await page.$('.art-dev')), '   Sin modo desarrollador, no aparecen');

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''));
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
