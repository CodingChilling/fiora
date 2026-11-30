// Corregir títulos de forma eficiente y sin perder lo revisado al recargar:
//   · por discos: un disco de 10 canciones cuesta 2 consultas a Apple (el disco y su lista de canciones);
//   · el progreso se guarda por tandas: si se recarga a mitad, lo revisado sigue revisado;
//   · con «Revisar antes», las propuestas se guardan y se pueden revisar después de recargar.
// Apple (a través de la función) se simula; las canciones sueltas tardan para poder recargar a mitad.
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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fiora-titulos-recarga-'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
function song(file, tags, freq) {
  const meta = Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
  const out = path.join(TMP, file);
  ff('-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, ...meta, ...(file.endsWith('.mp3') ? ['-id3v2_version', '3'] : []), out);
  return fs.readFileSync(out);
}
const NUM = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve', 'Diez'];
const FILES = {
  'd1.mp3': song('d1.mp3', { title: 'cancion uno', artist: 'Grupo Raro', album: 'Disco Raro', track: '1' }, 310),
  'd2.mp3': song('d2.mp3', { title: 'cancion dos', artist: 'Grupo Raro', album: 'Disco Raro', track: '2' }, 320),
  'd3.mp3': song('d3.mp3', { title: 'cancion tres', artist: 'Grupo Raro', album: 'Disco Raro', track: '3' }, 330),
  'd4.mp3': song('d4.mp3', { title: 'cancion cuatro', artist: 'Grupo Raro', album: 'Disco Raro', track: '4' }, 340),
  'd5.mp3': song('d5.mp3', { title: 'cancion cinco', artist: 'Grupo Raro', album: 'Disco Raro', track: '5' }, 350),
  'd6.mp3': song('d6.mp3', { title: 'cancion seis', artist: 'Grupo Raro', album: 'Disco Raro', track: '6' }, 360),
  'd7.mp3': song('d7.mp3', { title: 'cancion siete', artist: 'Grupo Raro', album: 'Disco Raro', track: '7' }, 370),
  'd8.mp3': song('d8.mp3', { title: 'cancion ocho', artist: 'Grupo Raro', album: 'Disco Raro', track: '8' }, 380),
  'd9.mp3': song('d9.mp3', { title: 'cancion nueve', artist: 'Grupo Raro', album: 'Disco Raro', track: '9' }, 390),
  'd10.mp3': song('d10.mp3', { title: 'cancion diez', artist: 'Grupo Raro', album: 'Disco Raro', track: '10' }, 400),
  's1.mp3': song('s1.mp3', { title: 'cancion suelta 1', artist: 'Solista' }, 510),
  's2.mp3': song('s2.mp3', { title: 'cancion suelta 2', artist: 'Solista' }, 520),
  's3.mp3': song('s3.mp3', { title: 'cancion suelta 3', artist: 'Solista' }, 530),
  's4.mp3': song('s4.mp3', { title: 'cancion suelta 4', artist: 'Solista' }, 540),
  's5.mp3': song('s5.mp3', { title: 'cancion suelta 5', artist: 'Solista' }, 550),
  's6.mp3': song('s6.mp3', { title: 'cancion suelta 6', artist: 'Solista' }, 560),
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
  // Apple (a través de la función): conoce el disco «Disco Raro» (id 7) y su lista de canciones, y las
  // canciones sueltas de Solista (despacio: 1,2 s cada búsqueda).
  const apple = [];
  await routeItunes(ctx, SB, async ({ term, entity, id }) => {
    apple.push({ term, entity, id });
    if (entity === 'album') return /Grupo Raro/.test(term) && /Disco Raro/i.test(term) ? [{ collectionId: 7, collectionName: 'Disco Raro', artistName: 'Grupo Raro', trackCount: 10 }] : [];
    if (entity === 'lookup') return id === '7' ? [{ wrapperType: 'collection', collectionId: 7, collectionName: 'Disco Raro', artistName: 'Grupo Raro' },
      ...NUM.map((n, i) => ({ wrapperType: 'track', collectionId: 7, trackName: `Canción ${n}`, artistName: 'Grupo Raro', collectionName: 'Disco Raro', trackNumber: i + 1 }))] : [];
    await new Promise(r => setTimeout(r, 1200));
    const m = /^Solista cancion suelta (\d)$/.exec(term);
    return m ? [{ trackName: `Canción Suelta ${m[1]}`, artistName: 'Solista', collectionName: 'Sueltas' }] : [];
  });
  await ctx.route('https://musicbrainz.org/**', route => route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"recordings":[],"release-groups":[]}' }));
  await ctx.route(/piped|kavin\.rocks|r4fo|coverartarchive|ia\.prueba/, route => route.abort('failed'));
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
  await page.fill('[data-form="login"] [name=email]', 'titulos-recarga@example.com'); await page.fill('[data-form="login"] [name=password]', 'secreta123');
  await page.click('[data-form="login"] button[value="in"]');
  await until(async () => !!(await import('./js/account.js')).user());
  await page.goto(APP + '#/ajustes/nube');
  if (await page.$('details.more summary')) await page.click('details.more summary');
  await page.fill('[data-form="par"] [name=name]', 'Mi música'); await page.fill('[data-form="par"] [name=url]', OWNER_PAR);
  await page.click('[data-form="par"] button');
  await until(async () => (await import('./js/store.js')).S.tracks.size >= 16, null, 30000);
  await page.goto(APP + '#/ajustes/desarrollador');
  await page.click('details.key-steps summary');
  await page.fill('[data-form="oci"] textarea', fs.readFileSync(path.join(KEYS, 'config.txt'), 'utf8'));
  await page.setInputFiles('[data-form="oci"] [name=pem]', path.join(KEYS, 'key.pem'));
  await page.click('[data-form="oci"] button');
  await page.waitForSelector('[data-act="oci-forget"]', { timeout: 15000 });
  await page.evaluate(async () => { const { S, saveKV } = await import('./js/store.js'); S.settings.dev = true; await saveKV('settings', false); });
  const state = () => page.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()].map(t => ({ title: t.title, checked: !!t.titleChecked, proposal: t.titleProposal?.title || '' })));
  const startTitles = async mode => {
    await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-titles"]:not([disabled])');
    await page.click('[data-act="ai-titles"]'); await page.waitForSelector('#sheet[open] [data-choice]');
    await page.click(`#sheet [data-choice="${mode}"]`);
  };
  const reload = async () => {
    await page.reload(); await page.waitForFunction(() => !!document.querySelector('#view'));
    await until(async () => (await import('./js/store.js')).S.tracks.size >= 16, null, 30000);
  };

  // --- 1. Aplicar directamente y recargar a mitad
  await startTitles('direct');
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].filter(t => t.titleChecked).length >= 10, null, 60000), '1. El disco se revisa y se guarda mientras siguen las canciones sueltas');
  const discCalls = apple.filter(c => c.entity === 'album' || c.entity === 'lookup');
  check(discCalls.length === 2 && !apple.some(c => c.entity === 'song' && /Grupo Raro/.test(c.term)), `   Un disco de 10 canciones: 2 consultas a Apple (el disco y su lista), no 10 (${discCalls.map(c => c.entity).join(', ')})`);
  const searching = /Buscando el título oficial|Revisando/.test(await page.innerText('#toasts'));
  await reload();
  let st = await state();
  const disc = st.filter(t => /^Canción (Uno|Dos|Tres|Cuatro|Cinco|Seis|Siete|Ocho|Nueve|Diez)$/.test(t.title));
  console.log(`     tras recargar: ${disc.length} del disco corregidas; ${st.filter(t => t.checked).length} revisadas en total (buscando todavía al recargar: ${searching})`);
  check(searching && disc.length === 10 && disc.every(t => t.checked), '2. Tras recargar a mitad, las 10 del disco siguen corregidas y revisadas');
  const pendingAfter = st.filter(t => !t.checked).length;
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-titles"]');
  const btn = await page.innerText('[data-act="ai-titles"]');
  check(pendingAfter > 0 && new RegExp(`Corregir títulos de ${pendingAfter} canci`).test(btn), `   Al volver, solo quedan las que faltaban: «${btn.trim()}»`);

  // --- 2. Revisar antes y recargar: las propuestas se guardan
  const appleBefore = apple.length;
  await startTitles('review');
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].filter(t => t.titleProposal?.title).length >= 2, null, 60000), '3. Revisar antes: las propuestas se van guardando en las canciones');
  check(!apple.slice(appleBefore).some(c => c.entity === 'album' || c.entity === 'lookup' || /Grupo Raro/.test(c.term)), '   Las ya revisadas no se vuelven a consultar');
  await reload();
  st = await state();
  const proposals = st.filter(t => t.proposal && !t.checked);
  check(proposals.length >= 2, `4. Tras recargar, las propuestas siguen ahí (${proposals.length})`);
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="titles-proposals"]');
  check(new RegExp(`Revisar ${proposals.length} propuesta`).test(await page.innerText('[data-act="titles-proposals"]')), `   Botón «Revisar ${proposals.length} propuestas pendientes»`);
  await page.click('[data-act="titles-proposals"]');
  await page.waitForSelector('#sheet[open] .tfix-dlg');
  check((await page.$$('#sheet .tfix')).length === proposals.length, '   La revisión las muestra todas');
  // Se descarta la primera y se aplican las demás.
  await page.click('#sheet .tfix:first-child input');
  await page.click('#sheet [data-apply]');
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].every(t => !t.titleProposal?.title), null, 30000), '5. Al revisarlas, se quitan las propuestas');
  st = await state();
  const sueltas = st.filter(t => /suelta/i.test(t.title));
  const fixed = sueltas.filter(t => /^Canción Suelta \d$/.test(t.title)).length;
  check(fixed === proposals.length - 1 && st.filter(t => t.proposal === '' && /cancion suelta/.test(t.title)).every(t => t.checked || !proposals.some(p => p.title === t.title)), `   Aplicadas las elegidas (${fixed}), y la descartada queda revisada sin cambiar`);
  await until(async () => { const s2 = await import('./js/store.js'); return [...s2.S.tracks.values()].every(t => !s2.fileOutdated(t)); }, null, 60000);
  // Una edición a mano invalida la marca y la propuesta
  await reload();
  st = await state();
  check(st.filter(t => /^Canción (Uno|Dos)$/.test(t.title)).every(t => t.checked), '6. Después de recargar otra vez, todo lo revisado sigue revisado');

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''));
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
