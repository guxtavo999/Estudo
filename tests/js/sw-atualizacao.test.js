import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Se a versão nova assumir com o app aberto, a tela já carregada (CSS antigo) importa JS novo e aparece quebrada.
test('a versão nova espera o app fechar antes de assumir', async () => {
  const ouvintes = {};
  let assumiu = false;
  vm.runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), {
    self: { addEventListener: (nome, fn) => { ouvintes[nome] = fn; }, skipWaiting: () => { assumiu = true; } },
    caches: { open: async () => ({ addAll: async () => {} }) },
    Request: class {},
  });
  let instalacao;
  ouvintes.install({ waitUntil: (p) => { instalacao = p; } });
  await instalacao;
  assert.equal(assumiu, false);
});
