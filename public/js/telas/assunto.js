// Tela Assunto: título, etiquetas, notas (autosave e reordenação) e prints (colar, enviar, pilha).
import * as db from '../dados/db.js';
import { salvar, apagar, aoMudar, enviarPrint, sincronizar, aguardarSincronizacao } from '../dados/sync.js';
import { chamar } from '../dados/api.js';
import { gerarUm } from '../logica/gerar-revisao.js';
import { revelarCartas } from '../ui/revelacao.js';
import { el, plural } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { renderMarcacao } from '../logica/marcacao.js';
import { reduzirImagem, ImagemIlegivel } from '../logica/imagem.js';
import { montarPilha } from '../ui/pilha.js';
import { abrirVisualizador } from '../ui/visualizador.js';
import { diaLocal } from './inicio-dados.js';
import { uuid } from '../logica/uuid.js';

export const id = 'assunto';

const AUTOSAVE_MS = 600;

const vivos = (lista) => lista.filter((l) => l.apagado_em == null);

// etiquetas é um array JSON em texto. Valor inválido vira lista vazia.
export function lerEtiquetas(texto) {
  try {
    const lista = JSON.parse(texto ?? '[]');
    return Array.isArray(lista) ? lista.filter((t) => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

// Minúsculas, sem '#', sem espaços (viram hífen).
export function normalizarEtiqueta(texto) {
  return String(texto).trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-');
}

async function carregar(assuntoId) {
  const [assuntos, notas, prints] = await Promise.all(['assuntos', 'notas', 'prints'].map((e) => db.todos(e)));
  const assunto = vivos(assuntos).find((a) => a.id === assuntoId) ?? null;
  return {
    assunto,
    todosAssuntos: vivos(assuntos),
    notas: vivos(notas).filter((n) => n.assunto_id === assuntoId).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    prints: vivos(prints).filter((p) => p.assunto_id === assuntoId).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
  };
}

// Seção de etiquetas: chips com remover, campo para nova etiqueta e sugestões das já usadas.
function secaoEtiquetas(assunto, todosAssuntos) {
  const atuais = lerEtiquetas(assunto.etiquetas);
  const usadas = [...new Set(todosAssuntos.flatMap((a) => lerEtiquetas(a.etiquetas)))].filter((t) => !atuais.includes(t));

  const gravar = (lista) => salvar('assuntos', { id: assunto.id, etiquetas: JSON.stringify(lista) })
    .catch(() => aviso('Não foi possível salvar as etiquetas.', 'erro'));

  const campo = el('input', { type: 'text', placeholder: 'Nova etiqueta', 'aria-label': 'Nova etiqueta', maxlength: '40' });
  const adicionar = () => {
    const nova = normalizarEtiqueta(campo.value);
    campo.value = '';
    if (!nova || atuais.includes(nova)) return;
    gravar([...atuais, nova]);
  };
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      adicionar();
    }
  });

  return el('div', { classe: 'etiquetas' }, [
    el('div', { classe: 'etq' }, [
      ...atuais.map((t) => el('span', { classe: 'chip' }, [
        el('button', { type: 'button', classe: 'chip-tag', 'data-etiqueta': t, 'aria-label': `Buscar etiqueta ${t}`, texto: '#' + t }),
        el('button', {
          type: 'button', classe: 'chip-x', 'aria-label': `Remover etiqueta ${t}`, texto: '×',
          onclick: () => gravar(atuais.filter((x) => x !== t)),
        }),
      ])),
    ]),
    el('div', { classe: 'etq-nova' }, [campo, el('button', { type: 'button', classe: 'btn-sec', texto: 'Adicionar', onclick: adicionar })]),
    usadas.length
      ? el('div', { classe: 'sugestoes', 'aria-label': 'Etiquetas já usadas' }, usadas.map((t) =>
          el('button', { type: 'button', classe: 'chip chip-sugestao', texto: '#' + t, onclick: () => gravar([...atuais, t]) })))
      : null,
  ]);
}

// Título editável: salva ao sair do campo ou com Enter.
function campoTitulo(assunto) {
  const campo = el('input', { classe: 'assunto-titulo', type: 'text', value: assunto.titulo, maxlength: '200', 'aria-label': 'Título do assunto' });
  campo.addEventListener('change', () => {
    const novo = campo.value.trim();
    if (!novo) { campo.value = assunto.titulo; return; }
    salvar('assuntos', { id: assunto.id, titulo: novo }).catch(() => aviso('Não foi possível salvar o título.', 'erro'));
  });
  return campo;
}

// Grava só quando o valor difere do último salvo com sucesso. `estado.salvo` avança depois do envio,
// então uma falha deixa o valor para a próxima tentativa.
export async function gravarSeMudou(estado, valor, gravar) {
  if (valor === estado.salvo) return false;
  await gravar(valor);
  estado.salvo = valor;
  return true;
}

// Nova ordem depois de mover a nota da posição `de` para `para`: só as notas que mudaram.
export function novaOrdem(notas, de, para) {
  const lista = [...notas];
  const [movida] = lista.splice(de, 1);
  lista.splice(para, 0, movida);
  return lista.map((n, i) => ({ id: n.id, ordem: i })).filter((r, i) => (notas[i]?.id !== r.id) || (notas[i]?.ordem !== r.ordem));
}

// Uma nota: área de leitura (marcação renderizada) que vira campo de texto ao clicar.
// Autosave 600 ms depois da última tecla; `pendentes` guarda o envio que ainda não saiu.
function linhaNota(nota, i, total, { pendentes, reordenar, arrastar, focar = false }) {
  const campo = el('textarea', { classe: 'nota-campo', rows: '3', hidden: true, 'aria-label': `Texto da nota ${i + 1}` });
  campo.value = nota.texto ?? '';
  const leitura = el('div', { classe: 'nota-texto', tabindex: '0', role: 'button', 'aria-label': `Editar nota ${i + 1}` });
  if (nota.texto) leitura.innerHTML = renderMarcacao(nota.texto); // único HTML a partir de texto do usuário
  else leitura.append(el('span', { classe: 'nota-vazia', texto: 'Escreva a nota. Use **negrito**, `código` ou - para lista.' }));

  let timer = null;
  const estado = { salvo: nota.texto ?? '' }; // último texto gravado com sucesso
  const gravarTexto = () => {
    clearTimeout(timer);
    timer = null;
    pendentes.delete(flush);
    return gravarSeMudou(estado, campo.value, (valor) => salvar('notas', { id: nota.id, texto: valor }))
      .catch(() => aviso('Não foi possível salvar a nota.', 'erro'));
  };
  const flush = () => (timer ? gravarTexto() : Promise.resolve());
  const abrir = () => {
    leitura.hidden = true;
    campo.hidden = false;
    campo.focus();
  };
  leitura.addEventListener('click', abrir);
  leitura.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      abrir();
    }
  });
  campo.addEventListener('input', () => {
    clearTimeout(timer);
    pendentes.add(flush);
    timer = setTimeout(gravarTexto, AUTOSAVE_MS);
  });
  campo.addEventListener('blur', () => gravarTexto());

  const subir = el('button', { type: 'button', classe: 'nota-mover', 'aria-label': `Subir nota ${i + 1}`, texto: '↑', disabled: i === 0, onclick: () => reordenar(i, i - 1) });
  const descer = el('button', { type: 'button', classe: 'nota-mover', 'aria-label': `Descer nota ${i + 1}`, texto: '↓', disabled: i === total - 1, onclick: () => reordenar(i, i + 1) });

  const linha = el('div', { classe: 'nota', draggable: 'true', 'data-nota': nota.id }, [leitura, campo, el('div', { classe: 'nota-acoes' }, [subir, descer])]);
  linha.addEventListener('dragstart', (e) => { arrastar.de = i; e.dataTransfer?.setData('text/plain', nota.id); });
  linha.addEventListener('dragover', (e) => e.preventDefault());
  linha.addEventListener('drop', (e) => { e.preventDefault(); if (arrastar.de != null) reordenar(arrastar.de, i); arrastar.de = null; });
  // Nota recém-criada abre já em edição, com o cursor nela (depois que o nó entrar no DOM).
  if (focar) setTimeout(abrir, 0);
  return linha;
}

// Print enviado: arquivo do servidor. Pendente: blob local por URL de objeto (revogada na limpeza).
const urlDoServidor = (pid) => `./api/prints/${encodeURIComponent(pid)}/arquivo`;

export async function srcDoPrint(p, urls) {
  if (!p.pendente) return urlDoServidor(p.id);
  if (urls.has(p.id)) return urls.get(p.id);
  const registro = await db.printPendentePegar(p.id);
  if (!registro?.blob) return null;
  const url = URL.createObjectURL(registro.blob);
  urls.set(p.id, url);
  return url;
}

// Pendente não existe no servidor: só sai do aparelho. Enviado: entra na fila de exclusão.
async function apagarPrint(p) {
  if (p.pendente) {
    await db.printPendenteApagar(p.id);
    await db.apagarLocal('prints', p.id);
  } else {
    await apagar('prints', p.id);
  }
}

async function apagarAssunto(assunto, notas, prints) {
  if (!window.confirm(`Apagar o assunto "${assunto.titulo}", com suas notas e prints? Essa ação não pode ser desfeita.`)) return;
  // O assunto sai primeiro: some da tela mesmo que as notas ou prints falhem depois.
  try {
    await apagar('assuntos', assunto.id);
  } catch {
    aviso('Não foi possível apagar o assunto.', 'erro');
    return;
  }
  location.hash = `#materia/${encodeURIComponent(assunto.materia_id)}`;
  let falhas = 0;
  for (const item of [...notas.map((n) => () => apagar('notas', n.id)), ...prints.map((p) => () => apagarPrint(p))]) {
    await item().catch(() => { falhas++; });
  }
  if (falhas) aviso(`Assunto apagado, mas ${plural(falhas, 'item não foi removido', 'itens não foram removidos')}. Eles não aparecem mais nas telas.`, 'erro');
}

// Envia cada imagem reduzida como print pendente e registra o dia em atividade.
async function adicionarImagens(assuntoId, arquivos, prints) {
  const imagens = [...arquivos].filter((f) => f.type.startsWith('image/'));
  let ordem = prints.reduce((max, p) => Math.max(max, p.ordem ?? 0), -1);
  for (const arquivo of imagens) {
    try {
      const blob = await reduzirImagem(arquivo);
      ordem += 1;
      await enviarPrint(assuntoId, blob, ordem);
      await salvar('atividade', { id: diaLocal(new Date()) }).catch(() => {});
    } catch (erro) {
      aviso(
        erro instanceof ImagemIlegivel ? 'Não consegui ler essa imagem. Envie em JPG ou PNG.' : 'Não foi possível adicionar uma imagem.',
        'erro',
      );
    }
  }
  return imagens.length;
}

const temImagem = (lista) => !!lista && [...lista].some((f) => f.type.startsWith('image/'));

export async function montar(alvo, params = {}) {
  let ativo = true;
  let versao = 0;
  let redesenharAoSair = false;
  const pendentes = new Set();
  const arrastar = { de: null };
  const urls = new Map(); // id do print pendente -> URL de objeto
  let ultimoPrints = []; // prints atuais, usados por colar e soltar
  let focarNova = null; // id da nota recém-criada que deve abrir em edição
  const parar = [];
  // Painel da revisão gerada: fica fora da área redesenhada e é recolocado a cada desenho (os cards aparecem e ficam).
  const painel = el('div', { classe: 'gerar-painel', 'aria-live': 'polite' });
  let gerando = false;

  // Uma chamada por clique: cada uma gasta uma requisição diária da IA.
  async function gerarRevisao(assuntoId) {
    if (gerando) return;
    gerando = true;
    painel.replaceChildren(el('p', { texto: 'Gerando cards com a IA. Pode levar até meio minuto.' }));
    if (ativo) desenhar();
    try {
      const r = await gerarUm(assuntoId, { chamar, aguardar: aguardarSincronizacao, sincronizar });
      painel.replaceChildren(
        el('p', { texto: r.cards.length ? `${plural(r.cards.length, 'card criado', 'cards criados')}.` : 'Nenhum card novo.' }),
        revelarCartas(r.cards),
        r.printsPendentes
          ? el('p', { texto: `${plural(r.printsPendentes, 'print ainda está sendo lida', 'prints ainda estão sendo lidas')}; gere de novo depois para incluí-las.` })
          : null,
      );
    } catch (e) {
      painel.replaceChildren(el('p', { classe: 'erro', role: 'alert', texto: e.message || 'Não foi possível gerar a revisão.' }));
    } finally {
      gerando = false;
      if (ativo) desenhar();
    }
  }

  // Enquanto uma nota está sendo digitada, a tela não é refeita (o campo perderia o foco).
  const digitando = () => document.activeElement?.tagName === 'TEXTAREA' && alvo.contains(document.activeElement);

  async function reordenar(notas, de, para) {
    if (para < 0 || para >= notas.length) return;
    const mudancas = novaOrdem(notas, de, para);
    for (const m of mudancas) await salvar('notas', m).catch(() => aviso('Não foi possível reordenar.', 'erro'));
  }

  async function criarNota(assuntoId, notas) {
    try {
      const ordem = notas.reduce((max, n) => Math.max(max, n.ordem ?? 0), -1) + 1;
      const idNova = uuid();
      focarNova = idNova; // definido antes do salvar: a redesenhada que ele dispara já abre a nota
      await salvar('notas', { id: idNova, assunto_id: assuntoId, texto: '', ordem });
      await salvar('atividade', { id: diaLocal(new Date()) }).catch(() => {});
    } catch {
      aviso('Não foi possível criar a nota.', 'erro');
    }
  }

  async function desenhar() {
    const minha = ++versao;
    const dados = await carregar(params.id);
    if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;
    const { assunto, todosAssuntos } = dados;
    if (!assunto) {
      alvo.replaceChildren(el('p', { classe: 'vazio', texto: 'Assunto não encontrado.' }));
      return;
    }
    const itensPrint = (await Promise.all(dados.prints.map(async (p) => ({
      id: p.id, pendente: !!p.pendente, texto_extraido: p.texto_extraido, src: await srcDoPrint(p, urls),
    })))).filter((p) => p.src);
    // Depois do await: renderização mais nova ou tela fechada não pode pintar por cima.
    if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;
    ultimoPrints = dados.prints;
    // Só consome quando a nota já está nos dados: uma renderização antiga não gasta o foco.
    const idFocar = dados.notas.some((n) => n.id === focarNova) ? focarNova : null;
    if (idFocar) focarNova = null;
    const areaPilha = el('div', { classe: 'pilha-area' });
    montarPilha(areaPilha, itensPrint, {
      aoAbrir: (i) => abrirVisualizador(itensPrint, i, { aoApagar: (p) => apagarPrint(p).catch(() => aviso('Não foi possível apagar o print.', 'erro')) }),
    });
    alvo.replaceChildren(
      el('div', { classe: 'assunto-cab' }, [
        el('a', { href: '#materia/' + encodeURIComponent(assunto.materia_id), texto: '← Matéria' }),
        campoTitulo(assunto),
        el('button', { type: 'button', classe: 'btn-sec', texto: gerando ? 'Gerando…' : 'Gerar revisão', disabled: gerando, onclick: () => gerarRevisao(assunto.id) }),
        el('button', { type: 'button', classe: 'btn-sec perigo', texto: 'Apagar assunto', onclick: () => apagarAssunto(assunto, dados.notas, dados.prints) }),
      ]),
      painel,
      secaoEtiquetas(assunto, todosAssuntos),
      el('section', { classe: 'notas', 'aria-label': 'Notas' }, [
        el('div', { classe: 'bloco-t' }, [
          el('h3', { texto: 'Notas' }),
          el('button', { type: 'button', classe: 'btn-sec', texto: 'Nova nota', onclick: () => criarNota(assunto.id, dados.notas) }),
        ]),
        ...dados.notas.map((n, i) => linhaNota(n, i, dados.notas.length, {
          pendentes,
          reordenar: (de, para) => reordenar(dados.notas, de, para),
          arrastar,
          focar: n.id === idFocar,
        })),
      ]),
      el('section', { classe: 'prints', 'aria-label': 'Prints' }, [
        el('div', { classe: 'bloco-t' }, [
          el('h3', { texto: 'Prints' }),
          el('label', { classe: 'btn-sec arquivo' }, [
            'Adicionar imagens',
            el('input', {
              type: 'file', accept: 'image/*', multiple: true, classe: 'sr-only',
              onchange: (e) => {
                const arquivos = [...e.target.files];
                e.target.value = '';
                adicionarImagens(assunto.id, arquivos, dados.prints);
              },
            }),
          ]),
        ]),
        el('p', { classe: 'dica-colar', texto: 'Cole com Ctrl+V ou arraste imagens para cá.' }),
        areaPilha,
      ]),
    );
  }

  await desenhar();
  parar.push(aoMudar(() => {
    if (digitando()) { redesenharAoSair = true; return; }
    desenhar();
  }));
  // alvo (#tela) é reaproveitado por todas as telas: o ouvinte precisa sair na limpeza.
  const aoSairDoCampo = () => {
    if (!redesenharAoSair) return;
    setTimeout(() => {
      if (redesenharAoSair && !digitando()) {
        redesenharAoSair = false;
        desenhar();
      }
    }, 0);
  };
  alvo.addEventListener('focusout', aoSairDoCampo);

  // Texto digitado não pode se perder se a aba for ocultada ou o app fechado.
  const descarregar = () => { for (const flush of [...pendentes]) flush(); };
  const aoOcultar = () => { if (document.visibilityState === 'hidden') descarregar(); };
  document.addEventListener('visibilitychange', aoOcultar);
  window.addEventListener('pagehide', descarregar);

  // Ctrl+V e arrastar imagens: só enquanto esta tela está montada.
  const aoColar = (e) => {
    if (!temImagem(e.clipboardData?.files)) return; // texto segue o caminho normal
    e.preventDefault();
    if (params.id) adicionarImagens(params.id, e.clipboardData.files, ultimoPrints);
  };
  const aoSoltar = (e) => {
    if (!temImagem(e.dataTransfer?.files)) return;
    e.preventDefault();
    adicionarImagens(params.id, e.dataTransfer.files, ultimoPrints);
  };
  const aoArrastar = (e) => { if (temImagem(e.dataTransfer?.files)) e.preventDefault(); };
  window.addEventListener('paste', aoColar);
  window.addEventListener('dragover', aoArrastar);
  window.addEventListener('drop', aoSoltar);

  return () => {
    ativo = false;
    alvo.removeEventListener('focusout', aoSairDoCampo);
    document.removeEventListener('visibilitychange', aoOcultar);
    window.removeEventListener('pagehide', descarregar);
    window.removeEventListener('paste', aoColar);
    window.removeEventListener('dragover', aoArrastar);
    window.removeEventListener('drop', aoSoltar);
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    // Envia o que ainda estava no temporizador antes de sair da tela.
    for (const flush of [...pendentes]) flush();
    parar.forEach((f) => f());
  };
}
