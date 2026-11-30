// Decide o que mostrar ao abrir o app, a partir da resposta de api/estado. Sem DOM, testável.
// Regras:
// - Sessão confirmada pelo servidor -> 'app'. Sem sessão -> 'login'.
// - Sem rede, mas o aparelho já teve sessão confirmada antes (meta 'sessao') -> 'cache' (dados locais).
// - Sem rede e sem sessão conhecida, ou erro do servidor (500, resposta inválida) -> 'erro' (tela cheia, "Tentar de novo").
import { SemSessao, SemRede, ErroApi } from './dados/api.js';

const MENSAGEM_PADRAO = 'Não foi possível falar com o servidor.';

export function decidirInicio({ estado = null, erro = null, sessaoConhecida = false } = {}) {
  if (erro instanceof SemSessao) return { acao: 'login', temSenha: true };
  if (erro instanceof SemRede) {
    if (sessaoConhecida) return { acao: 'cache' };
    return { acao: 'erro', mensagem: 'Sem conexão. Conecte-se para entrar pela primeira vez neste aparelho.' };
  }
  if (erro) {
    // Mensagem do servidor só quando veio no envelope de erro (não na resposta genérica).
    const doServidor = erro instanceof ErroApi && erro.codigo !== 'erro_desconhecido' && erro.message;
    return { acao: 'erro', mensagem: doServidor ? erro.message : MENSAGEM_PADRAO };
  }
  if (estado?.logado) return { acao: 'app' };
  if (estado) return { acao: 'login', temSenha: Boolean(estado.temSenha) };
  return { acao: 'erro', mensagem: MENSAGEM_PADRAO };
}

// Uma renderização em voo só pinta se ainda é a mais nova e o app segue com sessão.
// Login (mostrarLogin) incrementa o turno e zera logado, então renderizações antigas não pintam por cima.
export function podeAplicar({ logado, minha, turno }) {
  return Boolean(logado) && minha === turno;
}
