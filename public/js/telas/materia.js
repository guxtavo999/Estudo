// Tela Matéria: cabeçalho (nome, cor, apagar) e um bloco por assunto, como no protótipo:
// título, etiquetas, as duas primeiras notas e a pilha de prints (clicar abre a prévia em tela cheia).
import * as db from '../dados/db.js';
import { salvar, apagar, aoMudar, sincronizar, aguardarSincronizacao } from '../dados/sync.js';
import { chamar } from '../dados/api.js';
import { gerarVarios } from '../logica/gerar-revisao.js';
import { assuntosParaGerar } from '../logica/revisao.js';
import { revelarCartas } from '../ui/revelacao.js';
import { el, corSegura, plural } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { montarPilha } from '../ui/pilha.js';
import { abrirVisualizador } from '../ui/visualizador.js';
import { renderMarcacao } from '../logica/marcacao.js';
import { diaLocal } from './inicio-dados.js';
import { srcDoPrint, lerEtiquetas, novaOrdem } from './assunto.js';

export const id = 'materia';

const vivos = (lista) => lista.filter((l) => l.apagado_em == null);
const porOrdem = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0);

// Assuntos antigos têm todos ordem 0: o desempate mantém a ordem de criação.
export const ordenarAssuntos = (lista) => [...lista].sort((a, b) => porOrdem(a, b) || (a.criado_em ?? 0) - (b.criado_em ?? 0));
export const proximaOrdem = (lista) => lista.reduce((max, a) => Math.max(max, a.ordem ?? 0), -1) + 1;

async function carregar() {
  const [materias, assuntos, notas, prints, cards] = await Promise.all(
    ['materias', 'assuntos', 'notas', 'prints', 'cards'].map((e) => db.todos(e)),
  );
  return { materias: vivos(materias), assuntos: vivos(assuntos), notas: vivos(notas), prints: vivos(prints), cards: vivos(cards) };
}

// Nota como folha pautada. O HTML vem só de renderMarcacao (texto do usuário já escapado).
function notaDoBloco(nota) {
  const corpo = el('div', { classe: 'nota-texto' });
  corpo.innerHTML = renderMarcacao(nota.texto ?? '');
  return el('div', { classe: 'nota' }, [corpo]);
}

async function blocoAssunto(a, dados, urls, { i, total, reordenar, arrastar, verPrints }) {
  const href = `#assunto/${encodeURIComponent(a.id)}`;
  const notas = dados.notas.filter((n) => n.assunto_id === a.id).sort(porOrdem);
  const prints = await Promise.all(dados.prints
    .filter((p) => p.assunto_id === a.id)
    .sort(porOrdem)
    .map(async (p) => ({ id: p.id, pendente: !!p.pendente, texto_extraido: p.texto_extraido, src: await srcDoPrint(p, urls) })));

  const pilhaArea = el('div', { classe: 'bloco-pilha' });
  const comImagem = prints.filter((p) => p.src);
  montarPilha(pilhaArea, comImagem, { aoAbrir: () => verPrints(comImagem) });

  const mover = (sentido, texto, rotulo, para, disabled) => el('button', {
    type: 'button', classe: 'nota-mover', texto, disabled, 'data-foco': `${sentido}:${a.id}`,
    'aria-label': `${rotulo} assunto ${a.titulo || 'Sem título'}`, onclick: () => reordenar(i, para),
  });

  const bloco = el('article', { classe: 'assunto-bloco', draggable: 'true' }, [
    el('div', { classe: 'assunto-bloco-texto' }, [
      el('div', { classe: 'assunto-bloco-cab' }, [
        el('h3', {}, [el('a', { href, texto: a.titulo || 'Sem título' })]),
        mover('subir', '↑', 'Subir', i - 1, i === 0),
        mover('descer', '↓', 'Descer', i + 1, i === total - 1),
      ]),
      lerEtiquetas(a.etiquetas).length
        ? el('div', { classe: 'etq' }, lerEtiquetas(a.etiquetas).map((t) => el('button', { type: 'button', classe: 'etq-tag', 'data-etiqueta': t, 'aria-label': `Buscar etiqueta ${t}`, texto: '#' + t })))
        : null,
      // Prévia de altura fixa; o assunto aberto mostra tudo. tabindex: rolar pelo teclado.
      notas.length
        ? el('div', { classe: 'bloco-notas', tabindex: '0', role: 'region', 'aria-label': `Notas de ${a.titulo || 'Sem título'}` }, notas.slice(0, 2).map(notaDoBloco))
        : null,
      notas.length > 2 ? el('a', { classe: 'mais-notas', href, texto: `+ ${plural(notas.length - 2, 'nota', 'notas')}` }) : null,
    ]),
    pilhaArea,
  ]);
  // Só o arrasto do próprio bloco conta: imagem ou link arrastados de dentro dele não reordenam.
  bloco.addEventListener('dragstart', (e) => {
    if (e.target !== bloco) return;
    arrastar.de = i;
    e.dataTransfer?.setData('text/plain', a.id);
  });
  bloco.addEventListener('dragend', () => { arrastar.de = null; });
  bloco.addEventListener('dragover', (e) => { if (arrastar.de != null) e.preventDefault(); });
  bloco.addEventListener('drop', (e) => {
    if (arrastar.de == null) return;
    e.preventDefault();
    reordenar(arrastar.de, i);
    arrastar.de = null;
  });
  return bloco;
}

export async function montar(alvo, params = {}) {
  let ativo = true;
  let versao = 0;
  const urls = new Map();
  // Painel da geração: persiste entre redesenhos e é recolocado em cada desenho.
  const painel = el('div', { classe: 'gerar-painel', 'aria-live': 'polite' });
  let gerando = false;
  const arrastar = { de: null };
  let fecharPrevia = null;
  // Sem aoApagar: a prévia é só leitura; apagar fica dentro do assunto.
  const verPrints = (prints) => { fecharPrevia = abrirVisualizador(prints, 0); };

  async function reordenar(assuntos, de, para) {
    if (de === para || para < 0 || para >= assuntos.length) return;
    try {
      for (const mudanca of novaOrdem(assuntos, de, para)) await salvar('assuntos', mudanca);
    } catch {
      aviso('Não foi possível reordenar.', 'erro');
    }
  }

  // Até 3 assuntos com menos cards, um pedido por vez. Para no limite diário e na configuração ausente.
  async function gerarRevisaoMateria(materiaId) {
    if (gerando) return;
    gerando = true; // antes de qualquer await: um segundo clique não inicia outra rodada
    if (ativo) desenhar();
    try {
      const dados = await carregar();
      const escolhidos = assuntosParaGerar(dados.assuntos, dados.cards, materiaId);
      if (escolhidos.length === 0) {
        painel.replaceChildren(el('p', { texto: 'Esta matéria ainda não tem assuntos para gerar revisão.' }));
        return;
      }
      const resultado = await gerarVarios(escolhidos, {
        continuar: () => ativo,
        chamar,
        aguardar: aguardarSincronizacao,
        sincronizar,
        aoProgresso: ({ atual, total, assuntoId }) => {
          const titulo = dados.assuntos.find((a) => a.id === assuntoId)?.titulo ?? '';
          painel.replaceChildren(el('p', { texto: `Gerando revisão do assunto ${atual} de ${total}${titulo ? `: ${titulo}` : ''}…` }));
        },
      });
      const cards = resultado.feitos.flatMap((f) => f.cards);
      painel.replaceChildren(
        el('p', { texto: cards.length ? `${plural(cards.length, 'card criado', 'cards criados')} em ${plural(resultado.feitos.length, 'assunto', 'assuntos')}.` : 'Nenhum card novo.' }),
        revelarCartas(cards),
        resultado.falhas ? el('p', { classe: 'erro', role: 'alert', texto: `${plural(resultado.falhas, 'assunto falhou', 'assuntos falharam')}. Tente de novo.` }) : null,
        resultado.parou ? el('p', { classe: 'erro', role: 'alert', texto: resultado.parou.message }) : null,
      );
    } catch (e) {
      painel.replaceChildren(el('p', { classe: 'erro', role: 'alert', texto: e.message || 'Não foi possível gerar a revisão.' }));
    } finally {
      gerando = false;
      if (ativo) desenhar();
    }
  }

  async function desenhar() {
    const minha = ++versao;
    const dados = await carregar();
    if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;

    const materia = dados.materias.find((m) => m.id === params.id);
    if (!materia) {
      alvo.replaceChildren(el('p', { classe: 'vazio', texto: 'Matéria não encontrada.' }));
      return;
    }
    const assuntos = ordenarAssuntos(dados.assuntos.filter((a) => a.materia_id === materia.id));
    const blocos = await Promise.all(assuntos.map((a, i) => blocoAssunto(a, dados, urls, {
      i, total: assuntos.length, arrastar, verPrints, reordenar: (de, para) => reordenar(assuntos, de, para),
    })));
    if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;

    const nome = el('input', {
      classe: 'mat-nome', type: 'text', value: materia.nome, maxlength: '120', 'aria-label': 'Nome da matéria',
    });
    nome.addEventListener('change', () => {
      const novo = nome.value.trim();
      if (!novo) { nome.value = materia.nome; return; }
      salvar('materias', { id: materia.id, nome: novo }).catch(() => aviso('Não foi possível renomear.', 'erro'));
    });

    const cor = el('input', { type: 'color', value: corSegura(materia.cor), 'aria-label': 'Cor da matéria' });
    cor.addEventListener('change', () => {
      salvar('materias', { id: materia.id, cor: cor.value }).catch(() => aviso('Não foi possível trocar a cor.', 'erro'));
    });

    const foco = document.activeElement?.dataset?.foco; // o redesenho não pode tirar o foco do teclado
    alvo.replaceChildren(
      el('div', { classe: 'cab-mat' }, [
        el('div', { classe: 'cab-mat-texto' }, [
          el('p', { classe: 'oi', texto: 'Matéria' }),
          el('div', { classe: 'mat-titulo' }, [
            el('label', { classe: 'mat-cor' }, [el('span', { texto: 'Cor' }), cor]),
            nome,
          ]),
          el('p', { classe: 'dica-colar', texto: 'Toque no nome para renomear. Ao sair do campo, a mudança é salva.' }),
        ]),
        el('div', { classe: 'acoes' }, [
          el('button', { classe: 'btn-sec', type: 'button', texto: 'Novo assunto', onclick: () => criarAssunto(materia.id) }),
          el('button', { classe: 'btn-sec', type: 'button', texto: gerando ? 'Gerando…' : 'Gerar revisão', disabled: gerando, onclick: () => gerarRevisaoMateria(materia.id) }),
          el('button', { classe: 'btn-sec perigo', type: 'button', texto: 'Apagar matéria', onclick: () => apagarSeVazia(materia, assuntos.length) }),
        ]),
      ]),
      painel,
      blocos.length
        ? el('div', { classe: 'grade-assuntos' }, blocos)
        : el('p', { classe: 'vazio', texto: 'Nenhum assunto ainda. Crie o primeiro com "Novo assunto".' }),
    );
    if (foco) {
      const [sentido, idAssunto] = foco.split(':');
      const outro = sentido === 'subir' ? 'descer' : 'subir';
      // No topo ou no fim o botão usado fica desabilitado: o foco vai para o par dele.
      const botao = [foco, `${outro}:${idAssunto}`]
        .map((f) => alvo.querySelector(`[data-foco="${CSS.escape(f)}"]:not(:disabled)`))
        .find(Boolean);
      botao?.focus();
    }
  }

  async function criarAssunto(materiaId) {
    try {
      const daMateria = (await carregar()).assuntos.filter((a) => a.materia_id === materiaId);
      const linha = await salvar('assuntos', { materia_id: materiaId, titulo: 'Novo assunto', etiquetas: '[]', ordem: proximaOrdem(daMateria) });
      await salvar('atividade', { id: diaLocal(new Date()) }).catch(() => {});
      location.hash = `#assunto/${encodeURIComponent(linha.id)}`;
    } catch {
      aviso('Não foi possível criar o assunto.', 'erro');
    }
  }

  async function apagarSeVazia(materia, quantosAssuntos) {
    if (quantosAssuntos > 0) {
      aviso('Apague ou mova os assuntos antes de apagar a matéria.', 'erro');
      return;
    }
    if (!window.confirm(`Apagar a matéria "${materia.nome}"? Essa ação não pode ser desfeita.`)) return;
    try {
      await apagar('materias', materia.id);
      location.hash = '#inicio';
    } catch {
      aviso('Não foi possível apagar a matéria.', 'erro');
    }
  }

  await desenhar();
  const parar = aoMudar(() => desenhar());
  return () => {
    ativo = false;
    parar();
    // O visualizador mora no body: sem isto, "voltar" deixaria a prévia por cima da outra tela.
    if (document.querySelector('.visualizador')) fecharPrevia?.();
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  };
}
