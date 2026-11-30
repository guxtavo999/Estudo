// Pilha de prints: fotos inclinadas com borda branca, contador e leque ao clicar.
// prints: [{ id, src, pendente? }]. aoAbrir(indice) é chamado ao abrir uma foto.
import { el, plural } from './dom.js';

const MAX_VISIVEIS = 4;

export function montarPilha(alvo, prints, { aoAbrir } = {}) {
  const pilha = el('div', { classe: 'pilha', 'aria-label': plural(prints.length, 'print', 'prints') });
  const fotos = prints.slice(0, MAX_VISIVEIS).map((p, i) => {
    const foto = el('button', {
      classe: 'shot',
      type: 'button',
      'aria-label': `Abrir print ${i + 1}`,
      onclick: (e) => {
        e.stopPropagation();
        if (pilha.classList.contains('aberto')) aoAbrir?.(i);
        else alternar();
      },
    }, [el('img', { src: p.src, alt: '', loading: 'lazy' })]);
    if (p.pendente) foto.append(el('span', { classe: 'enviando', texto: 'enviando' }));
    return foto;
  });

  const alternar = () => pilha.classList.toggle('aberto');
  pilha.append(
    ...fotos,
    el('span', { classe: 'contador', texto: plural(prints.length, 'print', 'prints') }),
    el('span', { classe: 'dica', texto: prints.length ? 'Clique para espalhar' : 'Nenhum print ainda' }),
  );
  pilha.addEventListener('click', (e) => {
    if (e.target === pilha || e.target.closest('.contador,.dica')) alternar();
  });
  alvo.replaceChildren(pilha);
  return () => pilha.remove();
}
