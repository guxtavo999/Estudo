import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarDocumentos, buscarEtiqueta } from '../../public/js/logica/busca-docs.js';

const dados = {
  materias: [{ id: 'm1', nome: 'Vendas', apagado_em: null }, { id: 'm2', nome: 'Velha', apagado_em: 9 }],
  assuntos: [
    { id: 'a1', materia_id: 'm1', titulo: 'Script', etiquetas: '["preco"]', apagado_em: null },
    { id: 'a2', materia_id: 'm2', titulo: 'Sumido pai', etiquetas: '[]', apagado_em: null },
    { id: 'a3', materia_id: 'm1', titulo: 'Apagado', etiquetas: '[]', apagado_em: 5 },
  ],
  notas: [
    { id: 'n1', assunto_id: 'a1', texto: 'nota viva', ordem: 0, apagado_em: null },
    { id: 'n2', assunto_id: 'a1', texto: 'nota apagada', ordem: 1, apagado_em: 3 },
    { id: 'n3', assunto_id: 'a2', texto: 'pai da matéria apagada', ordem: 0, apagado_em: null },
    { id: 'n4', assunto_id: 'a3', texto: 'pai apagado', ordem: 0, apagado_em: null },
  ],
  prints: [
    { id: 'p1', assunto_id: 'a1', texto_extraido: 'a objeção', ordem: 0, apagado_em: null },
    { id: 'p2', assunto_id: 'a1', texto_extraido: 'print apagado', ordem: 1, apagado_em: 4 },
    { id: 'p3', assunto_id: 'a2', texto_extraido: 'print de pai sumido', ordem: 0, apagado_em: null },
  ],
  bau_itens: [
    { id: 'b1', titulo: 'Livro X', nota: 'dica', autor: 'Fulano', url: 'https://www.exemplo.com/x', apagado_em: null },
    { id: 'b2', titulo: null, nota: 'apagada', autor: null, url: null, apagado_em: 2 },
  ],
};

test('montarDocumentos indexa notas, prints, assuntos e Baú vivos', () => {
  const ids = montarDocumentos(dados).map((d) => `${d.tipo}:${d.id}`).sort();
  assert.deepEqual(ids, ['assunto:a1', 'bau:b1', 'nota:n1', 'print:p1']);
});

test('nota herda o título do assunto e o print leva "Print N de M em <assunto>"', () => {
  const docs = montarDocumentos(dados);
  assert.equal(docs.find((d) => d.id === 'n1').titulo, 'Script');
  assert.equal(docs.find((d) => d.id === 'p1').titulo, 'Print 1 de 1 em Script');
  assert.equal(docs.find((d) => d.id === 'p1').texto, 'a objeção');
});

test('assunto indexa etiquetas no texto e Baú junta nota, autor e domínio', () => {
  const docs = montarDocumentos(dados);
  assert.equal(docs.find((d) => d.id === 'a1').texto, 'preco');
  const bau = docs.find((d) => d.id === 'b1');
  assert.equal(bau.titulo, 'Livro X');
  assert.match(bau.texto, /dica/);
  assert.match(bau.texto, /Fulano/);
  assert.match(bau.texto, /exemplo\.com/);
});

test('buscarEtiqueta filtra assuntos pela etiqueta normalizada', () => {
  const r = buscarEtiqueta(dados.assuntos.filter((a) => a.apagado_em == null), '#Preco');
  assert.deepEqual(r.map((x) => x.id), ['a1']);
  assert.deepEqual(buscarEtiqueta(dados.assuntos, '#nada'), []);
});
