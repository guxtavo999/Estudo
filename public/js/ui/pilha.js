// Prints: fotos inclinadas com borda branca, empilhadas (com contador) ou todas espalhadas.
// prints: [{ id, src, pendente? }]. aoAbrir(indice) é chamado ao abrir uma foto.
import { el, plural } from './dom.js';

const MAX_VISIVEIS = 4;

// aberta: mostra todas e cada foto abre a própria. Fechada: qualquer clique começa pela primeira.
export function montarPilha(alvo, prints, { aoAbrir, aberta = false } = {}) {
  if (!prints.length) {
    alvo.replaceChildren();
    return () => {};
  }
  const pilha = el('div', { classe: aberta ? 'pilha aberto' : 'pilha', 'aria-label': plural(prints.length, 'print', 'prints') });
  const fotos = (aberta ? prints : prints.slice(0, MAX_VISIVEIS)).map((p, i) => {
    const foto = el('button', {
      classe: 'shot',
      type: 'button',
      'aria-label': `Abrir print ${i + 1}`,
      onclick: (e) => {
        e.stopPropagation();
        aoAbrir?.(aberta ? i : 0);
      },
    }, [el('img', { src: p.src, alt: '', loading: 'lazy' })]);
    if (p.pendente) foto.append(el('span', { classe: 'enviando', texto: 'enviando' }));
    return foto;
  });

  pilha.append(...fotos);
  if (!aberta) {
    pilha.append(
      el('span', { classe: 'contador', texto: plural(prints.length, 'print', 'prints') }),
      el('span', { classe: 'dica', texto: 'Clique para ver' }),
    );
    pilha.addEventListener('click', () => aoAbrir?.(0));
  }
  alvo.replaceChildren(pilha);
  return () => pilha.remove();
}
