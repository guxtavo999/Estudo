import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerEtiquetas, normalizarEtiqueta, novaOrdem, precisaConfirmar } from '../../public/js/telas/assunto.js';

test('lerEtiquetas aceita array JSON e ignora lixo', () => {
  assert.deepEqual(lerEtiquetas('["css","js"]'), ['css', 'js']);
  assert.deepEqual(lerEtiquetas('não é json'), []);
  assert.deepEqual(lerEtiquetas(undefined), []);
});

test('normalizarEtiqueta tira #, põe em minúsculas e troca espaço por hífen', () => {
  assert.equal(normalizarEtiqueta(' #Dev Club '), 'dev-club');
});

test('novaOrdem devolve só as notas que mudaram de posição', () => {
  const notas = [{ id: 'a', ordem: 0 }, { id: 'b', ordem: 1 }, { id: 'c', ordem: 2 }];
  assert.deepEqual(novaOrdem(notas, 2, 0), [
    { id: 'c', ordem: 0 },
    { id: 'a', ordem: 1 },
    { id: 'b', ordem: 2 },
  ]);
  assert.deepEqual(novaOrdem(notas, 0, 1), [
    { id: 'b', ordem: 0 },
    { id: 'a', ordem: 1 },
  ]);
});

test('precisaConfirmar: nota vazia ou só com espaços some direto; com texto pede confirmação', () => {
  assert.equal(precisaConfirmar(''), false);
  assert.equal(precisaConfirmar('   \n '), false);
  assert.equal(precisaConfirmar(null), false);
  assert.equal(precisaConfirmar(undefined), false);
  assert.equal(precisaConfirmar('oi'), true);
});
