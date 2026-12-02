// Casca do app: rotas por hash, trilho (computador), barra inferior (celular), login e avisos.
// Rotas: #inicio, #materia/<id>, #assunto/<id>, #bau, #revisao?materia=<id>|assunto=<id>, #busca.
import * as db from './dados/db.js';
import { chamar } from './dados/api.js';
import { aoMudar, iniciarSincronizacao, sincronizar } from './dados/sync.js';
import { aviso } from './ui/aviso.js';
import { el, corSegura, plural } from './ui/dom.js';
import { menuConta } from './ui/conta.js';
import { resumoInicio } from './telas/inicio-dados.js';
import { decidirInicio, podeAplicar } from './boot.js';

const TELAS = ['inicio', 'materia', 'assunto', 'bau', 'revisao', 'busca'];
const COM_ID = new Set(['materia', 'assunto']);

const principal = document.getElementById('tela');
const trilho = document.getElementById('trilho');
const barra = document.getElementById('barra-cel');

let logado = false;
let estadoApp = 'carregando'; // carregando | app | login | erro
let temSenha = true;
let loginAberto = false;
let pararSync = null; // função que para a sincronização ativa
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
  if (!logado) return;
  const minha = ++turno;
  const { tela, params } = lerRota();
  const modulo = await import(`./telas/${tela}.js`);
  if (!podeAplicar({ logado, minha, turno })) return; // navegação mais nova ou login venceu
  if (limpar) limpar();
  limpar = null;
  marcarAtual(tela, params);
  const vigente = () => podeAplicar({ logado, minha, turno });
  const fim = (await modulo.montar(principal, { ...params, vigente })) ?? null;
  if (!vigente()) {
    fim?.(); // ficou para trás durante a montagem: desfaz o que ela registrou
    return;
  }
  limpar = fim;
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
  if (!logado) return; // sessão caiu durante a leitura: não pinta por cima do login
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
    }, [m.icone ? el('span', { classe: 'pino-ico', 'aria-hidden': 'true', texto: m.icone }) : el('span', { classe: 'pino' }), m.nome])),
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
async function mostrarLogin(temSenhaConhecida) {
  logado = false;
  turno++; // invalida renderizações em voo
  estadoApp = 'login';
  document.body.classList.add('sem-sessao');
  if (pararSync) {
    pararSync();
    pararSync = null;
  }
  if (loginAberto) return;
  loginAberto = true;
  if (limpar) limpar();
  limpar = null;
  await db.meta('sessao', false).catch(() => {});
  if (typeof temSenhaConhecida === 'boolean') {
    temSenha = temSenhaConhecida;
  } else {
    try {
      temSenha = (await chamar('./api/estado')).temSenha;
    } catch {
      // sem rede: mantém o último valor conhecido
    }
  }
  const modulo = await import('./telas/login.js');
  trilho.replaceChildren();
  barra.replaceChildren();
  modulo.montar(principal, { temSenha, aoEntrar: aoEntrarNoApp });
}

// Tela cheia quando não dá para confirmar a sessão. "Tentar de novo" refaz a abertura.
function mostrarErro(mensagem) {
  logado = false;
  estadoApp = 'erro';
  document.body.classList.add('sem-sessao');
  if (limpar) limpar();
  limpar = null;
  trilho.replaceChildren();
  barra.replaceChildren();
  const botao = el('button', { classe: 'btn', type: 'button', texto: 'Tentar de novo' });
  botao.addEventListener('click', () => {
    botao.disabled = true;
    abrirApp().finally(() => { botao.disabled = false; });
  });
  principal.replaceChildren(
    el('section', { classe: 'login', 'aria-labelledby': 'erro-titulo' }, [
      el('div', { classe: 'login-cartao' }, [
        el('h1', { id: 'erro-titulo', texto: 'Não foi possível abrir o app' }),
        el('p', { role: 'alert', texto: mensagem }),
        botao,
      ]),
    ]),
  );
}

function aoEntrarNoApp() {
  loginAberto = false;
  db.meta('sessao', true).catch(() => {});
  entrarNoApp();
}

// Mostra o app (sessão confirmada ou dados locais offline).
function entrarNoApp() {
  logado = true;
  estadoApp = 'app';
  document.body.classList.remove('sem-sessao');
  ligarSincronizacao();
  atualizarTrilho();
  renderizar();
}

function ligarSincronizacao() {
  if (pararSync) {
    sincronizar().catch(() => {});
    return;
  }
  pararSync = iniciarSincronizacao();
}

// Consulta a sessão e decide a tela (regras em boot.js).
async function abrirApp() {
  estadoApp = 'carregando';
  let estado = null;
  let erro = null;
  try {
    estado = await chamar('./api/estado');
  } catch (e) {
    erro = e;
  }
  const sessaoConhecida = (await db.meta('sessao').catch(() => undefined)) === true;
  const d = decidirInicio({ estado, erro, sessaoConhecida });
  if (d.acao === 'app') {
    db.meta('sessao', true).catch(() => {});
    entrarNoApp();
  } else if (d.acao === 'cache') {
    entrarNoApp();
  } else if (d.acao === 'login') {
    mostrarLogin(d.temSenha);
  } else {
    mostrarErro(d.mensagem);
  }
}

function registrarOuvintes() {
  window.addEventListener('hashchange', () => { if (logado) renderizar(); });
  window.addEventListener('estudos:precisa-login', () => mostrarLogin());
  window.addEventListener('estudos:rejeitado', (e) => aviso(e.detail?.erro ?? 'Algumas mudanças não foram aceitas.', 'erro'));
  aoMudar(() => atualizarTrilho());
  // Busca carregada sob demanda: Ctrl+K, botão central e etiquetas abrem a mesma caixa.
  window.addEventListener('estudos:buscar', (e) => {
    import('./telas/busca.js').then((m) => m.abrirBusca(e.detail?.consulta ?? ''));
  });
  // Clique em etiqueta (botão com data-etiqueta) em qualquer tela abre a busca com "#etiqueta".
  document.addEventListener('click', (e) => {
    const etiqueta = e.target.closest?.('[data-etiqueta]');
    if (!etiqueta) return;
    window.dispatchEvent(new CustomEvent('estudos:buscar', { detail: { consulta: '#' + etiqueta.dataset.etiqueta } }));
  });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      window.dispatchEvent(new Event('estudos:buscar'));
    }
  });
}

registrarOuvintes();
abrirApp();

// Service worker: cache do shell para abrir offline. Caminho relativo: funciona em subpasta.
function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const registrar = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((e) => {
      console.warn('Service worker não registrado:', e);
    });
  };
  if (document.readyState === 'complete') registrar();
  else window.addEventListener('load', registrar);
}

registrarServiceWorker();
