# Assunto: apagar nota e anexar PDF

**Tamanho:** mudança pequena a média (duas partes independentes).

## Intenção

Na tela do assunto, a pessoa quer (1) apagar uma nota sem apagar o assunto inteiro e (2) anexar PDFs para ter material de estudo mais aprofundado junto do assunto. O mesmo PDF pode ser útil em vários assuntos, então cada assunto tem os seus anexos.

## Objetivos

- Cada nota tem um botão para apagá-la; o assunto e as outras notas não mudam.
- Seção "Anexos" no assunto: enviar PDF, listar, abrir e apagar.
- Anexos são individuais por assunto. Anexar o mesmo PDF em outro assunto cria outra cópia.

## Não-objetivos

- Anexo não aparece no Baú.
- Sem fila offline: o envio exige internet (decisão: envio direto).
- Sem pré-visualização dentro da página, sem renomear, sem reordenar anexos.
- Só PDF (nada de imagem aqui: imagens continuam sendo "Prints").

## Abordagens

1. **Tabela própria `anexos`, envio direto (escolhida).** Segue o padrão de `prints` e `BauArquivos`: o arquivo sobe por rota própria; listagem e exclusão vão pela sincronização.
2. Reaproveitar `bau_itens` com um campo de assunto. Descartada: o PDF apareceria no Baú, que o usuário não quer misturado.
3. Fila offline igual aos prints. Descartada: bem mais código (armazenamento local e fila no `sync.js`) para um caso pouco provável.

## Design

### Apagar nota
- Botão "Apagar" em `nota-acoes` (`public/js/telas/assunto.js`, `linhaNota`), chamando `apagar('notas', id)` (o mesmo que o "Apagar assunto" já usa).
- Confirmação (`window.confirm`) só se a nota tiver texto; nota vazia some direto.
- Cancela o autosave pendente da nota antes de apagar, para não reenviar o texto depois.
- Reordenação: as notas restantes seguem com a `ordem` atual (buracos na sequência não atrapalham a ordenação).

### Anexos (PDF)
- **Banco:** tabela `anexos` (`id`, `rev`, `criado_em`, `atualizado_em`, `apagado_em`, `assunto_id`, `arquivo`, `arquivo_nome`, `arquivo_bytes`) em `app/schema.sql` e migração aditiva em `app/Instalador.php`.
- **Servidor:** classe `app/Anexos.php`, modelada em `BauArquivos`: limite 10 MB, tipo detectado por `finfo` e conferência do `%PDF-`, nome limpo, id idempotente.
  - `POST anexos`: recebe `id`, `assunto_id`, `nome` e o arquivo.
  - `GET anexos/{id}/arquivo`: entrega inline com `nosniff`, atrás da sessão.
- **Sincronização:** `anexos` entra em `ENTIDADES`, `TIPOS`, `TAMANHOS` e na lista de pastas (`PASTA_ANEXOS`, padrão `dados/anexos`), de modo que apagar pela sync também apaga o arquivo do disco. Criação só pelo upload (como `prints`). `db.js` ganha o store `anexos`.
- **Tela:** seção "Anexos" depois de "Prints": botão "Anexar PDF", lista com nome e tamanho, "Abrir" (nova aba, `rel="noopener"`) e "Apagar" (com confirmação). Erros em pt-BR (arquivo grande, tipo inválido, sem conexão).
- **Apagar assunto** passa a apagar também os anexos do assunto.

## Decisões minhas (tomadas por mim)

- Confirmar a exclusão da nota só quando ela tem texto.
- Anexo abre em nova aba, sem visualizador próprio.
- Upload de um PDF por vez (campo sem `multiple`), para a mensagem de erro ficar clara.
- Subir a versão do cache do app (padrão dos últimos commits, hoje v19).

## Riscos para o plano

- Novo store no IndexedDB exige subir a versão do banco local em `db.js`.
- A migração roda por `php app/instalar.php` na hospedagem; incluir isso no deploy.

## Testes

- Servidor: envio válido, rejeita não-PDF (inclusive arquivo renomeado para .pdf), rejeita > 10 MB, reenvio com mesmo id não duplica, apagar pela sync remove o arquivo do disco, entrega exige sessão.
- Lógica da tela (apagar nota cancela o autosave; apagar assunto remove anexos): teste antes do código.
- Conferência no navegador: apagar nota, anexar, abrir e apagar PDF, em tela de PC e de celular.
