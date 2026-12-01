// Escritas locais, fila offline e sincronização com o servidor.
// chamar e db são injetáveis (criarSync) para testar sem rede nem IndexedDB.
// Importar este módulo não tem efeito colateral: iniciarSincronizacao() liga os disparos.
// Toda leitura-e-escrita da fila e das linhas locais passa por `trava` (uma fila de promessas),
// mas nunca durante uma chamada de rede: salvar() não espera o POST terminar.

import { chamar as chamarPadrao, SemSessao, SemRede, ErroApi } from './api.js';
import * as dbPadrao from './db.js';
import { ENTIDADES } from './db.js';
import { uuid } from '../logica/uuid.js';

const LOTE = 50;
const INTERVALO_MS = 3 * 60 * 1000;
const CODIGOS_PRINT_PERMANENTES = [400, 413, 415];

const chave = (entidade, id) => `${entidade}:${id}`;
const mesmaVersao = (a, b) =>
  JSON.stringify([a.campos, a.base_rev, a.apagar]) === JSON.stringify([b.campos, b.base_rev, b.apagar]);

// Junta uma nova mudança à fila: mesma entidade e id viram um item só.
// Mantém o base_rev da primeira edição (é contra essa versão que o servidor compara).
export function fundirFila(fila, novaMudanca) {
  const i = fila.findIndex((f) => f.entidade === novaMudanca.entidade && f.id === novaMudanca.id);
  if (i === -1) return [...fila, novaMudanca];
  const antigo = fila[i];
  const fundido = {
    entidade: antigo.entidade,
    id: antigo.id,
    campos: { ...antigo.campos, ...novaMudanca.campos },
    base_rev: antigo.base_rev,
    apagar: novaMudanca.apagar,
  };
  return fila.map((f, j) => (j === i ? fundido : f));
}

// Aplica linhas remotas sobre as locais. Devolve um Map novo (entidade -> Map(id -> linha)).
// Apagada no servidor sai do mapa; id que ainda está na fila fica com a versão local até ser enviado.
export function aplicarMudancas(locais, remotas, fila) {
  const resultado = new Map();
  for (const [entidade, mapa] of locais) resultado.set(entidade, new Map(mapa));
  const naFila = new Set(fila.map((f) => chave(f.entidade, f.id)));

  for (const r of remotas) {
    if (naFila.has(chave(r.entidade, r.id))) continue;
    if (!resultado.has(r.entidade)) resultado.set(r.entidade, new Map());
    const mapa = resultado.get(r.entidade);
    const { entidade, ...linha } = r;
    if (linha.apagado_em != null) mapa.delete(linha.id);
    else mapa.set(linha.id, linha);
  }
  return resultado;
}

// Cria a instância de sincronização. Padrão: api.js e db.js reais.
export function criarSync({
  chamar = chamarPadrao,
  db = dbPadrao,
  alvo = typeof window !== 'undefined' ? window : new EventTarget(),
  automatico = true,
} = {}) {
  let emCurso = null;
  const ouvintes = new Set();
  let encerrado = false; // true depois de encerrar(): nenhuma etapa nova começa

  // Trava: cada operação roda depois da anterior terminar. Erro numa não derruba as seguintes.
  let fimDaVez = Promise.resolve();
  const trava = (fn) => {
    const r = fimDaVez.then(fn);
    fimDaVez = r.catch(() => {});
    return r;
  };

  const emitir = (nome, detalhe) => {
    const ev = new Event(nome);
    ev.detail = detalhe;
    alvo.dispatchEvent(ev);
  };
  const avisar = () => { for (const fn of ouvintes) fn(); };

  // Dentro da trava. Remove da fila só a versão enviada (se o item mudou durante o envio, fica).
  async function tirarDaFila(enviados) {
    const atual = await db.filaTodos();
    const restantes = atual.filter((f) => {
      const enviado = enviados.find((e) => chave(e.entidade, e.id) === chave(f.entidade, f.id));
      return !(enviado && mesmaVersao(enviado, f));
    });
    await db.filaGravar(restantes);
  }

  // Edições de arquivos do Baú ainda não enviados ficam na fila: a linha só existe no servidor depois do upload.
  async function enviarFila() {
    const fila = await trava(async () => {
      const pendentes = new Set((await db.arquivosPendentesTodos()).map((a) => a.id));
      return (await db.filaTodos()).filter((f) => !(f.entidade === 'bau_itens' && pendentes.has(f.id)));
    });
    let enviadas = 0;
    for (let i = 0; i < fila.length; i += LOTE) {
      const lote = fila.slice(i, i + LOTE).map(({ entidade, id, campos, base_rev, apagar }) => ({
        entidade, id, campos, base_rev, apagar,
      }));
      const resposta = await chamar('./api/sync', { metodo: 'POST', corpo: { mudancas: lote } });
      for (const r of resposta.rejeitados ?? []) {
        emitir('estudos:rejeitado', { entidade: r.entidade, id: r.id, codigo: r.codigo, erro: r.erro });
      }
      await trava(() => tirarDaFila(lote));
      enviadas += lote.length;
    }
    return enviadas;
  }

  async function enviarPrints() {
    let enviados = 0;
    const pendentes = await trava(() => db.printsPendentesTodos());
    for (const p of pendentes) {
      const formulario = new FormData();
      formulario.append('id', p.id);
      formulario.append('assunto_id', p.assunto_id);
      formulario.append('ordem', String(p.ordem));
      formulario.append('arquivo', p.blob, `${p.id}.img`);
      try {
        await chamar('./api/prints', { metodo: 'POST', formulario });
      } catch (e) {
        if (!(e instanceof ErroApi) || !CODIGOS_PRINT_PERMANENTES.includes(e.status)) throw e;
        await trava(async () => {
          await db.printPendenteApagar(p.id);
          await db.apagarLocal('prints', p.id);
        });
        emitir('estudos:rejeitado', { entidade: 'prints', id: p.id, codigo: e.codigo, erro: e.message });
        avisar();
        continue;
      }
      await trava(() => db.printPendenteApagar(p.id));
      enviados++;
    }
    return enviados;
  }

  // Arquivos do Baú pendentes. Rodam antes de enviarFila: uma edição (nota, categoria) feita enquanto o
  // arquivo estava pendente só chega ao servidor depois que a linha existe lá.
  async function enviarArquivos() {
    let enviados = 0;
    const pendentes = await trava(() => db.arquivosPendentesTodos());
    for (const a of pendentes) {
      const formulario = new FormData();
      formulario.append('id', a.id);
      formulario.append('nome', a.nome);
      if (a.categoria_id) formulario.append('categoria_id', a.categoria_id);
      formulario.append('arquivo', a.blob, a.nome);
      try {
        await chamar('./api/bau/arquivos', { metodo: 'POST', formulario });
      } catch (e) {
        // Sem rede ou sem sessão: para tudo (como antes). Outro erro do servidor (ex.: 500 por disco cheio):
        // o arquivo fica pendente para a próxima rodada, e o resto da sincronização segue.
        if (!(e instanceof ErroApi)) throw e;
        if (!CODIGOS_PRINT_PERMANENTES.includes(e.status)) continue;
        // Recusado de vez: sai do aparelho, junto com edições dele que ainda estavam na fila.
        await trava(async () => {
          await db.arquivoPendenteApagar(a.id);
          await db.apagarLocal('bau_itens', a.id);
          const fila = await db.filaTodos();
          await db.filaGravar(fila.filter((f) => !(f.entidade === 'bau_itens' && f.id === a.id)));
        });
        emitir('estudos:rejeitado', { entidade: 'bau_itens', id: a.id, codigo: e.codigo, erro: e.message });
        avisar();
        continue;
      }
      // Enviado: a linha local deixa de ser pendente (o pull traz a versão do servidor em seguida).
      await trava(async () => {
        await db.arquivoPendenteApagar(a.id);
        const local = await db.pegar('bau_itens', a.id);
        if (local) {
          const { pendente, ...resto } = local;
          await db.gravarLocal('bau_itens', [resto]);
        }
      });
      enviados++;
    }
    return enviados;
  }

  async function puxar() {
    const desde = (await db.meta('rev')) ?? 0;
    const resposta = await chamar(`./api/sync?desde=${desde}`);
    // Entidade desconhecida pelo cliente é ignorada: não existe store para ela.
    const remotas = [];
    for (const [entidade, linhas] of Object.entries(resposta.mudancas ?? {})) {
      if (!ENTIDADES.includes(entidade)) continue;
      for (const linha of linhas) remotas.push({ ...linha, entidade });
    }
    await trava(async () => {
      const fila = await db.filaTodos();
      const entidades = [...new Set(remotas.map((r) => r.entidade))];
      const locais = new Map();
      for (const e of entidades) {
        locais.set(e, new Map((await db.todos(e)).map((l) => [l.id, l])));
      }
      const nova = aplicarMudancas(locais, remotas, fila);
      for (const r of remotas) {
        if (fila.some((f) => f.entidade === r.entidade && f.id === r.id)) continue;
        const linha = nova.get(r.entidade)?.get(r.id);
        if (linha) await db.gravarLocal(r.entidade, [linha]);
        else await db.apagarLocal(r.entidade, r.id);
      }
      await db.meta('rev', resposta.rev_atual ?? desde);
    });
    return remotas.length;
  }

  async function executar() {
    let enviadas = 0;
    let recebidas = 0;
    try {
      if (!encerrado) enviadas = await enviarArquivos();
      if (!encerrado) enviadas += await enviarFila();
      if (!encerrado) enviadas += await enviarPrints();
      if (!encerrado) recebidas = await puxar();
    } catch (e) {
      if (e instanceof SemSessao) {
        emitir('estudos:precisa-login', {});
      } else if (!(e instanceof SemRede)) {
        avisar();
        throw e;
      }
    }
    avisar();
    return { enviadas, recebidas };
  }

  // Espera a execução em curso (se houver) terminar, sem lançar erro.
  function aguardar() {
    return (emCurso ?? Promise.resolve()).catch(() => {});
  }

  // Pedido feito durante uma execução (ex.: arquivo anexado enquanto outro subia) ganha uma rodada logo depois,
  // em vez de esperar o próximo disparo (até 3 min). Vários pedidos nesse meio-tempo viram uma rodada só.
  let deNovo = false;
  function sincronizar() {
    if (emCurso) {
      deNovo = true;
      return emCurso;
    }
    deNovo = false;
    emCurso = executar().finally(() => {
      emCurso = null;
      if (deNovo && !encerrado) sincronizar().catch(() => {});
    });
    return emCurso;
  }

  async function salvar(entidade, campos) {
    const { id: idInformado, ...dados } = campos;
    const id = idInformado ?? uuid();
    const linha = await trava(async () => {
      const anterior = await db.pegar(entidade, id);
      const nova = { ...(anterior ?? {}), ...dados, id };
      await db.gravarLocal(entidade, [nova]);
      const base_rev = anterior?.rev ?? null;
      const fila = await db.filaTodos();
      await db.filaGravar(fundirFila(fila, { entidade, id, campos: dados, base_rev, apagar: false }));
      return nova;
    });
    avisar();
    if (automatico) sincronizar().catch(() => {});
    return linha;
  }

  async function apagar(entidade, id) {
    await trava(async () => {
      const anterior = await db.pegar(entidade, id);
      const base_rev = anterior?.rev ?? null;
      const fila = await db.filaTodos();
      await db.filaGravar(fundirFila(fila, { entidade, id, campos: {}, base_rev, apagar: true }));
      await db.apagarLocal(entidade, id);
    });
    avisar();
    if (automatico) sincronizar().catch(() => {});
  }

  async function enviarPrint(assuntoId, blob, ordem) {
    const id = uuid();
    await trava(async () => {
      await db.printPendenteGravar({ id, assunto_id: assuntoId, ordem, blob });
      await db.gravarLocal('prints', [{ id, assunto_id: assuntoId, ordem, pendente: true }]);
    });
    avisar();
    if (automatico) sincronizar().catch(() => {});
    return id;
  }

  // Guarda um arquivo do Baú para envio. A linha local aparece na hora, marcada como pendente.
  async function enviarArquivo({ blob, nome, mime, categoria_id = null }) {
    const id = uuid();
    const titulo = nome.replace(/\.[^.]+$/, '') || nome;
    await trava(async () => {
      await db.arquivoPendenteGravar({ id, blob, nome, mime, categoria_id });
      await db.gravarLocal('bau_itens', [{
        id, tipo: 'arquivo', titulo, arquivo_nome: nome, arquivo_mime: mime, arquivo_bytes: blob.size,
        categoria_id, criado_em: Date.now(), apagado_em: null, pendente: true,
      }]);
    });
    avisar();
    if (automatico) sincronizar().catch(() => {});
    return id;
  }

  // Arquivo pendente nunca chegou ao servidor: sai só do aparelho. Enviado: entra na fila de exclusão.
  async function apagarArquivo(item) {
    if (!item.pendente) return apagar('bau_itens', item.id);
    await trava(async () => {
      await db.arquivoPendenteApagar(item.id);
      await db.apagarLocal('bau_itens', item.id);
      const fila = await db.filaTodos();
      await db.filaGravar(fila.filter((f) => !(f.entidade === 'bau_itens' && f.id === item.id)));
    });
    avisar();
  }

  return {
    salvar,
    apagar,
    enviarPrint,
    enviarArquivo,
    apagarArquivo,
    sincronizar,
    aguardar,
    // Para novas etapas e devolve promessa que resolve quando a execução em curso acaba.
    encerrar() {
      encerrado = true;
      return aguardar();
    },
    reabrir() {
      encerrado = false;
    },
    aoMudar(fn) {
      ouvintes.add(fn);
      return () => ouvintes.delete(fn);
    },
    emitir,
  };
}

// Instância padrão usada pelas telas.
const padrao = criarSync();

export const salvar = (...args) => padrao.salvar(...args);
export const apagar = (...args) => padrao.apagar(...args);
export const enviarPrint = (...args) => padrao.enviarPrint(...args);
export const enviarArquivo = (...args) => padrao.enviarArquivo(...args);
export const apagarArquivo = (...args) => padrao.apagarArquivo(...args);
export const sincronizar = () => padrao.sincronizar();
export const aguardarSincronizacao = () => padrao.aguardar();
export const aoMudar = (fn) => padrao.aoMudar(fn);

// Liga os disparos: ao abrir, ao voltar ao app, ao ficar online e a cada 3 min com o app aberto.
export function iniciarSincronizacao() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => Promise.resolve();
  padrao.reabrir();
  const aoVoltar = () => { if (document.visibilityState === 'visible') padrao.sincronizar().catch(() => {}); };
  const aoConectar = () => padrao.sincronizar().catch(() => {});
  document.addEventListener('visibilitychange', aoVoltar);
  window.addEventListener('online', aoConectar);
  const timer = setInterval(aoConectar, INTERVALO_MS);
  aoConectar();
  // Para os disparos e devolve promessa que resolve quando a sincronização em curso termina.
  return () => {
    document.removeEventListener('visibilitychange', aoVoltar);
    window.removeEventListener('online', aoConectar);
    clearInterval(timer);
    return padrao.encerrar();
  };
}
