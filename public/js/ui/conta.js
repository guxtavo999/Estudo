// Menu da conta: Sair e Sair de todos os aparelhos (com confirmação).
import { chamar, SemSessao } from '../dados/api.js';
import { el } from './dom.js';
import { aviso } from './aviso.js';

async function sair(caminho) {
  try {
    await chamar(caminho, { metodo: 'POST' });
  } catch (e) {
    if (!(e instanceof SemSessao)) {
      aviso(e.message, 'erro');
      return;
    }
  }
  // Pedir login: a casca mostra a tela de entrada.
  window.dispatchEvent(new Event('estudos:precisa-login'));
}

export function menuConta({ classe = '' } = {}) {
  const menu = el('div', { classe: 'conta-menu', hidden: true, id: undefined });
  const botao = el('button', {
    classe: 'conta-abrir',
    type: 'button',
    'aria-haspopup': 'true',
    'aria-expanded': 'false',
    texto: 'Conta ⌄',
  });
  const fechar = () => {
    menu.hidden = true;
    botao.setAttribute('aria-expanded', 'false');
  };
  botao.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    botao.setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !raiz.contains(e.target)) fechar();
  });
  menu.append(
    el('button', { type: 'button', texto: 'Sair', onclick: () => sair('./api/sair') }),
    el('button', {
      type: 'button',
      classe: 'perigo',
      texto: 'Sair de todos os aparelhos',
      onclick: () => {
        if (!window.confirm('Sair de todos os aparelhos? Você precisará entrar de novo em cada um.')) return;
        sair('./api/sair-todos');
      },
    }),
  );
  const raiz = el('div', { classe: `conta ${classe}`.trim() }, [botao, menu]);
  return raiz;
}
