# Publicar no GitHub — Design

Data: 2026-12-01

## 1. Intenção

Publicar o App de Estudos num repositório **público** no GitHub pessoal (`guxtavo999`) para dois públicos:

1. **Quem vai instalar o app** (precisa entender o que ele faz e como colocá-lo no ar).
2. **Recrutadores** — o projeto é peça de portfólio para conseguir emprego. Precisa mostrar, em poucos minutos, o produto e a qualidade técnica.

Sem vazar nenhum dado pessoal e sem abrir brecha de invasão no app que já roda em produção (Hostinger).

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Revisão de segurança completa (skill `security-review`) e correção do que for encontrado **antes** do push.
- Histórico de 56 commits preservado, com autor trocado para o e-mail anônimo do GitHub.
- README completo, com prints reais do app e explicação detalhada de cada funcionalidade.
- Repositório público criado e enviado.

**Não-objetivos**
- Mudar funcionalidades do app (só correções de segurança).
- Publicar o app em outro lugar ou mexer no servidor de produção.

**Anti-objetivos (fracasso mesmo funcionando)**
- O e-mail pessoal, chaves (Groq/Gemini), `config.php`, banco, domínio de produção, caminho real da conta Hostinger ou qualquer anotação real aparecerem no repositório, em qualquer commit.
- Prints com dados reais do usuário.
- Correção de segurança que quebre o app em produção (testes têm que continuar passando).

## 3. Restrições e o que já se sabe

- Sem remote configurado; `gh` autenticado como `guxtavo999`.
- Já ignorados e nunca commitados: `app/config.php`, `app/dados/`, `dados-dev.sqlite`, `public/api/caminho.php`, `dist/`, `.claude/`, `.superpowers/`, `mockups/prints/`.
- O e-mail pessoal aparece só nos metadados de autor/committer dos 56 commits — não em conteúdo de arquivo.
- O único caminho da Hostinger no histórico é o exemplo `u123456789` (falso). O domínio de produção não aparece.
- Os specs mencionam o primeiro nome do autor. Aceitável: é o portfólio dele.
- Arquivo `mockups/prints$n.png` foi commitado por engano: remover.
- `git-filter-repo` não está instalado; Python 3 está disponível.

## 4. Abordagens consideradas

| | Abordagem | Trade-off |
|---|---|---|
| **A (escolhida pelo usuário)** | Manter os 56 commits e reescrever autor/committer para `<id>+guxtavo999@users.noreply.github.com` | Mostra a evolução do projeto (bom para recrutador); exige verificação cuidadosa após reescrever. |
| B | Um único commit novo | Mais simples e sem risco no histórico, mas parece projeto "surgido pronto". |

Decisão do usuário: **A**, e manter `docs/superpowers/` público.

## 5. O que será feito

### 5.1 Revisão de segurança
- Rodar a skill `security-review` em todo o backend (`app/`, `public/api/`), frontend (`public/js/`), `.htaccess`, service worker e ferramentas (`tools/`).
- Foco: autenticação/sessão, CSRF, controle de acesso da API, upload de arquivos (Baú/prints), SSRF na busca de metadados de links, XSS na renderização de notas/marcação, SQL injection, exposição da pasta `app/`, cabeçalhos de segurança, chave da IA, `instalar.php`/`cron.php` acessíveis pela web, limite de tentativas de login.
- Corrigir cada achado confirmado, com teste quando couber; rodar `npm test` e `npm run test:php`.
- Se uma correção mudar algo que exija ação no servidor de produção (ex.: novo `.htaccess`), avisar o usuário com o passo a passo e aumentar `CACHE_VERSION` se o frontend mudar.
- Registrar o resumo das medidas de segurança no README (seção técnica), sem detalhar brechas não corrigidas.

### 5.2 Prints
- Rodar o app local (`php -S localhost:8080 -t public tools/serve.php`) com **banco SQLite novo e temporário** e um `config.php` temporário fora do repositório (via `ESTUDOS_CONFIG`), sem chave real de IA.
- Popular com dados de exemplo inventados (matérias como Programação, Inglês, Vendas; assuntos, notas, prints de exemplo, itens do Baú, cards de revisão).
- Capturar com Playwright, em tamanho computador e celular: login/primeira senha, início, matéria, assunto, pilha de prints aberta e visualizador, Baú (filtros, categorias, anexo), busca, revisão (frente, verso, resumo), modo offline se visível, instalação.
- Salvar em `docs/prints/` (commitado). Conferir cada imagem antes de commitar.
- Recursos que dependem da IA (transcrição, geração de cards): cards inseridos direto no banco de exemplo para a print; o README explica que são gerados pela IA.

### 5.3 README (português)
Ordem:
1. Título, frase de apresentação, badges simples (PHP 8, JS puro, PWA, testes), print principal.
2. **O que o app faz** — uma seção por funcionalidade, com print e texto detalhado: matérias e assuntos, notas com marcação, prints em pilha e visualizador, Baú (tipos, estados, categorias, anexos), busca global (Ctrl+K, texto dentro das prints), revisão com IA e repetição espaçada, sequência de dias, offline e sincronização, instalação como app.
3. **Instalar no aparelho** (iPhone e computador).
4. **Publicar na sua própria hospedagem** — o guia atual da Hostinger, mantido.
5. **Por dentro (para desenvolvedores e recrutadores)** — arquitetura (diagrama em Mermaid), offline-first com IndexedDB + fila de sincronização, roteador de IA com reserva Groq → Gemini e orçamento diário, migrações automáticas, segurança, testes, decisões de design e processo (specs/planos em `docs/`).
6. Desenvolvimento local, problemas comuns, licença e contato.

### 5.4 Histórico e publicação
1. Commitar o trabalho (segurança, prints, README) normalmente.
2. Backup: `git bundle` do repositório antes de reescrever.
3. Reescrever autor/committer de todos os commits para o e-mail noreply (obtido via `gh api user`) com `git filter-repo --mailmap` (instalar via `pip`) ou `git filter-branch --env-filter` como alternativa.
4. Configurar `user.email` local do repositório para o noreply.
5. Verificar: `git log --all --format='%ae %ce'` sem o e-mail pessoal; `git log -p` e `git grep` em todas as revisões sem segredos, domínio real ou e-mail.
6. `gh repo create <nome> --public --source . --push`, com descrição e tópicos.
7. Recomendar ao usuário ligar "Keep my email addresses private" e "Block command line pushes that expose my email" nas configurações do GitHub.

## 6. Decisões finais do usuário
- Nome do repositório: `app-estudos`.
- Licença: MIT (arquivo `LICENSE` na raiz, titular "Gustavo Galvão").
- Contato no README: LinkedIn https://www.linkedin.com/in/gustavogalvaop/

## 7. Deixado para o executor
- Nome exato dos dados de exemplo e quantas prints por tela.
- Ordem interna das seções técnicas e se usar `<details>` para encurtar partes longas.
- Ferramenta de reescrita (filter-repo vs filter-branch), desde que a verificação passe.
