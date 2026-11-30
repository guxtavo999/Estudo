// Regras do Baú sem DOM: filtros com contagem, estados por tipo, rótulos e duração.

export const FILTROS = [
  { chave: 'tudo', rotulo: 'Tudo' },
  { chave: 'link', rotulo: 'Links' },
  { chave: 'video', rotulo: 'Vídeos' },
  { chave: 'livro', rotulo: 'Livros' },
  { chave: 'dica', rotulo: 'Dicas' },
];

export const ESTADOS_VIDEO = ['para ver', 'visto'];
export const ESTADOS_LIVRO = ['quero ler', 'lendo', 'lido'];

const ROTULOS_TIPO = {
  link: 'Link',
  video: 'Vídeo para depois',
  livro: 'Livro para ler',
  dica: 'Dica',
};

export const rotuloTipo = (tipo) => ROTULOS_TIPO[tipo] ?? 'Item';

// Contagem por filtro sobre os itens vivos.
export function contarPorTipo(itens) {
  const contagem = { tudo: itens.length, link: 0, video: 0, livro: 0, dica: 0 };
  for (const item of itens) {
    if (item.tipo in contagem) contagem[item.tipo] += 1;
  }
  return contagem;
}

// Mais recentes primeiro. Filtro 'tudo' devolve todos.
export function filtrarItens(itens, chave) {
  const escolhidos = chave === 'tudo' ? itens : itens.filter((i) => i.tipo === chave);
  return [...escolhidos].sort((a, b) => (b.criado_em ?? 0) - (a.criado_em ?? 0));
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
