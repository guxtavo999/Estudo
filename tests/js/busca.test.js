import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar, criarIndice, buscar } from '../../public/js/logica/busca.js';

const docs = [
  { id: '1', tipo: 'nota', titulo: 'Objeções de preço', texto: '' },
  { id: '2', tipo: 'print', titulo: 'Print 3', texto: 'a objeção de preço é falta de valor' },
];

test('normalizar tira acentos, põe minúsculas e colapsa espaços', () => {
  assert.equal(normalizar('  OBJEÇÃO   de  Preço '), 'objecao de preco');
});

test('normalizar não muda palavras em -ões/-oes (só acento, caixa e espaço)', () => {
  assert.equal(normalizar('Objeções e Ações'), 'objecoes e acoes');
  assert.equal(normalizar('opções'), 'opcoes');
});

test('busca acha singular e plural em -ão/-ões nos dois sentidos', () => {
  const idx = criarIndice([{ id: 'p', tipo: 'nota', titulo: 'Opções de compra', texto: '' }]);
  assert.deepEqual(buscar(idx, 'opcao').map((r) => r.id), ['p']);
  assert.deepEqual(buscar(idx, 'opcoes').map((r) => r.id), ['p']);
});

test('busca sem acento acha termos com acento e vice-versa', () => {
  const ids = buscar(criarIndice(docs), 'objecao preco').map((r) => r.id);
  assert.deepEqual(ids, ['1', '2']);
});

test('busca com acento em maiúsculas também acha', () => {
  const ids = buscar(criarIndice(docs), 'OBJEÇÃO preço').map((r) => r.id);
  assert.deepEqual(ids, ['1', '2']);
});

test('termo inexistente exige todos os termos (E) e devolve vazio', () => {
  assert.deepEqual(buscar(criarIndice(docs), 'OBJEÇÃO inexistente'), []);
});

test('consulta vazia devolve vazio', () => {
  assert.deepEqual(buscar(criarIndice(docs), '   '), []);
});

test('título vale 3x: doc com termo no título sobe antes', () => {
  const r = buscar(criarIndice(docs), 'objecao preco');
  assert.equal(r[0].id, '1');
  assert.equal(r[0].pontos, 6);
  assert.equal(r[1].pontos, 2);
});

test('empate de pontos mantém a ordem de entrada', () => {
  const d = [
    { id: 'a', tipo: 'nota', titulo: 'x', texto: 'alvo' },
    { id: 'b', tipo: 'nota', titulo: 'y', texto: 'alvo' },
    { id: 'c', tipo: 'nota', titulo: 'z', texto: 'alvo' },
  ];
  assert.deepEqual(buscar(criarIndice(d), 'alvo').map((r) => r.id), ['a', 'b', 'c']);
});

test('limite corta o resultado', () => {
  const d = Array.from({ length: 40 }, (_, i) => ({ id: String(i), tipo: 'nota', titulo: 't', texto: 'alvo' }));
  assert.equal(buscar(criarIndice(d), 'alvo').length, 30);
  assert.equal(buscar(criarIndice(d), 'alvo', 5).length, 5);
});

test('trecho vem do texto em volta da 1a ocorrência, até 120 caracteres', () => {
  const texto = 'x'.repeat(200) + ' a objeção de preço ' + 'y'.repeat(200);
  const [r] = buscar(criarIndice([{ id: 'p', tipo: 'print', titulo: 'T', texto }]), 'objecao');
  assert.ok(r.trecho.length <= 120);
  assert.ok(r.trecho.includes('objeção'));
});

test('trecho cai no título quando o termo só está lá', () => {
  const [r] = buscar(criarIndice([{ id: 'n', tipo: 'nota', titulo: 'Objeções', texto: 'nada' }]), 'objecao');
  assert.equal(r.trecho, 'Objeções');
});

test('devolve tipo, titulo e id de cada resultado', () => {
  const [r] = buscar(criarIndice(docs), 'falta');
  assert.equal(r.id, '2');
  assert.equal(r.tipo, 'print');
  assert.equal(r.titulo, 'Print 3');
});
