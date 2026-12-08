# Baú: abrir o bloco Editar ao subir arquivo — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada arquivo (print, foto ou PDF) recém-enviado no Baú aparece com o bloco "Editar" já aberto, uma única vez.

**Architecture:** `anexar()` em `bau.js` guarda os ids dos arquivos enviados num Set em memória. Ao desenhar a grade, `restaurarEstado` abre os blocos desses ids e esvazia o Set, para que redesenhos depois não reabram. A escolha dos ids a abrir fica numa função pura em `bau-logica.js`, testável.

**Tech Stack:** JavaScript puro (ES modules), `node --test` (`npm test`). Sem dependências novas.

**Spec:** `docs/superpowers/specs/2026-12-07-bau-abrir-edicao-upload-design.md`

## Global Constraints

- Textos da interface em pt-BR.
- Sem dependência nova.
- Não commitar: o commit só acontece quando o usuário pedir.

## Review Focus

- Arquivo apagado antes do próximo desenho: não pode reaparecer nem quebrar. Testado em Task 1 (id sem item na lista é ignorado).
- Redesenho depois do primeiro (ex.: trocar filtro): o bloco não pode reabrir sozinho. Testado em Task 1 (Set esvaziado depois de usar) e conferido em Task 2.
- Upload que falha: o id não entra no Set. Testado em Task 2 (só ids que `enviarArquivo` devolveu).

---

### Task 1: Função pura que escolhe os ids a abrir

**Files:**
- Modify: `public/js/logica/bau-logica.js` (adicionar export no fim)
- Test: `tests/js/bau-logica.test.js` (adicionar casos e importar a função)

**Interfaces:**
- Produces: `idsParaAbrir(itens: Array<{id: string, tipo: string}>, novos: Set<string>) => string[]` — ids dos itens cujo `id` está em `novos`, na mesma ordem de `itens`, ignorando ids sem item.

- [ ] **Step 1: Escrever o teste que falha**

Em `tests/js/bau-logica.test.js`, acrescentar `idsParaAbrir` ao import de `../../public/js/logica/bau-logica.js` e adicionar:

```js
test('idsParaAbrir devolve só os ids novos que ainda existem', () => {
  const lista = [{ id: 'a', tipo: 'arquivo' }, { id: 'b', tipo: 'link' }, { id: 'c', tipo: 'arquivo' }];
  assert.deepEqual(idsParaAbrir(lista, new Set(['c', 'a', 'x'])), ['a', 'c']);
  assert.deepEqual(idsParaAbrir(lista, new Set()), []);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test`
Expected: FAIL, `idsParaAbrir` não é exportada.

- [ ] **Step 3: Implementar em `bau-logica.js`**

`export function idsParaAbrir(itens, novos)`: devolve `itens.filter((i) => novos.has(i.id)).map((i) => i.id)`. Uma linha; sem comentário extra além de um que explique o porquê (o Set é esvaziado pelo chamador para não reabrir em redesenhos).

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test`
Expected: PASS, sem falhas e sem teste pulado.

---

### Task 2: Ligar em `bau.js`

**Files:**
- Modify: `public/js/telas/bau.js` (import, `montar`, `anexar`, `desenhar`)

**Interfaces:**
- Consumes: `idsParaAbrir(itens, novos)` de Task 1; `enviarArquivo(...)` já devolve o id (`public/js/dados/sync.js:291-304`).

- [ ] **Step 1: Importar a função**

Acrescentar `idsParaAbrir` ao import de `../logica/bau-logica.js` em `bau.js`.

- [ ] **Step 2: Criar o Set em `montar`**

Logo após `const urls = new Map();`, acrescentar `const novosArquivos = new Set(); // ids enviados nesta sessão, para abrir o bloco Editar uma vez`.

- [ ] **Step 3: Guardar o id em `anexar`**

Trocar `await enviarArquivo({ ...preparado, categoria_id: categoriaDestino() });` por `const id = await enviarArquivo({ ...preparado, categoria_id: categoriaDestino() }); novosArquivos.add(id);`.

- [ ] **Step 4: Abrir e esvaziar em `desenhar`**

Dentro de `desenhar`, depois de `restaurarEstado(estado);`, acrescentar:

```js
for (const id of idsParaAbrir(itens, novosArquivos)) {
  areaGrade.querySelector(`details.item-editar[data-item="${CSS.escape(id)}"]`)?.setAttribute('open', '');
}
novosArquivos.clear();
```

Observação: `restaurarEstado` roda antes; o bloco aberto pelo `setAttribute` vale para o próximo redesenho graças ao `lembrarEstado`, então o Set é esvaziado logo depois de aplicar.

- [ ] **Step 5: Rodar os testes**

Run: `npm test`
Expected: PASS, sem falhas.

- [ ] **Step 6: Conferir no navegador**

Subir o app local, subir uma print pelo botão Anexar, outra colando (Ctrl+V), outra arrastando. Em cada caso o bloco Editar do cartão novo deve aparecer aberto. Trocar o filtro e voltar: o bloco não deve reabrir sozinho. Fechar o bloco e mudar o título: nada deve reabrir.
</content>
