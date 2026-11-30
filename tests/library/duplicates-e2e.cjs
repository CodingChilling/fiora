// Requiere el emulador S3 y la app, como tests/s3/s3-e2e.cjs.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');

const APP = process.env.APP || 'http://localhost:8765/';
const S3 = process.env.S3 || 'http://localhost:8771';
const mp3 = frequency => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=${frequency}:duration=1`,
  '-b:a', '64k', '-metadata', 'title=La misma canción', '-metadata', 'artist=Dos versiones', '-f', 'mp3', 'pipe:1']);
const studio = mp3(320), alternate = mp3(660);
const prefix = 'Dos versiones/Sueltas/';
const write = async (file, bytes) => {
  const r = await fetch(`${S3}/__put/${encodeURIComponent(prefix + file)}`, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'audio/mpeg' } });
  assert.equal(r.ok, true);
};
const files = async () => (await (await fetch(S3 + '/__log')).json()).objects.map(([name]) => name);
async function openDuplicates(page) {
  await page.goto(APP + '#/ajustes/nube');
  await page.click('.s3-box summary');
  const form = page.locator('[data-form=s3]');
  for (const [name, value] of Object.entries({ name: 'Pruebas', endpoint: S3, bucket: 'musica', keyId: 'escritura0001', secret: 'SecretoEscritura/0001' })) await form.locator(`[name=${name}]`).fill(value);
  await form.locator('button').click();
  await page.waitForFunction(async () => (await import('./js/store.js')).S.tracks.size === 3);
  await page.goto(APP + '#/ajustes/desarrollador');
  await page.locator('[data-toggle=dev]').check();
  await page.click('a[href="#/repetidas"]');
  await page.waitForSelector('.dup-group .row');
}

(async () => {
  assert.equal(studio.length, alternate.length);
  assert.notDeepEqual(studio, alternate);
  await fetch(S3 + '/__reset');
  await write('Estudio.mp3', studio);
  await write('Distinta.mp3', alternate);
  await write('Copia.mp3', studio);

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await openDuplicates(page);
    assert.equal(await page.locator('.dup-group .row').count(), 3);
    const studioRow = page.locator('.dup-group .row').filter({ hasText: 'Estudio.mp3' });
    if (await studioRow.locator('[data-act=dup-keep]').count()) await studioRow.locator('[data-act=dup-keep]').click();

    // La propuesta es solo para la copia idéntica. Si se reemplaza mientras el diálogo está abierto, se conserva.
    await page.click('[data-act=dup-auto]');
    await page.waitForSelector('#sheet[open] [data-ok]');
    assert.match(await page.textContent('#sheet h3'), /Borrar 1 copia idéntica/);
    await write('Copia.mp3', alternate);
    await page.click('#sheet [data-ok]');
    await page.waitForFunction(() => document.querySelector('#toasts').innerText.includes('los archivos ya no se pueden confirmar como idénticos'));
    assert.equal((await files()).filter(n => n.startsWith(prefix)).length, 3);

    await write('Copia.mp3', studio);
    await page.click('[data-act=dup-auto]');
    await page.waitForSelector('#sheet[open] [data-ok]');
    await page.click('#sheet [data-ok]');
    await page.waitForFunction(() => document.querySelector('#toasts').innerText.includes('1 canción borrada'));
    assert.deepEqual((await files()).filter(n => n.startsWith(prefix)).sort(), [prefix + 'Distinta.mp3', prefix + 'Estudio.mp3']);

    await fetch(S3 + '/__if-match?on=0');
    await write('Copia.mp3', studio);
    const unguarded = await browser.newPage();
    await openDuplicates(unguarded);
    assert.equal(await unguarded.locator('[data-act=dup-auto]').count(), 0);
    assert.equal((await files()).filter(n => n.startsWith(prefix)).length, 3);
    console.log('Copias idénticas, versiones distintas, reemplazos durante la confirmación y proveedores sin borrado condicional: correctos.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
