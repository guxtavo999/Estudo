import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fundirFila, aplicarMudancas, criarSync } from '../../public/js/dados/sync.js';
import { SemSessao, SemRede, ErroApi } from '../../public/js/dados/api.js';

test('fundirFila: duas edições no mesmo id viram 1 item com campos combinados e base_rev da primeira', () => {
  const fila = [{ entidade: 'notas', id: 'n1', campos: { texto: 'a' }, base_rev: 5, apagar: false }];
  const r = fundirFila(fila, { entidade: 'notas', id: 'n1', campos: { ordem: 2 }, base_rev: 9, apagar: false });
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].campos, { texto: 'a', ordem: 2 });
  assert.equal(r[0].base_rev, 5);
  assert.equal(r[0].apagar, false);
});

test('fundirFila: ids diferentes continuam em itens separados', () => {
  const r = fundirFila([], { entidade: 'notas', id: 'n1', campos: { texto: 'a' }, base_rev: 1, apagar: false });
  const r2 = fundirFila(r, { entidade: 'notas', id: 'n2', campos: { texto: 'b' }, base_rev: 1, apagar: false });
  assert.equal(r2.length, 2);
});

test('fundirFila: apagar depois de editar vira apagar:true e mantém base_rev', () => {
  const fila = [{ entidade: 'notas', id: 'n1', campos: { texto: 'a' }, base_rev: 3, apagar: false }];
  const r = fundirFila(fila, { entidade: 'notas', id: 'n1', campos: {}, base_rev: 7, apagar: true });
  assert.equal(r.length, 1);
  assert.equal(r[0].apagar, true);
  assert.equal(r[0].base_rev, 3);
});

test('aplicarMudancas: remota apagada remove a linha local', () => {
  const locais = new Map([
    ['notas', new Map([['n1', { id: 'n1', texto: 'x', rev: 2 }]])],
  ]);
  const r = aplicarMudancas(locais, [{ entidade: 'notas', id: 'n1', rev: 4, apagado_em: 99, texto: 'x' }], []);
  assert.equal(r.get('notas').has('n1'), false);
});

test('aplicarMudancas: remota mais nova de id que está na fila mantém o local', () => {
  const locais = new Map([
    ['notas', new Map([['n1', { id: 'n1', texto: 'meu', rev: 2 }]])],
  ]);
  const fila = [{ entidade: 'notas', id: 'n1', campos: { texto: 'meu' }, base_rev: 2, apagar: false }];
  const r = aplicarMudancas(locais, [{ entidade: 'notas', id: 'n1', rev: 9, apagado_em: null, texto: 'do servidor' }], fila);
  assert.equal(r.get('notas').get('n1').texto, 'meu');
});

test('aplicarMudancas: remota vence local quando o id não está na fila', () => {
  const locais = new Map([
    ['notas', new Map([['n1', { id: 'n1', texto: 'velho', rev: 2 }]])],
  ]);
  const r = aplicarMudancas(locais, [{ entidade: 'notas', id: 'n1', rev: 9, apagado_em: null, texto: 'novo' }], []);
  assert.equal(r.get('notas').get('n1').texto, 'novo');
});

const tick = () => new Promise((r) => setTimeout(r, 0));

function dbFalso() {
  const lojas = new Map();
  const meta = new Map();
  const loja = (e) => {
    if (!lojas.has(e)) lojas.set(e, new Map());
    return lojas.get(e);
  };
  const obj = {
    async todos(e) { return [...loja(e).values()]; },
    async pegar(e, id) { return loja(e).get(id) ?? null; },
    async gravarLocal(e, linhas) { for (const l of linhas) loja(e).set(l.id, l); },
    async apagarLocal(e, id) { loja(e).delete(id); },
    async meta(k, v) {
      if (v === undefined) return meta.get(k);
      meta.set(k, v);
    },
    async filaTodos() { return [...(lojas.get('fila')?.values() ?? [])]; },
    async filaGravar(itens) {
      loja('fila').clear();
      for (const it of itens) loja('fila').set(it.entidade + ':' + it.id, it);
    },
    async printPendenteGravar(r) { loja('prints_pendentes').set(r.id, r); },
    async printPendenteApagar(id) { loja('prints_pendentes').delete(id); },
    async printsPendentesTodos() { return [...loja('prints_pendentes').values()]; },
    async arquivoPendenteGravar(r) { loja('arquivos_pendentes').set(r.id, r); },
    async arquivoPendenteApagar(id) { loja('arquivos_pendentes').delete(id); },
    async arquivosPendentesTodos() { return [...loja('arquivos_pendentes').values()]; },
  };
  // Cada operação cede a vez antes de rodar: deixa intercalar operações concorrentes de verdade.
  for (const k of Object.keys(obj)) {
    const f = obj[k];
    obj[k] = async (...args) => { await tick(); return f(...args); };
  }
  return obj;
}

test('sincronizar: SemSessao mantém a fila e emite estudos:precisa-login', async () => {
  const db = dbFalso();
  let login = 0;
  const alvo = new EventTarget();
  const s = criarSync({
    chamar: async () => { throw new SemSessao(); },
    db,
    alvo,
    automatico: false,
  });
  alvo.addEventListener('estudos:precisa-login', () => login++);
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'oi' });
  const antes = (await db.filaTodos()).length;
  await s.sincronizar();
  assert.equal((await db.filaTodos()).length, antes);
  assert.equal(login, 1);
});

test('sincronizar: depois de trocar chamar por um ok, fila vai a zero', async () => {
  const db = dbFalso();
  let modo = 'sem_sessao';
  const chamar = async (caminho, opcoes) => {
    if (modo === 'sem_sessao') throw new SemSessao();
    if (opcoes?.metodo === 'POST' || opcoes?.method === 'POST') return { ok: true, rev_atual: 1, conflitos: [], rejeitados: [] };
    return { ok: true, rev_atual: 1, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'oi' });
  await s.sincronizar();
  modo = 'ok';
  await s.sincronizar();
  assert.equal((await db.filaTodos()).length, 0);
});

test('sincronizar: SemRede mantém a fila e não emite evento de login', async () => {
  const db = dbFalso();
  let login = 0;
  const alvo = new EventTarget();
  alvo.addEventListener('estudos:precisa-login', () => login++);
  const s = criarSync({
    chamar: async () => { throw new SemRede(); },
    db,
    alvo,
    automatico: false,
  });
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'oi' }).catch(() => {});
  const antes = (await db.filaTodos()).length;
  await s.sincronizar();
  assert.equal((await db.filaTodos()).length, antes);
  assert.equal(login, 0);
});

test('sincronizar: rejeitados saem da fila e geram estudos:rejeitado', async () => {
  const db = dbFalso();
  const alvo = new EventTarget();
  let rejeitado = null;
  alvo.addEventListener('estudos:rejeitado', (e) => { rejeitado = e.detail; });
  const chamar = async (caminho, opcoes) => {
    if (opcoes?.metodo === 'POST' || opcoes?.method === 'POST') {
      return { ok: true, rev_atual: 0, conflitos: [], rejeitados: [{ entidade: 'notas', id: 'n1', codigo: 'campo_invalido', erro: 'Campo inválido: texto.' }] };
    }
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo, automatico: false });
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'oi' });
  await s.sincronizar();
  assert.equal((await db.filaTodos()).length, 0);
  assert.ok(rejeitado);
});

test('sincronizar: duas chamadas simultâneas compartilham a mesma execução', async () => {
  const db = dbFalso();
  let posts = 0;
  const chamar = async (caminho, opcoes) => {
    if (opcoes?.metodo === 'POST' || opcoes?.method === 'POST') {
      posts++;
      await new Promise((r) => setTimeout(r, 10));
      return { ok: true, rev_atual: 0, conflitos: [], rejeitados: [] };
    }
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'oi' });
  await Promise.all([s.sincronizar(), s.sincronizar()]);
  assert.equal(posts, 1);
});

test('C1: edição feita com o POST em curso sobrevive ao envio e ao pull', async () => {
  const db = dbFalso();
  let liberar;
  const gate = new Promise((r) => { liberar = r; });
  let chegou;
  const postIniciado = new Promise((r) => { chegou = r; });
  const chamar = async (caminho, opcoes) => {
    if (opcoes?.metodo === 'POST') {
      chegou();
      await gate;
      return { ok: true, rev_atual: 0, conflitos: [], rejeitados: [] };
    }
    return { ok: true, rev_atual: 9, mudancas: { notas: [{ id: 'n1', rev: 9, assunto_id: 'a1', texto: 'servidor', apagado_em: null }] } };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'v1' });
  const envio = s.sincronizar();
  await postIniciado;
  await s.salvar('notas', { id: 'n1', texto: 'v2' });
  liberar();
  await envio;
  const fila = await db.filaTodos();
  assert.equal(fila.length, 1);
  assert.equal(fila[0].campos.texto, 'v2');
  assert.equal((await db.pegar('notas', 'n1')).texto, 'v2');
});

test('I1: salvar que ocorre durante o pull não é sobrescrito pelo servidor', async () => {
  const db = dbFalso();
  const chamar = async (caminho) => {
    if (caminho.startsWith('./api/sync?')) {
      return { ok: true, rev_atual: 9, mudancas: { notas: [{ id: 'n1', rev: 9, assunto_id: 'a1', texto: 'servidor', apagado_em: null }] } };
    }
    return { ok: true };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  let disparou = false;
  let edicao = null;
  const todosOriginal = db.todos;
  db.todos = async (e) => {
    if (!disparou) {
      disparou = true;
      edicao = s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'meu' });
      await new Promise((r) => setTimeout(r, 20)); // o salvar termina antes de o pull gravar
    }
    return todosOriginal(e);
  };
  await s.sincronizar();
  await edicao;
  assert.equal((await db.pegar('notas', 'n1')).texto, 'meu');
  assert.equal((await db.filaTodos()).length, 1);
});

test('I3: entidade desconhecida no pull é ignorada e o resto sincroniza', async () => {
  const db = dbFalso();
  const chamar = async (caminho) => {
    if (caminho.startsWith('./api/sync?')) {
      return {
        ok: true,
        rev_atual: 4,
        mudancas: {
          desconhecida: [{ id: 'x', rev: 4, apagado_em: null }],
          notas: [{ id: 'n1', rev: 4, assunto_id: 'a1', texto: 'ok', apagado_em: null }],
        },
      };
    }
    return { ok: true };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  const r = await s.sincronizar();
  assert.equal(r.recebidas, 1);
  assert.equal((await db.pegar('notas', 'n1')).texto, 'ok');
  assert.equal(await db.meta('rev'), 4);
});

test('print: envio ok remove a pendência e o pull não duplica a linha', async () => {
  const db = dbFalso();
  let idPrint;
  const chamar = async (caminho) => {
    if (caminho === './api/prints') return { ok: true, print: {} };
    if (caminho.startsWith('./api/sync?')) {
      return { ok: true, rev_atual: 5, mudancas: { prints: [{ id: idPrint, rev: 5, assunto_id: 'a1', ordem: 1, arquivo: 'x.jpg', apagado_em: null }] } };
    }
    return { ok: true };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  idPrint = await s.enviarPrint('a1', new Blob(['abc'], { type: 'image/jpeg' }), 1);
  await s.sincronizar();
  assert.equal((await db.printsPendentesTodos()).length, 0);
  const locais = await db.todos('prints');
  assert.equal(locais.length, 1);
  assert.equal(locais[0].pendente, undefined);
  assert.equal(locais[0].rev, 5);
});

test('print: 413 descarta o print e emite estudos:rejeitado com a mensagem do servidor', async () => {
  const db = dbFalso();
  const alvo = new EventTarget();
  let evento = null;
  alvo.addEventListener('estudos:rejeitado', (e) => { evento = e.detail; });
  const chamar = async (caminho) => {
    if (caminho === './api/prints') throw new ErroApi('A imagem passou de 8 MB.', 'imagem_grande', 413);
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo, automatico: false });
  const id = await s.enviarPrint('a1', new Blob(['abc']), 1);
  await s.sincronizar();
  assert.equal((await db.printsPendentesTodos()).length, 0);
  assert.equal(await db.pegar('prints', id), null);
  assert.equal(evento.entidade, 'prints');
  assert.equal(evento.id, id);
  assert.equal(evento.erro, 'A imagem passou de 8 MB.');
});

test('print: erro de rede mantém o print pendente', async () => {
  const db = dbFalso();
  const chamar = async (caminho) => {
    if (caminho === './api/prints') throw new SemRede();
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  const id = await s.enviarPrint('a1', new Blob(['abc']), 1);
  await s.sincronizar();
  assert.equal((await db.printsPendentesTodos()).length, 1);
  assert.ok(await db.pegar('prints', id));
});

test('C1b: salvar entre a leitura e a escrita da remoção da fila não se perde', async () => {
  const db = dbFalso();
  const chamar = async (caminho, opcoes) => {
    if (opcoes?.metodo === 'POST') return { ok: true, rev_atual: 0, conflitos: [], rejeitados: [] };
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'v1' });
  const originalTodos = db.filaTodos;
  const originalGravar = db.filaGravar;
  let leituras = 0;
  let edicao = null;
  db.filaTodos = async () => { leituras++; return originalTodos(); };
  db.filaGravar = async (itens) => {
    // Segunda leitura é a do tirarDaFila (depois do POST). A escrita dele fica pendente
    // enquanto uma edição do usuário tenta gravar: sem a trava, a escrita stale apaga a edição.
    if (leituras === 2 && edicao === null) {
      edicao = s.salvar('notas', { id: 'n1', texto: 'v2' });
      // Sem trava, a edição termina em poucos ticks e cai antes desta escrita stale; com trava, espera.
      await Promise.race([edicao, new Promise((res) => setTimeout(res, 50))]);
    }
    return originalGravar(itens);
  };
  await s.sincronizar();
  await edicao;
  const fila = await originalTodos();
  assert.equal(fila.length, 1);
  assert.equal(fila[0].campos.texto, 'v2');
});

test('encerrar espera o pull em curso e nada é gravado nem buscado depois disso', async () => {
  const db = dbFalso();
  let pulls = 0;
  let liberarPull = null;
  const chamar = async (caminho, opcoes) => {
    if (opcoes?.metodo === 'POST') return { ok: true, rev_atual: 0, conflitos: [], rejeitados: [] };
    pulls++;
    await new Promise((r) => { liberarPull = r; }); // pull lento, segurado pelo teste
    return {
      ok: true,
      rev_atual: 5,
      mudancas: { notas: [{ id: 'n9', rev: 5, apagado_em: null, texto: 'do servidor', criado_em: 0, atualizado_em: 0 }] },
    };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  const emCurso = s.sincronizar();
  while (!liberarPull) await tick();

  const parar = s.encerrar(); // o pull ainda não terminou
  liberarPull();
  await parar;
  assert.equal((await db.todos('notas')).length, 1, 'o pull em curso precisa ter terminado antes de encerrar resolver');

  // Simula a limpeza do aparelho logo após o encerramento.
  await db.apagarLocal('notas', 'n9');
  await emCurso;
  await s.sincronizar(); // depois de encerrar, nova execução não busca nada
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(pulls, 1);
  assert.equal((await db.todos('notas')).length, 0, 'nenhuma escrita depois do encerramento');
});

test('arquivo do Baú: aparece local na hora, sobe antes da fila e deixa de ser pendente', async () => {
  const db = dbFalso();
  const ordem = [];
  let formulario = null;
  const chamar = async (caminho, opcoes) => {
    if (caminho === './api/bau/arquivos') { ordem.push('arquivo'); formulario = opcoes.formulario; return { ok: true, item: {} }; }
    if (caminho === './api/sync' && opcoes?.metodo === 'POST') { ordem.push('fila'); return { ok: true, rev_atual: 1, conflitos: [], rejeitados: [] }; }
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  const id = await s.enviarArquivo({ blob: new Blob(['%PDF-1']), nome: 'Currículo.pdf', mime: 'application/pdf', categoria_id: 'c1' });
  const local = await db.pegar('bau_itens', id);
  assert.equal(local.tipo, 'arquivo');
  assert.equal(local.titulo, 'Currículo');
  assert.equal(local.pendente, true);
  await s.salvar('bau_itens', { id, nota: 'versão de dezembro' });
  await s.sincronizar();
  assert.deepEqual(ordem, ['arquivo', 'fila']);
  assert.equal(formulario.get('id'), id);
  assert.equal(formulario.get('nome'), 'Currículo.pdf');
  assert.equal(formulario.get('categoria_id'), 'c1');
  assert.equal((await db.arquivosPendentesTodos()).length, 0);
  assert.equal((await db.pegar('bau_itens', id)).pendente, undefined);
});

test('arquivo do Baú: 415 descarta pendência e linha local e emite estudos:rejeitado', async () => {
  const db = dbFalso();
  const alvo = new EventTarget();
  let evento = null;
  alvo.addEventListener('estudos:rejeitado', (e) => { evento = e.detail; });
  const chamar = async (caminho) => {
    if (caminho === './api/bau/arquivos') throw new ErroApi('Envie uma foto (JPG, PNG ou WebP) ou um PDF.', 'tipo_invalido', 415);
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo, automatico: false });
  const id = await s.enviarArquivo({ blob: new Blob(['x']), nome: 'x.pdf', mime: 'application/pdf' });
  await s.sincronizar();
  assert.equal((await db.arquivosPendentesTodos()).length, 0);
  assert.equal(await db.pegar('bau_itens', id), null);
  assert.equal(evento.entidade, 'bau_itens');
});

test('arquivo do Baú: apagar pendente remove só do aparelho, sem pedir exclusão ao servidor', async () => {
  const db = dbFalso();
  const s = criarSync({ chamar: async () => ({ ok: true }), db, alvo: new EventTarget(), automatico: false });
  const id = await s.enviarArquivo({ blob: new Blob(['x']), nome: 'a.jpg', mime: 'image/jpeg' });
  await s.salvar('bau_itens', { id, nota: 'x' });
  await s.apagarArquivo(await db.pegar('bau_itens', id));
  assert.equal(await db.pegar('bau_itens', id), null);
  assert.equal((await db.arquivosPendentesTodos()).length, 0);
  assert.equal((await db.filaTodos()).length, 0);
});

test('sincronizar pedido durante uma execução roda de novo logo depois (uma rodada só)', async () => {
  const db = dbFalso();
  let puxadas = 0;
  let liberar;
  const portao = new Promise((r) => { liberar = r; });
  const chamar = async (caminho) => {
    if (caminho.startsWith('./api/sync?')) {
      puxadas++;
      if (puxadas === 1) await portao;
    }
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  const primeira = s.sincronizar();
  await tick(); await tick();
  s.sincronizar();
  s.sincronizar();
  liberar();
  await primeira;
  for (let i = 0; i < 20; i++) await tick();
  await s.aguardar();
  assert.equal(puxadas, 2);
});

test('arquivo do Baú: erro 500 no upload não trava a fila; a edição do arquivo espera o upload', async () => {
  const db = dbFalso();
  const enviados = [];
  const chamar = async (caminho, opcoes) => {
    if (caminho === './api/bau/arquivos') throw new ErroApi('Erro interno. Tente de novo.', 'erro_interno', 500);
    if (caminho === './api/sync' && opcoes?.metodo === 'POST') {
      enviados.push(...opcoes.corpo.mudancas.map((m) => `${m.entidade}:${m.id}`));
      return { ok: true, rev_atual: 1, conflitos: [], rejeitados: [] };
    }
    return { ok: true, rev_atual: 0, mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  const id = await s.enviarArquivo({ blob: new Blob(['x']), nome: 'cv.pdf', mime: 'application/pdf' });
  await s.salvar('bau_itens', { id, nota: 'meu cv' });
  await s.salvar('notas', { id: 'n1', assunto_id: 'a1', texto: 'oi' });
  await s.sincronizar();
  assert.deepEqual(enviados, ['notas:n1']);
  assert.equal((await db.arquivosPendentesTodos()).length, 1);
  assert.deepEqual((await db.filaTodos()).map((f) => `${f.entidade}:${f.id}`), [`bau_itens:${id}`]);
});

test('arquivo do Baú: recusado de vez leva junto as edições dele da fila', async () => {
  const db = dbFalso();
  const chamar = async (caminho) => {
    if (caminho === './api/bau/arquivos') throw new ErroApi('O arquivo passou de 10 MB.', 'arquivo_grande', 413);
    return { ok: true, rev_atual: 0, conflitos: [], rejeitados: [], mudancas: {} };
  };
  const s = criarSync({ chamar, db, alvo: new EventTarget(), automatico: false });
  const id = await s.enviarArquivo({ blob: new Blob(['x']), nome: 'cv.pdf', mime: 'application/pdf' });
  await s.salvar('bau_itens', { id, nota: 'meu cv' });
  await s.sincronizar();
  assert.equal((await db.filaTodos()).length, 0);
});
