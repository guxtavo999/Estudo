// Camada fina sobre IndexedDB. Sem regra de negócio: só guarda e devolve linhas.
// Um store por entidade, mais 'fila', 'meta' e 'prints_pendentes'.
import { aviso } from '../ui/aviso.js';

const NOME = 'estudos';
const VERSAO = 1;
export const ENTIDADES = ['materias', 'assuntos', 'notas', 'prints', 'bau_itens', 'cards', 'atividade'];

let conexao = null;

function abrir() {
  if (conexao) return conexao;
  conexao = new Promise((resolver, rejeitar) => {
    const req = indexedDB.open(NOME, VERSAO);
    req.onupgradeneeded = () => {
      const bd = req.result;
      for (const e of ENTIDADES) bd.createObjectStore(e, { keyPath: 'id' });
      bd.createObjectStore('fila', { keyPath: 'chave' });
      bd.createObjectStore('meta', { keyPath: 'chave' });
      bd.createObjectStore('prints_pendentes', { keyPath: 'id' });
    };
    // Outra aba ainda usa a versão antiga: a abertura espera até ela fechar. Avisa o usuário enquanto espera.
    req.onblocked = () => aviso('Feche outras abas do app para atualizar.', 'erro');
    req.onsuccess = () => {
      const bd = req.result;
      // Uma aba mais nova quer atualizar o banco: solta esta conexão e a próxima chamada abre de novo.
      bd.onversionchange = () => {
        bd.close();
        conexao = null;
      };
      resolver(bd);
    };
    req.onerror = () => rejeitar(req.error);
  });
  // Falha ao abrir não fica grudada: a próxima chamada tenta de novo.
  conexao.catch(() => { conexao = null; });
  return conexao;
}

// Executa uma operação numa transação e espera o fim dela.
async function transacao(lojas, modo, fn) {
  const bd = await abrir();
  return new Promise((resolver, rejeitar) => {
    const tx = bd.transaction(lojas, modo);
    let resultado;
    tx.oncomplete = () => resolver(resultado);
    tx.onerror = () => rejeitar(tx.error);
    tx.onabort = () => rejeitar(tx.error);
    resultado = fn(tx);
  });
}

function pedido(req) {
  return new Promise((resolver, rejeitar) => {
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rejeitar(req.error);
  });
}

export async function todos(entidade) {
  const bd = await abrir();
  return pedido(bd.transaction(entidade).objectStore(entidade).getAll());
}

export async function pegar(entidade, id) {
  const bd = await abrir();
  const valor = await pedido(bd.transaction(entidade).objectStore(entidade).get(id));
  return valor ?? null;
}

export async function gravarLocal(entidade, linhas) {
  return transacao([entidade], 'readwrite', (tx) => {
    const loja = tx.objectStore(entidade);
    for (const linha of linhas) loja.put(linha);
  });
}

export async function apagarLocal(entidade, id) {
  return transacao([entidade], 'readwrite', (tx) => {
    tx.objectStore(entidade).delete(id);
  });
}

// meta(chave) lê; meta(chave, valor) grava.
export async function meta(chave, valor) {
  if (valor === undefined) {
    const bd = await abrir();
    const linha = await pedido(bd.transaction('meta').objectStore('meta').get(chave));
    return linha?.valor;
  }
  return transacao(['meta'], 'readwrite', (tx) => {
    tx.objectStore('meta').put({ chave, valor });
  });
}

export async function filaTodos() {
  const bd = await abrir();
  return pedido(bd.transaction('fila').objectStore('fila').getAll());
}

// Substitui a fila inteira pela lista dada.
export async function filaGravar(itens) {
  return transacao(['fila'], 'readwrite', (tx) => {
    const loja = tx.objectStore('fila');
    loja.clear();
    for (const item of itens) loja.put({ ...item, chave: `${item.entidade}:${item.id}` });
  });
}

export async function printPendenteGravar(registro) {
  return transacao(['prints_pendentes'], 'readwrite', (tx) => {
    tx.objectStore('prints_pendentes').put(registro);
  });
}

export async function printPendentePegar(id) {
  const bd = await abrir();
  const valor = await pedido(bd.transaction('prints_pendentes').objectStore('prints_pendentes').get(id));
  return valor ?? null;
}

export async function printPendenteApagar(id) {
  return transacao(['prints_pendentes'], 'readwrite', (tx) => {
    tx.objectStore('prints_pendentes').delete(id);
  });
}

export async function printsPendentesTodos() {
  const bd = await abrir();
  return pedido(bd.transaction('prints_pendentes').objectStore('prints_pendentes').getAll());
}

// Apaga todas as lojas locais (fila, meta e prints pendentes inclusos). Usado ao sair do aparelho.
export async function apagarTudo() {
  const lojas = [...ENTIDADES, 'fila', 'meta', 'prints_pendentes'];
  return transacao(lojas, 'readwrite', (tx) => {
    for (const nome of lojas) tx.objectStore(nome).clear();
  });
}
