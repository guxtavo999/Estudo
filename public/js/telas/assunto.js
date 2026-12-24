// Tela Assunto: título, etiquetas, notas (autosave e reordenação), prints (colar, enviar, ver) e anexos em PDF.
import * as db from '../dados/db.js';
import { salvar, apagar, aoMudar, enviarPrint, sincronizar, aguardarSincronizacao } from '../dados/sync.js';
import { chamar, SemRede } from '../dados/api.js';
import { gerarUm } from '../logica/gerar-revisao.js';
import { revelarCartas } from '../ui/revelacao.js';
import { el, plural } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { renderMarcacao, marcar } from '../logica/marcacao.js';
import { reduzirImagem, ImagemIlegivel } from '../logica/imagem.js';
import { erroDoPdf, formatarTamanho } from '../logica/anexos.js';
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
  const [assuntos, notas, prints, anexos] = await Promise.all(['assuntos', 'notas', 'prints', 'anexos'].map((e) => db.todos(e)));
  const assunto = vivos(assuntos).find((a) => a.id === assuntoId) ?? null;
  return {
    assunto,
    todosAssuntos: vivos(assuntos),
    notas: vivos(notas).filter((n) => n.assunto_id === assuntoId).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    prints: vivos(prints).filter((p) => p.assunto_id === assuntoId).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    anexos: vivos(anexos).filter((a) => a.assunto_id === assuntoId).sort((a, b) => (a.criado_em ?? 0) - (b.criado_em ?? 0)),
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

// Nota vazia (ou só espaços) some sem perguntar; com texto, pede confirmação.
export const precisaConfirmar = (texto) => !!texto && texto.trim() !== '';

// O textarea não cresce sozinho; sem isto a nota longa vira uma janelinha com rolagem.
export function ajustarAltura(campo) {
  const y = globalThis.scrollY; // zerar a altura encolhe a página e pode fazer a rolagem pular
  campo.style.height = 'auto';
  campo.style.height = `${campo.scrollHeight}px`;
  globalThis.scrollTo?.(0, y);
}

// Botões de cor e grifo: aplicam os marcadores no trecho selecionado do campo.
function barraDeMarcacao(campo) {
  const botao = (tipo, rotulo) => el('button', {
    type: 'button', classe: `marcar-${tipo}`, texto: rotulo,
    // Sem isto o clique tira o foco do campo e a seleção se perde.
    onmousedown: (e) => e.preventDefault(),
    onclick: () => {
      const r = marcar(campo.value, campo.selectionStart, campo.selectionEnd, tipo);
      if (r.texto === campo.value) {
        aviso('Selecione uma palavra primeiro.', 'erro');
        return;
      }
      campo.value = r.texto;
      campo.focus();
      campo.setSelectionRange(r.inicio, r.fim);
      campo.dispatchEvent(new Event('input')); // dispara o autosave
    },
  });
  return el('div', { classe: 'nota-marcar', role: 'group', 'aria-label': 'Cor e grifo' },
    [botao('vermelho', 'Vermelho'), botao('azul', 'Azul'), botao('grifo', 'Grifar')]);
}

// Uma nota: área de leitura (marcação renderizada) que vira campo de texto ao clicar.
// Autosave 600 ms depois da última tecla; `pendentes` guarda o envio que ainda não saiu.
function linhaNota(nota, i, total, { pendentes, reordenar, apagarNota, arrastar, focar = false }) {
  const campo = el('textarea', { classe: 'nota-campo', rows: '3', 'aria-label': `Texto da nota ${i + 1}` });
  campo.value = nota.texto ?? '';
  const editor = el('div', { classe: 'nota-editor', hidden: true }, [barraDeMarcacao(campo), campo]);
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
    editor.hidden = false;
    ajustarAltura(campo); // só depois de visível: escondido, o scrollHeight é 0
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
    ajustarAltura(campo);
    clearTimeout(timer);
    pendentes.add(flush);
    timer = setTimeout(gravarTexto, AUTOSAVE_MS);
  });
  // Sair do editor inteiro grava; passar do texto para os botões (Tab) não conta como sair.
  editor.addEventListener('focusout', (e) => { if (!editor.contains(e.relatedTarget)) gravarTexto(); });

  const subir = el('button', { type: 'button', classe: 'nota-mover', 'aria-label': `Subir nota ${i + 1}`, texto: '↑', disabled: i === 0, onclick: () => reordenar(i, i - 1) });
  const descer = el('button', { type: 'button', classe: 'nota-mover', 'aria-label': `Descer nota ${i + 1}`, texto: '↓', disabled: i === total - 1, onclick: () => reordenar(i, i + 1) });

  const apagarEstaNota = async () => {
    // Solta o autosave pendente: depois de apagada, o temporizador não pode devolver o texto.
    clearTimeout(timer);
    timer = null;
    pendentes.delete(flush);
    if (precisaConfirmar(campo.value) && !window.confirm('Apagar esta nota? Essa ação não pode ser desfeita.')) {
      gravarTexto(); // desistiu: o que foi digitado continua salvo
      return;
    }
    await apagarNota(nota);
  };
  const apagarBotao = el('button', { type: 'button', classe: 'nota-apagar', 'aria-label': `Apagar nota ${i + 1}`, texto: 'Apagar', onclick: apagarEstaNota });

  const linha = el('div', { classe: 'nota', draggable: 'true', 'data-nota': nota.id }, [leitura, editor, el('div', { classe: 'nota-acoes' }, [apagarBotao, subir, descer])]);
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

async function apagarAssunto(assunto, notas, prints, anexos) {
  if (!window.confirm(`Apagar o assunto "${assunto.titulo}", com suas notas, prints e anexos? Essa ação não pode ser desfeita.`)) return;
  // O assunto sai primeiro: some da tela mesmo que as notas ou prints falhem depois.
  try {
    await apagar('assuntos', assunto.id);
  } catch {
    aviso('Não foi possível apagar o assunto.', 'erro');
    return;
  }
  location.hash = `#materia/${encodeURIComponent(assunto.materia_id)}`;
  let falhas = 0;
  for (const item of [...notas.map((n) => () => apagar('notas', n.id)), ...prints.map((p) => () => apagarPrint(p)), ...anexos.map((a) => () => apagar('anexos', a.id))]) {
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

// Seção de anexos: PDFs de estudo deste assunto. O envio é direto (sem fila offline); `enviando` trava um segundo envio.
function secaoAnexos(anexos, { enviando, anexar }) {
  const entrada = el('input', {
    type: 'file', accept: 'application/pdf', classe: 'sr-only', disabled: enviando,
    onchange: (e) => {
      const arquivo = e.target.files[0];
      e.target.value = '';
      if (arquivo) anexar(arquivo);
    },
  });
  return el('section', { classe: 'anexos', 'aria-label': 'Anexos' }, [
    el('div', { classe: 'bloco-t' }, [
      el('h3', { texto: 'Anexos' }),
      el('label', { classe: 'btn-sec arquivo' }, [enviando ? 'Enviando…' : 'Anexar PDF', entrada]),
    ]),
    anexos.length
      ? el('ul', { classe: 'anexos-lista' }, anexos.map((a) => el('li', { classe: 'anexo' }, [
          el('span', { classe: 'anexo-nome', texto: a.arquivo_nome }),
          el('span', { classe: 'anexo-tamanho', texto: formatarTamanho(a.arquivo_bytes ?? 0) }),
          el('a', {
            classe: 'btn-sec', href: `./api/anexos/${encodeURIComponent(a.id)}/arquivo`, target: '_blank', rel: 'noopener',
            'aria-label': `Abrir ${a.arquivo_nome}`, texto: 'Abrir',
          }),
          el('button', {
            type: 'button', classe: 'btn-sec perigo', 'aria-label': `Apagar ${a.arquivo_nome}`, texto: 'Apagar',
            onclick: () => {
              if (!window.confirm(`Apagar o anexo "${a.arquivo_nome}"?`)) return;
              apagar('anexos', a.id).catch(() => aviso('Não foi possível apagar o anexo.', 'erro'));
            },
          }),
        ])))
      : el('p', { classe: 'dica-colar', texto: 'Nenhum PDF anexado.' }),
  ]);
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
  let enviandoAnexo = false;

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
  const digitando = () => !!document.activeElement?.closest('.nota-editor') && alvo.contains(document.activeElement);

  async function reordenar(notas, de, para) {
    if (para < 0 || para >= notas.length) return;
    const mudancas = novaOrdem(notas, de, para);
    for (const m of mudancas) await salvar('notas', m).catch(() => aviso('Não foi possível reordenar.', 'erro'));
  }

  // Sobe um PDF por vez, direto ao servidor. A linha local entra com o que o servidor devolveu (inclui o rev).
  async function anexarPdf(assuntoId, arquivo) {
    if (enviandoAnexo) return;
    const erro = erroDoPdf(arquivo);
    if (erro) { aviso(erro, 'erro'); return; }
    enviandoAnexo = true;
    if (ativo) desenhar();
    try {
      const formulario = new FormData();
      formulario.append('id', uuid());
      formulario.append('assunto_id', assuntoId);
      formulario.append('nome', arquivo.name);
      formulario.append('arquivo', arquivo, arquivo.name);
      const resposta = await chamar('./api/anexos', { metodo: 'POST', formulario });
      await db.gravarLocal('anexos', [resposta.anexo]);
    } catch (e) {
      aviso(e instanceof SemRede ? 'Sem conexão, tente de novo.' : (e.message || 'Não foi possível anexar o PDF.'), 'erro');
    } finally {
      enviandoAnexo = false;
      if (ativo) {
        if (digitando()) redesenharAoSair = true;
        else desenhar();
      }
    }
  }

  const apagarNota = (nota) => apagar('notas', nota.id).catch(() => aviso('Não foi possível apagar a nota.', 'erro'));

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
      aberta: true,
      aoAbrir: (i) => abrirVisualizador(itensPrint, i, { aoApagar: (p) => apagarPrint(p).catch(() => aviso('Não foi possível apagar o print.', 'erro')) }),
    });
    alvo.replaceChildren(
      el('div', { classe: 'assunto-cab' }, [
        el('a', { href: '#materia/' + encodeURIComponent(assunto.materia_id), texto: '← Matéria' }),
        campoTitulo(assunto),
        el('button', { type: 'button', classe: 'btn-sec', texto: gerando ? 'Gerando…' : 'Gerar revisão', disabled: gerando, onclick: () => gerarRevisao(assunto.id) }),
        el('button', { type: 'button', classe: 'btn-sec perigo', texto: 'Apagar assunto', onclick: () => apagarAssunto(assunto, dados.notas, dados.prints, dados.anexos) }),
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
          apagarNota,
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
      secaoAnexos(dados.anexos, { enviando: enviandoAnexo, anexar: (arquivo) => anexarPdf(assunto.id, arquivo) }),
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
