// Busca única (Ctrl+K e botão central do celular): caixa sobreposta com grupos Notas,
// Texto dentro das prints, Baú e Assuntos. Teclado: ↑↓ navegam, Enter abre, Esc fecha.
// Consulta "#etiqueta" filtra os assuntos por essa etiqueta.
import { el } from '../ui/dom.js';
import * as db from '../dados/db.js';
import { aoMudar } from '../dados/sync.js';
import { buscar, criarIndice, partirDestaque } from '../logica/busca.js';
import { montarDocumentos, buscarEtiqueta } from '../logica/busca-docs.js';

export const id = 'busca';

const GRUPOS = [
  ['nota', 'Notas'],
  ['print', 'Texto dentro das prints'],
  ['bau', 'Baú'],
  ['assunto', 'Assuntos'],
];
const LIMITE = 30;
const ESPERA_MS = 300;

let veu = null; // sobreposição, criada uma vez
let aberto = false;
let indice = null; // índice da busca atual
let docPorChave = new Map(); // "tipo:id" -> documento (com destino de navegação)
let assuntosTag = []; // linhas usadas pela busca por etiqueta
let sujo = true; // dados mudaram desde a última indexação
let ouvindo = false;
let anterior = null; // elemento que tinha o foco antes de abrir
let versao = 0; // descarta respostas de buscas antigas
let temporizador = null;
let selecionado = -1;
let itens = []; // resultados na ordem visível (↑↓ e Enter)
const refs = {};

async function carregarIndice() {
  if (!sujo && indice) return;
  const [materias, assuntos, notas, prints, bau] = await Promise.all(
    ['materias', 'assuntos', 'notas', 'prints', 'bau_itens'].map((e) => db.todos(e)),
  );
  const docs = montarDocumentos({ materias, assuntos, notas, prints, bau_itens: bau });
  indice = criarIndice(docs);
  docPorChave = new Map(docs.map((d) => [`${d.tipo}:${d.id}`, d]));
  assuntosTag = docs
    .filter((d) => d.tipo === 'assunto')
    .map((d) => ({ id: d.id, titulo: d.titulo, etiquetas: JSON.stringify(d.extra.etiquetas), apagado_em: null }));
  sujo = false;
}

// Texto com os termos em <mark>: só nós de texto e <mark>, nunca innerHTML com texto do usuário.
function comDestaque(texto, consulta) {
  return partirDestaque(texto, consulta).map((p) => (p.marca ? el('mark', { texto: p.texto }) : document.createTextNode(p.texto)));
}

function calcularResultados(consulta) {
  const termo = consulta.trim();
  if (!termo) return [];
  if (termo.startsWith('#')) {
    return buscarEtiqueta(assuntosTag, termo).map((r) => ({ ...r, trecho: `Etiqueta ${termo}` }));
  }
  return buscar(indice, termo, LIMITE);
}

function desenharGrupos(resultados, consulta) {
  refs.lista.replaceChildren();
  itens = [];
  for (const [tipo, rotulo] of GRUPOS) {
    const doGrupo = resultados.filter((r) => r.tipo === tipo);
    if (doGrupo.length === 0) continue;
    const rotuloId = `busca-grupo-${tipo}`;
    const opcoes = doGrupo.map((r) => {
      const posicao = itens.length;
      itens.push(r);
      return el('div', {
        id: `busca-op-${posicao}`, role: 'option', 'aria-selected': 'false', classe: 'res', tabindex: '-1',
        onclick: () => abrirItem(posicao),
        onmousemove: () => marcar(posicao),
      }, [el('div', {}, [
        el('b', {}, comDestaque(r.titulo, consulta)),
        r.trecho ? el('small', {}, comDestaque(r.trecho, consulta)) : null,
      ])]);
    });
    refs.lista.append(el('div', { role: 'group', 'aria-labelledby': rotuloId, classe: 'grupo' }, [
      el('h5', { id: rotuloId, texto: rotulo }),
      ...opcoes,
    ]));
  }
  refs.estado.textContent = !consulta.trim()
    ? 'Digite para buscar.'
    : itens.length === 0 ? 'Nada encontrado.' : `${itens.length} resultado${itens.length === 1 ? '' : 's'}.`;
  selecionado = -1;
  refs.campo.removeAttribute('aria-activedescendant');
}

async function atualizarResultados() {
  const minha = ++versao;
  const consulta = refs.campo.value;
  try {
    await carregarIndice();
  } catch {
    // Sem dados: a próxima abertura tenta de novo (o índice continua marcado como sujo).
    if (minha !== versao) return;
    refs.lista.replaceChildren();
    itens = [];
    refs.estado.textContent = 'Não foi possível carregar seus dados para a busca.';
    return;
  }
  if (minha !== versao) return;
  desenharGrupos(calcularResultados(consulta), consulta);
}

function marcar(i) {
  const opcoes = refs.lista.querySelectorAll('[role="option"]');
  opcoes.forEach((o, n) => o.setAttribute('aria-selected', String(n === i)));
  selecionado = i;
  if (i >= 0) {
    refs.campo.setAttribute('aria-activedescendant', `busca-op-${i}`);
    opcoes[i]?.scrollIntoView({ block: 'nearest' });
  } else {
    refs.campo.removeAttribute('aria-activedescendant');
  }
}

function abrirItem(i) {
  const r = itens[i];
  if (!r) return;
  const alvo = docPorChave.get(`${r.tipo}:${r.id}`)?.extra?.alvo ?? '#inicio';
  fechar();
  if (location.hash === alvo) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = alvo;
}

function fechar() {
  if (!aberto) return;
  aberto = false;
  clearTimeout(temporizador);
  veu.hidden = true;
  const volta = anterior;
  anterior = null;
  if (volta && document.contains(volta)) volta.focus();
}

function tecla(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    fechar();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (itens.length === 0) return;
    const passo = e.key === 'ArrowDown' ? 1 : -1;
    marcar(selecionado < 0 ? (passo > 0 ? 0 : itens.length - 1) : (selecionado + passo + itens.length) % itens.length);
  } else if (e.key === 'Enter') {
    if (selecionado >= 0) {
      e.preventDefault();
      abrirItem(selecionado);
    }
  } else if (e.key === 'Tab') {
    // Armadilha de foco: o campo é o único item focável; o foco fica nele.
    e.preventDefault();
    refs.campo.focus();
  }
}

function montarVeu() {
  refs.campo = el('input', {
    type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'busca-lista',
    'aria-autocomplete': 'list', 'aria-label': 'Buscar em tudo', placeholder: 'Buscar em notas, prints, Baú e assuntos',
    autocomplete: 'off', spellcheck: 'false',
  });
  refs.lista = el('div', { id: 'busca-lista', role: 'listbox', 'aria-label': 'Resultados' });
  refs.estado = el('p', { classe: 'busca-estado', role: 'status' });
  refs.campo.addEventListener('input', () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(atualizarResultados, ESPERA_MS);
  });
  const caixa = el('div', {
    classe: 'caixa', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Buscar em tudo',
    onkeydown: tecla,
  }, [refs.campo, refs.estado, refs.lista]);
  veu = el('div', { classe: 'veu', hidden: true, onclick: (e) => { if (e.target === veu) fechar(); } }, [caixa]);
  document.body.append(veu);
}

function ligarAtualizacoes() {
  if (ouvindo) return;
  ouvindo = true;
  aoMudar(() => {
    sujo = true;
    if (aberto) {
      clearTimeout(temporizador);
      temporizador = setTimeout(atualizarResultados, ESPERA_MS);
    }
  });
}

// Abre a busca (Ctrl+K, botão central ou etiqueta). Consulta inicial opcional.
export function abrirBusca(consultaInicial = '') {
  ligarAtualizacoes();
  if (!veu) montarVeu();
  if (!aberto) {
    anterior = document.activeElement;
    aberto = true;
    veu.hidden = false;
    refs.campo.value = consultaInicial;
  } else if (consultaInicial) {
    // Já aberta: só substitui a consulta quando há uma explícita (ex.: etiqueta). Ctrl+K não apaga o que foi digitado.
    refs.campo.value = consultaInicial;
  }
  refs.campo.focus();
  atualizarResultados();
}

// Rota #busca: abre a busca e fecha quando a tela é trocada.
export function montar(alvo) {
  alvo.replaceChildren();
  abrirBusca('');
  return () => fechar();
}
