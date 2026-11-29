// Reglas locales para corregir títulos de canciones (sin red): quitar la «basura» que traen los
// archivos descargados o mal etiquetados y arreglar los títulos escritos TODO EN MAYÚSCULAS o todo
// en minúsculas. No cambian el contenido del título (versiones, remixes, invitados…), solo lo que
// sobra o cómo está escrito.

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const EXT = /\.(mp3|m4a|mp4|aac|flac|wav|ogg|oga|opus|wma|alac|aiff?|webm)$/i;
// Añadidos de vídeos y webs de descargas que no son parte del título.
const NOISE = String.raw`(?:official\s+)?(?:music\s+|lyrics?\s+)?(?:video|v[ií]deo|audio|visuali[sz]er)(?:\s+(?:oficial|official|clip|musical))*|(?:video|v[ií]deo)\s*clip(?:\s+oficial)?|videoclip(?:\s+oficial)?|clip\s+officiel|official|oficial|lyrics?|letra|con\s+letra|subtitulad[oa]|sub\s+español|hd|hq|4k|1080p|720p|\d{3}\s*kbps|free\s+download|descarga\s+gratis|download`;
const NOISES = String.raw`(?:${NOISE})(?:\s*[-/|,+&]?\s*(?:${NOISE}))*`;
const IN_BRACKETS = new RegExp(String.raw`\s*[([{]\s*${NOISES}\s*[)\]}]`, 'gi');
const AFTER_DASH = new RegExp(String.raw`\s+[-–—|]\s+${NOISES}\s*$`, 'i');
const OFFICIAL_SUFFIX = /\s+(?:official\s+(?:music\s+)?(?:video|audio|visuali[sz]er)|(?:v[ií]deo|audio|videoclip)\s+oficial)\s*$/i;
const TRAILING = /\s+(?:hd|hq|4k|1080p|720p|\d{3}\s*kbps)\s*$/i;
const URL_BRACKETS = /\s*[([{][^)\]}]*(?:https?:\/\/|www\.|\.(?:com|net|org|info|ru|me|io|co|es|mx|cc|to|tv|biz|xyz)\b)[^)\]}]*[)\]}]/gi;
const URL_BARE = /\s*(?:[-–—|]\s*)?(?:https?:\/\/|www\.)\S+/gi;
// «01 - », «1. », «01_», «A1 - », «01 Canción»
const TRACK_NO = /^\s*(?:(?:\d{1,3}|[A-Da-d]\d{1,2})\s*(?:[-–—_)]\s*|\.\s+|\.(?=\p{L}))|0\d\s+)(?=\S)/u;
const DASH = /\s+[-–—]\s+/;

/** Nombres de un crédito: «Bad Bunny & Jhay Cortez» → ['bad bunny', 'jhay cortez']. */
const names = s => String(s || '').split(/\s*(?:,|&|\+|\/|\by\b|\bx\b|\band\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bcon\b|\bwith\b)\s*/i).map(fold).filter(Boolean);
/** ¿Es este texto el (o los) artista(s) de la canción? */
function isArtist(text, artists) {
  const known = new Set(artists.flatMap(a => [fold(a), ...names(a)]).filter(Boolean));
  if (!known.size) return false;
  if (known.has(fold(text))) return true;
  const parts = names(text);
  return parts.length > 0 && parts.every(p => known.has(p));
}

/**
 * Quita lo que sobra de un título: extensión, número de pista delante, guiones bajos, webs, añadidos
 * como «(Official Video)» o «[HD]» y el artista repetido («Rosalía - Saoko» → «Saoko»). Si no queda
 * nada, devuelve el título tal cual.
 */
export function clean(title, artists = []) {
  const orig = String(title || '');
  let s = orig.trim().replace(EXT, '').replace(URL_BRACKETS, '').replace(URL_BARE, '');
  for (let i = 0; i < 3; i++) {
    const before = s;
    const n = TRACK_NO.exec(s);
    if (n && !/^\d/.test(s.slice(n[0].length))) s = s.slice(n[0].length);
    s = s.replace(/_+/g, ' ').replace(IN_BRACKETS, '').replace(AFTER_DASH, '').replace(OFFICIAL_SUFFIX, '').replace(TRAILING, '');
    const first = DASH.exec(s);
    if (first && isArtist(s.slice(0, first.index), artists)) s = s.slice(first.index + first[0].length);
    const last = [...s.matchAll(/\s+[-–—]\s+/g)].pop();
    if (last && isArtist(s.slice(last.index + last[0].length), artists)) s = s.slice(0, last.index);
    if (s === before) break;
  }
  s = s.replace(/[([{]\s*[)\]}]/g, '').replace(/\s{2,}/g, ' ').replace(/^[\s\-–—|:·.,]+|[\s\-–—|:·,]+$/g, '').trim();
  return s && /[\p{L}\p{N}]/u.test(s) ? s : orig.trim();
}

/** ¿Está escrito TODO EN MAYÚSCULAS o todo en minúsculas? (las siglas cortas, como «DNA», no cuentan) */
export function caseOdd(title) {
  const s = String(title || ''), letters = s.match(/\p{L}/gu) || [];
  if (letters.length < 4) return false;
  const up = s === s.toLocaleUpperCase() && s !== s.toLocaleLowerCase();
  const low = s === s.toLocaleLowerCase() && s !== s.toLocaleUpperCase();
  if (up && !/\s/.test(s.trim()) && letters.length <= 4) return false;
  return up || low;
}

const EN = new Set(['the', 'you', 'your', 'my', 'i', 'im', 'dont', 'its', 'is', 'of', 'and', 'to', 'we', 'with', 'love', 'what', 'when', 'this', 'that', 'girl', 'baby', 'night', 'all', 'it', 'be', 'are', 'just', 'like', 'never', 'get', 'go', 'up', 'down', 'heart', 'world', 'feel', 'want', 'need', 'cant', 'wont', 'aint', 'gonna', 'wanna']);
const ES = new Set(['el', 'la', 'los', 'las', 'de', 'que', 'y', 'en', 'mi', 'tu', 'te', 'me', 'por', 'para', 'con', 'una', 'un', 'amor', 'corazon', 'se', 'lo', 'del', 'sin', 'no', 'yo', 'si', 'como', 'mas', 'quiero', 'vida', 'noche', 'eres', 'soy', 'es', 'al', 'nos', 'le', 'su', 'pa']);
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'the', 'to', 'vs', 'via', 'from', 'into', 'with']);
const ROMAN = /^(ii|iii|iv|vii|viii|ix|xi|xii|xiii|xiv|xv|xx)$/i;
const KEEP_UP = new Set(['dj', 'mc', 'usa', 'uk', 'tv', 'ok', 'nyc', 'ufo', 'cd', 'vip', 'ep', 'bpm']);
const KEEP_LOW = new Set(['feat.', 'ft.', 'feat', 'ft', 'vs.', 'x']);
const cap = w => w.replace(/\p{L}/u, c => c.toLocaleUpperCase());

/** ¿Parece un título en inglés? (para escribirlo con mayúscula en cada palabra, como se hace allí) */
function english(s) {
  let en = 0, es = 0;
  for (const w of fold(s.replace(/['’]/g, '')).split(' ')) { if (EN.has(w)) en++; if (ES.has(w)) es++; }
  // Sin pistas de ningún idioma, como en inglés salvo que tenga letras propias del español.
  return en > es || (!en && !es && !/[ñáéíóúü¿¡]/i.test(s));
}

/**
 * Corrige un título escrito todo en mayúsculas o todo en minúsculas: en inglés con mayúscula en las
 * palabras principales («Don't Start Now»); en el resto, solo al principio y tras paréntesis o guiones
 * («Me porto bonito»). Respeta los números romanos y siglas habituales. Si no está escrito así, lo deja.
 */
export function fixCase(title) {
  const s = String(title || '');
  if (!caseOdd(s)) return s;
  const en = english(s);
  const tokens = s.toLocaleLowerCase().split(/(\s+)/);
  const words = tokens.map((t, i) => ({ t, i })).filter(x => /\S/.test(x.t));
  let start = true;
  words.forEach((x, k) => {
    const bare = x.t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '');
    const last = k === words.length - 1;
    let w = x.t;
    if (KEEP_LOW.has(bare)) w = x.t;
    else if (ROMAN.test(bare) || KEEP_UP.has(bare) || /^(\p{L}\.){2,}$/u.test(bare)) w = x.t.toLocaleUpperCase();
    else if (start || /^[([{¿¡"'“]/.test(x.t)) w = cap(x.t);
    else if (en && (!SMALL.has(bare) || last)) w = cap(x.t);
    else if (en && bare === 'i') w = cap(x.t);
    if (en) w = w.replace(/\b(i)(?=['’](m|ll|d|ve)\b)/g, 'I');
    tokens[x.i] = w;
    // Tras un guion, dos puntos o el final de una frase se vuelve a empezar con mayúscula.
    start = /^[-–—|:]$/.test(x.t) || /[:!?]$/.test(x.t) || (/\.$/.test(x.t) && !KEEP_LOW.has(bare) && !/^(pt|vol|no|mr|mrs|dr|st|op)\.$/.test(bare));
  });
  return tokens.join('');
}

/** Título corregido solo con estas reglas (limpieza y, si hace falta, mayúsculas). */
export const local = (title, artists = []) => fixCase(clean(title, artists));
