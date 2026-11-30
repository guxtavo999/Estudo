import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coagirCard,
  conteudoDaCarta,
  cartasDoBaralho,
  assuntosParaGerar,
} from '../../public/js/logica/revisao.js';

test('coagirCard transforma números vindos como texto (driver MySQL)', () => {
  const c = coagirCard({ id: 'a', intervalo_dias: '3', repeticoes: '0', proxima_em: '1000' });
  assert.equal(c.intervalo_dias, 3);
  assert.equal(c.repeticoes, 0);
  assert.equal(c.proxima_em, 1000);
});

test('coagirCard mantém proxima_em nulo (carta nova)', () => {
  assert.equal(coagirCard({ id: 'a', intervalo_dias: 0, repeticoes: 0, proxima_em: null }).proxima_em, null);
});

test('conteudoDaCarta lê flashcard e questão; JSON inválido vira carta vazia', () => {
  assert.deepEqual(conteudoDaCarta({ tipo: 'flashcard', conteudo: '{"frente":"F","verso":"V"}' }), { tipo: 'flashcard', frente: 'F', verso: 'V' });
  const q = conteudoDaCarta({ tipo: 'questao', conteudo: '{"enunciado":"E","alternativas":["a","b","c","d"],"correta":2,"explicacao":"X"}' });
  assert.equal(q.enunciado, 'E');
  assert.equal(q.correta, 2);
  assert.equal(conteudoDaCarta({ tipo: 'flashcard', conteudo: 'nada' }).frente, '');
});

const materias = [{ id: 'm1' }, { id: 'm2' }];
const assuntos = [{ id: 'a1', materia_id: 'm1' }, { id: 'a2', materia_id: 'm2' }];
const agora = 10000;

test('cartasDoBaralho pega vencidas e novas, novas primeiro, e ignora as que vencem depois', () => {
  const cards = [
    { id: 'x', assunto_id: 'a1', proxima_em: 9000 },
    { id: 'y', assunto_id: 'a1', proxima_em: null },
    { id: 'z', assunto_id: 'a1', proxima_em: 20000 },
    { id: 'w', assunto_id: 'a1', proxima_em: 5000 },
    { id: 'apagada', assunto_id: 'a1', proxima_em: 1, apagado_em: 5 },
  ];
  const fila = cartasDoBaralho(cards, { agora, assuntos });
  assert.deepEqual(fila.map((c) => c.id), ['y', 'w', 'x']);
});

test('cartasDoBaralho filtra por matéria e por assunto', () => {
  const cards = [
    { id: 'p', assunto_id: 'a1', proxima_em: null },
    { id: 'q', assunto_id: 'a2', proxima_em: null },
    { id: 'r', assunto_id: 'a2', materia_id: 'm1', proxima_em: null },
  ];
  assert.deepEqual(cartasDoBaralho(cards, { agora, assuntos, materiaId: 'm2' }).map((c) => c.id), ['q']);
  assert.deepEqual(cartasDoBaralho(cards, { agora, assuntos, assuntoId: 'a1' }).map((c) => c.id), ['p']);
});

test('cartasDoBaralho converte números antes de devolver a fila', () => {
  const fila = cartasDoBaralho([{ id: 'x', assunto_id: 'a1', proxima_em: '9000', repeticoes: '0', intervalo_dias: '0' }], { agora, assuntos });
  assert.equal(fila[0].repeticoes, 0);
  assert.equal(typeof fila[0].proxima_em, 'number');
});

test('assuntosParaGerar escolhe até 3 assuntos com menos cards, empate pelo mais antigo', () => {
  const ass = [
    { id: 'a', materia_id: 'm', criado_em: 1 },
    { id: 'b', materia_id: 'm', criado_em: 2 },
    { id: 'c', materia_id: 'm', criado_em: 3 },
    { id: 'd', materia_id: 'm', criado_em: 4 },
    { id: 'e', materia_id: 'outra', criado_em: 0 },
  ];
  const cards = [
    { assunto_id: 'a' }, { assunto_id: 'a' }, { assunto_id: 'a' },
    { assunto_id: 'b' },
    { assunto_id: 'e' },
  ];
  assert.deepEqual(assuntosParaGerar(ass, cards, 'm'), ['c', 'd', 'b']);
});
