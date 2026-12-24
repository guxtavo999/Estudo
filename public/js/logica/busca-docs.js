// Monta os documentos pesquisáveis a partir das linhas do banco local.
// Regras: linha com apagado_em fica de fora; nota e print de assunto apagado (ou de matéria apagada) também.
import { semMarcas } from './marcacao.js';
import { tituloExibido, dominioDo } from './bau-logica.js';

const vivo = (linha) => linha.apagado_em == null;

// etiquetas é um array JSON em texto. Valor inválido vira lista vazia.
export function lerEtiquetasSeguro(texto) {
  try {
    const lista = JSON.parse(texto ?? '[]');
    return Array.isArray(lista) ? lista.map(String) : [];
  } catch {
    return [];
  }
}

const porOrdem = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0);

export function montarDocumentos({ materias = [], assuntos = [], notas = [], prints = [], bau_itens: bau = [] }) {
  const materiasVivas = new Set(materias.filter(vivo).map((m) => m.id));
  const assuntosVivos = assuntos.filter((a) => vivo(a) && materiasVivas.has(a.materia_id));
  const assuntoPorId = new Map(assuntosVivos.map((a) => [a.id, a]));
  const docs = [];

  for (const a of assuntosVivos) {
    docs.push({
      id: a.id,
      tipo: 'assunto',
      titulo: a.titulo ?? '',
      texto: lerEtiquetasSeguro(a.etiquetas).join(' '),
      extra: { alvo: `#assunto/${encodeURIComponent(a.id)}`, etiquetas: lerEtiquetasSeguro(a.etiquetas) },
    });
  }

  for (const n of notas.filter(vivo).sort(porOrdem)) {
    const pai = assuntoPorId.get(n.assunto_id);
    if (!pai) continue;
    docs.push({
      id: n.id,
      tipo: 'nota',
      titulo: pai.titulo ?? '',
      texto: semMarcas(n.texto),
      extra: { alvo: `#assunto/${encodeURIComponent(pai.id)}` },
    });
  }

  for (const a of assuntosVivos) {
    const doDoAssunto = prints.filter((p) => vivo(p) && p.assunto_id === a.id).sort(porOrdem);
    doDoAssunto.forEach((p, i) => {
      docs.push({
        id: p.id,
        tipo: 'print',
        titulo: `Print ${i + 1} de ${doDoAssunto.length} em ${a.titulo ?? ''}`,
        texto: p.texto_extraido ?? '',
        extra: { alvo: `#assunto/${encodeURIComponent(a.id)}` },
      });
    });
  }

  for (const item of bau.filter(vivo)) {
    docs.push({
      id: item.id,
      tipo: 'bau',
      titulo: tituloExibido(item),
      texto: [item.nota, item.autor, dominioDo(item), item.arquivo_nome].filter(Boolean).join(' '),
      extra: { alvo: '#bau' },
    });
  }
  return docs;
}

// Busca por etiqueta ("#preco"): assuntos cujas etiquetas contêm a etiqueta exata (sem caixa).
export function buscarEtiqueta(assuntos, consulta) {
  const etiqueta = String(consulta).trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-');
  if (!etiqueta) return [];
  return assuntos
    .filter((a) => vivo(a) && lerEtiquetasSeguro(a.etiquetas).map((t) => t.toLowerCase()).includes(etiqueta))
    .map((a) => ({ id: a.id, tipo: 'assunto', titulo: a.titulo ?? '', trecho: '', pontos: 0 }));
}
