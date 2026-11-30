// Buscar portadas y recargar la app a mitad: las portadas encontradas hasta entonces se quedan
// (se ponen y se suben a la nube en cuanto se encuentran, no al final). Apple (a través de la
// función, simulada) contesta despacio para que la búsqueda dure.
// Necesita la app en :8765, Supabase en :8766, Oracle en :8769 y ffmpeg/ffprobe.
const { chromium } = require('playwright');
const { routeItunes } = require('../itunes/mock.cjs');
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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fiora-recarga-'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
function song(file, tags, freq) {
  const meta = Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
  const out = path.join(TMP, file);
  ff('-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, ...meta, ...(file.endsWith('.mp3') ? ['-id3v2_version', '3'] : []), out);
  return fs.readFileSync(out);
}
const FILES = {
  'c1.mp3': song('c1.mp3', { title: 'Canción 1', artist: 'Grupo 1', album: 'Disco 1' }, 320),
  'c2.mp3': song('c2.mp3', { title: 'Canción 2', artist: 'Grupo 2', album: 'Disco 2' }, 340),
  'c3.mp3': song('c3.mp3', { title: 'Canción 3', artist: 'Grupo 3', album: 'Disco 3' }, 360),
  'c4.mp3': song('c4.mp3', { title: 'Canción 4', artist: 'Grupo 4', album: 'Disco 4' }, 380),
  'c5.mp3': song('c5.mp3', { title: 'Canción 5', artist: 'Grupo 5', album: 'Disco 5' }, 400),
  'c6.mp3': song('c6.mp3', { title: 'Canción 6', artist: 'Grupo 6', album: 'Disco 6' }, 420),
  'c7.mp3': song('c7.mp3', { title: 'Canción 7', artist: 'Grupo 7', album: 'Disco 7' }, 440),
  'c8.mp3': song('c8.mp3', { title: 'Canción 8', artist: 'Grupo 8', album: 'Disco 8' }, 460),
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
  // Apple (a través de la función): conoce todos los discos, con carátula, pero tarda 1,5 s por búsqueda.
  ff('-f', 'lavfi', '-i', 'color=c=0x2266aa:s=600x600', '-frames:v', '1', path.join(TMP, 'p.jpg'));
  const JPG = fs.readFileSync(path.join(TMP, 'p.jpg'));
  let appleCalls = 0;
  await routeItunes(ctx, SB, async ({ term, entity }) => {
    appleCalls++;
    await new Promise(r => setTimeout(r, 1500));
    const m = /Grupo (\d) Disco \1/.exec(term);
    return entity === 'album' && m ? [{ collectionId: +m[1], collectionName: `Disco ${m[1]}`, artistName: `Grupo ${m[1]}`, artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/d${m[1]}/100x100bb.jpg` }] : [];
  }, null, () => JPG);
  await ctx.route(/musicbrainz|piped|kavin\.rocks|r4fo|coverartarchive|ia\.prueba/, route => route.abort('failed'));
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
  await page.fill('[data-form="login"] [name=email]', 'recarga@example.com'); await page.fill('[data-form="login"] [name=password]', 'secreta123');
  await page.click('[data-form="login"] button[value="in"]');
  await until(async () => !!(await import('./js/account.js')).user());
  await page.goto(APP + '#/ajustes/nube');
  if (await page.$('details.more summary')) await page.click('details.more summary');
  await page.fill('[data-form="par"] [name=name]', 'Mi música'); await page.fill('[data-form="par"] [name=url]', OWNER_PAR);
  await page.click('[data-form="par"] button');
  await until(async () => (await import('./js/store.js')).S.tracks.size >= 8, null, 30000);
  await page.goto(APP + '#/ajustes/desarrollador');
  await page.click('details.key-steps summary');
  await page.fill('[data-form="oci"] textarea', fs.readFileSync(path.join(KEYS, 'config.txt'), 'utf8'));
  await page.setInputFiles('[data-form="oci"] [name=pem]', path.join(KEYS, 'key.pem'));
  await page.click('[data-form="oci"] button');
  await page.waitForSelector('[data-act="oci-forget"]', { timeout: 15000 });
  await page.evaluate(async () => { const { S, saveKV } = await import('./js/store.js'); S.settings.dev = true; await saveKV('settings', false); });
  const withCover = () => page.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()].filter(t => t.coverId).map(t => ({ title: t.title, cid: t.coverId })));
  check((await withCover()).length === 0, '0. Ocho canciones sin portada');
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-covers"]:not([disabled])');
  await page.click('[data-act="ai-covers"]'); await page.waitForSelector('#sheet[open] [data-ok]');
  await page.click('#sheet [data-ok]');
  // En cuanto hay alguna portada puesta (y la búsqueda sigue), se recarga la app.
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].filter(t => t.coverId).length >= 2, null, 60000), '1. Las portadas se ponen mientras la búsqueda sigue, no solo al final');
  const before = await withCover();
  const stillSearching = /Buscando portadas/.test(await page.innerText('#toasts'));
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('#view'));
  await until(async () => (await import('./js/store.js')).S.tracks.size >= 8, null, 30000);
  const after = await withCover();
  console.log(`     antes de recargar: ${before.length} con portada (buscando todavía: ${stillSearching}); después: ${after.length}`);
  check(stillSearching && before.length < 8, '   (se recarga a mitad de la búsqueda)');
  check(before.every(b => after.some(a => a.title === b.title && a.cid === b.cid)), '2. Tras recargar, las portadas encontradas siguen ahí');
  const blobs = await page.evaluate(async cids => { const db = await import('./js/db.js'); const out = []; for (const c of cids) out.push(!!(await db.get('covers', c))); return out; }, before.map(b => b.cid));
  check(blobs.every(Boolean), '   y sus imágenes están guardadas en el dispositivo');
  const logO = (await (await fetch(ORACLE + '/__log')).json()).objects.map(([n]) => n).filter(n => n.startsWith('_fiora/portadas/'));
  check(before.every(b => logO.some(n => n.includes(b.cid))), `3. Y ya están subidas a la nube (${logO.length} en _fiora/portadas)`);
  // Volver a buscar solo pide las que faltan
  const n0 = appleCalls;
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-covers"]');
  const btn = await page.innerText('[data-act="ai-covers"]');
  check(new RegExp(`Buscar portada de ${8 - after.length} canci`).test(btn), `4. Al volver, solo quedan las que faltaban: «${btn.trim()}»`);
  await page.click('[data-act="ai-covers"]'); await page.waitForSelector('#sheet[open] [data-ok]'); await page.click('#sheet [data-ok]');
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].every(t => t.coverId), null, 90000), '   y se completan todas');
  await until(() => /archivos? actualizados?|Guardado y comprobado|portadas? encontradas?/.test(document.querySelector('#toasts').innerText), null, 60000);

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''));
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
