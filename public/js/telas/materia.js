// Tela Matéria: cabeçalho (nome, cor, apagar) e um bloco por assunto, como no protótipo:
// título, etiquetas, as duas primeiras notas e a pilha de prints (clicar abre o assunto).
import * as db from '../dados/db.js';
import { salvar, apagar, aoMudar, sincronizar, aguardarSincronizacao } from '../dados/sync.js';
import { chamar } from '../dados/api.js';
import { gerarVarios } from '../logica/gerar-revisao.js';
import { assuntosParaGerar } from '../logica/revisao.js';
import { revelarCartas } from '../ui/revelacao.js';
import { el, corSegura, plural } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { montarPilha } from '../ui/pilha.js';
import { renderMarcacao } from '../logica/marcacao.js';
import { diaLocal } from './inicio-dados.js';
import { srcDoPrint, lerEtiquetas } from './assunto.js';

export const id = 'materia';

const vivos = (lista) => lista.filter((l) => l.apagado_em == null);
const porOrdem = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0);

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

async function blocoAssunto(a, dados, urls) {
  const href = `#assunto/${encodeURIComponent(a.id)}`;
  const notas = dados.notas.filter((n) => n.assunto_id === a.id).sort(porOrdem);
  const prints = await Promise.all(dados.prints
    .filter((p) => p.assunto_id === a.id)
    .sort(porOrdem)
    .map(async (p) => ({ id: p.id, pendente: !!p.pendente, texto_extraido: p.texto_extraido, src: await srcDoPrint(p, urls) })));

  const pilhaArea = el('div', { classe: 'bloco-pilha' });
  montarPilha(pilhaArea, prints.filter((p) => p.src), { espalhar: false, aoAbrir: () => { location.hash = href; } });

  return el('article', { classe: 'assunto-bloco' }, [
    el('div', { classe: 'assunto-bloco-texto' }, [
      el('h3', {}, [el('a', { href, texto: a.titulo || 'Sem título' })]),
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
}

export async function montar(alvo, params = {}) {
  let ativo = true;
  let versao = 0;
  const urls = new Map();
  // Painel da geração: persiste entre redesenhos e é recolocado em cada desenho.
  const painel = el('div', { classe: 'gerar-painel', 'aria-live': 'polite' });
  let gerando = false;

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
    const assuntos = dados.assuntos.filter((a) => a.materia_id === materia.id).sort((a, b) => (a.criado_em ?? 0) - (b.criado_em ?? 0));
    const blocos = await Promise.all(assuntos.map((a) => blocoAssunto(a, dados, urls)));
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
  }

  async function criarAssunto(materiaId) {
    try {
      const linha = await salvar('assuntos', { materia_id: materiaId, titulo: 'Novo assunto', etiquetas: '[]' });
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
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  };
}
