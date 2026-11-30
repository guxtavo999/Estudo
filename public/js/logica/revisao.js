// Lógica da tela Revisão, sem DOM: fila do dia, conteúdo das cartas e escolha de assuntos para gerar.
// Números que podem chegar como texto (driver MySQL) viram número antes de qualquer comparação.

const vivo = (linha) => linha && linha.apagado_em == null;

// Campos numéricos da carta; null continua null (carta nova).
export function coagirCard(card) {
  const numero = (v) => (v == null ? null : Number(v));
  return {
    ...card,
    intervalo_dias: Number(card.intervalo_dias ?? 0),
    repeticoes: Number(card.repeticoes ?? 0),
    proxima_em: numero(card.proxima_em),
  };
}

// Conteúdo da carta (JSON em texto). Valor inválido vira carta vazia, sem quebrar a tela.
export function conteudoDaCarta(card) {
  let dados = {};
  try {
    const lido = JSON.parse(card.conteudo ?? '{}');
    if (lido && typeof lido === 'object') dados = lido;
  } catch {
    dados = {};
  }
  if (card.tipo === 'questao') {
    const alternativas = Array.isArray(dados.alternativas) ? dados.alternativas.map(String) : [];
    return {
      tipo: 'questao',
      enunciado: String(dados.enunciado ?? ''),
      alternativas,
      correta: Number(dados.correta),
      explicacao: String(dados.explicacao ?? ''),
    };
  }
  return { tipo: 'flashcard', frente: String(dados.frente ?? ''), verso: String(dados.verso ?? '') };
}

// Fila de hoje: cartas vencidas ou novas (proxima_em nulo), novas primeiro, depois as mais atrasadas.
// Filtro opcional por matéria ou por assunto (a matéria do card é a dele, ou a do assunto).
export function cartasDoBaralho(cards, { agora, assuntos = [], materiaId = null, assuntoId = null }) {
  const assuntoPorId = new Map(assuntos.filter(vivo).map((a) => [a.id, a]));
  const materiaDe = (c) => c.materia_id ?? assuntoPorId.get(c.assunto_id)?.materia_id ?? null;
  return cards
    .filter(vivo)
    .map(coagirCard)
    .filter((c) => c.proxima_em == null || c.proxima_em <= agora)
    .filter((c) => (assuntoId ? c.assunto_id === assuntoId : true))
    .filter((c) => (materiaId ? materiaDe(c) === materiaId : true))
    .sort((a, b) => (a.proxima_em ?? -Infinity) - (b.proxima_em ?? -Infinity));
}

// Até `max` assuntos da matéria com menos cards vivos; empate vai para o mais antigo.
export function assuntosParaGerar(assuntos, cards, materiaId, max = 3) {
  const contagem = new Map();
  for (const c of cards) {
    if (!vivo(c)) continue;
    contagem.set(c.assunto_id, (contagem.get(c.assunto_id) ?? 0) + 1);
  }
  return assuntos
    .filter((a) => vivo(a) && a.materia_id === materiaId)
    .sort((a, b) => (contagem.get(a.id) ?? 0) - (contagem.get(b.id) ?? 0) || (a.criado_em ?? 0) - (b.criado_em ?? 0))
    .slice(0, max)
    .map((a) => a.id);
}
