// Agendamento de revisão (repetição espaçada). Regras:
// - card novo = repeticoes === 0 (depois de um "errei" o card volta a ser novo, de propósito).
// - errei: intervalo 1 dia e repeticoes zera.
// - novo: acertei 7, dificil 3.
// - em revisão: acertei = round(intervalo * 2.5); dificil = max(round(intervalo * 1.2), intervalo + 1); mínimo 1 dia.
// - dificil e acertei incrementam repeticoes.

function proximoIntervalo(card, nota) {
  const { intervalo_dias: intervalo, repeticoes } = card;
  const novo = repeticoes === 0;

  if (nota === 'errei') return { intervalo: 1, repeticoes: 0 };

  let proximo;
  if (nota === 'acertei') proximo = novo ? 7 : Math.round(intervalo * 2.5);
  else proximo = novo ? 3 : Math.max(Math.round(intervalo * 1.2), intervalo + 1);

  return { intervalo: Math.max(1, proximo), repeticoes: repeticoes + 1 };
}

export function responder(card, nota, hoje) {
  const { intervalo, repeticoes } = proximoIntervalo(card, nota);
  // Meia-noite local do dia de hoje + intervalo; Date normaliza o overflow de dia/mês.
  const proxima_em = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + intervalo).getTime();
  return { intervalo_dias: intervalo, repeticoes, proxima_em };
}

// Texto curto do botão de cada nota.
// Decisões para valores fora da lista do enunciado: 1 dia = "volta amanhã";
// múltiplos de 7 a partir de 14 = semanas; 30 = "em 1 mês"; o resto = "em N dias".
function textoDias(d) {
  if (d <= 1) return 'volta amanhã';
  if (d === 7) return 'em 1 semana';
  if (d === 30) return 'em 1 mês';
  if (d >= 14 && d % 7 === 0) return `em ${d / 7} semanas`;
  return `em ${d} dias`;
}

export function previsao(card) {
  return {
    errei: textoDias(proximoIntervalo(card, 'errei').intervalo),
    dificil: textoDias(proximoIntervalo(card, 'dificil').intervalo),
    acertei: textoDias(proximoIntervalo(card, 'acertei').intervalo),
  };
}
