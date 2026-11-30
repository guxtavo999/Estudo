import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidirInicio } from '../../public/js/boot.js';
import { SemSessao, SemRede, ErroApi } from '../../public/js/dados/api.js';

test('sessao confirmada abre o app', () => {
  assert.deepEqual(decidirInicio({ estado: { logado: true, temSenha: true } }), { acao: 'app' });
});

test('sem sessao vai ao login com temSenha', () => {
  assert.deepEqual(decidirInicio({ estado: { logado: false, temSenha: false } }), { acao: 'login', temSenha: false });
});

test('offline com sessao conhecida usa dados locais', () => {
  assert.deepEqual(decidirInicio({ erro: new SemRede(), sessaoConhecida: true }), { acao: 'cache' });
});

test('offline sem sessao conhecida mostra erro, nunca o app', () => {
  assert.equal(decidirInicio({ erro: new SemRede(), sessaoConhecida: false }).acao, 'erro');
});

test('erro do servidor com mensagem mostra a mensagem do servidor', () => {
  const r = decidirInicio({ erro: new ErroApi('Banco indisponível.', 'erro_interno', 500), sessaoConhecida: true });
  assert.deepEqual(r, { acao: 'erro', mensagem: 'Banco indisponível.' });
});

test('erro sem envelope usa a mensagem padrao, mesmo com sessao conhecida', () => {
  const r = decidirInicio({ erro: new ErroApi('Algo deu errado.', 'erro_desconhecido', 500), sessaoConhecida: true });
  assert.deepEqual(r, { acao: 'erro', mensagem: 'Não foi possível falar com o servidor.' });
});

test('SemSessao no estado vai ao login', () => {
  assert.equal(decidirInicio({ erro: new SemSessao() }).acao, 'login');
});

import { podeAplicar } from '../../public/js/boot.js';

test('render antiga ou sem sessão não pinta', () => {
  assert.equal(podeAplicar({ logado: true, minha: 3, turno: 3 }), true);
  assert.equal(podeAplicar({ logado: true, minha: 2, turno: 3 }), false);
  assert.equal(podeAplicar({ logado: false, minha: 3, turno: 3 }), false);
});
