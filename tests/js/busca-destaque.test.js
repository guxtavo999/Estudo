import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partirDestaque } from '../../public/js/logica/busca.js';

test('destaque acha singular e plural e marca o original com acento', () => {
  assert.deepEqual(partirDestaque('Objeções de preço', 'objecao preco'), [
    { texto: 'Objeções', marca: true },
    { texto: ' de ', marca: false },
    { texto: 'preço', marca: true },
  ]);
});

test('destaque marca todas as ocorrências, sem caixa', () => {
  assert.deepEqual(partirDestaque('PREÇO e preço', 'preco'), [
    { texto: 'PREÇO', marca: true },
    { texto: ' e ', marca: false },
    { texto: 'preço', marca: true },
  ]);
});

test('destaque sem termo ou sem ocorrência devolve o texto inteiro sem marca', () => {
  assert.deepEqual(partirDestaque('abc', '   '), [{ texto: 'abc', marca: false }]);
  assert.deepEqual(partirDestaque('abc', 'zzz'), [{ texto: 'abc', marca: false }]);
});

test('destaque junta termos que se sobrepõem numa só marca', () => {
  assert.deepEqual(partirDestaque('objeção', 'objecao obj'), [{ texto: 'objeção', marca: true }]);
});

test('destaque devolve partes que, juntas, formam o texto original', () => {
  const original = 'Como contornar objeções de preço, e objeção nova';
  const partes = partirDestaque(original, 'objecao PRECO');
  assert.equal(partes.map((p) => p.texto).join(''), original);
});
