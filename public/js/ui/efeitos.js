// Efeitos de celebração. Com prefers-reduced-motion, nada é desenhado.
import { el } from './dom.js';

const CORES = ['#4fd1c5', '#f5a524', '#ff6b8b', '#9ef0e6', '#ffd98a', '#f3f1ff'];

export function reduzirMovimento() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Chuva de confete por ~1,6 s; some sozinha. Devolve false quando não animou.
export function confete(quantidade = 60) {
  if (reduzirMovimento() || typeof document === 'undefined') return false;
  const camada = el('div', { classe: 'confete', 'aria-hidden': 'true' });
  for (let i = 0; i < quantidade; i++) {
    const x = Math.random() * 100;
    const atraso = Math.random() * 0.3;
    const duracao = 1.1 + Math.random() * 0.5;
    const cor = CORES[i % CORES.length];
    camada.append(el('i', {
      estilo: `left:${x}%;background:${cor};animation-delay:${atraso}s;animation-duration:${duracao}s`,
    }));
  }
  document.body.append(camada);
  setTimeout(() => camada.remove(), 2000);
  return true;
}
