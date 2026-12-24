import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ajustarAltura } from '../../public/js/telas/assunto.js';

test('o campo da nota fica com a altura do próprio texto', () => {
  const campo = { style: {}, scrollHeight: 312 };
  ajustarAltura(campo);
  assert.equal(campo.style.height, '312px');
});
