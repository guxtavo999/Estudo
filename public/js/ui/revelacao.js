// Cards recém-gerados aparecendo um a um. A animação é só CSS (classe carta-nova); com
// prefers-reduced-motion ela é desligada no CSS e a lista aparece de uma vez.
import { el } from './dom.js';
import { conteudoDaCarta } from '../logica/revisao.js';

export function revelarCartas(cards) {
  return el('ol', { classe: 'cartas-novas', 'aria-label': 'Cards gerados' }, cards.map((c, i) => {
    const dados = conteudoDaCarta(c);
    const frente = dados.tipo === 'questao' ? dados.enunciado : dados.frente;
    return el('li', { classe: 'carta-nova', estilo: `animation-delay:${i * 120}ms` }, [
      el('span', { classe: 'carta-nova-tipo', texto: dados.tipo === 'questao' ? 'Questão' : 'Flashcard' }),
      el('span', { texto: frente }),
    ]);
  }));
}
