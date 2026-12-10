import { test } from 'node:test';
import assert from 'node:assert/strict';
import { precisaRepuxar } from '../../public/js/dados/db.js';

// Versões 1 e 2 descartavam entidades que não conheciam (bau_categorias, anexos) mas avançavam o rev:
// quem sobe para a versão 3 precisa puxar tudo de novo para receber o que ficou para trás.
test('precisaRepuxar: bancos das versões 1 e 2 puxam tudo de novo ao subir', () => {
  assert.equal(precisaRepuxar(1), true);
  assert.equal(precisaRepuxar(2), true);
});

test('precisaRepuxar: instalação nova (0) e banco já na versão 3 não zeram o rev', () => {
  assert.equal(precisaRepuxar(0), false);
  assert.equal(precisaRepuxar(3), false);
});
