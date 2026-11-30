// Varios servicios de IA (modo desarrollador): se configuran dos, el segundo hace de respaldo si el
// primero falla o tarda más de lo indicado; el que falla se deja para el final un rato; si fallan todos,
// se dice; se pueden reordenar y quitar. Los servicios de IA se simulan.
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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fiora-respaldo-'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
function song(file, tags, freq) {
  const meta = Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]);
  const out = path.join(TMP, file);
  ff('-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, ...meta, ...(file.endsWith('.mp3') ? ['-id3v2_version', '3'] : []), out);
  return fs.readFileSync(out);
}
const FILES = {
  'a.mp3': song('a.mp3', { title: 'Uno', artist: 'Grupo' }, 300),
  'b.mp3': song('b.mp3', { title: 'Dos', artist: 'Grupo' }, 330),
  'c.mp3': song('c.mp3', { title: 'Tres', artist: 'Grupo' }, 360),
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
  const mode = { custom: 'ok', openai: 'ok' }, calls = [];
  const answer = (route, who) => {
    const body = JSON.parse(route.request().postData() || '{}');
    const songs = JSON.parse(body.messages.find(m => m.role === 'user').content).canciones;
    const out = mode[who] === 'incomplete' ? songs.slice(0, -1) : songs;
    const known = mode[who] !== 'unrecognized';
    return json(route, { choices: [{ message: { content: JSON.stringify({ songs: out.map(s => ({
      i: s.i, genres: known ? [who === 'custom' ? 'Género A' : 'Género B'] : [], moods: known ? ['alegre'] : [],
    })) }) }, finish_reason: 'stop' }] });
  };
  const serve = who => async route => {
    calls.push(who);
    if (mode[who] === 'error' || (mode[who] === 'second-error' && calls.length > 1)) return json(route, { error: { message: `${who} caído` } }, 500);
    if (mode[who] === 'slow') await new Promise(r => setTimeout(r, 8000));
    return answer(route, who).catch(() => {});
  };
  await ctx.route(AI + '/**', serve('custom'));
  await ctx.route('https://api.openai.com/**', serve('openai'));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  const until = async (fn, arg, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(200); } return false; };
  const cloudSaved = () => until(async () => { const st = await import('./js/store.js'); return [...st.S.tracks.values()].every(t => !t.cloudName || !st.fileOutdated(t)); }, null, 60000);
  const tagsOf = async name => {
    const obj = await (await fetch(OWNER_PAR + encodeURIComponent(name))).arrayBuffer();
    const f = path.join(TMP, 'subido-' + name); fs.writeFileSync(f, Buffer.from(obj));
    return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', f]).toString()).format.tags || {};
  };

  // --- cuenta, bucket, clave de API, modo desarrollador y la IA
  await page.goto(APP + '#/ajustes/cuenta'); await page.waitForSelector('[data-form="login"]');
  await page.fill('[data-form="login"] [name=email]', 'respaldo@example.com'); await page.fill('[data-form="login"] [name=password]', 'secreta123');
  await page.click('[data-form="login"] button[value="in"]');
  await until(async () => !!(await import('./js/account.js')).user());
  await page.goto(APP + '#/ajustes/nube');
  if (await page.$('details.more summary')) await page.click('details.more summary');
  await page.fill('[data-form="par"] [name=name]', 'Mi música'); await page.fill('[data-form="par"] [name=url]', OWNER_PAR);
  await page.click('[data-form="par"] button');
  await until(async () => (await import('./js/store.js')).S.tracks.size >= 3, null, 30000);
  await page.goto(APP + '#/ajustes/desarrollador');
  await page.click('details.key-steps summary');
  await page.fill('[data-form="oci"] textarea', fs.readFileSync(path.join(KEYS, 'config.txt'), 'utf8'));
  await page.setInputFiles('[data-form="oci"] [name=pem]', path.join(KEYS, 'key.pem'));
  await page.click('[data-form="oci"] button');
  await page.waitForSelector('[data-act="oci-forget"]', { timeout: 15000 });
  await page.evaluate(async () => { const { S, saveKV } = await import('./js/store.js'); S.settings.dev = true; await saveKV('settings', false); });
  const genres = () => page.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()].map(t => (t.genres || []).join()).sort().join('|'));
  const untag = async (resetCooldown = true) => {
    await dismiss();
    await page.evaluate(async reset => {
      const st = await import('./js/store.js');
      await st.setEdits([...st.S.tracks.values()].map(t => [t, { genres: [], moods: [], aiTagged: false }]));
      if (reset) (await import('./js/ai.js')).resetDown();
      document.querySelector('#toasts').innerHTML = '';
    }, resetCooldown);
  };
  // Al quitar las etiquetas para repetir, la app ofrece escribir los archivos: aquí no hace falta.
  const dismiss = async () => {
    await page.waitForTimeout(300);
    if (await page.$('#sheet[open]')) { await page.click('#sheet [data-x]'); await page.waitForFunction(() => !document.querySelector('#sheet[open]')); }
  };
  const tagAll = async () => {
    await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-act="ai-tag-all"]:not([disabled])');
    await dismiss();
    await page.click('[data-act="ai-tag-all"]'); await page.waitForSelector('#sheet[open] [data-ok]');
    const text = await page.innerText('#sheet');
    const t0 = Date.now();
    await page.click('#sheet [data-ok]');
    await until(() => /etiquetad|Se detuvo/.test(document.querySelector('#toasts').innerText), null, 60000);
    return { text, ms: Date.now() - t0, toasts: await page.innerText('#toasts') };
  };

  // --- configurar dos servicios desde Ajustes
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('[data-ai-provider]');
  await page.selectOption('[data-ai-provider]', 'custom'); await page.waitForSelector('[data-form="ai-key"] [name=url]');
  await page.fill('[data-form="ai-key"] [name=url]', AI); await page.fill('[data-form="ai-key"] [name=key]', 'clave-a'); await page.fill('[data-form="ai-key"] [name=model]', 'modelo-a');
  await page.click('[data-form="ai-key"] button.primary');
  await page.waitForSelector('.ai-order li');
  check((await page.$$('.ai-order li')).length === 1 && !(await page.$('[data-ai-wait]')), '1. Un servicio: aparece en «Servicios en uso», sin tiempo de respaldo');
  await page.selectOption('[data-ai-provider]', 'openai'); await page.waitForFunction(() => !document.querySelector('[data-form="ai-key"] [name=url]'));
  await page.fill('[data-form="ai-key"] [name=key]', 'sk-prueba'); await page.fill('[data-form="ai-key"] [name=model]', 'gpt-prueba');
  await page.click('[data-form="ai-key"] button.primary');
  check(await until(() => /queda como respaldo n\.º 1/.test(document.querySelector('#toasts').innerText)), '2. Al guardar otro: «OpenAI (GPT, Codex) queda como respaldo n.º 1»');
  await page.waitForSelector('[data-ai-wait]');
  const items = await page.$$eval('.ai-order li', l => l.map(x => x.innerText.replace(/\s+/g, ' ')));
  console.log('     ' + items.join('\n     '));
  check(items.length === 2 && /Otro servicio.*Principal · modelo-a/.test(items[0]) && /OpenAI.*Respaldo · gpt-prueba/.test(items[1]), '   Lista: 1. el principal, 2. el respaldo');
  await page.selectOption('[data-ai-wait]', '20');
  check(await until(async () => (await import('./js/store.js')).S.settings.ai.wait === 20), '   «Pasar al siguiente si tarda más de…» se guarda (20 s)');
  const saved = await page.evaluate(async () => JSON.stringify((await import('./js/store.js')).S.settings.ai.keys));
  check(!/sk-prueba|clave-a/.test(saved), '   Las claves se guardan cifradas');
  if (process.env.SHOT) await page.screenshot({ path: path.join(process.env.SHOT, 'respaldo.png'), clip: await (await page.$('.ai-chain')).boundingBox() });
  // Para la prueba, 2 s de espera.
  await page.evaluate(async () => { const { S, saveKV } = await import('./js/store.js'); S.settings.ai.wait = 2; await saveKV('settings', false); });

  // --- el principal falla
  mode.custom = 'error'; calls.length = 0;
  let r = await tagAll();
  check(/y, si falla o tarda, OpenAI/.test(r.text), '3. El aviso nombra el respaldo');
  check(await genres() === 'Género B|Género B|Género B' && calls.join() === 'custom,openai', `   El principal falla (500) y responde el respaldo (${calls.join(' → ')})`);
  check(/ha fallado \(.*\)\. Se sigue con OpenAI/.test(r.toasts), '   Se avisa del cambio');
  // --- el que ha fallado se deja para el final un rato
  await untag(false); mode.custom = 'ok'; calls.length = 0;
  r = await tagAll();
  check(calls.join() === 'openai' && await genres() === 'Género B|Género B|Género B', `4. Recién fallado, el principal se deja para el final unos minutos (${calls.join(' → ')})`);

  // --- el principal tarda demasiado
  await untag();
  mode.custom = 'slow'; calls.length = 0;
  r = await tagAll();
  check(calls.join() === 'custom,openai' && await genres() === 'Género B|Género B|Género B' && r.ms < 7000, `5. El principal no contesta en 2 s: responde el respaldo (${(r.ms / 1000).toFixed(1)} s en total)`);
  check(/no ha respondido en 2 segundos/.test(r.toasts), '   El aviso dice que no respondió a tiempo');

  // --- fallan todos
  await untag();
  mode.custom = 'error'; mode.openai = 'error'; calls.length = 0;
  r = await tagAll();
  check(/Ningún servicio de IA ha respondido/.test(r.toasts) && calls.join() === 'custom,openai' && await genres() === '||', `6. Si fallan todos, se dice y no se etiqueta nada («${(r.toasts.split('\n').find(l => /Ningún/.test(l)) || '').trim().slice(0, 90)}»)`);

  // --- una respuesta incompleta no cuenta como «sin reconocer»
  await untag(); mode.custom = 'incomplete'; mode.openai = 'ok'; calls.length = 0;
  r = await tagAll();
  check(/un resultado válido para cada canción/.test(r.toasts) && calls.join() === 'custom,openai' && await genres() === 'Género B|Género B|Género B', '   Una respuesta incompleta hace que se use el respaldo');
  await untag(); mode.custom = 'unrecognized'; calls.length = 0;
  r = await tagAll();
  check(/3 sin nuevas etiquetas/.test(r.toasts) && calls.join() === 'custom' && await page.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()].every(t => t.aiTagged)), '   Una respuesta completa con listas vacías cuenta como válida');

  await untag(); mode.custom = 'ok'; calls.length = 0;
  const customKey = await page.evaluate(async () => {
    const { S, saveKV } = await import('./js/store.js');
    const key = S.settings.ai.keys.custom;
    S.settings.ai.keys.custom = { ...key, data: 'AA==' };
    await saveKV('settings', false);
    return key;
  });
  r = await tagAll();
  check(/clave guardada no se puede leer/.test(r.toasts) && calls.join() === 'openai' && await genres() === 'Género B|Género B|Género B', '   Una clave ilegible deja paso al respaldo sin llamar al proveedor principal');
  await page.evaluate(async key => {
    const { S, saveKV } = await import('./js/store.js');
    S.settings.ai.keys.custom = key;
    await saveKV('settings', false);
  }, customKey);

  // --- reordenar y quitar
  await untag();
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('.ai-order'); await dismiss();
  await page.click('[data-act="ai-move"][data-p="openai"][data-d="-1"]');
  await page.waitForFunction(() => /OpenAI/.test(document.querySelector('.ai-order li')?.innerText || ''));
  check(/Principal/.test(await page.innerText('.ai-order li:first-child')), '7. Subir: OpenAI pasa a ser el principal');
  mode.custom = 'ok'; mode.openai = 'ok'; calls.length = 0;
  r = await tagAll();
  check(calls.join() === 'openai' && await genres() === 'Género B|Género B|Género B', '   Y se usa primero');
  await untag();
  await page.goto(APP + '#/inicio'); await page.goto(APP + '#/ajustes/desarrollador'); await page.waitForSelector('.ai-order'); await dismiss();
  await page.click('[data-act="ai-drop"][data-p="openai"]');
  await page.waitForFunction(() => document.querySelectorAll('.ai-order li').length === 1);
  check(/Otro servicio/.test(await page.innerText('.ai-order')) && await page.evaluate(async () => !!(await import('./js/store.js')).S.settings.ai.keys.openai), '8. Quitar de la lista: deja de usarse, pero su clave se conserva');
  calls.length = 0;
  r = await tagAll();
  check(calls.join() === 'custom' && await genres() === 'Género A|Género A|Género A' && !/si falla/.test(r.text), '   Con uno solo, como siempre');
  await untag();
  await page.selectOption('[data-ai-provider]', 'custom');
  await page.waitForSelector('[data-form="ai-key"] [name=url]');
  await page.click('[data-act="ai-drop"][data-p="custom"]');
  await page.waitForFunction(() => !document.querySelector('.ai-order, [data-act="ai-tag-all"]'));
  check(await page.evaluate(async () => {
    const { S } = await import('./js/store.js');
    return S.settings.ai.order.length === 0 && !!S.settings.ai.keys.custom;
  }), '   Quitar el último servicio, incluso el que se está editando, desactiva el etiquetado y conserva la clave');
  await page.click('[data-form="ai-key"] button.primary');
  await page.waitForSelector('[data-act="ai-tag-all"]:not([disabled])');

  // --- un lote fallido conserva tanto los resultados previos como las etiquetas originales
  await page.evaluate(async () => {
    const st = await import('./js/store.js');
    const real = [...st.S.tracks.values()];
    await st.setEdits(real.map(t => [t, { genres: t.title === 'Uno' ? ['Jazz'] : [], moods: t.title === 'Dos' ? ['oscura'] : [], aiTagged: t.title === 'Uno', aiTagAttempt: null }]));
    for (let i = 1; i <= 18; i++) await st.saveTrack({ id: `lote-${i}`, title: `Canción de prueba ${i}`, artist: 'Grupo', fileName: `lote-${i}.mp3`, genres: [], moods: [] });
  });
  mode.custom = 'second-error'; calls.length = 0;
  r = await tagAll();
  const tracks = await page.evaluate(async () => [...(await import('./js/store.js')).S.tracks.values()]);
  check(/20 canciones etiquetadas.*Se detuvo/.test(r.toasts) && tracks.filter(t => t.aiTagged).length === 20 && !tracks.find(t => t.id === 'lote-18').aiTagged, '9. Un fallo en el segundo lote conserva las etiquetas del primero y deja pendientes las demás');
  check(tracks.some(t => t.title === 'Uno' && t.genres.join() === 'Jazz' && t.moods.join() === 'alegre') && tracks.some(t => t.title === 'Dos' && t.genres.join() === 'Género A' && t.moods.join() === 'oscura'), '   Completa el campo que falta y conserva el género o ambiente que ya existe');
  await page.waitForSelector('#sheet[open] [data-ok]');
  check(/3 archivos/.test(await page.innerText('#sheet')), '   Ofrece guardar los tres archivos que sí se pudieron etiquetar');
  await page.click('#sheet [data-ok]');
  check(await cloudSaved() && (await tagsOf('a.mp3')).genre === 'Jazz' && (await tagsOf('b.mp3')).genre === 'Género A', '   Los archivos guardados conservan sus etiquetas y reciben las nuevas');

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''));
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
