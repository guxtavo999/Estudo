// Gera dist/public.zip e dist/app.zip para subir pelo Gerenciador de Arquivos da Hostinger.
// Uso: node tools/empacotar.mjs
// Sem dependências: o zip é montado aqui com zlib (deflate) e CRC-32 próprio.
// Nunca entram: app/config.php (segredos), app/dados/ (dados do servidor), public/api/caminho.php (local do servidor).
import { readdirSync, statSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep, dirname } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABELA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Data e hora no formato MS-DOS usados pelo zip.
function dosDataHora(d = new Date()) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, data };
}

// entradas: [{ nome: 'pasta/arquivo.txt', dados: Buffer }]. Devolve o zip inteiro como Buffer.
// Pastas entram como entradas próprias ("css/", "js/telas/"): alguns extratores (ex.: o Gerenciador de
// Arquivos da Hostinger) não criam pastas intermediárias e achatam tudo na raiz sem elas.
export function comPastas(entradas) {
  const pastas = new Set();
  for (const { nome } of entradas) {
    const partes = nome.split('/');
    for (let i = 1; i < partes.length; i++) pastas.add(partes.slice(0, i).join('/') + '/');
  }
  return [...[...pastas].sort().map((nome) => ({ nome, pasta: true })), ...entradas];
}

export function montarZip(entradasArquivos) {
  const entradas = comPastas(entradasArquivos);
  const { hora, data } = dosDataHora();
  const partes = [];
  const central = [];
  let offset = 0;

  for (const { nome, dados = Buffer.alloc(0), pasta = false } of entradas) {
    const nomeBuf = Buffer.from(nome, 'utf8');
    const comprimido = pasta ? Buffer.alloc(0) : deflateRawSync(dados);
    const crc = pasta ? 0 : crc32(dados);
    const metodo = pasta ? 0 : 8;
    // Atributos Unix (pasta 755, arquivo 644) + bit de pasta do DOS.
    const atributos = pasta ? ((0o40755 << 16) | 0x10) >>> 0 : (0o100644 << 16) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // nomes em UTF-8
    local.writeUInt16LE(metodo, 8); // 8 = deflate, 0 = pasta
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(data, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeBuf.length, 26);
    local.writeUInt16LE(0, 28);
    partes.push(local, nomeBuf, comprimido);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE((3 << 8) | 20, 4); // criado em Unix: os atributos abaixo valem
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(metodo, 10);
    cd.writeUInt16LE(hora, 12);
    cd.writeUInt16LE(data, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comprimido.length, 20);
    cd.writeUInt32LE(dados.length, 24);
    cd.writeUInt16LE(nomeBuf.length, 28);
    cd.writeUInt32LE(atributos, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nomeBuf);

    offset += 30 + nomeBuf.length + comprimido.length;
  }

  const cdBuf = Buffer.concat(central);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(entradas.length, 8);
  fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(cdBuf.length, 12);
  fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...partes, cdBuf, fim]);
}

// Lista os arquivos de uma pasta (recursivo), com nomes relativos em formato POSIX.
export function listarArquivos(pasta, excluir = () => false, base = pasta) {
  const saida = [];
  for (const nome of readdirSync(pasta).sort()) {
    const abs = join(pasta, nome);
    const rel = relative(base, abs).split(sep).join('/');
    if (excluir(rel)) continue;
    if (statSync(abs).isDirectory()) {
      saida.push(...listarArquivos(abs, excluir, base));
    } else {
      saida.push({ nome: rel, abs });
    }
  }
  return saida;
}

export function empacotarPasta({ origem, destino, excluir }) {
  const arquivos = listarArquivos(origem, excluir).map(({ nome, abs }) => ({ nome, dados: readFileSync(abs) }));
  writeFileSync(destino, montarZip(arquivos));
  return arquivos.length;
}

export const EXCLUIR_APP = (rel) =>
  rel === 'config.php' || rel === 'dados' || rel.startsWith('dados/') || rel.endsWith('.sqlite');

export const EXCLUIR_PUBLIC = (rel) => rel === 'api/caminho.php';

// Execução direta: gera os dois zips em dist/.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = join(RAIZ, 'dist');
  mkdirSync(dist, { recursive: true });
  const nPublic = empacotarPasta({ origem: join(RAIZ, 'public'), destino: join(dist, 'public.zip'), excluir: EXCLUIR_PUBLIC });
  const nApp = empacotarPasta({ origem: join(RAIZ, 'app'), destino: join(dist, 'app.zip'), excluir: EXCLUIR_APP });
  console.log(`dist/public.zip: ${nPublic} arquivos`);
  console.log(`dist/app.zip: ${nApp} arquivos (sem config.php e sem dados/)`);
}
