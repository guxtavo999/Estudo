// Tela de entrada. Sem senha definida: "Crie sua senha". Com senha: "Entrar".
// Usa fetch direto: a API responde 401 para senha errada, e api.js trocaria a mensagem por "Sessão expirada".
import { el } from '../ui/dom.js';

const SENHA_MINIMA = 8;

async function postar(caminho, corpo) {
  let resposta;
  try {
    resposta = await fetch(caminho, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Estudos': '1' },
      body: JSON.stringify(corpo),
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, erro: 'Sem conexão. Tente de novo quando voltar.' };
  }
  let dados = null;
  try {
    dados = await resposta.json();
  } catch {
    dados = null;
  }
  if (resposta.ok && dados?.ok) return { ok: true };
  return { ok: false, erro: dados?.erro ?? 'Algo deu errado. Tente de novo.', codigo: dados?.codigo };
}

export const id = 'login';

// params: { temSenha: boolean, aoEntrar: () => void }
export function montar(alvo, { temSenha = true, aoEntrar = () => {} } = {}) {
  const titulo = temSenha ? 'Entrar' : 'Crie sua senha';
  const textoApoio = temSenha
    ? 'Digite a senha para abrir seus estudos.'
    : `Essa senha protege seus estudos neste app. Use pelo menos ${SENHA_MINIMA} caracteres.`;
  const erroEl = el('p', { classe: 'login-erro', role: 'alert', id: 'login-erro' });
  const botao = el('button', { classe: 'btn', type: 'submit', texto: temSenha ? 'Entrar' : 'Criar senha' });

  const senha = el('input', {
    id: 'senha',
    name: 'senha',
    type: 'password',
    required: true,
    autocomplete: temSenha ? 'current-password' : 'new-password',
    minlength: temSenha ? undefined : SENHA_MINIMA,
  });
  const campos = [el('div', { classe: 'campo' }, [el('label', { for: 'senha', texto: 'Senha' }), senha])];

  let confirmar = null;
  if (!temSenha) {
    confirmar = el('input', { id: 'confirmar', name: 'confirmar', type: 'password', required: true, autocomplete: 'new-password' });
    campos.push(el('div', { classe: 'campo' }, [el('label', { for: 'confirmar', texto: 'Repita a senha' }), confirmar]));
  }

  // Código de instalação (SETUP_TOKEN do config.php): o campo só aparece quando o servidor o exige.
  const codigo = el('input', { id: 'codigo', name: 'codigo', type: 'password', autocomplete: 'off' });
  const campoCodigo = el('div', { classe: 'campo', hidden: true }, [el('label', { for: 'codigo', texto: 'Código de instalação' }), codigo]);
  campos.push(campoCodigo);

  const form = el('form', { novalidate: true }, [...campos, botao, erroEl]);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    erroEl.textContent = '';
    const valor = senha.value;
    if (!temSenha) {
      if (valor.length < SENHA_MINIMA) {
        erroEl.textContent = `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`;
        senha.focus();
        return;
      }
      if (confirmar.value !== valor) {
        erroEl.textContent = 'As senhas não são iguais. Digite as duas de novo.';
        confirmar.focus();
        return;
      }
    }
    if (!valor) {
      erroEl.textContent = 'Digite a senha.';
      senha.focus();
      return;
    }
    botao.disabled = true;
    const corpo = temSenha ? { senha: valor } : { senha: valor, token: codigo.value };
    const r = await postar(temSenha ? './api/entrar' : './api/senha', corpo);
    botao.disabled = false;
    if (!r.ok) {
      erroEl.textContent = r.erro;
      if (r.codigo === 'token_instalacao') {
        campoCodigo.hidden = false;
        codigo.focus();
      } else {
        senha.select();
      }
      return;
    }
    aoEntrar();
  });

  alvo.replaceChildren(
    el('section', { classe: 'login', 'aria-labelledby': 'login-titulo' }, [
      el('div', { classe: 'login-cartao' }, [
        el('div', { classe: 'marca' }, ['estud', el('span', { texto: 'o' })]),
        el('h1', { id: 'login-titulo', texto: titulo }),
        el('p', { texto: textoApoio }),
        form,
      ]),
    ]),
  );
  senha.focus();
  return () => {};
}
