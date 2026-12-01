# App de estudos

App pessoal para estudar: matérias, assuntos, notas, prints (fotos de telas), um baú de links e revisão com cartões. Funciona como PWA: abre no navegador e pode ser instalado no computador e no iPhone.

Frontend em JavaScript puro (`public/`), backend em PHP 8 puro (`app/`), MySQL na Hostinger em produção. Sem Composer.

**Limitação:** os dados ficam no servidor (Hostinger) e também numa cópia em cada aparelho onde o app está instalado. Se um aparelho ficar sem internet, ele continua funcionando com a cópia dele; as mudanças sobem quando a conexão volta.

---

## Parte 1: colocar o app no ar (Hostinger)

Esta parte é para publicar o app pela primeira vez. Você precisa de: acesso ao hPanel da Hostinger, um domínio ou subdomínio já apontado para a hospedagem, e uma conta na Groq (passo 6).

**Antes de começar:** o app tem duas pastas. `public/` é o site (o que o navegador vê). `app/` é o servidor (PHP, senhas, dados). A pasta `app/` **precisa ficar fora de `public_html`**. Ela nunca deve ser acessível pelo navegador.

### Passo 1: criar o banco MySQL no hPanel

1. Entre no hPanel e abra **Bancos de dados → MySQL**.
2. Em **Criar novo banco de dados**, escolha um nome (ex.: `estudos`). A Hostinger acrescenta um prefixo na frente, por exemplo `u123456789_estudos`. **Anote o nome completo.**
3. Crie um **usuário** e uma **senha** para o banco. Escolha uma senha forte e anote.
4. Associe o usuário ao banco dando **todos os privilégios**.

Você vai precisar de: nome completo do banco, nome do usuário e senha. Host é `localhost`.

### Passo 2: gerar os pacotes (no seu computador)

No computador, dentro da pasta do projeto, rode:

```
node tools/empacotar.mjs
```

(Se preferir PowerShell: `tools/empacotar.ps1`.) Isso cria a pasta `dist/` com dois arquivos:

- `dist/public.zip`: o site (público).
- `dist/app.zip`: o servidor. **Não contém** `config.php` nem a pasta `dados/`, que ficam só no servidor.

### Passo 3: enviar o site (`public.zip`)

1. No hPanel, abra **Sites → Gerenciar** do seu domínio e depois **Gerenciador de Arquivos**.
2. Entre na pasta do endereço do app (ex.: `public_html/estudos`, ou a pasta raiz do subdomínio).
3. Clique em **Enviar** e escolha `public.zip`.
4. Clique com o botão direito em `public.zip` → **Extrair**. Apague o `.zip` depois.

Depois disso, a pasta do app deve ter `index.html`, `sw.js`, `css/`, `js/`, `icons/` e `api/`, além de `.htaccess`.

### Passo 4: enviar o servidor (`app.zip`) para fora de `public_html`

1. No Gerenciador de Arquivos, suba um nível até a pasta da sua conta (a que contém `public_html`).
2. Crie uma pasta chamada `app-estudos`. Ela deve ficar **ao lado** de `public_html`, não dentro.
3. Entre em `app-estudos`, crie a pasta `app`, entre nela e envie `app.zip`. Extraia dentro da pasta `app`.

Ao final, dentro de `app/` devem existir `bootstrap.php`, `Db.php`, `instalar.php`, `cron.php`, `schema.sql`, `config.example.php` e a pasta `Ia/`.

### Passo 5: dizer ao site onde está o servidor (`caminho.php`)

O site encontra a pasta `app/` por um arquivo chamado `caminho.php`. Como o site e o servidor ficam em lugares diferentes, **sempre crie esse arquivo**.

1. Descubra o caminho absoluto da pasta `app`. No Gerenciador de Arquivos, clique com o botão direito na pasta `app` e veja o caminho completo (ele começa com `/home/`). Se não aparecer, peça ao suporte da Hostinger. Ele fica parecido com `/home/u123456789/app-estudos/app`.
2. Entre na pasta `api/` do site (dentro da pasta do app, ex.: `public_html/estudos/api`).
3. Crie um arquivo chamado `caminho.php` com este conteúdo (troque pelo seu caminho, sem barra no final):

```php
<?php return '/home/u123456789/app-estudos/app';
```

Esse arquivo não é público: o site já bloqueia o acesso direto a ele.

### Passo 6: criar a conta na Groq e a chave

A transcrição das prints usa a Groq (serviço de IA com cota gratuita).

1. Acesse o site da Groq e crie sua conta.
2. Em **API Keys**, clique em criar nova chave e copie a chave.
3. **Não envie essa chave para ninguém nem para conversas.** Ela dá acesso à sua conta.

Você cola a chave no arquivo de configuração no próximo passo.

### Passo 7: criar o arquivo de configuração (`config.php`)

1. Entre em `app-estudos/app`, procure `config.example.php` e clique com o botão direito → **Copiar**. Depois **Renomear** a cópia para `config.php`.
2. Clique com o botão direito em `config.php` → **Editar**. Preencha:
   - `banco` → `nome`: o nome completo do banco (passo 1).
   - `banco` → `usuario`: o usuário do banco (passo 1).
   - `banco` → `senha`: a senha do banco (passo 1).
   - `GROQ_KEY`: cole a chave da Groq (passo 6). Você mesmo cola; não mande para ninguém.
3. Salve. Não mude os outros valores: já estão certos.

O `config.php` contém senhas. Ele fica só no servidor.

### Passo 8: criar as tabelas (instalação)

Escolha uma das duas formas:

- **Pelo navegador (mais simples):** abra o endereço do app seguido de `/api/instalar`. Se o app está na raiz do domínio, é `https://SEU-DOMINIO/api/instalar`. Se ele está numa subpasta (como `public_html/estudos`), é `https://SEU-DOMINIO/estudos/api/instalar`. Se aparecer `"instalado":true`, pronto.
- **Pelo terminal da Hostinger (se tiver a opção):** `php /home/u123456789/app-estudos/app/instalar.php`.

A instalação pelo navegador só funciona **uma vez**. Depois disso ela se trava e volta a dar erro de "já instalado". Isso é proposital. Rodar de novo não apaga nada. O navegador só cria um banco vazio: se ele responder "Instalação incompleta", o reparo e as migrações só rodam pelo terminal, com `php app/instalar.php`.

### Passo 9: ativar o SSL (cadeado)

1. No hPanel, abra **Segurança → SSL**.
2. Ative o certificado gratuito para o seu domínio e aguarde alguns minutos.
3. Abra `https://SEU-ENDERECO` e confira o cadeado. O site já redireciona `http://` para `https://` sozinho.

O app precisa de HTTPS para funcionar como aplicativo instalado.

### Passo 10: configurar o cron (transcrição das prints)

O cron roda a cada minuto e envia as prints para transcrição. Sem ele, as prints ficam pendentes.

1. No hPanel, abra **Avançado → Cron Jobs**.
2. Em **Agendar um cron job**, escolha o intervalo mais curto disponível (a cada minuto: `*` em todos os campos, ou "Todo minuto" na lista).
3. No campo de comando, coloque (troque o caminho pelo seu):

```
* * * * * php /home/u123456789/app-estudos/app/cron.php
```

4. Salve e confira que o cron aparece na lista.

Se a Hostinger não permitir intervalo de um minuto, use o menor que ela oferecer. As prints continuam sendo transcritas, só que com um pouco de atraso.

---

## Parte 2: instalar o app no aparelho

Abra o endereço `https://SEU-ENDERECO` e crie a senha do app na primeira tela. Ela é a senha para entrar. Guarde-a.

### No iPhone

1. Abra o endereço no **Safari** (não funciona pelo Chrome do iPhone).
2. Toque no botão **Compartilhar** (quadrado com seta para cima).
3. Role e toque em **Adicionar à Tela de Início**.
4. Confirme. O ícone do app aparece na tela inicial.

### No computador

1. Abra o endereço no **Chrome** ou no **Edge**.
2. No canto direito da barra de endereço, clique no ícone **Instalar** (uma tela com seta), ou abra o menu (`⋮`) → **Instalar app**.
3. Confirme. O app abre em uma janela própria e fica no menu Iniciar.

---

## Uso no dia a dia

- **Notas e prints:** o que você escreve e as prints que envia são guardados no servidor. Uma print colada no computador aparece no iPhone em até 3 minutos, ou quando você reabre o app.
- **Baú:** guarda links, vídeos, livros, dicas e também **fotos e PDFs** (botão *Anexar foto ou PDF*, arrastar para a tela ou colar uma imagem no campo; até 10 MB cada). A nota de cada item aparece no cartão. Em *✎ Categorias* você cria, renomeia, ordena e remove categorias próprias do Baú; o *Editar* de cada item move o item para uma categoria. Remover uma categoria não apaga os itens: eles ficam sem categoria. Os arquivos ficam em `app/dados/bau` (ou em `PASTA_BAU`, no `config.php`).
- **Busca:** as prints são lidas pela IA (pelo cron). Depois da transcrição, o texto delas também entra na busca.
- **Limite diário da IA:** a Groq tem cota gratuita. Ao atingir o limite, a transcrição e a geração de cards param até o dia seguinte. As notas continuam funcionando normalmente.

---

## Atualizar o app depois de publicar

Quando você mudar o código e quiser publicar:

1. Abra `public/sw.js` e **aumente `CACHE_VERSION`** (ex.: de `'v11'` para `'v12'`). É isso que faz os aparelhos baixarem a versão nova. Sem isso, eles continuam com a versão antiga.
2. Rode `node tools/empacotar.mjs` de novo.
3. Envie `public.zip` pelo Gerenciador de Arquivos, na pasta do site, e **extraia por cima** (substitui os arquivos).
4. Envie `app.zip` pela pasta `app-estudos/app` e **extraia por cima**. O `config.php` e a pasta `dados/` não estão no pacote, então não são substituídos.
5. Se a mudança incluir alteração no banco, rode `php /home/u123456789/app-estudos/app/instalar.php` no terminal da Hostinger. Ele aplica só o que falta e não apaga dados. Sem terminal, peça ajuda. **Faça isso logo depois de extrair o `app.zip`, antes de abrir o app:** se o código novo rodar com o banco antigo, a sincronização falha em todos os aparelhos até a migração ser aplicada. (A versão com categorias e arquivos no Baú muda o banco.)

Os `.htaccess` do site e do servidor não precisam mudar.

---

## Problemas comuns

- **"Configuração do servidor ausente"**: falta `config.php` na pasta `app`.
- **"Erro interno. Tente de novo."** ou tela de erro na API: normalmente `caminho.php` (pasta `api` do site) aponta para o lugar errado. Confira o caminho absoluto da pasta `app`.
- **Erro de banco**: confira nome completo, usuário e senha no `config.php` (lembre que o nome tem o prefixo da Hostinger).
- **Prints não são transcritas**: confira o cron (passo 10) e a `GROQ_KEY` no `config.php`.
- **O site continua antigo depois de publicar**: aumente `CACHE_VERSION` (acima) e feche e abra o app de novo.

---

## Desenvolvimento

**Pré-requisitos (Windows):**
- PHP 8.3 instalado com `winget install PHP.PHP.8.3`. Caminho usado neste projeto:
  `%LOCALAPPDATA%\Microsoft\WinGet\Packages\PHP.PHP.8.3_Microsoft.Winget.Source_8wekyb3d8bbwe\php.exe`
  (o `php.ini` foi criado a partir de `php.ini-development`, com `pdo_sqlite`, `pdo_mysql`, `gd`, `curl`, `fileinfo` e `mbstring` habilitados).
- Node 18 ou mais recente (para os testes JS e para `tools/empacotar.mjs`).
- Se `php` não estiver no PATH, defina `PHP_EXE` com o caminho completo do `php.exe` antes de rodar os testes.

**Configuração local:** copie `app/config.example.php` para `app/config.php` e preencha os valores. O `config.php` é ignorado pelo git e contém segredos. Para usar outro arquivo, defina `ESTUDOS_CONFIG`.

**Servidor local:**
```
php -S localhost:8080 -t public tools/serve.php
```
Requisições para `/api/*` vão para `public/api/index.php`; o restante é servido como estático.

**Banco local sem MySQL (só desenvolvimento):** no `app/config.php`, defina `'DB_DRIVER' => 'sqlite'` e `'DB_ARQUIVO' => <caminho do arquivo>`. O arquivo é criado e recebe o schema na primeira conexão. O MySQL continua sendo o padrão.

**Instalador (CLI):** `php app/instalar.php` cria o esquema num banco vazio, ou aplica só as migrações que faltam num banco existente. Pode rodar de novo sem risco.

**Metadados de links (Baú):** a checagem de endereços IPv6 (AAAA) usa `dns_get_record`, confiável no Linux (produção) mas que pode não devolver nada no Windows (desenvolvimento). Ali só os endereços IPv4 são verificados.

**Testes:**
- PowerShell: `tools/testar.ps1` (roda `node --test tests/js/` e `php tests/php/rodar.php`).
- Só PHP: `php tests/php/rodar.php`. Os arquivos `tests/php/*Teste.php` registram casos com `teste`, `igual`, `verdadeiro` e `lanca`, e o processo sai com código 1 se algo falhar.
- Só JS: `node --test tests/js/`.
