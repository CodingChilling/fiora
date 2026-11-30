// La lectura firmada del bucket no acredita los permisos de escritura y borrado.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const APP = process.env.APP || 'http://localhost:8765/';
const ORACLE = process.env.ORACLE || 'http://localhost:8769';
const OWNER = `${ORACLE}/p/dueno/n/ns/b/musica/o/`;
const FIX = path.join(__dirname, 'fixtures');

(async () => {
  await fetch(ORACLE + '/__reset');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(APP + '#/ajustes/nube');
    await page.fill('[data-form=par] [name=name]', 'Música de prueba');
    await page.fill('[data-form=par] [name=url]', OWNER);
    await page.click('[data-form=par] button');
    await page.waitForFunction(async () => (await import('./js/cloud.js')).buckets().length === 1);

    const configureKey = async () => {
      await page.goto(APP + '#/inicio');
      await page.goto(APP + '#/ajustes/desarrollador');
      await page.click('details.key-steps summary');
      await page.fill('[data-form=oci] textarea', fs.readFileSync(path.join(FIX, 'config.txt'), 'utf8'));
      await page.setInputFiles('[data-form=oci] [name=pem]', path.join(FIX, 'key.pem'));
      await page.click('[data-form=oci] button');
    };
    const deny = route => route.fulfill({ status: 403, headers: { 'Access-Control-Allow-Origin': '*' }, json: { code: 'NotAuthorizedOrNotFound' } });
    const signedProbe = url => url.origin === new URL(ORACLE).origin && decodeURIComponent(url.pathname).startsWith('/n/ns/b/musica/o/_fiora/acceso-');
    await page.route(signedProbe, deny);
    await configureKey();
    await page.waitForFunction(() => /Oracle no te deja borrar/.test(document.querySelector('#toasts').innerText));
    assert.equal(await page.isDisabled('[data-toggle=dev]'), true);
    await page.unroute(signedProbe, deny);

    const parProbe = url => url.href.startsWith(OWNER + '_fiora/acceso-');
    await page.route(parProbe, deny);
    await configureKey();
    await page.waitForFunction(() => /La URL del bucket de Oracle no permitió escribir/.test(document.querySelector('#toasts').innerText));
    assert.equal(await page.isDisabled('[data-toggle=dev]'), true);
    await page.unroute(parProbe, deny);

    await configureKey();
    await page.waitForSelector('[data-act=oci-forget]');
    assert.equal(await page.isEnabled('[data-toggle=dev]'), true);
    const result = await (await fetch(ORACLE + '/__log')).json();
    assert(result.log.some(line => /^API DELETE _fiora\/acceso-.* firmada$/.test(line)));
    assert(!result.objects.some(([name]) => name.startsWith('_fiora/acceso-')));
    console.log('Permisos de Oracle: la lectura por sí sola no habilita el modo y el objeto de prueba se limpia.');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
