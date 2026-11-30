// Busca local sem acento e sem diferença de caixa.
// Todos os termos da consulta precisam aparecer (E). Pontuação: 3 por ocorrência
// no título, 1 por ocorrência no texto, somada por termo.

// Mapeia cada caractere normalizado de volta à posição no texto original,
// para recortar o trecho sem perder a formatação do original.
// Colapsa espaços, tira acentos (NFD) e iguala plural -ões/-oes ao singular -ão
// (objeções ~ objeção), palavra por palavra.
function fecharPalavra(palavra, saida) {
  const n = palavra.length;
  if (n >= 3 && palavra[n - 3].c === 'o' && palavra[n - 2].c === 'e' && palavra[n - 1].c === 's') {
    palavra.splice(n - 3, 3, { c: 'a', i: palavra[n - 3].i }, { c: 'o', i: palavra[n - 1].i });
  }
  for (const p of palavra) saida.push(p);
  palavra.length = 0;
}

function mapear(s) {
  const pecas = [];
  const palavra = [];
  let off = 0;
  for (const ch of String(s)) {
    if (/\s/.test(ch)) {
      fecharPalavra(palavra, pecas);
      if (!pecas.length || pecas[pecas.length - 1].c !== ' ') pecas.push({ c: ' ', i: off });
    } else {
      const pedaco = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      for (const c of pedaco) palavra.push({ c, i: off });
    }
    off += ch.length;
  }
  fecharPalavra(palavra, pecas);
  return { norm: pecas.map((p) => p.c).join(''), idx: pecas.map((p) => p.i) };
}

export function normalizar(s) {
  return mapear(s).norm.trim();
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
        _titulo: normalizar(titulo),
        _texto: normalizar(texto),
      };
    }),
  };
}

// Até 120 caracteres do original em volta da 1ª ocorrência do termo.
function trechoEm(original, termo) {
  const { norm, idx } = mapear(original);
  const pos = norm.indexOf(termo);
  if (pos === -1) return original.slice(0, 120);
  const origem = idx[pos];
  const inicio = Math.max(0, origem - 40);
  return original.slice(inicio, inicio + 120);
}

export function buscar(indice, consulta, limite = 30) {
  const termos = normalizar(consulta).split(' ').filter(Boolean);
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
