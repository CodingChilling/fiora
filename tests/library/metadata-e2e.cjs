// Edición y revisión de metadatos con un bucket de solo lectura y otro propio.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');

const APP = process.env.APP || 'http://localhost:8765/';
const ORACLE = process.env.ORACLE || 'http://localhost:8769';
const S3 = process.env.S3 || 'http://localhost:8771';
const NAME = 'Prueba/Disco/prueba-etiquetas.mp3';
const PAR = `${ORACLE}/p/dueno/n/ns/b/musica/o/`;
const ff = args => execFileSync('ffmpeg', ['-v', 'error', ...args, 'pipe:1']);
const audio = ff(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=1', '-metadata', 'title=Prueba de etiquetas', '-metadata', 'artist=Prueba', '-metadata', 'album=Disco', '-metadata', 'comment=Marca local', '-f', 'mp3']);
const cover = ff(['-f', 'lavfi', '-i', 'color=red:s=96x96', '-frames:v', '1', '-c:v', 'mjpeg', '-f', 'image2pipe']);

(async () => {
  for (const host of [ORACLE, S3]) assert((await fetch(`${host}/__reset`)).ok);
  const uploaded = await fetch(`${S3}/__put/${encodeURIComponent(NAME)}`, { method: 'PUT', body: audio });
  assert(uploaded.ok);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(APP + '#/ajustes/nube');
    await page.evaluate(async ({ par, endpoint }) => {
      const cloud = await import('./js/cloud.js'), store = await import('./js/store.js');
      await cloud.addBucket('Compartida', par);
      await cloud.addS3Bucket('Mi música', { endpoint, bucket: 'musica', keyId: 'escritura0001', secret: 'SecretoEscritura/0001' });
      await cloud.syncAll();
      store.S.settings.dev = true;
      await store.saveKV('settings', false);
    }, { par: PAR, endpoint: S3 });

    await page.goto(APP + '#/biblioteca/canciones');
    await page.locator('.row', { hasText: 'Prueba de etiquetas' }).locator('[data-act="more"]').click();
    await page.getByRole('button', { name: 'Editar metadatos' }).click();
    await page.locator('#sheet [name=cover]').setInputFiles({ name: 'cover.jpg', mimeType: 'image/jpeg', buffer: cover });
    await page.locator('#sheet').getByRole('button', { name: 'Guardar', exact: true }).click();
    await page.locator('#toasts').getByText(/Guardado y comprobado en el archivo/).waitFor();
    await page.waitForFunction(async name => {
      const st = await import('./js/store.js'), t = [...st.S.tracks.values()].find(x => x.cloudName === name);
      return t?.coverId && !st.fileOutdated(t);
    }, NAME);
    const proof = await page.evaluate(async name => {
      const cloud = await import('./js/cloud.js'), st = await import('./js/store.js'), db = await import('./js/db.js');
      const tags = await import('./js/tagwrite.js');
      const t = [...st.S.tracks.values()].find(x => x.cloudName === name);
      await db.del('covers', t.coverId);
      const fromCloud = await cloud.coverBlob(t.coverId, t);
      const file = await cloud.fetchBlob(t);
      const { picture } = await tags.readFileTags(tags.blobReader(file), file.size, t.fileName, { cover: true });
      const image = new Uint8Array(await fromCloud.arrayBuffer());
      return { id: t.coverId, embedded: picture?.length === image.length && image.every((b, i) => b === picture[i]), bytes: [...new Uint8Array(await file.arrayBuffer())], image: [...image], pictureSize: picture?.length || 0, fileSize: t.size };
    }, NAME);
    assert(proof.embedded, `Se esperaban ${proof.image.length} bytes de portada en ${proof.fileSize} bytes de audio y se leyeron ${proof.pictureSize} en ${proof.bytes.length}`);
    const [oracle, s3] = await Promise.all([ORACLE, S3].map(async x => (await fetch(x + '/__log')).json()));
    assert(oracle.objects.every(([name]) => !name.includes(proof.id)));
    assert(s3.objects.some(([name]) => name === `_fiora/portadas/${proof.id}.jpg`));
    console.log('La portada se sube al bucket propio y se verifica dentro del MP3.');

    await page.evaluate(async name => {
      const st = await import('./js/store.js'), cloud = await import('./js/cloud.js');
      await cloud.download([...st.S.tracks.values()].find(x => x.cloudName === name));
    }, NAME);
    const modified = Buffer.from(proof.bytes), offset = modified.indexOf(Buffer.from(proof.image));
    assert(offset >= 0);
    modified[offset + proof.image.length - 3] ^= 1;
    const marker = modified.indexOf(Buffer.from('Marca local'));
    assert(marker >= 0);
    Buffer.from('Marca nube!').copy(modified, marker);
    assert((await fetch(`${S3}/__put/${encodeURIComponent(NAME)}`, { method: 'PUT', body: modified })).ok);
    assert.deepEqual(await page.evaluate(async name => {
      const st = await import('./js/store.js'), cloud = await import('./js/cloud.js');
      const t = [...st.S.tracks.values()].find(x => x.cloudName === name);
      return { gap: await cloud.cloudFileGap(t), pending: st.fileOutdated(t) };
    }, NAME), { gap: 'la portada correcta', pending: true });

    let releasePut, reachPut;
    const gate = new Promise(resolve => { releasePut = resolve; });
    const atPut = new Promise(resolve => { reachPut = resolve; });
    const isFile = url => url.origin === S3 && decodeURIComponent(url.pathname).endsWith(NAME);
    await context.route(isFile, async route => {
      if (route.request().method() !== 'PUT') return route.fallback();
      reachPut();
      await gate;
      await route.continue();
    });
    const writing = page.evaluate(async name => {
      const st = await import('./js/store.js'), cloud = await import('./js/cloud.js');
      const t = [...st.S.tracks.values()].find(x => x.cloudName === name);
      await st.setEdit(t, { title: 'Primer título' });
      return (await cloud.writeFile(t)).title;
    }, NAME);
    const edit = fields => page.evaluate(async ({ fields, name }) => {
      const st = await import('./js/store.js');
      await st.setEdit([...st.S.tracks.values()].find(x => x.cloudName === name), fields);
    }, { fields, name: NAME });
    await Promise.race([atPut, writing]);
    await edit({ title: 'Segundo título, todavía pendiente' });
    releasePut();
    assert.equal(await writing, 'Primer título');
    assert.deepEqual(await page.evaluate(async name => {
      const st = await import('./js/store.js'), cloud = await import('./js/cloud.js');
      const t = [...st.S.tracks.values()].find(x => x.cloudName === name);
      const file = await cloud.fetchBlob(t, { remote: true });
      return { title: t.title, pending: st.fileOutdated(t), cloudMarker: new TextDecoder('latin1').decode(await file.arrayBuffer()).includes('Marca nube!') };
    }, NAME), { title: 'Segundo título, todavía pendiente', pending: true, cloudMarker: true });
    console.log('La edición que llegó durante la subida se conserva como pendiente.');

    await edit({ coverId: 'u-imagen-ausente' });
    const failed = await page.evaluate(async name => {
      const st = await import('./js/store.js'), cloud = await import('./js/cloud.js');
      const t = [...st.S.tracks.values()].find(x => x.cloudName === name);
      try { await cloud.writeFile(t); return {}; }
      catch (e) { return { error: e.message, pending: st.fileOutdated(t), savedTitle: (await cloud.fileTags(t, true)).title }; }
    }, NAME);
    assert.deepEqual(failed, { error: 'No se encontró la imagen de la portada pendiente', pending: true, savedTitle: 'Primer título' });

    await context.route(isFile, route => route.request().method() === 'GET'
      ? route.fulfill({ status: 500, headers: { 'Access-Control-Allow-Origin': '*' } }) : route.fallback());
    await page.goto(APP + '#/ajustes/nube');
    await page.locator('[data-act=cloud-tags]').click();
    await page.getByRole('heading', { name: 'Informe de la actualización' }).waitFor();
    const report = await page.locator('#sheet').textContent();
    assert.match(report, /1 con error/);
    assert.match(report, /0 ya estaban bien/);
    assert.match(report, /su bucket «Compartida» es de solo lectura/);
    console.log('La revisión muestra los errores de lectura y distingue los buckets de solo lectura.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
