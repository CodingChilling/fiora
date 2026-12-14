// Última canción en este dispositivo: al volver a abrir Fiora aparece en pausa, en el punto donde se
// quedó, con sus colas (la lista con su continuación automática y la cola del usuario). Sin historial y
// sin ir a la cuenta.
// Necesita la app en :8765 y el emulador de radios en :8767.
const { chromium } = require('playwright');
const APP = process.env.APP || 'http://localhost:8765/';
const RB = process.env.RB || 'http://localhost:8767';
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };

function wav(secs, freq = 440, sr = 22050) {
  const n = sr * secs, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.sin((2 * Math.PI * freq * i) / sr) * 16000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}
const SONGS = [['Uno', 330], ['Dos', 392], ['Tres', 440], ['Cuatro', 494], ['Cinco', 523]].map(([n, f]) => ({ name: `Última - ${n}.wav`, mimeType: 'audio/wav', buffer: wav(60, f) }));
const RADIO = { id: 'radio:prueba-1', uuid: 'prueba-1', radio: true, title: 'Radio de prueba', url: `${RB}/stream/5ea1c0de-0000-4000-8000-000000000001.mp3`, artist: 'España', album: 'Radio en directo', cc: 'ES' };

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.route('https://roto.example/**', r => r.fulfill({ status: 404, body: 'no' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  const until = async (fn, arg, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(100); } return false; };
  const st = () => page.evaluate(async () => { const pl = await import('./js/player.js'), S = (await import('./js/store.js')).S; const t = pl.P.current; return { title: t?.title || '', t: pl.P.audio.currentTime, paused: pl.P.audio.paused, mini: !document.querySelector('#mini').hidden, miniText: document.querySelector('#mini').innerText, stats: t && S.stats[t.id] ? { ...S.stats[t.id] } : null }; });
  const play = title => page.evaluate(async t => { const st = await import('./js/store.js'), pl = await import('./js/player.js'); pl.playQueue([[...st.S.tracks.values()].find(x => x.title === t)]); }, title);
  const reopen = async () => { await page.reload(); await page.waitForSelector('#nav-links a'); };
  await page.goto(APP + '#/inicio'); await page.waitForSelector('#nav-links a');
  await page.setInputFiles('#pick-files', SONGS);
  await until(async () => (await import('./js/store.js')).S.tracks.size >= 5);

  // --- 1. pausada a mitad de canción → al volver, en pausa en ese punto
  await play('Dos');
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Dos' && !pl.P.audio.paused && pl.P.audio.currentTime > 0.2; });
  await page.evaluate(async () => { const pl = await import('./js/player.js'); pl.seek(21); });
  await page.waitForTimeout(600);
  await page.evaluate(async () => (await import('./js/player.js')).pause());
  await until(async () => (await import('./js/player.js')).P.audio.paused);
  const before = (await st()).stats;
  await reopen();
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Dos' && pl.P.audio.currentTime > 15; }, null, 10000);
  let s = await st();
  check(s.title === 'Dos' && s.paused && s.mini && /Dos/.test(s.miniText), '1. Al volver a abrir Fiora aparece «Dos» en el reproductor, en pausa');
  check(Math.abs(s.t - 21) < 2, `   En el punto donde se quedó (${s.t.toFixed(1)} s)`);
  check(JSON.stringify(s.stats) === JSON.stringify(before), '   Abrir la app no cuenta como escucha ni como salto');

  // --- 2. al darle al play sigue desde ahí
  await page.click('#mini .mob.js-play');
  await until(async () => !(await import('./js/player.js')).P.audio.paused, null, 8000);
  s = await st();
  check(!s.paused && s.t > 19, `2. Al darle al play sigue desde ahí (${s.t.toFixed(1)} s)`);

  // --- 3. cerrar la app mientras suena (sin pausar): también se recuerda
  await page.evaluate(async () => { const pl = await import('./js/player.js'); pl.seek(40); });
  await page.waitForTimeout(800);
  await reopen();
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Dos' && pl.P.audio.currentTime > 30; }, null, 10000);
  s = await st();
  check(s.title === 'Dos' && s.paused && Math.abs(s.t - 40) < 3, `3. Cerrar la app mientras suena: al volver, en pausa por donde iba (${s.t.toFixed(1)} s)`);

  // --- 4. cambiar de canción guarda la nueva (desde su principio, no la posición de la anterior)
  await play('Uno');
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.title === 'Uno' && !pl.P.audio.paused; });
  await reopen();
  await until(async () => (await import('./js/player.js')).P.current?.title === 'Uno', null, 10000);
  await page.waitForTimeout(500);
  s = await st();
  check(s.title === 'Uno' && s.paused && s.t < 5, `4. Al cambiar de canción se guarda la nueva, desde su principio (${s.t.toFixed(1)} s)`);

  // --- 5. recuperarla y pasar a otra sin escucharla no cuenta como salto
  const skips0 = (await st()).stats?.skips || 0;
  await play('Dos');
  await page.waitForTimeout(500);
  const unoStats = await page.evaluate(async () => { const S = (await import('./js/store.js')).S; const t = [...S.tracks.values()].find(x => x.title === 'Uno'); return S.stats[t.id] || {}; });
  check((unoStats.skips || 0) === skips0, '5. Pasar a otra sin haber escuchado la recuperada no la cuenta como saltada');

  // --- 6. solo en este dispositivo: no va a la cuenta
  const snap = await page.evaluate(async () => JSON.stringify((await import('./js/sync.js')).snapshot(true)));
  check(!/last-play|last-queue|"pos"/.test(snap), '6. La última canción y sus colas no se suben a la cuenta');

  // --- 7. una emisora también
  await page.evaluate(async r => (await import('./js/player.js')).playQueue([r]), RADIO);
  await until(async () => { const pl = await import('./js/player.js'); return pl.P.current?.radio && !pl.P.audio.paused; }, null, 10000);
  await reopen();
  await until(async () => (await import('./js/player.js')).P.current?.title === 'Radio de prueba', null, 10000);
  s = await st();
  check(s.title === 'Radio de prueba' && s.paused && s.mini, '7. Con una emisora: al volver aparece en pausa');
  await page.click('#mini .mob.js-play');
  check(await until(async () => !(await import('./js/player.js')).P.audio.paused, null, 10000), '   y suena al darle al play');

  // --- 8. si al abrir no se puede cargar, aparece igualmente y sin avisos de error
  await page.evaluate(async () => (await import('./js/player.js')).playQueue([{ id: 'x1', title: 'Inalcanzable', url: 'https://roto.example/a.mp3' }]));
  await page.waitForTimeout(800);
  await reopen();
  await until(async () => (await import('./js/player.js')).P.current?.title === 'Inalcanzable', null, 10000);
  await page.waitForTimeout(1200);
  s = await st();
  const toasts = await page.innerText('#toasts');
  check(s.title === 'Inalcanzable' && s.paused && !/No se pudo reproducir/.test(toasts), '8. Si al abrir no se puede cargar, aparece en pausa sin avisos de error');

  // --- 9. las colas: la lista con su continuación automática y la cola del usuario
  const qs = () => page.evaluate(async () => { const pl = await import('./js/player.js'), P = pl.P; return { now: P.current?.title || '', queue: P.queue.map(t => t.title), index: P.index, autoFrom: P.autoFrom, user: P.user.map(t => t.title), fromUser: P.fromUser, shuffle: P.shuffle, t: P.audio.currentTime, paused: P.audio.paused }; });
  const byTitle = 'const S = (await import("./js/store.js")).S, T = n => [...S.tracks.values()].find(x => x.title === n);';
  await page.evaluate(async () => { const S = (await import('./js/store.js')).S, pl = await import('./js/player.js'); pl.playQueue([[...S.tracks.values()].find(x => x.title === 'Uno')]); pl.next(); });   // al acabarse la lista, sigue con parecidas
  await until(async () => { const P = (await import('./js/player.js')).P; return P.autoFrom === 1 && P.index === 1 && !P.audio.paused && P.audio.currentTime > 0.2; });
  await page.evaluate(new Function(`return (async () => { ${byTitle} const pl = await import('./js/player.js'); const auto = pl.P.queue.slice(2).map(t => t.title); pl.enqueue([T('Uno')]); pl.enqueue([T(auto[0])], true); pl.seek(12); })()`));
  await page.waitForTimeout(800);
  const q0 = await qs();
  await reopen();
  await until(async () => { const P = (await import('./js/player.js')).P; return !!P.current && P.audio.currentTime > 8; }, null, 10000);
  let q1 = await qs();
  check(q0.queue.length >= 3 && q0.autoFrom === 1 && q0.user.length === 2, `9. Antes de salir: ${q0.now}, lista ${q0.queue.join(' · ')} (automática desde la 2.ª) y tu cola ${q0.user.join(' · ')}`);
  check(q1.now === q0.now && q1.paused && Math.abs(q1.t - 12) < 2, `   Al volver, «${q1.now}» en pausa donde se quedó (${q1.t.toFixed(1)} s)`);
  check(JSON.stringify(q1.queue) === JSON.stringify(q0.queue) && q1.index === q0.index && q1.autoFrom === q0.autoFrom, '   La lista en reproducción vuelve igual, con su continuación automática');
  check(JSON.stringify(q1.user) === JSON.stringify(q0.user), `   Tu cola vuelve igual (${q1.user.join(' · ')})`);
  check(JSON.stringify(await page.evaluate(async () => { const pl = await import('./js/player.js'); return pl.P.queue.map((_, i) => pl.isAuto(i)); })) === JSON.stringify(q0.queue.map((_, i) => i > q0.index && i >= q0.autoFrom)), '   Las de la continuación automática siguen marcadas como automáticas');
  // sigue sonando en el mismo orden: primero tu cola, luego la lista
  await page.evaluate(async () => (await import('./js/player.js')).next());
  await until(async () => (await import('./js/player.js')).P.fromUser);
  const n1 = await qs();
  check(n1.now === q0.user[0] && n1.fromUser && n1.user.length === 1, `   «Siguiente» toca lo primero de tu cola («${n1.now}»)`);
  // ahora suena una canción de tu cola: al volver, sigue siéndolo y «anterior» vuelve a la lista
  await page.waitForTimeout(600);
  await reopen();
  await until(async () => !!(await import('./js/player.js')).P.current, null, 10000);
  q1 = await qs();
  check(q1.now === n1.now && q1.fromUser && JSON.stringify(q1.user) === JSON.stringify(n1.user) && JSON.stringify(q1.queue) === JSON.stringify(n1.queue), '   Si sonaba una de tu cola, al volver sigue siendo de tu cola y la lista queda donde estaba');
  await page.evaluate(async () => (await import('./js/player.js')).next());
  await until(async () => (await import('./js/player.js')).P.user.length === 0);
  q1 = await qs();
  check(q1.now === n1.user[0] && q1.fromUser, `   Después, lo siguiente de tu cola («${q1.now}»)`);
  await page.evaluate(async () => (await import('./js/player.js')).next());
  await until(async () => !(await import('./js/player.js')).P.fromUser);
  q1 = await qs();
  check(q1.now === q0.queue[q0.index + 1] && q1.index === q0.index + 1, `   Y luego la lista sigue por donde iba («${q1.now}»)`);
  // aleatorio: el orden mezclado y la vuelta al orden original
  await page.evaluate(new Function(`return (async () => { ${byTitle} const pl = await import('./js/player.js'); if (pl.P.shuffle) pl.toggleShuffle(); pl.playQueue(['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map(T), 0); pl.toggleShuffle(); })()`));
  await page.waitForTimeout(800);
  const sh0 = await qs();
  await reopen();
  await until(async () => !!(await import('./js/player.js')).P.current, null, 10000);
  const sh1 = await qs();
  await page.evaluate(async () => (await import('./js/player.js')).toggleShuffle());
  const sh2 = await qs();
  check(sh1.shuffle && JSON.stringify(sh1.queue) === JSON.stringify(sh0.queue) && JSON.stringify(sh2.queue) === '["Uno","Dos","Tres","Cuatro","Cinco"]', '   Con aleatorio: vuelve el mismo orden mezclado y, al quitarlo, el orden original');
  // una canción borrada de la biblioteca desaparece de las colas guardadas sin descolocar nada
  await page.evaluate(new Function(`return (async () => { ${byTitle} const pl = await import('./js/player.js'); if (pl.P.shuffle) pl.toggleShuffle(); pl.playQueue(['Uno', 'Dos', 'Tres', 'Cuatro'].map(T), 2); pl.enqueue([T('Cinco'), T('Uno')]); })()`));
  await page.waitForTimeout(800);
  await page.evaluate(async () => { const S = (await import('./js/store.js')).S, lib = await import('./js/library.js'), pl = await import('./js/player.js'); pl.pause(); await lib.removeTrack([...S.tracks.values()].find(x => x.title === 'Uno').id); });   // como si se borrara desde otro dispositivo
  await reopen();
  await until(async () => !!(await import('./js/player.js')).P.current, null, 10000);
  q1 = await qs();
  check(q1.now === 'Tres' && JSON.stringify(q1.queue) === '["Dos","Tres","Cuatro"]' && q1.index === 1 && JSON.stringify(q1.user) === '["Cinco"]', `   Lo que ya no está se salta: lista ${q1.queue.join(' · ')}, tu cola ${q1.user.join(' · ')}`);

  // --- 10. una canción que ya no está en la biblioteca no aparece
  await play('Dos'); await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const db = await import('./js/db.js'), pl = await import('./js/player.js');
    pl.pause(); pl.P.now = null;              // que al recargar no se vuelva a guardar la que suena
    const e = await db.get('kv', 'last-play'); await db.put('kv', 'last-play', { ...e, id: 'no-existe' });
  });
  await reopen(); await page.waitForTimeout(1200);
  s = await st();
  check(!s.title && !s.mini, '10. Si la canción ya no está en la biblioteca, no aparece nada');

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.join(' | ')}` : ''));
  await b.close();
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
