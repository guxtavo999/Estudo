// Chamadas à API. Caminhos sempre relativos (./api/...). Erros viram classes para a camada de sync decidir.

export class SemSessao extends Error {
  constructor(mensagem = 'Sessão expirada. Entre de novo.') {
    super(mensagem);
    this.name = 'SemSessao';
  }
}

export class SemRede extends Error {
  constructor(mensagem = 'Sem conexão. As mudanças ficam salvas aqui até voltar.') {
    super(mensagem);
    this.name = 'SemRede';
  }
}

export class ErroApi extends Error {
  constructor(mensagem, codigo, status = 0) {
    super(mensagem);
    this.name = 'ErroApi';
    this.codigo = codigo;
    this.status = status;
  }
}

// opcoes: { metodo?: 'GET'|'POST'|..., corpo?: object, formulario?: FormData }
export async function chamar(caminho, opcoes = {}) {
  const metodo = opcoes.metodo ?? 'GET';
  const cabecalhos = { 'X-Estudos': '1' };
  let corpo;
  if (opcoes.formulario) {
    corpo = opcoes.formulario; // o navegador define o Content-Type multipart
  } else if (opcoes.corpo !== undefined) {
    cabecalhos['Content-Type'] = 'application/json';
    corpo = JSON.stringify(opcoes.corpo);
  }

  let resposta;
  try {
    resposta = await fetch(caminho, {
      method: metodo,
      headers: cabecalhos,
      body: corpo,
      credentials: 'same-origin',
    });
  } catch {
    throw new SemRede();
  }

  let dados = null;
  try {
    dados = await resposta.json();
  } catch {
    dados = null;
  }

  if (resposta.status === 401) {
    throw new SemSessao();
  }
  if (!dados || dados.ok === false) {
    throw new ErroApi(dados?.erro ?? 'Algo deu errado. Tente de novo.', dados?.codigo ?? 'erro_desconhecido', resposta.status);
  }
  return dados;
}
