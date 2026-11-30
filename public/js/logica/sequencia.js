// Sequência de dias de estudo. Dias no formato AAAA-MM-DD.
// A sequência atual vale se o último dia estudado é hoje ou ontem.

const DIA_MS = 24 * 60 * 60 * 1000;

// Converte AAAA-MM-DD em número de dias desde a época (UTC, sem fuso).
function numeroDoDia(s) {
  const [a, m, d] = s.split('-').map(Number);
  return Math.round(Date.UTC(a, m - 1, d) / DIA_MS);
}

export function calcularSequencia(dias, hoje) {
  const numeros = [...new Set(dias)].map(numeroDoDia).sort((x, y) => x - y);
  if (numeros.length === 0) return { atual: 0, recorde: 0 };

  // Percorre os dias ordenados e mede cada sequência contínua.
  let recorde = 0;
  let corrente = 0;
  let fimDaUltima = null;
  for (const n of numeros) {
    corrente = fimDaUltima !== null && n === fimDaUltima + 1 ? corrente + 1 : 1;
    fimDaUltima = n;
    if (corrente > recorde) recorde = corrente;
  }

  // Atual: a última sequência só conta se termina hoje ou ontem.
  const diasAteHoje = numeroDoDia(hoje) - fimDaUltima;
  const atual = diasAteHoje === 0 || diasAteHoje === 1 ? corrente : 0;

  return { atual, recorde };
}
