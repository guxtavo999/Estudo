import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderMarcacao, marcar, semMarcas } from '../../public/js/logica/marcacao.js';
import { montarDocumentos } from '../../public/js/logica/busca-docs.js';

test('cor vermelha e azul viram span com classe', () => {
  assert.equal(renderMarcacao('[vermelho]a[/vermelho] [azul]b[/azul]'), '<span class="cor-vermelho">a</span> <span class="cor-azul">b</span>');
});

test('==texto== vira grifo, com negrito dentro de cor', () => {
  assert.equal(renderMarcacao('==um dois=='), '<mark>um dois</mark>');
  assert.equal(renderMarcacao('[azul]**x**[/azul]'), '<span class="cor-azul"><strong>x</strong></span>');
});

test('comparação == de código não vira grifo', () => {
  for (const t of ['a == b && c == d', 'x === y || y === z', '`a==b==c`']) assert.ok(!renderMarcacao(t).includes('<mark>'), t);
});

test('HTML dentro da marcação continua escapado', () => {
  assert.equal(renderMarcacao('==<b>=='), '<mark>&lt;b&gt;</mark>');
});

const aplicar = (texto, trecho, tipo) => {
  const i = texto.indexOf(trecho);
  return marcar(texto, i, i + trecho.length, tipo);
};

test('marcar envolve a seleção e a mantém selecionada', () => {
  const r = aplicar('um dois três', 'dois', 'vermelho');
  assert.equal(r.texto, 'um [vermelho]dois[/vermelho] três');
  assert.equal(r.texto.slice(r.inicio, r.fim), 'dois');
});

test('marcar de novo remove; outra cor substitui', () => {
  assert.equal(aplicar('um ==dois==', 'dois', 'grifo').texto, 'um dois');
  assert.equal(aplicar('um ==dois==', '==dois==', 'grifo').texto, 'um dois');
  assert.equal(aplicar('[vermelho]x[/vermelho]', 'x', 'azul').texto, '[azul]x[/azul]');
});

test('seleção com espaço na ponta, várias linhas e lista', () => {
  assert.equal(aplicar('um dois três', 'dois ', 'grifo').texto, 'um ==dois== três');
  assert.equal(aplicar('- um\n\n  dois', '- um\n\n  dois', 'azul').texto, '- [azul]um[/azul]\n\n  [azul]dois[/azul]');
});

test('sem seleção, nada muda', () => {
  assert.equal(marcar('um', 1, 1, 'grifo').texto, 'um');
});

test('busca usa o texto sem marcadores', () => {
  assert.equal(semMarcas('[azul]padrão[/azul] ==próprio== a == b'), 'padrão próprio a == b');
  const docs = montarDocumentos({
    materias: [{ id: 'm' }], assuntos: [{ id: 'a', materia_id: 'm' }],
    notas: [{ id: 'n', assunto_id: 'a', texto: '==grifado==' }],
  });
  assert.equal(docs.find((d) => d.tipo === 'nota').texto, 'grifado');
});

test('leitura da nota preserva espaços e recuos', () => {
  const css = readFileSync(new URL('../../public/css/materia.css', import.meta.url), 'utf8');
  const i = css.indexOf('.nota-texto {');
  assert.match(css.slice(i, css.indexOf('}', i)), /white-space:\s*pre-wrap/);
});
