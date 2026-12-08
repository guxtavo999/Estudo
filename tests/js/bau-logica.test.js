import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  contarPorTipo, filtrarItens, estadosDo, formatarDuracao, tituloExibido, dominioDo, idsParaAbrir,
} from '../../public/js/logica/bau-logica.js';

test('idsParaAbrir devolve só os ids novos que ainda existem', () => {
  const lista = [{ id: 'a', tipo: 'arquivo' }, { id: 'b', tipo: 'link' }, { id: 'c', tipo: 'arquivo' }];
  assert.deepEqual(idsParaAbrir(lista, new Set(['c', 'a', 'x'])), ['a', 'c']);
  assert.deepEqual(idsParaAbrir(lista, new Set()), []);
});

const itens = [
  { id: '1', tipo: 'link', criado_em: 1, url: 'https://www.mdn.dev/x' },
  { id: '2', tipo: 'video', criado_em: 3, url: 'https://youtu.be/a' },
  { id: '3', tipo: 'dica', criado_em: 2 },
  { id: '4', tipo: 'livro', criado_em: 4, titulo: 'Clean Code' },
  { id: '5', tipo: 'link', criado_em: 5 },
];

test('contarPorTipo soma tudo e cada tipo', () => {
  assert.deepEqual(contarPorTipo(itens), { tudo: 5, link: 2, video: 1, livro: 1, dica: 1, arquivo: 0 });
});

test('filtrarItens devolve os mais recentes primeiro e filtra por tipo', () => {
  assert.deepEqual(filtrarItens(itens, 'tudo').map((i) => i.id), ['5', '4', '2', '3', '1']);
  assert.deepEqual(filtrarItens(itens, 'link').map((i) => i.id), ['5', '1']);
});

test('estadosDo: vídeo e livro têm estados, dica e link não', () => {
  assert.deepEqual(estadosDo('video'), ['para ver', 'visto']);
  assert.deepEqual(estadosDo('livro'), ['quero ler', 'lendo', 'lido']);
  assert.deepEqual(estadosDo('dica'), []);
});

test('formatarDuracao: m:ss, h:mm:ss, e null para duração desconhecida', () => {
  assert.equal(formatarDuracao(95), '1:35');
  assert.equal(formatarDuracao(3700), '1:01:40');
  assert.equal(formatarDuracao(null), null);
  assert.equal(formatarDuracao(-1), null);
});

test('tituloExibido usa título, depois domínio, depois reserva', () => {
  assert.equal(tituloExibido({ titulo: 'MDN', url: 'https://www.mdn.dev' }), 'MDN');
  assert.equal(tituloExibido({ url: 'https://www.mdn.dev/x' }), 'mdn.dev');
  assert.equal(tituloExibido({}), 'Sem título');
});

test('dominioDo tira www e devolve null sem URL', () => {
  assert.equal(dominioDo({ url: 'https://www.mdn.dev/x' }), 'mdn.dev');
  assert.equal(dominioDo({}), null);
});

import {
  categoriaValida, contarPorCategoria, ordenarCategorias, nomeCategoriaRepetido, formatarBytes, rotuloTipo, FILTROS,
} from '../../public/js/logica/bau-logica.js';

const cats = [{ id: 'c1', nome: 'Leitura', ordem: 1 }, { id: 'c2', nome: 'Ferramentas', ordem: 0 }];
const comCat = [
  { id: 'a', tipo: 'link', criado_em: 1, categoria_id: 'c1' },
  { id: 'b', tipo: 'video', criado_em: 2, categoria_id: 'c1' },
  { id: 'c', tipo: 'link', criado_em: 3, categoria_id: 'sumiu' },
  { id: 'd', tipo: 'arquivo', criado_em: 4 },
];

test('categoriaValida: id de categoria viva, ou null para ausente/desconhecida', () => {
  assert.equal(categoriaValida(comCat[0], cats), 'c1');
  assert.equal(categoriaValida(comCat[2], cats), null);
  assert.equal(categoriaValida(comCat[3], cats), null);
});

test('contarPorCategoria: categoria apagada conta como sem categoria', () => {
  assert.deepEqual(contarPorCategoria(comCat, cats), { todas: 4, sem: 2, c1: 2, c2: 0 });
});

test('filtrarItens combina tipo e categoria', () => {
  assert.deepEqual(filtrarItens(comCat, 'link', 'c1', cats).map((i) => i.id), ['a']);
  assert.deepEqual(filtrarItens(comCat, 'tudo', 'sem', cats).map((i) => i.id), ['d', 'c']);
  assert.deepEqual(filtrarItens(comCat, 'arquivo', 'todas', cats).map((i) => i.id), ['d']);
});

test('ordenarCategorias por ordem e depois nome', () => {
  assert.deepEqual(ordenarCategorias(cats).map((c) => c.id), ['c2', 'c1']);
});

test('nomeCategoriaRepetido ignora espaços e maiúsculas, e a própria categoria', () => {
  assert.equal(nomeCategoriaRepetido(' leitura ', cats), true);
  assert.equal(nomeCategoriaRepetido('Leitura', cats, 'c1'), false);
  assert.equal(nomeCategoriaRepetido('Cursos', cats), false);
});

test('formatarBytes em KB e MB com vírgula', () => {
  assert.equal(formatarBytes(1258291), '1,2 MB');
  assert.equal(formatarBytes(348160), '340 KB');
  assert.equal(formatarBytes(500), '1 KB');
  assert.equal(formatarBytes(null), null);
});

test('tipo arquivo tem rótulo e filtro', () => {
  assert.equal(rotuloTipo('arquivo'), 'Arquivo');
  assert.ok(FILTROS.some((f) => f.chave === 'arquivo' && f.rotulo === 'Arquivos'));
});
