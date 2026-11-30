import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectarTipo } from '../../public/js/logica/bau-detectar.js';

test('youtu.be vira vídeo com videoId', () => {
  const r = detectarTipo('https://youtu.be/abc123');
  assert.equal(r.tipo, 'video');
  assert.equal(r.videoId, 'abc123');
  assert.equal(r.url, 'https://youtu.be/abc123');
});

test('youtube.com/watch?v= vira vídeo', () => {
  const r = detectarTipo('veja https://www.youtube.com/watch?v=XyZ_9&t=10s agora');
  assert.equal(r.tipo, 'video');
  assert.equal(r.videoId, 'XyZ_9');
});

test('youtube.com/shorts/ vira vídeo', () => {
  const r = detectarTipo('https://youtube.com/shorts/short42');
  assert.equal(r.tipo, 'video');
  assert.equal(r.videoId, 'short42');
});

test('outra URL vira link', () => {
  const r = detectarTipo('https://exemplo.com/artigo.');
  assert.equal(r.tipo, 'link');
  assert.equal(r.url, 'https://exemplo.com/artigo');
  assert.equal(r.videoId, undefined);
});

test('youtube sem id (ex.: /watch sem v) cai em link', () => {
  assert.equal(detectarTipo('https://youtube.com/watch').tipo, 'link');
});

test('texto sem URL é dica', () => {
  assert.deepEqual(detectarTipo('Nunca mandar preço no primeiro contato'), { tipo: 'dica' });
});
