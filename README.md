<div align="center">

# estudo

**Um app de estudos para quem anota muito, tira print de tudo e precisa achar e revisar depois.**

Matérias e assuntos, notas com formatação simples, prints que viram texto pesquisável, um Baú para links, vídeos, livros, dicas e arquivos, busca única em tudo e revisão com cards gerados por IA e repetição espaçada. Funciona offline e se instala no celular e no computador como um app.

![PWA](https://img.shields.io/badge/PWA-instal%C3%A1vel-5a0fc8)
![JavaScript](https://img.shields.io/badge/JavaScript-puro%2C%20sem%20framework-f7df1e)
![PHP](https://img.shields.io/badge/PHP-8.3-777bb4)
![MySQL](https://img.shields.io/badge/MySQL%20%2F%20SQLite-banco-4479a1)
![Testes](https://img.shields.io/badge/testes-322%20passando-2ea44f)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)

![Tela inicial do app no computador](docs/prints/02-inicio-pc.png)

</div>

> Todas as imagens deste README foram tiradas do app real rodando com **dados de exemplo inventados**.

## Sumário

- [Por que este app existe](#por-que-este-app-existe)
- [O que o app faz](#o-que-o-app-faz)
  - [Entrar com senha](#1-entrar-com-senha)
  - [Tela inicial](#2-tela-inicial)
  - [Matérias](#3-matérias)
  - [Assuntos e notas](#4-assuntos-e-notas)
  - [Prints que viram texto](#5-prints-que-viram-texto)
  - [Baú](#6-baú-links-vídeos-livros-dicas-e-arquivos)
  - [Busca em tudo](#7-busca-em-tudo)
  - [Revisão com IA e repetição espaçada](#8-revisão-com-ia-e-repetição-espaçada)
  - [Sequência de estudos](#9-sequência-de-estudos)
  - [Funciona sem internet e sincroniza](#10-funciona-sem-internet-e-sincroniza-os-aparelhos)
  - [No celular](#11-no-celular)
  - [Conta e segurança no dia a dia](#12-conta-e-segurança-no-dia-a-dia)
- [Atalhos de teclado](#atalhos-de-teclado)
- [Instalar o app no aparelho](#instalar-o-app-no-aparelho)
- [Publicar na sua própria hospedagem](#publicar-na-sua-própria-hospedagem-hostinger)
- [Por dentro: arquitetura e decisões técnicas](#por-dentro-arquitetura-e-decisões-técnicas)
- [Desenvolvimento local](#desenvolvimento-local)
- [Problemas comuns](#problemas-comuns)
- [Licença e contato](#licença-e-contato)

---

## Por que este app existe

Quem estuda programação, idiomas ou vendas pelo celular e pelo computador costuma ter dois problemas:

1. **Não acha mais o que anotou.** As anotações ficam num app, as prints na galeria, os links no WhatsApp e os vídeos em "assistir mais tarde".
2. **Não revisa.** Estuda, entende e, duas semanas depois, esqueceu.

O **estudo** junta tudo num lugar só e resolve as duas coisas:

- **Para achar:** tudo fica organizado em matérias e assuntos. A IA **lê o texto dentro das prints**, e uma busca única procura em notas, prints, Baú e assuntos ao mesmo tempo.
- **Para lembrar:** a IA transforma suas notas e prints em **flashcards e questões**, e o app agenda cada card para voltar no momento certo (repetição espaçada).

É um app de **um usuário só**: você instala na sua hospedagem, cria sua senha e seus dados ficam com você.

---

## O que o app faz

### 1. Entrar com senha

![Tela de criar senha](docs/prints/01-login.png)

- Na **primeira vez** que você abre o app, ele pede para **criar a senha** (mínimo de 8 caracteres, digitada duas vezes).
- Depois disso, a mesma tela vira **Entrar**. A sessão dura **1 ano** em cada aparelho, então você quase nunca precisa digitar a senha de novo.
- Depois de 5 senhas erradas, novas tentativas ficam bloqueadas até passarem **15 minutos** da última senha errada, o que impede alguém de ficar chutando senhas.

### 2. Tela inicial

![Tela inicial no computador](docs/prints/02-inicio-pc.png)

A tela inicial responde três perguntas: **o que revisar hoje, como está meu ritmo e onde parei.**

- **Saudação pelo horário** ("Bom dia", "Boa tarde"…) com a data de hoje e uma sugestão do que fazer.
- **Cards para revisar:** quantos cards vencem hoje, quantos são de cada matéria e o botão **Começar revisão**. O monte de cartas ao lado mostra a pergunta do próximo card.
- **Sequência de estudos:** quantos dias seguidos você estudou, seu recorde e quanto falta para batê-lo. Os quadradinhos mostram a semana atual: cheios nos dias estudados e tracejado no dia de hoje.
- **Suas matérias:** um cartão por matéria, com a cor dela, o número de assuntos e de prints, uma barra de progresso (a porcentagem de cards da matéria que estão em dia) e o último assunto mexido.
- **Guardado recentemente no Baú:** os três últimos itens que você salvou, com o atalho **Abrir Baú**.
- Na **lateral**: Início, Revisar hoje (com o número de cards pendentes), Baú, a lista de matérias, o menu **Conta** e o botão **Buscar em tudo** (`Ctrl+K`).

### 3. Matérias

![Tela de uma matéria](docs/prints/03-materia-pc.png)

Cada matéria (por exemplo **Programação**, **Inglês** e **Prospecção**) reúne os seus assuntos.

- **Renomear:** toque no nome. A mudança é salva quando você sai do campo.
- **Cor:** escolha a cor da matéria. Ela aparece na lateral, nos cartões e nas etiquetas.
- **Novo assunto**, **Gerar revisão** (cria cards com IA a partir de **todos** os assuntos da matéria) e **Apagar matéria** (só quando ela não tem assuntos, para você não perder nada sem querer).
- Cada assunto aparece como um bloco com o título, as **etiquetas** (clique numa para buscar tudo com ela), as **duas primeiras notas** já formatadas, um link "+ N notas" e a **pilha de prints** com o contador.
- Os assuntos mexidos por último aparecem primeiro.

### 4. Assuntos e notas

![Tela de um assunto](docs/prints/04-assunto-pc.png)

O assunto é onde você estuda de verdade. Ele junta **notas, prints e etiquetas**.

**Notas**
- **Nova nota** cria uma nota em branco já pronta para escrever. O app **salva sozinho** enquanto você digita, sem botão de salvar.
- Formatação simples, que aparece pronta assim que você sai do campo:
  - `**texto**` vira **negrito**
  - `` `código` `` vira `código`
  - uma linha começando com `- ` vira item de lista
  - endereços `https://…` viram links clicáveis, que abrem em outra aba
- **Reordenar:** use as setas ↑ ↓ de cada nota ou arraste a nota para outra posição.
- **Apagar nota:** o botão **Apagar** de cada nota remove só aquela nota, sem mexer no assunto. Nota com texto pede confirmação; nota vazia some direto.

**Etiquetas**
- Adicione etiquetas como `#javascript` ou `#gramática`. O app sugere as que você já usou em outros assuntos.
- Clicar numa etiqueta abre a busca filtrando por ela. O `×` remove a etiqueta do assunto.

**Anexos (PDF)**
- **Anexar PDF** guarda um material de estudo mais aprofundado dentro do assunto, até **10 MB** por arquivo. Cada assunto tem os seus anexos: para usar o mesmo PDF em outro assunto, anexe-o lá também.
- **Abrir** mostra o PDF em outra aba; **Apagar** remove o anexo (com confirmação) e também o arquivo do servidor.
- O envio é direto: precisa de internet na hora de anexar. O servidor confere se o arquivo é mesmo um PDF antes de aceitar. Os anexos não aparecem no Baú.

**Gerar revisão** cria cards com IA só deste assunto (veja a [seção 8](#8-revisão-com-ia-e-repetição-espaçada)).

### 5. Prints que viram texto

| Prints espalhadas | Visualizador em tela cheia |
|---|---|
| ![Prints espalhadas](docs/prints/05-prints-pilha.png) | ![Visualizador de prints](docs/prints/06-visualizador.png) |

Print é o jeito mais rápido de guardar algo, e também o mais fácil de perder. Aqui elas ficam no assunto certo e **viram texto pesquisável**.

- **Três jeitos de adicionar:** `Ctrl+V` com a print copiada, **arrastar** a imagem para a tela ou o botão **Adicionar imagens** (vários arquivos de uma vez).
- O app **reduz a imagem** antes de enviar (lado maior de até 1600 px), para economizar internet e espaço sem perder a leitura.
- Sem internet, a print aparece na hora com a marca **"enviando"** e sobe sozinha quando a conexão voltar.
- Ao abrir o assunto, **todas as prints aparecem espalhadas**, e um clique numa delas abre o **visualizador em tela cheia**. Na tela da matéria elas ficam empilhadas: um clique na pilha abre uma prévia no mesmo visualizador, sem entrar no assunto (e sem o botão de apagar):
  - passe de uma para outra com as setas ‹ ›, com as setas do teclado ou arrastando o dedo;
  - embaixo aparece o **texto que a IA leu na imagem**;
  - **Apagar print** remove a imagem, com confirmação;
  - `Esc` ou **Fechar** volta para a tela de onde você veio.
- **Leitura pela IA:** a cada minuto, uma tarefa no servidor envia as prints novas para a IA, que transcreve todo o texto visível, mantendo o código exatamente como está. Esse texto entra na busca. Se a leitura falhar, o app tenta de novo até 3 vezes.

### 6. Baú: links, vídeos, livros, dicas e arquivos

![Baú no computador](docs/prints/07-bau-pc.png)

O Baú guarda **tudo o que você achou por aí e não quer perder**.

**Guardar é um campo só.** Cole ou escreva e aperte **Guardar**. O app descobre o tipo sozinho:
- link do **YouTube** vira **Vídeo para depois**;
- outro endereço vira **Link**;
- texto sem link vira **Dica**.

Se preferir escolher, use os botões **Tipo: Link · Vídeo · Livro · Dica**.

**O servidor busca título e capa.** Para links e vídeos, o app pede ao servidor o título da página e a imagem de capa. Para o YouTube, usa o serviço oficial de incorporação. Você não precisa digitar nada.

**Cada tipo tem um cartão próprio:**
- **Vídeo:** capa com botão de play, duração, canal e o estado **para ver** ou **visto**;
- **Livro:** capa colorida com o título, autor e o estado **quero ler**, **lendo** (com a página atual) ou **lido**;
- **Link:** título, ícone e domínio do site;
- **Dica:** um post-it amarelo com o texto;
- **Arquivo:** foto com miniatura ou PDF, com o tamanho.

Cada item pode ter uma **nota curta** (aparece no cartão), uma **matéria ligada** (aparece como etiqueta colorida) e uma **categoria**. O botão **Editar** muda tudo isso.

| Categorias próprias | Filtro de arquivos (fotos e PDFs) |
|---|---|
| ![Editor de categorias](docs/prints/08-bau-categorias.png) | ![Filtro de arquivos](docs/prints/09-bau-arquivos.png) |

- **Dois filtros juntos:** por tipo (Tudo, Links, Vídeos, Livros, Dicas, Arquivos) e por categoria, **cada um com a contagem** de itens.
- **✎ Categorias:** crie categorias próprias (como Carreira, Front-end, Leituras), renomeie, mude a ordem e remova. Remover uma categoria **não apaga os itens**: eles só ficam "Sem categoria".
- **Anexar foto ou PDF:** pelo botão 📎, arrastando o arquivo para a tela ou colando uma imagem, até **10 MB** cada. Sem internet, o arquivo entra numa fila e sobe depois. O servidor confere se o arquivo é mesmo uma imagem ou um PDF antes de aceitar.
- A grade se organiza em colunas, como um mural.

### 7. Busca em tudo

![Busca](docs/prints/10-busca.png)

A busca é o coração do app, porque **achar o que você estudou** é o problema número um.

- Abra com **`Ctrl+K`** (ou `⌘K` no Mac) de qualquer tela, pelo botão **Buscar em tudo** na lateral ou pelo **botão central** da barra no celular.
- Procura ao mesmo tempo em **Notas**, **Texto dentro das prints**, **Baú** e **Assuntos** (título e etiquetas), com os resultados agrupados nessa ordem e o termo **destacado** em amarelo.
- **Ignora acentos e maiúsculas:** `objecao` acha "Objeções". Também iguala plural e singular terminados em -ões/-ão.
- Com várias palavras, mostra só o que tem **todas** elas. O título pesa mais que o texto na ordem dos resultados.
- Navegue com **↑ ↓**, abra com **Enter** e feche com **Esc**. Abrir um resultado leva direto ao assunto, à print ou ao item do Baú.
- A busca roda **no próprio aparelho**, sobre a cópia local, por isso é instantânea e funciona sem internet.

### 8. Revisão com IA e repetição espaçada

| Frente do card | Resposta e agendamento |
|---|---|
| ![Frente do flashcard](docs/prints/11-revisao-frente.png) | ![Verso do flashcard](docs/prints/12-revisao-verso.png) |

| Questão de múltipla escolha | Questão respondida |
|---|---|
| ![Questão](docs/prints/12b-revisao-questao.png) | ![Questão respondida](docs/prints/12c-revisao-questao-respondida.png) |

**Gerar os cards**
- No assunto ou na matéria, **Gerar revisão** envia para a IA o texto das notas e das prints já lidas.
- A IA devolve **cerca de 70% flashcards e 30% questões de múltipla escolha** (4 alternativas, com explicação).
- Em **Inglês**, cards de vocabulário vêm com a frente em inglês e o verso em português.
- O app manda para a IA a lista dos cards que já existem, para ela **não repetir** perguntas.
- Cada card guarda **de onde veio** ("Card criado pela IA a partir de…").

**Revisar**
- **Revisar hoje** mostra a fila dos cards que vencem hoje, com a barra "4 de 12" e o número de acertos.
- **Flashcard:** toque na carta ou aperte **Espaço** para virar, com animação 3D.
- **Questão:** escolha uma alternativa. O app mostra a certa em verde e a errada em vermelho.
- Responda com **Errei**, **Difícil** ou **Acertei** (ou as teclas **1**, **2** e **3**). Cada botão mostra **quando o card volta**: "volta amanhã", "em 3 dias", "em 1 semana"…
- O menu **⋯** da carta permite **editar** o texto ou **apagar** o card.
- No fim aparece o resumo: **"Revisão concluída. Você acertou 6 de 6."**

![Resumo da revisão](docs/prints/13-revisao-resumo.png)

**Como o agendamento funciona (repetição espaçada)**

| Resposta | Card novo | Card que já foi revisado |
|---|---|---|
| **Errei** | volta amanhã e recomeça | volta amanhã e recomeça |
| **Difícil** | volta em 3 dias | intervalo × 1,2 (pelo menos +1 dia) |
| **Acertei** | volta em 7 dias | intervalo × 2,5 |

Quanto mais você acerta, mais o card demora a voltar. O que você erra volta logo.

**Cota gratuita da IA:** o app usa a Groq e, opcionalmente, o Google Gemini como reserva, as duas em planos gratuitos. Ele conta os pedidos do dia e os tokens por minuto. Ao chegar no limite, avisa ("A IA atingiu o limite de hoje") em vez de gastar além da conta. As notas e a revisão continuam funcionando normalmente.

### 9. Sequência de estudos

Conta como **dia estudado** o dia em que você cria um assunto, escreve uma nota, adiciona uma print, guarda algo no Baú ou faz uma revisão. A tela inicial mostra:
- a **sequência atual**, que continua valendo se você estudou hoje ou ontem;
- o **recorde** e quantos dias faltam para batê-lo;
- a **semana** em quadradinhos, com o dia de hoje tracejado.

### 10. Funciona sem internet e sincroniza os aparelhos

- O app guarda uma **cópia completa** dos seus dados em cada aparelho. **Sem internet, tudo funciona**: ler, buscar, revisar, escrever notas, adicionar prints e guardar itens no Baú.
- O que você muda entra numa **fila** e sobe sozinho quando der: ao abrir o app, ao voltar para ele, quando a internet volta e a cada 3 minutos com o app aberto.
- Uma print colada no computador aparece no celular em **até 3 minutos**, ou na hora, se você reabrir o app.
- **Nada se perde em conflito.** Se a mesma nota foi editada em dois aparelhos sem internet, a versão que chegar depois vira uma **nota nova** marcada "Conflito:", logo abaixo da original, para você decidir o que manter. Editar uma nota que foi apagada em outro aparelho traz a nota de volta.
- O próprio app (telas, estilos, ícones) fica guardado no aparelho e abre mesmo totalmente offline.

### 11. No celular

| Início | Matéria | Assunto | Baú | Revisão |
|---|---|---|---|---|
| ![Início no celular](docs/prints/14-inicio-celular.png) | ![Matéria no celular](docs/prints/15-materia-celular.png) | ![Assunto no celular](docs/prints/15b-assunto-celular.png) | ![Baú no celular](docs/prints/16-bau-celular.png) | ![Revisão no celular](docs/prints/17-revisao-celular.png) |

- No celular, a lateral vira uma **barra inferior**: Início, Matérias, **Busca** (botão central em destaque), Baú e Revisar.
- Foi feito pensando no **iPhone**: instalado pela "Tela de Início", abre em tela cheia, sem a barra do Safari.
- Na revisão, basta **tocar** na carta para virar.

### 12. Conta e segurança no dia a dia

- **Conta → Sair:** sai deste aparelho e apaga a cópia local dele. Se houver mudanças que ainda não subiram, o app **avisa antes**.
- **Conta → Sair de todos os aparelhos:** encerra a sessão em todos os lugares, útil se você perdeu o celular.
- Os seus dados ficam **na sua hospedagem**. As chaves da IA ficam só no servidor e nunca chegam ao navegador.

---

## Atalhos de teclado

| Onde | Tecla | O que faz |
|---|---|---|
| Qualquer tela | `Ctrl+K` / `⌘K` | Abre a busca |
| Busca | `↑` `↓` · `Enter` · `Esc` | Navega, abre o resultado e fecha |
| Assunto | `Ctrl+V` | Cola uma print |
| Visualizador | `←` `→` · `Esc` | Passa as prints e fecha |
| Revisão | `Espaço` | Vira o flashcard |
| Revisão | `1` `2` `3` | Errei, Difícil, Acertei |

---

## Instalar o app no aparelho

Abra o endereço do app (`https://SEU-ENDERECO`) e **crie a senha** na primeira tela. É com ela que você entra depois. Guarde-a bem.

### No iPhone

1. Abra o endereço no **Safari** (pelo Chrome do iPhone não funciona).
2. Toque no botão **Compartilhar** (quadrado com seta para cima).
3. Role e toque em **Adicionar à Tela de Início**.
4. Confirme. O ícone do app aparece na tela inicial.

### No Android

1. Abra o endereço no **Chrome**.
2. Toque no menu (`⋮`) → **Instalar app** (ou **Adicionar à tela inicial**).

### No computador

1. Abra o endereço no **Chrome** ou no **Edge**.
2. Clique no ícone **Instalar** no canto direito da barra de endereço (uma tela com uma seta), ou abra o menu (`⋮`) → **Instalar app**.
3. Confirme. O app abre numa janela própria e aparece no menu Iniciar.

---

## Publicar na sua própria hospedagem (Hostinger)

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

**Opcional:** para ter uma IA reserva, crie também uma chave do Google Gemini (Google AI Studio) e preencha `GEMINI_KEY` e `GEMINI_MODELO` no `config.php`. Sem ela, o app usa só a Groq. Atenção: no plano gratuito, o Google pode usar o conteúdo enviado para melhorar os produtos dele.

### Passo 7: criar o arquivo de configuração (`config.php`)

1. Entre em `app-estudos/app`, procure `config.example.php` e clique com o botão direito → **Copiar**. Depois **Renomear** a cópia para `config.php`.
2. Clique com o botão direito em `config.php` → **Editar**. Preencha:
   - `banco` → `nome`: o nome completo do banco (passo 1).
   - `banco` → `usuario`: o usuário do banco (passo 1).
   - `banco` → `senha`: a senha do banco (passo 1).
   - `GROQ_KEY`: cole a chave da Groq (passo 6). Você mesmo cola; não mande para ninguém.
   - `SETUP_TOKEN`: invente um texto longo e aleatório (é como uma senha de instalação). Sem ele, qualquer pessoa que abrir o endereço antes de você consegue criar a senha do app. Na tela "Crie sua senha", o app pede esse código.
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

### Passo 11: criar a sua senha logo em seguida

Assim que terminar, abra `https://SEU-ENDERECO` e **crie a senha do app imediatamente**. Enquanto ninguém criou a senha, a primeira pessoa que abrir o endereço poderia criá-la. Depois de criada, ela não pode ser trocada pela tela de criação.

### Atualizar o app depois de publicar

Quando você mudar o código e quiser publicar:

1. Abra `public/sw.js` e **aumente `CACHE_VERSION`** (ex.: de `'v16'` para `'v17'`). É isso que faz os aparelhos baixarem a versão nova. Sem isso, eles continuam com a versão antiga.
2. Rode `node tools/empacotar.mjs` de novo.
3. Envie `public.zip` pelo Gerenciador de Arquivos, na pasta do site, e **extraia por cima** (substitui os arquivos).
4. Envie `app.zip` pela pasta `app-estudos/app` e **extraia por cima**. O `config.php` e a pasta `dados/` não estão no pacote, então não são substituídos.
5. Alterações no banco são aplicadas sozinhas: na primeira vez que o app (já instalado) chama o servidor depois da atualização, ele aplica só o que falta, sem apagar dados, e grava a marca `app/dados/esquema-<código>.ok`. Não precisa de terminal. Se quiser aplicar na mão, `php /home/u123456789/app-estudos/app/instalar.php` faz o mesmo.

Os `.htaccess` do site e do servidor não precisam mudar.

---

## Por dentro: arquitetura e decisões técnicas

### Visão geral

```mermaid
flowchart LR
    subgraph Aparelho["Aparelho (celular ou computador)"]
        UI["Telas em JS puro<br/>(módulos ES)"]
        IDB[("IndexedDB<br/>cópia local + fila")]
        SW["Service Worker<br/>app offline"]
        UI <--> IDB
        SW -.-> UI
    end
    subgraph Servidor["Hospedagem compartilhada (PHP 8)"]
        API["API PHP<br/>/api/*"]
        DB[("MySQL")]
        ARQ[["Arquivos<br/>(fora do site)"]]
        CRON["cron.php<br/>a cada minuto"]
    end
    IA1["Groq<br/>(IA principal)"]
    IA2["Gemini<br/>(reserva opcional)"]

    IDB <-->|"sync por rev<br/>(enviar / puxar)"| API
    UI -->|"upload de prints<br/>e arquivos"| API
    API <--> DB
    API <--> ARQ
    CRON -->|"transcrever prints"| IA1
    API -->|"gerar cards"| IA1
    IA1 -.->|"falhou / esgotou"| IA2
    CRON <--> DB
```

| Camada | Tecnologia | Por quê |
|---|---|---|
| Frontend | HTML, CSS e **JavaScript puro** (módulos ES), sem framework e sem build | Carrega rápido no celular, não depende de bundler e roda em qualquer hospedagem estática |
| Offline | **Service Worker** + **IndexedDB** | O app abre sem internet e cada aparelho tem a cópia completa dos dados |
| Backend | **PHP 8 puro**, sem Composer | A hospedagem compartilhada (Hostinger) roda PHP e MySQL, mas não Node |
| Banco | **MySQL** em produção, **SQLite** no desenvolvimento e nos testes | Mesmo `schema.sql` nos dois; os testes rodam sem servidor de banco |
| IA | **Groq** (principal) e **Google Gemini** (reserva), ambos gratuitos | Custo zero, com reserva automática quando um provedor falha ou esgota |

### Decisões que valem destacar

**Offline-first com sincronização própria por revisão (`rev`)**
- Cada linha tem um `rev` global e crescente, gerado pelo servidor. O aparelho pede "tudo depois do rev X" (`GET /api/sync?desde=X`) e envia a fila em lotes de 50 (`POST /api/sync`).
- Edições seguidas no mesmo item viram **um item só na fila** (`fundirFila`), mantendo a versão de origem, que é a referência para detectar conflitos.
- **Conflito em nota não perde texto:** se o servidor tem uma versão mais nova que a de origem da edição, a edição vira uma nota "Conflito:" ao lado da original. O id dessa nota é um hash determinístico, então um reenvio da mesma edição não cria duplicata.
- Cada item da sincronização é gravado num `SAVEPOINT` próprio: um item inválido é recusado sem desfazer os outros.
- Uploads de prints e arquivos têm **fila própria no IndexedDB**. Uma falha de upload não trava o resto da sincronização, e erros definitivos (400, 413, 415) tiram o item da fila.

**IA com orçamento e reserva**
- `Ia\Roteador` tenta a Groq primeiro e cai para o Gemini se ela falhar ou esgotar, desde que ainda haja tempo para isso.
- `Ia\Orcamento` controla os **tokens por minuto**, e um contador diário respeita o **limite de pedidos por dia**. Os dois são configuráveis em `config.php`.
- A transcrição das prints roda no **cron**, nunca durante uma requisição do usuário. Ela respeita o tempo restante do minuto e tenta cada print até 3 vezes.
- A geração de cards usa **só texto já transcrito**, limitado a um orçamento de bytes, e manda a lista de cards existentes para evitar repetição.

**Migrações automáticas sem terminal**
- Na hospedagem compartilhada nem sempre há terminal. Por isso, depois de publicar uma versão nova, **a primeira chamada à API aplica só as migrações que faltam**, sem apagar dados, e grava uma marca para não repetir o trabalho.

**Funciona em qualquer pasta**
- O app não supõe estar na raiz do domínio. Os caminhos são relativos, e a API descobre a própria base pela URL, então funciona em `dominio.com` ou em `dominio.com/estudos`.

### Segurança

O projeto passou por uma revisão de segurança antes de ser publicado ([relatório completo](docs/superpowers/specs/2026-12-01-revisao-seguranca.md)). Principais proteções:

| Área | Como está protegido |
|---|---|
| **Senha** | `password_hash` / `password_verify` (bcrypt), com mínimo de 8 caracteres |
| **Força bruta** | 5 tentativas por IP (IPv6 agrupado por /64) e teto global de 30 em 15 minutos. Tentativas recusadas pelo limite não contam, então o bloqueio termina 15 minutos depois da última senha errada |
| **Sessão** | Token aleatório de 32 bytes; no banco fica só o SHA-256 dele. Cookie `HttpOnly`, `SameSite=Strict` e `Secure` em HTTPS. Opção "sair de todos os aparelhos" |
| **CSRF** | Cookie `SameSite=Strict` e cabeçalho obrigatório `X-Estudos: 1` em todo método que não é GET |
| **XSS** | Todo texto entra no DOM por `textContent`. A formatação das notas escapa tudo antes de aplicar a marcação. Links só aceitam `http(s)`. **Content-Security-Policy** permite scripts só do próprio site |
| **SQL injection** | Consultas sempre parametrizadas. Nomes de tabela e campos aceitos vêm de listas fixas |
| **Uploads** | Tipo real verificado pelo conteúdo (`finfo`, leitura da imagem, assinatura `%PDF-`), limite de tamanho e nome gerado pelo servidor. Os arquivos ficam **fora da pasta pública** e são entregues só com sessão, com `nosniff` |
| **SSRF** (busca de título e capa de links) | Só `http(s)` nas portas 80 e 443. IPs privados, reservados e de loopback são recusados, inclusive IPv4 embutido em IPv6. O IP verificado é fixado na conexão, contra troca de DNS. Cada redirecionamento é verificado de novo (no máximo 3), com limite de 512 KB e 5 segundos |
| **Segredos** | Chaves da IA e senha do banco só em `app/config.php`, fora do site e fora do git. Erros internos respondem com mensagem genérica |
| **Servidor** | A pasta `app/` fica fora de `public_html` e tem um `.htaccess` que nega tudo. `cron.php` e `instalar.php` só rodam pela linha de comando. Cabeçalhos `X-Frame-Options: DENY`, `nosniff` e `Referrer-Policy` |

### Testes

- **144 testes de JavaScript** (`node --test`): agendamento da revisão, busca, sincronização e fila offline, formatação das notas, detecção de tipo no Baú, sequência de dias, lista de arquivos guardados para uso offline, cabeçalhos de segurança e regras de layout do celular.
- **178 testes de PHP** (executor próprio, sem dependências): autenticação e limite de tentativas, sincronização e conflitos, uploads, proteção contra SSRF, instalador e migrações, roteador de IA, orçamento e transcrição.
- Os testes de PHP usam SQLite em memória e clientes de IA falsos, então rodam em segundos e sem internet.

```bash
npm test               # testes de JavaScript
npm run test:php       # testes de PHP
```

### Processo de desenvolvimento

O projeto foi construído com especificação antes do código e testes antes da implementação. Os documentos estão versionados em [`docs/superpowers/`](docs/superpowers/):

- **specs/**: o design de cada parte (intenção, objetivos, o que não fazer, abordagens consideradas e decisões);
- **plans/**: o plano de implementação, tarefa por tarefa, com os testes de cada uma.

### Estrutura de pastas

```
app/                 servidor (PHP) — fica FORA da pasta pública
  Auth.php           senha, sessões e limite de tentativas
  Sync.php           sincronização por rev e conflitos
  Prints.php         upload e entrega das prints
  Anexos.php         upload e entrega dos PDFs anexados aos assuntos
  BauArquivos.php    fotos e PDFs do Baú
  Links.php          título e capa de links (com proteção contra SSRF)
  Instalador.php     instalação e migrações automáticas
  Ia/                Groq, Gemini, roteador, orçamento, transcrição e geração de cards
  cron.php           transcrição das prints (linha de comando)
  schema.sql         esquema do banco
public/              site (o que o navegador vê)
  index.html, sw.js, manifest.webmanifest
  api/index.php      rotas HTTP da API
  js/telas/          uma tela por arquivo
  js/logica/         regras sem DOM (testáveis)
  js/dados/          IndexedDB, API e sincronização
  js/ui/             componentes (pilha, visualizador, avisos)
tests/js, tests/php  testes
tools/               empacotar para publicar, servidor local e ícones
docs/                prints deste README, specs e planos
```

---

## Desenvolvimento local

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

---

## Problemas comuns

- **"Configuração do servidor ausente"**: falta `config.php` na pasta `app`.
- **"Erro interno. Tente de novo."** ou tela de erro na API: normalmente `caminho.php` (pasta `api` do site) aponta para o lugar errado. Confira o caminho absoluto da pasta `app`.
- **Erro de banco**: confira nome completo, usuário e senha no `config.php` (lembre que o nome tem o prefixo da Hostinger).
- **Prints não são transcritas**: confira o cron (passo 10) e a `GROQ_KEY` no `config.php`.
- **O site continua antigo depois de publicar**: aumente `CACHE_VERSION` (acima) e feche e abra o app de novo.

---

## Licença e contato

Distribuído sob a licença **MIT**. Veja o arquivo [LICENSE](LICENSE). Você pode usar, copiar e modificar livremente, mantendo o aviso de copyright.

Feito por **Gustavo Galvão**. Se quiser conversar sobre o projeto ou sobre oportunidades:

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Gustavo%20Galv%C3%A3o-0a66c2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/gustavogalvaop/)
