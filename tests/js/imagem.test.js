import { test } from 'node:test';
import assert from 'node:assert/strict';
import { medidasReduzidas } from '../../public/js/logica/imagem.js';

test('reduz o lado maior para o máximo e mantém a proporção', () => {
  assert.deepEqual(medidasReduzidas(3200, 1800), { largura: 1600, altura: 900 });
});

test('não aumenta imagem menor que o máximo', () => {
  assert.deepEqual(medidasReduzidas(800, 600), { largura: 800, altura: 600 });
});

test('reduz quando a altura é o lado maior', () => {
  assert.deepEqual(medidasReduzidas(1000, 4000), { largura: 400, altura: 1600 });
});
