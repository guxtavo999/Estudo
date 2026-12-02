// Tela Início: saudação, cartas da revisão, sequência, matérias e Baú recente.
import * as db from '../dados/db.js';
import { aoMudar } from '../dados/sync.js';
import { el, corSegura, plural } from '../ui/dom.js';
import { menuConta } from '../ui/conta.js';
import { resumoInicio } from './inicio-dados.js';
import { abrirGerenciador, ID_BOTAO } from './materias-gerenciar.js';

export const id = 'inicio';

const ROTULO_BAU = { video: 'Vídeo para depois', livro: 'Livro para ler', link: 'Link', dica: 'Dica', arquivo: 'Arquivo' };

const saudacao = (h) => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');

function dataPorExtenso(d) {
  const texto = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function dominio(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function textoSequencia({ atual, recorde }) {
  if (recorde === 0) return 'Estude hoje para começar sua sequência.';
  if (atual === 0) return `Seu recorde é ${plural(recorde, 'dia', 'dias')}. Estude hoje para recomeçar.`;
  if (atual >= recorde) return 'Você está no seu recorde.';
  const faltam = recorde - atual;
  return `Seu recorde é ${plural(recorde, 'dia', 'dias')}. Mais ${faltam} e você bate.`;
}

function baralho(r, primeiraMateria) {
  const contagens = r.porMateria.filter((m) => m.revisar > 0);
  const temCards = r.vencidos > 0;
  const titulo = temCards ? `${plural(r.vencidos, 'card', 'cards')} para revisar` : 'Nenhum card para revisar ainda.';
  const apoio = temCards ? 'Gerados das suas notas e prints.' : 'Gere uma revisão a partir de um assunto.';

  const acao = temCards
    ? el('a', { classe: 'btn', href: '#revisao', texto: 'Começar revisão' })
    : primeiraMateria
      ? el('a', { classe: 'btn', href: `#materia/${primeiraMateria.id}`, texto: 'Abrir uma matéria' })
      : null;

  const cartas = r.cartas.length
    ? el('div', { classe: 'cartas', 'aria-hidden': 'true' }, r.cartas.map((c) =>
        el('div', { classe: 'carta' }, [el('small', { texto: c.materia }), el('b', { texto: c.frente || 'Card' })])))
    : null;

  return el('div', { classe: 'baralho' }, [
    el('h2', { texto: titulo }),
    el('p', { texto: apoio }),
    acao,
    temCards
      ? el('div', { classe: 'contagem' }, contagens.map((m) => el('div', {}, [el('b', { texto: String(m.revisar) }), m.nome])))
      : null,
    cartas,
  ]);
}

function sequenciaCard(r) {
  const { atual } = r.sequencia;
  return el('div', { classe: 'sequencia' }, [
    el('h3', { texto: 'Sequência de estudos' }),
    el('div', { classe: 'fogo', texto: atual === 1 ? '1 dia' : `${atual} dias` }),
    el('p', { classe: 'oi', texto: textoSequencia(r.sequencia) }),
    el('div', { classe: 'semana', role: 'list' }, r.semana.map((d) =>
      el('i', {
        role: 'listitem',
        classe: [d.ok && 'ok', d.hoje && 'hoje'].filter(Boolean).join(' ') || undefined,
        'aria-label': `${d.dia}${d.ok ? ', estudou' : ''}${d.hoje ? ', hoje' : ''}`,
        texto: d.letra,
      }))),
  ]);
}

function cartaMateria(m) {
  return el('a', { classe: 'mat', href: `#materia/${m.id}`, estilo: `--c:${corSegura(m.cor)}` }, [
    el('h4', {}, [m.icone ? el('span', { classe: 'mat-ico', 'aria-hidden': 'true', texto: m.icone }) : null, m.nome]),
    el('p', { texto: `${plural(m.assuntos, 'assunto', 'assuntos')}, ${plural(m.prints, 'print', 'prints')}` }),
    el('div', { classe: 'barra', role: 'progressbar', 'aria-label': `Em dia: ${m.progresso}%`, 'aria-valuenow': String(m.progresso), 'aria-valuemin': '0', 'aria-valuemax': '100' },
      [el('span', { estilo: `width:${m.progresso}%` })]),
    el('div', { classe: 'ult', texto: m.ultimo ? `Último: ${m.ultimo}` : 'Nenhum assunto ainda' }),
  ]);
}

function itemBau(b) {
  const titulo = b.titulo || b.url || b.nota || 'Sem título';
  const dom = b.url ? dominio(b.url) : b.autor || b.arquivo_nome || '';
  return el('div', { classe: 'item' }, [
    el('div', { classe: 'tipo', texto: ROTULO_BAU[b.tipo] ?? 'Guardado' }),
    el('h4', { texto: titulo }),
    dom ? el('div', { classe: 'dom', texto: dom }) : null,
  ]);
}

async function carregar() {
  const [materias, assuntos, prints, cards, atividade, bau] = await Promise.all(
    ['materias', 'assuntos', 'prints', 'cards', 'atividade', 'bau_itens'].map((e) => db.todos(e)),
  );
  return { materias, assuntos, prints, cards, atividade, bau };
}

export async function montar(alvo, params = {}) {
  let versao = 0;
  let ativo = true;

  // Falha ao ler o banco local (IndexedDB): mensagem clara com nova tentativa, em vez de tela em branco.
  function erroAoCarregar() {
    return el('div', { classe: 'vazio', role: 'alert' }, [
      el('p', { texto: 'Não foi possível abrir seus dados neste navegador.' }),
      el('button', { type: 'button', classe: 'btn', onclick: () => desenhar(), texto: 'Tentar de novo' }),
    ]);
  }

  async function desenhar() {
    const minha = ++versao;
    const agora = new Date();
    let dados;
    try {
      dados = await carregar();
    } catch {
      if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;
      alvo.replaceChildren(erroAoCarregar());
      return;
    }
    if (!ativo || minha !== versao) return; // resposta antiga: outra renderização já venceu
    if (params.vigente && !params.vigente()) return; // a tela não é mais a atual (ex.: login)
    const r = resumoInicio(dados, agora.getTime(), agora);
    const primeira = r.porMateria[0];

    const materias = r.porMateria.length
      ? el('div', { classe: 'grade-materias' }, r.porMateria.map(cartaMateria))
      : el('p', { classe: 'vazio', texto: 'As matérias aparecem aqui depois da primeira sincronização.' });

    const bauBloco = r.bau.length
      ? el('div', { classe: 'grade-bau' }, r.bau.map(itemBau))
      : el('p', { classe: 'vazio' }, ['Nada guardado ainda. Cole um link ou uma dica no ', el('a', { href: '#bau', texto: 'Baú' }), '.']);

    alvo.replaceChildren(
      el('div', { classe: 'inicio-topo' }, [
        el('div', {}, [
          el('p', { classe: 'oi', texto: dataPorExtenso(agora) }),
          el('h1', { classe: 'titulo', texto: r.vencidos > 0
            ? `${saudacao(agora.getHours())}. Bora fechar o dia com uma revisão?`
            : `${saudacao(agora.getHours())}. Que tal começar por um assunto?` }),
        ]),
      ]),
      menuConta({ classe: 'conta-cel' }),
      el('div', { classe: 'grade-inicio' }, [baralho(r, primeira ? { id: primeira.id } : null), sequenciaCard(r)]),
      el('div', { classe: 'bloco-t', id: 'suas-materias' }, [
        el('h3', { texto: 'Suas matérias' }),
        el('button', {
          type: 'button', id: ID_BOTAO, classe: 'btn-gerenciar', texto: 'Gerenciar matérias',
          onclick: (e) => abrirGerenciador(e.currentTarget),
        }),
      ]),
      materias,
      el('div', { classe: 'bloco-t' }, [
        el('h3', { texto: 'Guardado recentemente no Baú' }),
        el('a', { href: '#bau', texto: 'Abrir Baú' }),
      ]),
      bauBloco,
    );
  }

  await desenhar();
  const parar = aoMudar(() => desenhar());
  return () => {
    ativo = false;
    parar();
  };
}
