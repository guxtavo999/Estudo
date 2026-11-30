// Renderiza a marcação limitada do app em HTML seguro.
// Ordem obrigatória: escapar TUDO primeiro, depois aplicar só a sintaxe permitida
// sobre o texto já escapado. Nenhum HTML vindo da entrada chega à saída.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapar(s) {
  return s.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

// Um único passe com alternância evita que um padrão mexa no resultado de outro.
// A URL para em espaço e em qualquer entidade de aspas/ângulo, então não engole o fechamento.
const PADRAO_INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|(https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;|\s).)+)/g;

function inline(textoEscapado) {
  return textoEscapado.replace(PADRAO_INLINE, (todo, codigo, negrito, url) => {
    if (codigo !== undefined) return `<code>${codigo}</code>`;
    if (negrito !== undefined) return `<strong>${negrito}</strong>`;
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
