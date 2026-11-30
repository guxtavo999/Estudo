// Pilha de prints: fotos inclinadas com borda branca, contador e leque ao clicar.
// prints: [{ id, src, pendente? }]. aoAbrir(indice) é chamado ao abrir uma foto.
import { el, plural } from './dom.js';

const MAX_VISIVEIS = 4;

// espalhar=false: clicar abre direto (aoAbrir(0) ou a foto clicada), sem leque.
export function montarPilha(alvo, prints, { aoAbrir, espalhar = true } = {}) {
  if (!prints.length) {
    alvo.replaceChildren();
    return () => {};
  }
  const pilha = el('div', { classe: 'pilha', 'aria-label': plural(prints.length, 'print', 'prints') });
  const fotos = prints.slice(0, MAX_VISIVEIS).map((p, i) => {
    const foto = el('button', {
      classe: 'shot',
      type: 'button',
      'aria-label': `Abrir print ${i + 1}`,
      onclick: (e) => {
        e.stopPropagation();
        if (!espalhar || pilha.classList.contains('aberto')) aoAbrir?.(i);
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
    if (!espalhar) {
      aoAbrir?.(0);
      return;
    }
    if (e.target === pilha || e.target.closest('.contador,.dica')) alternar();
  });
  alvo.replaceChildren(pilha);
  return () => pilha.remove();
}
