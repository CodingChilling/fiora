// Corregir artistas en toda la biblioteca, sin IA y sin red: renombrar un artista (o unirlo con otro)
// y quitarlo de las canciones en las que aparece. También señala posibles erratas: nombres que solo se
// distinguen por tildes, mayúsculas, signos, espacios o una letra.
// Aquí solo se calcula qué cambiaría; la app lo aplica, lo escribe en los archivos y lo sube.

/** Nombres que trae la canción (sin el «Artista desconocido» que se muestra cuando no tiene). */
export const namesOf = t => (t.artists?.length ? t.artists : t.artist ? [t.artist] : []);

/** Clave para comparar: sin tildes, mayúsculas, signos, espacios ni caracteres invisibles. */
export const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '');

/** Artistas de la biblioteca: [{name, count}] (canciones en las que aparece, como artista o artista del álbum). */
export function index(tracks) {
  const n = new Map();
  for (const t of tracks) {
    if (t.radio) continue;
    const here = new Set(namesOf(t));
    if (t.albumArtist) here.add(t.albumArtist);
    for (const a of here) if (a) n.set(a, (n.get(a) || 0) + 1);
  }
  return [...n].map(([name, count]) => ({ name, count }));
}

/** Distancia de edición con transposiciones (Damerau, restringida); corta en cuanto pasa de `max`. */
function distance(a, b, max = 1) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}

/**
 * Posibles erratas: grupos de nombres que parecen el mismo artista. Iguales sin tildes, mayúsculas,
 * signos ni espacios («Rosalia» y «ROSALÍA», «Bad Bunny» y «Bad-Bunny»), o a una letra de distancia en
 * nombres largos («Bad Buny»). Cada grupo: {names: [{name, count}], keep}, con `keep` el más usado.
 * Son solo sugerencias: nada se cambia sin que se pida.
 */
export function typos(list, { minLong = 6 } = {}) {
  const byKey = new Map();
  for (const a of list) { const k = fold(a.name); if (!k) continue; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(a); }
  const keys = [...byKey.keys()];
  // Unión de claves a una letra (por vecinos con una letra borrada: rápido aunque haya miles).
  const parent = new Map(keys.map(k => [k, k]));
  const find = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const del = new Map();
  for (const k of keys) {
    if ([...k].length < minLong) continue;
    const ch = [...k];
    for (const v of [k, ...ch.map((_, i) => ch.slice(0, i).join('') + ch.slice(i + 1).join(''))]) {
      if (!del.has(v)) del.set(v, []);
      del.get(v).push(k);
    }
  }
  for (const group of del.values()) {
    for (let i = 1; i < group.length; i++) {
      const a = group[0], b = group[i];
      // Si cambian los números no es una errata («Sum 41», «Blink-182»).
      if (a !== b && find(a) !== find(b) && a.replace(/\D/g, '') === b.replace(/\D/g, '') && distance(a, b) <= 1) parent.set(find(b), find(a));
    }
  }
  const groups = new Map();
  for (const k of keys) { const r = find(k); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(...byKey.get(k)); }
  return [...groups.values()].filter(g => g.length > 1).map(g => {
    g.sort((x, y) => y.count - x.count || score(y.name) - score(x.name) || x.name.localeCompare(y.name));
    return { names: g, keep: g[0].name };
  }).sort((x, y) => sum(y) - sum(x));
}
const sum = g => g.names.reduce((n, a) => n + a.count, 0);
// A igualdad de canciones, se prefiere el nombre con tildes y mayúsculas (más cuidado) y sin espacios de más.
const score = s => (s.normalize('NFD').match(/[̀-ͯ]/g) || []).length + (/\p{Lu}/u.test(s) ? 1 : 0) - (/\s{2,}|^\s|\s$/.test(s) ? 2 : 0) - (s === s.toUpperCase() && /\p{L}{3}/u.test(s) ? 1 : 0);

/**
 * Cambios para renombrar `from` como `to` en todas las canciones: [[pista, campos]]. Si la canción ya
 * tenía `to`, no se repite (así se unen dos artistas). También cambia el artista del álbum.
 */
export function planRename(tracks, from, to) {
  to = String(to || '').trim();
  const out = [];
  if (!to || to === from) return out;
  for (const t of tracks) {
    if (t.radio) continue;
    const f = {}, list = namesOf(t);
    if (list.includes(from)) f.artists = [...new Set(list.map(a => (a === from ? to : a)))];
    if (t.albumArtist === from) f.albumArtist = to;
    if (Object.keys(f).length) out.push([t, f]);
  }
  return out;
}

/**
 * Cambios para quitar `name` de las canciones en las que aparece: {pairs, only}. No se quita de las
 * canciones en las que es el único artista (se quedarían sin artista): esas van en `only`.
 */
export function planRemove(tracks, name) {
  const pairs = [], only = [];
  for (const t of tracks) {
    if (t.radio) continue;
    const f = {}, list = namesOf(t);
    if (list.includes(name)) {
      if (list.length === 1) only.push(t);
      else f.artists = list.filter(a => a !== name);
    }
    if (t.albumArtist === name && !only.includes(t)) f.albumArtist = '';
    if (Object.keys(f).length) pairs.push([t, f]);
  }
  return { pairs, only };
}
