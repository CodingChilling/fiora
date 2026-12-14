// Resúmenes del mes y del año a pantalla completa, por diapositivas (como unas «stories»).
// Cada mes tiene un estilo propio (12 en total, y el año siguiente se reparten de otra forma) y el
// resumen del año usa uno especial. Los números salen de stats-extra.js (periodRecap): solo lo que
// Fiora ya guarda, sin registrar nada nuevo. La imagen para compartir se dibuja en este dispositivo.
import * as X from './stats-extra.js';
import { countryName, flag } from './radio.js';

// ----------------------------------------------------------------- estilos
// bg: fondo (degradado), fg: texto, a/b/c: acentos. `serif`/`mono` cambian la letra de la imagen.
export const THEMES = [
  { id: 'neon', name: 'Neón', bg: ['#0a0216', '#22053d'], fg: '#fdf4ff', a: '#ff2bd6', b: '#21f3ff', c: '#ffe66d' },
  { id: 'riso', name: 'Risografía', bg: ['#f5eddc', '#efe3c9'], fg: '#1d1a3a', a: '#ff4f8b', b: '#2f6bff', c: '#ffcf3d' },
  { id: 'brutal', name: 'Brutalista', bg: ['#ffe600', '#ffe600'], fg: '#111111', a: '#111111', b: '#ff3b00', c: '#ffffff' },
  { id: 'aurora', name: 'Aurora', bg: ['#030b1f', '#0c1744'], fg: '#ecfffb', a: '#4dffc3', b: '#a66bff', c: '#4db8ff' },
  { id: 'editorial', name: 'Editorial', bg: ['#f6f1e7', '#efe8d8'], fg: '#141414', a: '#d6261c', b: '#141414', c: '#8a8173', serif: true },
  { id: 'sunset', name: 'Atardecer', bg: ['#2a0845', '#ff6a3d'], fg: '#fff4e6', a: '#ffd23f', b: '#ff3e8a', c: '#7b2cbf' },
  { id: 'terminal', name: 'Terminal', bg: ['#010802', '#04160a'], fg: '#8dffa6', a: '#8dffa6', b: '#e6ffe9', c: '#2f7a42', mono: true },
  { id: 'memphis', name: 'Memphis', bg: ['#fff6e9', '#ffeede'], fg: '#1b1b3a', a: '#ff5fa2', b: '#2ec4b6', c: '#ffbf1f' },
  { id: 'vinyl', name: 'Vinilo', bg: ['#140d08', '#2c1b10'], fg: '#f6e7d0', a: '#e9a83b', b: '#c2412d', c: '#6b4a2b' },
  { id: 'glass', name: 'Cristal', bg: ['#4b1fd1', '#ff4f9a'], fg: '#ffffff', a: '#ffffff', b: '#ffe66d', c: '#5ff2ff' },
  { id: 'bauhaus', name: 'Bauhaus', bg: ['#f1ebdd', '#ebe3d1'], fg: '#161616', a: '#e5372b', b: '#1d4fd8', c: '#f6b90d' },
  { id: 'chrome', name: 'Cromo', bg: ['#07080c', '#262a36'], fg: '#f4f6ff', a: '#c9d2ff', b: '#ff9be8', c: '#8ff7ff' },
];
export const GALA = { id: 'gala', name: 'Gala', bg: ['#080604', '#1e150a'], fg: '#fff6e0', a: '#f5c451', b: '#fff1c1', c: '#a8782a', serif: true };
/** El estilo de un periodo: el año siempre «gala»; cada mes, uno distinto (y el año siguiente se desplazan). */
export function themeFor(period) {
  if (period.length === 4) return GALA;
  const [y, m] = period.split('-').map(Number);
  return THEMES[(m - 1 + y) % 12];
}

// ------------------------------------------------------------------- textos
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const SLOT = i => `${i * 3}:00–${i * 3 + 3}:00`;
const n = v => Number(v).toLocaleString('es');
const dec = v => Number(v).toLocaleString('es', { maximumFractionDigits: 1 });
const mins = m => (m >= 120 ? `${dec(m / 60)} h` : `${m} min`);
const pctOf = v => Math.round(v * 100);
const periodName = p => (p.length === 4 ? p : `${MONTHS[+p.slice(5, 7) - 1]} de ${p.slice(0, 4)}`);
const shortName = p => (p.length === 4 ? `tu ${p}` : MONTHS[+p.slice(5, 7) - 1]);
const dayName = k => new Date(`${k}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'long' });

export const PERSONAS = {
  noctambulo: { name: 'Alma nocturna', text: v => `El ${pctOf(v)} % de tus canciones sonó entre las 21:00 y las 6:00. La noche es tuya.` },
  madrugador: { name: 'Pájaro madrugador', text: v => `El ${pctOf(v)} % de tus canciones sonó entre las 6:00 y las 9:00. Música antes que café.` },
  explorador: { name: 'Espíritu explorador', text: v => `El ${pctOf(v)} % de lo que escuchaste era nuevo para ti. Siempre buscando.` },
  fiel: { name: 'Corazón fiel', text: v => `El ${pctOf(v)} % de tus escuchas fueron canciones que ya conocías. Lo bueno se repite.` },
  maratoniano: { name: 'Modo maratón', text: v => `Tus sesiones duraron de media ${mins(v)}. Darle al play y no parar.` },
  inquieto: { name: 'Mente inquieta', text: v => `Saltaste el ${pctOf(v)} % de las canciones. Buscando la perfecta.` },
  viajero: { name: 'Trotamundos', text: v => `La radio te llevó a ${v} países sin salir de casa.` },
  constante: { name: 'Ritmo constante', text: v => `Pusiste música el ${pctOf(v)} % de los días. Ni uno sin banda sonora.` },
  melomano: { name: 'Pura melomanía', text: v => `${n(v)} canciones y ninguna etiqueta que te encierre.` },
};

// Composición de cada diapositiva: varía con el estilo y la posición para que no se repita.
const TAGS = { intro: 'Portada', minutes: 'Minutos', months: 'Mes a mes', compare: 'Comparación', record: 'Récord', clock: 'Tu momento', genres: 'Géneros', discover: 'Descubrimientos', sessions: 'Sesiones', radio: 'Radio', alltime: 'De siempre', creature: 'Criatura', persona: 'Perfil', final: 'Tu cromo' };
const SOUND_ON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const SOUND_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const LAYS = ['left', 'center', 'low', 'high', 'right'];
const FREE = new Set(['intro', 'record', 'persona', 'creature', 'alltime', 'minutes', 'compare', 'sessions']);   // las que admiten texto a la derecha
const SCRAMBLE = new Set(['terminal', 'neon', 'chrome']);   // estilos cuyos números se «sortean» antes de fijarse
function layoutFor(id, i, ti) {
  if (id === 'final') return 'center';
  const l = LAYS[(i * 3 + ti * 2) % LAYS.length];
  return l === 'right' && !FREE.has(id) ? 'left' : l;
}
const ghostRow = w => `<span>${`${w} · `.repeat(6)}</span>`;
let CSS_READY = null;
/** La hoja de estilos se carga la primera vez (no pesa en el arranque de la app). */
function loadCss() {
  if (!CSS_READY) {
    CSS_READY = new Promise(res => {
      if (document.querySelector('link[data-wr-css]')) return res();
      const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'css/wrapped.css' });
      l.dataset.wrCss = ''; l.onload = l.onerror = () => res(); document.head.append(l);
    });
  }
  return CSS_READY;
}

// ---------------------------------------------------------- diapositivas
/**
 * Construye las diapositivas de un periodo. `extra` trae lo que no es del periodo:
 * { topTrack: {title, artist, plays}, topArtist: {name, plays}, creature: {id, name, sub, color, look, anim, habitat} }.
 */
export function buildSlides(r, extra = {}, esc = s => s) {
  const P = r.period, name = shortName(P), full = periodName(P), prevName = periodName(r.prev.period);
  const k = (i, t) => `<p class="wr-k" style="--i:${i}">${esc(t)}</p>`;
  const big = (i, html, cls = '') => `<p class="wr-big ${cls}" style="--i:${i}">${html}</p>`;
  const t = (i, html) => `<p class="wr-t" style="--i:${i}">${html}</p>`;
  const count = v => `<span data-n="${v}">${n(v)}</span>`;
  // palabras grandes que entran letra a letra (el texto real va aparte para los lectores de pantalla)
  const kin = text => `<span class="wr-sr">${esc(text)}</span><span class="wr-kin" aria-hidden="true">${String(text).split(' ').map(w => `<span class="w">${[...w].map(ch => `<span class="ch" style="--c:${c++}">${esc(ch)}</span>`).join('')}</span>`).join(' ')}</span>`;
  let c = 0;
  const kbig = (i, text, cls = '') => { c = 0; return `<p class="wr-big kin ${cls}" style="--i:${i}">${kin(text)}</p>`; };
  const S = [];
  // ghost: la palabra que cruza el fondo de ese cromo
  const add = (id, body, label, ghost = '') => S.push({ id, body, label, ghost: String(ghost) });

  // 1. portada
  add('intro', `${k(0, r.year ? 'Fiora presenta' : 'Tu resumen de')}
    <h2 class="wr-title kin" style="--i:1">${(c = 0, kin(r.year ? P : MONTHS[+P.slice(5, 7) - 1]))}</h2>
    ${r.year ? t(2, 'Un año entero de música, en unas pocas pantallas.') : t(2, esc(P.slice(0, 4)))}
    ${r.running ? `<p class="wr-note" style="--i:3">${r.year ? 'El año' : 'El mes'} sigue en curso: los números cuentan hasta hoy.</p>` : ''}
    <p class="wr-hint" style="--i:4">Desliza el cromo para ver el siguiente</p>
    ${ring(`FIORA · ${full.toUpperCase()} · TU RESUMEN · `)}`, `Portada: ${full}`, r.year ? P : MONTHS[+P.slice(5, 7) - 1]);

  // 2. minutos
  const equiv = r.min >= 1440 ? `eso son <b>${dec(r.min / 1440)} días</b> enteros sin parar` : r.min >= 120 ? `eso son <b>${dec(r.min / 60)} horas</b> de música` : `en <b>${n(r.plays)}</b> ${r.plays === 1 ? 'canción' : 'canciones'}`;
  add('minutes', `${k(0, r.year ? 'Este año has escuchado' : `En ${name} has escuchado`)}
    ${big(1, count(r.min), 'wr-num')}<p class="wr-u" style="--i:2">minutos</p>${t(3, equiv)}
    ${r.year ? '' : `<div class="wr-cal" style="--i:4" aria-hidden="true">${calendar(r)}</div>`}
    ${t(5, `Con música <b>${n(r.days)}</b> de ${n(r.elapsed)} días${r.plays ? ` · <b>${n(r.plays)}</b> canciones` : ''}`)}`,
  `${n(r.min)} minutos de música en ${n(r.days)} días`, 'minutos');

  // 3. el año mes a mes
  if (r.year && r.topIndex >= 0) {
    const mx = Math.max(1, ...r.series);
    add('months', `${k(0, 'Tu año, mes a mes')}${kbig(1, MONTHS[r.topIndex], 'wr-word')}
      ${t(2, `fue tu mes más musical: <b>${mins(r.series[r.topIndex])}</b>`)}
      <div class="wr-bars" style="--i:3" aria-hidden="true">${r.series.map((v, i) => `<span class="${i === r.topIndex ? 'top' : ''}" style="--h:${(v / mx) * 100}%;--j:${i}"><i></i><small>${MONTHS[i][0].toUpperCase()}</small></span>`).join('')}</div>`,
    `Tu mes con más música: ${MONTHS[r.topIndex]}`, MONTHS[r.topIndex]);
  }

  // 4. comparado con el periodo anterior
  if (r.change !== null) {
    const up = r.change > 0, same = r.change === 0, mx = Math.max(r.min, r.prev.min, 1);
    add('compare', `${k(0, `Comparado con ${r.year ? r.prev.period : MONTHS[+r.prev.period.slice(5, 7) - 1]}`)}
      ${big(1, same ? '=' : `${up ? '+' : '−'}${count(Math.abs(r.change))}<small>%</small>`, 'wr-num')}
      ${t(2, same ? 'Exactamente la misma música. Precisión suiza.' : up ? 'más música. Vas a más.' : 'menos música. También hace falta silencio.')}
      <div class="wr-vs" style="--i:3" aria-hidden="true">
        <span style="--w:${(r.prev.min / mx) * 100}%"><small>${esc(prevName)}</small><i></i><b>${mins(r.prev.min)}</b></span>
        <span class="now" style="--w:${(r.min / mx) * 100}%"><small>${esc(full)}</small><i></i><b>${mins(r.min)}</b></span></div>`,
    `${same ? 'Igual que' : `${Math.abs(r.change)} % ${up ? 'más' : 'menos'} que`} en ${prevName}`, up ? 'más' : same ? 'igual' : 'menos');
  }

  // 5. día récord y racha
  if (r.best) {
    add('record', `${k(0, 'Tu día récord')}${kbig(1, dayName(r.best.key), 'wr-word')}
      ${t(2, `<b>${mins(r.best.min)}</b> y <b>${n(r.best.plays)}</b> ${r.best.plays === 1 ? 'canción' : 'canciones'} en un solo día`)}
      ${r.streak > 1 ? `<div class="wr-stamp" style="--i:3"><b data-n="${r.streak}">${n(r.streak)}</b><span>días seguidos<br>con música</span></div>` : ''}`,
    `Día récord: ${dayName(r.best.key)}`, 'récord');
  }

  // 6. tu momento del día (o tu día de la semana)
  if (r.slotsTotal) {
    const mx = Math.max(1, ...r.slots);
    add('clock', `${k(0, 'Tu momento')}${kbig(1, SLOT(r.topSlot), 'wr-word')}
      ${t(2, `es cuando más suena Fiora: <b>${pctOf(r.slots[r.topSlot] / r.slotsTotal)} %</b> de tus canciones`)}
      <div class="wr-bars slots" style="--i:3" aria-hidden="true">${r.slots.map((v, i) => `<span class="${i === r.topSlot ? 'top' : ''}" style="--h:${(v / mx) * 100}%;--j:${i}"><i></i><small>${i * 3}h</small></span>`).join('')}</div>
      ${r.topWeekday >= 0 ? t(4, `Y tu día favorito: <b>el ${DAYS[r.topWeekday]}</b>`) : ''}`,
    `Tu franja: ${SLOT(r.topSlot)}`, `${r.topSlot * 3}:00`);
  } else if (r.topWeekday >= 0) {
    const mx = Math.max(1, ...r.weekday);
    add('clock', `${k(0, 'Tu día de la semana')}${kbig(1, DAYS[r.topWeekday], 'wr-word')}
      ${t(2, `<b>${mins(r.weekday[r.topWeekday])}</b> de música en ${DAYS[r.topWeekday]}`)}
      <div class="wr-bars" style="--i:3" aria-hidden="true">${r.weekday.map((v, i) => `<span class="${i === r.topWeekday ? 'top' : ''}" style="--h:${(v / mx) * 100}%;--j:${i}"><i></i><small>${DAYS[i][0].toUpperCase()}</small></span>`).join('')}</div>`,
    `Tu día: ${DAYS[r.topWeekday]}`, DAYS[r.topWeekday]);
  }

  // 7. géneros
  if (r.genres.length) {
    add('genres', `${k(0, 'Lo que más sonó')}${kbig(1, r.genres[0].name, 'wr-word')}
      ${t(2, `<b>${pctOf(r.genres[0].share)} %</b> de tus escuchas`)}
      <ol class="wr-rank" style="--i:3">${r.genres.map((g, i) => `<li style="--j:${i};--w:${Math.max(4, g.share * 100 / r.genres[0].share)}%"><b>${i + 1}</b><span>${esc(g.name)}</span><i></i><small>${pctOf(g.share)} %</small></li>`).join('')}</ol>`,
    `Género principal: ${r.genres[0].name}`, r.genres[0].name);
  }

  // 8. descubrimientos
  if (r.newTracks || r.newArtists || r.comebacks) {
    add('discover', `${k(0, r.year ? 'Este año descubriste' : 'Este mes descubriste')}
      <div class="wr-trio" style="--i:1">
        <div><b data-n="${r.newTracks}">${n(r.newTracks)}</b><span>${r.newTracks === 1 ? 'canción nueva' : 'canciones nuevas'}</span></div>
        <div><b data-n="${r.newArtists}">${n(r.newArtists)}</b><span>${r.newArtists === 1 ? 'artista nuevo' : 'artistas nuevos'}</span></div>
        <div><b data-n="${r.comebacks}">${n(r.comebacks)}</b><span>${r.comebacks === 1 ? 'reencuentro' : 'reencuentros'}</span></div></div>
      ${t(2, 'Un reencuentro es una canción que llevaba más de 60 días sin sonar.')}`,
    `${n(r.newTracks)} canciones nuevas y ${n(r.newArtists)} artistas nuevos`, 'nuevo');
  }

  // 9. sesiones
  if (r.sessions) {
    const fin = r.done + r.skips ? pctOf(r.done / (r.done + r.skips)) : null;
    add('sessions', `${k(0, 'Tus sesiones')}${big(1, count(r.sessions), 'wr-num')}<p class="wr-u" style="--i:2">${r.sessions === 1 ? 'sesión' : 'sesiones'} de música</p>
      <div class="wr-duo" style="--i:3"><div><small>la más larga</small><b>${mins(r.longest)}</b></div><div><small>de media</small><b>${mins(r.avgSession)}</b></div></div>
      ${fin !== null ? t(4, `Terminaste el <b>${fin} %</b> de las canciones que empezaste`) : ''}`,
    `${n(r.sessions)} sesiones, la más larga de ${mins(r.longest)}`, 'play');
  }

  // 10. radio
  if (r.radioMin) {
    add('radio', `${k(0, 'En la radio')}${big(1, count(r.radioMin), 'wr-num')}<p class="wr-u" style="--i:2">minutos de emisoras</p>
      ${r.countries.length ? `<ul class="wr-flags" style="--i:3">${r.countries.slice(0, 5).map((c, i) => `<li style="--j:${i}"><span>${flag(c.cc) || '📻'}</span><b>${esc(countryName(c.cc) || c.cc)}</b><small>${mins(c.min)}</small></li>`).join('')}</ul>
        ${t(4, r.countries.length === 1 ? 'Un país en las ondas.' : `<b>${r.countries.length}</b> países en las ondas.`)}` : ''}`,
    `${n(r.radioMin)} minutos de radio`, 'radio');
  }

  // 11. de siempre (las escuchas por canción no se guardan por mes ni por año)
  if (extra.topTrack) {
    add('alltime', `${k(0, 'Y de siempre…')}
      <div class="wr-disc" style="--i:1" aria-hidden="true"><i></i></div>
      ${kbig(2, extra.topTrack.title, 'wr-word wr-song')}${t(3, esc(extra.topTrack.artist || ''))}
      <p class="wr-note" style="--i:4">Tu canción de siempre: ${n(extra.topTrack.plays)} escuchas en total${extra.topArtist ? ` · tu artista de siempre: <b>${esc(extra.topArtist.name)}</b>` : ''}. Las escuchas por canción no se guardan por mes.</p>`,
    `Tu canción de siempre: ${extra.topTrack.title}`, extra.topTrack.title);
  }

  // 12. criatura
  if (extra.creature) {
    add('creature', `${k(0, 'Tu criatura sonora')}
      <div class="wr-pet" data-pet style="--i:1;--oc:${esc(extra.creature.color || '#fff')}" role="img" aria-label="${esc(extra.creature.name)}"></div>
      ${kbig(2, extra.creature.name, 'wr-word')}${t(3, esc(extra.creature.sub || ''))}`,
    `Tu criatura: ${extra.creature.name}`, extra.creature.name);
  }

  // 13. perfil
  const per = PERSONAS[r.persona.id] || PERSONAS.melomano;
  add('persona', `${k(0, r.year ? 'Este año has sido' : 'Este mes has sido')}
    <div class="wr-burst" style="--i:1" aria-hidden="true"></div>
    ${kbig(2, per.name, 'wr-word wr-persona')}${t(3, esc(per.text(r.persona.v)))}`,
  `Tu perfil: ${per.name}`, per.name);

  // 14. final, para compartir
  add('final', `${k(0, full)}<div class="wr-card" style="--i:1">
      <p class="wr-card-big"><b>${n(r.min)}</b><small>minutos</small></p>
      <dl class="wr-card-grid">
        <div><dt>Días con música</dt><dd>${n(r.days)}</dd></div>
        <div><dt>Canciones</dt><dd>${n(r.plays)}</dd></div>
        <div><dt>${r.genres.length ? 'Género' : 'Racha'}</dt><dd>${esc(r.genres[0]?.name || `${n(r.streak)} días`)}</dd></div>
        <div><dt>Día récord</dt><dd>${r.best ? esc(dayName(r.best.key)) : '—'}</dd></div>
      </dl>
      <p class="wr-card-p">${esc(per.name)}</p></div>
    <div class="wr-actions" style="--i:2"><button class="wr-btn primary" data-ok title="Se crea en tu dispositivo; no se sube">Guardar imagen</button><button class="wr-btn" data-wr-again>Ver otra vez</button></div>
    <p class="wr-note" style="--i:3">Se crea en tu dispositivo; no se sube.</p>
    ${ring(`${full.toUpperCase()} · HECHO CON FIORA · `, 'end')}`,
  `Resumen final de ${full}`, 'fiora');
  return S;
}

/** Sello redondo con texto girando (SVG en línea). */
let ringN = 0;
function ring(text, cls = '') {
  const id = `wr-ring-${++ringN}`;
  return `<svg class="wr-ring ${cls}" viewBox="0 0 200 200" aria-hidden="true"><defs><path id="${id}" d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0"/></defs>
    <circle cx="100" cy="100" r="56"/><text><textPath href="#${id}" textLength="485">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</textPath></text>
    <text class="wr-ring-c" x="100" y="112" text-anchor="middle">♪</text></svg>`;
}

/** Los días del mes en una cuadrícula de lunes a domingo; la intensidad es la música de cada día. */
function calendar(r) {
  const [y, m] = r.period.split('-').map(Number), lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, mx = Math.max(1, ...r.series);
  const best = r.best ? +r.best.key.slice(8, 10) - 1 : -1;
  return `${'<i class="x"></i>'.repeat(lead)}${r.series.map((v, i) => `<i class="${v ? 'on' : ''} ${i === best ? 'best' : ''}" style="--v:${(0.25 + 0.75 * v / mx).toFixed(2)};--j:${i}"></i>`).join('')}`;
}

// ------------------------------------------------------------- la imagen
const W = 1080, H = 1920;
const fontOf = (T, weight, size) => `${weight} ${size}px ${T.mono ? 'ui-monospace, "Droid Sans Mono", "DejaVu Sans Mono", monospace' : T.serif ? 'Georgia, "Noto Serif", "Times New Roman", serif' : 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'}`;
const circle = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
const PAINT = {
  neon(g, T) {
    g.strokeStyle = T.a; g.lineWidth = 3; g.shadowColor = T.a; g.shadowBlur = 24;
    const hz = H * 0.72;
    for (let i = 0; i <= 14; i++) { const yy = hz + (H - hz) * Math.pow(i / 14, 2); g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); }
    for (let i = -10; i <= 10; i++) { g.beginPath(); g.moveTo(W / 2 + i * 30, hz); g.lineTo(W / 2 + i * 260, H); g.stroke(); }
    g.strokeStyle = T.b; g.shadowColor = T.b; g.lineWidth = 8; g.beginPath(); g.arc(W / 2, hz, 300, Math.PI, 0); g.stroke();
    g.shadowBlur = 0;
  },
  riso(g, T) {
    g.globalCompositeOperation = 'multiply';
    circle(g, 960, 170, 300, T.a); circle(g, 90, 1760, 300, T.b); circle(g, 1010, 1820, 220, T.c);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(29,26,58,.18)'; for (let yy = 0; yy < H; yy += 22) for (let xx = (yy / 22) % 2 ? 11 : 0; xx < W; xx += 22) if ((xx * 7 + yy * 13) % 5 === 0) { g.beginPath(); g.arc(xx, yy, 2.2, 0, 7); g.fill(); }
  },
  brutal(g, T) {
    g.fillStyle = T.a; g.fillRect(0, H - 120, W, 120); g.save(); g.translate(1010, 110); g.rotate(0.3); g.fillRect(-160, -160, 320, 320); g.restore();
    g.strokeStyle = T.b; g.lineWidth = 34; g.beginPath(); g.arc(60, 760, 150, 0, 7); g.stroke();
  },
  aurora(g, T) {
    g.filter = 'blur(90px)'; circle(g, 200, 380, 380, T.a); circle(g, 900, 700, 420, T.b); circle(g, 500, 1600, 380, T.c); g.filter = 'none';
    g.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 90; i++) { g.beginPath(); g.arc((i * 397) % W, (i * 811) % H, (i % 3) + 1, 0, 7); g.fill(); }
  },
  editorial(g, T) {
    circle(g, 120, 1700, 360, T.a); g.fillStyle = T.fg; g.fillRect(70, 140, W - 140, 6); g.fillRect(70, 160, W - 140, 2); g.fillRect(70, H - 160, W - 140, 2);
  },
  sunset(g, T) {
    const sy = 1240, grd = g.createLinearGradient(0, sy - 380, 0, sy + 380); grd.addColorStop(0, T.a); grd.addColorStop(1, T.b);
    g.save(); g.beginPath(); g.arc(W / 2, sy, 380, 0, 7); g.clip(); g.fillStyle = grd; g.fillRect(0, sy - 380, W, 760);
    g.fillStyle = T.bg[0]; for (let i = 0; i < 9; i++) g.fillRect(0, sy + 20 + i * 44, W, 8 + i * 3); g.restore();
    g.fillStyle = '#2a0845'; g.beginPath(); g.moveTo(0, H); g.lineTo(0, 1480); g.lineTo(260, 1340); g.lineTo(480, 1520); g.lineTo(720, 1300); g.lineTo(W, 1500); g.lineTo(W, H); g.fill();
  },
  terminal(g, T) {
    g.fillStyle = 'rgba(141,255,166,.06)'; for (let yy = 0; yy < H; yy += 6) g.fillRect(0, yy, W, 2);
    g.strokeStyle = T.c; g.lineWidth = 3; g.strokeRect(40, 40, W - 80, H - 80);
  },
  memphis(g, T) {
    circle(g, 900, 260, 170, T.a); g.fillStyle = T.b; g.beginPath(); g.moveTo(80, 1500); g.lineTo(380, 1500); g.lineTo(230, 1250); g.fill();
    g.strokeStyle = T.fg; g.lineWidth = 12; g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(560 + i * 40, 1700 + (i % 2 ? -40 : 40)); g.stroke();
    g.fillStyle = T.c; for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(70 + i * 34, 200 + j * 34, 7, 0, 7); g.fill(); }
    g.save(); g.translate(880, 1500); g.rotate(0.5); g.fillStyle = T.c; g.fillRect(-60, -60, 120, 120); g.restore();
  },
  vinyl(g, T) {
    const cx = 900, cy = 1500; circle(g, cx, cy, 520, '#0b0705');
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 2; for (let r = 200; r < 515; r += 9) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
    circle(g, cx, cy, 170, T.b); circle(g, cx, cy, 16, '#0b0705');
  },
  glass(g, T) {
    g.filter = 'blur(70px)'; circle(g, 860, 300, 300, T.b); circle(g, 160, 1500, 340, T.c); g.filter = 'none';
  },
  bauhaus(g, T) {
    circle(g, 860, 300, 230, T.a); g.fillStyle = T.b; g.fillRect(-60, 1420, 420, 420);
    g.fillStyle = T.c; g.beginPath(); g.arc(800, H, 300, Math.PI, 0); g.fill(); g.fillStyle = T.fg; g.fillRect(70, 560, 28, 300); circle(g, 160, 240, 50, T.fg);
  },
  chrome(g, T) {
    g.filter = 'blur(80px)'; circle(g, 860, 360, 300, T.b); circle(g, 200, 1500, 320, T.c); g.filter = 'none';
    g.fillStyle = '#fff'; for (const [x, y, s] of [[180, 260, 40], [920, 1180, 30], [820, 1760, 46], [120, 1100, 24]]) { g.beginPath(); g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s, y); g.quadraticCurveTo(x, y, x, y + s); g.quadraticCurveTo(x, y, x - s, y); g.quadraticCurveTo(x, y, x, y - s); g.fill(); }
  },
  gala(g, T) {
    const sp = g.createRadialGradient(W / 2, 0, 50, W / 2, 0, 1300); sp.addColorStop(0, 'rgba(245,196,81,.35)'); sp.addColorStop(1, 'rgba(245,196,81,0)'); g.fillStyle = sp; g.fillRect(0, 0, W, H);
    let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) { g.save(); g.translate(rnd() * W, rnd() * H); g.rotate(rnd() * 6); g.fillStyle = i % 3 ? T.a : T.b; g.globalAlpha = 0.5 + (i % 5) / 10; g.fillRect(-7, -3, 14, 6); g.restore(); }
    g.globalAlpha = 1; g.strokeStyle = T.a; g.lineWidth = 4; g.strokeRect(50, 50, W - 100, H - 100); g.lineWidth = 1.5; g.strokeRect(66, 66, W - 132, H - 132);
  },
};
/** Dibuja la tarjeta final del resumen (1080 × 1920, formato «story»). */
export function drawImage(r, extra = {}) {
  const T = r.year ? GALA : themeFor(r.period), cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d');
  const light = ['riso', 'brutal', 'editorial', 'memphis', 'bauhaus'].includes(T.id);
  const bg = g.createLinearGradient(0, 0, W * 0.4, H); bg.addColorStop(0, T.bg[0]); bg.addColorStop(1, T.bg[1]); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  try { PAINT[T.id]?.(g, T); } catch { /* un adorno que no se pueda dibujar no impide la imagen */ }
  const reset = () => { g.filter = 'none'; g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0; g.shadowOffsetX = g.shadowOffsetY = 0; };
  reset();
  const fit = (text, weight, size, maxW) => { let s = size; do { g.font = fontOf(T, weight, s); s -= 4; } while (g.measureText(text).width > maxW && s > 18); return s + 4; };
  const glowy = T.id === 'neon' || T.id === 'terminal';
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  // cabecera
  g.fillStyle = T.fg; g.font = fontOf(T, 800, 34); g.letterSpacing = '12px';
  g.fillText(T.mono ? '> fiora --resumen' : 'FIORA', W / 2, 200); g.letterSpacing = '0px';
  const title = r.year ? `MI ${r.period}` : periodName(r.period).toUpperCase();
  g.fillStyle = T.id === 'riso' ? T.b : light || ['aurora', 'glass'].includes(T.id) ? T.fg : T.a; fit(title, 800, 60, W - 260); g.fillText(title, W / 2, 285);
  // número grande, con el efecto de cada estilo
  const num = n(r.min), size = fit(num, 900, 300, W - 200), ny = 590, wNum = g.measureText(num).width;
  if (T.id === 'brutal') { g.fillStyle = T.fg; g.fillRect(W / 2 - wNum / 2 - 40 + 18, ny - size * 0.8 + 18, wNum + 80, size * 0.98); g.fillStyle = '#fff'; g.fillRect(W / 2 - wNum / 2 - 40, ny - size * 0.8, wNum + 80, size * 0.98); g.strokeStyle = T.fg; g.lineWidth = 10; g.strokeRect(W / 2 - wNum / 2 - 40, ny - size * 0.8, wNum + 80, size * 0.98); }
  if (T.id === 'riso') { g.fillStyle = T.a; g.fillText(num, W / 2 + 16, ny + 12); g.globalCompositeOperation = 'multiply'; }
  if (T.id === 'memphis') { g.fillStyle = T.a; g.fillText(num, W / 2 + 26, ny + 26); g.fillStyle = T.c; g.fillText(num, W / 2 + 13, ny + 13); }
  let fill = light ? (T.id === 'riso' ? T.b : T.fg) : T.a;
  if (['aurora', 'sunset', 'chrome', 'gala'].includes(T.id)) {
    const gr = g.createLinearGradient(0, ny - size * 0.75, 0, ny);
    const stops = { aurora: [T.a, T.c, T.b], sunset: ['#fffbe0', '#ffd23f', '#ff3e8a'], chrome: ['#ffffff', '#4b5060', '#e9ecf5'], gala: ['#fff4cf', '#f5c451', '#a8782a'] }[T.id];
    stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); fill = gr;
  }
  if (glowy) { g.shadowColor = T.a; g.shadowBlur = 40; }
  g.fillStyle = fill; g.fillText(num, W / 2, ny); reset();
  g.fillStyle = T.fg; g.font = fontOf(T, 700, 50); g.fillText('minutos de música', W / 2, ny + 84);
  // tarjeta con los datos (siempre legible encima de los adornos)
  const px = 90, py = 760, pw = W - 180, ph = 900;
  g.beginPath(); g.roundRect(px, py, pw, ph, ['brutal', 'bauhaus', 'terminal', 'editorial'].includes(T.id) ? 0 : 44);
  g.fillStyle = light ? 'rgba(255,255,255,.9)' : T.id === 'glass' ? 'rgba(45,10,110,.42)' : 'rgba(0,0,0,.5)';
  if (T.id === 'brutal') { g.save(); g.fillStyle = T.fg; g.translate(18, 18); g.fill(); g.restore(); g.fillStyle = '#fff'; }
  g.fill(); g.strokeStyle = light ? T.fg : T.id === 'terminal' ? T.c : 'rgba(255,255,255,.35)'; g.lineWidth = T.id === 'brutal' ? 8 : 2; g.stroke();
  const cells = [
    ['Días con música', `${n(r.days)} de ${n(r.elapsed)}`], ['Canciones', n(r.plays)],
    r.best ? ['Día récord', dayName(r.best.key)] : ['Racha', `${n(r.streak)} días`], r.best && r.streak > 1 ? ['Racha', `${n(r.streak)} días`] : ['Horas', dec(r.min / 60)],
    r.genres[0] ? ['Género', r.genres[0].name] : ['Día favorito', r.topWeekday >= 0 ? DAYS[r.topWeekday] : '—'],
    r.newTracks ? ['Descubrimientos', `${n(r.newTracks)} nuevas`] : r.radioMin ? ['Radio', mins(r.radioMin)] : extra.topTrack ? ['Canción de siempre', extra.topTrack.title] : ['Sesiones', n(r.sessions)],
  ];
  const ink = light ? T.fg : '#fff';
  cells.forEach(([label, value], i) => {
    const cx = px + pw / 4 + (i % 2) * (pw / 2), cy = py + 120 + Math.floor(i / 2) * 190;
    g.fillStyle = ink; g.globalAlpha = 0.65; g.font = fontOf(T, 700, 27); g.fillText(label.toUpperCase(), cx, cy); g.globalAlpha = 1;
    g.fillStyle = ink; fit(value, 800, 58, pw / 2 - 50); g.fillText(value, cx, cy + 72);
  });
  g.fillStyle = ink; g.globalAlpha = 0.25; g.fillRect(px + 60, py + 650, pw - 120, 2); g.globalAlpha = 0.65;
  g.font = fontOf(T, 700, 27); g.fillText(r.year ? 'ESTE AÑO HE SIDO' : 'ESTE MES HE SIDO', W / 2, py + 730); g.globalAlpha = 1;
  const per = (PERSONAS[r.persona.id] || PERSONAS.melomano).name.toUpperCase();
  g.fillStyle = light ? (T.id === 'brutal' ? T.b : T.a) : T.id === 'glass' ? T.b : T.a; fit(per, 900, 84, pw - 100); g.fillText(per, W / 2, py + 830);
  // pie
  g.fillStyle = T.fg; g.globalAlpha = 0.8; g.font = fontOf(T, 700, 30); g.fillText(`Estilo ${T.name.toLowerCase()} · hecho con Fiora`, W / 2, H - 170); g.globalAlpha = 1;
  return new Promise(res => cv.toBlob(res, 'image/png'));
}

// ------------------------------------------------------------- pantalla
/**
 * Abre el resumen. `ctx`: { periods: ['2026', '2026-12', …], period, recap(p), extra(p), esc, deliver, toast }.
 */
export async function openWrapped(ctx) {
  await loadCss();
  document.querySelector('dialog.wr')?.remove();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dlg = document.createElement('dialog');
  dlg.className = 'wr recap';
  document.body.append(dlg);
  let r, extra, slides, songs = null, cur = 0, raf = 0, burstT = 0, closed = false, opened = false, tune = 0;
  const sound = { el: null, old: [], id: '', muted: false, hold: false, paused: false }, bad = new Set();

  // ------------------------------------------------ la criatura de verdad
  // La misma escena 3D de partículas del Perfil: en la diapositiva, una nube que se transforma en tu criatura.
  // Sin WebGL, su silueta dibujada con puntos (como en el Perfil).
  let pet = null, petT = 0;
  // mismos colores de género que la criatura del Perfil (profile-ui.js)
  const hue = g => { let h = 0; for (const ch of String(g)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  /** Las capas de datos del Perfil (géneros, destellos por canciones nuevas, anillo biblioteca/radio), con los datos de este periodo. */
  const petLayers = () => {
    const gs = r.genres.slice(0, 4), gt = gs.reduce((n, g) => n + g.n, 0), tot = r.min, lib = Math.max(0, tot - r.radioMin);
    return {
      genres: gt ? gs.map(g => ({ name: g.name, color: `hsl(${hue(g.name)}, 85%, 68%)`, share: g.n / gt })) : [],
      variety: null, discoveries: r.newTracks || 0,
      sources: tot >= 10 ? [{ color: '#ffffff', share: lib / tot }, { color: '#5ac8ff', share: r.radioMin / tot }].filter(x => x.share > 0.02) : [],
    };
  };
  function dropPet() { clearTimeout(petT); if (pet) { pet.ctl.dispose(); pet.cv.remove(); pet = null; } }
  async function staticPet(slot, c) {
    const { sample, viewOf } = await import('./creature-shapes.js');
    if (closed || !slot.isConnected || slot.querySelector('canvas')) return;
    const cv = document.createElement('canvas'), w = (cv.width = 640), h = (cv.height = 640), g = cv.getContext('2d');
    cv.className = 'wr-pet-cv'; cv.setAttribute('aria-hidden', 'true');
    const pts = sample(c.id, 2600), [yaw, pitch] = viewOf(c.id), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i] * cy + pts[i + 2] * sy, z = -pts[i] * sy + pts[i + 2] * cy, y = pts[i + 1] * cp - z * sp;
      g.fillStyle = c.look?.colors?.[y > 0 ? 0 : 1] || '#b9a8ff'; g.globalAlpha = 0.6;
      g.beginPath(); g.arc(w / 2 + x * w * 0.4, h / 2 - y * h * 0.4, 1.7, 0, 6.3); g.fill();
    }
    slot.dataset.mode = 'static'; slot.prepend(cv);
    if (!reduce && slides[cur]?.id === 'creature') burst(slot, 30);
  }
  async function showPet(sec) {
    const c = extra.creature, slot = sec.querySelector('[data-pet]'), at = r.period;
    if (!c || !slot) return;
    if (!pet) {
      try {
        const m = await import('./creature3d.js');
        if (closed || r.period !== at || !slot.isConnected) return;
        if (!m.supported()) throw new Error('sin WebGL');
        const cv = document.createElement('canvas'); cv.className = 'wr-pet-cv'; cv.setAttribute('aria-hidden', 'true');
        slot.prepend(cv); slot.dataset.mode = '3d';
        pet = { cv, ctl: m.create(cv, { kind: 'card', anim: c.anim, habitat: c.habitat }), first: true };
        pet.ctl.setData(petLayers());
      } catch (e) {
        if (e.message !== 'sin WebGL') console.warn('Criatura en el resumen', e);
        return staticPet(slot, c);
      }
    }
    clearTimeout(petT);
    if (!c.anim || reduce) { if (pet.first) await pet.ctl.setAnimal(c.id, c.look); pet.first = false; return; }
    if (pet.ctl.morphing) return;
    // primero una nube sin forma; al poco, la metamorfosis hasta tu criatura, y un estallido al aparecer
    await pet.ctl.setAnimal('', null, { formless: true }); pet.first = false;
    petT = setTimeout(async () => {
      if (!pet || closed || slides[cur]?.id !== 'creature') return;
      await pet.ctl.setAnimal(c.id, c.look, { morph: true });
      if (pet && slides[cur]?.id === 'creature') burst(slot, 44, true);
    }, 700);
  }
  const $ = s => dlg.querySelector(s), $$ = s => [...dlg.querySelectorAll(s)];
  const esc = ctx.esc;

  function render(period) {
    dropPet(); stopMusic();
    r = ctx.recap(period); extra = ctx.extra(period); slides = buildSlides(r, extra, esc);
    songs = ctx.songs ? ctx.songs(period, r) : null; assignSongs();
    opened = false; cur = 0;
    const T = r.year ? GALA : themeFor(period), ti = r.year ? 12 : THEMES.indexOf(T);
    dlg.dataset.theme = T.id; dlg.dataset.month = period; dlg.dataset.at = 'pack'; dlg.classList.remove('opened', 'end');
    dlg.setAttribute('aria-label', `Resumen de ${periodName(period)}`);
    const years = ctx.periods.filter(p => p.length === 4), months = ctx.periods.filter(p => p.length === 7);
    const N = slides.length, title = r.year ? `Tu ${period}` : MONTHS[+period.slice(5, 7) - 1];
    dlg.innerHTML = `<div class="wr-frame">
      <div class="wr-deco" aria-hidden="true">${'<i></i>'.repeat(8)}</div>
      <div class="wr-top">
        <div class="wr-tools">
          <label class="wr-sel"><span class="wr-sr">Periodo</span><select data-recap-month aria-label="Periodo del resumen">
            ${years.length ? `<optgroup label="Años">${years.map(p => `<option value="${p}" ${p === period ? 'selected' : ''}>Año ${p}</option>`).join('')}</optgroup>` : ''}
            <optgroup label="Meses">${months.map(p => `<option value="${p}" ${p === period ? 'selected' : ''}>${esc(periodName(p))}</option>`).join('')}</optgroup></select></label>
          <span class="wr-style" title="Estilo de este resumen">${esc(T.name)}</span>
          ${ctx.audio && songs?.pool.length ? `<button class="wr-ic" data-wr-sound aria-pressed="true" aria-label="Quitar la música">${SOUND_ON}</button>` : ''}
          <button class="wr-ic" data-wr-close aria-label="Cerrar el resumen">✕</button>
        </div>
      </div>
      <div class="wr-stage" data-stage>
        <div class="wr-pack" data-pack role="group" aria-label="Sobre de cromos de ${esc(periodName(period))}">
          <div class="wr-pack-in">
            <div class="wr-pack-top" aria-hidden="true"><span class="wr-tear"></span><span class="wr-tear-hint">◀ ▶</span></div>
            <div class="wr-pack-body">
              <p class="wr-pack-brand">FIORA</p>
              <p class="wr-pack-k">${r.year ? 'Colección del año' : 'Colección del mes'}</p>
              <p class="wr-pack-title" style="--len:${Math.max(4, title.length)}">${esc(title)}</p>
              <p class="wr-pack-y">${r.year ? '' : period.slice(0, 4)}</p>
              <p class="wr-pack-n">${N} cromos${songs?.pool.length ? ' · con música' : ''}</p>
              <span class="wr-pack-seal" aria-hidden="true">✦</span>
            </div>
          </div>
          <p class="wr-pack-hint" aria-hidden="true">Desliza el dedo por la tira de arriba para abrir el sobre</p>
          <button class="wr-btn primary wr-pack-open" data-pack-open>Abrir el sobre</button>
        </div>
        <div class="wr-deck" hidden>${slides.map((s, i) => `<section class="wr-slide" data-slide="${s.id}" data-lay="${layoutFor(s.id, i, ti)}" data-pos="far" style="--k:${i}" aria-roledescription="cromo" aria-label="Cromo ${i + 1} de ${N}: ${esc(s.label)}" hidden>
          ${s.ghost && !reduce ? `<div class="wr-ghost" aria-hidden="true"><p>${ghostRow(esc(s.ghost))}${ghostRow(esc(s.ghost))}</p><p>${ghostRow(esc(s.ghost))}${ghostRow(esc(s.ghost))}</p></div>` : ''}
          <header class="wr-chead" aria-hidden="true"><span>Nº ${String(i + 1).padStart(2, '0')} · ${esc(TAGS[s.id] || '')}</span><span>FIORA</span></header>
          <div class="wr-body">${s.body}</div>
          ${songHtml(s, i)}</section>`).join('')}</div>
      </div>
      <div class="wr-fx" aria-hidden="true"></div>
      <div class="wr-nav"><button class="wr-ic" data-wr-prev aria-label="Cromo anterior">‹</button><span class="wr-count" aria-live="polite"></span><button class="wr-ic" data-wr-next aria-label="Cromo siguiente">›</button></div>
    </div>`;
    // tamaño de los textos grandes según la palabra más larga (para que quepan sin cortarse)
    for (const el of $$('.wr-title, .wr-big')) el.style.setProperty('--len', Math.max(3, ...(el.querySelector('.wr-sr') || el).textContent.trim().split(/\s+/).map(w => w.length)));
    // el sello giratorio va fuera del bloque de texto (que en algunos estilos está girado o es de cristal)
    for (const rg of $$('.wr-body > .wr-ring')) rg.parentElement.before(rg);
    $('.wr-count').textContent = 'Sobre cerrado';
  }

  // ------------------------------------------------------------ música
  // Cada cromo trae una canción de tu biblioteca (con el motivo a la vista). Suena un fragmento en un
  // elemento de audio propio: no toca la cola ni cuenta como escucha. Lo que sonaba se pausa y vuelve al cerrar.
  function assignSongs() {
    const pool = (songs?.pool || []).filter(x => !bad.has(x.id)), used = new Set();
    let k = 0;
    for (const s of slides) {
      let pick = songs?.special[s.id];
      if (pick && (used.has(pick.id) || bad.has(pick.id))) pick = null;
      for (let tries = 0; !pick && pool.length && tries < pool.length * 2; tries++, k++) {
        const c = pool[k % pool.length];
        if (!used.has(c.id) || used.size >= pool.length) pick = c;
      }
      s.song = pick || null;
      if (pick) used.add(pick.id);
    }
  }
  function songHtml(s, i) {
    const so = s.song;
    if (!so) return `<footer class="wr-tune none" data-song><span class="wr-tune-t"><small>Cromo ${i + 1} de ${slides.length}</small></span></footer>`;
    return `<footer class="wr-tune" data-song data-track="${esc(so.id)}"><span class="wr-eq" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="wr-tune-t"><b>${esc(so.title)}</b><small>${esc([so.artist, so.why].filter(Boolean).join(' · '))}</small></span></footer>`;
  }
  const fadeVol = (el, to, ms) => new Promise(done => {
    const from = el.volume, t0 = performance.now();
    const step = () => {
      const p = Math.min(1, (performance.now() - t0) / ms);
      try { el.volume = Math.max(0, Math.min(1, from + (to - from) * p)); } catch { /* sin control de volumen */ }
      if (p < 1 && !el.dataset.dead) requestAnimationFrame(step); else done();
    };
    step();
  });
  const release = el => { if (!el) return; el.dataset.dead = '1'; el.pause(); const src = el.src; el.removeAttribute('src'); el.load(); if (src.startsWith('blob:')) URL.revokeObjectURL(src); };
  function stopMusic() { tune++; for (const el of [sound.el, ...sound.old]) release(el); sound.el = null; sound.old = []; sound.id = ''; markPlaying(); }
  function markPlaying() {
    for (const f of $$('.wr-tune')) f.classList.toggle('playing', !!sound.id && f.dataset.track === sound.id && !sound.muted && !sound.hold);
    dlg.dataset.song = sound.id && !sound.muted && !sound.hold ? sound.id : '';
  }
  async function playFor(i) {
    const s = slides[i];
    if (!ctx.audio || !opened || closed || sound.muted || sound.hold) return markPlaying();
    if (!s?.song) return markPlaying();
    if (sound.id === s.song.id && sound.el) { if (sound.el.paused) sound.el.play().catch(() => {}); return markPlaying(); }
    const my = ++tune, so = s.song;
    let src;
    try { src = await ctx.audio.src(so.t); } catch { return replaceSong(i, so); }
    if (my !== tune || closed) { if (src?.startsWith('blob:')) URL.revokeObjectURL(src); return; }
    if (!sound.paused && ctx.audio.playing()) { sound.paused = true; ctx.audio.pause(); }   // lo que sonaba en Fiora
    const el = new Audio();
    el.preload = 'auto'; el.loop = true; el.volume = 0;
    el.addEventListener('loadedmetadata', () => { try { if (el.duration > 20) el.currentTime = Math.min(el.duration * 0.3, 60); } catch { /* sin búsqueda */ } }, { once: true });
    el.src = src;
    try { await el.play(); } catch (e) { release(el); if (e?.name === 'NotAllowedError') return markPlaying(); return replaceSong(i, so); }
    if (my !== tune || closed) return release(el);
    const prev = sound.el;
    sound.el = el; sound.id = so.id; markPlaying();
    if (prev) { sound.old.push(prev); fadeVol(prev, 0, 600).then(() => { release(prev); sound.old = sound.old.filter(x => x !== prev); }); }
    fadeVol(el, Math.max(0.05, (ctx.audio.volume?.() ?? 1) * 0.9), 700);
  }
  /** La canción no tiene audio en este dispositivo: se cambia por otra de la lista y se vuelve a intentar. */
  function replaceSong(i, so) {
    bad.add(so.id); assignSongs();
    $$('.wr-slide').forEach((sec, j) => { const f = sec.querySelector('[data-song]'); if (f) f.outerHTML = songHtml(slides[j], j); });
    if (slides[i]?.song && bad.size < 12) playFor(i); else markPlaying();
  }
  function setMuted(m) {
    sound.muted = m;
    const b = $('[data-wr-sound]');
    if (b) { b.innerHTML = m ? SOUND_OFF : SOUND_ON; b.setAttribute('aria-pressed', String(!m)); b.setAttribute('aria-label', m ? 'Poner la música' : 'Quitar la música'); }
    if (m) { sound.el?.pause(); markPlaying(); } else playFor(cur);
  }

  // ------------------------------------------------------------ el sobre
  function openPack() {
    if (opened || closed) return;
    opened = true;
    const pack = $('[data-pack]'), deck = $('.wr-deck');
    dlg.classList.add('opened');
    deck.hidden = false;
    if (reduce) pack.hidden = true;
    else {
      pack.classList.add('torn');
      burst(pack.querySelector('.wr-pack-top'), 46, true);
      deck.classList.add('deal');
      setTimeout(() => { pack.hidden = true; deck.classList.remove('deal'); }, 1100);
    }
    show(0);
    $('[data-wr-next]')?.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ el mazo
  /** Coloca los cromos: el actual delante, los siguientes apilados detrás y los ya vistos fuera, a la izquierda. */
  function show(i) {
    if (!opened) return;
    i = Math.max(0, Math.min(slides.length - 1, i));
    const secs = $$('.wr-slide'), changed = i !== cur || !secs[i].classList.contains('on');
    secs.forEach((s, j) => {
      const d = j - i;
      s.dataset.pos = d === 0 ? 'on' : d > 0 ? (d <= 3 ? `n${d}` : 'far') : (d >= -2 ? `p${-d}` : 'far');
      s.hidden = d > 3 || d < -2;
      s.inert = d !== 0;
      s.style.removeProperty('--dx'); s.style.removeProperty('--rot');
      if (d !== 0) s.classList.remove('on');
    });
    cur = i;
    dlg.style.setProperty('--s', i); dlg.style.setProperty('--sn', i + 1); dlg.dataset.at = slides[i].id;
    $('.wr-count').textContent = `${i + 1} / ${slides.length}`;
    dlg.classList.toggle('end', i === slides.length - 1);
    $('[data-wr-prev]').disabled = i === 0; $('[data-wr-next]').disabled = i === slides.length - 1;
    playFor(i);
    if (!changed) return;
    const sec = secs[i];
    sec.classList.remove('on'); void sec.offsetWidth; sec.classList.add('on');
    clearTimeout(burstT); for (const x of dlg.querySelectorAll('.wr-fx .wr-pop')) x.remove();
    fit(sec); countUp(sec);
    const id = slides[i].id;
    if (id === 'persona') burstT = setTimeout(() => burst(sec.querySelector('.wr-persona'), 46, true), 650);
    else if (id === 'final') burstT = setTimeout(() => burst(sec.querySelector('.wr-card-big'), 60, true), 350);
    else if (id === 'record') burstT = setTimeout(() => burst(sec.querySelector('.wr-stamp') || sec.querySelector('.wr-big'), 24), 1500);
    else if (id === 'intro') burstT = setTimeout(() => burst(sec.querySelector('.wr-title'), 30), 900);
    if (id === 'creature') showPet(sec);
  }
  /** Reduce los textos grandes hasta que ninguna palabra se salga (cada letra del sistema mide distinto). */
  function fit(sec) {
    for (const el of sec.querySelectorAll('.wr-title, .wr-big, .wr-card-big b')) {
      el.style.fontSize = '';
      // se compara con el ancho disponible (el del bloque), no con el de la propia palabra
      const room = () => el.parentElement.clientWidth;
      for (let k = 0, size = parseFloat(getComputedStyle(el).fontSize); k < 14 && el.scrollWidth > room() + 1; k++) { size *= 0.92; el.style.fontSize = `${size}px`; }
    }
    fitH(sec);
  }
  /** Si el contenido no cabe en el alto del cromo (sin pisar la canción), se reduce entero. */
  function fitH(sec) {
    const body = sec.querySelector('.wr-body');
    if (!body) return;
    body.style.zoom = '';
    const cs = getComputedStyle(sec), room = sec.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const h = body.scrollHeight;
    if (h > room + 1) body.style.zoom = String(Math.max(0.62, room / h).toFixed(3));
  }
  function countUp(sec) {
    cancelAnimationFrame(raf);
    const els = [...sec.querySelectorAll('[data-n]')];
    for (const el of els) el.closest('.wr-num, .wr-trio div, .wr-stamp')?.classList.remove('hit');
    if (reduce || !els.length) return;
    const t0 = performance.now(), D = 1400, mix = SCRAMBLE.has(dlg.dataset.theme);
    const step = now => {
      const p = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - p, 3);
      for (const el of els) {
        const fin = n(+el.dataset.n);
        // «sorteo»: cada cifra cambia al azar hasta que le toca fijarse, de izquierda a derecha
        el.textContent = mix ? [...fin].map((ch, k) => (/\d/.test(ch) && p < (k + 1) / (fin.length + 1) ? String(Math.floor(Math.random() * 10)) : ch)).join('') : n(Math.round(+el.dataset.n * e));
      }
      if (p < 1) { raf = requestAnimationFrame(step); return; }
      // golpe final y chispas desde el número grande
      els.forEach((el, k) => { const box = el.closest('.wr-num, .wr-trio div, .wr-stamp'); if (box) setTimeout(() => box.classList.add('hit'), k * 120); });
      fitH(sec);    // con la cifra final el bloque puede ocupar más
      const main = sec.querySelector('.wr-num');
      if (main) burst(main, 34);
    };
    raf = requestAnimationFrame(step);
  }
  /** Chispas/confeti que salen de un elemento, con los colores y la forma del estilo. */
  function burst(el, count = 30, big = false) {
    if (reduce || !el || closed) return;
    const fx = $('.wr-fx'), fb = $('.wr-frame').getBoundingClientRect(), b = el.getBoundingClientRect();
    if (!fx || !b.width) return;
    const T = r.year ? GALA : themeFor(r.period), cols = [T.a, T.b, T.c, T.fg];
    const box = document.createElement('div');
    box.className = 'wr-pop'; box.style.left = `${b.left - fb.left + b.width / 2}px`; box.style.top = `${b.top - fb.top + b.height / 2}px`;
    let html = '';
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, d = (big ? 140 : 70) + Math.random() * (big ? 300 : 170);
      html += `<i style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d - (big ? 60 : 30)).toFixed(0)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;--sz:${(6 + Math.random() * (big ? 12 : 8)).toFixed(1)}px;--col:${cols[k % cols.length]};--d:${Math.round(Math.random() * 120)}ms"></i>`;
    }
    box.innerHTML = html; fx.append(box);
    setTimeout(() => box.remove(), 1900);
  }

  function close() {
    if (closed) return;
    shut();
    if (history.state?.wrapped) history.back();
  }
  /** Cierra sin tocar el historial (lo usa también el botón atrás). Lo que sonaba en Fiora vuelve a sonar. */
  function shut() {
    closed = true;
    clearTimeout(burstT); cancelAnimationFrame(raf); dropPet(); stopMusic();
    if (sound.paused) ctx.audio?.resume();
    removeEventListener('popstate', onPop); document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis);
    if (dlg.open) dlg.close();
    dlg.remove();
  }
  const onPop = () => { if (!closed) shut(); };

  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dlg.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.matches('[data-wr-close]')) return close();
    if (b.matches('[data-wr-sound]')) return setMuted(!sound.muted);
    if (b.matches('[data-pack-open]')) return openPack();
    if (b.matches('[data-wr-prev]')) return show(cur - 1);
    if (b.matches('[data-wr-next]')) return show(cur + 1);
    if (b.matches('[data-wr-again]')) return show(0);
    if (b.matches('[data-ok]')) {
      b.disabled = true;
      const label = b.textContent;
      try {
        const blob = await drawImage(r, extra);
        if (!blob) { b.textContent = 'No se pudo crear'; return; }
        await ctx.deliver(blob, `fiora-${r.period}.png`);
        b.textContent = 'Imagen lista ✓';   // el aviso normal quedaría debajo de esta pantalla
      } finally { b.disabled = false; setTimeout(() => { if (b.isConnected) b.textContent = label; }, 2500); }
    }
  });
  dlg.addEventListener('change', e => { if (e.target.matches('[data-recap-month]')) { render(e.target.value); $('[data-recap-month]')?.focus(); } });

  // Arrastrar: en el sobre, por la tira de arriba (o por cualquier sitio) para rasgarlo; en el mazo, el cromo
  // de delante sigue al dedo: hacia la izquierda pasa al siguiente y hacia la derecha recupera el anterior.
  let drag = null;
  const W = () => $('.wr-slide[data-pos="on"]')?.getBoundingClientRect().width || 300;
  dlg.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('button, select, label, a, .wr-top, .wr-nav')) return;
    const pack = e.target.closest('[data-pack]');
    if (!opened && pack) { drag = { kind: 'pack', x: e.clientX, w: pack.getBoundingClientRect().width, p: 0 }; pack.classList.add('pull'); }
    else if (opened && e.target.closest('[data-stage]')) drag = { kind: 'card', x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, axis: '' };
    else return;
    try { dlg.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
  });
  dlg.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.kind === 'pack') {
      drag.p = Math.max(0, Math.min(1, Math.abs(e.clientX - drag.x) / (drag.w * 0.7)));
      $('[data-pack]')?.style.setProperty('--p', drag.p.toFixed(3));
      if (drag.p >= 1) { drag = null; openPack(); }
      return;
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.axis) { if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) drag.axis = 'x'; else if (Math.abs(dy) > 12) drag.axis = 'y'; else return; }
    if (drag.axis !== 'x') return;
    drag.dx = dx;
    const back = dx > 0 && cur > 0, edge = (dx < 0 && cur === slides.length - 1) || (dx > 0 && cur === 0);
    const card = back ? $('.wr-slide[data-pos="p1"]') : $('.wr-slide[data-pos="on"]');
    if (!card) return;
    if (drag.card && drag.card !== card) { drag.card.classList.remove('drag'); drag.card.style.removeProperty('--dx'); drag.card.style.removeProperty('--rot'); }
    drag.card = card; card.classList.add('drag');
    const move = edge ? dx * 0.25 : dx * (back ? 1.35 : 1);
    card.style.setProperty('--dx', `${move.toFixed(1)}px`);
    card.style.setProperty('--rot', `${(move / W() * 14).toFixed(2)}deg`);
    dlg.style.setProperty('--pull', Math.min(1, Math.abs(dx) / W()).toFixed(3));
  });
  const endDrag = e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === 'pack') {
      const pack = $('[data-pack]');
      pack?.classList.remove('pull');
      if (d.p >= 0.55) openPack(); else pack?.style.setProperty('--p', 0);
      return;
    }
    dlg.style.removeProperty('--pull');
    d.card?.classList.remove('drag');
    if (d.axis !== 'x' || e.type === 'pointercancel') { show(cur); return; }
    const v = d.dx / Math.max(1, performance.now() - d.t), far = Math.abs(d.dx) > W() * 0.28 || Math.abs(v) > 0.6;
    if (far && d.dx < 0 && cur < slides.length - 1) show(cur + 1);
    else if (far && d.dx > 0 && cur > 0) show(cur - 1);
    else show(cur);
  };
  dlg.addEventListener('pointerup', endDrag);
  dlg.addEventListener('pointercancel', endDrag);
  // brillo holográfico y adornos que siguen al dedo o al ratón
  let pr = 0;
  dlg.addEventListener('pointermove', e => {
    if (reduce || pr) return;
    pr = requestAnimationFrame(() => {
      pr = 0; const f = $('.wr-frame'); if (!f) return;
      const b = f.getBoundingClientRect();
      f.style.setProperty('--px', (((e.clientX - b.left) / b.width) * 2 - 1).toFixed(3));
      f.style.setProperty('--py', (((e.clientY - b.top) / b.height) * 2 - 1).toFixed(3));
    });
  });
  const onKey = e => {
    if (closed) return document.removeEventListener('keydown', onKey);
    if (!dlg.open || e.target.matches?.('select')) return;
    if (!opened && (e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('button')) { e.preventDefault(); return openPack(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); show(cur + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); show(cur - 1); }
  };
  // en el documento: al cambiar de periodo se rehace el contenido y el foco puede quedar fuera del diálogo
  document.addEventListener('keydown', onKey);
  const onVis = () => { sound.hold = document.hidden; if (document.hidden) { sound.el?.pause(); markPlaying(); } else playFor(cur); };
  document.addEventListener('visibilitychange', onVis);

  render(ctx.period && ctx.periods.includes(ctx.period) ? ctx.period : ctx.periods.find(p => p.length === 7) || ctx.periods[0]);
  dlg.showModal();
  $('[data-pack-open]')?.focus({ preventScroll: true });
  history.pushState({ wrapped: true }, '');
  addEventListener('popstate', onPop);
  return dlg;
}
