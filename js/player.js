// Reproductor: cola, aleatorio, repetición, fundidos, mezcla cruzada y Media Session.
import * as db from './db.js';
import { S, emit, on, countPlay, countSkip, countDone, countNext, saveTrack, saveKV } from './store.js';
import { coverUrl } from './library.js';
import { objectUrl, configured } from './cloud.js';
import { songRadio } from './recs.js';
import * as spatial from './spatial.js';
import * as fades from './fades.js';

// Elementos de audio, en dos rutas:
//   · main    — la de siempre. Radios, música de Explorar, 8D apagado y todo lo que no se pueda procesar.
//               Nunca se conecta a Web Audio, así que nada del audio espacial puede dejarlo en silencio.
//   · spatial — la del audio espacial (spatial.js), solo para canciones de la biblioteca compatibles.
// Cada ruta tiene dos elementos. Normalmente suena uno solo; el segundo solo entra en una mezcla
// cruzada, mientras la canción que se va se desvanece (`outgoing`).
// `audio` es el que manda en cada momento (tiempo, duración, eventos).
const mk = () => { const a = new Audio(); a.preload = 'auto'; return a; };
const mains = [mk(), mk()];
let audio = mains[0];
const last = { main: mains[0], spatial: null };   // último elemento usado de cada ruta
const outgoing = new Set();                       // canciones que se están despidiendo en una mezcla
const urls = new Map();                           // elemento → dirección blob: que hay que liberar al vaciarlo
let curSrc = '';          // dirección de lo que suena (para volver al original si la ruta espacial falla)
let watchdog = null;
let vol = 1;              // volumen elegido por el usuario; los fundidos lo multiplican, nunca lo cambian

const kindOf = el => (spatial.owns(el) ? 'spatial' : 'main');
const poolOf = kind => (kind === 'spatial' ? [spatial.element(), spatial.partner()].filter(Boolean) : mains);
/** Elemento para la próxima canción: el de siempre de la ruta o, si se van a solapar, el otro. */
function pick(kind, overlap) {
  const pool = poolOf(kind);
  if (!overlap) return pool.includes(last[kind]) ? last[kind] : pool[0];
  return pool.find(e => e !== audio && !outgoing.has(e)) || pool.find(e => e !== audio) || pool[0];
}
/** Deja un elemento parado y vacío. */
function stopEl(el) {
  const f = fx.get(el);
  if (f?.ramp) { const r = f.ramp; f.ramp = null; r.done(false); }
  fx.delete(el); outgoing.delete(el);
  el.pause(); el.removeAttribute('src'); el.load();
  const u = urls.get(el);
  if (u) { urls.delete(el); URL.revokeObjectURL(u); }
}
/** Este elemento pasa a ser el dueño de una dirección blob: (se libera cuando deje de usarla). */
function own(el, src) {
  if (!src?.startsWith('blob:')) return;
  for (const [k, u] of urls) if (u === src && k !== el) urls.delete(k);   // pasa de un elemento a otro
  const prev = urls.get(el);
  urls.set(el, src);
  if (prev && prev !== src) URL.revokeObjectURL(prev);
}
/**
 * Pasa a usar un elemento. El anterior se para y se vacía; con `keep` segundos, en cambio, se
 * desvanece durante ese tiempo mientras empieza el nuevo (mezcla cruzada). Un cambio sin mezcla
 * corta también cualquier despedida que siguiera sonando.
 */
function use(el, keep = 0) {
  if (outgoing.has(el)) stopEl(el);
  const old = audio;
  audio = el;
  last[kindOf(el)] = el;
  if (keep <= 0) for (const o of [...outgoing]) stopEl(o);
  if (old === el) return;
  if (keep > 0 && !old.paused && old.getAttribute('src')) {
    outgoing.add(old);
    fadeTo(old, 0, keep).then(ok => { if (ok) stopEl(old); });
    run();
  } else stopEl(old);
}

// --- Fundidos ---------------------------------------------------------------
// Cada elemento lleva su estado: `fin` (fundido de entrada propio de una mezcla; null: el de los
// ajustes), `g` (ganancia de las rampas de pausa y despedida) y `ramp` (la rampa en curso).
const fx = new Map();
const fresh = (t, fin = null) => ({ fin, g: 1, ramp: null, radio: !!t?.radio });
// Con la app en segundo plano (pantalla bloqueada, otra app) no hay fundidos de entrada y salida ni
// mezclas: una canción que empieza o acaba con el volumen casi a 0 depende de un temporizador que el
// móvil ralentiza o congela, y en Android puede quedarse sin sonar. Cada canción suena a su volumen.
const background = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
function gainOf(el) {
  const f = fx.get(el);
  if (!f || !fades.volumeControl()) return 1;
  let g = f.g;
  if (!f.radio && !background()) {
    const s = fades.settings(), d = el.duration;
    const { fin, fout } = fades.shape(s, d);
    g *= fades.positional(el.currentTime || 0, d, f.fin ?? fin, fout);
  }
  return g;
}
function setVol(el) {
  const v = Math.max(0, Math.min(1, vol * gainOf(el)));
  if (el.volume !== v) el.volume = v;
}
/** Lleva la ganancia de rampa de un elemento a `to` en `secs` segundos. Devuelve false si otra rampa la sustituye. */
function fadeTo(el, to, secs) {
  let f = fx.get(el);
  if (!f) { f = fresh(null); fx.set(el, f); }
  if (f.ramp) { const r = f.ramp; f.ramp = null; r.done(false); }
  return new Promise(done => {
    if (!(secs > 0) || !fades.volumeControl()) { f.g = to; setVol(el); return done(true); }
    f.ramp = { from: f.g, to, t0: performance.now(), dur: secs * 1000, done };
    run();
  });
}
let timer = null, crossedFor = -1;
let ready = -1;           // carga cuya canción ya está en el elemento que suena (mientras otra carga espera, `audio` sigue con la anterior)
function tick() {
  const now = performance.now();
  for (const el of [audio, ...outgoing]) {
    const f = fx.get(el);
    if (f?.ramp) {
      const r = f.ramp, p = (now - r.t0) / r.dur;
      f.g = r.to >= r.from ? r.from + (r.to - r.from) * fades.rise(p) : r.to + (r.from - r.to) * fades.fall(p);
      if (p >= 1) { f.g = r.to; f.ramp = null; r.done(true); }
    }
    if (fx.has(el)) setVol(el);
  }
  maybeCross();
  maybePreload();
  if (audio.paused && !outgoing.size && ![...fx.values()].some(f => f.ramp)) { clearInterval(timer); timer = null; }
}
function run() { if (!timer) timer = setInterval(tick, 40); }

// --- Siguiente canción preparada -------------------------------------------------
// En segundo plano (pantalla bloqueada, otra app), el cambio de canción tiene que ser inmediato: si al
// acabar una canción hay que esperar a la red o a la base de datos para empezar la siguiente, durante ese
// hueco no suena nada y el móvil puede cortar la red o dejar de considerar que la app está reproduciendo.
// Por eso, en los últimos segundos de cada canción se carga la siguiente en el elemento libre de la ruta
// normal: al acabar, solo hay que darle al play. Si la cola cambia, la preparada se descarta.
const PRELOAD_SECS = 30;
let pre = null;            // {el, id, src, ok} — `ok`: la dirección ya está puesta en el elemento
let extendedFor = -1;      // carga para la que ya se intentó alargar la cola (la continuación automática)
let preFail = '';          // «carga|canción» que no se pudo preparar (no se reintenta en cada vuelta)
/** La canción que sonará después, sin sacar nada de la cola (la continuación automática sí se añade, una vez). */
function peekNext() {
  if (P.repeat === 'one') return null;
  const ok = t => !skipOffline(t);
  const u = P.user.find(ok);
  if (u) return u;
  for (let i = P.index + 1; i < P.queue.length; i++) if (ok(P.queue[i])) return P.queue[i];
  if (P.repeat === 'all') return P.queue.find(ok) || null;
  if (extendedFor !== loadToken) { extendedFor = loadToken; if (extend()) return P.queue[P.index + 1] || null; }
  return null;
}
function maybePreload() {
  const t = P.now;
  if (!t || t.radio || audio.paused || ready !== loadToken || kindOf(audio) !== 'main' || spatial.settings().on) return;
  const d = audio.duration;
  if (!Number.isFinite(d) || d <= 0 || d - audio.currentTime > PRELOAD_SECS) return;
  // Se mira en cada vuelta: si la cola cambia (añades algo a tu cola), se prepara la nueva siguiente.
  const n = peekNext();
  if (!n || n.radio || n.id === t.id) { if (pre) dropPreload(); return; }
  if (pre?.id === n.id || preFail === `${loadToken}|${n.id}`) return;
  dropPreload();
  const token = loadToken, el = mains.find(e => e !== audio && !outgoing.has(e));
  if (!el) return;
  const p = pre = { el, id: n.id, src: '', ok: false };
  resolveSrc(n).then(src => {
    if (pre !== p || token !== loadToken || el === audio || outgoing.has(el)) { if (src.startsWith('blob:')) URL.revokeObjectURL(src); return; }
    fx.delete(el);
    own(el, src);
    p.src = src; p.ok = true;
    el.src = src;
    el.load();
  }).catch(() => { if (pre === p) { pre = null; preFail = `${token}|${n.id}`; } });
}
/** Descarta la canción preparada (y vacía su elemento si no es el que suena). */
function dropPreload() {
  const p = pre; pre = null;
  if (p?.ok && p.el !== audio && !outgoing.has(p.el)) stopEl(p.el);
}
/** Si la canción que va a sonar es la preparada, la entrega (y deja de estar preparada). */
function takePreload(t) {
  const p = pre;
  if (!p) return null;
  pre = null;
  if (p.ok && p.id === t.id && !spatial.settings().on && p.el !== audio && !outgoing.has(p.el) && !p.el.error && p.el.getAttribute('src') === p.src) return p;
  if (p.ok && p.el !== audio && !outgoing.has(p.el)) stopEl(p.el);
  return null;
}

/** ¿Hay algo detrás de lo que suena? (sin sacar nada de la cola) */
const skipOffline = t => !navigator.onLine && !t.radio && !t.hasBlob && pre?.id !== t.id;
/** Mezcla cruzada automática: cuando a la canción le quedan los segundos del solape, empieza la siguiente. */
function maybeCross() {
  const t = P.now;
  if (!t || t.radio || audio.paused || ready !== loadToken || crossedFor === loadToken || P.repeat === 'one' || !fades.volumeControl() || background()) return;
  const X = fades.crossFor(fades.settings(), audio.duration);
  if (!X || audio.duration - audio.currentTime > X || audio.currentTime < 1) return;
  crossedFor = loadToken;
  if (sess) sess.done = true;          // se ha escuchado hasta el final: cuenta como terminada
  next(true, { cross: X });
}

// Hay dos colas, como en los reproductores habituales:
//   · P.queue  — la lista que se está reproduciendo (un álbum, una playlist, una mezcla…) y, al
//                acabarse, la continuación automática con canciones parecidas (desde P.autoFrom).
//   · P.user   — lo que el usuario ha añadido a mano. Siempre suena antes de seguir con P.queue.
export const P = {
  get audio() { return audio; },
  queue: [],        // pistas (objetos); pueden ser de la biblioteca, de un catálogo o radios
  index: -1,        // posición en P.queue
  user: [],         // cola del usuario
  now: null,        // pista que suena
  fromUser: false,  // la pista que suena salió de la cola del usuario
  autoFrom: -1,     // índice de P.queue donde empieza la continuación automática (-1: no hay)
  ctx: null,        // de dónde viene lo que suena ({playlist: id}), para las estadísticas
  shuffle: false,
  repeat: 'off',    // off | all | one
  get current() { return this.now; },
  get playing() { return !audio.paused; },
};

let original = null;     // orden original de la cola mientras el aleatorio está activo
let loadToken = 0;
let counted = false;
let errors = 0;
let sess = null;          // escucha en curso: {id, max, dur, done, error}
let lastHeard = null;     // última canción escuchada de verdad: {id, at}
const radioClock = { id: null, secs: 0, last: 0 };   // tiempo real de escucha de la emisora en curso

/** Cierra la escucha anterior y anota si se terminó o se saltó. */
function settle() {
  const s = sess; sess = null;
  if (!s || !S.tracks.has(s.id) || s.error) return;
  if (s.restored && s.max - s.start < 5) return;     // la que quedó en pausa al abrir la app y no se llegó a escuchar
  if (s.done || (s.dur && s.max / s.dur > 0.9)) countDone(s.id);
  else if (s.max < 30 && (!s.dur || s.max / s.dur < 0.5)) countSkip(s.id);
}

const shuffled = arr => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

async function resolveSrc(t) {
  if (t.radio) return t.url;
  if (t.hasBlob) {
    const blob = await db.get('blobs', t.id);
    if (blob) return URL.createObjectURL(blob);     // se libera al vaciar el elemento que la use (own/stopEl)
  }
  if (t.cloudName && configured()) return objectUrl(t.cloudName, t.bucketId);
  if (t.url) return t.url;
  throw new Error('Esta canción no está disponible en este dispositivo');
}

/** Dirección del audio de una canción de la biblioteca, para un fragmento fuera de la cola (los resúmenes). No cuenta escuchas. */
export const previewSrc = t => (t && !t.radio ? resolveSrc(t) : Promise.reject(new Error('Sin audio')));

/**
 * Segundos que se solapará la canción nueva con la que suena (0: cambio normal).
 *   · opts.cross — mezcla cruzada automática al final de una canción.
 *   · cambio a mano (siguiente, anterior, elegir otra) con «Mezclar al saltar de canción».
 * Nunca con radios, ni si lo que suena está en pausa o el navegador no deja cambiar el volumen.
 */
function overlapFor(t, opts) {
  const cur = fx.get(audio);
  if (!t || t.radio || !cur || cur.radio || audio.paused || !audio.getAttribute('src') || !fades.volumeControl() || background()) return 0;
  if (opts.cross) return opts.cross;
  const s = fades.settings();
  if (opts.auto || !s.manual) return 0;
  return s.mode === 'cross' ? Math.min(s.cross, fades.MANUAL_MAX) : 1;
}

async function load(autoplay = true, opts = {}) {
  const t = P.current;
  const token = ++loadToken;
  counted = false;
  settle();
  if (t && !t.radio) sess = { id: t.id, max: 0, dur: 0 };
  radioClock.id = null; radioClock.secs = 0;
  emit('track', t);
  let used = null;
  if (!t) { clearTimeout(watchdog); use(pick('main', 0)); curSrc = ''; audio.removeAttribute('src'); audio.load(); return; }
  const overlap = overlapFor(t, opts);
  const ready1 = takePreload(t);               // la siguiente ya cargada: se cambia sin esperar a nada
  try {
    let src, el;
    if (ready1) { src = ready1.src; el = ready1.el; }
    else {
      src = await resolveSrc(t);
      if (token !== loadToken) { if (src.startsWith('blob:')) URL.revokeObjectURL(src); return; }
      // ¿Ruta espacial? Solo canciones de la biblioteca con el 8D activado y fuente compatible.
      const target = spatial.settings().on && !t.radio && prepareSpatial() ? pick('spatial', overlap) : null;
      const spatialRoute = await spatial.routeFor(t, src, target).catch(() => false);
      if (token !== loadToken) { if (src.startsWith('blob:')) URL.revokeObjectURL(src); return; }
      el = pick(spatialRoute ? 'spatial' : 'main', overlap);
    }
    clearTimeout(watchdog);
    const spatialRoute = kindOf(el) === 'spatial';
    use(el, el === audio ? 0 : overlap);
    fx.set(el, fresh(t, overlap || null));       // en una mezcla, la nueva entra durante el mismo solape
    own(el, src);
    curSrc = src;
    used = el;
    setVol(el);
    if (!ready1) el.src = src;
    if (opts.at > 0) el.addEventListener('loadedmetadata', () => { try { if (opts.at < el.duration - 2) el.currentTime = opts.at; } catch { /* sin búsqueda */ } }, { once: true });
    ready = token;
    run();
    if (autoplay) await el.play();
    if (spatialRoute) guard(token);
  } catch (e) {
    if (token !== loadToken || e?.name === 'AbortError') return;
    if (opts.restore) { curSrc = ''; emit('state'); return; }   // al abrir la app: sin avisos (se vuelve a intentar al darle al play)
    if (used && used !== audio) return;      // falló la ruta espacial y la canción ya sigue por la normal
    // El navegador no deja arrancar un segundo elemento sin un toque: se repite sin solapar.
    if (overlap && e?.name === 'NotAllowedError') return load(autoplay, { ...opts, cross: 0, auto: true });
    onError(e);
  }
  updateMediaSession(t);
}

/** Vigila la ruta espacial: si el sonido no arranca de verdad, la misma canción vuelve al elemento normal. */
function guard(token) {
  clearTimeout(watchdog);
  const at = audio.currentTime;
  watchdog = setTimeout(() => {
    if (token !== loadToken || kindOf(audio) === 'main' || audio.paused) return;
    if (!spatial.contextRunning() || (audio.currentTime <= at && audio.readyState >= 2)) fallback('contexto');
  }, 1800);
}
/** La ruta espacial ha fallado: suena el original, en el mismo punto y sin avisos. La preferencia no cambia. */
function fallback(reason) {
  if (kindOf(audio) === 'main' || !curSrc) return false;
  const t = P.current, pos = audio.currentTime || 0, wasPlaying = !audio.paused || audio.readyState < 2;
  const f = fx.get(audio);
  spatial.failed(t, curSrc, reason);
  const m = pick('main', 0);
  own(m, curSrc);                       // la dirección pasa al elemento normal antes de vaciar el espacial
  use(m);
  fx.set(m, f || fresh(t));
  setVol(m);
  m.src = curSrc;
  if (pos > 0.5) m.addEventListener('loadedmetadata', () => { try { m.currentTime = pos; } catch { /* sin búsqueda */ } }, { once: true });
  if (wasPlaying) m.play().catch(onError);
  return true;
}
/**
 * Cambia de ruta la canción que suena (al activar el audio espacial a mitad de canción), en el mismo
 * punto y sin contarla de nuevo. Al desactivarlo no hace falta: el grafo se queda en la rama original.
 */
export async function reroute() {
  const t = P.current;
  if (!t || t.radio || !audio.src || kindOf(audio) !== 'main') return;
  const token = loadToken, pos = audio.currentTime || 0, wasPlaying = !audio.paused;
  if (!prepareSpatial()) return;
  const el = pick('spatial', 0);
  if (!(await spatial.routeFor(t, curSrc, el).catch(() => false)) || token !== loadToken || kindOf(audio) !== 'main') return;
  let src = curSrc;
  try { src = await resolveSrc(t); } catch { return; }
  if (token !== loadToken) { if (src !== curSrc && src.startsWith('blob:')) URL.revokeObjectURL(src); return; }
  const f = fx.get(audio);
  use(el);
  fx.set(el, f || fresh(t));
  own(el, src);
  curSrc = src; setVol(el); el.src = src;
  el.addEventListener('loadedmetadata', () => { try { el.currentTime = pos; } catch { /* sin búsqueda */ } }, { once: true });
  if (wasPlaying) { try { await el.play(); guard(token); } catch (e) { if (e?.name !== 'AbortError') fallback('error'); } }
  emit('state');
}

function onError(e) {
  if (kindOf(audio) !== 'main' && fallback('error')) return;      // el fallo era de la ruta espacial: se sigue con el original
  const t = P.current;
  if (sess) sess.error = true;
  if (t?.radio) {
    // Las experiencias de radio (ruleta, viajes, degustación) buscan otra emisora; si alguna lo hace, no se avisa aquí.
    const ev = { track: t, handled: false };
    emit('play-error', ev);
    if (ev.handled) { console.warn(e); return; }
  }
  emit('toast', `No se pudo reproducir «${t?.title || ''}»${navigator.onLine ? '' : ' (sin conexión)'}`);
  console.warn(e);
  if (++errors < 3 && (P.user.length || P.index < P.queue.length - 1)) next(true);
  else { errors = 0; emit('state'); emit('stopped', `La reproducción se detuvo: no se pudo reproducir «${t?.title || ''}»${navigator.onLine ? '' : ' (sin conexión)'}`); }
}

const canPlay = t => !!(t.hasBlob || t.url || (t.cloudName && configured()));

/** Al acabarse la lista, la alarga con canciones parecidas a la última. Devuelve true si añadió alguna. */
function extend() {
  const seed = P.queue[P.index];
  if (S.settings.autoplay === false || !seed || seed.radio || !S.tracks.has(seed.id)) return false;
  const have = new Set(P.queue.map(t => t.id));
  const more = songRadio(seed, 30).slice(1).filter(t => !have.has(t.id) && canPlay(t) && !skipOffline(t)).slice(0, 20);
  if (!more.length) return false;
  if (P.autoFrom < 0) P.autoFrom = P.queue.length;
  P.queue.push(...more);
  if (original) original.push(...more);
  emit('queue');
  return true;
}

function playContext(i, opts = {}) {
  P.index = i; P.now = P.queue[i] || null; P.fromUser = false;
  if (!opts.auto) errors = 0;
  load(true, opts);
}

/** Sustituye la lista en reproducción y empieza desde `start`. La cola del usuario se conserva. */
/**
 * Reproduce una lista. `ctx` dice de dónde viene (p. ej. {playlist: id}) para las estadísticas
 * de esa playlist; no cambia nada de cómo suena.
 */
export function playQueue(tracks, start = 0, ctx = null) {
  if (!tracks.length) return;
  const first = tracks[start];
  P.autoFrom = -1;
  P.ctx = ctx;
  if (P.shuffle) {
    original = tracks.slice();
    P.queue = [first, ...shuffled(tracks.filter((_, i) => i !== start))];
    start = 0;
  } else {
    original = null;
    P.queue = tracks.slice();
  }
  emit('queue');
  playContext(start);
}

/** Salta a una posición de la lista en reproducción. */
export function jump(i) {
  if (i >= 0 && i < P.queue.length) playContext(i);
}

/** Reproduce ya una canción de la cola del usuario (y la saca de ella). */
export function jumpUser(i, opts = {}) {
  if (i < 0 || i >= P.user.length) return;
  P.now = P.user.splice(i, 1)[0]; P.fromUser = true;
  if (!opts.auto) errors = 0;
  emit('queue');
  load(true, opts);
}

export function toggle() {
  if (!P.current) return;
  if (!audio.src) return load(true, restored?.id === P.current.id ? { at: restored.pos } : {});
  audio.paused || pausing ? resume() : pause();
}

// Pausa y reanudación, con un fundido corto si está activado en los ajustes. En segundo plano no hay
// fundido (nadie lo ve y los temporizadores van a trompicones): se pausa y se reanuda al momento.
let pausing = 0;
const softPause = () => fades.settings().pause && fades.volumeControl() && document.visibilityState !== 'hidden';
/**
 * El fundido de pausa deja el volumen en 0. Si la canción vuelve a sonar sin pasar por resume() (el
 * sistema la reanuda tras una llamada o una notificación, los auriculares, el propio navegador), el
 * volumen tiene que volver: si no, suena «en silencio». Sin fundido en curso, la ganancia es la normal.
 */
function heal() {
  const f = fx.get(audio);
  if (!f || f.ramp || pausing || audio.paused || f.g >= 1) return;
  f.g = 1; setVol(audio);
}
export function pause() {
  for (const o of [...outgoing]) stopEl(o);         // una mezcla a medias se resuelve: queda la canción nueva
  if (audio.paused) return;
  const el = audio, tok = ++pausing;
  if (!softPause()) { pausing = 0; fadeTo(el, 1, 0); return el.pause(); }
  fadeTo(el, 0, fades.PAUSE_SECS).then(ok => { if (ok && tok === pausing && el === audio) { pausing = 0; el.pause(); } });
}
export function resume() {
  const el = audio, soft = softPause();
  pausing = 0;
  if (!fx.has(el)) fx.set(el, fresh(P.current));
  if (!soft) { fadeTo(el, 1, 0); return el.play().catch(onError); }
  if (el.paused) { fx.get(el).g = 0; setVol(el); }
  fadeTo(el, 1, fades.PAUSE_SECS);
  return el.play().catch(onError);
}

/**
 * Pasa a la siguiente. `auto`: porque la canción acabó (o empieza su mezcla cruzada, `opts.cross`).
 * Sin conexión se saltan las canciones que no están descargadas.
 */
export function next(auto = false, opts = {}) {
  if (!P.now) return;
  if (auto && P.repeat === 'one' && !opts.cross) { audio.currentTime = 0; audio.play(); return; }
  const o = { ...opts, auto };
  // Sin conexión se saltan las que no están descargadas. Pero en segundo plano el móvil puede decir
  // «sin conexión» un momento aunque la haya: si por eso no quedara nada, se intenta igualmente (si de
  // verdad no hay red, el error pasa a la siguiente, como siempre).
  for (const ok of [t => !skipOffline(t), () => true]) {
    const u = P.user.findIndex(ok);
    if (u >= 0) return jumpUser(u, o);                 // primero, lo que el usuario puso en cola
    for (let i = P.index + 1; i < P.queue.length; i++) if (ok(P.queue[i])) return playContext(i, o);
    if (P.repeat === 'all') { const i = P.queue.findIndex(ok); if (i >= 0) return playContext(i, o); }
    if (extend()) return playContext(P.index + 1, o);  // continuación automática
    if (opts.cross) return;                            // no hay nada detrás: la canción termina sola
    if (!auto) { const i = P.queue.findIndex(ok); if (i >= 0) return playContext(i, o); }
    if (navigator.onLine) break;                       // con conexión no hay nada que reintentar
  }
  P.fromUser = false;
  audio.pause(); emit('state');
}

export function prev() {
  if (audio.currentTime > 4) { audio.currentTime = 0; return; }
  if (P.fromUser) return playContext(P.index);       // vuelve a la lista donde se quedó
  for (let i = P.index - 1; i >= 0; i--) if (!skipOffline(P.queue[i])) return playContext(i);
  audio.currentTime = 0;
}

export function seek(sec) {
  if (Number.isFinite(sec) && Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(sec, audio.duration));
}

export function toggleShuffle() {
  P.shuffle = !P.shuffle;
  const cur = P.queue[P.index];
  if (P.shuffle) {
    original = P.queue.slice();
    if (cur) { P.queue = [cur, ...shuffled(P.queue.filter((_, i) => i !== P.index))]; P.index = 0; }
    P.autoFrom = -1;
  } else if (original) {
    P.queue = original; original = null;
    P.index = Math.max(0, P.queue.indexOf(cur));
    P.autoFrom = -1;
  }
  emit('queue'); emit('state');
}

export function cycleRepeat() {
  P.repeat = { off: 'all', all: 'one', one: 'off' }[P.repeat];
  emit('state');
}

/** Añade canciones a la cola del usuario: al final, o delante de todo con `playNext`. */
export function enqueue(tracks, playNext = false) {
  if (!P.now) return playQueue(tracks);
  // Si alguna ya estaba en la reproducción automática, pasa a tu cola (no suena dos veces).
  const ids = new Set(tracks.map(t => t.id));
  for (let i = P.queue.length - 1; i > P.index; i--) {
    if (!isAuto(i) || !ids.has(P.queue[i].id)) continue;
    const [x] = P.queue.splice(i, 1);
    if (original) original = original.filter(y => y !== x);
  }
  if (playNext) P.user.unshift(...tracks); else P.user.push(...tracks);
  emit('queue');
}
/** ¿Esta posición de la lista en reproducción aún está por sonar? */
export const isUpcoming = i => i > P.index && i < P.queue.length;
/**
 * Pone en tu cola una canción que ya está por sonar en la lista. Si es de la reproducción automática,
 * sale de ella; si es de la lista que escuchas (álbum, playlist…), además de sonar antes, sigue en su sitio.
 */
export function queueUpcoming(i, playNext = false) {
  if (!isUpcoming(i)) return 0;
  if (isAuto(i)) return promote([i], playNext);
  const t = P.queue[i];
  if (playNext) P.user.unshift(t); else P.user.push(t);
  emit('queue');
  return 1;
}

/** ¿Esta posición de la lista en reproducción es de la continuación automática (aún por sonar)? */
export const isAuto = i => P.autoFrom >= 0 && i >= P.autoFrom && i > P.index && i < P.queue.length;
/**
 * Pasa canciones de la reproducción automática a la cola del usuario (al final, o delante de todo
 * con `playNext`). Salen de la continuación automática para que no suenen dos veces.
 */
export function promote(indexes, playNext = false) {
  const picked = [...new Set(indexes)].filter(isAuto).sort((a, b) => a - b);
  if (!picked.length) return 0;
  const tracks = picked.map(i => P.queue[i]);
  for (const i of picked.slice().reverse()) P.queue.splice(i, 1);
  if (original) original = original.filter(t => !tracks.includes(t));
  if (playNext) P.user.unshift(...tracks); else P.user.push(...tracks);
  emit('queue');
  return tracks.length;
}

/** Quita una canción de la cola del usuario (`user`) o de la lista en reproducción. */
export function removeFromQueue(i, user = false) {
  if (user) { if (i >= 0 && i < P.user.length) P.user.splice(i, 1); emit('queue'); return; }
  if (i < 0 || i >= P.queue.length || (i === P.index && !P.fromUser)) return;
  const [t] = P.queue.splice(i, 1);
  if (original) original = original.filter(x => x !== t);
  if (i < P.index) P.index--;
  if (P.autoFrom > i) P.autoFrom--;
  emit('queue');
}

/** Quita de las colas las canciones borradas de la biblioteca (menos la que está sonando). */
export function forget(ids) {
  P.user = P.user.filter(t => !ids.has(t.id));
  for (let i = P.queue.length - 1; i >= 0; i--) if (ids.has(P.queue[i].id)) removeFromQueue(i);
  emit('queue');
}

export function clearUserQueue() { P.user = []; emit('queue'); }

/** Pone el volumen sin guardarlo (al arrancar o al recibirlo de la cuenta). */
export function applyVolume(v) {
  vol = Math.max(0, Math.min(1, Number.isFinite(+v) ? +v : 1));
  for (const el of [audio, ...outgoing]) setVol(el);
}
/** Volumen elegido (sin los fundidos del momento). */
export const volume = () => vol;
export function setVolume(v) {
  applyVolume(v);
  S.settings.volume = vol;
  saveKV('settings', false);
  for (const el of document.querySelectorAll('.js-vol')) { const p = Math.round(vol * 100); if (+el.value !== p) el.value = p; el.style.setProperty('--p', `${p}%`); }
}
/**
 * El volumen es de cada dispositivo (antes se copiaba entre dispositivos por la cuenta, y un móvil sin
 * barra de volumen podía quedarse sonando bajo con el que se eligió en otro). La primera vez, vuelve al 100 %.
 */
export function initVolume() {
  const s = S.settings;
  if (s.volLocal !== 1) { s.volume = 1; s.volLocal = 1; delete s.volAt; saveKV('settings', false); }
  applyVolume(typeof s.volume === 'number' ? s.volume : 1);
}

// --- Eventos del elemento de audio ----------------------------------------
const handlers = [];
const listen = (name, fn) => handlers.push([name, fn]);
listen('ended', () => { if (sess) sess.done = true; next(true); });
const playbackState = v => { try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = v; } catch { /* no admitido */ } };
listen('play', () => { errors = 0; restored = null; heal(); run(); playbackState('playing'); emit('state'); });
listen('playing', heal);
listen('pause', () => { playbackState('paused'); saveLast(true); emit('state'); });
listen('waiting', () => emit('state'));
listen('playing', () => emit('state'));
listen('error', () => {
  if (!audio.src || !P.current) return;
  // La recuperada al abrir la app aún no se ha tocado: sin avisos. Se vacía para volver a cargarla al darle al play.
  if (restored?.id === P.current.id && audio.paused) { curSrc = ''; audio.removeAttribute('src'); emit('state'); return; }
  onError(audio.error);
});
listen('loadedmetadata', () => {
  const t = P.current;
  if (t && !t.radio && !t.duration && Number.isFinite(audio.duration)) {
    t.duration = audio.duration;
    if (S.tracks.has(t.id)) saveTrack(t);
  }
  emit('time');
});
listen('timeupdate', () => {
  const t = P.current;
  if (t && !counted && !t.radio && S.tracks.has(t.id) &&
      (audio.currentTime > 30 || (audio.duration && audio.currentTime > audio.duration / 2))) {
    counted = true;
    countPlay(t.id);
    // escucha dentro de una playlist (no cuenta lo que suena de la cola manual ni la continuación automática)
    if (P.ctx && !P.fromUser && (P.autoFrom < 0 || P.index < P.autoFrom)) emit('played', { id: t.id, ctx: P.ctx, secs: Number.isFinite(audio.duration) ? audio.duration : t.duration || 0 });
    if (lastHeard && lastHeard.id !== t.id && Date.now() - lastHeard.at < 30 * 60000) countNext(lastHeard.id, t.id);
    lastHeard = { id: t.id, at: Date.now() };
  }
  if (sess) { sess.max = Math.max(sess.max, audio.currentTime); sess.dur = Number.isFinite(audio.duration) ? audio.duration : 0; }
  // Segundos escuchados de verdad de la emisora actual (para el pasaporte y las sesiones por tiempo).
  if (t?.radio && !audio.paused) {
    const now = performance.now();
    if (radioClock.id === t.id && now - radioClock.last < 3000) radioClock.secs += (now - radioClock.last) / 1000;
    else if (radioClock.id !== t.id) radioClock.secs = 0;
    radioClock.id = t.id; radioClock.last = now;
    emit('radio-time', { track: t, secs: radioClock.secs });
  }
  heal();
  tick();                                  // fundidos y mezcla cruzada (también si el temporizador va lento en segundo plano)
  if (!audio.paused) saveLast();           // por dónde va (como mucho cada 5 s)
  emit('time');
  if ('mediaSession' in navigator && Number.isFinite(audio.duration) && audio.duration > 0) {
    try {
      navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate });
    } catch { /* algunos navegadores no lo admiten */ }
  }
});

/** Engancha los eventos a un elemento; solo cuenta el que está sonando. */
// Mientras se carga otra canción, el elemento que suena aún tiene la anterior: su final, sus errores y
// sus tiempos no deben atribuirse a la nueva (saltaría la canción elegida o contaría escuchas que no son).
const STALE = new Set(['ended', 'error', 'loadedmetadata', 'timeupdate']);
function bind(el) {
  for (const [name, fn] of handlers) el.addEventListener(name, () => { if (el === audio && (ready === loadToken || !STALE.has(name))) fn(); });
  // La canción que se despide en una mezcla se vacía al acabar (o si falla): ya no manda.
  for (const name of ['ended', 'error']) el.addEventListener(name, () => { if (outgoing.has(el)) stopEl(el); });
}
mains.forEach(bind);
let boundSpatial = false;
/** Los elementos espaciales se crean la primera vez que hacen falta: entonces se les enganchan los mismos eventos. */
export function prepareSpatial() {
  const el = spatial.element();
  if (el && !boundSpatial) { boundSpatial = true; bind(el); bind(spatial.partner()); }
  return el;
}

// --- Última canción y colas (solo en este dispositivo) ---------------------------
// Se guarda la canción que suena y por dónde va, para que al volver a abrir Fiora aparezca en pausa en
// ese punto, y las dos colas tal como estaban: la lista en reproducción (con su continuación automática)
// y la cola del usuario. Nada más: ni el historial ni lo que ya se escuchó antes de la ventana guardada.
// No se sube a la cuenta. Las de la biblioteca se guardan por su id; una emisora o una canción de
// Explorar, con sus datos públicos (título, dirección…).
const LAST = 'last-play';
const LASTQ = 'last-queue';
// Al salir (cerrar la pestaña, recargar), una escritura en IndexedDB puede no llegar a completarse: se deja
// también una copia síncrona en localStorage y al abrir se usa la más reciente de las dos.
const LASTLS = 'fiora:last-play';
const QBACK = 50, QMAX = 500;   // de la lista se guardan las 50 anteriores a la que suena y hasta 500 en total
let lastSaved = 0;
let restored = null;       // {id, pos} de la canción recuperada al abrir, hasta que empieza a sonar
let queueReady = true;     // mientras se recupera, no se guarda la cola (aún no es la de verdad)
/** Una pista, para guardarla: su id si es de la biblioteca; si no, sus datos públicos. */
function ref(t) {
  if (S.tracks.has(t.id)) return t.id;
  const track = {};
  for (const [k, v] of Object.entries(t)) if (['string', 'number', 'boolean'].includes(typeof v) && String(v).length < 2000) track[k] = v;
  return track;
}
/** Al revés: la pista guardada, si aún se puede reproducir (una de la biblioteca que se borró, no). */
const unref = r => (typeof r === 'string' ? S.tracks.get(r) || null : r?.id && (r.url || r.radio) ? r : null);
function lastEntry(at = null) {
  const t = P.current;
  if (!t) return null;
  let pos = at ?? (t.radio || !Number.isFinite(audio.currentTime) ? 0 : Math.floor(audio.currentTime));
  if (restored?.id === t.id && audio.paused && pos < 1) pos = restored.pos;   // aún no ha cargado: se conserva el punto
  const r = ref(t);
  return typeof r === 'string' ? { id: t.id, pos, at: Date.now() } : { id: t.id, pos, at: Date.now(), track: r };
}
function saveLast(force = false, at = null) {
  if (!force && Date.now() - lastSaved < 5000) return;
  lastSaved = Date.now();
  const e = lastEntry(at);
  if (e) db.put('kv', LAST, e).catch(() => {});
}
function queueEntry() {
  const t = P.current;
  if (!t) return null;
  const from = Math.max(0, P.index - QBACK), win = P.queue.slice(from, from + QMAX);
  return {
    now: t.id, fromUser: P.fromUser, index: P.index - from, autoFrom: P.autoFrom >= 0 ? Math.max(0, P.autoFrom - from) : -1,
    at: Date.now(), queue: win.map(ref), user: P.user.slice(0, QMAX).map(ref), ctx: P.ctx,
    shuffle: P.shuffle, original: P.shuffle && original ? original.slice(0, QMAX * 2).map(ref) : null,
  };
}
let queueT = 0;
function saveQueue(now = false) {
  clearTimeout(queueT);
  if (!queueReady) return;
  const run = () => { const e = queueEntry(); if (e) db.put('kv', LASTQ, e).catch(() => {}); };
  if (now) run(); else queueT = setTimeout(run, 400);
}
/** Al salir: la canción, la posición y las colas, de golpe (IndexedDB y la copia síncrona). */
function saveOnExit() {
  saveLast(true); saveQueue(true);
  const play = lastEntry();
  if (!play) return;
  try { localStorage.setItem(LASTLS, JSON.stringify({ play, queue: queueReady ? queueEntry() : null })); } catch { /* sin almacenamiento o lleno */ }
}
function readExitCopy() {
  try { return JSON.parse(localStorage.getItem(LASTLS) || 'null'); } catch { return null; }
}
const newer = (a, b) => (!a ? b : !b ? a : (+b.at || 0) > (+a.at || 0) ? b : a);
/** Rehace las colas guardadas alrededor de `t` (la canción recuperada). Lo que ya no existe se salta. */
function restoreQueues(t, q) {
  const fresh = () => { P.queue = [t]; P.index = 0; P.fromUser = false; P.autoFrom = -1; P.ctx = null; P.user = []; original = null; };
  if (!q || q.now !== t.id || !Array.isArray(q.queue)) return fresh();
  const queue = [], at = [];   // at[i]: posición nueva de la que estaba en la i
  q.queue.forEach((r, i) => { at[i] = queue.length; const x = unref(r); if (x) queue.push(x); });
  const index = q.index >= 0 && q.index < q.queue.length ? at[q.index] : -1;
  if (!q.fromUser && queue[index]?.id !== t.id) return fresh();   // no cuadra: solo la canción
  P.queue = queue; P.index = index; P.fromUser = !!q.fromUser;
  P.autoFrom = q.autoFrom >= 0 && q.autoFrom < q.queue.length ? at[q.autoFrom] : -1;
  if (P.autoFrom >= queue.length) P.autoFrom = -1;
  P.user = (q.user || []).map(unref).filter(Boolean);
  P.ctx = q.ctx && typeof q.ctx === 'object' ? q.ctx : null;
  P.shuffle = !!q.shuffle;
  original = P.shuffle && Array.isArray(q.original) ? q.original.map(unref).filter(Boolean) : null;
  if (original) original = original.map(x => queue.find(y => y.id === x.id) || x);   // mismas pistas en las dos listas
  if (P.fromUser && !queue.length) { P.queue = [t]; P.index = 0; P.fromUser = false; }
  else if (P.fromUser && (P.index < 0 || P.index >= queue.length)) P.index = Math.max(0, Math.min(queue.length - 1, q.index));
}
/** Al abrir la app: la última canción, en pausa y en el punto donde se quedó, con sus colas. */
export async function restoreLast() {
  if (P.current) return false;
  const copy = readExitCopy();
  const e = newer(await db.get('kv', LAST).catch(() => null), copy?.play);
  if (!e?.id) return false;
  const t = S.tracks.get(e.id) || (e.track?.id === e.id && (e.track.url || e.track.radio) ? e.track : null);
  if (!t || P.current) return false;
  const q = newer(await db.get('kv', LASTQ).catch(() => null), copy?.queue);
  if (P.current) return false;
  queueReady = false;
  P.now = t;
  restoreQueues(t, q);
  queueReady = true;
  emit('queue');
  const pos = t.radio ? 0 : Math.max(0, +e.pos || 0);
  restored = { id: t.id, pos };
  const run = load(false, { restore: true, at: pos });
  if (sess) { sess.restored = true; sess.start = pos; sess.max = pos; }
  await run;
  emit('state');
  return true;
}
on('track', t => { if (restored && restored.id !== t?.id) restored = null; if (!restored) saveLast(true, 0); saveQueue(); });
on('queue', () => saveQueue());
on('personal-cleared', () => { clearTimeout(queueT); db.del('kv', LAST).catch(() => {}); db.del('kv', LASTQ).catch(() => {}); try { localStorage.removeItem(LASTLS); } catch { /* nada */ } });   // otra cuenta en este dispositivo
addEventListener('pagehide', saveOnExit);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') { setVol(audio); return; }   // de vuelta: los fundidos de los ajustes vuelven a aplicarse
  saveOnExit();
  setVol(audio);                         // sin fundido de entrada o salida en segundo plano: a su volumen ya
  // Una pausa o reanudación suave a medias se termina ya (en segundo plano el temporizador no es fiable).
  const f = fx.get(audio);
  if (pausing) { const el = audio; pausing = 0; if (f?.ramp) { const r = f.ramp; f.ramp = null; r.done(false); } el.pause(); }
  else if (f?.ramp && f.ramp.to === 1) { const r = f.ramp; f.ramp = null; f.g = 1; setVol(audio); r.done(true); }
});

// --- Controles del sistema (pantalla de bloqueo, auriculares) --------------
async function updateMediaSession(t) {
  if (!('mediaSession' in navigator) || !t) return;
  const art = await coverUrl(t);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title, artist: t.artist || '', album: t.album || '',
    artwork: art ? [{ src: art, sizes: '400x400' }] : [],
  });
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (a, fn) => { try { ms.setActionHandler(a, fn); } catch { /* acción no admitida */ } };
  set('play', () => { if (P.current) audio.getAttribute('src') ? resume() : load(true, restored?.id === P.current.id ? { at: restored.pos } : {}); });
  set('pause', pause);
  set('previoustrack', prev);
  set('nexttrack', () => next(false));
  set('seekto', d => seek(d.seekTime));
}

/**
 * Elementos de audio, para las pruebas: el último usado de cada ruta, todos, y los que se están
 * despidiendo en una mezcla (fuera de una mezcla nunca suenan dos a la vez).
 */
export const elements = () => ({
  main: last.main, spatial: spatial.hasElement() ? last.spatial || spatial.element() : null,
  all: [...mains, ...(spatial.hasElement() ? [spatial.element(), spatial.partner()] : [])], outgoing: [...outgoing],
});
