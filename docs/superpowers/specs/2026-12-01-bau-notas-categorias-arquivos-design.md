# Baú: nota visível, categorias e arquivos — design

Data: 2026-12-01. Aprovado pelo usuário na conversa (caminho A para categorias e A para arquivos; "pode implementar tudo").

## Por quê

O Baú guarda links, vídeos, livros e dicas. Três atritos:

1. A nota de um item só aparece abrindo "Editar". A nota é a descrição do item ("usado para transformar uma imagem em qualquer formato") e precisa estar à vista.
2. Não dá para guardar arquivos. O usuário quer guardar fotos e PDFs (ex.: um currículo).
3. Não há como organizar os itens por assunto próprio. O usuário quer categorias do Baú: criar, renomear, remover e mover itens entre elas.

## Metas

- Nota visível no cartão, abaixo do domínio/autor; "Editar" serve só para alterar.
- Guardar fotos (JPG, PNG, WebP) e PDFs no Baú, com envio que funciona offline (fila, como as prints).
- Categorias só do Baú: criar, renomear, reordenar, remover; filtrar por categoria; mover item para uma categoria.

## Não-metas

- Categorias não substituem tipos nem matérias. Tipo (Link/Vídeo/Livro/Dica/Arquivo) e matéria continuam como estão.
- Um item fica em no máximo uma categoria (não é etiqueta múltipla).
- Sem outros formatos de arquivo além de imagem e PDF (Word, zip etc. ficam de fora).
- Sem limpeza física dos arquivos apagados no disco (igual às prints hoje: some do app, fica no servidor).
- Sem prévia da primeira página do PDF.

## Anti-metas

- Apagar uma categoria nunca apaga itens.
- Nenhum arquivo enviado vira código executável ou página servida com tipo diferente do validado.
- Não pode quebrar o fluxo de prints nem a sincronização dos aparelhos já instalados (IndexedDB e banco migram sem perder dados).

## Abordagens consideradas

**Categorias**
- **A (escolhida): tabela `bau_categorias` sincronizada**, e `bau_itens.categoria_id`. Renomear muda um registro; categoria pode existir vazia; segue o mesmo modelo de rev/sync das matérias.
- B: categoria como texto no item. Renomear exige reescrever todos os itens, não existe categoria vazia. Descartada.

**Arquivos**
- **A (escolhida): arquivo no disco do servidor, como as prints.** Novo tipo de item `arquivo` em `bau_itens`, criado só por upload; entrega protegida por sessão; fila offline própria.
- B: generalizar prints num serviço único de arquivos. Mexe em código testado sem ganho agora. Descartada.
- C: arquivo dentro do MySQL. Pesa no banco e na sync. Descartada.

## Design

### 1. Nota visível
- Cartões de link, vídeo, livro e arquivo mostram `item.nota` como parágrafo `.item-nota` logo após domínio/autor (texto via `textContent`, quebras de linha preservadas). Sem nota, nada aparece.
- Dica continua mostrando o próprio texto (que já é a nota); não duplica.
- O `<details>` "Editar" continua com o campo Nota para alterar.

### 2. Categorias
**Banco**: `bau_categorias (id, rev, criado_em, atualizado_em, apagado_em, nome VARCHAR(60) NOT NULL, ordem INT NOT NULL DEFAULT 0)`; `bau_itens.categoria_id VARCHAR(36) NULL`. Migração aditiva no `Instalador` (coluna) e tabela nova em `TABELAS`/`TABELAS_CONTEUDO`; banco existente migra por `php app/instalar.php`.
**Sync**: entidade `bau_categorias` (nome obrigatório, ordem int); `bau_itens.categoria_id` strnull.
**Cliente**: IndexedDB versão 2 cria as lojas que faltam (`bau_categorias`, `arquivos_pendentes`) sem apagar as existentes.
**Tela**:
- Segunda linha de filtros, abaixo dos tipos: "Todas", uma pílula por categoria (com contagem), "Sem categoria" (só se houver categorias), e um botão "✎ Categorias".
- Filtro de tipo e de categoria se combinam (E). Contagem dos tipos considera a categoria escolhida, e vice-versa.
- "✎ Categorias" abre um painel inline: lista com campo de nome editável (salva ao sair do campo), ↑/↓ para ordenar, "Remover" (confirma; itens da categoria passam para sem categoria) e campo "Nova categoria" + Adicionar. Nome vazio não salva; nome repetido (sem diferenciar maiúsculas) é recusado com aviso.
- No "Editar" do cartão, seletor "Categoria" (Sem categoria + lista) move o item.
- Item novo guardado (ou arquivo enviado) com uma categoria filtrada entra nessa categoria. (Decisão nossa: guardar "dentro" da pasta aberta é o esperado.)
- Item com `categoria_id` de categoria apagada/desconhecida é tratado como sem categoria.

### 3. Arquivos (fotos e PDFs)
**Banco**: colunas em `bau_itens`: `arquivo VARCHAR(255) NULL` (nome no disco), `arquivo_nome VARCHAR(255) NULL` (nome original), `arquivo_mime VARCHAR(100) NULL`, `arquivo_bytes INT NULL`. Tipo `arquivo`.
**Servidor** (`app/BauArquivos.php`, modelado em `Prints`):
- `POST api/bau/arquivos` (multipart: `id`, `arquivo`, `nome`, `categoria_id` opcional). Limite 10 MB. Tipo real por `finfo`: `image/jpeg|png|webp` (e `getimagesize` precisa ler) ou `application/pdf` (e começa com `%PDF-`). Grava `<id>.<ext>` em `PASTA_BAU` (padrão `app/dados/bau`), cria a linha com `tipo='arquivo'`, `titulo` = nome sem extensão (até 300), rev novo. Id repetido devolve a linha existente (idempotente). Nome original é limpo (sem barras/controles, até 255).
- `GET api/bau/arquivos/{id}`: só item vivo de tipo arquivo; `Content-Type` do mime validado; `X-Content-Type-Options: nosniff`; `Content-Disposition: inline; filename*=UTF-8''<nome>`; cache privado imutável.
- Sync: `tipo='arquivo'` não pode ser criado nem atribuído pela sync, e item `arquivo` não pode mudar de tipo (rejeitado). Campos `arquivo*` não estão na lista branca.
**Cliente**:
- Botão "📎 Anexar foto ou PDF" na barra de guardar (input file múltiplo, `accept="image/*,application/pdf"`); soltar arquivos sobre a tela do Baú e colar imagem no campo também anexam.
- Fotos passam por `reduzirImagem` (lado maior até 1600 px, como prints); PDF vai como está. Acima de 10 MB: aviso e não entra na fila.
- Fila `arquivos_pendentes` (blob, nome, mime, categoria) enviada em `sincronizar()` depois das prints; erro 400/413/415 descarta e avisa (igual prints). Linha local com `pendente: true` aparece na hora.
- Cartão `arquivo`: foto mostra a imagem como capa; PDF mostra bloco "PDF". Título, "Foto · 1,2 MB"/"PDF · 340 KB", nota. Título e capa abrem o arquivo em nova aba (pendente: abre o blob local). "Editar" ganha campo Título para arquivos.
- Novo filtro de tipo "Arquivos". Rótulo do tipo: "Arquivo".
- Service worker: `api/bau/arquivos/<id>` cache-first (como prints), para abrir offline o que já foi visto.
- Início ("Guardado recentemente") e busca tratam o tipo novo (busca usa título/nota).

## O que fica para quem constrói
- Estilo visual exato do painel de categorias e do bloco PDF, dentro dos tokens de `base.css`.
- Testes: PHP (upload válido/inválido, entrega, sync recusando tipo arquivo, migração) e JS (filtros combinados, contagens, fila de arquivos).
