import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarPilha } from '../../public/js/ui/pilha.js';

// DOM mínimo: só o que el() e montarPilha usam.
class No {
  constructor(tag) { this.tag = tag; this.filhos = []; this.ouvintes = {}; this.className = ''; this.textContent = ''; }
  setAttribute() {}
  append(...f) { this.filhos.push(...f); }
  replaceChildren(...f) { this.filhos = f; }
  addEventListener(nome, fn) { this.ouvintes[nome] = fn; }
  clicar() { this.ouvintes.click({ target: this, stopPropagation() {} }); }
}
globalThis.Node = No;
globalThis.document = { createElement: (tag) => new No(tag) };

const prints = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, src: `foto${i}.jpg` }));

function montar(n, opcoes) {
  const alvo = new No('div');
  const abertos = [];
  montarPilha(alvo, prints(n), { ...opcoes, aoAbrir: (i) => abertos.push(i) });
  const [pilha] = alvo.filhos;
  return { pilha, fotos: pilha.filhos.filter((f) => f.tag === 'button'), abertos };
}

test('aberta mostra todas as prints e cada foto abre a própria', () => {
  const { pilha, fotos, abertos } = montar(20, { aberta: true });
  assert.equal(fotos.length, 20);
  assert.ok(pilha.className.split(' ').includes('aberto'));
  assert.equal(pilha.filhos.length, 20); // sem contador nem dica
  fotos[11].clicar();
  assert.deepEqual(abertos, [11]);
});

test('fechada mostra até 4 e qualquer clique começa pela primeira', () => {
  const { pilha, fotos, abertos } = montar(11);
  assert.equal(fotos.length, 4);
  assert.equal(pilha.className, 'pilha');
  fotos[3].clicar();
  pilha.clicar();
  assert.deepEqual(abertos, [0, 0]);
});
