# Reordenar assuntos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reordenar os assuntos na tela da matéria como as notas (↑, ↓ e arrastar).

**Architecture:** Coluna `ordem` em `assuntos`, sincronizada como a de `notas`; a tela da matéria ordena por `ordem` com desempate por `criado_em` e reusa `novaOrdem` de `assunto.js`.

**Tech Stack:** JS puro (node --test), PHP puro (`C:\xampp\php\php.exe tests/php/rodar.php`), MySQL 8 e SQLite.

**Spec:** `docs/superpowers/specs/2026-12-24-reordenar-assuntos-design.md`

## Global Constraints

- Sem dependência nova. Textos em pt-BR.
- Commit só quando o usuário pedir (por isso não há passo de commit).

## Review Focus

- Assuntos antigos (todos com `ordem` 0 ou sem o campo): mantêm a ordem de criação.
- Reordenar não muda `atualizado_em`, para não trocar o "último assunto" do Início.
- Assunto novo entra no fim, mesmo depois de reordenar.
- Primeiro não sobe, último não desce.
- Arrastar outra coisa (imagem, texto) sobre um bloco não reordena.

---

### Task 1: Servidor guarda a ordem

**Files:** Modify `app/schema.sql`, `app/Instalador.php` (`migracoesPendentes`), `app/Sync.php` (`TIPOS`, `atualizar`). Test `tests/php/InstaladorTeste.php`, `tests/php/SyncTeste.php`.

**Produces:** campo `ordem` (int) em `assuntos`, aceito por `Sync::enviar` e devolvido por `puxar`.

- [ ] Testes: `banco sem assuntos.ordem migra e preserva o assunto` (migração `assuntos.ordem`; linha antiga fica com 0); `ordem do assunto e gravada` (puxar devolve 2); `reordenar assunto nao muda atualizado_em` (rev sobe, `atualizado_em` igual).
- [ ] Rodar e ver falhar.
- [ ] Implementar: `ordem INT NOT NULL DEFAULT 0` no schema e na migração; `'ordem' => 'int'` em `TIPOS`; em `atualizar`, se a entidade é `assuntos` e o único campo é `ordem`, não gravar `atualizado_em`.
- [ ] Rodar PHP: 0 falhas.

### Task 2: Tela da matéria

**Files:** Modify `public/js/telas/materia.js`, `public/css/materia.css`, `public/sw.js` (`CACHE_VERSION` v24). Test `tests/js/materia-ordem.test.js`.

**Consumes:** `novaOrdem(lista, de, para)` de `assunto.js`; campo `ordem`.

**Produces:** `ordenarAssuntos(lista)` e `proximaOrdem(lista)` exportados de `materia.js`.

- [ ] Testes: `ordenarAssuntos` ordena por `ordem` e desempata por `criado_em` (sem `ordem` vale 0); `proximaOrdem([])` = 0 e `proximaOrdem([{ordem:0},{ordem:4}])` = 5.
- [ ] Rodar e ver falhar.
- [ ] Implementar as duas funções; `criarAssunto` grava `ordem: proximaOrdem(assuntos)`; cada bloco ganha botões `.nota-mover` (`aria-label` "Subir assunto X" / "Descer assunto X", extremos desabilitados) e `draggable`, só reordenando arrasto que começou num bloco.
- [ ] Rodar `node --test tests/js/`: 0 falhas.

### Task 3: Conferir no navegador

- [ ] Cópia no scratchpad com config próprio em SQLite (nunca o `config.php` real), `php -S`, criar três assuntos, subir o último ao topo, recarregar e conferir; repetir a 375 px de largura.
