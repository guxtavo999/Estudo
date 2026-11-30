// Tela Revisão: fila do dia (snapshot ao abrir), carta que vira em 3D, questões de múltipla escolha,
// Errei/Difícil/Acertei (1/2/3), Espaço para virar, edição e apagar pelo menu da carta.
import * as db from '../dados/db.js';
import { salvar, apagar, aoMudar } from '../dados/sync.js';
import { el, plural } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { confete } from '../ui/efeitos.js';
import { responder, previsao } from '../logica/agenda.js';
import { calcularSequencia } from '../logica/sequencia.js';
import { cartasDoBaralho, conteudoDaCarta } from '../logica/revisao.js';
import { diaLocal } from './inicio-dados.js';

export const id = 'revisao';

const NOTA_DA_TECLA = { 1: 'errei', 2: 'dificil', 3: 'acertei' };
const ROTULO = { errei: 'Errei', dificil: 'Difícil', acertei: 'Acertei' };

const vivos = (lista) => lista.filter((l) => l.apagado_em == null);

async function carregar(params) {
  const [cards, assuntos] = await Promise.all(['cards', 'assuntos'].map((e) => db.todos(e)));
  return cartasDoBaralho(cards, {
    agora: Date.now(),
    assuntos: vivos(assuntos),
    materiaId: params.materia ?? null,
    assuntoId: params.assunto ?? null,
  });
}

// "Card criado pela IA a partir de N notas e M prints deste assunto", quando o card tem origem.
function textoOrigem(card) {
  let origem = null;
  try {
    origem = card.origem ? JSON.parse(card.origem) : null;
  } catch {
    origem = null;
  }
  if (!origem) return null;
  return `Card criado pela IA a partir de ${plural(Number(origem.notas ?? 0), 'nota', 'notas')} e ${plural(Number(origem.prints ?? 0), 'print', 'prints')} deste assunto`;
}

export async function montar(alvo, params = {}) {
  let ativo = true;
  // Depois de cada await: a tela pode ter sido trocada (navegação ou login) enquanto a IA/IndexedDB respondia.
  const vigente = () => ativo && (!params.vigente || params.vigente());
  let fila = await carregar(params);
  if (!vigente()) return;
  let total = fila.length; // snapshot: a fila não encolhe nem cresce durante a sessão
  let idx = 0;
  let acertos = 0;
  let virada = false;
  let escolha = null; // índice da alternativa escolhida (questão)
  let pendente = false; // uma resposta por vez
  let celebrou = false;
  let menuAberto = false;
  let editando = false;

  const atual = () => fila[idx];
  const conteudoAtual = () => conteudoDaCarta(atual());
  const ehQuestao = () => conteudoAtual().tipo === 'questao';
  const podeResponder = () => virada && (!ehQuestao() || escolha !== null);

  function virar() {
    if (virada) return;
    virada = true;
    desenhar();
  }

  function escolherAlternativa(i) {
    if (escolha !== null) return;
    escolha = i;
    virada = true;
    desenhar();
  }

  async function responderCarta(nota) {
    if (pendente || !podeResponder()) return;
    pendente = true;
    const card = atual();
    try {
      const hoje = new Date();
      const hojeDia = diaLocal(hoje);
      const agendado = responder(card, nota, hoje);
      const dias = vivos(await db.todos('atividade')).map((a) => a.id);
      if (!vigente()) return;
      const antes = calcularSequencia(dias, hojeDia);
      await salvar('cards', { id: card.id, ...agendado });
      if (!vigente()) return;
      if (!dias.includes(hojeDia)) await salvar('atividade', { id: hojeDia }).catch(() => {});
      if (!vigente()) return;
      const depois = calcularSequencia([...dias, hojeDia], hojeDia);
      if (nota === 'acertei' || (ehQuestao() && escolha === conteudoAtual().correta)) acertos++;
      if (depois.atual > antes.recorde && depois.atual > 1) confete(120);
      idx++;
      virada = false;
      escolha = null;
      menuAberto = false;
    } catch {
      aviso('Não foi possível salvar a resposta. Tente de novo.', 'erro');
    } finally {
      pendente = false;
    }
    if (vigente()) desenhar();
  }

  // Alternativas de uma questão: antes de escolher são botões; depois mostram certa e errada.
  function alternativas(conteudo) {
    return el('ol', { classe: 'alternativas' }, conteudo.alternativas.map((texto, i) => {
      const certa = i === conteudo.correta;
      const marcada = escolha === i;
      const classes = ['alt'];
      if (escolha !== null && certa) classes.push('certa');
      if (escolha !== null && marcada && !certa) classes.push('errada');
      return el('li', {}, [el('button', {
        type: 'button',
        classe: classes.join(' '),
        disabled: escolha !== null,
        onclick: (e) => { e.stopPropagation(); escolherAlternativa(i); },
        texto,
      })]);
    }));
  }

  function faces(c, conteudo) {
    const origem = textoOrigem(c);
    if (conteudo.tipo === 'flashcard') {
      return [
        el('div', { classe: 'face frente' }, [
          el('small', { texto: 'Frente' }),
          el('h2', { texto: conteudo.frente }),
          el('div', { classe: 'vire', texto: 'Toque ou aperte Espaço para virar' }),
        ]),
        el('div', { classe: 'face verso' }, [
          el('small', { texto: 'Resposta' }),
          el('p', { texto: conteudo.verso }),
          origem ? el('div', { classe: 'vire', texto: origem }) : null,
        ]),
      ];
    }
    const acertou = escolha === conteudo.correta;
    return [
      el('div', { classe: 'face frente' }, [
        el('small', { texto: 'Questão' }),
        el('h2', { texto: conteudo.enunciado }),
        alternativas(conteudo),
      ]),
      el('div', { classe: 'face verso' }, [
        el('small', { texto: escolha === null ? 'Resposta' : acertou ? 'Você acertou' : 'Você errou' }),
        el('p', { texto: conteudo.explicacao || `A certa é: ${conteudo.alternativas[conteudo.correta]}` }),
        origem ? el('div', { classe: 'vire', texto: origem }) : null,
      ]),
    ];
  }

  function botoesDeNota(c) {
    const previsoes = previsao(c);
    return el('div', { classe: 'respostas' }, ['errei', 'dificil', 'acertei'].map((nota) => el('button', {
      type: 'button',
      classe: nota,
      disabled: pendente,
      onclick: () => responderCarta(nota),
    }, [ROTULO[nota], el('span', { texto: previsoes[nota] })])));
  }

  // Menu da carta: editar o texto ou apagar. Apagar tira a carta da fila da sessão e do banco (sincroniza).
  function menuDaCarta() {
    const botao = el('button', {
      type: 'button', classe: 'rev-menu-btn', 'aria-label': 'Opções da carta', 'aria-expanded': String(menuAberto),
      texto: '⋯', onclick: () => { menuAberto = !menuAberto; desenhar(); },
    });
    if (!menuAberto) return el('div', { classe: 'rev-menu' }, [botao]);
    return el('div', { classe: 'rev-menu' }, [botao, el('div', { classe: 'rev-menu-lista' }, [
      el('button', { type: 'button', texto: 'Editar carta', onclick: () => { menuAberto = false; editando = true; desenhar(); } }),
      el('button', { type: 'button', classe: 'perigo', texto: 'Apagar carta', onclick: () => apagarCarta() }),
    ])]);
  }

  async function apagarCarta() {
    const c = atual();
    if (!window.confirm('Apagar esta carta? Essa ação não pode ser desfeita.')) return;
    try {
      await apagar('cards', c.id);
    } catch {
      aviso('Não foi possível apagar a carta.', 'erro');
      return;
    }
    if (!vigente()) return;
    fila.splice(idx, 1);
    total--;
    virada = false;
    escolha = null;
    menuAberto = false;
    desenhar();
  }

  // Formulário de edição: frente/verso ou enunciado, alternativas, correta e explicação.
  function formularioEdicao() {
    const c = atual();
    const conteudo = conteudoAtual();
    const campo = (rotulo, valor, tipo = 'textarea') => el('label', { classe: 'rev-campo' }, [
      el('span', { texto: rotulo }),
      tipo === 'textarea' ? el('textarea', { rows: '3', 'data-campo': rotulo, texto: valor }) : el('input', { type: 'text', value: valor, 'data-campo': rotulo }),
    ]);
    const entradas = conteudo.tipo === 'flashcard'
      ? [campo('Frente', conteudo.frente), campo('Verso', conteudo.verso)]
      : [
          campo('Enunciado', conteudo.enunciado),
          ...conteudo.alternativas.map((a, i) => campo(`Alternativa ${i + 1}`, a, 'input')),
          campo('Explicação', conteudo.explicacao),
        ];
    const form = el('form', { classe: 'rev-editar' }, [
      ...entradas,
      el('div', { classe: 'acoes' }, [
        el('button', { type: 'submit', classe: 'btn', texto: 'Salvar carta' }),
        el('button', { type: 'button', classe: 'btn-sec', texto: 'Cancelar', onclick: () => { editando = false; desenhar(); } }),
      ]),
    ]);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const valores = [...form.querySelectorAll('[data-campo]')].map((f) => f.value.trim());
      salvarEdicao(c, conteudo, valores);
    });
    return el('div', { classe: 'rev-corpo' }, [form]);
  }

  async function salvarEdicao(c, conteudo, valores) {
    let novo;
    if (conteudo.tipo === 'flashcard') {
      if (!valores[0] || !valores[1]) { aviso('Frente e verso não podem ficar vazios.', 'erro'); return; }
      novo = { frente: valores[0], verso: valores[1] };
    } else {
      const alternativas = valores.slice(1, 5);
      if (!valores[0] || alternativas.some((a) => !a)) { aviso('Enunciado e as quatro alternativas não podem ficar vazios.', 'erro'); return; }
      novo = { enunciado: valores[0], alternativas, correta: conteudo.correta, explicacao: valores[5] ?? '' };
    }
    const conteudoJson = JSON.stringify(novo);
    try {
      await salvar('cards', { id: c.id, conteudo: conteudoJson });
    } catch {
      aviso('Não foi possível salvar a carta.', 'erro');
      return;
    }
    if (!vigente()) return;
    fila[idx] = { ...c, conteudo: conteudoJson };
    editando = false;
    desenhar();
  }

  function cartaAtual() {
    if (editando) return formularioEdicao();
    const c = atual();
    const conteudo = conteudoAtual();
    const podeVirar = conteudo.tipo === 'flashcard';
    return el('div', { classe: 'rev-corpo' }, [
      menuDaCarta(),
      el('div', { classe: 'rev-topo' }, [
        el('span', { classe: 'oi', texto: `${idx + 1} de ${total}` }),
        el('div', { classe: 'prog-rev', role: 'progressbar', 'aria-label': 'Progresso da revisão', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(idx) }, [
          el('span', { estilo: `width:${Math.round((idx / total) * 100)}%` }),
        ]),
        el('span', { classe: 'oi', texto: `${acertos} certas` }),
      ]),
      el('div', { classe: 'palco' }, [
        el('div', {
          classe: 'flash' + (virada ? ' virada' : ''),
          role: podeVirar ? 'button' : null,
          tabindex: podeVirar ? '0' : null,
          'aria-label': podeVirar ? (virada ? 'Carta virada' : 'Virar carta') : null,
          onclick: podeVirar ? () => virar() : null,
        }, faces(c, conteudo)),
      ]),
      podeResponder() ? botoesDeNota(c) : null,
    ]);
  }

  function vazio() {
    return el('section', { classe: 'rev-fim' }, [
      el('h1', { classe: 'titulo', texto: 'Nada para revisar agora' }),
      el('p', { classe: 'oi', texto: 'As cartas aparecem aqui quando vencem. Gere cards pelo assunto ou pela matéria.' }),
      el('a', { classe: 'btn', href: '#inicio', texto: 'Voltar ao início' }),
    ]);
  }

  function fim() {
    if (!celebrou) {
      celebrou = true;
      if (acertos > 0) confete();
    }
    return el('section', { classe: 'rev-fim' }, [
      el('h1', { classe: 'titulo', texto: 'Revisão concluída' }),
      el('p', { classe: 'oi', texto: `Você acertou ${acertos} de ${total}.` }),
      el('a', { classe: 'btn', href: '#inicio', texto: 'Voltar ao início' }),
    ]);
  }

  function desenhar() {
    if (!ativo) return;
    if (total === 0) alvo.replaceChildren(vazio());
    else if (idx >= total) alvo.replaceChildren(fim());
    else alvo.replaceChildren(cartaAtual());
  }

  // Teclado: Espaço vira a carta; 1/2/3 respondem. Campos de texto e botões focados usam o teclado normal.
  function aoTecla(e) {
    if (!ativo || total === 0 || idx >= total || editando || menuAberto) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.key === ' ') {
      if (t?.tagName === 'BUTTON') return;
      if (!ehQuestao() && !virada) {
        e.preventDefault();
        virar();
      }
      return;
    }
    if (NOTA_DA_TECLA[e.key] && podeResponder()) {
      e.preventDefault();
      responderCarta(NOTA_DA_TECLA[e.key]);
    }
  }

  async function recarregar() {
    const nova = await carregar(params);
    if (!vigente()) return;
    fila = nova;
    total = fila.length;
    idx = 0;
    desenhar();
  }

  desenhar();
  window.addEventListener('keydown', aoTecla);
  // A fila é um snapshot: edições e sincronizações não mexem na carta em curso. Só recarrega quando não há nada.
  const parar = aoMudar(() => { if (total === 0) recarregar(); });

  return () => {
    ativo = false;
    window.removeEventListener('keydown', aoTecla);
    parar();
  };
}
