// Aviso flutuante. aviso('Salvo', 'ok') ou aviso('Sem conexão', 'erro').
import { el } from './dom.js';

const DURACAO_MS = 4500;

export function aviso(mensagem, tipo = 'ok') {
  const area = document.getElementById('avisos');
  if (!area) return;
  const item = el('div', {
    classe: `aviso${tipo === 'erro' ? ' erro' : ''}`,
    role: tipo === 'erro' ? 'alert' : 'status',
    texto: String(mensagem),
  });
  area.append(item);
  setTimeout(() => item.remove(), DURACAO_MS);
}
