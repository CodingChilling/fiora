// Estadísticas por pestañas de Perfil y resúmenes del mes y del año, con datos sembrados (seed-stats.cjs).
// Solo necesita la app en :8765 y los audios de ../playlists/fixtures. No usa Supabase.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const APP = process.env.APP || 'http://localhost:8765/';
const FIX = path.join(__dirname, '..', 'playlists', 'fixtures', 'audio');
const SHOTS = process.env.SHOTS || '';
const seed = require('./seed-stats.cjs');
let ok = 0, fails = 0;
const check = (c, m) => { if (c) { ok++; console.log('ok  ', m); } else { fails++; console.log('FAIL', m); } };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const audio = fs.readdirSync(FIX).map(f => ({ name: f, mimeType: 'audio/wav', buffer: fs.readFileSync(path.join(FIX, f)) }));
  const until = async (page, fn, arg, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await page.waitForTimeout(150); } return false; };
  async function device(name, mobile) {
    const ctx = await b.newContext({ ...(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 900 } }), acceptDownloads: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(`${name}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|GPU stall|GL Driver/.test(m.text())) errs.push(`${name} consola: ${m.text()}`); });
    await page.goto(APP + '#/inicio'); await page.waitForSelector('#nav-links a');
    await page.setInputFiles('#pick-files', audio);
    await until(page, async () => (await import('./js/store.js')).S.tracks.size >= 6);
    return page;
  }
  const open = async (page, tab) => { await page.goto(APP + '#/inicio'); await page.waitForSelector('.wrap'); await page.goto(APP + '#/perfil'); await page.waitForSelector('.sx-tabs'); if (tab) { await page.click(`.sx-tabs [data-t="${tab}"]`); await page.waitForSelector(`[data-sx-tab="${tab}"]`); } };
  const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const shot = async (page, name) => { if (SHOTS) { await page.locator('.sx-body').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/stats-${name}.png` }); } };

  const A = await device('A', false);
  // sin escuchas
  await open(A);
  check((await A.$$eval('.sx-tabs button', x => x.map(e => e.textContent)).then(x => x.join())) === 'Resumen,Tiempo,Gustos,Biblioteca,Conexiones', 'Perfil tiene las cinco pestañas de estadísticas');
  check(/Aún no hay escuchas/.test(await A.innerText('.sx-body')) && !(await A.$('[data-act="sx-recap"]')), 'Sin escuchas: aviso, y no se ofrece el resumen del mes');
  await A.click('.sx-tabs [data-t="conexiones"]'); await A.waitForSelector('[data-sx-tab="conexiones"]');
  check(/Aparecerá cuando hayas puesto/.test(await A.innerText('.sx-net')) && !(await A.$('.net')), 'Sin datos, cada bloque dice qué falta en lugar de pintar un gráfico vacío');
  await A.click('.sx-tabs [data-t="resumen"]');

  await A.evaluate(seed);
  // --- Resumen: lo de siempre
  await open(A, 'resumen');
  const res = await A.evaluate(() => ({ tiles: document.querySelectorAll('.sx-body .stat-row.tiles .stat').length, heads: [...document.querySelectorAll('.sx-body .panel > h2')].map(h => h.textContent) }));
  check(res.tiles === 6 && ['Últimos 30 días', 'A qué hora escuchas', 'Qué días', 'Tus artistas', 'Tus canciones'].every(h => res.heads.includes(h)), 'Resumen: las estadísticas de siempre siguen intactas');

  // --- Tiempo
  await open(A, 'tiempo');
  const today = await A.evaluate(async () => { const st = await import('./js/store.js'); const k = st.dayKey(); return { k, v: st.S.hist.days[k] }; });
  const heat = await A.evaluate(() => ({ cells: document.querySelectorAll('.heat i[data-day]').length, last: [...document.querySelectorAll('.heat i[data-day]')].at(-1).dataset.day, levels: new Set([...document.querySelectorAll('.heat i[data-day]')].map(i => i.className)).size }));
  check(heat.cells > 360 && heat.last === today.k && heat.levels === 5, `Calendario de calor: ${heat.cells} días hasta hoy, con cinco intensidades`);
  let tipTxt = '';
  for (let i = 0; i < 4 && !tipTxt; i++) { await A.mouse.move(5, 5); await A.hover(`.heat i[data-day="${today.k}"]`); tipTxt = await A.evaluate(() => (document.querySelector('#tip').hidden ? '' : document.querySelector('#tip').textContent)); }
  check(today.v ? tipTxt.includes(`${Math.round(today.v[1] / 60)} min`) && tipTxt.includes(`${today.v[0]} canci`) : /sin música/.test(tipTxt), `Al señalar un día se ven sus datos: «${tipTxt}»`);
  const peak = await A.evaluate(async () => { const h = (await import('./js/store.js')).S.hist.hours; return h.indexOf(Math.max(...h)); });
  check((await A.$$('.clock path')).length === 24 && (await A.innerText('.clock')).includes(`${peak}:00`) && (await A.$$('.clock path.peak')).length === 1, `Reloj de 24 horas con la hora punta (${peak}:00)`);
  const calc = await A.evaluate(async () => { const X = await import('./js/stats-extra.js'), st = await import('./js/store.js'), h = await import('./js/habits.js'); return { s: X.streaks(st.S.hist.days), w: X.weekCompare(st.S.hist.days), ses: X.sessionsHist(h.H.days) }; });
  const timeTxt = await A.innerText('.sx-body');
  check(timeTxt.includes(`${calc.w.cur.min} min`) && new RegExp(`${calc.s.longest} días?\\s*\\n?racha más larga`).test(timeTxt.replace(/\n+/g, '\n')), `Semana y rachas con los valores calculados (${calc.w.cur.min} min, racha más larga ${calc.s.longest})`);
  check(timeTxt.includes(`${calc.ses.count} sesiones`) && (await A.$$('.sx-body .hbars li')).length === 5, `Sesiones: ${calc.ses.count} en cinco tramos`);
  await shot(A, 'tiempo');

  // --- Gustos
  await open(A, 'gustos');
  const taste = await A.evaluate(() => ({ dec: [...document.querySelectorAll('.sx-panel')].find(p => /Máquina/.test(p.textContent)).querySelectorAll('.hbars li').length, mood: document.querySelectorAll('.mood-grid i').length, river: document.querySelectorAll('.river polygon').length, tm: document.querySelectorAll('.treemap div').length, txt: document.querySelector('.sx-body').innerText }));
  check(taste.dec >= 4 && /año medio de tu música es \d{4}/.test(taste.txt), `Máquina del tiempo: ${taste.dec} décadas y el año medio`);
  check(taste.mood === 4 * 5 && /suenan a música/.test(taste.txt), 'Ambiente por franja: matriz de 4 franjas y la frase resumen');
  check(taste.river >= 3 && /esta semana/.test(taste.txt), `Río de géneros con ${taste.river} bandas`);
  check(taste.tm >= 5 && /son el \d+ % de tus escuchas/.test(taste.txt), `Concentración: ${taste.tm} bloques y la frase con el porcentaje`);
  const tm = await A.$$eval('.treemap div', ds => ds.map(d => { const r = d.getBoundingClientRect(); return r.width * r.height; }));
  check(tm[0] >= Math.max(...tm) - 1, 'El artista más escuchado ocupa el bloque más grande');
  check((await A.$$('.sx-body details.glist')).length >= 3, 'Cada gráfico tiene su tabla «Ver los datos»');
  await shot(A, 'gustos');

  // --- Biblioteca
  await open(A, 'biblioteca');
  const libTxt = await A.innerText('.sx-body');
  check(/100 %/.test(await A.textContent('.sx-ring')) && /6 de 6/.test(libTxt), 'Cuánto has explorado: anillo y recuento');
  const forgot = await A.evaluate(async () => { const X = await import('./js/stats-extra.js'), st = await import('./js/store.js'); return X.forgottenFavs([...st.S.tracks.values()].map(t => ({ id: t.id, fav: st.isFav(t.id), last: st.S.stats[t.id]?.last || 0 }))).map(f => st.S.tracks.get(f.id).title); });
  const shown = await A.$$eval('.sx-forgot .row b', x => x.map(e => e.textContent));
  check(forgot.length >= 1 && JSON.stringify(shown) === JSON.stringify(forgot), `Favoritas olvidadas: ${forgot.join(', ')}`);
  await A.click('[data-act="sx-play-forgotten"]');
  check(await until(A, async t => { const { P } = await import('./js/player.js'); return P.current?.title === t; }, forgot[0]), '«Reproducir todas» pone a sonar la primera');
  check(/Siempre las saltas[\s\S]*DÁKITI[\s\S]*\d+ %/.test(libTxt), 'Listas de canciones que nunca o siempre saltas');
  check((await A.$$('.growth polyline')).length === 2 && /canciones más que hace un año/.test(libTxt), 'Crecimiento de la biblioteca y de las favoritas');
  await shot(A, 'biblioteca');

  // --- Conexiones
  await open(A, 'conexiones');
  const net = await A.evaluate(() => ({ nodes: document.querySelectorAll('.net .net-node').length, lines: document.querySelectorAll('.net line').length, list: document.querySelectorAll('.net-list button').length }));
  check(net.nodes === 6 && net.lines >= 6 && net.list === net.nodes, `Red de canciones seguidas: ${net.nodes} canciones y ${net.lines} uniones, con lista equivalente`);
  await A.click('.net .net-node');
  await A.waitForSelector('[data-sx-companions]');
  const comp = await A.evaluate(async () => { const X = await import('./js/stats-extra.js'), st = await import('./js/store.js'); const id = document.querySelector('.net-node.on').dataset.id; return X.companions(st.S.trans, id).map(c => st.S.tracks.get(c.id).title); });
  const compShown = await A.$$eval('.sx-net .rows .row b', x => x.map(e => e.textContent));
  check(JSON.stringify(compShown) === JSON.stringify(comp) && (await A.$$('.net line.on')).length >= 1, `Al tocar una canción se ven sus compañeras: ${comp.join(', ')}`);
  await A.focus('.net .net-node:nth-of-type(2)'); await A.keyboard.press('Enter'); await A.waitForTimeout(400);
  check((await A.$eval('.net-node.on', e => e.getAttribute('aria-label'))).length > 0 && (await A.$$('.net-node.on')).length === 1, 'La red también se maneja con el teclado');
  await until(A, () => !!document.querySelector('[data-sx-map] canvas, [data-sx-map] svg'));
  check(!!(await A.$('[data-sx-map] canvas, [data-sx-map] svg')) && (await A.$$('.sx-countries li')).length === 2 && /min de radio/.test(await A.innerText('.sx-countries')), 'Mapa de radios con sus países y minutos');
  await shot(A, 'conexiones');

  // --- la pestaña se recuerda
  await A.reload(); await A.waitForSelector('.sx-tabs');
  check(await A.$eval('.sx-tabs button.on', e => e.dataset.t) === 'conexiones', 'La pestaña elegida se recuerda');

  // --- Resúmenes (mes y año): un sobre de cromos que se abre y se desliza; cada cromo trae su canción
  check(!!(await A.$('[data-act="sx-recap-year"]')), 'Además del resumen del mes se ofrece el del año');
  // algo sonando en Fiora antes de abrir: el resumen lo pausa y lo devuelve al cerrar
  await A.evaluate(async () => { const pl = await import('./js/player.js'), st = await import('./js/store.js'); pl.playQueue([...st.S.tracks.values()].filter(t => !t.radio).slice(0, 3), 0); });
  const mainOn = await until(A, async () => (await import('./js/player.js')).P.playing);
  const plays = () => A.evaluate(async () => { const st = await import('./js/store.js'); return Object.values(st.S.hist.days).reduce((n, v) => n + v[0], 0); });
  await A.click('[data-act="sx-recap"]'); await A.waitForSelector('dialog.wr[open] [data-pack]');
  const periods = await A.$$eval('[data-recap-month] option', o => o.map(x => x.value));
  const months = periods.filter(p => p.length === 7), years = periods.filter(p => p.length === 4);
  check(months.length >= 10 && years.length >= 1 && await A.$eval('dialog.wr', d => d.dataset.month) === months[0], `Se abre el mes más reciente y se puede elegir entre ${months.length} meses y ${years.length} años`);
  const info = await A.evaluate(async ms => { const W = await import('./js/wrapped.js'); return { themes: ms.map(m => W.themeFor(m).id), year: W.themeFor('2026').id }; }, months.slice(0, 12));
  check(new Set(info.themes).size === 12 && info.year === 'gala' && await A.$eval('dialog.wr', d => d.dataset.theme) === info.themes[0], `Cada mes tiene su estilo (12 distintos: ${info.themes.join(', ')}) y el año uno especial`);
  const recOf = p => A.evaluate(async p => { const X = await import('./js/stats-extra.js'), st = await import('./js/store.js'), h = await import('./js/habits.js'); return X.periodRecap(st.S.hist.days, h.H.days, p, st.dayKey()); }, p);
  const slideIds = () => A.$$eval('.wr-slide', s => s.map(x => x.dataset.slide));
  const at = () => A.$eval('dialog.wr', d => d.dataset.at);
  const goTo = async id => { for (let k = 0; k < 20 && await at() !== id; k++) await A.keyboard.press('ArrowRight'); return await at() === id; };
  const songNow = () => A.$eval('dialog.wr', d => d.dataset.song || '');
  // el sobre, cerrado
  const pack = await A.evaluate(() => ({ deck: document.querySelector('.wr-deck').hidden, count: document.querySelector('.wr-count').textContent, txt: document.querySelector('[data-pack]').textContent, nav: getComputedStyle(document.querySelector('.wr-nav')).visibility }));
  check(await at() === 'pack' && pack.deck && pack.count === 'Sobre cerrado' && /cromos · con música/.test(pack.txt) && pack.nav === 'hidden', 'Primero aparece un sobre de cromos cerrado, sin mazo ni navegación');
  await A.keyboard.press('ArrowRight'); await A.waitForTimeout(200);
  check(await at() === 'pack', 'Las flechas no se saltan el sobre');
  // abrirlo tirando de la tira de arriba
  const strip = await A.$eval('.wr-pack-top', e => { const r = e.getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; });
  await A.mouse.move(strip[0] + 10, strip[1]); await A.mouse.down();
  for (let k = 1; k <= 6; k++) { await A.mouse.move(strip[0] + 10 + k * strip[2] * 0.06, strip[1]); await A.waitForTimeout(16); }
  const tearing = await A.$eval('[data-pack]', e => parseFloat(e.style.getPropertyValue('--p')) || 0);
  for (let k = 7; k <= 14; k++) { await A.mouse.move(strip[0] + 10 + k * strip[2] * 0.06, strip[1]); await A.waitForTimeout(16); }
  await A.mouse.up(); await A.waitForTimeout(200);
  check(tearing > 0.2 && tearing < 1 && await A.$eval('dialog.wr', d => d.classList.contains('opened')) && await at() === 'intro', `Se abre tirando de la tira del sobre (que se va rasgando: ${Math.round(tearing * 100)} %)`);
  await A.waitForTimeout(1200);
  check(await A.$eval('[data-pack]', e => e.hidden) && await A.$eval('.wr-count', e => e.textContent) === `1 / ${(await slideIds()).length}`, 'El sobre desaparece y queda el mazo, con el contador de cromos');
  const rec = await recOf(months[0]);
  const intro = await A.evaluate(() => { const s = document.querySelector('.wr-slide[data-pos="on"]'), t = s.querySelector('.wr-title'); return { chars: t.querySelectorAll('.ch').length, sr: t.querySelector('.wr-sr').textContent, ring: !!s.querySelector(':scope > .wr-ring'), ghost: !!s.querySelector('.wr-ghost'), head: s.querySelector('.wr-chead').textContent, behind: document.querySelectorAll('.wr-slide:is([data-pos="n1"], [data-pos="n2"])').length, role: s.getAttribute('aria-roledescription') }; });
  check(intro.chars === intro.sr.length && intro.ring && intro.ghost && /Nº 01/.test(intro.head) && intro.behind === 2 && intro.role === 'cromo', `Cromo 1 (${intro.sr}): letras que entran, sello, número de cromo y dos cromos apilados detrás`);
  // la música: el primero suena y Fiora se pausa
  check(await until(A, () => !!document.querySelector('dialog.wr').dataset.song), 'El cromo empieza a sonar con su canción');
  const song1 = await songNow();
  const foot = await A.evaluate(() => { const f = document.querySelector('.wr-slide[data-pos="on"] .wr-tune'); return { id: f.dataset.track, playing: f.classList.contains('playing'), title: f.querySelector('b')?.textContent, why: f.querySelector('small')?.textContent }; });
  check(foot.id === song1 && foot.playing && foot.title && foot.why, `Su pie dice qué canción es y por qué está ahí («${foot.title}» · ${foot.why})`);
  check(mainOn && await A.evaluate(async () => !(await import('./js/player.js')).P.playing), 'Lo que sonaba en Fiora se pausa mientras suena el cromo');
  const playsBefore = await plays();   // desde aquí solo suenan los cromos
  // no avanza solo
  await A.waitForTimeout(6500);
  check(await at() === 'intro', 'No avanza solo: cada cromo se pasa a mano');
  // deslizar a la izquierda: el siguiente; a la derecha: vuelve el de antes
  const card = async () => A.$eval('.wr-slide[data-pos="on"]', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; });
  const swipe = async dx => { const [x, y] = await card(); await A.mouse.move(x, y); await A.mouse.down(); for (let k = 1; k <= 10; k++) { await A.mouse.move(x + dx * k / 10, y + 2); await A.waitForTimeout(16); } await A.mouse.up(); await A.waitForTimeout(650); };
  await swipe(-260);
  check(await at() === 'minutes' && await A.$eval('.wr-slide[data-slide="intro"]', e => e.dataset.pos) === 'p1', 'Deslizar el cromo a la izquierda saca el siguiente; el visto queda a un lado');
  check(await until(A, s1 => { const s = document.querySelector('dialog.wr').dataset.song; return !!s && s !== s1; }, song1), 'El cromo nuevo trae otra canción');
  await A.waitForTimeout(1500);
  const after = await A.evaluate(() => [document.querySelectorAll('.wr-fx .wr-pop i').length, document.querySelector('.wr-slide[data-pos="on"] .wr-num').classList.contains('hit')]);
  check(after[0] > 10 && after[1], `Al terminar la cuenta, el número da un golpe y suelta ${after[0]} chispas`);
  const minTxt = await A.innerText('.wr-slide[data-pos="on"]');
  check(minTxt.includes(String(rec.min)) && minTxt.includes(`${rec.days}`) && minTxt.includes(`de ${rec.elapsed} días`), `Minutos del mes con su cuenta animada (${rec.min} min, ${rec.days} de ${rec.elapsed} días)`);
  const short = await swipe(60) || await at();
  check(short === 'minutes', 'Un arrastre corto no cambia de cromo: vuelve a su sitio');
  await swipe(260);
  check(await at() === 'intro' && await until(A, s1 => document.querySelector('dialog.wr').dataset.song === s1, song1), 'Deslizar a la derecha recupera el cromo anterior, con su canción');
  const allText = await A.$$eval('.wr-slide', s => s.map(x => x.textContent).join(' '));
  check(/de siempre/i.test(allText) && /no se guardan por mes/.test(allText), 'Dice claramente qué dato es «de siempre» y no del mes');
  const ids0 = await slideIds();
  check(['intro', 'minutes', 'record', 'clock', 'genres', 'discover', 'sessions', 'persona', 'final'].every(x => ids0.includes(x)), `Cromos del mes: ${ids0.join(', ')}`);
  const tracks = await A.$$eval('.wr-tune[data-track]', f => f.map(x => x.dataset.track));
  check(tracks.length === ids0.length && new Set(tracks).size >= Math.min(6, tracks.length), `Cada cromo tiene canción (${new Set(tracks).size} distintas en ${tracks.length} cromos)`);
  await A.keyboard.press('ArrowRight'); await A.keyboard.press('ArrowRight'); await A.keyboard.press('ArrowLeft');
  check(await at() === ids0[1], 'Con las flechas del teclado se avanza y se vuelve');
  // silenciar
  await A.click('[data-wr-sound]'); await A.waitForTimeout(200);
  const muted = await A.evaluate(() => ({ song: document.querySelector('dialog.wr').dataset.song, pressed: document.querySelector('[data-wr-sound]').getAttribute('aria-pressed'), playing: document.querySelectorAll('.wr-tune.playing').length }));
  await A.keyboard.press('ArrowRight'); await A.waitForTimeout(800);
  check(!muted.song && muted.pressed === 'false' && !muted.playing && !(await songNow()), 'El botón de sonido lo silencia, también al pasar de cromo');
  await A.click('[data-wr-sound]');
  check(await until(A, () => !!document.querySelector('dialog.wr').dataset.song), 'Y vuelve a sonar al activarlo');
  // todos los estilos: ninguna palabra grande se sale, nada desborda y nada pisa la canción del pie
  const bad = [];
  for (const p of periods) {
    await A.selectOption('[data-recap-month]', p); await A.waitForSelector(`dialog.wr[data-month="${p}"]`);
    if (await at() !== 'pack') bad.push(`${p}: no vuelve al sobre`);
    await A.click('[data-pack-open]'); await A.focus('[data-wr-next]');
    const n = (await slideIds()).length;
    for (let k = 0; k < n; k++) {
      const o = await A.evaluate(() => {
        for (const an of document.getAnimations()) if (an.effect?.getTiming().iterations !== Infinity) an.finish();
        const s = document.querySelector('.wr-slide[data-pos="on"]'), f = s.getBoundingClientRect(), tune = s.querySelector('.wr-tune').getBoundingClientRect();
        return [...s.querySelectorAll('.wr-title, .wr-big')].filter(e => e.scrollWidth > e.parentElement.clientWidth + 1).length
          + [...s.querySelectorAll('.wr-body > *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < f.left - 1 || r.right > f.right + 1 || r.bottom > tune.top + 1); }).length
          + [...s.querySelectorAll('.wr-slide .kin')].filter(e => getComputedStyle(e).backgroundImage !== 'none').length;
      });
      if (o) bad.push(`${p}/${await at()}`);
      await A.keyboard.press('ArrowRight');
    }
  }
  check(bad.length === 0, `En los ${periods.length} periodos, cada cromo cabe entero sin pisar su canción${bad.length ? `: ${bad.slice(0, 6).join(', ')}` : ''}`);
  const fr = await A.$eval('.wr-slide[data-pos="on"]', e => { const r = e.getBoundingClientRect(); return [r.width, r.height, r.left + r.width / 2]; });
  check(fr[0] / fr[1] > 0.58 && fr[0] / fr[1] < 0.69 && Math.abs(fr[2] - 640) < 2, `En pantallas anchas el cromo mantiene su proporción de cromo y queda centrado (${Math.round(fr[0])}×${Math.round(fr[1])})`);
  // la criatura de verdad: la escena 3D del Perfil, que se forma a partir de una nube
  await A.selectOption('[data-recap-month]', months[0]); await A.waitForSelector(`dialog.wr[data-month="${months[0]}"]`); await A.click('[data-pack-open]'); await A.focus('[data-wr-next]');
  if (await goTo('creature')) {
    await A.waitForTimeout(5200);
    const pet = await A.evaluate(() => { const s = document.querySelector('.wr-slide[data-pos="on"] [data-pet]'), c = s?.querySelector('canvas'); return { mode: s?.dataset.mode, label: s?.getAttribute('aria-label'), w: c?.width || 0, name: document.querySelector('.wr-slide[data-pos="on"] .wr-word .wr-sr')?.textContent, burst: document.querySelectorAll('.wr-fx .wr-pop').length, hidden: [...document.querySelectorAll('.wr-slide[data-pos="on"] .ch')].filter(x => getComputedStyle(x).opacity === '0').length }; });
    check(pet.mode === '3d' && pet.w > 100 && pet.label === pet.name && pet.burst > 0, `El cromo de la criatura muestra la criatura 3D de verdad (${pet.name}), que se forma y estalla al aparecer`);
    check(pet.hidden === 0, 'Ninguna letra se queda invisible al terminar de entrar');
    await A.selectOption('[data-recap-month]', months[1]); await A.waitForSelector(`dialog.wr[data-month="${months[1]}"]`);
    check(!(await A.$('.wr-pet-cv')), 'Al cambiar de periodo se libera la escena 3D');
  } else check(false, 'El mes actual tiene cromo de criatura');
  // el año
  await A.selectOption('[data-recap-month]', years[0]); await A.waitForSelector(`dialog.wr[data-month="${years[0]}"]`);
  const yr = await recOf(years[0]);
  check(await A.$eval('dialog.wr', d => d.dataset.theme) === 'gala' && (await slideIds()).includes('months') && /Este año/.test(await A.$$eval('.wr-slide', s => s.map(x => x.textContent).join(' '))) && /Colección del año/i.test(await A.textContent('[data-pack]')) && yr.series.length === 12, `Resumen del año ${years[0]}: sobre de gala y los meses del año (${yr.min} min)`);
  // otro mes y su imagen
  await A.selectOption('[data-recap-month]', months[3]); await A.waitForSelector(`dialog.wr[data-month="${months[3]}"]`);
  check(await A.$eval('dialog.wr', d => d.dataset.theme) === info.themes[3] && await at() === 'pack', 'Al elegir otro mes cambia el estilo y vuelve a salir su sobre');
  await A.focus('[data-pack-open]'); await A.keyboard.press('Enter'); await A.waitForTimeout(100);
  check(await at() === 'intro', 'El sobre también se abre con el teclado');
  await goTo('final');
  if (SHOTS) await A.screenshot({ path: `${SHOTS}/stats-resumen-final.png` });
  const [dl] = await Promise.all([A.waitForEvent('download', { timeout: 15000 }), A.click('.wr-slide[data-pos="on"] [data-ok]')]);
  const file = await dl.path(), size = fs.statSync(file).size;
  const dims = await A.evaluate(async b64 => { const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode(); return [im.width, im.height]; }, fs.readFileSync(file).toString('base64'));
  check(dl.suggestedFilename() === `fiora-${months[3]}.png` && fs.readFileSync(file).subarray(1, 4).toString() === 'PNG' && size > 20000 && dims.join() === '1080,1920', `Se guarda como imagen PNG vertical ${dims.join('×')} (${Math.round(size / 1024)} KB)`);
  if (SHOTS) fs.copyFileSync(file, `${SHOTS}/stats-resumen-imagen.png`);
  await A.click('.wr-slide[data-pos="on"] [data-wr-again]'); await A.waitForTimeout(100);
  check(await at() === 'intro', '«Ver otra vez» vuelve al primer cromo');
  // cerrar: con Escape y con el botón «atrás»; la música del cromo se apaga y Fiora sigue donde estaba
  const playsAfter = await plays();
  check(playsAfter === playsBefore, `Las canciones de los cromos no cuentan como escuchas (${playsBefore} → ${playsAfter}, tras escucharlas en todos los cromos)`);
  await A.keyboard.press('Escape'); await A.waitForTimeout(300);
  check(!(await A.$('dialog.wr')) && !!(await A.$('.sx-tabs')), 'Escape lo cierra y se vuelve a Estadísticas');
  check(await A.evaluate(async () => (await import('./js/player.js')).P.playing), 'Al cerrar, vuelve a sonar lo que sonaba en Fiora');
  await A.evaluate(async () => (await import('./js/player.js')).pause());
  await A.click('[data-act="sx-recap-year"]'); await A.waitForSelector('dialog.wr[open]');
  check(await A.$eval('dialog.wr', d => d.dataset.month) === years[0], 'El botón del año abre el resumen del año');
  await A.goBack(); await A.waitForTimeout(300);
  check(!(await A.$('dialog.wr')) && /#\/perfil/.test(A.url()), 'El botón «atrás» lo cierra sin salir de Perfil');
  check(await A.evaluate(async () => !(await import('./js/player.js')).P.playing), 'Si no sonaba nada, al cerrar sigue sin sonar nada');

  // --- móvil
  const B = await device('B', true);
  await B.evaluate(seed);
  for (const t of ['tiempo', 'gustos', 'biblioteca', 'conexiones']) {
    await open(B, t); await B.waitForTimeout(300);
    const okFit = await fits(B), n = await B.$$eval('.sx-body .panel', p => p.length);
    check(okFit && n >= 2, `Móvil · ${t}: ${n} bloques, sin desplazamiento horizontal de la página`);
    await shot(B, `movil-${t}`);
  }
  await open(B, 'tiempo');
  const hs = await B.$eval('[data-heat]', e => [e.scrollWidth > e.clientWidth, Math.abs(e.scrollLeft + e.clientWidth - e.scrollWidth) < 3]);
  check(hs[0] && hs[1], 'Móvil: el calendario se desplaza dentro de su caja y empieza mostrando hoy');
  await B.tap(`.heat i[data-day="${today.k}"]`); await B.waitForTimeout(200);
  check(await B.evaluate(() => !document.querySelector('#tip').hidden), 'Móvil: tocar un día muestra sus datos');

  // resumen en el móvil: el sobre se abre deslizando el dedo y los cromos se pasan deslizando
  await open(B); await B.tap('[data-act="sx-recap"]'); await B.waitForSelector('dialog.wr[open] [data-pack]');
  const bAt = () => B.$eval('dialog.wr', d => d.dataset.at);
  const drag = async (sel, dx) => { const [x, y] = await B.$eval(sel, e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const cdp = await B.context().newCDPSession(B), pt = (px, py) => [{ x: px, y: py, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x, y) });
    for (let k = 1; k <= 10; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x + dx * k / 10, y + 1) }); await B.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await B.waitForTimeout(650); await cdp.detach(); };
  await drag('.wr-pack-top', 300);
  check(await bAt() === 'intro', 'Móvil: el sobre se abre deslizando el dedo por la tira');
  await B.waitForTimeout(1200);
  const mcard = await B.$eval('.wr-slide[data-pos="on"]', e => { const r = e.getBoundingClientRect(), t = document.querySelector('.wr-top').getBoundingClientRect(), n = document.querySelector('.wr-nav').getBoundingClientRect(); return [r.width / innerWidth, r.top >= t.bottom, r.bottom <= n.top]; });
  check(mcard[0] > 0.85 && mcard[1] && mcard[2], `Móvil: el cromo ocupa casi todo el ancho (${Math.round(mcard[0] * 100)} %) sin tapar la barra de arriba ni la de abajo`);
  await drag('.wr-slide[data-pos="on"]', -240); const a1 = await bAt();
  await drag('.wr-slide[data-pos="on"]', 240); const a2 = await bAt();
  check(a1 === 'minutes' && a2 === 'intro', 'Móvil: deslizar a la izquierda pasa al siguiente cromo y a la derecha vuelve al anterior');
  // legibilidad: en el móvil nada baja de 12 px y ningún cromo encoge su contenido por debajo del 90 %
  const small = [];
  const nB = (await B.$$eval('.wr-slide', s => s.length));
  for (let k = 0; k < nB; k++) {
    const o = await B.evaluate(() => {
      for (const an of document.getAnimations()) if (an.effect?.getTiming().iterations !== Infinity) an.finish();
      const s = document.querySelector('.wr-slide[data-pos="on"]'), body = s.querySelector('.wr-body'), z = +(body.style.zoom || 1), out = [];
      for (const el of s.querySelectorAll('*')) {
        if (el.closest('.wr-sr, .wr-ghost, svg, [aria-hidden="true"]') || ![...el.childNodes].some(x => x.nodeType === 3 && x.textContent.trim()) || !el.getBoundingClientRect().width) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize) * (body.contains(el) ? z : 1);
        if (fs < 11.95) out.push(`${el.className || el.tagName} ${fs.toFixed(1)}px`);
      }
      if (z < 0.9) out.push(`zoom ${z}`);
      return out.length ? `${s.dataset.slide}: ${out.slice(0, 2).join(', ')}` : '';
    });
    if (o) small.push(o);
    if (k < nB - 1) { await B.tap('[data-wr-next]'); await B.waitForTimeout(120); }
  }
  check(small.length === 0, `Móvil: en los ${nB} cromos ningún texto baja de 12 px${small.length ? `: ${small.slice(0, 4).join(' | ')}` : ''}`);
  if (SHOTS) await B.screenshot({ path: `${SHOTS}/stats-resumen-movil.png` });
  await B.tap('[data-wr-close]'); await B.waitForTimeout(300);
  await B.emulateMedia({ reducedMotion: 'reduce' });
  await B.tap('[data-act="sx-recap"]'); await B.waitForSelector('dialog.wr[open] [data-pack]');
  await B.tap('[data-pack-open]'); await B.waitForTimeout(300);
  const calm = await B.evaluate(() => [document.querySelector('dialog.wr').dataset.at, document.querySelector('[data-pack]').hidden, !!document.querySelector('.wr-ghost'), document.querySelectorAll('.wr-fx .wr-pop').length, document.getAnimations().filter(a => a.playState === 'running').length]);
  await B.waitForTimeout(6500);
  check(calm[0] === 'intro' && calm[1] && !calm[2] && calm[3] === 0 && calm[4] === 0 && await bAt() === 'intro', 'Con «reducir movimiento» el sobre se abre sin animación, no hay palabras de fondo ni chispas y no avanza solo');
  await B.tap('[data-wr-next]');
  check(await bAt() === 'minutes', 'Con «reducir movimiento» los cromos se pasan igual');
  await B.tap('[data-wr-close]');

  check(errs.length === 0, `Sin errores en consola${errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''}`);
  console.log(`\n${ok} comprobaciones correctas, ${fails} fallos`);
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
