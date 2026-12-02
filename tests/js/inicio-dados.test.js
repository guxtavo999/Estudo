import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumoInicio, frenteDoCard, diaLocal } from '../../public/js/telas/inicio-dados.js';

const AGORA = new Date(2026, 10, 30, 15, 0).getTime();
const HOJE = new Date(2026, 10, 30, 23, 30); // tarde da noite: UTC já seria 1/12

const base = {
  materias: [{ id: 'm1', nome: 'Programação', cor: '#4fd1c5', ordem: 0 }],
  assuntos: [{ id: 'a1', materia_id: 'm1', titulo: 'CSS', atualizado_em: 5 }],
};

test('card com proxima_em NULL conta como para revisar e não está em dia', () => {
  const r = resumoInicio({ ...base, cards: [{ id: 'c1', assunto_id: 'a1', proxima_em: null }, { id: 'c2', assunto_id: 'a1', proxima_em: AGORA + 1000 }] }, AGORA, HOJE);
  assert.equal(r.vencidos, 1);
  assert.equal(r.porMateria[0].progresso, 50);
});

test('linhas apagadas não entram em nada', () => {
  const r = resumoInicio({ ...base, cards: [{ id: 'c1', assunto_id: 'a1', proxima_em: 0, apagado_em: 9 }] }, AGORA, HOJE);
  assert.equal(r.vencidos, 0);
  assert.equal(r.porMateria[0].revisar, 0);
});

test('card herda a matéria do assunto quando não tem materia_id', () => {
  const r = resumoInicio({ ...base, cards: [{ id: 'c1', assunto_id: 'a1', proxima_em: 0 }] }, AGORA, HOJE);
  assert.equal(r.porMateria[0].revisar, 1);
});

test('último assunto é o de maior atualizado_em', () => {
  const r = resumoInicio({
    ...base,
    assuntos: [
      { id: 'a1', materia_id: 'm1', titulo: 'Antigo', atualizado_em: 1 },
      { id: 'a2', materia_id: 'm1', titulo: 'Novo', atualizado_em: 9 },
    ],
  }, AGORA, HOJE);
  assert.equal(r.porMateria[0].ultimo, 'Novo');
});

test('dias usam o calendário local, não UTC', () => {
  assert.equal(diaLocal(HOJE), '2026-11-30');
  const r = resumoInicio({ atividade: [{ id: '2026-11-30' }] }, AGORA, HOJE);
  assert.equal(r.semana.at(-1).dia, '2026-11-30');
  assert.equal(r.semana.at(-1).ok, true);
  assert.equal(r.sequencia.atual, 1);
});

test('frente do card aceita JSON e texto puro', () => {
  assert.equal(frenteDoCard('{"frente":"oi"}'), 'oi');
  assert.equal(frenteDoCard('texto solto'), 'texto solto');
  assert.equal(frenteDoCard(null), '');
});

test('matéria leva o ícone escolhido, ou null quando não tem', () => {
  const r = resumoInicio({
    materias: [
      { id: 'm1', nome: 'Matemática', cor: '#4fd1c5', ordem: 0, icone: '🧮' },
      { id: 'm2', nome: 'Inglês', cor: '#ff6b8b', ordem: 1 },
    ],
  }, AGORA, HOJE);
  assert.equal(r.porMateria[0].icone, '🧮');
  assert.equal(r.porMateria[1].icone, null);
});
