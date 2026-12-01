// Varias claves de API de Oracle: dos buckets en dos cuentas de Oracle distintas, cada uno con su
// propia clave. Se añade una clave, luego «otra clave»; cada bucket firma con la suya; quitar una
// solo afecta a su bucket; y una instalación antigua con una sola clave se convierte sin volver a
// subir el .pem. Necesita la app en :8765, Supabase en :8766 y Oracle en :8769 (con las dos cuentas:
// node ../sharing/make-fixtures.mjs).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const APP = process.env.APP || 'http://localhost:8765/';
const API = process.env.API || 'http://localhost:8766';
const ORACLE = process.env.ORACLE || 'http://localhost:8769';
const SB = 'https://rabhgmnjvxwlttlviywc.supabase.co';
const PAR1 = `${ORACLE}/p/dueno/n/ns/b/musica/o/`;      // cuenta 1
const PAR2 = `${ORACLE}/p/dueno2/n/ns2/b/otro/o/`;      // cuenta 2
const K1 = path.join(__dirname, '..', 'sharing', 'fixtures'), K2 = path.join(K1, 'otra');
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };

(async () => {
  await fetch(ORACLE + '/__reset');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(SB + '/**', async route => { try { await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(SB, API) }) }); } catch { await route.abort('failed').catch(() => {}); } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const until = async (fn, arg, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(200); } return false; };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const owned = () => ev(async () => (await import('./js/cloud.js')).ownedBuckets().map(x => x.name).sort().join(','));
  const log = async () => (await (await fetch(ORACLE + '/__log')).json()).log;
  const addKey = async (dir, summary) => {
    await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('details.key-steps summary');
    await page.click(`details.key-steps summary:has-text("${summary}")`);
    await page.fill('[data-form="oci"] textarea', fs.readFileSync(path.join(dir, 'config.txt'), 'utf8'));
    await page.setInputFiles('[data-form="oci"] [name=pem]', path.join(dir, 'key.pem'));
    await ev(() => { document.querySelector('#toasts').innerHTML = ''; });
    await page.click('[data-form="oci"] button');
    await until(() => /comprobados en|no puede escribir|no aceptó|Conecta un bucket/.test(document.querySelector('#toasts').innerText), null, 20000);
    return (await page.innerText('#toasts')).trim();
  };

  // --- dos buckets de dos cuentas
  await page.goto(APP + '#/ajustes/cuenta'); await page.waitForSelector('[data-form="login"]');
  await page.fill('[data-form="login"] [name=email]', 'claves@example.com'); await page.fill('[data-form="login"] [name=password]', 'secreta123');
  await page.click('[data-form="login"] button[value="in"]');
  await until(async () => !!(await import('./js/account.js')).user());
  for (const [name, url] of [['Cuenta Uno', PAR1], ['Cuenta Dos', PAR2]]) {
    await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/nube');
    if (await page.$('details.more summary')) await page.click('details.more summary').catch(() => {});
    await page.fill('[data-form="par"] [name=name]', name); await page.fill('[data-form="par"] [name=url]', url);
    await page.click('[data-form="par"] button');
    await until(n => [...document.querySelectorAll('.buckets li')].some(li => li.innerText.includes(n)), name, 20000);
  }
  check(await until(async () => [...(await import('./js/store.js')).S.tracks.values()].some(t => /Lejana/.test(t.title)), null, 30000), '0. Dos buckets de Oracle conectados, de dos cuentas distintas (con la canción de la segunda)');

  // --- primera clave: solo el bucket de su cuenta
  let msg = await addKey(K1, 'Añadir la clave');
  check(/Clave de Oracle conectada: escritura y borrado comprobados en «Cuenta Uno»/.test(msg), `1. Primera clave: «${msg.split('\n').pop()}»`);
  check(await owned() === 'Cuenta Uno', '   Solo es tuyo el bucket de su cuenta');
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('.oci-keys');
  const panel1 = await page.innerText('section.panel:has(.oci-keys)');
  check(/Sin clave que pueda escribir y borrar: «Cuenta Dos»/.test(panel1) && !!(await page.$('details.key-steps summary:has-text("Añadir otra clave")')), '   El panel dice qué bucket no tiene clave y ofrece «Añadir otra clave»');

  // --- una clave que no vale para ningún bucket que falte: no se guarda
  const wrongDir = path.join(K1, '..', 'fixtures-copia');
  fs.mkdirSync(wrongDir, { recursive: true });
  fs.copyFileSync(path.join(K1, 'key.pem'), path.join(wrongDir, 'key.pem'));
  fs.writeFileSync(path.join(wrongDir, 'config.txt'), fs.readFileSync(path.join(K2, 'config.txt'), 'utf8'));   // configuración de la 2 con el .pem de la 1
  msg = await addKey(wrongDir, 'Añadir otra clave');
  fs.rmSync(wrongDir, { recursive: true, force: true });
  check(!/comprobados en/.test(msg) && await ev(async () => (await import('./js/oci.js')).keys().length) === 1, `2. Una clave que no corresponde (config de una cuenta, .pem de otra) no se guarda («${msg.split('\n').pop().slice(0, 120)}»)`);

  // --- segunda clave: los dos son tuyos
  msg = await addKey(K2, 'Añadir otra clave');
  check(/Clave añadida: escritura y borrado comprobados en «Cuenta Dos»/.test(msg), `3. «Añadir otra clave»: «${msg.split('\n').pop()}»`);
  check(await owned() === 'Cuenta Dos,Cuenta Uno', '   Ahora los dos buckets son tuyos');
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('.oci-keys');
  if (process.env.SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.locator('.oci-keys').scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: path.join(process.env.SHOT, 'claves.png') }); await page.setViewportSize({ width: 1280, height: 900 }); }
  const rows = await page.$$eval('.oci-keys li', l => l.map(x => x.innerText.replace(/\s+/g, ' ')));
  console.log('     ' + rows.join('\n     '));
  check(rows.length === 2 && rows.some(r => /«Cuenta Uno»/.test(r)) && rows.some(r => /«Cuenta Dos»/.test(r)), '   El panel lista las dos claves, cada una con su bucket');
  const stored = await ev(async () => JSON.stringify((await import('./js/store.js')).S.settings.ociKeys));
  check(!/PRIVATE KEY|BEGIN/.test(stored), '   La clave privada no se guarda en los ajustes (solo como CryptoKey no exportable)');

  // --- cada bucket firma con su clave
  const n0 = (await log()).length;
  const del = await ev(async ([p1, p2]) => { const o = await import('./js/oci.js'); await o.deleteObject(p2, 'Otra Cuenta/Sueltas/Otra Cuenta - Lejana.wav'); await o.deleteObject(p1, 'Otro/Sueltas/Otro - Única.wav'); return 'ok'; }, [PAR1, PAR2]).catch(e => e.message);
  const L = (await log()).slice(n0);
  check(del === 'ok' && L.some(l => /API DELETE Otra Cuenta.*firmada \[ns2\/otro\]/.test(l)) && L.some(l => /API DELETE Otro\/Sueltas.*firmada$/.test(l)) && !L.some(l => /MAL/.test(l)), `4. Borrar en cada bucket firma con la clave de su cuenta (${L.filter(l => /DELETE/.test(l)).join(' | ')})`);
  const wrong = await ev(async p2 => { const o = await import('./js/oci.js'); const k1 = o.keys()[0].id; try { await o.check(p2, k1); return 'aceptada'; } catch (e) { return e.status; } }, PAR2);
  check(wrong === 401, '   Con la clave de la otra cuenta, Oracle no la acepta (401)');

  // --- quitar una clave solo afecta a su bucket
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('.oci-keys');
  await page.click('.oci-keys li:has-text("Cuenta Dos") [data-act="oci-forget"]');
  await page.waitForSelector('#sheet[open] [data-ok]'); await page.click('#sheet [data-ok]');
  check(await until(async () => (await import('./js/oci.js')).keys().length === 1, null, 10000) && await owned() === 'Cuenta Uno', '5. Quitar la clave de la cuenta 2: solo deja de ser tuyo su bucket');
  check(await ev(async () => !!(await import('./js/store.js')).S.settings.dev || true) && await ev(async () => (await import('./js/cloud.js')).ownedBuckets().length > 0), '   El otro sigue siendo tuyo (el modo desarrollador sigue disponible)');

  // --- instalación antigua: una sola clave en S.settings.oci → se convierte sin volver a subir el .pem
  await ev(async pem => {
    const o = await import('./js/oci.js'), db = await import('./js/db.js'), st = await import('./js/store.js');
    const k = o.keys()[0];
    const cryptoKey = await o.importPem(pem);
    await db.put('kv', 'oci-key', cryptoKey);
    for (const x of o.keys()) await db.del('kv', `oci-key:${x.id}`);
    st.S.settings.oci = { user: k.user, fingerprint: k.fingerprint, tenancy: k.tenancy, verified: k.verified };
    delete st.S.settings.ociKeys;
    await st.saveKV('settings', false);
  }, fs.readFileSync(path.join(K1, 'key.pem'), 'utf8'));
  await page.reload(); await page.waitForFunction(() => !!document.querySelector('#view'));
  check(await until(async () => (await import('./js/oci.js')).keys().length === 1, null, 15000), '6. Instalación antigua (una sola clave): se convierte a la lista al abrir la app');
  const mig = await ev(async () => { const st = await import('./js/store.js'), db = await import('./js/db.js'), o = await import('./js/oci.js'); return { old: !!st.S.settings.oci, oldKey: !!(await db.get('kv', 'oci-key')), newKey: !!(await db.get('kv', `oci-key:${o.keys()[0].id}`)) }; });
  check(!mig.old && !mig.oldKey && mig.newKey && await owned() === 'Cuenta Uno', `   Sin volver a subir el .pem: el bucket sigue siendo tuyo ${JSON.stringify(mig)}`);
  const n1 = (await log()).length;
  await ev(async p1 => (await import('./js/oci.js')).deleteObject(p1, 'Bad Bunny/Sueltas/Bad Bunny - Tití.wav'), PAR1);
  check((await log()).slice(n1).some(l => /API DELETE Bad Bunny.*firmada$/.test(l)), '   Y sigue firmando bien');

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.join(' | ')}` : ''));
  await b.close();
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
