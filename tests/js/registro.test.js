// Confere a ligação do service worker sem executar o app (app.js roda no navegador).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ler = (p) => readFileSync(fileURLToPath(new URL(`../../public/${p}`, import.meta.url)), 'utf8');

test('app.js registra ./sw.js com escopo relativo', () => {
  const app = ler('js/app.js');
  assert.match(app, /navigator\.serviceWorker\.register\('\.\/sw\.js', \{ scope: '\.\/' \}\)/);
  assert.match(app, /'serviceWorker' in navigator/);
});

test('sw.js não usa caminhos absolutos nem /api fixo na lista', () => {
  const sw = ler('sw.js');
  const bloco = /const ASSETS = \[([\s\S]*?)\];/.exec(sw)[1];
  for (const item of bloco.matchAll(/'([^']+)'/g)) {
    assert.ok(item[1].startsWith('./'), `caminho não relativo em ASSETS: ${item[1]}`);
  }
});

test('nome do cache de prints é o mesmo no sw.js e no conta.js', () => {
  const sw = ler('sw.js');
  const conta = ler('js/ui/conta.js');
  const nome = /const CACHE_PRINTS = '([^']+)'/.exec(sw)[1];
  assert.equal(/const CACHE_PRINTS = '([^']+)'/.exec(conta)[1], nome);
});
