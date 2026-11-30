import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gravarSeMudou } from '../../public/js/telas/assunto.js';

test('apagar um caractere grava o texto novo (xy salvo, depois x)', async () => {
  const estado = { salvo: 'xy' };
  const gravados = [];
  const gravar = async (v) => gravados.push(v);
  assert.equal(await gravarSeMudou(estado, 'x', gravar), true);
  assert.deepEqual(gravados, ['x']);
  assert.equal(estado.salvo, 'x');
});

test('não grava quando o texto é igual ao último salvo', async () => {
  const estado = { salvo: 'x' };
  const gravados = [];
  assert.equal(await gravarSeMudou(estado, 'x', async (v) => gravados.push(v)), false);
  assert.deepEqual(gravados, []);
});

test('falha ao gravar mantém o último salvo para a próxima tentativa', async () => {
  const estado = { salvo: 'a' };
  await assert.rejects(gravarSeMudou(estado, 'ab', async () => { throw new Error('rede'); }));
  assert.equal(estado.salvo, 'a');
});
