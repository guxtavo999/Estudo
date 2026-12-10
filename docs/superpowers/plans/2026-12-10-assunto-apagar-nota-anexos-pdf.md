# Assunto: apagar nota e anexar PDF — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir apagar uma nota sem apagar o assunto e anexar PDFs (individuais por assunto) na tela do assunto.

**Architecture:** Apagar nota reaproveita `apagar('notas', id)` da sincronização. Anexos ganham a tabela `anexos` (entidade sincronizada, criação só pelo upload, como `prints`), a classe `Anexos` (modelada em `BauArquivos`), duas rotas e uma seção na tela. Envio direto, sem fila offline.

**Tech Stack:** PHP puro (MySQL/SQLite), JS puro (módulos ES), IndexedDB. Sem dependências novas.

**Spec:** `docs/superpowers/specs/2026-12-10-assunto-apagar-nota-anexos-pdf-design.md`

## Global Constraints

- Sem framework nem dependência nova (JS/PHP puro).
- Textos da interface em pt-BR.
- Só PDF, até 10 MB (`Anexos::LIMITE_BYTES = 10 * 1024 * 1024`), validado por `finfo` e pelo início `%PDF-`.
- Anexo não aparece no Baú; individual por assunto; um PDF por vez; abre em nova aba (`rel="noopener"`).
- Sem fila offline: sem conexão, mostrar "Sem conexão, tente de novo".
- Subir `CACHE_VERSION` do `public/sw.js` (hoje `v19`) para `v20`.
- Rodar testes: `node --test tests/js/` e `C:\xampp\php\php.exe tests/php/rodar.php` (PHP não está no PATH). Base atual: JS 147 ok, PHP 185 ok.
- Commit só quando o usuário pedir; nunca `--no-verify`. Os passos "Commit" abaixo só valem depois dessa autorização.
- Mudanças pequenas, no estilo do código ao redor; não refatorar vizinhança.

## Review Focus

- Arquivo HTML renomeado para `.pdf` deve ser recusado (415): pinado na Task 2.
- Assunto apagado ou inexistente não pode receber anexo (400): Task 2.
- Reenvio do mesmo `id` não duplica nem gera `rev` novo: Task 2.
- Apagar o anexo pela sincronização remove o arquivo do disco: Task 3.
- Nota digitada com autosave pendente e apagada logo depois não pode reaparecer: Task 6.
- Apagar assunto não pode deixar anexos órfãos visíveis ou no disco: Task 7.

---

### Task 1: Esquema e migração da tabela `anexos`

**Files:**
- Modify: `app/schema.sql` (nova tabela depois de `prints`)
- Modify: `app/Instalador.php:11-17` (`TABELAS` e `TABELAS_CONTEUDO`)
- Test: `tests/php/InstaladorTeste.php`

**Interfaces:**
- Produces: tabela `anexos(id, rev, criado_em, atualizado_em, apagado_em, assunto_id VARCHAR(36) NOT NULL, arquivo VARCHAR(255) NOT NULL, arquivo_nome VARCHAR(255) NOT NULL, arquivo_bytes INT NOT NULL)`.

- [ ] **Step 1: Escrever o teste que falha** em `tests/php/InstaladorTeste.php`: banco criado com `tests/php/fixtures/schema-antes-categorias.sql` (sem `anexos`) tem `anexos` em `Instalador::faltantes()`; depois de `Instalador::instalar`/migrar (use a função já usada nos testes vizinhos) a tabela existe com as colunas acima e os dados antigos continuam. Outro teste: `Instalador::TABELAS` e `TABELAS_CONTEUDO` contêm `'anexos'`.
- [ ] **Step 2: Rodar e ver falhar:** `C:\xampp\php\php.exe tests/php/rodar.php` → FAIL nos novos testes.
- [ ] **Step 3: Implementar:** adicionar `CREATE TABLE anexos (...)` em `schema.sql` (mesmo padrão das tabelas de conteúdo) e `'anexos'` nas duas listas de `Instalador.php`. A criação para bancos existentes já é feita por `criarTabelasFaltantes` (lê `TABELAS`); não escrever migração à mão.
- [ ] **Step 4: Rodar e ver passar:** `php tests/php/rodar.php` → todos ok.
- [ ] **Step 5: Commit** `feat(anexos): tabela anexos no schema e na migração`.

---

### Task 2: Classe `Anexos` (upload validado e entrega)

**Files:**
- Create: `app/Anexos.php`
- Test: `tests/php/AnexosTeste.php` (usa `pastaTemp`, `apagarPasta`, `copiaTemp`, `esperarHttpErro`, `bancoComAssunto`, `PRINT_ASSUNTO`, `FIXTURE_PDF`, `FIXTURE_FALSO` de `PrintsTeste.php`/`BauArquivosTeste.php`; `rodar.php` carrega `*Teste.php` em ordem alfabética, então `AnexosTeste.php` roda antes — declare no topo `require_once` de `PrintsTeste.php` ou duplique só as constantes que faltarem, sem redefinir funções).

**Interfaces:**
- Produces:
  - `class Anexos { public const LIMITE_BYTES = 10485760; __construct(Db $db, string $pasta); }`
  - `public static function conferirEnvio(array $arquivos, array $post, int $tamanhoCorpo, string $tipoConteudo): void` (413 `arquivo_grande`, igual a `BauArquivos`)
  - `public static function conferirCampos(mixed $id, mixed $assuntoId, mixed $nome): void` (400 `identificador_invalido` / `assunto_invalido` / `nome_invalido`)
  - `public static function limparNome(string $nome): string` (igual a `BauArquivos::limparNome`)
  - `public function receber(string $id, string $assuntoId, string $caminhoTemp, string $nome): array` → linha formatada (`rev`, `criado_em`, `atualizado_em`, `arquivo_bytes` como int)
  - `public function arquivo(string $id): array` → `['caminho' => ..., 'nome' => ...]`; inexistente/apagado: `HttpErro` 404 `anexo_nao_encontrado`

- [ ] **Step 1: Escrever os testes que falham** (`AnexosTeste.php`), um por linha:
  - `anexo: PDF valido grava <id>.pdf e devolve nome e bytes` (assert `arquivo_nome`, `arquivo_bytes === filesize(FIXTURE_PDF)`, arquivo na pasta).
  - `anexo: HTML renomeado .pdf e recusado com 415` (conteúdo `<html>…`) e JPEG (`FIXTURE_JPG`) com nome `.pdf` também 415.
  - `anexo: acima de 10 MB e recusado com 413`.
  - `anexo: assunto inexistente ou apagado e recusado com 400 assunto_invalido`.
  - `anexo: reenvio com mesmo id devolve a linha sem rev novo` (compara `revAtualDoContador`).
  - `anexo: arquivo() entrega caminho e nome; apagado pela sync da 404`.
  - `anexo: campos do formulario invalidos viram 400` e `limparNome('../../x.pdf') === 'x.pdf'`.
- [ ] **Step 2: Rodar e ver falhar:** `php tests/php/rodar.php` → erro "class Anexos not found".
- [ ] **Step 3: Implementar `app/Anexos.php`:** copiar o fluxo de `BauArquivos::receber` (finfo só aceita `application/pdf`, `%PDF-`, transação com `proximoRev`/`agoraMs`, tratamento de corrida por `PDOException`) e a checagem de assunto vivo de `Prints::assuntoVivo`; extensão sempre `.pdf`. Mensagens pt-BR: "O PDF passou de 10 MB.", "Envie um arquivo PDF.", "Assunto não encontrado. Escolha outro assunto.".
- [ ] **Step 4: Rodar e ver passar:** `php tests/php/rodar.php` → todos ok.
- [ ] **Step 5: Commit** `feat(anexos): classe Anexos com upload validado de PDF`.

---

### Task 3: Sincronização e rotas da API

**Files:**
- Modify: `app/Sync.php` (`ENTIDADES`, `TIPOS`, `TAMANHOS`, bloqueio de criação como `prints`, ~linhas 21-62 e ~244)
- Modify: `public/api/index.php` (`$pastasSync` ~linha 95; rotas depois das de prints ~linha 176)
- Test: `tests/php/SyncTeste.php`, `tests/php/AnexosTeste.php`

**Interfaces:**
- Consumes: `Anexos` (Task 2), tabela (Task 1).
- Produces:
  - `Sync::ENTIDADES` inclui `'anexos'`; `TIPOS['anexos'] = ['assunto_id' => 'str']`; `TAMANHOS['anexos'] = ['assunto_id' => 36]`; criar `anexos` via sync lança `SyncErro('Anexos são enviados pelo upload, não pela sincronização.', 'criacao_nao_permitida')`.
  - `POST ./api/anexos` (multipart: `id`, `assunto_id`, `nome`, `arquivo`) → `{ "anexo": {…} }`.
  - `GET ./api/anexos/{id}/arquivo` → PDF inline (`Content-Type: application/pdf`, `Content-Disposition: inline; filename*=UTF-8''…`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=31536000, immutable`), com sessão.
  - Pasta: `$config['PASTA_ANEXOS'] ?? $pastaApp . '/dados/anexos'`, também em `$pastasSync['anexos']`.

- [ ] **Step 1: Escrever os testes que falham:**
  - `SyncTeste.php`: o teste existente "apagar print remove o arquivo do disco…" ganha irmão `apagar anexo remove o arquivo do disco` (insere linha em `anexos`, cria `<id>.pdf`, `new Sync($db, ['anexos' => $pasta])`, apagar, `is_file` falso).
  - `SyncTeste.php`: `criar anexo pela sync e recusado com criacao_nao_permitida` (entra em `rejeitados`).
  - O teste "puxar(rev_atual) devolve listas vazias" já itera `Sync::ENTIDADES`; deve passar com a nova entidade sem mudar.
- [ ] **Step 2: Rodar e ver falhar:** `php tests/php/rodar.php`.
- [ ] **Step 3: Implementar** em `Sync.php` as quatro mudanças acima (sem `OBRIGATORIOS`/`PADROES`), e em `index.php` as duas rotas e a pasta, copiando o estilo de `bau/arquivos` (`arquivoEnviado($c['arquivos'], 'o PDF', '10 MB', 'arquivo_grande')`).
- [ ] **Step 4: Rodar e ver passar:** `php tests/php/rodar.php`. Verificar as rotas à mão com o servidor embutido (`C:\xampp\php\php.exe -S localhost:8080 -t public`) enviando um PDF por `curl --form-string id=… -F arquivo=@tests/php/fixtures/mini.pdf` com sessão válida; se montar sessão for custoso, registrar que a rota foi coberta só pelos testes de classe.
- [ ] **Step 5: Commit** `feat(anexos): sincronização e rotas de upload e entrega`.

---

### Task 4: Banco local e lógica pura do cliente

**Files:**
- Modify: `public/js/dados/db.js:6-7` (`VERSAO = 3`, `ENTIDADES` com `'anexos'`)
- Create: `public/js/logica/anexos.js`
- Modify: `public/sw.js` (`ASSETS` ganha `./js/logica/anexos.js`)
- Test: `tests/js/anexos.test.js`, `tests/js/assets.test.js` (já cobre a lista)

**Interfaces:**
- Produces em `public/js/logica/anexos.js`:
  - `export const LIMITE_BYTES = 10 * 1024 * 1024;`
  - `export function erroDoPdf(arquivo: { name: string, type: string, size: number }): string | null` → `null` se ok; senão mensagem pt-BR: "Envie um arquivo PDF." (tipo ≠ `application/pdf`; se `type` vazio, aceita pela extensão `.pdf`) ou "O PDF passou de 10 MB.".
  - `export function formatarTamanho(bytes: number): string` → `"850 KB"`, `"2,3 MB"` (vírgula decimal, uma casa em MB, inteiro em KB, `"0 KB"` para 0).
- `db.js`: o `onupgradeneeded` já cria stores que faltam; `VERSAO = 3` só dispara a criação de `anexos`. **Não** zerar o `rev` (a condição `oldVersion < 2` existente basta; a nova entidade é puxada porque `rev` do servidor já contém só o que existe, e anexos nascem depois do upload).

- [ ] **Step 1: Escrever o teste que falha** `tests/js/anexos.test.js`: `erroDoPdf` aceita `{name:'a.pdf',type:'application/pdf',size:1}`; aceita `type:''` com nome `.PDF`; recusa `image/png` ("Envie um arquivo PDF."); recusa `size = LIMITE_BYTES + 1` ("O PDF passou de 10 MB."); aceita `size = LIMITE_BYTES`; `formatarTamanho(0) === '0 KB'`, `(850*1024) === '850 KB'`, `(2.3*1024*1024) === '2,3 MB'`.
- [ ] **Step 2: Rodar e ver falhar:** `node --test tests/js/anexos.test.js` → módulo não encontrado.
- [ ] **Step 3: Implementar** `logica/anexos.js`, `db.js` (`VERSAO`, `ENTIDADES`) e o item em `sw.js`.
- [ ] **Step 4: Rodar e ver passar:** `node --test tests/js/` → todos ok (inclui `assets.test.js`).
- [ ] **Step 5: Commit** `feat(anexos): lógica do cliente e store local`.

---

### Task 5: Seção "Anexos" na tela do assunto

**Files:**
- Modify: `public/js/telas/assunto.js` (`carregar`, `desenhar`, nova `secaoAnexos`)
- Modify: `public/css/materia.css` (estilos da lista de anexos, ao lado de `.arquivo`)
- Modify: `public/sw.js` (`CACHE_VERSION = 'v20'`; comentário do topo cita a rota de PDF? não: rota de anexos não entra em cache)

**Interfaces:**
- Consumes: `erroDoPdf`, `formatarTamanho` (Task 4); `chamar` (`./api/anexos`), `apagar('anexos', id)`, `gravarLocal` via `db`.
- Produces: `carregar()` devolve também `anexos` (vivos, do assunto, ordenados por `criado_em`). Seção `<section class="anexos" aria-label="Anexos">` depois de "Prints".

- [ ] **Step 1: Teste da parte pura** (se a seção precisar de função pura, ex.: ordenar anexos por `criado_em`, exporte-a de `assunto.js` e teste em `tests/js/assunto-logica.test.js`; senão pular — o resto é DOM e vai na conferência manual abaixo).
- [ ] **Step 2: Implementar `secaoAnexos(assunto, anexos)`:**
  - Cabeçalho `bloco-t` com `<h3>Anexos</h3>` e `<label class="btn-sec arquivo">Anexar PDF<input type="file" accept="application/pdf" class="sr-only"></label>` (sem `multiple`).
  - Ao escolher: `erroDoPdf(arquivo)` → `aviso(msg, 'erro')` e para; senão `FormData` com `id = uuid()`, `assunto_id`, `nome = arquivo.name`, `arquivo`; `await chamar('./api/anexos', { metodo: 'POST', formulario })`; em sucesso, `db.gravarLocal('anexos', [resposta.anexo])` e `aviso`/redesenho (o `aoMudar` da sync redesenha; se `gravarLocal` não notificar, chamar `desenhar()`); `SemRede` → "Sem conexão, tente de novo."; `ErroApi` → `e.message`. Desabilitar o input e mostrar "Enviando…" durante o envio (evita duplo clique).
  - Lista: cada item com nome, `formatarTamanho(arquivo_bytes)`, link `Abrir` (`href="./api/anexos/<id>/arquivo"`, `target="_blank"`, `rel="noopener"`) e botão `Apagar` com `window.confirm('Apagar o anexo "<nome>"?')` → `apagar('anexos', id).catch(() => aviso('Não foi possível apagar o anexo.', 'erro'))`.
  - Vazio: `<p class="dica-colar">Nenhum PDF anexado.</p>`.
  - Nome sempre via `texto:` do `el` (nunca `innerHTML`).
- [ ] **Step 3: Conferir no navegador** (servidor embutido + login): anexar PDF válido (aparece com nome e tamanho), abrir (nova aba mostra o PDF), recusar `.txt` e arquivo > 10 MB com mensagem, apagar com confirmação, em tela larga e em largura de celular (~375 px) sem rolagem horizontal.
- [ ] **Step 4: Rodar:** `node --test tests/js/` e `php tests/php/rodar.php` → ok; `sw.js` em `v20`.
- [ ] **Step 5: Commit** `feat(assunto): seção Anexos para PDFs`.

---

### Task 6: Botão "Apagar" na nota

**Files:**
- Modify: `public/js/telas/assunto.js` (`linhaNota`, `desenhar`)
- Modify: `public/js/logica/…` só se surgir função pura (ver Step 1)
- Test: `tests/js/assunto-logica.test.js`

**Interfaces:**
- Produces em `assunto.js`: `export function precisaConfirmar(texto: string | null | undefined): boolean` → `true` se `texto?.trim()` não vazio.
- `linhaNota(nota, i, total, { pendentes, reordenar, arrastar, apagarNota, focar })`: novo callback `apagarNota(nota)`.

- [ ] **Step 1: Escrever o teste que falha** em `assunto-logica.test.js`: `precisaConfirmar('')`, `('   ')`, `(null)`, `(undefined)` → `false`; `('oi')` → `true`.
- [ ] **Step 2: Rodar e ver falhar:** `node --test tests/js/assunto-logica.test.js`.
- [ ] **Step 3: Implementar:** `precisaConfirmar` exportada; em `linhaNota`, botão `Apagar` (`classe: 'nota-mover perigo'`, `aria-label: Apagar nota N`, texto `Apagar`) em `nota-acoes`. Handler: **primeiro** `clearTimeout(timer); timer = null; pendentes.delete(flush)` (cancela o autosave para o texto não reaparecer), depois, se `precisaConfirmar(campo.value)` e `!window.confirm('Apagar esta nota? Essa ação não pode ser desfeita.')` → retorna; senão `await apagarNota(nota)`. Em `montar`: `apagarNota = (n) => apagar('notas', n.id).catch(() => aviso('Não foi possível apagar a nota.', 'erro'))`. Ajustar o CSS de `.nota-mover` só se o texto "Apagar" não couber (largura mínima de toque já existe).
- [ ] **Step 4: Rodar e ver passar:** `node --test tests/js/`; conferir no navegador: nota com texto pede confirmação e some; nota vazia some direto; cancelar o `confirm` mantém a nota **e** o autosave segue funcionando ao voltar a digitar (se o cancelamento do timer já ocorreu, reagendar via `gravarTexto()` direto no cancelamento); só aquela nota some, o assunto e as outras ficam.
- [ ] **Step 5: Commit** `feat(assunto): apagar nota sem apagar o assunto`.

---

### Task 7: Apagar assunto também apaga os anexos

**Files:**
- Modify: `public/js/telas/assunto.js` (`apagarAssunto`, chamada em `desenhar`)

**Interfaces:**
- Consumes: `dados.anexos` (Task 5).
- Produces: `apagarAssunto(assunto, notas, prints, anexos)`; texto do `confirm` cita "notas, prints e anexos".

- [ ] **Step 1: Implementar:** adicionar `anexos.map((a) => () => apagar('anexos', a.id))` à lista de itens de `apagarAssunto`; atualizar a mensagem de `confirm`. O contador de falhas já cobre o aviso final. (O servidor já apaga arquivos do disco ao apagar `anexos` pela sync — Task 3.)
- [ ] **Step 2: Conferir no navegador:** assunto com 1 nota, 1 print e 1 PDF → apagar assunto → volta à matéria; sem erro; o anexo some do disco do servidor após a sincronização (`app/dados/anexos` vazio).
- [ ] **Step 3: Rodar tudo:** `node --test tests/js/` (≥ 147 + novos, 0 falhas) e `C:\xampp\php\php.exe tests/php/rodar.php` (≥ 185 + novos, 0 falhas). Sem `console.log` esquecido nem teste pulado.
- [ ] **Step 4: Commit** `feat(assunto): apagar assunto remove os anexos`.

---

### Task 8: README e implantação (nota para o deploy)

**Files:**
- Modify: `README.md` (só se listar recursos/pastas; adicionar `PASTA_ANEXOS` e o passo `php app/instalar.php` onde o README já fala de migrações/pastas de dados)

- [ ] **Step 1:** Procurar no `README.md` menções a `PASTA_PRINTS`/`PASTA_BAU`; se existirem, acrescentar `PASTA_ANEXOS` no mesmo estilo; se não, não alterar.
- [ ] **Step 2:** Avisar o usuário, no fim, de que a hospedagem precisa rodar `php app/instalar.php` (cria a tabela `anexos`) e de que o navegador pode pedir para fechar outras abas ao atualizar o banco local (versão 3).
- [ ] **Step 3: Commit** `docs: pasta de anexos e passo de migração`.
