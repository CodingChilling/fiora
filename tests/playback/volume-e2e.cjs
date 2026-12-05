// Volumen por dispositivo: antes se copiaba entre dispositivos por la cuenta y un móvil (sin barra de
// volumen) podía quedarse sonando bajo con el volumen elegido en el ordenador. Ahora cada dispositivo
// guarda el suyo, al actualizar vuelve al 100 % y «Reproduciendo» tiene su barra (salvo en navegadores
// que no dejan cambiar el volumen, como el de iPhone). Necesita solo la app en :8765.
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
const SONGS = [['Uno', 330], ['Dos', 392]].map(([n, f]) => ({ name: `Volumen - ${n}.wav`, mimeType: 'audio/wav', buffer: wav(20, f) }));

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const until = async (page, fn, arg, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(100); } return false; };
  async function phone(name, init = null) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(`${name}: ${e.message}`));
    await page.goto(APP + '#/inicio'); await page.waitForSelector('#nav-links a');
    await page.setInputFiles('#pick-files', SONGS);
    await until(page, async () => (await import('./js/store.js')).S.tracks.size >= 2);
    return page;
  }
  const state = page => page.evaluate(async () => { const pl = await import('./js/player.js'); return { el: pl.P.audio.volume, vol: pl.volume(), playing: !pl.P.audio.paused }; });
  const play = async page => {
    await page.evaluate(async () => { const st = await import('./js/store.js'), pl = await import('./js/player.js'); pl.playQueue([...st.S.tracks.values()], 0); });
    await until(page, async () => { const pl = await import('./js/player.js'); return !pl.P.audio.paused && pl.P.audio.currentTime > 0.2; });
  };

  // --- 1. un móvil que heredó un volumen bajo de otro dispositivo (versión anterior)
  const A = await phone('A');
  await A.evaluate(async () => { const st = await import('./js/store.js'); st.S.settings.volume = 0.2; st.S.settings.volAt = Date.now(); delete st.S.settings.volLocal; await st.saveKV('settings', false); });
  await A.reload(); await A.waitForSelector('#nav-links a');
  await play(A);
  let s = await state(A);
  check(s.playing && s.vol === 1 && s.el === 1, `1. Al actualizar, el móvil que tenía un 20 % heredado vuelve al 100 % (volumen del elemento: ${s.el})`);

  // --- 2. una copia de la cuenta (de otro dispositivo, versión anterior) con 20 % más reciente no lo cambia
  await A.evaluate(async () => (await import('./js/sync.js')).merge({ v: 2, at: Date.now(), playlists: [], favs: {}, prefs: { volume: { v: 0.2, at: Date.now() + 60000 } } }));
  s = await state(A);
  check(s.vol === 1 && s.el === 1, '2. Una copia de la cuenta con un volumen del 20 % ya no lo cambia');
  const snap = await A.evaluate(async () => JSON.stringify((await import('./js/sync.js')).snapshot(true).prefs));
  check(!/"volume"/.test(snap), '3. El volumen no se sube a la cuenta');

  // --- 4. barra de volumen en «Reproduciendo» en el móvil
  check(!(await A.isVisible('#mini .js-vol')), '4. En el móvil la barra inferior no tiene volumen…');
  await A.click('#mini [data-act="open-now"]'); await A.waitForSelector('#now:not([hidden])');
  check(await A.isVisible('#now .now-vol input.js-vol'), '   …pero «Reproduciendo» sí tiene barra de volumen');
  if (process.env.SHOT) { await A.waitForTimeout(400); await A.screenshot({ path: require('path').join(process.env.SHOT, 'volumen.png') }); }
  await A.$eval('#now .js-vol', el => { el.value = 40; el.dispatchEvent(new Event('input', { bubbles: true })); });
  s = await state(A);
  check(Math.abs(s.el - 0.4) < 0.01 && s.vol === 0.4, `   Moverla al 40 %: suena al 40 % (${s.el})`);
  check(await A.$eval('#now .js-vol', el => el.style.getPropertyValue('--p')) === '40%', '   La barra se pinta al 40 %');
  await A.reload(); await A.waitForSelector('#nav-links a');
  await play(A);
  s = await state(A);
  check(Math.abs(s.el - 0.4) < 0.01 && s.vol === 0.4, '5. El volumen de este dispositivo se recuerda al recargar (y no vuelve al 100 %)');

  // --- 6. navegador que no deja cambiar el volumen (iPhone, iPad): no se ofrece la barra
  const I = await phone('I', () => { Object.defineProperty(HTMLMediaElement.prototype, 'volume', { get() { return 1; }, set() {}, configurable: true }); });
  await play(I);
  await I.click('#mini [data-act="open-now"]'); await I.waitForSelector('#now:not([hidden])');
  check(!(await I.$('#now .js-vol')), '6. En un navegador que no deja cambiar el volumen (iPhone) no aparece la barra');

  check(!errs.length, 'Sin errores de JavaScript' + (errs.length ? `: ${errs.join(' | ')}` : ''));
  await b.close();
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
