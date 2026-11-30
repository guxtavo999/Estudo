import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularSequencia } from '../../public/js/logica/sequencia.js';

const dias = (ini, fim) => {
  const out = [];
  for (let d = ini; d <= fim; d++) out.push(`2026-11-${String(d).padStart(2, '0')}`);
  return out;
};

test('sequência de 6 dias até ontem vale', () => {
  assert.equal(calcularSequencia(dias(24, 29), '2026-11-30').atual, 6);
});

test('lacuna no dia 27 quebra a sequência atual em 2', () => {
  const lista = dias(24, 29).filter((d) => d !== '2026-11-27');
  const r = calcularSequencia(lista, '2026-11-30');
  assert.equal(r.atual, 2);
  assert.equal(r.recorde, 3); // 24..26 tem 3 dias
});

test('recorde é a maior sequência da lista, mesmo que já tenha quebrado', () => {
  const r = calcularSequencia(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-10'], '2026-11-30');
  assert.equal(r.recorde, 3);
  assert.equal(r.atual, 0);
});

test('estudou hoje conta: último dia = hoje', () => {
  assert.equal(calcularSequencia(dias(28, 30), '2026-11-30').atual, 3);
});

test('último dia anterior a ontem zera a sequência atual', () => {
  assert.equal(calcularSequencia(dias(20, 26), '2026-11-30').atual, 0);
});

test('lista vazia', () => {
  assert.deepEqual(calcularSequencia([], '2026-11-30'), { atual: 0, recorde: 0 });
});

test('ignora ordem e duplicatas', () => {
  const r = calcularSequencia(['2026-11-29', '2026-11-28', '2026-11-28', '2026-11-30'], '2026-11-30');
  assert.equal(r.atual, 3);
  assert.equal(r.recorde, 3);
});

test('atravessa fim de mês', () => {
  const r = calcularSequencia(['2026-10-31', '2026-11-01'], '2026-11-02');
  assert.equal(r.atual, 2);
  assert.equal(r.recorde, 2);
});
