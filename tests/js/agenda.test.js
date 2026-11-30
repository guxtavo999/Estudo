import { test } from 'node:test';
import assert from 'node:assert/strict';
import { responder, previsao } from '../../public/js/logica/agenda.js';

const hoje = new Date(2026, 10, 30, 15, 30); // 30/11/2026 15:30 local

test('card novo: acertei 7, dificil 3, errei 1', () => {
  const novo = { intervalo_dias: 0, repeticoes: 0 };
  assert.equal(responder(novo, 'acertei', hoje).intervalo_dias, 7);
  assert.equal(responder(novo, 'dificil', hoje).intervalo_dias, 3);
  assert.equal(responder(novo, 'errei', hoje).intervalo_dias, 1);
});

test('card em revisão: acertei multiplica por 2.5 (7 -> 18, arredonda 17.5)', () => {
  const r = responder({ intervalo_dias: 7, repeticoes: 1 }, 'acertei', hoje);
  assert.equal(r.intervalo_dias, 18);
  assert.equal(r.repeticoes, 2);
});

test('card em revisão: dificil multiplica por 1.2 (7 -> 8)', () => {
  const r = responder({ intervalo_dias: 7, repeticoes: 1 }, 'dificil', hoje);
  assert.equal(r.intervalo_dias, 8);
  assert.equal(r.repeticoes, 2);
});

test('dificil em revisão nunca fica igual ao intervalo (intervalo + 1 mínimo)', () => {
  // round(1*1.2)=1 -> max(1, 2) = 2
  assert.equal(responder({ intervalo_dias: 1, repeticoes: 1 }, 'dificil', hoje).intervalo_dias, 2);
  // round(2*1.2)=2 -> max(2, 3) = 3
  assert.equal(responder({ intervalo_dias: 2, repeticoes: 1 }, 'dificil', hoje).intervalo_dias, 3);
  assert.equal(previsao({ intervalo_dias: 1, repeticoes: 1 }).dificil, 'em 2 dias');
  assert.equal(previsao({ intervalo_dias: 2, repeticoes: 1 }).dificil, 'em 3 dias');
});

test('errei zera repeticoes e volta a 1 dia', () => {
  const r = responder({ intervalo_dias: 7, repeticoes: 1 }, 'errei', hoje);
  assert.equal(r.intervalo_dias, 1);
  assert.equal(r.repeticoes, 0);
});

test('proxima_em é meia-noite local de hoje + intervalo', () => {
  const r = responder({ intervalo_dias: 0, repeticoes: 0 }, 'acertei', hoje);
  assert.equal(r.proxima_em, new Date(2026, 10, 30 + 7).getTime());
  const r2 = responder({ intervalo_dias: 0, repeticoes: 0 }, 'errei', hoje);
  assert.equal(r2.proxima_em, new Date(2026, 10, 30 + 1).getTime());
});

test('previsao do card novo', () => {
  assert.deepEqual(previsao({ intervalo_dias: 0, repeticoes: 0 }), {
    errei: 'volta amanhã',
    dificil: 'em 3 dias',
    acertei: 'em 1 semana',
  });
});

test('previsao formata semanas, mês e dias', () => {
  // dificil = round(d*1.2), acertei = round(d*2.5) para card em revisão
  // dificil de 12 = 14 -> 2 semanas
  assert.equal(previsao({ intervalo_dias: 12, repeticoes: 1 }).dificil, 'em 2 semanas');
  // acertei de 12 = 30 -> 1 mês
  assert.equal(previsao({ intervalo_dias: 12, repeticoes: 1 }).acertei, 'em 1 mês');
  // acertei de 7 = 18 -> dias (não é múltiplo de 7)
  assert.equal(previsao({ intervalo_dias: 7, repeticoes: 1 }).acertei, 'em 18 dias');
  // acertei de 17 = 42.5 -> 43 (não múltiplo de 7 -> dias)
  assert.equal(previsao({ intervalo_dias: 17, repeticoes: 1 }).acertei, 'em 43 dias');
});
