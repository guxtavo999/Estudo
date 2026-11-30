// Visualizador de prints em tela cheia: setas e arrastar para trocar, Esc fecha.
// prints: [{ id, src, texto_extraido? }]. aoApagar(print) é chamado depois da confirmação.
import { el } from './dom.js';

export function abrirVisualizador(prints, indice = 0, { aoApagar } = {}) {
  let atual = Math.min(Math.max(indice, 0), prints.length - 1);
  const anterior = document.activeElement;

  const imagem = el('img', { alt: '' });
  const contagem = el('span', { classe: 'vis-contagem', 'aria-live': 'polite' });
  const texto = el('p', { classe: 'vis-texto' });
  const anteriorBtn = el('button', { classe: 'vis-seta', type: 'button', 'aria-label': 'Print anterior', texto: '‹', onclick: () => ir(-1) });
  const proximoBtn = el('button', { classe: 'vis-seta', type: 'button', 'aria-label': 'Próximo print', texto: '›', onclick: () => ir(1) });
  const fechar = el('button', { classe: 'vis-fechar btn-sec', type: 'button', texto: 'Fechar', onclick: () => sair() });
  const apagar = aoApagar
    ? el('button', { classe: 'btn-sec vis-apagar', type: 'button', texto: 'Apagar print', onclick: () => confirmarApagar() })
    : null;

  const raiz = el('div', { classe: 'visualizador', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Prints' }, [
    el('div', { classe: 'vis-barra' }, [contagem, fechar]),
    el('div', { classe: 'vis-palco' }, [anteriorBtn, imagem, proximoBtn]),
    el('div', { classe: 'vis-rodape' }, [texto, apagar]),
  ]);

  function mostrar() {
    const p = prints[atual];
    imagem.src = p.src;
    contagem.textContent = `${atual + 1} de ${prints.length}`;
    texto.textContent = p.texto_extraido ?? '';
    texto.hidden = !p.texto_extraido;
    anteriorBtn.disabled = atual === 0;
    proximoBtn.disabled = atual === prints.length - 1;
  }

  function ir(passo) {
    const novo = atual + passo;
    if (novo < 0 || novo >= prints.length) return;
    atual = novo;
    mostrar();
  }

  function confirmarApagar() {
    if (!window.confirm('Apagar este print? Essa ação não pode ser desfeita.')) return;
    const p = prints[atual];
    aoApagar(p);
    prints.splice(atual, 1);
    if (!prints.length) return sair();
    atual = Math.min(atual, prints.length - 1);
    mostrar();
  }

  // Tab fica dentro do diálogo: cicla entre os botões habilitados.
  function prenderFoco(e) {
    const botoes = [...raiz.querySelectorAll('button:not([disabled])')];
    if (!botoes.length) return;
    const primeiro = botoes[0];
    const ultimo = botoes[botoes.length - 1];
    const ativo = document.activeElement;
    if (!raiz.contains(ativo)) {
      e.preventDefault();
      primeiro.focus();
    } else if (e.shiftKey && ativo === primeiro) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && ativo === ultimo) {
      e.preventDefault();
      primeiro.focus();
    }
  }

  function aoTecla(e) {
    if (e.key === 'Escape') sair();
    else if (e.key === 'ArrowLeft') ir(-1);
    else if (e.key === 'ArrowRight') ir(1);
    else if (e.key === 'Tab') prenderFoco(e);
  }

  let inicioX = null;
  const aoPonteiroBaixo = (e) => { inicioX = e.clientX; };
  const aoPonteiroCima = (e) => {
    if (inicioX === null) return;
    const dx = e.clientX - inicioX;
    inicioX = null;
    if (Math.abs(dx) > 50) ir(dx < 0 ? 1 : -1);
  };

  // Foco volta ao elemento que abriu; se ele saiu da tela (ex.: print apagado), vai para a área de prints.
  function sair() {
    window.removeEventListener('keydown', aoTecla);
    raiz.remove();
    const destino = anterior?.isConnected ? anterior : (document.querySelector('.pilha .shot') ?? document.getElementById('tela'));
    destino?.focus?.();
  }

  window.addEventListener('keydown', aoTecla);
  raiz.addEventListener('pointerdown', aoPonteiroBaixo);
  raiz.addEventListener('pointerup', aoPonteiroCima);
  document.body.append(raiz);
  mostrar();
  fechar.focus();
  return sair;
}
