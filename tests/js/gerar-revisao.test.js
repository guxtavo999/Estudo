import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarUm, gerarVarios } from '../../public/js/logica/gerar-revisao.js';

class ErroFalso extends Error {
  constructor(codigo, status) {
    super(codigo);
    this.codigo = codigo;
    this.status = status;
  }
}

function deps(respostas) {
  const chamadas = [];
  const ordem = [];
  return {
    chamadas,
    ordem,
    chamar: async (caminho, opcoes) => {
      chamadas.push({ caminho, corpo: opcoes.corpo });
      const r = respostas.shift();
      if (r instanceof Error) throw r;
      return r;
    },
    aguardar: async () => ordem.push('aguardar'),
    sincronizar: async () => ordem.push('sincronizar'),
  };
}

test('gerarUm chama a rota relativa e sincroniza depois de aguardar a sincronização em curso', async () => {
  const d = deps([{ ok: true, cards: [{ id: 'c1' }], printsPendentes: 1 }]);
  const r = await gerarUm('a1', d);
  assert.equal(d.chamadas[0].caminho, './api/revisao/gerar');
  assert.deepEqual(d.chamadas[0].corpo, { assunto_id: 'a1' });
  assert.deepEqual(d.ordem, ['aguardar', 'sincronizar']);
  assert.deepEqual(r, { cards: [{ id: 'c1' }], printsPendentes: 1 });
});

test('gerarVarios pula assunto sem conteúdo e segue', async () => {
  const d = deps([
    new ErroFalso('sem_conteudo', 400),
    { ok: true, cards: [{ id: 'x' }], printsPendentes: 0 },
  ]);
  const r = await gerarVarios(['a', 'b'], d);
  assert.equal(r.feitos.length, 1);
  assert.equal(r.feitos[0].assuntoId, 'b');
  assert.equal(r.parou, null);
});

test('gerarVarios para no limite diário e informa o erro', async () => {
  const limite = new ErroFalso('ia_limite_dia', 429);
  const d = deps([{ ok: true, cards: [], printsPendentes: 0 }, limite, { ok: true, cards: [], printsPendentes: 0 }]);
  const r = await gerarVarios(['a', 'b', 'c'], d);
  assert.equal(r.feitos.length, 1);
  assert.equal(r.parou, limite);
  assert.equal(d.chamadas.length, 2);
});

test('gerarVarios para na configuração ausente (503)', async () => {
  const d = deps([new ErroFalso('ia_sem_config', 503), { ok: true, cards: [] }]);
  const r = await gerarVarios(['a', 'b'], d);
  assert.equal(r.parou.status, 503);
  assert.equal(d.chamadas.length, 1);
});

test('gerarVarios conta falha de IA (502) e segue', async () => {
  const d = deps([new ErroFalso('ia_invalida', 502), { ok: true, cards: [] }]);
  const r = await gerarVarios(['a', 'b'], d);
  assert.equal(r.falhas, 1);
  assert.equal(r.feitos.length, 1);
});

test('gerarVarios para antes da próxima requisição quando a tela saiu', async () => {
  let vigente = true;
  const d = deps([{ ok: true, cards: [] }, { ok: true, cards: [] }]);
  const r = await gerarVarios(['a', 'b'], {
    ...d,
    continuar: () => vigente,
    aoProgresso: () => { vigente = false; }, // o usuário sai durante o primeiro assunto
  });
  assert.equal(d.chamadas.length, 1);
  assert.equal(r.interrompido, true);
});

test('gerarVarios informa o progresso de cada assunto', async () => {
  const progresso = [];
  const d = deps([{ ok: true, cards: [] }, { ok: true, cards: [] }]);
  await gerarVarios(['a', 'b'], { ...d, aoProgresso: (p) => progresso.push(p.atual) });
  assert.deepEqual(progresso, [1, 2]);
});
