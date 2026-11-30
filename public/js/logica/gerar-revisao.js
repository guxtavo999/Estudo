// Pedido de geração de revisão. chamar/aguardar/sincronizar são injetados (sync e api reais no app).
// Depois de cada geração bem-sucedida, espera a sincronização em curso e sincroniza de novo:
// a que estava em voo pode ter puxado antes dos cards chegarem.

// Um assunto. Lança o ErroApi do servidor (codigo e status) quando falha.
export async function gerarUm(assuntoId, { chamar, aguardar, sincronizar }) {
  const resposta = await chamar('./api/revisao/gerar', { metodo: 'POST', corpo: { assunto_id: assuntoId } });
  await aguardar();
  await sincronizar();
  return { cards: resposta.cards ?? [], printsPendentes: resposta.printsPendentes ?? 0 };
}

// Vários assuntos, um pedido por vez. Para no limite (429), na configuração ausente (503) e sem conexão.
// Pula assunto sem conteúdo (400) e conta outras falhas. Devolve o que foi feito e por que parou.
export async function gerarVarios(assuntoIds, deps) {
  const feitos = [];
  let falhas = 0;
  let parou = null;
  for (let i = 0; i < assuntoIds.length; i++) {
    // Tela saiu (ou continuar() disse não): não gasta mais uma requisição da IA.
    if (deps.continuar && !deps.continuar()) return { feitos, falhas, parou, interrompido: true };
    deps.aoProgresso?.({ atual: i + 1, total: assuntoIds.length, assuntoId: assuntoIds[i] });
    try {
      const r = await gerarUm(assuntoIds[i], deps);
      feitos.push({ assuntoId: assuntoIds[i], ...r });
    } catch (e) {
      if (e?.codigo === 'sem_conteudo') continue;
      if (e?.status === 429 || e?.status === 503 || e?.status === 0) {
        parou = e;
        break;
      }
      falhas++;
    }
  }
  return { feitos, falhas, parou, interrompido: false };
}
