# App de Estudos — Plano de Implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Passos usam checkbox (`- [ ]`).

**Objetivo:** PWA de estudos pessoal (matérias → assuntos com notas e prints, Baú, busca, revisão com IA) sincronizado entre iPhone e computador, hospedado na Hostinger.

**Arquitetura:** Frontend em HTML/CSS/JS puro (módulos ES, sem build) servido de `public/`, com cópia local em IndexedDB, fila de alterações offline e service worker. Backend PHP 8 sem framework em `app/` (fora da pasta pública), acessado por `public/api/index.php`, com MySQL via PDO. Sincronização por número de revisão (`rev`) crescente no servidor. IA via Groq (`qwen/qwen3.8-27b`) chamada só pelo servidor.

**Tecnologias:** JS ES2022 + `node --test` (testes de lógica do cliente); PHP 8.3 + PDO (MySQL na Hostinger, SQLite em memória nos testes) + mini executor de testes próprio; IndexedDB; Service Worker; Google Fonts (Bricolage Grotesque, Instrument Sans).

**Spec:** `docs/superpowers/specs/2026-11-30-app-estudos-design.md`. Protótipo visual aprovado: `mockups/telas.html`, `mockups/estilo.css`, `mockups/telas.js`.

## Restrições globais

- Hospedagem compartilhada Hostinger: **PHP + MySQL, sem Node no servidor**. Nada no backend pode depender de Composer em produção. Código PHP puro.
- SQL do `schema.sql` precisa rodar **igual em MySQL 8 e SQLite**: ids `VARCHAR(36)`, datas como `BIGINT` (ms desde epoch), sem `ENUM`, sem `AUTO_INCREMENT` fora da tabela `contador`, sem funções específicas de um dos dois.
- A chave da IA e os dados do banco ficam **só** em `app/config.php` (gitignored). Nunca em `public/` nem em resposta da API.
- App funciona na raiz **ou em subpasta**: todo caminho no frontend é relativo (`./api/...`), nunca `/api/...`.
- Usuário único. Senha definida na primeira abertura.
- Visual: tokens do protótipo — `--noite:#15173a; --mesa:#1d2052; --mesa2:#262a66; --linha:#363b80; --papel:#f3f1ff; --tinta:#1b1d3f; --suave:#a9acdc`; cores padrão das matérias Programação `#4fd1c5`, Prospecção `#f5a524`, Inglês `#ff6b8b`; títulos Bricolage Grotesque, texto Instrument Sans.
- Toda interação respeita `prefers-reduced-motion`; alvos de toque ≥ 44px; foco visível.
- Textos da interface em português, voz ativa, botões dizem o que fazem ("Guardar", "Gerar revisão", "Começar revisão").
- Prints reduzidas no cliente para lado maior **1600px**, JPEG qualidade 0.85, antes de enviar. Servidor rejeita acima de **8 MB** e qualquer tipo que não seja JPEG/PNG/WebP.
- Agendamento: Errei → 1 dia; Difícil → novo: 3 dias, senão `max(round(intervalo×1.2), intervalo+1)`; Acertei → novo: 7 dias, senão `round(intervalo×2.5)`.
- Cota Groq de referência: **8.000 tokens/min**, ~1.000 pedidos/dia; cada imagem custa ~2.048 tokens de entrada. Transcrição é **ritmada por orçamento de tokens por minuto** (`IA_TOKENS_MIN`, padrão 6.000, estimando 2.048 por imagem + 300 de prompt + `max_tokens` de saída 1.000 ⇒ ~1–2 prints por minuto). Todo pedido à IA define `max_tokens`.
- 429 tem dois tipos: **por minuto** (tenta de novo na próxima rodada, sem mensagem ao usuário) e **diário** (para até o dia seguinte; só aí aparece "A IA atingiu o limite de hoje…"). Distinguir pelos cabeçalhos `retry-after` / `x-ratelimit-*` da Groq (espera > 120 s ou contador diário zerado = diário).
- Toda gravação de conteúdo (Sync, Prints, Transcricao, Revisao) obtém `proximoRev()` **na mesma transação** em que grava a linha.
- Gemini: opcional, **desligado por padrão** (só ativo se `GEMINI_KEY` estiver preenchida).

## Foco de revisão

1. **Mesma nota editada nos dois aparelhos** (um deles offline) → nenhuma versão se perde: a mais nova vence e a outra vira uma nota "Conflito: …" no mesmo assunto. Teste na Tarefa 3.
2. **Sessão expira enquanto há alterações na fila offline** → a fila é mantida, aparece a tela de login, e depois do login tudo é reenviado. Teste na Tarefa 6.
3. **IA devolve JSON quebrado, vazio, pedido grande demais ou erro 429** → nenhum card inválido é salvo; 429 por minuto só adia; 429 diário mostra "A IA atingiu o limite de hoje. Tente amanhã ou gere menos cards."; prints continuam na fila; assunto enorme gera prompt dentro do orçamento. Testes nas Tarefas 10 e 12.
4. **Busca com acento/caixa diferente** ("objecao" deve achar "Objeção", inclusive no texto da print). Teste na Tarefa 5.
5. **Nota com HTML/script colado** (`<img onerror=…>`) → aparece como texto, nunca executa. Teste na Tarefa 5.

---

## Estrutura de arquivos

```
study/
  .gitignore                 app/config.php, public/api/caminho.php, app/dados/, mockups/prints/
  README.md                  instalação na Hostinger, chave Groq, iPhone, desenvolvimento
  package.json               { "type":"module", "scripts": { "test": "node --test tests/js/" } }
  tools/serve.php            roteador do servidor local (php -S)
  tools/testar.ps1           roda testes JS e PHP
  app/                       PRIVADO (fora de public_html em produção)
    bootstrap.php            carrega config, Db, autoload simples, helpers de resposta JSON
    config.example.php
    schema.sql
    Db.php                   PDO + transação + proximoRev()
    Auth.php                 senha, sessões, limite de tentativas
    Sync.php                 entidades, upsert/apagar, puxar mudanças, conflito de notas
    Prints.php               upload, validação, arquivo, servir
    Links.php                metadados de links/YouTube + proteção SSRF
    Ia/Cliente.php           interface IaCliente
    Ia/Groq.php, Ia/Gemini.php, Ia/Roteador.php (Groq → Gemini opcional)
    Ia/Transcricao.php       fila de transcrição
    Ia/Revisao.php           gerar cards (prompt + validação JSON + não duplicar)
    cron.php                 único lugar que transcreve prints (cron da Hostinger, com trava)
    instalar.php             cria tabelas (CLI ou 1ª visita), se trava depois
    dados/prints/            arquivos das prints (gitignored)
  public/                    PÚBLICO (vai para public_html ou subpasta)
    index.html, manifest.webmanifest, sw.js, icons/
    css/base.css (tokens, tipografia, botões), css/telas.css, css/efeitos.css
    api/index.php            roteador → app/
    js/app.js                shell, navegação, atalho Ctrl+K
    js/dados/api.js, db.js, sync.js
    js/logica/uuid.js, marcacao.js, busca.js, agenda.js, sequencia.js, bau-detectar.js, imagem.js
    js/ui/pilha.js, visualizador.js, efeitos.js, aviso.js
    js/telas/login.js, inicio.js, materia.js, assunto.js, bau.js, busca.js, revisao.js
  tests/js/*.test.js
  tests/php/rodar.php + tests/php/*Teste.php
```

Formato de resposta da API (todas as rotas): sucesso `{"ok":true, ...}`; erro `{"ok":false,"erro":"<mensagem para o usuário>","codigo":"<slug>"}` com status HTTP adequado (400, 401, 404, 413, 415, 429, 500).

---
## Fase 1 — Base: servidor, dados e sincronização

### Tarefa 0: Repositório e ambiente de desenvolvimento

**Arquivos:**
- Criar: `.gitignore`, `package.json`, `tools/serve.php`, `tools/testar.ps1`, `tests/php/rodar.php`, `app/bootstrap.php`, `app/config.example.php`, `README.md` (seção Desenvolvimento)

**Interfaces:**
- Produz: `tests/php/rodar.php` descobre `tests/php/*Teste.php`; cada arquivo registra casos com `teste(string $nome, callable $fn)` e usa `igual($esperado, $obtido, string $msg = '')`, `verdadeiro(bool $v, string $msg = '')`, `lanca(string $classe, callable $fn)`. Sai com código 1 se algo falhar.
- Produz: `app/bootstrap.php` define `responder(array $dados, int $status = 200): never` e `erro(string $mensagem, string $codigo, int $status): never`, e carrega `config.php` (ou o arquivo em `ESTUDOS_CONFIG`).
- Produz: `testDb(): Db` em `tests/php/rodar.php` — SQLite em memória com `schema.sql` aplicado (a partir da Tarefa 1).

- [ ] **Passo 1:** `git init` em `study/`; `.gitignore` com `app/config.php`, `public/api/caminho.php`, `app/dados/`, `mockups/prints/`, `node_modules/`.
- [ ] **Passo 2:** Instalar PHP 8.3: `winget install PHP.PHP.8.3`. Habilitar `pdo_sqlite`, `pdo_mysql`, `gd`, `curl`, `fileinfo`, `mbstring` no `php.ini`. Verificar: `php -m` lista os seis.
- [ ] **Passo 3:** Escrever `tests/php/rodar.php` e `tests/php/SanidadeTeste.php` com `teste('soma', fn() => igual(2, 1+1))`. Rodar `php tests/php/rodar.php` → `1 passou, 0 falhou`.
- [ ] **Passo 4:** `tools/serve.php`: roteador para `php -S localhost:8080 -t public tools/serve.php` (manda `/api/*` para `public/api/index.php`, resto estático). `tools/testar.ps1` roda `node --test tests/js/` e `php tests/php/rodar.php`.
- [ ] **Passo 5:** Commit `chore: estrutura inicial, executor de testes e servidor local`.

### Tarefa 1: Esquema do banco e camada `Db`

**Arquivos:** Criar `app/schema.sql`, `app/Db.php`. Teste: `tests/php/DbTeste.php`

**Interfaces:**
- Produz: `class Db { __construct(PDO $pdo); static conectar(array $config): Db; pdo(): PDO; transacao(callable $fn): mixed; proximoRev(): int; agoraMs(): int }`.
- Produz tabelas. Toda tabela de conteúdo tem `id VARCHAR(36) PRIMARY KEY`, `rev BIGINT NOT NULL`, `criado_em BIGINT`, `atualizado_em BIGINT`, `apagado_em BIGINT NULL`:
  - `materias(nome, cor, ordem)`
  - `assuntos(materia_id, titulo, etiquetas TEXT)` — etiquetas = JSON array de strings sem `#`, minúsculas
  - `notas(assunto_id, texto, ordem)`
  - `prints(assunto_id, arquivo, largura, altura, ordem, texto_extraido TEXT NULL, transcricao VARCHAR(12), tentativas INT)` — transcricao ∈ pendente|feita|falhou
  - `bau_itens(tipo VARCHAR(8), url, titulo, autor, imagem, duracao_s INT NULL, estado VARCHAR(12) NULL, pagina INT NULL, materia_id NULL, nota TEXT)` — tipo ∈ link|video|livro|dica; estado: vídeo para_ver|visto, livro quero_ler|lendo|lido
  - `cards(assunto_id, materia_id, tipo VARCHAR(10), conteudo TEXT, origem TEXT, proxima_em BIGINT, intervalo_dias INT, repeticoes INT)` — tipo ∈ flashcard|questao; conteudo JSON (`{frente,verso}` ou `{enunciado,alternativas[4],correta:0-3,explicacao}`); origem JSON `{notas:n,prints:n}`
  - `atividade` — id = dia `AAAA-MM-DD`
  - Não sincronizadas: `contador(id INT PRIMARY KEY, valor BIGINT)`, `usuario(id INT, senha_hash, criado_em)`, `sessoes(token_hash PRIMARY KEY, criado_em, visto_em)`, `tentativas_login(ip, em)`, `uso_ia(dia, pedidos)`.
- Seed: as três matérias padrão com as cores das Restrições globais.

- [ ] **Passo 1: Testes:** `proximoRev` devolve 1, 2, 3 em chamadas seguidas; `transacao` desfaz tudo se a função lançar; após o schema, `SELECT nome FROM materias ORDER BY ordem` = `['Programação','Prospecção','Inglês']`.
- [ ] **Passo 2:** Rodar → falha (classe inexistente).
- [ ] **Passo 3:** Implementar. `proximoRev` faz `UPDATE contador SET valor = valor + 1 WHERE id = 1` e lê o valor na mesma transação.
- [ ] **Passo 4:** Rodar → passa.
- [ ] **Passo 5:** Commit `feat(api): esquema do banco e camada Db`.

### Tarefa 2: Login e sessões

**Arquivos:** Criar `app/Auth.php`, `public/api/index.php` (roteador inicial). Teste: `tests/php/AuthTeste.php`

**Interfaces:**
- Consome: `Db`.
- Produz: `class Auth { __construct(Db $db); temSenha(): bool; definirSenha(string $senha): string; entrar(string $senha, string $ip): string; validar(?string $token): bool; sair(string $token): void; sairDeTodos(): void }` (as que devolvem string devolvem o token). Erros: `AuthErro` com mensagem para o usuário.
- Rotas: `GET api/estado` → `{ok, temSenha, logado}`; `POST api/senha {senha}` (só se não há senha; mín. 8 caracteres); `POST api/entrar {senha}`; `POST api/sair`; `POST api/sair-todos`.
- Cookie `estudos_sessao`: `HttpOnly; Secure; SameSite=Strict`, Path = pasta do app, validade 365 dias. Rotas fora de `estado/senha/entrar` exigem sessão (401 `codigo:"sem_sessao"`); métodos que alteram dados exigem cabeçalho `X-Estudos: 1` (403 sem ele).
- Token: 32 bytes aleatórios em hex; no banco só `hash('sha256', token)`.

- [ ] **Passo 1: Testes:** `definirSenha` com 7 caracteres lança; segunda chamada lança; `entrar` com senha certa → `validar(token)` true; senha errada lança; após **5** erros do mesmo IP em 15 min, a 6ª (mesmo certa) lança `AuthErro('Muitas tentativas. Espere 15 minutos.')`; `sairDeTodos` invalida todos os tokens.
- [ ] **Passo 2:** Rodar → falha.
- [ ] **Passo 3:** Implementar `Auth.php` (`password_hash`/`password_verify`) e o roteador (método + caminho → função; acha `app/` via `public/api/caminho.php` se existir, senão `dirname(__DIR__, 2) . '/app'`).
- [ ] **Passo 4:** Rodar → passa. Manual: `curl localhost:8080/api/estado` → `{"ok":true,"temSenha":false,"logado":false}`.
- [ ] **Passo 5:** Commit `feat(api): senha única, sessões e limite de tentativas`.

### Tarefa 3: API de sincronização

**Arquivos:** Criar `app/Sync.php`; Modificar `public/api/index.php`. Teste: `tests/php/SyncTeste.php`

**Interfaces:**
- Consome: `Db`, `Auth`.
- Produz: `class Sync { const ENTIDADES = ['materias','assuntos','notas','prints','bau_itens','cards','atividade']; __construct(Db $db); enviar(array $mudancas): array; puxar(int $desde): array }`.
  - `enviar` recebe `[{entidade, id, campos:{...}, base_rev:int|null, apagar:bool}]`; aceita só os campos de cada entidade (lista branca por tabela; `id`, `rev` e datas são do servidor); grava cada uma com novo `rev`; devolve `{rev_atual, conflitos:[{entidade,id,nova_nota_id}]}`.
  - `puxar(desde)` → `{rev_atual, mudancas:{<entidade>:[linhas com rev > desde, inclusive apagadas]}}`. **`rev_atual` = maior `rev` entre as linhas devolvidas** (ou `desde`, se nenhuma). Nunca o valor do contador: assim uma gravação ainda não confirmada nunca é pulada.
- Rotas: `POST api/sync {mudancas}`; `GET api/sync?desde=N`.
- Conflito (só `notas`, campo `texto`): se `base_rev` < rev atual da nota **e** o texto do servidor ≠ texto enviado → servidor mantém o dele e cria nota nova no mesmo assunto com texto `"Conflito: " + texto_enviado`, `ordem` = ordem original + 1. Demais entidades: o último a chegar vence.

- [ ] **Passo 1: Testes:** matéria criada via `enviar` aparece em `puxar(0)`; `puxar(rev_atual)` → listas vazias; campos fora da lista branca (`rev`, `senha_hash`) ignorados; entidade desconhecida → `SyncErro`; apagar preenche `apagado_em` e a linha aparece em `puxar`; **conflito**: nota com rev X editada por A (base_rev X), depois B envia base_rev X com texto diferente → servidor mantém texto de A e existe `"Conflito: <texto B>"` no mesmo assunto; enviar com base_rev atual não gera conflito; **rev pulado**: chamar `proximoRev()` sem gravar linha (simula transação aberta), gravar outra matéria, e conferir que `puxar(0).rev_atual` é o rev da matéria gravada, não o do contador.
- [ ] **Passo 2:** Rodar → falha.
- [ ] **Passo 3:** Implementar (cada `enviar` em uma transação) + rotas.
- [ ] **Passo 4:** Rodar → passa.
- [ ] **Passo 5:** Commit `feat(api): sincronização por rev com cópia em conflito de notas`.

### Tarefa 4: Upload e entrega de prints

**Arquivos:** Criar `app/Prints.php`; Modificar `public/api/index.php`. Teste: `tests/php/PrintsTeste.php` + `tests/php/fixtures/mini.jpg` e `falso.jpg` (texto com extensão .jpg)

**Interfaces:**
- Consome: `Db` (a linha em `prints` é criada no upload com novo `rev`).
- Produz: `class Prints { __construct(Db $db, string $pasta); receber(string $id, string $assuntoId, string $caminhoTemp, int $ordem): array; caminhoArquivo(string $id): string }`.
- Rotas: `POST api/prints` (multipart: `id`, `assunto_id`, `ordem`, `arquivo`) → `{ok, print}`; id já existente → devolve a linha existente (reenvio idempotente). `GET api/prints/{id}/arquivo` → imagem com `Cache-Control: private, max-age=31536000, immutable`.
- Validação: tipo real por `finfo` ∈ jpeg/png/webp, senão 415 "Esse arquivo não é uma imagem. Envie JPG, PNG ou WebP."; > 8 MB → 413 "A imagem passou de 8 MB."; salvo como `<id>.<ext>` em `app/dados/prints/`; largura/altura via `getimagesize`; `transcricao='pendente'`.

- [ ] **Passo 1: Testes:** `mini.jpg` grava arquivo, largura/altura corretas, `transcricao` pendente; `falso.jpg` lança com a mensagem 415; mesmo `id` duas vezes não duplica; id que não é UUID (ex. `../x`) é rejeitado.
- [ ] **Passo 2:** Rodar → falha. **Passo 3:** Implementar. **Passo 4:** Rodar → passa.
- [ ] **Passo 5:** Commit `feat(api): upload validado e entrega protegida de prints`.

### Tarefa 5: Lógica pura do cliente

**Arquivos:** Criar `public/js/logica/{uuid,marcacao,busca,agenda,sequencia,bau-detectar}.js`. Testes: `tests/js/{marcacao,busca,agenda,sequencia,bau-detectar}.test.js`

**Interfaces (Produz):**
- `uuid(): string` (`crypto.randomUUID` com alternativa).
- `renderMarcacao(texto: string): string` — HTML seguro. Escapa tudo e depois aplica só: `` `código` `` → `<code>`, `**negrito**` → `<strong>`, linhas iniciadas por `- ` → `<ul><li>`, URLs `http(s)://` → `<a href target="_blank" rel="noopener">`, quebras de linha → `<br>`.
- `normalizar(s: string): string` — minúsculas, sem acentos (`NFD` + remover marcas), espaços colapsados.
- `criarIndice(docs: Array<{id, tipo, titulo, texto, extra}>): Indice` e `buscar(indice, consulta: string, limite = 30): Array<{id, tipo, titulo, trecho, pontos}>` — todos os termos precisam aparecer (E); título vale 3×, texto 1×; `trecho` = até 120 caracteres em volta da 1ª ocorrência.
- `responder(card: {intervalo_dias, repeticoes}, nota: 'errei'|'dificil'|'acertei', hoje: Date): {intervalo_dias, repeticoes, proxima_em: number}` — regras nas Restrições globais (novo = `repeticoes === 0`); `proxima_em` = meia-noite local de hoje + intervalo.
- `previsao(card): {errei: string, dificil: string, acertei: string}` — textos dos botões: "volta amanhã", "em N dias", "em 1 semana" (7), "em N semanas" (múltiplos de 7 ≥ 14), "em 1 mês" (30).
- `calcularSequencia(dias: string[], hoje: string): {atual: number, recorde: number}` — dias `AAAA-MM-DD`; sequência ainda vale se o último dia é ontem.
- `detectarTipo(texto: string): {tipo: 'video'|'link'|'dica', url?: string, videoId?: string}` — YouTube (`youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`) → video; outra URL → link; resto → dica.

- [ ] **Passo 1: Testes** (valores exatos):
  - `renderMarcacao('<img src=x onerror=alert(1)>')` não contém `<img`; contém `&lt;img`.
  - ``renderMarcacao('use `:hover` **sempre**')`` contém `<code>:hover</code>` e `<strong>sempre</strong>`.
  - `renderMarcacao('[x](javascript:alert(1))')` não contém `href="javascript`.
  - `buscar(criarIndice([{id:'1',tipo:'nota',titulo:'Objeções de preço',texto:''}, {id:'2',tipo:'print',titulo:'Print 3',texto:'a objeção de preço é falta de valor'}]), 'objecao preco')` devolve ids `['1','2']` nessa ordem.
  - `buscar(..., 'OBJEÇÃO inexistente')` → `[]`.
  - `responder({intervalo_dias:0,repeticoes:0}, 'acertei', hoje)` → intervalo 7; `'dificil'` → 3; `'errei'` → 1.
  - `responder({intervalo_dias:7,repeticoes:1}, 'acertei')` → 18 (round 17.5); `'dificil'` → 8; `'errei'` → 1 e `repeticoes` 0.
  - `previsao({intervalo_dias:0,repeticoes:0})` → `{errei:'volta amanhã', dificil:'em 3 dias', acertei:'em 1 semana'}`.
  - `calcularSequencia(['2026-11-24',...,'2026-11-29'], '2026-11-30')` → atual 6; com lacuna em 27 → atual 2; recorde = maior sequência da lista.
  - `detectarTipo('https://youtu.be/abc123')` → `{tipo:'video', videoId:'abc123', ...}`; `detectarTipo('Nunca mandar preço no primeiro contato')` → `{tipo:'dica'}`.
- [ ] **Passo 2:** `npm test` → falha.
- [ ] **Passo 3:** Implementar os seis módulos.
- [ ] **Passo 4:** `npm test` → passa.
- [ ] **Passo 5:** Commit `feat(cliente): marcação segura, busca sem acento, agendamento e sequência`.

### Tarefa 6: Camada de dados do cliente (IndexedDB + fila + sync)

**Arquivos:** Criar `public/js/dados/{api,db,sync}.js`. Teste: `tests/js/sync.test.js`

**Interfaces:**
- Consome: rotas das Tarefas 2–4; `uuid`.
- Produz `api.js`: `chamar(caminho: string, opcoes?): Promise<object>` — caminho relativo `./api/...`, envia `X-Estudos: 1` e `credentials:'same-origin'`; status 401 → lança `SemSessao`; sem rede → lança `SemRede`; `{ok:false}` → lança `ErroApi(mensagem, codigo)`.
- Produz `db.js` (IndexedDB `estudos`, um store por entidade + `fila` + `meta` + `prints_pendentes`): `todos(entidade): Promise<object[]>`, `pegar(entidade, id)`, `gravarLocal(entidade, linhas[])`, `meta(chave, valor?)`.
- Produz `sync.js`:
  - `salvar(entidade, campos: object & {id?}): Promise<object>` — gera id se faltar, grava local na hora, coloca na fila `{entidade,id,campos,base_rev,apagar:false}` (mudanças seguidas no mesmo id se fundem), dispara `sincronizar()`.
  - `apagar(entidade, id)`.
  - `enviarPrint(assuntoId, blob, ordem): Promise<string>` — guarda o blob em `prints_pendentes` e cria a linha local com `pendente:true`; envia quando houver rede.
  - `sincronizar(): Promise<{enviadas, recebidas}>` — envia fila (lotes de 50), depois `GET sync?desde=meta.rev`, aplica, salva `meta.rev`. Só tira itens da fila após resposta `ok`. Em `SemSessao` mantém fila e emite evento `estudos:precisa-login`; em `SemRede` mantém fila.
  - `aoMudar(fn)` — avisa as telas quando dados locais mudam.
  - Puras e exportadas para teste: `fundirFila(fila, novaMudanca)`, `aplicarMudancas(locais: Map, remotas: object[]): Map` (remoto com `apagado_em` remove; remoto vence local, **exceto** se o id ainda está na fila — aí o local é mantido até ser enviado).
- Disparos: ao abrir, ao voltar ao app (`visibilitychange`), evento `online`, a cada 3 min com o app aberto.

- [ ] **Passo 1: Testes** (só funções puras e `sincronizar` com `chamar` e `db` falsos injetados):
  - `fundirFila` com duas edições no mesmo id → 1 item com campos combinados e o `base_rev` da primeira.
  - `aplicarMudancas` com remota apagada → removida; remota mais nova de id que está na fila → local mantido.
  - **Sessão expirada:** `sincronizar` com `chamar` que lança `SemSessao` → fila intacta (mesmo tamanho) e evento `estudos:precisa-login` emitido; depois de trocar `chamar` por um que responde ok → fila vazia.
  - `SemRede` → fila intacta, sem evento de login.
- [ ] **Passo 2:** Rodar → falha. **Passo 3:** Implementar. **Passo 4:** Rodar → passa.
- [ ] **Passo 5:** Commit `feat(cliente): dados locais, fila offline e sincronização`.

## Fase 2 — Telas principais (seguir o protótipo `mockups/`)

Para toda tarefa de tela: usar a skill **frontend-design** e a **senior-frontend**; reaproveitar o CSS do protótipo (mover tokens e componentes de `mockups/estilo.css` para `public/css/`); cada tela é `js/telas/<nome>.js` exportando `{ id, montar(el: HTMLElement, params): (() => void) | void }`; estados vazios com convite à ação (ex.: "Nenhum assunto ainda. Crie o primeiro para guardar notas e prints."); conferir no navegador em 1440px e 390px antes de concluir.

### Tarefa 7: Estrutura do app, login e Início

**Arquivos:** Criar `public/index.html`, `public/css/base.css`, `public/css/telas.css`, `public/js/app.js`, `public/js/telas/login.js`, `public/js/telas/inicio.js`, `public/js/ui/aviso.js`, `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*` (gerar com script como `app-pessoal/tools/make-icons.mjs`). Teste: `tests/js/assets.test.js`

**Interfaces:**
- Consome: `sync.js`, `sequencia.js`, `agenda.js`.
- Produz: `app.js` com `ir(tela: string, params?: object)` e rotas por hash (`#inicio`, `#materia/<id>`, `#assunto/<id>`, `#bau`, `#revisao?materia=<id>|assunto=<id>`); trilho lateral no computador e barra inferior no celular (ver protótipo); Ctrl+K e botão central abrem a busca (`window.dispatchEvent(new Event('estudos:buscar'))`).
- Produz: `aviso(mensagem: string, tipo?: 'ok'|'erro')` — aviso flutuante.
- Menu da conta (no trilho e no Início do celular): *Sair* e *Sair de todos os aparelhos* (com confirmação).
- Login: se `api/estado.temSenha` é false → "Crie sua senha" (mín. 8 caracteres, com confirmação); senão → "Entrar". Evento `estudos:precisa-login` mostra login sem perder a tela atual.
- Início: conforme protótipo. Barra de progresso da matéria = % dos cards dela com `proxima_em` > agora; "Último" = assunto com maior `atualizado_em`.
- `sw.js`: cache de app (lista `ASSETS`, `CACHE_VERSION` como no `app-pessoal`); `api/prints/*/arquivo` com cache-first; demais `api/*` sempre rede.

- [ ] **Passo 1: Teste** `assets.test.js`: todo arquivo em `public/js/**` e `public/css/**` está em `ASSETS` do `sw.js`, e todo item de `ASSETS` existe no disco.
- [ ] **Passo 2:** Rodar → falha. **Passo 3:** Implementar. **Passo 4:** Rodar → passa.
- [ ] **Passo 5:** Verificação no navegador (`php -S`): criar senha → Início vazio com convites; recarregar continua logado; Ctrl+K dispara o evento; layout 390px com barra inferior.
- [ ] **Passo 6:** Commit `feat: estrutura do app, login e tela inicial`.

### Tarefa 8: Matérias, assuntos, notas e prints

**Arquivos:** Criar `public/js/telas/materia.js`, `public/js/telas/assunto.js`, `public/js/ui/pilha.js`, `public/js/ui/visualizador.js`, `public/js/logica/imagem.js`. Teste: `tests/js/imagem.test.js`

**Interfaces:**
- Consome: `sync.salvar/apagar/enviarPrint`, `renderMarcacao`.
- Produz: `medidasReduzidas(largura: number, altura: number, max = 1600): {largura, altura}` (pura) e `reduzirImagem(arquivo: Blob): Promise<Blob>` (canvas → JPEG 0.85).
- Produz: `montarPilha(el, prints[], {aoAbrir})` e `abrirVisualizador(prints[], indice)` (tela cheia, setas/arrastar, Esc fecha, mostra `texto_extraido` quando existir, botão "Apagar print" com confirmação).
- Matéria: criar/renomear/recolorir/apagar matéria (apagar pede confirmação e só se vazia); lista de assuntos conforme protótipo; *Novo assunto*.
- Assunto: título editável, etiquetas (sugestões das já usadas), notas com autosave (600 ms após parar de digitar), reordenar notas (arrastar no computador; botões ↑↓ no celular), prints: **Ctrl+V** na página e arrastar arquivo (computador), `<input type=file accept="image/*" multiple>` (celular). Print pendente mostra indicador "enviando".

- [ ] **Passo 1: Teste:** `medidasReduzidas(3200, 1800)` → `{1600, 900}`; `medidasReduzidas(800, 600)` → igual; `medidasReduzidas(1000, 4000)` → `{400, 1600}`.
- [ ] **Passo 2:** Rodar → falha. **Passo 3:** Implementar. **Passo 4:** Rodar → passa.
- [ ] **Passo 5:** Navegador: criar assunto, 3 notas, colar 2 prints com Ctrl+V, abrir a pilha em leque e o visualizador; offline (DevTools) criar nota e print → voltar online → aparecem no servidor (`GET api/sync?desde=0`).
- [ ] **Passo 6:** Commit `feat: matérias, assuntos, notas e pilha de prints`.

### Tarefa 9: Baú

**Arquivos:** Criar `app/Links.php`, `public/js/telas/bau.js`; Modificar `public/api/index.php`. Teste: `tests/php/LinksTeste.php`

**Interfaces:**
- Produz: `class Links { __construct(callable $buscarHttp = null); metadados(string $url): array /* {titulo, imagem, site, duracao_s?} */; static enderecoPermitido(string $url): bool }`. `$buscarHttp(string $url): array{status:int, corpo:string}` injetável para teste.
- Rota: `GET api/links/meta?url=...`. YouTube via `https://www.youtube.com/oembed?url=...&format=json` (título, capa); demais: até 512 KB do HTML, `og:title`/`<title>`, `og:image`; tempo-limite 5 s; no máximo 3 redirecionamentos, reverificando cada destino.
- `enderecoPermitido`: só `http`/`https`; resolve o host e recusa IPs privados, loopback, link-local e reservados (`FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE`).
- Tela Baú conforme protótipo: campo único + *Guardar* (usa `detectarTipo`, salva na hora com o que tem e completa título/capa quando `links/meta` responder); botão para mudar tipo (livro pede título e autor); filtros com contagem; editar estado (vídeo: para ver/visto; livro: quero ler/lendo + página/lido), matéria e nota; apagar.

- [ ] **Passo 1: Testes:** `enderecoPermitido` falso para `http://127.0.0.1`, `http://10.0.0.5`, `http://169.254.169.254`, `file:///etc/passwd`, `ftp://x`; verdadeiro para `https://developer.mozilla.org`. `metadados` com HTTP falso devolvendo `<meta property="og:title" content="MDN">` → titulo `MDN`. Resposta oEmbed falsa → título e capa preenchidos.
- [ ] **Passo 2:** Rodar → falha. **Passo 3:** Implementar. **Passo 4:** Rodar → passa.
- [ ] **Passo 5:** Navegador: colar link do YouTube, link comum, texto (dica) e adicionar livro; filtros e contagens corretos.
- [ ] **Passo 6:** Commit `feat: Baú com detecção de tipo e metadados de links`.

## Fase 3 — Encontrar e revisar (IA)

### Tarefa 10: Cliente de IA e transcrição das prints

**Arquivos:** Criar `app/Ia/Cliente.php`, `app/Ia/Groq.php`, `app/Ia/Gemini.php`, `app/Ia/Roteador.php`, `app/Ia/Transcricao.php`, `app/cron.php`. Teste: `tests/php/TranscricaoTeste.php`

**Interfaces:**
- Produz: `interface IaCliente { conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000): string }` — `$imagens` = caminhos locais (máx. 3), enviados em base64. Lança `IaLimite(bool $diario, int $esperarSeg)` (HTTP 429; `diario` conforme Restrições globais) ou `IaErro` (demais).
- `Groq` usa `https://api.groq.com/openai/v1/chat/completions`, modelo de `config['GROQ_MODELO']` (padrão `qwen/qwen3.8-27b`), `response_format: {type:"json_object"}` quando `$json`. `Gemini` só é criado se `config['GEMINI_KEY']` não estiver vazio; modelo de `config['GEMINI_MODELO']`.
- `Roteador implements IaCliente`: tenta Groq; em `IaLimite`/`IaErro`, tenta Gemini se existir; senão relança. Registra cada pedido em `uso_ia` e, ao passar de `config['IA_LIMITE_DIA']` (padrão 900) no dia, lança `IaLimite(diario: true)` sem chamar ninguém (protege a cota gratuita). Também guarda os tokens gastos por minuto (`uso_ia`), e `podeGastar(int $tokens): bool` diz se cabe no orçamento `IA_TOKENS_MIN` do minuto atual.
- `class Transcricao { __construct(Db $db, IaCliente $ia, string $pastaPrints); processar(int $segundosMax = 50): array /* {feitas, falhas, parouPorLimite: null|'minuto'|'diario'} */; transcreverUma(string $printId): void }`. `processar` pega pendentes mais antigas uma a uma enquanto `podeGastar(3348)` for verdadeiro e o tempo não passar de `$segundosMax`. Se não couber, espera o próximo minuto dentro do mesmo limite de tempo.
  - Prompt: "Transcreva todo o texto visível nesta imagem, na ordem de leitura. Mantenha código exatamente como está. Responda só com o texto, sem comentários. Se não houver texto, responda vazio."
  - Sucesso → `texto_extraido`, `transcricao='feita'`, novo `rev` (para sincronizar). Erro comum → `tentativas+1`; com 3 tentativas → `transcricao='falhou'`. `IaLimite` → para o lote, não conta tentativa; `parouPorLimite` = `'minuto'` ou `'diario'`; no diário, grava em `uso_ia` que o dia acabou, e as próximas rodadas do mesmo dia não chamam a IA.
- `cron.php` é o **único** lugar que transcreve (a hospedagem LiteSpeed da Hostinger não garante `fastcgi_finish_request`, então não há transcrição durante o upload). Roda **a cada minuto** (ou o menor intervalo que o hPanel permitir), usa `flock` em `app/dados/cron.lock` para não rodar duas vezes ao mesmo tempo e chama `processar(50)`, abaixo do `max_execution_time`.

- [ ] **Passo 1: Testes** (com `IaCliente` falso): print pendente → `feita` com o texto devolvido e `rev` maior; falso que lança `IaErro` 3 vezes → `falhou`; falso que lança `IaLimite(diario:false)` na 2ª de 3 pendentes → 1 feita, 2 `pendente` com `tentativas` 0, `parouPorLimite='minuto'`, e a próxima rodada volta a tentar; `IaLimite(diario:true)` → `parouPorLimite='diario'` e outra rodada no mesmo dia não chama o cliente; com `IA_TOKENS_MIN=6000` e 5 pendentes, uma rodada com relógio falso parado no mesmo minuto transcreve no máximo 1; `Roteador` sem Gemini relança `IaLimite`; com Gemini falso usa o Gemini; com `IA_LIMITE_DIA=2`, o 3º pedido do dia lança `IaLimite` sem chamar o cliente falso.
- [ ] **Passo 2:** Rodar → falha. **Passo 3:** Implementar. **Passo 4:** Rodar → passa.
- [ ] **Passo 5: Verificação real** (precisa de chave Groq em `app/config.php`; se ainda não existir, pedir ao usuário para criar e **colar ele mesmo** no arquivo): enviar uma print de código e uma de conversa → `texto_extraido` correto em até 1 min. Anotar no README os limites reais vistos no painel da Groq.
- [ ] **Passo 6:** Commit `feat(ia): transcrição de prints com fila e limite`.

### Tarefa 11: Busca

**Arquivos:** Criar `public/js/telas/busca.js`; Modificar `public/css/telas.css`

**Interfaces:**
- Consome: `criarIndice`, `buscar`, `db.todos`, `sync.aoMudar`, evento `estudos:buscar`.
- Documentos indexados: assuntos (título + etiquetas), notas (texto; título = título do assunto), prints (`texto_extraido`; título = "Print N de M em <assunto>"), itens do Baú (título + nota + autor + domínio). Índice refeito quando os dados mudam.
- Interface conforme protótipo: grupos Notas / Texto dentro das prints / Baú / Assuntos; termos destacados com `<mark>` (inserido **depois** de escapar o texto); setas ↑↓ + Enter navegam; Esc fecha; clicar em etiqueta em qualquer tela abre a busca com `#etiqueta`.

- [ ] **Passo 1:** Implementar (a lógica já está testada na Tarefa 5).
- [ ] **Passo 2:** Navegador: com os dados das tarefas anteriores, buscar "objecao" acha "Objeção…" e texto de print; teclado funciona; celular abre pelo botão central.
- [ ] **Passo 3:** Commit `feat: busca única com texto das prints`.

### Tarefa 12: Gerar revisão com IA e tela de revisão

**Arquivos:** Criar `app/Ia/Revisao.php`, `public/js/telas/revisao.js`, `public/js/ui/efeitos.js`; Modificar `public/api/index.php`, `public/js/telas/materia.js`, `public/js/telas/assunto.js`. Teste: `tests/php/RevisaoTeste.php`

**Interfaces:**
- Consome: `IaCliente`, `Db`, `responder/previsao`, `calcularSequencia`, `sync.salvar`.
- Produz: `class Revisao { __construct(Db $db, IaCliente $ia); gerar(string $assuntoId, int $quantidade = 8): array /* {cards, printsPendentes} */; montarPrompt(string $assuntoId): string; static validar(string $json): array /* itens válidos */ }`.
  - Usa **só o que já foi transcrito**; não transcreve na hora. Se houver prints pendentes, a resposta traz `printsPendentes` e a tela mostra "N prints ainda estão sendo lidas; gere de novo depois para incluí-las".
  - Pedido **só com texto**: título do assunto, notas, textos das prints, e a lista de frentes/enunciados dos cards existentes ("não repita estes"). **Orçamento do prompt: até 18.000 caracteres** (~4.500 tokens): notas mais recentes primeiro, depois textos das prints, depois a lista "não repita" (últimos 40), cortando o que passar. `maxTokens` de saída = 1.500. Pede JSON `{"cards":[{"tipo":"flashcard","frente":"","verso":""} | {"tipo":"questao","enunciado":"","alternativas":["","","",""],"correta":0,"explicacao":""}]}`, em português; se o assunto for da matéria Inglês e o conteúdo for vocabulário, frente em inglês e verso em português. Mistura ~70% flashcards, ~30% questões.
  - `validar` descarta: JSON inválido (→ `[]`), item sem os campos, questão sem exatamente 4 alternativas ou `correta` fora de 0–3, frente/enunciado vazio ou repetido (comparação com `normalizar`, versão PHP).
  - Cards criados com `intervalo_dias 0`, `repeticoes 0`, `proxima_em` = agora, `origem {notas, prints}`.
- Rotas: `POST api/revisao/gerar {assunto_id}` ou `{materia_id}` (matéria: o cliente chama `{assunto_id}` **um assunto por vez**, até 3 assuntos com menos cards, mostrando o progresso) → `{ok, cards, printsPendentes}`. `IaLimite(diario:true)` → 429 com "A IA atingiu o limite de hoje. Tente amanhã ou gere menos cards."; `IaLimite(diario:false)` → 429 com "A IA está ocupada. Tente de novo em um minuto." Nenhum card válido → 502 "A IA não devolveu cards válidos. Tente de novo."
- Tela Revisão conforme protótipo: fila = cards com `proxima_em ≤ agora` (filtrável por matéria/assunto); carta vira em 3D (clique, toque ou Espaço); questão: escolher alternativa → mostra certa/errada + explicação → botões; Errei/Difícil/Acertei (teclas 1/2/3) com textos de `previsao`; ao responder, `sync.salvar('cards', …)` e grava o dia em `atividade`; editar/apagar card pelo menu da carta; tela final com acertos e confete (`efeitos.js`, desligado com `prefers-reduced-motion`); confete especial ao bater recorde de sequência.
- Botões *Gerar revisão* em Matéria e Assunto mostram os cards aparecendo um a um (animação) ao receber a resposta.
- Criar conteúdo (nota, print, item do Baú) também grava o dia em `atividade`.

- [ ] **Passo 1: Testes** (`IaCliente` falso): resposta válida com 2 flashcards + 1 questão → 3 cards salvos com agendamento inicial; JSON quebrado → 502 e 0 cards; questão com 3 alternativas descartada e as demais salvas; frente igual a card existente (com acento diferente) descartada; `IaLimite` diário e por minuto → 429 com as duas mensagens exatas; assunto com 2 prints pendentes → `printsPendentes` 2 e o cliente falso não recebeu imagens; **assunto enorme** (60 notas de 1.000 caracteres + 30 prints com 2.000) → `strlen(montarPrompt())` ≤ 18.000 + tamanho fixo das instruções, e contém a nota mais recente.
- [ ] **Passo 2:** Rodar → falha. **Passo 3:** Implementar. **Passo 4:** Rodar → passa.
- [ ] **Passo 5: Verificação real** com a chave Groq: gerar revisão num assunto com notas e prints de CSS; revisar 3 cards; conferir no Início a contagem e a sequência.
- [ ] **Passo 6:** Commit `feat: revisão com IA, repetição espaçada e sequência`.

## Fase 4 — Publicação

### Tarefa 13: Instalação na Hostinger e guia

**Arquivos:** Criar `app/instalar.php`, `app/config.example.php` (completo), `README.md` (completo), `tools/empacotar.ps1`

**Interfaces:**
- `instalar.php`: pela linha de comando (`php app/instalar.php`) ou pela 1ª visita a `api/instalar` **só se** ainda não existir a tabela `usuario`; aplica `schema.sql` no MySQL e então se trava (cria `app/dados/instalado.lock`).
- `config.example.php`: `DB_HOST, DB_NOME, DB_USUARIO, DB_SENHA, GROQ_KEY, GROQ_MODELO='qwen/qwen3.8-27b', GEMINI_KEY='', GEMINI_MODELO='', IA_LIMITE_DIA=900, IA_TOKENS_MIN=6000, PASTA_PRINTS`.
- `tools/empacotar.ps1`: gera `dist/public.zip` e `dist/app.zip` para subir pelo Gerenciador de Arquivos da Hostinger (alternativa ao Git do hPanel).
- README (português, passo a passo para leigo): criar banco MySQL no hPanel; subir `public/` para a pasta do subdomínio e `app/` para fora de `public_html` (e criar `public/api/caminho.php` apontando para ela, se não for pasta vizinha); copiar `config.example.php` → `config.php` e preencher; criar conta Groq e gerar chave (usuário cola ele mesmo no `config.php`); configurar cron a cada minuto `* * * * * php <caminho>/app/cron.php` (ou o menor intervalo permitido); ativar SSL; instalar no iPhone (Safari → Compartilhar → Adicionar à Tela de Início) e no computador (Chrome/Edge → Instalar app); como publicar atualização (aumentar `CACHE_VERSION`); limitação: dados ficam no servidor e numa cópia em cada aparelho.

- [ ] **Passo 1:** Implementar os arquivos.
- [ ] **Passo 2:** Rodar todos os testes: `powershell tools/testar.ps1` → tudo passa.
- [ ] **Passo 3: Publicação real** junto com o usuário (ele faz login no hPanel; nenhuma senha passa pelo chat): seguir o README; abrir o endereço no computador e no iPhone; criar senha; criar nota no iPhone → aparece no computador em até 3 min ou ao reabrir; colar print no computador → aparece no iPhone e é achada pela busca após transcrição.
- [ ] **Passo 4:** Commit `docs: instalação na Hostinger e guia de uso`.
