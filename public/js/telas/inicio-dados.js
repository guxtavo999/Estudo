// Cálculos da tela Início, sem DOM. Recebe linhas do banco local e devolve o que a tela mostra.
import { calcularSequencia } from '../logica/sequencia.js';

const vivas = (linhas) => (linhas ?? []).filter((l) => l && l.apagado_em == null);

// Matéria do card: a dele, ou a do assunto quando o card não traz matéria.
function materiaDe(linha, assuntoPorId) {
  return linha.materia_id ?? assuntoPorId.get(linha.assunto_id)?.materia_id ?? null;
}

// Conteúdo do card é JSON (formato ainda por definir): tenta frente, enunciado, texto puro.
export function frenteDoCard(conteudo) {
  if (typeof conteudo !== 'string') return '';
  try {
    const obj = JSON.parse(conteudo);
    if (obj && typeof obj === 'object') {
      const t = obj.frente ?? obj.enunciado ?? obj.pergunta ?? '';
      return typeof t === 'string' ? t : '';
    }
    return conteudo;
  } catch {
    return conteudo;
  }
}

// Novo card (proxima_em NULL) conta como vencido e fora de "em dia".
const vencido = (card, agora) => card.proxima_em == null || card.proxima_em <= agora;
const emDia = (card, agora) => card.proxima_em != null && card.proxima_em > agora;

// hoje: Date local. Dias em AAAA-MM-DD sempre pelo calendário local (nunca toISOString).
export function diaLocal(data) {
  const m = String(data.getMonth() + 1).padStart(2, '0');
  const d = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${m}-${d}`;
}

export function resumoInicio({ materias = [], assuntos = [], prints = [], cards = [], atividade = [], bau = [] }, agora, hoje) {
  const mats = vivas(materias).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const ass = vivas(assuntos);
  const pri = vivas(prints);
  const cs = vivas(cards);
  const assuntoPorId = new Map(ass.map((a) => [a.id, a]));

  const porMateria = mats.map((m) => {
    const assuntosDaMateria = ass.filter((a) => a.materia_id === m.id);
    const cardsDaMateria = cs.filter((c) => materiaDe(c, assuntoPorId) === m.id);
    const printsDaMateria = pri.filter((p) => assuntoPorId.get(p.assunto_id)?.materia_id === m.id);
    const ultimo = assuntosDaMateria.reduce(
      (melhor, a) => ((a.atualizado_em ?? a.criado_em ?? 0) > (melhor?.marca ?? -1) ? { a, marca: a.atualizado_em ?? a.criado_em ?? 0 } : melhor),
      null,
    );
    const total = cardsDaMateria.length;
    return {
      id: m.id,
      nome: m.nome,
      cor: m.cor,
      icone: m.icone ?? null,
      assuntos: assuntosDaMateria.length,
      prints: printsDaMateria.length,
      revisar: cardsDaMateria.filter((c) => vencido(c, agora)).length,
      progresso: total ? Math.round((cardsDaMateria.filter((c) => emDia(c, agora)).length / total) * 100) : 0,
      ultimo: ultimo ? ultimo.a.titulo : null,
    };
  });

  const vencidos = cs.filter((c) => vencido(c, agora));
  // Primeiro os novos (NULL), depois os mais atrasados.
  const proximos = [...vencidos].sort((a, b) => (a.proxima_em ?? -Infinity) - (b.proxima_em ?? -Infinity));

  const diasEstudados = vivas(atividade).map((a) => a.id);
  const sequencia = calcularSequencia(diasEstudados, diaLocal(hoje));

  const conjunto = new Set(diasEstudados);
  const semana = [];
  const letras = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - i);
    const dia = diaLocal(d);
    semana.push({ dia, letra: letras[d.getDay()], ok: conjunto.has(dia), hoje: i === 0 });
  }

  const recentes = vivas(bau)
    .sort((a, b) => (b.criado_em ?? 0) - (a.criado_em ?? 0))
    .slice(0, 3);

  return {
    vencidos: vencidos.length,
    cartas: proximos.slice(0, 3).map((c) => ({
      materia: mats.find((m) => m.id === materiaDe(c, assuntoPorId))?.nome ?? '',
      frente: frenteDoCard(c.conteudo),
    })),
    porMateria,
    sequencia,
    semana,
    bau: recentes,
  };
}
