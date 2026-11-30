// Busca local sem acento e sem diferença de caixa.
// Todos os termos da consulta precisam aparecer (E). Pontuação: 3 por ocorrência
// no título, 1 por ocorrência no texto, somada por termo.

// Mapeia cada caractere normalizado de volta à posição no texto original,
// para recortar o trecho sem perder a formatação do original.
// Colapsa espaços e tira acentos (NFD). Com `plural = true`, também iguala
// -ões/-oes ao singular -ão (objeções ~ objeção), palavra por palavra.
// Só a chave de busca usa `plural`; normalizar() nunca faz essa troca.
function fecharPalavra(palavra, saida, plural) {
  const n = palavra.length;
  if (plural && n >= 3 && palavra[n - 3].c === 'o' && palavra[n - 2].c === 'e' && palavra[n - 1].c === 's') {
    palavra.splice(n - 3, 3, { c: 'a', i: palavra[n - 3].i }, { c: 'o', i: palavra[n - 1].i });
  }
  for (const p of palavra) saida.push(p);
  palavra.length = 0;
}

function mapear(s, plural) {
  const pecas = [];
  const palavra = [];
  let off = 0;
  for (const ch of String(s)) {
    if (/\s/.test(ch)) {
      fecharPalavra(palavra, pecas, plural);
      if (!pecas.length || pecas[pecas.length - 1].c !== ' ') pecas.push({ c: ' ', i: off });
    } else {
      const pedaco = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      for (const c of pedaco) palavra.push({ c, i: off });
    }
    off += ch.length;
  }
  fecharPalavra(palavra, pecas, plural);
  return { norm: pecas.map((p) => p.c).join(''), idx: pecas.map((p) => p.i) };
}

// Forma canônica para exibição/comparação literal (ex.: dedupe): sem acento, minúsculas, espaços colapsados.
export function normalizar(s) {
  return mapear(s, false).norm.trim();
}

// Chave usada só pela busca: normalizar + plural -ões/-oes ~ -ão.
function chaveBusca(s) {
  return mapear(s, true).norm.trim();
}

function contar(texto, termo) {
  let n = 0;
  let pos = texto.indexOf(termo);
  while (pos !== -1) {
    n++;
    pos = texto.indexOf(termo, pos + termo.length);
  }
  return n;
}

export function criarIndice(docs) {
  return {
    docs: docs.map((d) => {
      const titulo = String(d.titulo ?? '');
      const texto = String(d.texto ?? '');
      return {
        id: d.id,
        tipo: d.tipo,
        titulo,
        texto,
        extra: d.extra,
        _titulo: chaveBusca(titulo),
        _texto: chaveBusca(texto),
      };
    }),
  };
}

// Até 120 caracteres do original em volta da 1ª ocorrência do termo.
function trechoEm(original, termo) {
  const { norm, idx } = mapear(original, true);
  const pos = norm.indexOf(termo);
  if (pos === -1) return original.slice(0, 120);
  const origem = idx[pos];
  const inicio = Math.max(0, origem - 40);
  return original.slice(inicio, inicio + 120);
}

export function buscar(indice, consulta, limite = 30) {
  const termos = chaveBusca(consulta).split(' ').filter(Boolean);
  if (termos.length === 0) return [];

  const resultados = [];
  for (const doc of indice.docs) {
    let pontos = 0;
    let todos = true;
    for (const termo of termos) {
      const noTitulo = contar(doc._titulo, termo);
      const noTexto = contar(doc._texto, termo);
      if (noTitulo + noTexto === 0) {
        todos = false;
        break;
      }
      pontos += 3 * noTitulo + noTexto;
    }
    if (!todos) continue;

    const primeiro = termos[0];
    const fonte = doc._texto.includes(primeiro) ? doc.texto : doc.titulo;
    resultados.push({
      id: doc.id,
      tipo: doc.tipo,
      titulo: doc.titulo,
      trecho: trechoEm(fonte, primeiro),
      pontos,
    });
  }

  // Array.prototype.sort é estável: empates mantêm a ordem de entrada.
  resultados.sort((a, b) => b.pontos - a.pontos);
  return resultados.slice(0, limite);
}

// Largura, em unidades de código, do caractere que começa em `i` (emoji ocupa 2).
const larguraEm = (texto, i) => (texto.codePointAt(i) > 0xffff ? 2 : 1);

// Divide o texto ORIGINAL em trechos marcados ou não, pelos mesmos critérios da busca
// (sem acento, sem caixa, -ões ~ -ão). Os trechos, juntos, formam o texto original.
export function partirDestaque(original, consulta) {
  const texto = String(original);
  const termos = chaveBusca(consulta).split(' ').filter(Boolean);
  const { norm, idx } = mapear(texto, true);

  const faixas = [];
  for (const termo of termos) {
    let pos = norm.indexOf(termo);
    while (pos !== -1) {
      const ultimo = pos + termo.length - 1;
      faixas.push([idx[pos], idx[ultimo] + larguraEm(texto, idx[ultimo])]);
      pos = norm.indexOf(termo, pos + termo.length);
    }
  }
  faixas.sort((a, b) => a[0] - b[0]);

  const unidas = [];
  for (const [ini, fim] of faixas) {
    const ultima = unidas[unidas.length - 1];
    if (ultima && ini < ultima[1]) ultima[1] = Math.max(ultima[1], fim);
    else unidas.push([ini, fim]);
  }

  const partes = [];
  let cursor = 0;
  for (const [ini, fim] of unidas) {
    if (ini > cursor) partes.push({ texto: texto.slice(cursor, ini), marca: false });
    partes.push({ texto: texto.slice(ini, fim), marca: true });
    cursor = fim;
  }
  if (cursor < texto.length || partes.length === 0) partes.push({ texto: texto.slice(cursor), marca: false });
  return partes;
}
