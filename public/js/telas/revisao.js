// Placeholder: a tarefa que implementa esta tela substitui este arquivo.
import { el } from '../ui/dom.js';

export const id = 'revisao';

export function montar(alvo) {
  alvo.replaceChildren(el('h1', { classe: 'titulo', texto: 'Revisar' }));
  return () => {};
}
