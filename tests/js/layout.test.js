// Regras de CSS que impedem a tela de passar da largura do celular.
// O teste no navegador (largura de main e do título em 320–430 px) foi feito com Playwright;
// aqui ficam travadas as regras que resolveram a causa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = (arquivo) => readFileSync(new URL(`../../public/css/${arquivo}`, import.meta.url), 'utf8');
// Regra com esse seletor: a primeira ou, com ultima = true, a última (a que vence na cascata).
const bloco = (texto, seletor, ultima = false) => {
  const i = ultima ? texto.lastIndexOf(`${seletor} {`) : texto.indexOf(`${seletor} {`);
  assert.ok(i >= 0, `regra ${seletor} não encontrada`);
  return texto.slice(i, texto.indexOf('}', i));
};

test('main#tela pode encolher na grade (min-width: 0)', () => {
  assert.match(bloco(css('telas.css'), 'main#tela'), /min-width:\s*0/);
});

test('main#tela é centralizado na área ao lado do trilho em telas largas', () => {
  assert.match(bloco(css('telas.css'), 'main#tela'), /margin:\s*0 auto/);
});

test('nome da matéria ocupa o espaço disponível, sem a largura fixa do input', () => {
  const regra = bloco(css('materia.css'), '.mat-nome');
  assert.match(regra, /flex:\s*1 1 0/);
  assert.match(regra, /width:\s*100%/);
});

test('no celular o título do assunto ganha a linha inteira', () => {
  const celular = css('materia.css').slice(css('materia.css').indexOf('@media (max-width: 760px)'));
  assert.match(bloco(celular, '.assunto-titulo', true), /flex-basis:\s*100%/);
});

test('na tela da matéria as notas do assunto viram uma prévia com rolagem', () => {
  const regra = bloco(css('materia.css'), '.bloco-notas');
  assert.match(regra, /max-height:\s*\d+px/);
  assert.match(regra, /overflow-y:\s*auto/);
  // .nota também é usada na tela do assunto, que mostra tudo.
  assert.doesNotMatch(bloco(css('materia.css'), '.nota'), /max-height/);
});

test('no visualizador, o texto extraído rola sozinho e não empurra o print para fora da tela', () => {
  const regra = bloco(css('materia.css'), '.vis-texto');
  assert.match(regra, /max-height:\s*\d+vh/);
  assert.match(regra, /overflow-y:\s*auto/);
});
