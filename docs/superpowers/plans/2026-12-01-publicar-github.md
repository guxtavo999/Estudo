# Publicar no GitHub — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publicar o App de Estudos como repositório público `guxtavo999/app-estudos`, depois de revisar e corrigir a segurança, com README ilustrado por prints reais, licença MIT e o histórico sem o e-mail pessoal.

**Architecture:** O trabalho acontece no repositório local (`main`): primeiro correções de segurança com testes, depois prints geradas a partir de uma instância local temporária com dados fictícios, depois README e LICENSE. Só no fim o histórico é reescrito (autor → noreply) e enviado.

**Tech Stack:** PHP 8.3 (`php -S` + SQLite em dev), JS puro, Node 18+ (`node --test`), Playwright (instalado só no scratchpad), `git filter-repo` (via `pip`), `gh` CLI.

**Spec:** `docs/superpowers/specs/2026-12-01-publicar-github-design.md`

## Global Constraints

- Repositório: `app-estudos`, **público**, conta `guxtavo999`.
- Licença: MIT, titular `Gustavo Galvão`, ano 2026.
- Contato no README: `https://www.linkedin.com/in/gustavogalvaop/`
- E-mail pessoal do autor **não pode** aparecer em nenhum commit (autor, committer ou conteúdo). Usar `<id>+guxtavo999@users.noreply.github.com` (id via `gh api user --jq .id`).
- Nunca commitar: `app/config.php`, `app/dados/`, `*.sqlite`, `public/api/caminho.php`, `dist/`, `.claude/`, `.superpowers/`, chaves de API, o domínio de produção, o usuário real da Hostinger (só o exemplo `u123456789`).
- Prints só com dados inventados. Instância temporária, banco e `config.php` temporários ficam no scratchpad, fora do repositório.
- README em português, tom simples, mesma voz do README atual.
- Mudou algo em `public/` → aumentar `CACHE_VERSION` em `public/sw.js` (hoje `v14`).
- Testes têm que passar ao fim de cada tarefa: `npm test` e `npm run test:php` (com `PHP_EXE` se `php` não estiver no PATH).

## Review Focus

1. Arquivo ignorado que existe só no disco (ex.: `app/config.php`) sendo incluído por `git add -A` → usar sempre `git add <caminhos>` explícitos e conferir `git status` antes de cada commit.
2. Print com dado real (nome de matéria do usuário, domínio, e-mail na tela de conta) → banco temporário vazio + revisão visual de cada PNG antes de commitar.
3. Metadados de imagem (EXIF) nas prints → capturadas pelo Playwright (PNG sem EXIF); conferir com `exiftool` ou `file` se disponível.
4. Reescrita do histórico deixando referências antigas (tags, `refs/original`, reflog) com o e-mail → verificar com `git log --all` e enviar só `main`.
5. Correção de segurança que muda comportamento em produção (ex.: `.htaccess`, cookies) sem o usuário saber → listar cada mudança que exige reenvio para a Hostinger no relatório final.

---

### Task 1: Revisão de segurança e correções

**Files:**
- Modify: arquivos indicados pelos achados (esperado: `app/*.php`, `public/api/index.php`, `public/.htaccess`, `app/.htaccess`, `public/js/**`)
- Test: `tests/php/*Teste.php`, `tests/js/*.test.js` (novo teste por achado corrigido)
- Create: `docs/superpowers/specs/2026-12-01-revisao-seguranca.md` (relatório: achado, gravidade, correção, teste)

- [ ] **Step 1:** Invocar a skill `security-review` cobrindo `app/`, `public/`, `tools/serve.php`. Checklist obrigatório: sessão/cookie (`HttpOnly`, `Secure`, `SameSite`), CSRF (`exigirCabecalho` / `X-Estudos`), rotas sem `exigirSessao`, limite de tentativas de login, upload (tipo real via `fileinfo`, tamanho, nome do arquivo, servido de fora de `public/`), SSRF nos metadados de links (`app/Links.php`, IPs privados, redirecionamentos), XSS em `public/js/logica/marcacao.js` e renderização do Baú/busca, SQL injection, `instalar.php`/`cron.php` bloqueados para a web, cabeçalhos (CSP, `X-Content-Type-Options`, `Referrer-Policy`), mensagens de erro sem detalhes internos, chave da IA nunca devolvida ao navegador.
- [ ] **Step 2:** Para cada achado confirmado: escrever teste que falha → rodar e ver falhar → corrigir → rodar e ver passar.
- [ ] **Step 3:** Rodar `npm test` e `npm run test:php`. Esperado: tudo passa.
- [ ] **Step 4:** Se `public/` mudou, aumentar `CACHE_VERSION` para `v15`.
- [ ] **Step 5:** Escrever o relatório (sem detalhes exploráveis de algo não corrigido) e commitar com caminhos explícitos: `fix(seguranca): <resumo>`.

### Task 2: Prints com dados fictícios

**Files:**
- Create: `docs/prints/*.png`
- Scratch (não commitar): `<scratchpad>/demo/config.php`, `<scratchpad>/demo/dados.sqlite`, `<scratchpad>/demo/dados/`, `<scratchpad>/demo/semear.php`, `<scratchpad>/demo/capturar.mjs`
- Delete: `mockups/prints$n.png`

**Interfaces:**
- Consumes: app corrigido da Task 1; `ESTUDOS_CONFIG` aponta para o config temporário; `DB_DRIVER => 'sqlite'`, `PASTA_PRINTS`/`PASTA_BAU` no scratchpad, chaves de IA vazias.
- Produces: nomes de arquivo usados pela Task 3 —
  `01-login.png`, `02-inicio-pc.png`, `03-materia-pc.png`, `04-assunto-pc.png`, `05-prints-pilha.png`, `06-visualizador.png`, `07-bau-pc.png`, `08-bau-categorias.png`, `09-bau-anexo.png`, `10-busca.png`, `11-revisao-frente.png`, `12-revisao-verso.png`, `13-revisao-resumo.png`, `14-inicio-celular.png`, `15-materia-celular.png`, `16-bau-celular.png`. Pode faltar ou sobrar alguma tela se o app não tiver o estado; a Task 3 usa o que existir.

- [ ] **Step 1:** Subir `php -S localhost:8080 -t public tools/serve.php` com `ESTUDOS_CONFIG` do scratchpad. Criar a senha pela tela inicial (captura `01-login.png` aqui).
- [ ] **Step 2:** `semear.php` insere com PDO no SQLite temporário, usando as colunas de `app/schema.sql`: matérias Programação, Inglês e Prospecção; 2–4 assuntos cada; notas com marcação; prints (imagens geradas com GD contendo trechos de código/frases, com `texto` transcrito preenchido); itens do Baú de todos os tipos com estados e categorias, um anexo PDF/foto; cards de revisão (flashcard e múltipla escolha) com alguns vencidos hoje; atividade de vários dias para a sequência. Nenhum dado real.
- [ ] **Step 3:** `capturar.mjs` (Playwright instalado com `npm i playwright` dentro do scratchpad) captura PC em 1440×900 e celular em 390×844 (`deviceScaleFactor: 2`), salvando em `docs/prints/`.
- [ ] **Step 4:** Abrir cada PNG e conferir: nada real, nada quebrado. Recapturar o que estiver ruim.
- [ ] **Step 5:** `git rm "mockups/prints\$n.png"`; `git add docs/prints`; commit `docs(readme): prints do app com dados de exemplo`.

### Task 3: README e LICENSE

**Files:**
- Modify: `README.md` (reescrever mantendo o conteúdo do guia da Hostinger, Atualizar, Problemas comuns e Desenvolvimento)
- Create: `LICENSE`

- [ ] **Step 1:** Ler as telas e a lógica (`public/js/telas/*`, `public/js/logica/*`, `app/Ia/*`, `app/Sync.php`) para descrever cada funcionalidade com precisão: atalhos de teclado, estados do Baú, intervalos da revisão, regras de sincronização e de conflito, limites (10 MB por anexo, cota da IA).
- [ ] **Step 2:** Escrever o README na ordem do spec §5.3: apresentação + badges + print principal + índice; "O que o app faz" (uma seção por funcionalidade, cada uma com print e detalhes); instalar no aparelho; publicar na sua hospedagem; "Por dentro" (diagrama Mermaid navegador ↔ IndexedDB/fila ↔ API PHP ↔ MySQL ↔ Groq/Gemini via cron, offline-first, roteador de IA com orçamento, migrações automáticas, resumo de segurança da Task 1, testes com contagem real, processo com specs/planos); desenvolvimento; problemas comuns; licença; contato (LinkedIn).
- [ ] **Step 3:** `LICENSE` com o texto MIT padrão, `Copyright (c) 2026 Gustavo Galvão`.
- [ ] **Step 4:** Conferir: todos os caminhos de imagem existem (`grep -o 'docs/prints/[^)]*' README.md | xargs ls`); nenhum dado sensível (`grep -nE "<usuario-do-email>|gsk_|AIza" README.md` vazio).
- [ ] **Step 5:** Commit `docs(readme): README completo com prints e licença MIT`.

### Task 4: Reescrever o e-mail, verificar e publicar

- [ ] **Step 1:** Backup: `git bundle create <scratchpad>/backup-antes-reescrita.bundle --all`.
- [ ] **Step 2:** `pip install git-filter-repo`; criar mailmap no scratchpad `guxtavo999 <ID+guxtavo999@users.noreply.github.com> <e-mail antigo>`; `git filter-repo --mailmap <arquivo> --force`.
- [ ] **Step 3:** `git config user.email ID+guxtavo999@users.noreply.github.com` (local do repositório).
- [ ] **Step 4:** Verificar. Todos devem retornar vazio:
  - `git log --all --format='%ae%n%ce' | sort -u | grep -v noreply`
  - `git log --all -p | grep -iE "<usuario-do-email>|gsk_[A-Za-z0-9]{10}|AIza[0-9A-Za-z_-]{20}"`
  - `git rev-list --all | xargs git ls-tree -r --name-only | sort -u | grep -E "config\.php$|\.sqlite$|caminho\.php$|app/dados/"`
  E `git log --oneline | wc -l` = número de commits antes da reescrita.
- [ ] **Step 5:** `npm test` e `npm run test:php` passam após a reescrita.
- [ ] **Step 6:** `gh repo create app-estudos --public --source . --remote origin --description "App de estudos (PWA) com notas, prints, baú de links e revisão com IA. JS puro + PHP 8." --push`; depois `gh repo edit --add-topic pwa,php,javascript,offline-first,flashcards,spaced-repetition,portfolio`.
- [ ] **Step 7:** Conferir no GitHub: `gh api repos/guxtavo999/app-estudos/commits --jq '.[].commit.author.email' | sort -u` mostra só o noreply; o README renderiza as imagens.
- [ ] **Step 8:** Relatório final ao usuário: link do repositório; resumo da segurança; mudanças que exigem reenvio à Hostinger; recomendação de ligar "Keep my email addresses private" e "Block command line pushes that expose my email" em github.com/settings/emails.
