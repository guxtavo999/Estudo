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

function dbFalso() {
  const lojas = new Map();
  const meta = new Map();
  const loja = (e) => {
    if (!lojas.has(e)) lojas.set(e, new Map());
    return lojas.get(e);
  };
  return {
    lojas,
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
  };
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
