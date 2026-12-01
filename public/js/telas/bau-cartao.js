// Cartão de um item do Baú. Um visual por tipo; todo texto do banco entra por textContent (via el()).
import { el, corSegura } from '../ui/dom.js';
import {
  rotuloTipo, estadosDo, formatarDuracao, tituloExibido, dominioDo,
} from '../logica/bau-logica.js';

const CORES_FAVICON = ['#1d6fe0', '#111111', '#e34c26', '#2f9e44', '#7048e8', '#c2185b'];
const CORES_CAPA = ['#d0452f', '#2b6cb0', '#2f855a', '#805ad5', '#b7791f'];

// Cor estável a partir de um texto (mesmo texto, mesma cor).
function corDoTexto(texto, paleta) {
  let soma = 0;
  for (const c of String(texto)) soma = (soma + c.charCodeAt(0)) % 9973;
  return paleta[soma % paleta.length];
}

function materiaTag(materia) {
  if (!materia) return null;
  return el('span', { classe: 'materia-tag', estilo: `--c:${corSegura(materia.cor)}`, texto: materia.nome });
}

// Link para o endereço guardado, só se for http(s). Texto do usuário nunca vira href inseguro.
function linkDoTitulo(item) {
  const titulo = tituloExibido(item);
  let seguro = false;
  try {
    seguro = !!item.url && ['http:', 'https:'].includes(new URL(item.url).protocol);
  } catch {
    seguro = false;
  }
  if (!seguro) return el('h4', { texto: titulo });
  return el('h4', {}, [el('a', {
    classe: 'item-link-titulo', href: item.url, target: '_blank', rel: 'noopener noreferrer', texto: titulo,
  })]);
}

// Capa vinda do servidor: só http(s) absoluto. Qualquer outra coisa não vira imagem.
function imagemDoItem(item, classe) {
  if (!item.imagem) return null;
  try {
    if (!['http:', 'https:'].includes(new URL(item.imagem).protocol)) return null;
  } catch {
    return null;
  }
  // Se a imagem falhar ao carregar, sai e o fundo (gradiente ou letra) continua aparecendo.
  return el('img', {
    classe,
    src: item.imagem,
    alt: '',
    loading: 'lazy',
    referrerpolicy: 'no-referrer',
    onerror: (e) => e.currentTarget.remove(),
  });
}

function corpoVideo(item) {
  const dur = formatarDuracao(item.duracao_s);
  const thumb = el('div', { classe: 'thumb', estilo: '--t1:#ff6b8b;--t2:#7b2ff7' }, [
    imagemDoItem(item, 'thumb-img'),
    el('span', { classe: 'play', 'aria-hidden': 'true', texto: '▶' }),
    dur ? el('span', { classe: 'dur', texto: dur }) : null,
  ]);
  return [thumb, el('div', { classe: 'tipo', texto: rotuloTipo('video') }), linkDoTitulo(item), dominioEl(item)];
}

function corpoLink(item) {
  const dominio = dominioDo(item) ?? '';
  const letra = (tituloExibido(item).trim()[0] ?? '?').toUpperCase();
  const fav = el('span', {
    classe: 'fav', 'aria-hidden': 'true', estilo: `background:${corDoTexto(dominio || letra, CORES_FAVICON)}`, texto: letra,
  });
  return [
    imagemDoItem(item, 'capa-link'),
    fav,
    el('div', { classe: 'tipo', texto: rotuloTipo('link') }),
    linkDoTitulo(item),
    dominioEl(item),
  ];
}

function corpoLivro(item) {
  const cor = corDoTexto(item.titulo || item.id, CORES_CAPA);
  const capa = el('div', { classe: 'capa', estilo: `--cc:${cor}`, texto: item.titulo || 'Livro' });
  const estado = item.estado
    ? el('div', { classe: 'estado', texto: item.estado === 'lendo' && item.pagina != null ? `Lendo, página ${item.pagina}` : item.estado })
    : null;
  const textos = el('div', {}, [
    el('div', { classe: 'tipo', texto: rotuloTipo('livro') }),
    el('h4', { texto: item.titulo || 'Sem título' }),
    item.autor ? el('div', { classe: 'dom', texto: item.autor }) : null,
    estado,
  ]);
  return [el('div', { classe: 'livro-corpo' }, [capa, textos])];
}

function corpoDica(item) {
  return [
    el('div', { classe: 'tipo', texto: rotuloTipo('dica') }),
    el('p', { texto: item.nota ?? '' }),
  ];
}

// Nota como descrição sempre visível. Dica já mostra o próprio texto (que é a nota): não repete.
function notaEl(item) {
  if (item.tipo === 'dica' || !item.nota?.trim()) return null;
  return el('p', { classe: 'item-nota', texto: item.nota });
}

function dominioEl(item) {
  const dominio = dominioDo(item);
  return dominio ? el('div', { classe: 'dom', texto: dominio }) : null;
}

// Área de edição recolhida: estado, página (livro lendo), matéria, nota e apagar.
// aoMudar(campos) grava uma alteração; aoApagar() remove o item.
function edicao(item, materias, aoMudar, aoApagar) {
  const campos = [];

  const estados = estadosDo(item.tipo);
  if (estados.length) {
    const select = el('select', { 'aria-label': 'Estado' }, [
      el('option', { value: '', texto: 'Sem estado' }),
      ...estados.map((e) => el('option', { value: e, selected: e === item.estado, texto: e })),
    ]);
    select.addEventListener('change', () => aoMudar({ estado: select.value || null }));
    campos.push(el('label', {}, ['Estado', select]));
  }

  if (item.tipo === 'livro') {
    const pagina = el('input', { type: 'number', min: '0', inputmode: 'numeric', value: item.pagina ?? '', 'aria-label': 'Página atual' });
    pagina.addEventListener('change', () => {
      const n = pagina.value === '' ? null : Math.max(0, Math.floor(Number(pagina.value)));
      aoMudar({ pagina: Number.isFinite(n) ? n : null });
    });
    campos.push(el('label', {}, ['Página', pagina]));
  }

  const materia = el('select', { 'aria-label': 'Matéria' }, [
    el('option', { value: '', texto: 'Sem matéria' }),
    ...materias.map((m) => el('option', { value: m.id, selected: m.id === item.materia_id, texto: m.nome })),
  ]);
  materia.addEventListener('change', () => aoMudar({ materia_id: materia.value || null }));
  campos.push(el('label', {}, ['Matéria', materia]));

  const nota = el('textarea', { rows: '2', maxlength: '2000', 'aria-label': item.tipo === 'dica' ? 'Texto da dica' : 'Nota' }, []);
  nota.value = item.nota ?? ''; // dica guarda o próprio texto em nota: editar parte do texto atual
  nota.addEventListener('change', () => aoMudar({ nota: nota.value.trim() || null }));
  campos.push(el('label', {}, [item.tipo === 'dica' ? 'Texto da dica' : 'Nota', nota]));

  campos.push(el('button', { type: 'button', classe: 'apagar', texto: 'Apagar item', onclick: aoApagar }));

  return el('details', { classe: 'item-editar' }, [
    el('summary', { texto: 'Editar' }),
    el('div', { classe: 'campos' }, campos),
  ]);
}

// Cartão completo do item. Devolve o nó pronto para a grade.
export function cartaoDoItem(item, { materias = [], aoMudar, aoApagar }) {
  const materia = materias.find((m) => m.id === item.materia_id) ?? null;
  const corpo = {
    video: corpoVideo,
    link: corpoLink,
    livro: corpoLivro,
    dica: corpoDica,
  }[item.tipo] ?? corpoLink;

  const classes = ['item', item.tipo === 'dica' ? 'dica-item' : item.tipo];
  return el('article', { classe: classes.join(' ') }, [
    ...corpo(item),
    notaEl(item),
    materiaTag(materia),
    edicao(item, materias, aoMudar, aoApagar),
  ]);
}
