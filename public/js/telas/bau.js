// Tela Baú: campo único + Guardar (detecta o tipo), tipo escolhido à mão, filtros com contagem e cartões.
// Salva na hora com o que já se sabe; título e capa chegam depois por links/meta, sem sobrescrever edição.
// A barra de guardar é montada uma vez: só filtros e grade são redesenhados (o foco e o texto digitado ficam).
import * as db from '../dados/db.js';
import { salvar, apagar, aoMudar } from '../dados/sync.js';
import { chamar } from '../dados/api.js';
import { el } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { detectarTipo } from '../logica/bau-detectar.js';
import { FILTROS, contarPorTipo, filtrarItens } from '../logica/bau-logica.js';
import { uuid } from '../logica/uuid.js';
import { diaLocal } from './inicio-dados.js';
import { cartaoDoItem } from './bau-cartao.js';

export const id = 'bau';

const vivos = (lista) => lista.filter((l) => l.apagado_em == null);

// Preenche título, capa e duração que ainda estão vazios. Falha (inclusive offline) é ignorada.
async function completarComMeta(itemId, url) {
  let meta;
  try {
    meta = await chamar(`./api/links/meta?url=${encodeURIComponent(url)}`);
  } catch {
    return;
  }
  const atual = await db.pegar('bau_itens', itemId);
  if (!atual || atual.apagado_em != null) return;
  const campos = {};
  if (meta.titulo && !atual.titulo) campos.titulo = meta.titulo;
  if (meta.imagem && !atual.imagem) campos.imagem = meta.imagem;
  if (Number.isInteger(meta.duracao_s) && atual.duracao_s == null) campos.duracao_s = meta.duracao_s;
  if (Object.keys(campos).length === 0) return;
  await salvar('bau_itens', { id: itemId, ...campos }).catch(() => {});
}

// Campos de um item novo a partir do que foi digitado. Devolve null se não der para guardar.
function camposDo(texto, tipoEscolhido, autor) {
  if (tipoEscolhido === 'livro') return { tipo: 'livro', titulo: texto, autor: autor || null };
  if (tipoEscolhido === 'dica') return { tipo: 'dica', nota: texto };
  const detectado = detectarTipo(texto);
  if (tipoEscolhido === 'link' || tipoEscolhido === 'video') {
    if (!detectado.url) return null;
    return { tipo: tipoEscolhido, url: detectado.url };
  }
  if (detectado.tipo === 'dica') return { tipo: 'dica', nota: texto };
  return { tipo: detectado.tipo, url: detectado.url };
}

const ESCOLHAS = [
  ['auto', 'Detectar'], ['link', 'Link'], ['video', 'Vídeo'], ['livro', 'Livro'], ['dica', 'Dica'],
];

export async function montar(alvo, params = {}) {
  let ativo = true;
  let versao = 0;
  let filtro = 'tudo';
  let escolha = 'auto';

  const campo = el('input', { type: 'text', 'aria-label': 'O que guardar' });
  const autor = el('input', { type: 'text', placeholder: 'Ex.: Robert C. Martin', 'aria-label': 'Autor do livro', maxlength: '200' });
  const campoAutor = el('label', { classe: 'campo-autor' }, ['Autor', autor]);
  const botoesTipo = ESCOLHAS.map(([chave, rotulo]) => el('button', {
    type: 'button', texto: rotulo,
    onclick: () => { escolha = chave; atualizarBarra(); },
  }));

  // Estado visual da barra (tipo escolhido, campo de autor, dica do campo).
  function atualizarBarra() {
    ESCOLHAS.forEach(([chave], i) => botoesTipo[i].setAttribute('aria-pressed', String(escolha === chave)));
    campoAutor.hidden = escolha !== 'livro';
    campo.placeholder = escolha === 'livro' ? 'Título do livro' : 'Cole um link ou escreva uma dica, um livro, um vídeo…';
  }

  async function guardar() {
    const texto = campo.value.trim();
    if (!texto) {
      aviso('Cole um link ou escreva algo para guardar.', 'erro');
      return;
    }
    const tipoEscolhido = escolha === 'auto' ? null : escolha;
    const campos = camposDo(texto, tipoEscolhido, autor.value.trim());
    if (!campos) {
      aviso('Esse texto não parece um link. Escolha "Dica" para guardar como texto.', 'erro');
      return;
    }
    try {
      const linha = await salvar('bau_itens', { id: uuid(), ...campos });
      await salvar('atividade', { id: diaLocal(new Date()) }).catch(() => {});
      campo.value = '';
      autor.value = '';
      campo.focus(); // segue no campo para colar o próximo item
      if (linha.url) completarComMeta(linha.id, linha.url);
    } catch {
      aviso('Não foi possível guardar.', 'erro');
    }
  }

  const campoGuardar = el('form', { classe: 'guardar', onsubmit: (e) => { e.preventDefault(); guardar(); } }, [
    campo,
    el('button', { type: 'submit', classe: 'btn', texto: 'Guardar' }),
  ]);
  const barra = el('div', {}, [
    campoGuardar,
    el('div', { classe: 'guardar-tipo', role: 'group', 'aria-label': 'Tipo do item' }, [el('span', { texto: 'Tipo:' }), ...botoesTipo]),
    el('div', { classe: 'guardar-livro' }, [campoAutor]),
  ]);
  const areaFiltros = el('div');
  const areaGrade = el('div');
  alvo.replaceChildren(
    el('p', { classe: 'oi', texto: 'Tudo que você achou por aí e não quer perder' }),
    el('h1', { classe: 'titulo', texto: 'Baú' }),
    barra,
    areaFiltros,
    areaGrade,
  );
  atualizarBarra();

  async function carregar() {
    const [itens, materias] = await Promise.all(['bau_itens', 'materias'].map((e) => db.todos(e)));
    return { itens: vivos(itens), materias: vivos(materias) };
  }

  async function desenhar() {
    const minha = ++versao;
    const { itens, materias } = await carregar();
    if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;

    const contagem = contarPorTipo(itens);
    areaFiltros.replaceChildren(el('div', { classe: 'filtros', role: 'group', 'aria-label': 'Filtrar por tipo' },
      FILTROS.map((f) => el('button', {
        type: 'button', classe: f.chave === filtro ? 'on' : '', 'aria-pressed': String(f.chave === filtro),
        onclick: () => { filtro = f.chave; desenhar(); },
      }, [f.rotulo, el('em', { texto: String(contagem[f.chave]) })]))));

    const lista = filtrarItens(itens, filtro);
    areaGrade.replaceChildren(lista.length
      ? el('div', { classe: 'grade-bau' }, lista.map((item) => cartaoDoItem(item, {
        materias,
        aoMudar: (campos) => salvar('bau_itens', { id: item.id, ...campos }).catch(() => aviso('Não foi possível salvar.', 'erro')),
        aoApagar: () => apagarItem(item),
      })))
      : el('p', { classe: 'vazio', texto: itens.length ? 'Nada nesse filtro ainda.' : 'Nada guardado ainda. Cole um link ou escreva uma dica acima.' }));
  }

  async function apagarItem(item) {
    if (!window.confirm('Apagar este item do Baú? Essa ação não pode ser desfeita.')) return;
    try {
      await apagar('bau_itens', item.id);
    } catch {
      aviso('Não foi possível apagar.', 'erro');
    }
  }

  await desenhar();
  const parar = aoMudar(() => desenhar());
  return () => {
    ativo = false;
    parar();
  };
}
