import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  contarPorTipo, filtrarItens, estadosDo, formatarDuracao, tituloExibido, dominioDo,
} from '../../public/js/logica/bau-logica.js';

const itens = [
  { id: '1', tipo: 'link', criado_em: 1, url: 'https://www.mdn.dev/x' },
  { id: '2', tipo: 'video', criado_em: 3, url: 'https://youtu.be/a' },
  { id: '3', tipo: 'dica', criado_em: 2 },
  { id: '4', tipo: 'livro', criado_em: 4, titulo: 'Clean Code' },
  { id: '5', tipo: 'link', criado_em: 5 },
];

test('contarPorTipo soma tudo e cada tipo', () => {
  assert.deepEqual(contarPorTipo(itens), { tudo: 5, link: 2, video: 1, livro: 1, dica: 1 });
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
