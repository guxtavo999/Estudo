// Gerenciar matérias: caixa modal para criar, reordenar e editar nome, cor e ícone.
// Cada mudança é salva na hora (como o nome na tela da matéria). A tela Início redesenha pelo aoMudar.
import * as db from '../dados/db.js';
import { salvar } from '../dados/sync.js';
import { el, corSegura } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';

export const ID_BOTAO = 'btn-gerenciar-materias';

// Ícones oferecidos. Guardados como texto no campo materias.icone (NULL = sem ícone).
export const ICONES = ['📘', '💻', '🌎', '📊', '🧠', '✏️', '🎯', '🧮', '🔬', '🎨', '⚖️', '🗣️', '💼', '📈', '🩺', '🎵'];
// Cores iniciais para matérias novas, em rodízio.
const PALETA = ['#4fd1c5', '#f5a524', '#ff6b8b', '#a9acdc', '#7c9cff', '#9be564', '#ffd166', '#c084fc'];

const ordenadas = (lista) =>
  lista.filter((m) => m.apagado_em == null).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));

function seletorIcone(valor, rotulo, aoMudar) {
  const opcoes = valor && !ICONES.includes(valor) ? [valor, ...ICONES] : ICONES;
  return el('select', { classe: 'mat-icone', 'aria-label': rotulo, onchange: aoMudar }, [
    el('option', { value: '', texto: 'Sem ícone', selected: !valor }),
    ...opcoes.map((i) => el('option', { value: i, texto: i, selected: i === valor })),
  ]);
}

// Abre a caixa. `gatilho` recebe o foco de volta ao fechar (se ainda estiver na tela).
export function abrirGerenciador(gatilho) {
  if (document.querySelector('dialog.gerenciar-materias')) return;
  let lista = [];
  const corpo = el('div', { classe: 'gerenciar-corpo' }, [el('p', { classe: 'vazio', role: 'status', texto: 'Carregando matérias…' })]);
  const caixa = el('dialog', { classe: 'gerenciar-materias', 'aria-labelledby': 'gerenciar-titulo' }, [
    el('div', { classe: 'gerenciar-topo' }, [
      el('h2', { id: 'gerenciar-titulo', texto: 'Gerenciar matérias' }),
      el('button', { type: 'button', classe: 'btn-sec', texto: 'Fechar', onclick: () => caixa.close() }),
    ]),
    corpo,
  ]);
  document.body.append(caixa);
  caixa.addEventListener('close', () => {
    caixa.remove();
    (gatilho?.isConnected ? gatilho : document.getElementById(ID_BOTAO))?.focus();
  });

  async function salvarCampos(id, campos) {
    try {
      await salvar('materias', { id, ...campos });
    } catch {
      aviso('Não foi possível salvar esta mudança.', 'erro');
    }
  }

  // Troca de posição com a vizinha. Só grava a ordem das matérias que mudaram de índice.
  async function mover(i, delta) {
    const j = i + delta;
    if (j < 0 || j >= lista.length) return;
    const nova = [...lista];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    const movida = nova[j];
    const acao = delta < 0 ? 'up' : 'down';
    const outra = acao === 'up' ? 'down' : 'up';
    try {
      for (const [k, m] of nova.entries()) {
        if ((m.ordem ?? 0) !== k) await salvar('materias', { id: m.id, ordem: k });
      }
      await recarregar([
        `[data-foco="${movida.id}:${acao}"]:not([disabled])`,
        `[data-foco="${movida.id}:${outra}"]:not([disabled])`,
      ]);
    } catch {
      aviso('Não foi possível reordenar as matérias.', 'erro');
      await recarregar();
    }
  }

  function linhaMateria(m, i) {
    const setas = el('div', { classe: 'mat-setas' }, [
      el('button', {
        type: 'button', classe: 'btn-sec', 'data-foco': `${m.id}:up`, disabled: i === 0,
        'aria-label': `Subir ${m.nome}`, texto: '↑', onclick: () => mover(i, -1),
      }),
      el('button', {
        type: 'button', classe: 'btn-sec', 'data-foco': `${m.id}:down`, disabled: i === lista.length - 1,
        'aria-label': `Descer ${m.nome}`, texto: '↓', onclick: () => mover(i, 1),
      }),
    ]);

    const nome = el('input', { type: 'text', classe: 'mat-nome-linha', value: m.nome, maxlength: '120', 'aria-label': 'Nome da matéria' });
    nome.addEventListener('change', () => {
      const novo = nome.value.trim();
      if (!novo) { nome.value = m.nome; return; }
      m.nome = novo;
      salvarCampos(m.id, { nome: novo });
    });

    const icone = seletorIcone(m.icone, `Ícone de ${m.nome}`, (e) => {
      const valor = e.target.value || null;
      m.icone = valor;
      salvarCampos(m.id, { icone: valor });
    });

    const cor = el('input', { type: 'color', classe: 'mat-cor-linha', value: corSegura(m.cor), 'aria-label': `Cor de ${m.nome}` });
    cor.addEventListener('change', () => {
      m.cor = cor.value;
      salvarCampos(m.id, { cor: cor.value });
    });

    return el('li', { classe: 'mat-linha' }, [setas, nome, icone, cor]);
  }

  function formNovo() {
    const nome = el('input', {
      type: 'text', id: 'novo-nome-materia', classe: 'mat-nome-linha', maxlength: '120', required: true,
      placeholder: 'Ex.: Matemática', 'aria-label': 'Nome da nova matéria',
    });
    const icone = seletorIcone('', 'Ícone da nova matéria', null);
    const cor = el('input', {
      type: 'color', classe: 'mat-cor-linha', value: PALETA[lista.length % PALETA.length], 'aria-label': 'Cor da nova matéria',
    });

    async function adicionar(e) {
      e.preventDefault();
      const texto = nome.value.trim();
      if (!texto) {
        nome.focus();
        return;
      }
      const ordem = Math.max(-1, ...lista.map((m) => m.ordem ?? 0)) + 1;
      try {
        await salvar('materias', { nome: texto, cor: cor.value, icone: icone.value || null, ordem });
      } catch {
        aviso('Não foi possível criar a matéria.', 'erro');
        return;
      }
      await recarregar(['#novo-nome-materia']);
    }

    return el('form', { classe: 'mat-novo', onsubmit: adicionar }, [
      el('h3', { texto: 'Nova matéria' }),
      el('div', { classe: 'mat-novo-campos' }, [nome, icone, cor]),
      el('button', { type: 'submit', classe: 'btn', texto: 'Adicionar matéria' }),
    ]);
  }

  // Desenha a lista e o formulário. `focar`: seletores tentados em ordem para devolver o foco.
  function desenhar(focar) {
    corpo.replaceChildren(
      lista.length
        ? el('ul', { classe: 'mat-lista', 'aria-label': 'Matérias, na ordem em que aparecem no Início' }, lista.map(linhaMateria))
        : el('p', { classe: 'vazio', texto: 'Nenhuma matéria ainda. Adicione a primeira abaixo.' }),
      formNovo(),
    );
    for (const seletor of focar ?? []) {
      const alvo = corpo.querySelector(seletor);
      if (alvo) {
        alvo.focus();
        return;
      }
    }
  }

  async function recarregar(focar) {
    try {
      lista = ordenadas(await db.todos('materias'));
      desenhar(focar);
    } catch {
      corpo.replaceChildren(el('p', { classe: 'vazio', role: 'alert', texto: 'Não foi possível abrir suas matérias neste navegador.' }));
    }
  }

  caixa.showModal();
  recarregar();
}
