# Connect: levar arquivos de um computador para outro

## Intenção
Uma área **Connect** para anexar qualquer arquivo (.zip, instalador, etc.) de até **1 GB** e baixar em outro computador, logado no mesmo app.

## Objetivos
- Aceitar qualquer tipo de arquivo, até 1 GB (1024 × 1024 × 1024 bytes).
- Enviar com barra de progresso; falha de rede reenvia só o pedaço que falhou.
- O arquivo fica guardado até ser apagado.

## Fora do escopo
- Retomar um envio depois de recarregar ou fechar a página (começa de novo).
- Uso offline, sincronização para o IndexedDB, busca, categorias.
- Link público de compartilhamento.

## Não pode acontecer
- Um arquivo enviado abrir ou executar dentro do site.
- Um arquivo do Connect ir para o cache do service worker.
- Envio abandonado ocupar disco para sempre.

## Caminhos considerados
| Caminho | Troca |
|---|---|
| **Em pedaços, na hospedagem (escolhido)** | Mais código e usa o disco do plano; não depende de aumentar limites |
| Envio único com limite do PHP em 1 GB | Simples, mas uma queda perde tudo |
| Armazenamento externo (S3/R2) | Conta, chaves e possível cobrança |

## Desenho

### Tela
- Item **Connect** logo abaixo de Baú, na barra lateral e na navegação do celular.
- Botão **Enviar arquivo** (e arrastar e soltar), um envio por vez, com progresso e **Cancelar**.
- Lista, do mais novo ao mais antigo: nome, tamanho, data, **Baixar**, **Apagar** (com confirmação).
- Total ocupado no topo.
- Vazio: "Nenhum arquivo. Envie um aqui e baixe em outro computador."
- Sem internet: "O Connect precisa de internet."
- Durante um envio, o navegador avisa antes de fechar a página.

### Dados
- Tabela nova `connect_arquivos`: `id`, `nome`, `bytes`, `criado_em`, `pronto`. Entra em `Instalador::TABELAS` (criada sozinha na publicação) e **não** em `TABELAS_CONTEUDO` nem no sync.
- Arquivos em `app/dados/connect/` (configurável por `PASTA_CONNECT`), fora do site, gravados como `<id>`, sem a extensão original. Em envio: `<id>.part`.

### Rotas (todas exigem sessão)
| Rota | Faz |
|---|---|
| `GET connect` | Lista os arquivos prontos |
| `POST connect` | Inicia: `id`, `nome`, `bytes`. Recusa acima de 1 GB |
| `POST connect/<id>/parte` | Pedaço de até 5 MB (multipart), com a posição. Só grava se a posição for igual ao tamanho atual; senão responde o tamanho atual para o navegador continuar dali |
| `POST connect/<id>/concluir` | Confere o tamanho total e renomeia `.part` |
| `POST connect/<id>/apagar` | Remove o arquivo do disco e a linha |
| `GET connect/<id>` | Baixa |

- Os pedaços vão direto para o `.part` (sem juntar no fim, o que dobraria o disco).
- O download sempre sai como `application/octet-stream`, `Content-Disposition: attachment` e `nosniff`, sem buffer de saída e sem limite de tempo do PHP.
- O download aceita `Range` (um intervalo), para o navegador poder continuar um download interrompido.
- O caminho `api/connect/` já passa direto pelo service worker. Aumentar `CACHE_VERSION`.

### Limpeza
`cron.php` apaga envios não concluídos há mais de 24 h (arquivo e linha). A limpeza roda mesmo sem chave de IA configurada.

## Testes (antes do código)
- PHP: limite de 1 GB, posição errada e pedaço repetido, tamanho final divergente, sessão e cabeçalho `X-Estudos`, cabeçalhos do download e `Range`, apagar, limpeza.
- JS: corte em pedaços e novas tentativas.
- Navegador: enviar, baixar em outra sessão e comparar o arquivo; celular e computador.
- Produção: um arquivo de 1 GB de ponta a ponta. Não se sabe se a hospedagem corta downloads longos.

## Fica a critério de quem constrói
Estrutura dos módulos, número de tentativas e visual (seguindo o do Baú). README atualizado.

## A conferir pelo dono
Espaço livre do plano e se os termos da hospedagem permitem usar o disco para guardar arquivos.
