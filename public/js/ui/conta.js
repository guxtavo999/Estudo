// Menu da conta: Sair e Sair de todos os aparelhos (com confirmação).
// Começa fechado. Abre e fecha no clique; fecha com Esc e com clique fora. Um único listener global.
import { chamar, SemSessao } from '../dados/api.js';
import * as db from '../dados/db.js';
import { el } from './dom.js';
import { aviso } from './aviso.js';

const abertos = new Set(); // { raiz, menu, botao } dos menus visíveis
let ligado = false;

function fechar(item) {
  item.menu.hidden = true;
  item.botao.setAttribute('aria-expanded', 'false');
  abertos.delete(item);
}

function ligarGlobais() {
  if (ligado) return;
  ligado = true;
  document.addEventListener('click', (e) => {
    for (const item of [...abertos]) {
      if (!item.raiz.isConnected) abertos.delete(item);
      else if (!item.raiz.contains(e.target)) fechar(item);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const item of [...abertos]) fechar(item);
  });
}

async function sair(caminho) {
  try {
    await chamar(caminho, { metodo: 'POST' });
  } catch (e) {
    if (!(e instanceof SemSessao)) {
      aviso(e.message, 'erro');
      return;
    }
  }
  await db.meta('sessao', false).catch(() => {});
  // Pedir login: a casca mostra a tela de entrada.
  window.dispatchEvent(new Event('estudos:precisa-login'));
}

export function menuConta({ classe = '' } = {}) {
  ligarGlobais();
  const botao = el('button', {
    classe: 'conta-abrir',
    type: 'button',
    'aria-haspopup': 'true',
    'aria-expanded': 'false',
    texto: 'Conta ⌄',
  });
  const menu = el('div', { classe: 'conta-menu', hidden: true });
  const raiz = el('div', { classe: `conta ${classe}`.trim() }, [botao, menu]);
  const item = { raiz, menu, botao };

  botao.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu.hidden) {
      for (const outro of [...abertos]) if (outro !== item) fechar(outro);
      menu.hidden = false;
      botao.setAttribute('aria-expanded', 'true');
      abertos.add(item);
    } else {
      fechar(item);
    }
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
  return raiz;
}
