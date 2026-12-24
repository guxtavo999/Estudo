import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordenarAssuntos, proximaOrdem } from '../../public/js/telas/materia.js';

test('ordenarAssuntos usa a ordem e desempata pela criação (sem ordem vale 0)', () => {
  const lista = [{ id: 'c', ordem: 1, criado_em: 1 }, { id: 'b', criado_em: 3 }, { id: 'a', ordem: 0, criado_em: 2 }];
  assert.deepEqual(ordenarAssuntos(lista).map((a) => a.id), ['a', 'b', 'c']);
});

test('proximaOrdem põe o assunto novo no fim', () => {
  assert.equal(proximaOrdem([]), 0);
  assert.equal(proximaOrdem([{ ordem: 0 }, { ordem: 4 }]), 5);
});
