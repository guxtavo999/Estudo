import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inflateRawSync } from 'node:zlib';
import { montarZip, crc32, empacotarPasta, EXCLUIR_APP, EXCLUIR_PUBLIC } from '../../tools/empacotar.mjs';

// Lê um zip montado por montarZip pelo diretório central (independente da escrita).
function lerZip(buf) {
  const fim = buf.length - 22;
  assert.equal(buf.readUInt32LE(fim), 0x06054b50, 'EOCD ausente');
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const saida = {};
  const pastas = [];
  Object.defineProperty(saida, 'pastas', { value: pastas, enumerable: false });
  for (let i = 0; i < total; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50, 'entrada do diretório central inválida');
    const tamanho = buf.readUInt32LE(p + 20);
    const nomeLen = buf.readUInt16LE(p + 28);
    const offset = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + nomeLen);
    const local = offset;
    const nomeLocal = buf.readUInt16LE(local + 26);
    const inicio = local + 30 + nomeLocal;
    if (!nome.endsWith('/')) saida[nome] = inflateRawSync(buf.subarray(inicio, inicio + tamanho));
    else pastas.push(nome);
    p += 46 + nomeLen;
  }
  return saida;
}

function pastaComArquivos(arquivos) {
  const raiz = mkdtempSync(join(tmpdir(), 'empacotar-teste-'));
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    const abs = join(raiz, caminho);
    mkdirSync(join(abs, '..'), { recursive: true });
    writeFileSync(abs, conteudo);
  }
  return raiz;
}

test('crc32 bate com o valor conhecido de "123456789"', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('zip ida e volta preserva nomes e conteudo (UTF-8 incluso)', () => {
  const zip = montarZip([
    { nome: 'index.html', dados: Buffer.from('<h1>oi</h1>') },
    { nome: 'js/telas/inglês.js', dados: Buffer.from('export const x = 1;') },
  ]);
  const lido = lerZip(zip);
  assert.deepEqual(Object.keys(lido).sort(), ['index.html', 'js/telas/inglês.js']);
  assert.equal(lido['index.html'].toString(), '<h1>oi</h1>');
  assert.equal(lido['js/telas/inglês.js'].toString(), 'export const x = 1;');
});

test('zip traz entradas de pasta antes dos arquivos (extratores que não criam pastas)', () => {
  const lido = lerZip(montarZip([
    { nome: 'index.html', dados: Buffer.from('x') },
    { nome: 'js/telas/a.js', dados: Buffer.from('y') },
    { nome: 'api/index.php', dados: Buffer.from('z') },
  ]));
  assert.deepEqual(lido.pastas, ['api/', 'js/', 'js/telas/']);
});

test('empacotarPasta do app deixa de fora config.php, dados/ e sqlite', () => {
  const raiz = pastaComArquivos({
    'app/bootstrap.php': '<?php',
    'app/config.php': 'segredo',
    'app/dados/prints/a.jpg': 'x',
    'app/dados-dev.sqlite': 'x',
    'app/config.example.php': '<?php return [];',
  });
  const destino = join(raiz, 'app.zip');
  empacotarPasta({ origem: join(raiz, 'app'), destino, excluir: EXCLUIR_APP });
  const nomes = Object.keys(lerZip(readFileSync(destino))).sort();
  assert.deepEqual(nomes, ['bootstrap.php', 'config.example.php']);
  rmSync(raiz, { recursive: true, force: true });
});

test('empacotarPasta do public deixa de fora api/caminho.php', () => {
  const raiz = pastaComArquivos({
    'public/index.html': '<!doctype html>',
    'public/api/index.php': '<?php',
    'public/api/caminho.php': "<?php return '/x';",
    'public/.htaccess': 'Options -Indexes',
  });
  const destino = join(raiz, 'public.zip');
  empacotarPasta({ origem: join(raiz, 'public'), destino, excluir: EXCLUIR_PUBLIC });
  const nomes = Object.keys(lerZip(readFileSync(destino))).sort();
  assert.deepEqual(nomes, ['.htaccess', 'api/index.php', 'index.html']);
  rmSync(raiz, { recursive: true, force: true });
});
