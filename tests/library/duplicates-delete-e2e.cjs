// Borrar copias repetidas que NO son idénticas (mismo título y artistas, distinto tamaño): botón en
// bloque con una lista para desmarcar grupos, y botón por grupo. Se conserva la «Preferida» y recibe
// las playlists y los «me gusta» de las que se borran. Sin permiso de borrado, no se ofrece.
// Requiere el emulador S3 (:8771) y la app (:8765), como tests/s3/s3-e2e.cjs.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');

const APP = process.env.APP || 'http://localhost:8765/';
const S3 = process.env.S3 || 'http://localhost:8771';
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };
// Mismo título y artista, distinto tamaño (otra tasa de bits): no son idénticos byte a byte.
const mp3 = (title, bitrate, freq) => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`,
  '-b:a', bitrate, '-metadata', `title=${title}`, '-metadata', 'artist=Grupo Repe', '-f', 'mp3', 'pipe:1']);
const P = 'Grupo Repe/Sueltas/';
const FILES = {
  'Buena.mp3': mp3('La Canción', '128k', 300),     // la que se conserva
  'Peor.mp3': mp3('La Canción', '64k', 300),
  'Rara.mp3': mp3('La Canción', '32k', 300),
  'Estudio.mp3': mp3('Otra', '128k', 500),         // grupo que en realidad son dos grabaciones distintas
  'Directo.mp3': mp3('Otra', '96k', 520),
};
const put = (name, bytes) => fetch(`${S3}/__put/${encodeURIComponent(P + name)}`, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'audio/mpeg' } });
// waitForFunction no espera a una función async (una promesa siempre es «verdadera»): se sondea a mano.
const until = async (page, fn, arg, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(200); } return false; };
const files = async () => (await (await fetch(S3 + '/__log')).json()).objects.map(([n]) => n).filter(n => n.startsWith(P)).map(n => n.slice(P.length)).sort();

async function connect(page, keyId, secret) {
  await page.goto(APP + '#/ajustes/nube');
  await page.click('.s3-box summary');
  const form = page.locator('[data-form=s3]');
  for (const [name, value] of Object.entries({ name: 'Pruebas', endpoint: S3, bucket: 'musica', keyId, secret })) await form.locator(`[name=${name}]`).fill(value);
  await form.locator('button').click();
  if (!await until(page, async () => (await import('./js/store.js')).S.tracks.size === 5)) throw new Error('no aparecen las 5 canciones del bucket');
}

(async () => {
  await fetch(S3 + '/__reset');
  for (const [n, b] of Object.entries(FILES)) await put(n, b);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  try {
    await connect(page, 'escritura0001', 'SecretoEscritura/0001');
    await page.goto(APP + '#/ajustes/desarrollador');
    await page.locator('[data-toggle=dev]').check();
    // Una playlist y un «me gusta» en una copia que se va a borrar.
    const ids = await page.evaluate(async () => {
      const st = await import('./js/store.js');
      const by = f => [...st.S.tracks.values()].find(t => t.fileName === f || String(t.cloudName || t.objectName || "").endsWith(f));
      const peor = by('Peor.mp3');
      st.toggleFav(peor.id);
      await st.savePlaylist({ id: 'p-repes', name: 'Repes', trackIds: [peor.id], updatedAt: Date.now() });
      return { buena: by('Buena.mp3').id, peor: peor.id, rara: by('Rara.mp3').id, estudio: by('Estudio.mp3').id };
    });
    await page.goto(APP + '#/inicio'); await page.goto(APP + '#/repetidas');
    await page.waitForSelector('.dup-group .row');
    // «Buena» y «Estudio» como preferidas
    for (const f of ['Buena.mp3', 'Estudio.mp3']) {
      const row = page.locator('.dup-group .row').filter({ hasText: f });
      if (await row.locator('[data-act=dup-keep]').count()) { await row.locator('[data-act=dup-keep]').click(); await page.waitForTimeout(300); }
    }
    const text = await page.innerText('#view');
    check(!/no hay archivos del mismo tamaño/i.test(text), '1. Ya no sale «no hay archivos del mismo tamaño que se puedan comprobar»');
    check(/Borrar 3 copias sobrantes/.test(await page.innerText('[data-act=dup-delete-all]')), '   Botón «Borrar 3 copias sobrantes» (aunque no sean idénticas)');
    check(await page.locator('[data-act=dup-delete-group]').count() === 2, '   Y un botón «Borrar las otras» en cada grupo');

    // --- en bloque, desmarcando el grupo que son dos grabaciones distintas
    await page.click('[data-act=dup-delete-all]');
    await page.waitForSelector('#sheet[open] .dupx');
    const sheetText = await page.innerText('#sheet');
    check(/Se conserva: .*Buena\.mp3/.test(sheetText) && /Se borra: .*Peor\.mp3/.test(sheetText) && /Se borra: .*Rara\.mp3/.test(sheetText), '2. La lista dice, en cada grupo, qué copia se conserva y cuáles se borran');
    await page.locator('#sheet .dupx').filter({ hasText: 'Otra' }).locator('input').uncheck();
    check((await page.innerText('#sheet [data-apply]')).trim() === 'Borrar 2 copias', '   Al desmarcar el grupo de «Otra»: «Borrar 2 copias»');
    await page.click('#sheet [data-apply]');
    await page.waitForFunction(() => /2 canciones borradas/.test(document.querySelector('#toasts').innerText), null, { timeout: 30000 });
    let left = await files();
    check(left.join() === 'Buena.mp3,Directo.mp3,Estudio.mp3', `3. Se borran de la nube solo las sobrantes del grupo marcado (${left.join(', ')})`);
    const moved = await page.evaluate(async ({ buena, peor }) => { const st = await import('./js/store.js'); const p = st.S.playlists.find(x => x.id === 'p-repes'); return { pl: p.trackIds, fav: !!st.S.favs[buena]?.on, gone: !st.S.tracks.has(peor) }; }, ids);
    check(moved.gone && moved.pl.includes(ids.buena) && !moved.pl.includes(ids.peor) && moved.fav, '   La que se conserva recibe la playlist y el «me gusta» de la borrada');

    // --- por grupo
    await page.goto(APP + '#/inicio'); await page.goto(APP + '#/repetidas'); await page.waitForSelector('[data-act=dup-delete-group]');
    check(/Borrar la otra/.test(await page.innerText('[data-act=dup-delete-group]')), '4. En el grupo que queda: «Borrar la otra»');
    await page.click('[data-act=dup-delete-group]');
    await page.waitForSelector('#sheet[open] .dupx');
    check((await page.$$('#sheet .dupx')).length === 1 && /Se conserva: .*Estudio\.mp3/.test(await page.innerText('#sheet')), '   Pide confirmación con lo que se conserva y lo que se borra');
    await page.click('#sheet [data-apply]');
    await page.waitForFunction(() => /1 canción borrada/.test(document.querySelector('#toasts').innerText), null, { timeout: 30000 });
    left = await files();
    check(left.join() === 'Buena.mp3,Estudio.mp3', `   Borrada (${left.join(', ')})`);

    // --- cancelar no borra nada
    for (const [n, b] of Object.entries({ 'Peor.mp3': FILES['Peor.mp3'] })) await put(n, b);
    await page.evaluate(async () => (await import('./js/cloud.js')).sync?.()).catch(() => {});
    await page.reload(); await page.waitForSelector('#view');
    await until(page, async () => [...(await import('./js/store.js')).S.tracks.values()].some(t => t.cloudName && /Peor\.mp3$/.test(t.cloudName) || t.fileName === 'Peor.mp3'));
    await page.goto(APP + '#/inicio'); await page.goto(APP + '#/repetidas');
    if (await page.$('[data-act=dup-delete-all]')) {
      await page.click('[data-act=dup-delete-all]'); await page.waitForSelector('#sheet[open] .dupx');
      await page.click('#sheet [data-x]');
      await page.waitForTimeout(500);
      check((await files()).includes('Peor.mp3'), '5. Cancelar no borra nada');
    } else check(false, '5. (no apareció la copia vuelta a subir)');

    // --- sin permiso de borrado (clave de solo lectura): no se ofrece
    await fetch(S3 + '/__reset');
    for (const [n, b] of Object.entries(FILES)) await put(n, b);
    const ro = await browser.newPage();
    await connect(ro, 'lectura0001', 'SecretoLectura/0001');
    const canDev = await ro.evaluate(async () => (await import('./js/cloud.js')).ownedBuckets().length > 0);
    check(!canDev, '6. Con una clave de solo lectura el bucket no es tuyo (sin modo desarrollador no hay borrado)');
  } finally {
    await browser.close();
  }
  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.join(' | ')}` : ''));
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
