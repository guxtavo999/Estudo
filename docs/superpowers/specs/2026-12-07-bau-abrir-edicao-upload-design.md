# Baú: abrir o bloco Editar ao subir um arquivo

**Tamanho:** mudança pequena.

## Intenção

Quando a pessoa sobe uma print (ou foto/PDF) no Baú, ela quer dar um nome que diga o tema e, se for o caso, colar o link de origem na nota. Exemplo: print de um tweet com um vídeo para ver depois. A prévia do link mostra só a foto do perfil, então o nome e a nota é que dizem do que se trata. Hoje o bloco Editar fica fechado e a pessoa precisa abrir um por um.

## Objetivos

- Ao subir arquivos, o cartão de cada um já aparece com o bloco Editar aberto.
- Vale para os três jeitos de subir: botão Anexar, colar (Ctrl+V) e arrastar.

## Não-objetivos

- Não renomear o arquivo no disco nem o nome do download (`arquivo_nome`).
- Não transformar o link da nota em link clicável.

## Abordagens

1. **Lista de ids "abrir ao desenhar" (escolhida).** `anexar()` guarda o id de cada arquivo novo; ao desenhar o cartão, o bloco Editar desses ids sai aberto. Reaproveita o padrão que já lembra os blocos abertos ao redesenhar (`public/js/telas/bau.js`, `lembrarEstado` e `restaurarEstado`).
2. Abrir todos os blocos automaticamente a cada desenho. Descartada: abriria cartões antigos toda vez.
3. Modal de renomear logo após o upload. Descartada: mais uma tela, e o campo de título já existe.

## Decisões já existentes (não mudam)

- O bloco Editar de arquivo já tem o campo "Título" (`public/js/telas/bau-cartao.js`, `edicao`), que salva `titulo`.
- O campo "Nota" já existe e guarda o link de origem.
- O servidor já aceita alterar `titulo` (sincronização em `app/Sync.php`).

## Decisões minhas (tomadas por mim)

- A lista de ids vive só na memória da tela. Se a pessoa sair e voltar ao Baú, os blocos voltam fechados.
- Subir vários de uma vez: abre o bloco de cada um.
- O foco do teclado continua como está (não vai para o campo Título).

## Testes

- Teste de lógica (função pura, em `public/js/logica/`) que decide quais ids abrem: testado antes do código.
- Conferência manual no navegador: subir uma print, ver o bloco abrir, trocar o título, colar um link na nota.

## Pendências

- O link colado na nota aparece como texto, não clicável. Não está no escopo; se quiser, é um ajuste separado.
