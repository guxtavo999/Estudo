// Camada fina sobre IndexedDB. Sem regra de negócio: só guarda e devolve linhas.
// Um store por entidade, mais 'fila', 'meta', 'prints_pendentes' e 'arquivos_pendentes'.
import { aviso } from '../ui/aviso.js';

const NOME = 'estudos';
const VERSAO = 3;
export const ENTIDADES = ['materias', 'assuntos', 'notas', 'prints', 'anexos', 'bau_itens', 'bau_categorias', 'cards', 'atividade'];
const LOJAS_EXTRAS = ['fila', 'meta', 'prints_pendentes', 'arquivos_pendentes'];
const CHAVE_DA_LOJA = { fila: 'chave', meta: 'chave' };

// Versões antigas descartavam entidades que não conheciam (bau_categorias, anexos) mas avançavam o rev:
// quem sobe de 1 ou 2 para a versão atual zera o rev, e a próxima sincronização puxa tudo de novo.
export const precisaRepuxar = (versaoAntiga) => versaoAntiga >= 1 && versaoAntiga < VERSAO;

let conexao = null;

function abrir() {
  if (conexao) return conexao;
  conexao = new Promise((resolver, rejeitar) => {
    const req = indexedDB.open(NOME, VERSAO);
    // Cria só as lojas que faltam: quem já tem a versão 1 mantém os dados e ganha as novas.
    req.onupgradeneeded = (ev) => {
      const bd = req.result;
      for (const nome of [...ENTIDADES, ...LOJAS_EXTRAS]) {
        if (!bd.objectStoreNames.contains(nome)) bd.createObjectStore(nome, { keyPath: CHAVE_DA_LOJA[nome] ?? 'id' });
      }
      if (precisaRepuxar(ev.oldVersion)) req.transaction.objectStore('meta').delete('rev');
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

export async function arquivoPendenteGravar(registro) {
  return transacao(['arquivos_pendentes'], 'readwrite', (tx) => {
    tx.objectStore('arquivos_pendentes').put(registro);
  });
}

export async function arquivoPendentePegar(id) {
  const bd = await abrir();
  const valor = await pedido(bd.transaction('arquivos_pendentes').objectStore('arquivos_pendentes').get(id));
  return valor ?? null;
}

export async function arquivoPendenteApagar(id) {
  return transacao(['arquivos_pendentes'], 'readwrite', (tx) => {
    tx.objectStore('arquivos_pendentes').delete(id);
  });
}

export async function arquivosPendentesTodos() {
  const bd = await abrir();
  return pedido(bd.transaction('arquivos_pendentes').objectStore('arquivos_pendentes').getAll());
}

// Apaga todas as lojas locais (fila, meta e pendências inclusas). Usado ao sair do aparelho.
export async function apagarTudo() {
  const lojas = [...ENTIDADES, ...LOJAS_EXTRAS];
  return transacao(lojas, 'readwrite', (tx) => {
    for (const nome of lojas) tx.objectStore(nome).clear();
  });
}
