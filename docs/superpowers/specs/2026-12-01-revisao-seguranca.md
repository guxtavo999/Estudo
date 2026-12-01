# Revisão de segurança — 2026-12-01

Escopo: `app/`, `public/` (API, JS, `.htaccess`, `sw.js`, `index.html`), `tools/serve.php`. Método: skill `security-review` (só achados de alta confiança, com a origem do dado rastreada).

## Resumo

| # | Achado | Gravidade | Situação |
|---|---|---|---|
| 1 | Limite de tentativas de login contornável trocando de IP (IPv6 ou muitos IPs) | Média | Corrigido |
| 2 | Faltavam cabeçalhos de segurança (CSP, anti-iframe, nosniff, Referrer-Policy) | Baixa | Corrigido |
| 3 | Janela da primeira senha: até a senha ser criada, quem abrir o endereço primeiro pode criá-la | Baixa (só na instalação) | Documentado no README |

## 1. Limite de login por IP (corrigido)

`Auth::entrar` limitava 5 tentativas por IP em 15 minutos. Com IPv6, um único atacante tem milhões de endereços (um /64 inteiro), então o limite não valia nada contra ele.

**Correção** (`app/Auth.php`):
- IPv6 é agrupado pelo prefixo /64 (`Auth::chaveIp`).
- Teto global de 30 tentativas na janela, somando todos os IPs (`MAX_TENTATIVAS_GLOBAL`). Num ataque distribuído, logins novos esperam 15 minutos; aparelhos já logados continuam funcionando (sessão de 1 ano).
- IPv4 mapeado em IPv6 (`::ffff:a.b.c.d`, comum em servidores dual-stack) conta como o próprio IPv4.
- Tentativa recusada pelo limite não é contada: insistir não estende o bloqueio, que termina 15 minutos depois da última senha errada.
- Tentativas fora da janela são apagadas a cada login, então a tabela não cresce sem limite.

**Testes:** `tests/php/AuthTeste.php`: "IPv6 do mesmo /64 conta como um so IP", "chaveIp agrupa IPv6 por /64", "limite global", "chaveIp trata IPv4 mapeado", "tentativa recusada pelo limite nao conta", "tentativas fora da janela sao apagadas".

## 2. Cabeçalhos de segurança (corrigido)

- `public/index.html`: `Content-Security-Policy` em `<meta>` (capas de links em `http:` e `https:` continuam aparecendo), que permite scripts só do próprio site, sem `eval`, sem plugins e com `base-uri` travado, e `referrer` `same-origin`. A CSP limita o estrago de qualquer XSS futuro.
- `public/.htaccess`: `X-Frame-Options: DENY` e `frame-ancestors 'none'` contra clickjacking, `X-Content-Type-Options: nosniff` e `Referrer-Policy: same-origin`, em todas as respostas.
- `CACHE_VERSION` passou para `v15`.

**Testes:** `tests/js/seguranca.test.js`.

## 3. Primeira senha (documentado)

`POST /api/senha` só funciona enquanto não existe senha. Isso é proposital, mas o intervalo entre publicar e criar a senha deve ser curto. O README orienta criar a senha logo após publicar.

## O que foi verificado e está correto

- **SQL:** todas as consultas usam parâmetros. Nomes de tabela vêm de listas fixas (`Sync::ENTIDADES`).
- **Sincronização:** só aceita campos de uma lista branca, com tipos e tamanhos. `id`, `rev`, datas e `arquivo` são do servidor.
- **Sessão:** token de 32 bytes aleatórios. No banco fica só o sha256. Cookie `HttpOnly`, `SameSite=Strict` e `Secure` em HTTPS. "Sair de todos" existe.
- **CSRF:** métodos que não são GET exigem o cabeçalho `X-Estudos: 1`, e o cookie é `SameSite=Strict`.
- **Senha:** `password_hash`/`password_verify`, com mínimo de 8 caracteres.
- **Uploads:** tipo real verificado (`finfo` + `getimagesize`/`%PDF-`), limite de tamanho e nome gerado pelo servidor (id validado + extensão). O arquivo é salvo fora de `public/` e servido com `nosniff`.
- **SSRF (metadados de links):** só http/https, portas 80/443, sem usuário/senha. Recusa IP privado, reservado, loopback e IPv4 embutido em IPv6. O IP é fixado na conexão (`CURLOPT_RESOLVE`), cada redirecionamento é revalidado (no máximo 3), há limite de 512 KB e de 5 s, e o YouTube passa só pelo oEmbed.
- **XSS:** o DOM é montado com `textContent` (`ui/dom.js`). O único `innerHTML` (`marcacao.js`) escapa tudo antes de aplicar a marcação. `href` só aceita http(s). As cores passam por `corSegura`.
- **Segredos:** chaves da IA só em `app/config.php` (fora do site e do git) e enviadas por cabeçalho, nunca para o navegador. Erros internos respondem com mensagem genérica.
- **Scripts de servidor:** `cron.php` e `instalar.php` só rodam pela linha de comando. `app/.htaccess` nega tudo. A instalação pela web só funciona com banco vazio.
- **Telas:** o `import()` dinâmico usa uma lista fixa de telas.

## Exige ação na Hostinger

Reenviar `public.zip` (novo `.htaccess`, `index.html` e `sw.js` v15) e `app.zip` (novo `Auth.php`). O banco não muda.
