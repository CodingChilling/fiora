// Cambio de canción en segundo plano (pantalla bloqueada, otra app). En el móvil, si al acabar una
// canción hay que esperar a la red o a la base de datos para empezar la siguiente, ese hueco sin sonido
// puede hacer que la reproducción se pare. Se comprueba que la siguiente se prepara antes de que acabe la
// que suena (y empieza sin esperar a nada), que «sin conexión» momentáneo no para la reproducción, que
// la cola cambiada se respeta, el estado de los controles del sistema y el aviso al volver si se paró.
// Necesita solo la app en :8765.
const { chromium } = require('playwright');
const APP = process.env.APP || 'http://localhost:8765/';
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };

function wav(secs, freq = 440, sr = 22050) {
  const n = sr * secs, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.sin((2 * Math.PI * freq * i) / sr) * 16000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}
const SONGS = [['Uno', 330], ['Dos', 392], ['Tres', 440]].map(([n, f]) => ({ name: `Fondo - ${n}.wav`, mimeType: 'audio/wav', buffer: wav(8, f) }));
const STREAM = 'https://musica.example/'; // canciones «de la nube» servidas por la prueba

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // Estado de la página controlable desde la prueba: oculta / visible y «con» / «sin» conexión.
  await ctx.addInitScript(() => {
    window.__hidden = false; window.__offline = false;
    Object.defineProperty(document, 'visibilityState', { get: () => (window.__hidden ? 'hidden' : 'visible'), configurable: true });
    Object.defineProperty(document, 'hidden', { get: () => window.__hidden, configurable: true });
    Object.defineProperty(Navigator.prototype, 'onLine', { get: () => !window.__offline, configurable: true });
  });
  const served = [];
  await ctx.route(STREAM + '**', route => {
    const u = route.request().url(); served.push(u);
    if (/roto/.test(u)) return route.fulfill({ status: 404, body: 'no' });
    route.fulfill({ status: 200, contentType: 'audio/wav', body: wav(6, 500) });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  const until = async (fn, arg, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(50); } return false; };
  const hide = v => page.evaluate(v => { window.__hidden = v; document.dispatchEvent(new Event('visibilitychange')); }, v);
  await page.goto(APP + '#/inicio'); await page.waitForSelector('#nav-links a');
  await page.setInputFiles('#pick-files', SONGS);
  await until(async () => (await import('./js/store.js')).S.tracks.size >= 3);
  const st = () => page.evaluate(async () => {
    const pl = await import('./js/player.js'), e = pl.elements();
    const spare = e.all.find(x => x !== pl.P.audio && x.getAttribute('src'));
    return { title: pl.P.current?.title || '', t: pl.P.audio.currentTime, paused: pl.P.audio.paused, spare: !!spare, sounding: e.all.filter(x => !x.paused && x.getAttribute('src')).length,
      ms: navigator.mediaSession?.playbackState || '' };
  });
  const titles = names => page.evaluate(async names => { const st = await import('./js/store.js'), pl = await import('./js/player.js'); const all = [...st.S.tracks.values()]; pl.playQueue(names.map(n => all.find(t => t.title === n))); }, names);
  const seekEnd = secs => page.evaluate(async s => { const pl = await import('./js/player.js'); pl.seek(pl.P.audio.duration - s); }, secs);

  // --- 1. la siguiente se prepara antes de que acabe la que suena
  await titles(['Uno', 'Dos', 'Tres']);
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Uno' && !pl.P.audio.paused && pl.P.audio.currentTime > 0.2; });
  const prepared = await until(async () => { const pl = await import('./js/player.js'); return pl.elements().all.some(x => x !== pl.P.audio && x.getAttribute('src')); }, null, 5000);
  let s = await st();
  check(prepared && !s.paused && s.sounding === 1, '1. Mientras suena «Uno», «Dos» ya está cargada en el otro elemento (sin sonar a la vez)');
  check(s.ms === 'playing', '   Los controles del sistema saben que está sonando (playbackState «playing»)');

  // --- 2. en segundo plano y con la base de datos ocupada, el cambio no espera a nada
  await hide(true);
  await seekEnd(0.8);
  const gap = await page.evaluate(async () => {
    const pl = await import('./js/player.js');
    // La base de datos de los audios queda ocupada 4 s (como un móvil que va lento en segundo plano).
    const idb = await new Promise(r => { const q = indexedDB.open('fiora'); q.onsuccess = () => r(q.result); });
    const tx = idb.transaction('blobs', 'readwrite'), store = tx.objectStore('blobs'), t0 = performance.now();
    const spin = () => { store.get('__nada__').onsuccess = () => { if (performance.now() - t0 < 4000) spin(); }; };
    spin();
    const old = pl.P.audio;
    const ended = await new Promise(r => old.addEventListener('ended', () => r(performance.now()), { once: true }));
    await new Promise(r => { const f = () => { if (pl.P.current?.title === 'Dos' && !pl.P.audio.paused && pl.P.audio.currentTime > 0) r(); else setTimeout(f, 10); }; f(); });
    return { gap: performance.now() - ended, busy: performance.now() - t0 < 4000 };
  });
  check(gap.busy && gap.gap < 1000, `2. En segundo plano, «Dos» empieza ${Math.round(gap.gap)} ms después de acabar «Uno», aunque la base de datos siga ocupada`);
  s = await st();
  check(s.title === 'Dos' && !s.paused && s.sounding === 1, '   Suena «Dos» y solo «Dos»');

  // --- 3. si cambias la cola, se prepara la nueva siguiente
  await page.evaluate(async () => { const st = await import('./js/store.js'), pl = await import('./js/player.js'); pl.enqueue([[...st.S.tracks.values()].find(t => t.title === 'Uno')], true); });
  await seekEnd(1.5);
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Uno' && !pl.P.audio.paused && pl.P.audio.currentTime > 0.1; }, null, 8000);
  s = await st();
  check(s.title === 'Uno' && s.sounding === 1, '3. Si añades una canción para que suene a continuación, suena esa (no la que estaba preparada)');
  await page.evaluate(async () => (await import('./js/player.js')).pause());
  await until(async () => (await import('./js/player.js')).P.audio.paused);
  check((await st()).ms === 'paused', '   Al pausar, los controles del sistema lo saben («paused»)');

  // --- 4. canciones de la nube y el móvil dice «sin conexión» en segundo plano: no se para
  await page.evaluate(async url => { const pl = await import('./js/player.js'); pl.playQueue([{ id: 'n1', title: 'Nube Uno', url: url + 'uno.wav' }, { id: 'n2', title: 'Nube Dos', url: url + 'dos.wav' }]); }, STREAM);
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Nube Uno' && !pl.P.audio.paused && pl.P.audio.currentTime > 0.2; });
  await page.evaluate(() => { window.__offline = true; });
  await seekEnd(0.6);
  const cont = await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Nube Dos' && !pl.P.audio.paused && pl.P.audio.currentTime > 0.1; }, null, 8000);
  check(cont, '4. Canciones de la nube con el móvil diciendo «sin conexión» en segundo plano: pasa a la siguiente en vez de pararse');
  // sin precarga (la siguiente no estaba preparada): también lo intenta
  await page.evaluate(async url => { window.__offline = false; const pl = await import('./js/player.js'); pl.playQueue([{ id: 'n3', title: 'Nube Tres', url: url + 'tres.wav' }]); pl.enqueue([{ id: 'n4', title: 'Nube Cuatro', url: url + 'cuatro.wav' }]); }, STREAM);
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Nube Tres' && !pl.P.audio.paused && pl.P.audio.currentTime > 0.2; });
  await page.evaluate(async () => { window.__offline = true; const pl = await import('./js/player.js'); pl.next(true); });
  const cont2 = await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Nube Cuatro' && !pl.P.audio.paused; }, null, 8000);
  check(cont2, '   Y aunque la siguiente no estuviera preparada, la intenta en vez de pararse');
  await page.evaluate(() => { window.__offline = false; });

  // --- 5. si de verdad no se puede, al volver a la app se avisa de por qué se paró
  await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; });
  await page.evaluate(async url => { const pl = await import('./js/player.js'); pl.playQueue([1, 2, 3].map(i => ({ id: 'r' + i, title: `Rota ${i}`, url: `${url}roto${i}.wav` }))); }, STREAM);
  await until(async () => (await import('./js/player.js')).P.current?.title === 'Rota 3', null, 10000);
  await page.waitForTimeout(800);
  await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; });
  await hide(false);
  await page.waitForTimeout(300);
  const toast = await page.innerText('#toasts');
  check(/La reproducción se detuvo/.test(toast), `5. Al volver a la app se explica por qué se paró («${toast.trim().split('\n').pop()}»)`);

  // --- 6. «Suavizar pausa y reanudación» activado
  const soft = async fn => page.evaluate(fn);
  await page.evaluate(async () => { const st = await import('./js/store.js'); st.S.settings.fx = { ...(st.S.settings.fx || {}), pause: true }; });
  await titles(['Uno', 'Dos']);
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Uno' && !pl.P.audio.paused && pl.P.audio.currentTime > 0.3; });
  // con la app visible: pausa suave (baja a 0 y se pausa) y el sistema la reanuda por su cuenta
  await soft(async () => (await import('./js/player.js')).pause());
  await until(async () => (await import('./js/player.js')).P.audio.paused, null, 3000);
  const native = await soft(async () => { const pl = await import('./js/player.js'); const v0 = pl.P.audio.volume; await pl.P.audio.play(); await new Promise(r => setTimeout(r, 600)); return { v0, v: pl.P.audio.volume, playing: !pl.P.audio.paused }; });
  check(native.v0 < 0.05 && native.playing && native.v > 0.99, `6. Tras una pausa suave, si el sistema reanuda la canción por su cuenta, se oye (volumen ${native.v0.toFixed(2)} → ${native.v.toFixed(2)})`);
  // en segundo plano: pausa y reanudación al momento, sin depender del temporizador
  await hide(true);
  const bg = await soft(async () => {
    const pl = await import('./js/player.js');
    pl.pause(); const pausedNow = pl.P.audio.paused;
    await pl.resume(); const vNow = pl.P.audio.volume;
    return { pausedNow, vNow, playing: !pl.P.audio.paused };
  });
  check(bg.pausedNow && bg.playing && bg.vNow > 0.99, `   En segundo plano, pausar y reanudar (auriculares, pantalla de bloqueo) es inmediato y suena a su volumen (${bg.vNow.toFixed(2)})`);
  // si pasa a segundo plano a mitad de una reanudación suave, se termina ya
  await hide(false);
  const mid = await soft(async () => {
    const pl = await import('./js/player.js');
    pl.pause(); await new Promise(r => setTimeout(r, 600));
    pl.resume(); await new Promise(r => setTimeout(r, 60));
    const during = pl.P.audio.volume;
    window.__hidden = true; document.dispatchEvent(new Event('visibilitychange'));
    return { during, after: pl.P.audio.volume };
  });
  check(mid.during < 0.9 && mid.after > 0.99, `   Si se pasa a segundo plano a mitad de la reanudación suave, el volumen vuelve ya (${mid.during.toFixed(2)} → ${mid.after.toFixed(2)})`);
  await hide(false);
  await soft(async () => { const st = await import('./js/store.js'); st.S.settings.fx = { ...(st.S.settings.fx || {}), pause: false }; (await import('./js/player.js')).pause(); });

  // --- 7. «siguiente» desde la pantalla de bloqueo con mezclas y fundidos activados
  await page.evaluate(async () => { const st = await import('./js/store.js'); st.S.settings.fx = { fadeIn: 3, fadeOut: 3, mode: 'cross', cross: 4, pause: true, manual: true }; });
  await titles(['Uno', 'Dos', 'Tres']);
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Uno' && !pl.P.audio.paused && pl.P.audio.currentTime > 3.2; });
  await hide(true);
  const skip = await page.evaluate(async () => {
    const pl = await import('./js/player.js'), wait = ms => new Promise(r => setTimeout(r, ms));
    pl.next(false);                                   // botón «siguiente» del sistema
    await new Promise(r => { const f = () => (pl.P.current?.title === 'Dos' && !pl.P.audio.paused && pl.P.audio.currentTime > 0) ? r() : setTimeout(f, 5); f(); });
    await wait(100);
    const e = pl.elements();
    return { v: pl.P.audio.volume, sounding: e.all.filter(x => !x.paused && x.getAttribute('src')).length, out: e.outgoing.length };
  });
  check(skip.v > 0.99 && skip.sounding === 1 && !skip.out, `7. En segundo plano, «siguiente» con mezcla al saltar y fundido de entrada: la nueva suena ya a su volumen (${skip.v.toFixed(2)}), sin mezclar`);
  // fin de canción en segundo plano con mezcla cruzada y fundido de salida: ni baja a 0 ni se solapa
  await seekEnd(2.5);
  const end = await page.evaluate(async () => {
    const pl = await import('./js/player.js'), wait = ms => new Promise(r => setTimeout(r, ms));
    await wait(700);
    const vEnd = pl.P.audio.volume, mixed = pl.elements().outgoing.length;
    await new Promise(r => { const f = () => (pl.P.current?.title === 'Tres' && !pl.P.audio.paused && pl.P.audio.currentTime > 0) ? r() : setTimeout(f, 5); f(); });
    await wait(100);
    return { vEnd, mixed, vNew: pl.P.audio.volume };
  });
  check(end.vEnd > 0.99 && !end.mixed && end.vNew > 0.99, `   Al acabar una canción en segundo plano no se desvanece ni se mezcla: la siguiente empieza a su volumen (${end.vEnd.toFixed(2)} → ${end.vNew.toFixed(2)})`);
  // con la app abierta, las mezclas y fundidos siguen como siempre
  await hide(false);
  await page.waitForTimeout(400);
  const fg = await page.evaluate(async () => {
    const pl = await import('./js/player.js'), wait = ms => new Promise(r => setTimeout(r, ms));
    pl.next(false);
    await new Promise(r => { const f = () => (pl.P.current?.title !== 'Tres' && !pl.P.audio.paused && pl.P.audio.currentTime > 0) ? r() : setTimeout(f, 5); f(); });
    await wait(60);
    return { v: pl.P.audio.volume, out: pl.elements().outgoing.length };
  });
  check(fg.v < 0.9 && fg.out === 1, `   Con la app abierta, la mezcla al saltar y el fundido de entrada siguen igual (entra a ${fg.v.toFixed(2)}, mezclándose)`);
  await page.evaluate(async () => { const st = await import('./js/store.js'), pl = await import('./js/player.js'); st.S.settings.fx = {}; pl.pause(); });

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.join(' | ')}` : ''));
  await b.close();
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
