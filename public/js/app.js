// Casca do app: rotas por hash, trilho (computador), barra inferior (celular), login e avisos.
// Rotas: #inicio, #materia/<id>, #assunto/<id>, #bau, #revisao?materia=<id>|assunto=<id>, #busca.
import * as db from './dados/db.js';
import { chamar, SemSessao, SemRede } from './dados/api.js';
import { aoMudar, iniciarSincronizacao, sincronizar } from './dados/sync.js';
import { aviso } from './ui/aviso.js';
import { el, corSegura, plural } from './ui/dom.js';
import { menuConta } from './ui/conta.js';
import { resumoInicio } from './telas/inicio-dados.js';

const TELAS = ['inicio', 'materia', 'assunto', 'bau', 'revisao', 'busca'];
const COM_ID = new Set(['materia', 'assunto']);

const principal = document.getElementById('tela');
const trilho = document.getElementById('trilho');
const barra = document.getElementById('barra-cel');

let logado = false;
let temSenha = true;
let loginAberto = false;
let sincronizando = false;
let limpar = null;
let turno = 0;
let rolarAposRender = null;

// Hash -> { tela, params }. Endereço desconhecido cai no Início.
export function lerRota(hash = location.hash) {
  const semCerquilha = hash.replace(/^#/, '');
  const [caminho, consulta = ''] = semCerquilha.split('?');
  const [tela, ...resto] = caminho.split('/');
  if (!TELAS.includes(tela)) return { tela: 'inicio', params: {} };
  if (COM_ID.has(tela)) return { tela, params: { id: decodeURIComponent(resto.join('/')) } };
  if (tela === 'revisao') return { tela, params: Object.fromEntries(new URLSearchParams(consulta)) };
  return { tela, params: {} };
}

// Monta o hash de uma tela. ir('materia', { id }) -> #materia/<id>
export function hashDe(tela, params = {}) {
  if (COM_ID.has(tela)) return `#${tela}/${encodeURIComponent(params.id ?? '')}`;
  if (tela === 'revisao') {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
    return q ? `#revisao?${q}` : '#revisao';
  }
  return `#${tela}`;
}

// Troca de tela. Se o endereço já é este, renderiza direto (hashchange não dispara).
export function ir(tela, params = {}) {
  const alvo = hashDe(tela, params);
  if (location.hash === alvo) renderizar();
  else location.hash = alvo;
}

function marcarAtual(tela, params) {
  const atual = (botao) => {
    const ativo = botao.dataset.tela === tela && (!botao.dataset.id || botao.dataset.id === params.id);
    if (ativo) botao.setAttribute('aria-current', 'page');
    else botao.removeAttribute('aria-current');
  };
  for (const b of document.querySelectorAll('[data-tela]')) atual(b);
}

async function renderizar() {
  if (!logado) return mostrarLogin();
  const minha = ++turno;
  const { tela, params } = lerRota();
  const modulo = await import(`./telas/${tela}.js`);
  if (minha !== turno) return; // navegação mais nova venceu
  if (limpar) limpar();
  limpar = null;
  marcarAtual(tela, params);
  limpar = (await modulo.montar(principal, params)) ?? null;
  if (minha !== turno) return;
  window.scrollTo(0, 0);
  if (rolarAposRender) {
    document.getElementById(rolarAposRender)?.scrollIntoView();
    rolarAposRender = null;
  }
}

// Monta trilho (computador) e barra inferior (celular). Matérias e contador vêm do banco local.
async function atualizarTrilho() {
  if (!logado) return;
  const [materias, assuntos, prints, cards, atividade, bau] = await Promise.all(
    ['materias', 'assuntos', 'prints', 'cards', 'atividade', 'bau_itens'].map((e) => db.todos(e)),
  );
  const r = resumoInicio({ materias, assuntos, prints, cards, atividade, bau }, Date.now(), new Date());

  trilho.replaceChildren(
    el('div', { classe: 'marca' }, ['estud', el('span', { texto: 'o' })]),
    el('a', { classe: 'aba', href: '#inicio', 'data-tela': 'inicio', texto: 'Início' }),
    el('a', { classe: 'aba', href: '#revisao', 'data-tela': 'revisao' }, [
      'Revisar hoje',
      r.vencidos > 0 ? el('span', { classe: 'qtd', 'aria-label': plural(r.vencidos, 'card', 'cards') + ' para revisar', texto: String(r.vencidos) }) : null,
    ]),
    el('a', { classe: 'aba', href: '#bau', 'data-tela': 'bau', texto: 'Baú' }),
    el('div', { classe: 'sep' }),
    ...r.porMateria.map((m) => el('a', {
      classe: 'aba', href: `#materia/${encodeURIComponent(m.id)}`, 'data-tela': 'materia', 'data-id': m.id,
      estilo: `--c:${corSegura(m.cor)}`,
    }, [el('span', { classe: 'pino' }), m.nome])),
    el('div', { classe: 'rodape' }, [
      menuConta({ classe: 'conta-rail' }),
      el('button', { classe: 'busca-atalho', type: 'button', onclick: () => window.dispatchEvent(new Event('estudos:buscar')) }, [
        '⌕ Buscar em tudo', el('kbd', { texto: 'Ctrl K' }),
      ]),
    ]),
  );

  barra.replaceChildren(
    el('a', { href: '#inicio', 'data-tela': 'inicio' }, [el('span', { classe: 'ico', 'aria-hidden': 'true', texto: '⌂' }), 'Início']),
    el('button', { type: 'button', 'data-tela': 'materia-lista', onclick: irParaMaterias }, [el('span', { classe: 'ico', 'aria-hidden': 'true', texto: '▤' }), 'Matérias']),
    el('button', { type: 'button', classe: 'lupa', 'aria-label': 'Buscar em tudo', onclick: () => window.dispatchEvent(new Event('estudos:buscar')) }, ['⌕']),
    el('a', { href: '#bau', 'data-tela': 'bau' }, [el('span', { classe: 'ico', 'aria-hidden': 'true', texto: '◈' }), 'Baú']),
    el('a', { href: '#revisao', 'data-tela': 'revisao' }, [el('span', { classe: 'ico', 'aria-hidden': 'true', texto: '↻' }), 'Revisar']),
  );
  marcarAtual(lerRota().tela, lerRota().params);
}

// "Matérias" não tem tela própria: leva ao Início e rola até "Suas matérias".
function irParaMaterias() {
  rolarAposRender = 'suas-materias';
  if (lerRota().tela === 'inicio') {
    renderizar();
  } else {
    location.hash = '#inicio';
  }
}

// Login: sem perder a tela atual (o endereço não muda). Só uma tela de login por vez.
async function mostrarLogin() {
  logado = false;
  document.body.classList.add('sem-sessao');
  if (loginAberto) return;
  loginAberto = true;
  if (limpar) limpar();
  limpar = null;
  try {
    const estado = await chamar('./api/estado');
    temSenha = estado.temSenha;
  } catch {
    // sem rede: mantém o último valor conhecido
  }
  const modulo = await import('./telas/login.js');
  modulo.montar(principal, {
    temSenha,
    aoEntrar: aoEntrarNoApp,
  });
  trilho.replaceChildren();
  barra.replaceChildren();
}

function aoEntrarNoApp() {
  loginAberto = false;
  logado = true;
  document.body.classList.remove('sem-sessao');
  ligarSincronizacao();
  atualizarTrilho();
  renderizar();
}

function ligarSincronizacao() {
  if (sincronizando) {
    sincronizar().catch(() => {});
    return;
  }
  sincronizando = true;
  iniciarSincronizacao();
}

async function iniciar() {
  window.addEventListener('hashchange', () => { if (logado) renderizar(); else mostrarLogin(); });
  window.addEventListener('estudos:precisa-login', mostrarLogin);
  window.addEventListener('estudos:rejeitado', (e) => aviso(e.detail?.erro ?? 'Algumas mudanças não foram aceitas.', 'erro'));
  aoMudar(() => atualizarTrilho());
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      window.dispatchEvent(new Event('estudos:buscar'));
    }
  });

  try {
    const estado = await chamar('./api/estado');
    temSenha = estado.temSenha;
    if (!estado.logado) return mostrarLogin();
    logado = true;
  } catch (e) {
    if (e instanceof SemSessao) return mostrarLogin();
    // Sem rede: abre com os dados locais. A sincronização tenta de novo depois.
    if (!(e instanceof SemRede)) aviso(e.message, 'erro');
    logado = true;
  }
  ligarSincronizacao();
  await atualizarTrilho();
  renderizar();
}

iniciar();
