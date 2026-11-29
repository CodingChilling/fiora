// Casos de los catálogos que no deben confirmar una propuesta de IA. Sin acceso a la red.
import assert from 'node:assert/strict';
import { titleOf, titleSearchable } from '../../js/covers.js';
import { clean } from '../../js/titles.js';

const suggestion = { title: 'Luz de Luna', artist: 'Mika', album: 'Noches', trackNo: 7, confirm: true };
const recording = (title, artist, release) => ({ title, 'artist-credit': [{ name: artist }], releases: [release] });
const release = (title, number) => ({ title, media: [{ track: number ? [{ number }] : [] }] });
let response;
globalThis.fetch = async url => {
  assert.equal(new URL(url).hostname, 'musicbrainz.org');
  return response.clone();
};
const result = (title, artist, album, number) => {
  response = Response.json({ recordings: [recording(title, artist, release(album, number))] });
  return titleOf(suggestion);
};

assert.equal(clean('Mika - 01 - Luz de Luna Audio Oficial.mp3', ['Mika']), 'Luz de Luna');
assert.equal(clean('Luz de Luna – Remix - Mika', ['Mika']), 'Luz de Luna – Remix');
assert.equal(titleSearchable('紅蓮華', '椎名林檎'), true);
assert.equal(await result('Luz de Luna', 'Kamikaze', 'Noches', '7'), null);
assert.equal(await result('Luz de Luna', 'Mika', 'Luz de Luna - Single', '7'), null);
assert.equal(await result('Luz de Luna', 'Mika', 'Noches', '3'), null);
assert.equal(await result('Luz de Luna', 'Mika', 'Noches'), null);
assert.equal(await result('Luz de Luna (Live)', 'Mika', 'Noches', '7'), null);
assert.deepEqual(await result('Luz de Luna', 'Mika', 'Noches', '07'), { title: 'Luz de Luna', from: 'musicbrainz' });
response = new Response('', { status: 500 });
assert.equal(await titleOf(suggestion), undefined);
response = Response.json({ recordings: [recording('紅蓮華', '椎名林檎', release('作品', '7'))] });
assert.deepEqual(await titleOf({ title: '紅蓮華', artist: '椎名林檎', album: '作品', trackNo: 7, confirm: true }), { title: '紅蓮華', from: 'musicbrainz' });
response = Response.json({ recordings: [recording('Dákiti', 'Bad Bunny & Jhay Cortez', release('Dákiti', '1'))] });
assert.deepEqual(await titleOf({ title: 'dakiti', artist: 'Bad Bunny', artists: ['Bad Bunny', 'Jhay Cortez'] }), { title: 'Dákiti', from: 'musicbrainz' });
assert.equal(await titleOf({ title: 'dakiti', artist: 'Bad Bunny', artists: ['Bad Bunny', 'Otro artista'] }), null);
console.log('13 comprobaciones de títulos correctas');
