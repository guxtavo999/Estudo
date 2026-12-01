// Painel de edição das categorias do Baú: adicionar, renomear, reordenar e remover.
// Remover não apaga itens: os itens da categoria ficam sem categoria.
import { salvar, apagar } from '../dados/sync.js';
import { el } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { nomeCategoriaRepetido } from '../logica/bau-logica.js';
import { uuid } from '../logica/uuid.js';

const LIMITE_NOME = 60;

// Confere um nome digitado. Devolve o nome limpo ou null (e avisa o motivo).
function nomeValido(bruto, categorias, ignorarId = null) {
  const nome = bruto.trim();
  if (!nome) {
    aviso('Dê um nome para a categoria.', 'erro');
    return null;
  }
  if (nomeCategoriaRepetido(nome, categorias, ignorarId)) {
    aviso(`Já existe a categoria "${nome}".`, 'erro');
    return null;
  }
  return nome.slice(0, LIMITE_NOME);
}

const falhou = () => aviso('Não foi possível salvar a categoria.', 'erro');

// Grava a nova ordem (posição na lista) só das categorias que mudaram de lugar.
async function reordenar(lista, de, para) {
  const nova = [...lista];
  const [movida] = nova.splice(de, 1);
  nova.splice(para, 0, movida);
  for (const [i, c] of nova.entries()) {
    if ((c.ordem ?? 0) !== i) await salvar('bau_categorias', { id: c.id, ordem: i });
  }
}

async function remover(categoria, itens) {
  const dela = itens.filter((i) => i.categoria_id === categoria.id);
  const texto = dela.length
    ? `Remover a categoria "${categoria.nome}"? ${dela.length === 1 ? 'O item dela fica' : `Os ${dela.length} itens dela ficam`} sem categoria.`
    : `Remover a categoria "${categoria.nome}"?`;
  if (!window.confirm(texto)) return;
  for (const item of dela) await salvar('bau_itens', { id: item.id, categoria_id: null });
  await apagar('bau_categorias', categoria.id);
}

// categorias: já ordenadas. itens: itens vivos do Baú. aoFechar: fecha o painel.
// Cada controle tem data-foco, para a tela devolver o foco ao mesmo controle depois de redesenhar.
export function painelCategorias({ categorias, itens, aoFechar }) {
  const linhas = categorias.map((c, i) => {
    const nome = el('input', {
      type: 'text', value: c.nome, maxlength: String(LIMITE_NOME), 'aria-label': `Nome da categoria ${c.nome}`, 'data-foco': `nome:${c.id}`,
    });
    nome.addEventListener('change', () => {
      const novo = nomeValido(nome.value, categorias, c.id);
      if (novo === null) {
        nome.value = c.nome;
        return;
      }
      if (novo !== c.nome) salvar('bau_categorias', { id: c.id, nome: novo }).catch(falhou);
    });
    nome.addEventListener('keydown', (e) => { if (e.key === 'Enter') nome.blur(); });
    const quantos = itens.filter((it) => it.categoria_id === c.id).length;
    return el('li', {}, [
      nome,
      el('span', { classe: 'cat-qtd', texto: quantos === 1 ? '1 item' : `${quantos} itens` }),
      el('button', {
        type: 'button', classe: 'cat-mover', texto: '↑', disabled: i === 0, 'aria-label': `Subir ${c.nome}`, 'data-foco': `subir:${c.id}`,
        onclick: () => reordenar(categorias, i, i - 1).catch(falhou),
      }),
      el('button', {
        type: 'button', classe: 'cat-mover', texto: '↓', disabled: i === categorias.length - 1, 'aria-label': `Descer ${c.nome}`, 'data-foco': `descer:${c.id}`,
        onclick: () => reordenar(categorias, i, i + 1).catch(falhou),
      }),
      el('button', {
        type: 'button', classe: 'cat-remover', texto: 'Remover', 'aria-label': `Remover ${c.nome}`, 'data-foco': `remover:${c.id}`,
        onclick: () => remover(c, itens).catch(falhou),
      }),
    ]);
  });

  const nova = el('input', {
    type: 'text', placeholder: 'Nova categoria (ex.: Ferramentas)', maxlength: String(LIMITE_NOME), 'aria-label': 'Nome da nova categoria', 'data-foco': 'nova',
  });
  const adicionar = el('form', {
    classe: 'cat-nova',
    onsubmit: async (e) => {
      e.preventDefault();
      const nome = nomeValido(nova.value, categorias);
      if (nome === null) return;
      const ordem = categorias.reduce((max, c) => Math.max(max, c.ordem ?? 0), -1) + 1;
      try {
        await salvar('bau_categorias', { id: uuid(), nome, ordem });
        nova.value = '';
      } catch {
        falhou();
      }
    },
  }, [nova, el('button', { type: 'submit', classe: 'btn', texto: 'Adicionar', 'data-foco': 'adicionar' })]);

  return el('section', { classe: 'painel-categorias', 'aria-label': 'Editar categorias' }, [
    el('div', { classe: 'cat-topo' }, [
      el('h2', { texto: 'Categorias' }),
      el('button', { type: 'button', classe: 'cat-fechar', texto: 'Concluir', onclick: aoFechar, 'data-foco': 'fechar' }),
    ]),
    categorias.length
      ? el('ul', { classe: 'cat-lista' }, linhas)
      : el('p', { classe: 'cat-vazio', texto: 'Nenhuma categoria ainda. Crie a primeira abaixo.' }),
    adicionar,
  ]);
}
