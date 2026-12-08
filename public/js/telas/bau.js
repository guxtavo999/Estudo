// Tela Baú: campo único + Guardar (detecta o tipo), tipo escolhido à mão, anexar foto ou PDF,
// filtros por tipo e por categoria (com contagem) e cartões.
// Salva na hora com o que já se sabe; título e capa chegam depois por links/meta, sem sobrescrever edição.
// A barra de guardar é montada uma vez: só filtros, painel de categorias e grade são redesenhados.
import * as db from '../dados/db.js';
import {
  salvar, apagar, aoMudar, enviarArquivo, apagarArquivo,
} from '../dados/sync.js';
import { chamar } from '../dados/api.js';
import { el } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { detectarTipo } from '../logica/bau-detectar.js';
import {
  FILTROS, contarPorTipo, filtrarItens, contarPorCategoria, ordenarCategorias, naCategoria, idsParaAbrir,
} from '../logica/bau-logica.js';
import { reduzirImagem, ImagemIlegivel } from '../logica/imagem.js';
import { uuid } from '../logica/uuid.js';
import { diaLocal } from './inicio-dados.js';
import { cartaoDoItem, urlDoArquivo } from './bau-cartao.js';
import { painelCategorias } from './bau-categorias.js';

export const id = 'bau';

const LIMITE_ARQUIVO = 10 * 1024 * 1024;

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

// Prepara um arquivo escolhido para a fila: foto reduzida (vira JPEG), PDF como está.
// Devolve { blob, nome, mime } ou lança Error com a mensagem para o usuário.
async function prepararArquivo(arquivo) {
  const nome = arquivo.name || 'arquivo';
  if (arquivo.type === 'application/pdf' || /\.pdf$/i.test(nome)) {
    if (arquivo.size > LIMITE_ARQUIVO) throw new Error(`"${nome}" passou de 10 MB.`);
    return { blob: arquivo, nome, mime: 'application/pdf' };
  }
  if (!arquivo.type.startsWith('image/')) throw new Error(`"${nome}" não é foto nem PDF.`);
  let blob;
  try {
    blob = await reduzirImagem(arquivo);
  } catch (erro) {
    if (erro instanceof ImagemIlegivel) throw new Error(`Não consegui ler "${nome}". Envie em JPG ou PNG.`);
    throw erro;
  }
  if (blob.size > LIMITE_ARQUIVO) throw new Error(`"${nome}" passou de 10 MB.`);
  // A foto reduzida é sempre JPEG: o nome acompanha (print.png -> print.jpg).
  const nomeJpg = /\.jpe?g$/i.test(nome) ? nome : `${nome.replace(/\.[^.]+$/, '')}.jpg`;
  return { blob, nome: nomeJpg, mime: 'image/jpeg' };
}

const ESCOLHAS = [
  ['auto', 'Detectar'], ['link', 'Link'], ['video', 'Vídeo'], ['livro', 'Livro'], ['dica', 'Dica'],
];

export async function montar(alvo, params = {}) {
  let ativo = true;
  let versao = 0;
  let filtro = 'tudo';
  let categoria = 'todas'; // 'todas', 'sem' ou id de uma categoria
  let editandoCategorias = false;
  let escolha = 'auto';
  const urls = new Map(); // id do arquivo pendente -> URL de objeto do blob local
  const novosArquivos = new Set(); // arquivos enviados agora: o bloco Editar abre uma vez, no próximo desenho

  const campo = el('input', { type: 'text', 'aria-label': 'O que guardar' });
  const autor = el('input', { type: 'text', placeholder: 'Ex.: Robert C. Martin', 'aria-label': 'Autor do livro', maxlength: '200' });
  const campoAutor = el('label', { classe: 'campo-autor' }, ['Autor', autor]);
  const botoesTipo = ESCOLHAS.map(([chave, rotulo]) => el('button', {
    type: 'button', texto: rotulo,
    onclick: () => { escolha = chave; atualizarBarra(); },
  }));

  // Categoria em que entra o que for guardado agora: a categoria filtrada, se houver uma.
  const categoriaDestino = () => (categoria === 'todas' || categoria === 'sem' ? null : categoria);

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
    const destino = categoriaDestino();
    if (destino) campos.categoria_id = destino;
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

  // Anexa fotos e PDFs: cada um entra na fila de envio e aparece na grade na hora.
  async function anexar(lista) {
    const arquivos = [...(lista ?? [])];
    if (!arquivos.length) return;
    let guardados = 0;
    for (const arquivo of arquivos) {
      try {
        const preparado = await prepararArquivo(arquivo);
        novosArquivos.add(await enviarArquivo({ ...preparado, categoria_id: categoriaDestino() }));
        guardados++;
      } catch (erro) {
        aviso(erro instanceof Error && erro.message ? erro.message : 'Não foi possível anexar um arquivo.', 'erro');
      }
    }
    if (guardados) {
      await salvar('atividade', { id: diaLocal(new Date()) }).catch(() => {});
      aviso(guardados === 1 ? 'Arquivo guardado.' : `${guardados} arquivos guardados.`);
    }
  }

  // Mesmo padrão das prints (label com input de arquivo invisível): abre o seletor também no iPhone.
  const escolherArquivo = el('input', {
    type: 'file', multiple: true, accept: 'image/*,application/pdf', classe: 'sr-only',
    onchange: (e) => {
      const arquivos = [...e.target.files];
      e.target.value = '';
      anexar(arquivos);
    },
  });
  const botaoAnexar = el('label', { classe: 'anexar' }, [
    el('span', { 'aria-hidden': 'true', texto: '📎 ' }), 'Anexar foto ou PDF', escolherArquivo,
  ]);

  // Colar uma imagem (ex.: print copiado) no campo também anexa. Texto copiado do Excel/Word traz imagem
  // junto: com texto na área de transferência, a colagem continua sendo texto.
  campo.addEventListener('paste', (e) => {
    const arquivos = [...(e.clipboardData?.files ?? [])];
    if (!arquivos.length || e.clipboardData.getData('text/plain')) return;
    e.preventDefault();
    anexar(arquivos);
  });

  const campoGuardar = el('form', { classe: 'guardar', onsubmit: (e) => { e.preventDefault(); guardar(); } }, [
    campo,
    el('button', { type: 'submit', classe: 'btn', texto: 'Guardar' }),
  ]);
  const barra = el('div', {}, [
    campoGuardar,
    el('div', { classe: 'guardar-tipo', role: 'group', 'aria-label': 'Tipo do item' }, [
      el('span', { texto: 'Tipo:' }), ...botoesTipo, botaoAnexar,
    ]),
    el('div', { classe: 'guardar-livro' }, [campoAutor]),
  ]);
  const areaFiltros = el('div');
  const areaPainel = el('div');
  const areaGrade = el('div');
  alvo.replaceChildren(
    el('p', { classe: 'oi', texto: 'Tudo que você achou por aí e não quer perder' }),
    el('h1', { classe: 'titulo', texto: 'Baú' }),
    barra,
    areaFiltros,
    areaPainel,
    areaGrade,
  );
  atualizarBarra();

  // Soltar arquivos em qualquer lugar da tela anexa.
  const temArquivos = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const aoArrastar = (e) => {
    if (!temArquivos(e)) return;
    e.preventDefault();
    alvo.classList.add('soltando');
  };
  const aoSair = (e) => { if (!alvo.contains(e.relatedTarget)) alvo.classList.remove('soltando'); };
  const aoSoltar = (e) => {
    if (!temArquivos(e)) return;
    e.preventDefault();
    alvo.classList.remove('soltando');
    anexar(e.dataTransfer.files);
  };
  alvo.addEventListener('dragover', aoArrastar);
  alvo.addEventListener('dragleave', aoSair);
  alvo.addEventListener('drop', aoSoltar);

  async function carregar() {
    const [itens, materias, categorias] = await Promise.all(['bau_itens', 'materias', 'bau_categorias'].map((e) => db.todos(e)));
    return { itens: vivos(itens), materias: vivos(materias), categorias: ordenarCategorias(vivos(categorias)) };
  }

  // URL local do blob de cada arquivo pendente (criada uma vez, revogada quando o arquivo sobe ou a tela sai).
  async function prepararUrls(itens) {
    const pendentes = new Set(itens.filter((i) => i.tipo === 'arquivo' && i.pendente).map((i) => i.id));
    for (const [idUrl, url] of urls) {
      if (!pendentes.has(idUrl)) {
        URL.revokeObjectURL(url);
        urls.delete(idUrl);
      }
    }
    for (const idPendente of pendentes) {
      if (urls.has(idPendente)) continue;
      const registro = await db.arquivoPendentePegar(idPendente).catch(() => null);
      if (registro?.blob) urls.set(idPendente, URL.createObjectURL(registro.blob));
    }
  }
  const srcArquivo = (item) => (item.pendente ? urls.get(item.id) ?? null : urlDoArquivo(item.id));

  // Lembra o controle com foco (por data-foco) e os cartões com "Editar" aberto, para restaurar depois de redesenhar.
  function lembrarEstado() {
    const focado = document.activeElement;
    return {
      foco: areaPainel.contains(focado) ? focado.getAttribute('data-foco') : null,
      abertos: new Set([...areaGrade.querySelectorAll('details.item-editar[open]')].map((d) => d.getAttribute('data-item'))),
    };
  }

  function restaurarEstado({ foco, abertos }) {
    for (const d of areaGrade.querySelectorAll('details.item-editar')) {
      if (abertos.has(d.getAttribute('data-item'))) d.open = true;
    }
    if (!foco) return;
    const alvoFoco = [...areaPainel.querySelectorAll('[data-foco]')].find((n) => n.getAttribute('data-foco') === foco);
    (alvoFoco && !alvoFoco.disabled ? alvoFoco : areaPainel.querySelector('[data-foco="nova"]'))?.focus();
  }

  function pilula({ ativo: ligado, rotulo, contagem, aoClicar }) {
    return el('button', {
      type: 'button', classe: ligado ? 'on' : '', 'aria-pressed': String(ligado), onclick: aoClicar,
    }, [rotulo, el('em', { texto: String(contagem) })]);
  }

  async function desenhar() {
    const minha = ++versao;
    const { itens, materias, categorias } = await carregar();
    await prepararUrls(itens);
    if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;

    // Categoria filtrada que deixou de existir (apagada aqui ou em outro aparelho): volta para todas.
    if (categoria !== 'todas' && categoria !== 'sem' && !categorias.some((c) => c.id === categoria)) categoria = 'todas';
    if (categoria === 'sem' && !categorias.length) categoria = 'todas';

    const estado = lembrarEstado();
    const daCategoria = itens.filter((i) => naCategoria(i, categoria, categorias));
    const doTipo = itens.filter((i) => filtro === 'tudo' || i.tipo === filtro);
    const porTipo = contarPorTipo(daCategoria);
    const porCategoria = contarPorCategoria(doTipo, categorias);

    const linhaTipos = el('div', { classe: 'filtros', role: 'group', 'aria-label': 'Filtrar por tipo' },
      FILTROS.map((f) => pilula({
        ativo: f.chave === filtro, rotulo: f.rotulo, contagem: porTipo[f.chave],
        aoClicar: () => { filtro = f.chave; desenhar(); },
      })));
    const linhaCategorias = el('div', { classe: 'filtros filtros-cat', role: 'group', 'aria-label': 'Filtrar por categoria' }, [
      pilula({ ativo: categoria === 'todas', rotulo: 'Todas', contagem: porCategoria.todas, aoClicar: () => { categoria = 'todas'; desenhar(); } }),
      ...categorias.map((c) => pilula({
        ativo: categoria === c.id, rotulo: c.nome, contagem: porCategoria[c.id], aoClicar: () => { categoria = c.id; desenhar(); },
      })),
      categorias.length
        ? pilula({ ativo: categoria === 'sem', rotulo: 'Sem categoria', contagem: porCategoria.sem, aoClicar: () => { categoria = 'sem'; desenhar(); } })
        : null,
      el('button', {
        type: 'button', classe: 'editar-cat', 'aria-expanded': String(editandoCategorias),
        onclick: () => { editandoCategorias = !editandoCategorias; desenhar(); },
      }, [el('span', { 'aria-hidden': 'true', texto: '✎ ' }), 'Categorias']),
    ]);
    areaFiltros.replaceChildren(linhaTipos, linhaCategorias);

    areaPainel.replaceChildren(editandoCategorias
      ? painelCategorias({ categorias, itens, aoFechar: () => { editandoCategorias = false; desenhar(); } })
      : '');

    const lista = filtrarItens(itens, filtro, categoria, categorias);
    areaGrade.replaceChildren(lista.length
      ? el('div', { classe: 'grade-bau' }, lista.map((item) => cartaoDoItem(item, {
        materias,
        categorias,
        srcArquivo,
        aoMudar: (campos) => salvar('bau_itens', { id: item.id, ...campos }).catch(() => aviso('Não foi possível salvar.', 'erro')),
        aoApagar: () => apagarItem(item),
      })))
      : el('p', { classe: 'vazio', texto: itens.length ? 'Nada nesse filtro ainda.' : 'Nada guardado ainda. Cole um link, escreva uma dica ou anexe uma foto ou PDF acima.' }));
    restaurarEstado(estado);
    for (const idNovo of idsParaAbrir(itens, novosArquivos)) {
      areaGrade.querySelector(`details.item-editar[data-item="${CSS.escape(idNovo)}"]`)?.setAttribute('open', '');
    }
    novosArquivos.clear();
  }

  async function apagarItem(item) {
    if (!window.confirm('Apagar este item do Baú? Essa ação não pode ser desfeita.')) return;
    try {
      if (item.tipo === 'arquivo') await apagarArquivo(item);
      else await apagar('bau_itens', item.id);
    } catch {
      aviso('Não foi possível apagar.', 'erro');
    }
  }

  await desenhar();
  const parar = aoMudar(() => desenhar());
  return () => {
    ativo = false;
    parar();
    alvo.removeEventListener('dragover', aoArrastar);
    alvo.removeEventListener('dragleave', aoSair);
    alvo.removeEventListener('drop', aoSoltar);
    alvo.classList.remove('soltando');
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  };
}
