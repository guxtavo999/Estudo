// Renderiza a marcação limitada do app em HTML seguro.
// Ordem obrigatória: escapar TUDO primeiro, depois aplicar só a sintaxe permitida
// sobre o texto já escapado. Nenhum HTML vindo da entrada chega à saída.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapar(s) {
  return s.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

// Um único passe com alternância evita que um padrão mexa no resultado de outro.
// A URL para em espaço e em qualquer entidade de aspas/ângulo, então não engole o fechamento.
// O grifo não aceita espaço logo dentro dos "==", para "a == b" de código não virar grifo.
const PADRAO_INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|(https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;|\s).)+)|\[(vermelho|azul)\](.+?)\[\/\4\]|(?<!=)==(?![\s=])(.*?[^\s=])==(?!=)/g;

function inline(textoEscapado) {
  return textoEscapado.replace(PADRAO_INLINE, (todo, codigo, negrito, url, cor, colorido, grifado) => {
    if (codigo !== undefined) return `<code>${codigo}</code>`;
    if (negrito !== undefined) return `<strong>${inline(negrito)}</strong>`;
    if (cor !== undefined) return `<span class="cor-${cor}">${inline(colorido)}</span>`;
    if (grifado !== undefined) return `<mark>${inline(grifado)}</mark>`;
    // url já está escapado (href seguro); só http(s) chega aqui pela regex.
    return `<a href="${url}" target="_blank" rel="noopener">${url}</a>`;
  });
}

export function renderMarcacao(texto) {
  const linhas = escapar(String(texto ?? '')).split('\n');
  const grupos = [];
  for (const linha of linhas) {
    const item = /^- (.*)$/.exec(linha);
    const ultimo = grupos[grupos.length - 1];
    if (item) {
      if (ultimo && ultimo.lista) ultimo.itens.push(item[1]);
      else grupos.push({ lista: true, itens: [item[1]] });
    } else if (ultimo && !ultimo.lista) {
      ultimo.linhas.push(linha);
    } else {
      grupos.push({ lista: false, linhas: [linha] });
    }
  }
  return grupos
    .map((g) =>
      g.lista
        ? `<ul>${g.itens.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`
        : g.linhas.map(inline).join('<br>')
    )
    .join('');
}

const MARCAS = {
  vermelho: ['[vermelho]', '[/vermelho]'],
  azul: ['[azul]', '[/azul]'],
  grifo: ['==', '=='],
};
const RIVAL = { vermelho: 'azul', azul: 'vermelho' };

// Texto sem os marcadores de cor e grifo (para a busca).
export function semMarcas(texto) {
  return String(texto ?? '')
    .replace(/\[\/?(?:vermelho|azul)\]/g, '')
    .replace(/(?<!=)==(?![\s=])(.*?[^\s=])==(?!=)/g, '$1');
}

// Aplica (ou tira, se já houver) cor ou grifo no trecho selecionado do texto da nota.
// Cada linha é marcada separadamente, porque a leitura interpreta a marcação linha a linha.
export function marcar(texto, inicio, fim, tipo) {
  const [abre, fecha] = MARCAS[tipo];
  // Se a seleção está logo dentro de marcadores, eles entram nela.
  for (const [a, f] of [MARCAS[tipo], MARCAS[RIVAL[tipo]]].filter(Boolean)) {
    if (texto.slice(inicio - a.length, inicio) === a && texto.slice(fim, fim + f.length) === f) {
      inicio -= a.length;
      fim += f.length;
    }
  }
  const linhas = texto.slice(inicio, fim).split('\n').map((linha) => {
    let [, antes, meio, depois] = /^(\s*(?:- )?)(.*?)(\s*)$/.exec(linha);
    const tinha = meio.startsWith(abre) && meio.endsWith(fecha) && meio.length > abre.length + fecha.length;
    if (tinha) meio = meio.slice(abre.length, -fecha.length);
    else if (RIVAL[tipo]) meio = meio.replace(/\[\/?(?:vermelho|azul)\]/g, '');
    return { antes, meio, depois, tinha };
  });
  const comTexto = linhas.filter((l) => l.meio);
  if (inicio === fim || !comTexto.length) return { texto, inicio, fim };
  const tirar = comTexto.every((l) => l.tinha);
  const novo = linhas.map((l) => l.antes + (l.meio && !tirar ? abre + l.meio + fecha : l.meio) + l.depois).join('\n');
  // Numa linha só, a seleção fica no texto, sem os marcadores: dá para clicar em outro botão em seguida.
  const [ini, sobra] = linhas.length === 1
    ? [linhas[0].antes.length + (tirar ? 0 : abre.length), linhas[0].meio.length]
    : [0, novo.length];
  return { texto: texto.slice(0, inicio) + novo + texto.slice(fim), inicio: inicio + ini, fim: inicio + ini + sobra };
}
