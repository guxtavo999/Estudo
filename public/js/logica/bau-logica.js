// Regras do Baú sem DOM: filtros com contagem, estados por tipo, rótulos e duração.

export const FILTROS = [
  { chave: 'tudo', rotulo: 'Tudo' },
  { chave: 'link', rotulo: 'Links' },
  { chave: 'video', rotulo: 'Vídeos' },
  { chave: 'livro', rotulo: 'Livros' },
  { chave: 'dica', rotulo: 'Dicas' },
  { chave: 'arquivo', rotulo: 'Arquivos' },
];

export const ESTADOS_VIDEO = ['para ver', 'visto'];
export const ESTADOS_LIVRO = ['quero ler', 'lendo', 'lido'];

const ROTULOS_TIPO = {
  link: 'Link',
  video: 'Vídeo para depois',
  livro: 'Livro para ler',
  dica: 'Dica',
  arquivo: 'Arquivo',
};

export const rotuloTipo = (tipo) => ROTULOS_TIPO[tipo] ?? 'Item';

// Contagem por filtro sobre os itens vivos.
export function contarPorTipo(itens) {
  const contagem = { tudo: itens.length, link: 0, video: 0, livro: 0, dica: 0, arquivo: 0 };
  for (const item of itens) {
    if (item.tipo in contagem) contagem[item.tipo] += 1;
  }
  return contagem;
}

// Categoria do item se ela existe entre as vivas; categoria apagada ou desconhecida vale como nenhuma.
export function categoriaValida(item, categorias) {
  const id = item.categoria_id;
  return id && categorias.some((c) => c.id === id) ? id : null;
}

// Item está na categoria escolhida: 'todas', 'sem' (sem categoria válida) ou um id.
export function naCategoria(item, categoria, categorias = []) {
  if (categoria === 'todas') return true;
  const atual = categoriaValida(item, categorias);
  return categoria === 'sem' ? atual === null : atual === categoria;
}

// Mais recentes primeiro. Filtro 'tudo' devolve todos os tipos; categoria 'todas' não filtra.
export function filtrarItens(itens, chave, categoria = 'todas', categorias = []) {
  const escolhidos = itens.filter((i) => (chave === 'tudo' || i.tipo === chave) && naCategoria(i, categoria, categorias));
  return escolhidos.sort((a, b) => (b.criado_em ?? 0) - (a.criado_em ?? 0));
}

// Contagem por categoria: todas, sem categoria e uma chave por id.
export function contarPorCategoria(itens, categorias) {
  const contagem = { todas: itens.length, sem: 0 };
  for (const c of categorias) contagem[c.id] = 0;
  for (const item of itens) {
    const id = categoriaValida(item, categorias);
    if (id === null) contagem.sem += 1;
    else contagem[id] += 1;
  }
  return contagem;
}

export function ordenarCategorias(categorias) {
  return [...categorias].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
}

const normalizarNome = (nome) => String(nome ?? '').trim().toLocaleLowerCase('pt-BR');

// Já existe outra categoria com esse nome (sem diferenciar maiúsculas nem espaços nas pontas)?
export function nomeCategoriaRepetido(nome, categorias, ignorarId = null) {
  const alvo = normalizarNome(nome);
  return categorias.some((c) => c.id !== ignorarId && normalizarNome(c.nome) === alvo);
}

// 348160 -> "340 KB"; 1258291 -> "1,2 MB". Arredonda KB para cima (mínimo 1 KB).
export function formatarBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

// Estados válidos para o tipo; outros tipos não têm estado.
export function estadosDo(tipo) {
  if (tipo === 'video') return ESTADOS_VIDEO;
  if (tipo === 'livro') return ESTADOS_LIVRO;
  return [];
}

// 95 -> "1:35"; 3700 -> "1:01:40". Null/inválido -> null (duração é opcional).
export function formatarDuracao(segundos) {
  if (!Number.isInteger(segundos) || segundos < 0) return null;
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = String(segundos % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// Título exibido: o título guardado, ou o domínio do link, ou um texto de reserva.
export function tituloExibido(item) {
  if (item.titulo) return item.titulo;
  if (item.url) {
    try {
      return new URL(item.url).hostname.replace(/^www\./, '');
    } catch {
      return item.url;
    }
  }
  return 'Sem título';
}

// Domínio mostrado em links e vídeos; null quando não há URL.
export function dominioDo(item) {
  if (!item.url) return null;
  try {
    return new URL(item.url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

// Ids dos arquivos recém-enviados que devem abrir o bloco Editar. Quem chama esvazia `novos` depois de usar,
// para o bloco não reabrir em redesenhos seguintes.
export function idsParaAbrir(itens, novos) {
  return itens.filter((i) => novos.has(i.id)).map((i) => i.id);
}
