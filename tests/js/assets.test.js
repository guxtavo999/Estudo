// Garante que o cache offline do sw.js (lista ASSETS) acompanha os arquivos do app.
// Não importa sw.js (ele usa `self`): a lista é lida do texto do arquivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLICO = fileURLToPath(new URL('../../public/', import.meta.url));

function arquivosEm(pasta) {
  const saida = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) saida.push(...arquivosEm(caminho));
    else saida.push(caminho);
  }
  return saida;
}

// Caminho relativo a public/, sempre com barra normal (Windows usa barra invertida).
const deP = (caminho) => relative(PUBLICO, caminho).split(sep).join('/');

function lerAssets() {
  const texto = readFileSync(join(PUBLICO, 'sw.js'), 'utf8');
  const bloco = /const ASSETS = \[([\s\S]*?)\];/.exec(texto);
  assert.ok(bloco, 'sw.js precisa declarar const ASSETS = [...]');
  return [...bloco[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

// './js/app.js' -> 'js/app.js'; './' -> '' (a pasta public).
const semPrefixo = (item) => item.replace(/^\.\//, '');

test('todo arquivo de js/ e css/ está em ASSETS', () => {
  const emCache = new Set(lerAssets().map(semPrefixo));
  const arquivos = [
    ...arquivosEm(join(PUBLICO, 'js')),
    ...arquivosEm(join(PUBLICO, 'css')),
  ].map(deP);
  const faltando = arquivos.filter((a) => !emCache.has(a));
  assert.deepEqual(faltando, [], 'arquivos fora de ASSETS no sw.js');
});

test('todo item de ASSETS existe no disco', () => {
  const inexistentes = lerAssets().filter((item) => {
    const alvo = semPrefixo(item);
    if (alvo === '' || alvo.endsWith('/')) return !existsSync(join(PUBLICO, alvo || '.'));
    return !existsSync(join(PUBLICO, alvo));
  });
  assert.deepEqual(inexistentes, [], 'itens de ASSETS sem arquivo');
});
