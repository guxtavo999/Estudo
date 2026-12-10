import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITE_BYTES, erroDoPdf, formatarTamanho } from '../../public/js/logica/anexos.js';

const pdf = (extra = {}) => ({ name: 'a.pdf', type: 'application/pdf', size: 1000, ...extra });

test('erroDoPdf aceita um PDF comum', () => {
  assert.equal(erroDoPdf(pdf()), null);
});

test('erroDoPdf aceita tipo vazio quando o nome termina em .pdf (qualquer caixa)', () => {
  assert.equal(erroDoPdf(pdf({ type: '', name: 'Livro.PDF' })), null);
});

test('erroDoPdf recusa imagem e tipo vazio sem extensão .pdf', () => {
  assert.equal(erroDoPdf(pdf({ type: 'image/png', name: 'a.png' })), 'Envie um arquivo PDF.');
  assert.equal(erroDoPdf(pdf({ type: '', name: 'anotacoes.txt' })), 'Envie um arquivo PDF.');
});

test('erroDoPdf aceita exatamente 10 MB e recusa 1 byte a mais', () => {
  assert.equal(erroDoPdf(pdf({ size: LIMITE_BYTES })), null);
  assert.equal(erroDoPdf(pdf({ size: LIMITE_BYTES + 1 })), 'O PDF passou de 10 MB.');
});

test('formatarTamanho usa KB inteiro abaixo de 1 MB e MB com vírgula acima', () => {
  assert.equal(formatarTamanho(0), '0 KB');
  assert.equal(formatarTamanho(49), '1 KB');
  assert.equal(formatarTamanho(850 * 1024), '850 KB');
  assert.equal(formatarTamanho(Math.round(2.3 * 1024 * 1024)), '2,3 MB');
  assert.equal(formatarTamanho(10 * 1024 * 1024), '10,0 MB');
});
