# Baú: nota visível, categorias e arquivos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nota visível nos cartões do Baú, categorias próprias do Baú (CRUD + mover item) e upload de fotos/PDFs.

**Architecture:** Categorias são uma entidade sincronizada nova (`bau_categorias`) + `bau_itens.categoria_id`. Arquivos são itens `tipo='arquivo'` criados só por upload (`app/BauArquivos.php`, modelado em `Prints`), com fila offline própria no cliente (`arquivos_pendentes`, modelada em `prints_pendentes`).

**Tech Stack:** PHP 8 puro + MySQL/SQLite; JS ES modules sem dependências; IndexedDB; testes `node --test` e `php tests/php/rodar.php`.

**Spec:** `docs/superpowers/specs/2026-12-01-bau-notas-categorias-arquivos-design.md`

## Global Constraints

- Limite de arquivo: 10 MB (`10 * 1024 * 1024`). Tipos: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`.
- `bau_categorias.nome` VARCHAR(60); `arquivo_nome` VARCHAR(255); `arquivo_mime` VARCHAR(100).
- Todo texto do banco entra no DOM por `textContent` (via `el()`).
- Todo arquivo novo em `public/js` ou `public/css` entra em `ASSETS` do `sw.js`; `CACHE_VERSION` sobe.
- Banco existente migra só por adições (`Instalador::migracoesPendentes` + tabela nova em `TABELAS`).
- IndexedDB sobe para versão 2 criando apenas lojas ausentes.
- Textos de interface em português.

## Review Focus

- Categoria apagada em outro aparelho com itens ainda apontando para ela → itens aparecem como "Sem categoria", filtro dela some sem erro. (Task 2: teste `itensDaCategoria` com id desconhecido.)
- PDF disfarçado (arquivo `.pdf` com conteúdo HTML) → recusado 415. (Task 3: teste.)
- Sync tentando criar `tipo='arquivo'` ou trocar tipo de item arquivo → rejeitado. (Task 3: teste.)
- Aparelho com IndexedDB v1 abrindo o app novo → lojas antigas preservadas, novas criadas. (Task 4: `onupgradeneeded` só cria o que falta; conferido no navegador.)
- Arquivo acima de 10 MB escolhido offline → aviso imediato, não entra na fila. (Task 5: checagem antes de `enviarArquivo`.)

---

### Task 1: Nota visível no cartão

**Files:** Modify `public/js/telas/bau-cartao.js`, `public/css/bau.css`

- [ ] Em `cartaoDoItem`, após o corpo, inserir `notaEl(item)` (`p.item-nota`, `textContent = item.nota`) para tipos ≠ `dica` quando `item.nota` tiver texto.
- [ ] CSS `.item-nota`: `white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14px; color: var(--suave); margin: 8px 0 0`.
- [ ] Commit `feat(bau): nota visível no cartão`.

### Task 2: Categorias — banco, sync e lógica

**Files:** `app/schema.sql`, `app/Instalador.php`, `app/Sync.php`, `public/js/logica/bau-logica.js`; tests `tests/php/SyncTeste.php`, `tests/php/InstaladorTeste.php`, `tests/js/bau-logica.test.js`

**Interfaces (produz):**
- `bau-logica.js`: `categoriaValida(item, categorias) -> string|null` (id da categoria viva ou null); `filtrarItens(itens, chave, categoria = 'todas', categorias = [])` onde `categoria` é `'todas'`, `'sem'` ou um id; `contarPorTipo(itens)` passa a ter chave `arquivo`; `contarPorCategoria(itens, categorias) -> { todas, sem, [id]: n }`; `ordenarCategorias(cats)` por `ordem`, depois `nome`; `nomeCategoriaRepetido(nome, categorias, ignorarId?) -> boolean` (trim, sem diferenciar maiúsculas).
- `FILTROS` ganha `{ chave: 'arquivo', rotulo: 'Arquivos' }`; `rotuloTipo('arquivo') === 'Arquivo'`.

- [ ] Testes JS: `contarPorCategoria` com item de categoria desconhecida conta em `sem`; `filtrarItens(itens,'link','c1',cats)` combina tipo e categoria; `nomeCategoriaRepetido(' leitura ', [{nome:'Leitura'}]) === true`.
- [ ] Testes PHP: `bau_categorias` criada e puxada via sync; criar sem `nome` vai para rejeitados; `bau_itens.categoria_id` aceito; migração em banco sem `bau_categorias`/`categoria_id` cria ambos (instalar com banco "antigo": dropar tabela/coluna numa cópia SQLite → `Instalador::instalar` → colunas presentes).
- [ ] Rodar: falham.
- [ ] Schema: tabela `bau_categorias`; colunas `categoria_id`, `arquivo`, `arquivo_nome`, `arquivo_mime`, `arquivo_bytes INT NULL` em `bau_itens`. Instalador: `bau_categorias` em `TABELAS` e `TABELAS_CONTEUDO`; migrações `bau_itens.categoria_id` e `bau_itens.arquivo*` (um ALTER por coluna). Sync: entidade, TIPOS (`nome` str, `ordem` int; `categoria_id` strnull), TAMANHOS (`nome` 60, `categoria_id` 36), OBRIGATORIOS (`nome`).
- [ ] Implementar a lógica JS. Rodar: passam. Commit.

### Task 3: Arquivos — servidor

**Files:** Create `app/BauArquivos.php`; modify `public/api/index.php`, `app/Sync.php`, `app/config.example.php`; test `tests/php/BauArquivosTeste.php` (+ fixture `tests/php/fixtures/mini.pdf`).

**Interfaces (produz):**
- `BauArquivos::__construct(Db $db, string $pasta)`; `receber(string $id, string $caminhoTemp, string $nome, ?string $categoriaId): array` (linha formatada); `caminhoArquivo(string $id): array{caminho:string, mime:string, nome:string}`; `static conferirEnvio(...)` como `Prints`.
- Rotas: `POST bau/arquivos` (campos `id`, `nome`, `categoria_id`, arquivo em `arquivo`) → `{ item }`; `GET bau/arquivos/(?<id>[^/]+)` → binário.

- [ ] Testes: JPEG válido grava `<id>.jpg` e linha `tipo='arquivo'`, `titulo` = nome sem extensão, `arquivo_bytes` = tamanho; PDF válido grava `.pdf` com mime `application/pdf`; HTML com nome `.pdf` → 415; > 10 MB → 413; id repetido devolve a mesma linha sem rev novo; `caminhoArquivo` de item apagado → 404; sync criando `bau_itens` com `tipo='arquivo'` → rejeitado; sync mudando tipo de item arquivo para `link` → rejeitado; nome `../../x.pdf` vira `x.pdf`.
- [ ] Rodar: falham.
- [ ] Implementar. PDF: mime `application/pdf` por finfo **e** primeiros 5 bytes `%PDF-`. Imagem: `getimagesize` ok. Nome: `basename` após trocar `\` por `/`, remover controles, cortar em 255 (mb). Pasta: `$config['PASTA_BAU'] ?? $pastaApp . '/dados/bau'`. Entrega: `Content-Type` = mime, `nosniff`, `Content-Disposition: inline; filename*=UTF-8''` + `rawurlencode(nome)`, `Cache-Control: private, max-age=31536000, immutable`. Sync: em `gravar` de `bau_itens`, `campos.tipo === 'arquivo'` → `SyncErro('Arquivos são enviados pelo upload.', 'criacao_nao_permitida')`; linha existente com tipo `arquivo` e `campos.tipo` diferente → `SyncErro('O tipo de um arquivo não pode mudar.', 'campo_invalido')`.
- [ ] Rodar: passam. Commit.

### Task 4: Cliente — dados (IndexedDB e fila de arquivos)

**Files:** `public/js/dados/db.js`, `public/js/dados/sync.js`; test `tests/js/sync.test.js`

**Interfaces (produz):**
- `db.js`: `VERSAO = 2`; `ENTIDADES` inclui `bau_categorias`; `onupgradeneeded` cria só lojas ausentes (inclui `arquivos_pendentes`); `arquivoPendenteGravar/Pegar/Apagar`, `arquivosPendentesTodos`; `apagarTudo` inclui a loja nova.
- `sync.js`: `enviarArquivo({ blob, nome, mime, categoria_id }) -> id` grava pendente + linha local `{ id, tipo:'arquivo', titulo, arquivo_nome, arquivo_mime, arquivo_bytes, categoria_id, criado_em: Date.now(), pendente: true }`; `executar` envia arquivos depois das prints (`POST ./api/bau/arquivos`), 400/413/415 descarta a pendência e a linha local e emite `estudos:rejeitado`.
- [ ] Teste: com `dbFalso` estendido, `enviarArquivo` + `sincronizar` chama `./api/bau/arquivos` com FormData contendo `id`, `nome`; erro 415 remove pendência e linha local.
- [ ] Implementar; rodar; commit.

### Task 5: Cliente — tela (categorias, anexar, cartão de arquivo)

**Files:** `public/js/telas/bau.js`, `public/js/telas/bau-cartao.js`, create `public/js/telas/bau-categorias.js`, `public/css/bau.css`, `public/sw.js`, `public/js/telas/inicio.js` (se renderiza por tipo), `public/js/logica/busca-docs.js` (título de arquivo).

**Interfaces:**
- `bau-categorias.js`: `painelCategorias({ categorias, itens, aoFechar }) -> HTMLElement` — usa `salvar`/`apagar` de `sync.js` diretamente; remover nulifica `categoria_id` dos itens da categoria e apaga a categoria.
- `cartaoDoItem(item, { materias, categorias, aoMudar, aoApagar, srcArquivo })`: seletor "Categoria" no Editar; campo "Título" para arquivos; `corpoArquivo`.

- [ ] Linha de filtros de categoria + botão "✎ Categorias" (abre/fecha o painel); estado `categoria` ('todas'|'sem'|id).
- [ ] Botão "📎 Anexar foto ou PDF", input file oculto, soltar arquivos na tela, colar imagem no campo. Imagem → `reduzirImagem`; > 10 MB → aviso; categoria filtrada vai para o item. Guardar texto também herda a categoria filtrada.
- [ ] `corpoArquivo`: foto com `<img>` de `./api/bau/arquivos/<id>` (pendente: object URL do blob, revogada ao desmontar), PDF com bloco `.pdf-bloco` "PDF"; título linkado para abrir em nova aba; linha "Foto · 1,2 MB"/"PDF · 340 KB" (`formatarBytes` em `bau-logica.js`, testado: `1258291 -> '1,2 MB'`, `348160 -> '340 KB'`).
- [ ] `sw.js`: novo arquivo em ASSETS, `CACHE_VERSION` +1, `/api/bau/arquivos/<id>` cache-first como prints.
- [ ] `node --test tests/js/` passa; commit.

### Task 6: Verificação

- [ ] `node --test tests/js/` e `php tests/php/rodar.php` verdes.
- [ ] Servidor local (`tools/serve.php`): criar/renomear/remover categoria, mover item, filtrar combinado, anexar JPG e PDF, abrir arquivo, nota visível. Screenshot.
