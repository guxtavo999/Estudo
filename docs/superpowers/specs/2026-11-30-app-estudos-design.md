# App de Estudos — Design

Data: 2026-11-30
Protótipo visual aprovado: `mockups/telas.html` (+ `estilo.css`, `telas.js`), prints em `mockups/prints/`.

## 1. Intenção

App de estudos pessoal, com cara de site e instalável, para o Gustavo usar **no celular (iPhone) e no computador**, com os dados **sincronizados** entre os dois.

Ele estuda **programação, prospecção (vendas) e inglês**. Faz muitas anotações e tira muitas prints enquanto estuda. Hoje tem dois problemas:

1. **Se perde na hora de encontrar** o que anotou ou printou. Essa é a dor principal.
2. **Tem dificuldade de revisar** o que já estudou.

Ele também quer um lugar para guardar o que acha pela internet: links, dicas, livros para ler e vídeos para ver depois. É a **única exigência inegociável**.

O app deve ser **cheio de interações e detalhes bonitos**, para estudar não ficar monótono. As interações precisam servir ao estudo: efeito que atrapalha ou deixa lento é falha.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Organizar tudo em **Matérias → Assuntos**. Cada assunto junta notas e prints.
- Mostrar as prints de um assunto como **pilha** que se espalha ao clicar, com visualização em tela cheia.
- Ter um **Baú** para links, vídeos, livros e dicas, opcionalmente ligados a uma matéria.
- Ter uma **busca única** em notas, títulos, etiquetas, Baú e **texto dentro das prints**.
- **Revisão com IA:** gerar flashcards e questões a partir das notas e prints de um assunto, com repetição espaçada.
- **Sincronizar** celular e computador e **funcionar sem internet** para consulta.

**Não-objetivos (agora)**
- Vários usuários, compartilhamento ou colaboração.
- App nas lojas (App Store/Play). Fica como site instalável (PWA).
- Editor de texto rico completo. As notas são texto com marcação simples.
- Edição de imagem (recortar ou desenhar nas prints).
- Importar anotações/prints antigas — o usuário começa do zero (confirmado).

**Anti-objetivos (seria fracasso mesmo funcionando)**
- Perder anotações ou prints: na sincronização, em conflito ou ao trocar de aparelho.
- Expor a chave da IA ou deixar as notas acessíveis sem senha.
- Ficar lento no celular por causa dos efeitos.
- Custar dinheiro: a IA tem que ser gratuita.

## 3. Restrições

- **Hospedagem:** Hostinger, plano **Unlimited Web Hosting**, que é compartilhado. Tem PHP e MySQL e **não roda Node.js**. Já é do usuário.
- **IA gratuita.** Escolhida: **Groq**, modelo `qwen/qwen3.8-27b`, que aceita texto e até 3 imagens por pedido. Os limites de referência são ~30 pedidos/min, ~1.000/dia e 8K tokens/min. Não foi confirmado se esses números valem para o plano gratuito, então é preciso testar com a chave real. **Reserva: Google Gemini Flash-Lite** no nível gratuito. Ponto contra: no plano gratuito o Google usa o conteúdo para melhorar os produtos dele.
- A chave da IA **nunca vai para o navegador**. Fica num arquivo de configuração no servidor, fora da pasta pública.
- **Usuário único**, com login por senha definida na primeira abertura.
- O iPhone é o celular principal, então o app precisa funcionar bem como "Adicionar à Tela de Início" no Safari.
- Endereço: subdomínio ou pasta de um domínio dele na Hostinger. **Ainda não informado.** O app não pode depender do caminho e precisa funcionar tanto na raiz quanto numa subpasta.

## 4. Abordagens consideradas

| | Abordagem | Prós | Contras |
|---|---|---|---|
| **A (escolhida)** | **PWA em HTML/CSS/JS puro + API em PHP + MySQL na própria Hostinger** | Usa a hospedagem que ele já paga. Sem conta extra. Chave da IA protegida no PHP. Mesmo esquema do `app-pessoal` (JS puro, módulos, service worker), que ele já conhece. | Sincronização e login precisam ser feitos à mão. |
| B | PWA + Supabase/Firebase (banco e arquivos prontos) | Login e sincronização prontos. | Mais uma conta e serviço. Armazenamento gratuito limitado (~1 GB), apertado com muitas prints. A chave da IA continuaria precisando de um servidor. Ignora a hospedagem que ele já tem. |
| C | App Node/Next.js | Ecossistema moderno. | O plano compartilhado da Hostinger não roda Node. Exigiria outra hospedagem. |

A escolha foi decisão minha: o usuário delegou o "como". O critério é aproveitar a hospedagem existente e manter o esquema do app anterior.

## 5. O que o usuário decidiu

- Estrutura por matérias e assuntos, com notas e prints agrupadas.
- Prints "escondidas" numa pilha que abre ao clicar.
- Baú para links, dicas, livros e vídeos.
- A dor principal é encontrar, então a busca é central.
- Revisão com flashcards e questões gerados por IA, que precisa ser gratuita.
- Sincronização entre celular e computador.
- Hospedagem na Hostinger.
- **Visual aprovado** conforme o protótipo. Ele disse "gostei" sem pedir mudanças.

## 6. Design do produto

### 6.1 Telas (seguir o protótipo)
1. **Início**: saudação; bloco "N cards para revisar" com botão *Começar revisão* e contagem por matéria; **sequência de dias estudados** (semana atual + recorde); cartões das matérias (nº de assuntos, nº de prints, barra de progresso = % de cards da matéria "em dia", último assunto mexido); "Guardado recentemente no Baú" (3 itens).
2. **Matéria**: título com a cor da matéria, botões *Novo assunto* e *Gerar revisão* (da matéria toda). Lista de **assuntos** (mais recente primeiro), cada um com título, etiquetas, 2 primeiras notas, "+ N notas" e a **pilha de prints**.
3. **Assunto** (aberto): todas as notas (adicionar/editar/apagar/reordenar), todas as prints em leque/grade, **visualizador em tela cheia** (passar com setas/arrastar, ver texto extraído, apagar), botão *Gerar revisão* deste assunto.
4. **Baú**: campo único "Cole um link ou escreva…" + *Guardar*; filtros Tudo/Links/Vídeos/Livros/Dicas com contagem; grade em colunas (masonry) com visual por tipo (vídeo com capa e duração, livro com capa e estado, dica como post-it, link com ícone e domínio). Cada item pode ter matéria, nota curta e estado (vídeo: *para ver*/*visto*; livro: *quero ler*/*lendo (página)*/*lido*; link: — ).
5. **Busca** (Ctrl+K no computador, botão central no celular): resultados agrupados em Notas / Texto dentro das prints / Baú / Assuntos, com termo destacado; navegação por teclado; abrir leva ao item.
6. **Revisão**: barra de progresso "4 de 12", carta que **vira em 3D**, botões **Errei / Difícil / Acertei** mostrando quando volta; questões de múltipla escolha na mesma fila; rodapé "Card criado pela IA a partir de…". Tela final de resumo.
7. **Login / primeira abertura**: definir senha; depois, entrar.

Matérias: começam com Programação, Prospecção e Inglês, mas o usuário pode **criar, renomear e recolorir** matérias.

### 6.2 Criar conteúdo
- **Nota**: texto com marcação simples (`código`, **negrito**, listas, links clicáveis). Salvamento automático.
- **Print**: no computador, **Ctrl+V** cola direto no assunto aberto, ou arrasta o arquivo; no celular, escolher da galeria/câmera (várias de uma vez). O app reduz a imagem (lado maior ~1600px, JPEG/WebP) antes de enviar.
- **Etiquetas**: livres (`#css`), com sugestão das já usadas; clicar filtra.
- **Baú — detecção automática**: colou URL do YouTube → vídeo (título, capa, duração quando possível); outra URL → link (título e ícone do site); texto → dica; botão para trocar o tipo (ex.: livro, com título/autor).

### 6.3 Encontrar
- Busca roda **no próprio aparelho** sobre os dados já sincronizados (rápida, funciona offline), sem acento/caixa (ex.: "objecao" acha "objeção").
- **Texto das prints**: ao enviar uma print, o servidor pede à IA (Groq, visão) para **transcrever o texto** da imagem; o texto fica guardado e entra na busca. Se a IA falhar/limitar, fica numa fila e tenta de novo depois.

### 6.4 Revisar (IA + repetição espaçada)
- *Gerar revisão* (assunto ou matéria): o servidor manda **só texto** — notas + texto já extraído das prints — à IA e pede **JSON**. *(Decisão minha: as imagens só vão para a IA uma vez, na transcrição; isso economiza a cota gratuita de tokens/minuto. Prints ainda não transcritas são transcritas antes de gerar.)* com flashcards (frente/verso) e questões (enunciado, 4 alternativas, correta, explicação). Mostrar a geração aparecendo aos poucos.
- O usuário pode **editar ou apagar** cards gerados.
- Gerar de novo não duplica: a IA recebe os cards existentes e é instruída a não repetir.
- **Agendamento**: Errei → amanhã; Difícil → intervalo atual ×1,2 (mín. 3 dias na 1ª vez); Acertei → intervalo ×2,5 (1ª vez: 7 dias). Os textos dos botões mostram o próximo intervalo real.
- **Sequência**: conta dias com pelo menos uma revisão feita **ou** conteúdo criado.

### 6.5 Visual e interações
- Seguir o protótipo: fundo azul-noite (`#15173a`/`#1d2052`), papel claro (`#f3f1ff`) para notas e cartas, cores por matéria (`#4fd1c5`, `#f5a524`, `#ff6b8b`), fontes **Bricolage Grotesque** (títulos) e **Instrument Sans** (texto).
- Interações-chave: cartas "distribuídas" no Início, pilha de prints que se espalha, carta que vira, botões com "afundar" ao tocar, confete/brilho discreto ao terminar uma revisão e ao bater recorde de sequência.
- Respeitar "reduzir movimento" do sistema; foco visível no teclado; alvos de toque ≥ 44px; nada de efeito que atrase uma ação.

## 7. Design técnico (decisões minhas)

### 7.1 Estrutura
- **Frontend**: HTML/CSS/JS puro em módulos ES, sem etapa de build, no mesmo esquema do `app-pessoal` (`js/tabs/*` → aqui `js/telas/*`). Service worker para funcionar offline e manifest para instalar.
- **Backend**: PHP 8 (sem framework, ou micro-roteador próprio), um ponto de entrada `api/index.php`, respostas JSON. MySQL via PDO com consultas preparadas.
- **Config fora da pasta pública**: `config.php` com dados do banco, chave Groq, chave Gemini (opcional).

### 7.2 Dados (MySQL)
Tabelas: `materias`, `assuntos`, `notas`, `prints` (arquivo, largura/altura, `texto_extraido`, estado da extração), `etiquetas` + ligação com assuntos, `bau_itens` (tipo, url, título, autor, imagem, duração, estado, página, matéria, nota), `cards` (tipo flashcard/questão, conteúdo JSON, assunto, origem), `revisoes` (agendamento: próxima data, intervalo, histórico), `atividade_dias` (sequência), `usuario` (hash da senha), `sessoes`.
Toda linha tem **id gerado no cliente (UUID)**, `atualizado_em` e `apagado_em` (apagar = marcar, para sincronizar).

### 7.3 Sincronização
- Servidor é a fonte da verdade. O aparelho guarda cópia em **IndexedDB**.
- **Leitura offline** de tudo, inclusive prints já vistas (cache do service worker).
- **Escrita offline**: alterações vão para uma fila local e são enviadas quando houver conexão; prints pendentes ficam guardadas localmente até subir.
- Puxar mudanças: `GET /sync?desde=<marca>` devolve tudo alterado depois da marca. Disparado ao abrir, ao voltar para o app e a cada poucos minutos enquanto aberto.
- Conflito: **o último a salvar vence**, por registro, usando `atualizado_em` do servidor. Para notas, se o servidor tiver versão mais nova que a base da edição local, **guardar as duas** (a local vira nota "conflito") em vez de sobrescrever, para não perder texto.

### 7.4 Segurança
- HTTPS obrigatório. Senha com `password_hash`. Sessão em cookie `HttpOnly`, `Secure`, `SameSite=Strict`, longa duração (o aparelho fica logado), com opção "sair de todos os aparelhos".
- Limite de tentativas de login.
- Prints guardadas **fora da pasta pública** e servidas por PHP somente com sessão válida; validar tipo real da imagem e tamanho.
- Busca de título/capa de links pelo servidor: aceitar só `http/https`, bloquear endereços internos, tempo-limite curto.
- A chave da IA só existe no servidor; endpoint de IA exige sessão e tem limite diário próprio.

### 7.5 IA
- Endpoint `POST /ia/gerar-revisao` e tarefa de **transcrição de prints**.
- Provedor Groq. Gemini é **opcional e desligado por padrão** *(decisão minha: no plano gratuito o Google usa o conteúdo enviado; o README explica isso e como ligar colocando a chave no `config.php`)*. A transcrição de prints respeita a cota em fila: no máximo ~20 por minuto, retomando no dia seguinte se a cota diária acabar. Se Groq responder limite (429) ou erro, tentar Gemini (se configurado); se ambos falharem, avisar claramente ("A IA atingiu o limite de hoje. Tente amanhã ou gere menos cards.") e manter fila.
- Pedidos em português; resposta em JSON validado; descartar itens malformados.
- Inglês: cards podem ser em inglês com verso em português quando o conteúdo for vocabulário.

### 7.6 Publicação
- Código num repositório GitHub. Publicação na Hostinger via **Git do hPanel** ou FTP. Escolha do construtor, documentar no README.
- Script de instalação (`instalar.php` ou SQL) que cria as tabelas e se desativa depois.
- Guia no README: criar conta Groq, gerar chave, colocar no `config.php`; instalar no iPhone.

## 8. Deixado para o construtor
- Bibliotecas pequenas, se necessário: renderizar markdown simples, gerar UUID e busca sem acento podem ser feitos à mão.
- Formato exato da API e das mensagens de erro.
- Layout do visualizador de prints em tela cheia e da tela de Assunto. Não estão no protótipo, mas devem seguir a mesma linguagem visual.
- Estratégia de testes: lógica de agendamento, sincronização/conflito e validação do JSON da IA precisam de testes automatizados.
- Ordem de entrega. Sugestão: login + matérias/assuntos/notas/prints + sync → Baú → busca + transcrição → revisão com IA → polimento de efeitos.
