# Reordenar assuntos dentro da matéria

Aprovado em 24/12/2026.

## Intenção
Escolher a ordem dos assuntos na tela da matéria, como já se faz com as notas. Hoje um assunto novo vai para o fim e não há como subi-lo (leitura: deixar no topo o que se está estudando).

## Objetivos
- Botões ↑ e ↓ em cada assunto, e arrastar no computador, iguais aos das notas.
- A ordem é salva e sincroniza entre aparelhos.
- Os assuntos atuais mantêm a ordem de hoje (data de criação).
- Assunto novo entra no fim.

## Fora do escopo
- Ordenar por nome ou data, mover assunto entre matérias, mudar outras telas.

## Restrições
- JS/PHP puro, sem dependência nova. Esquema igual em MySQL 8 e SQLite. Textos em pt-BR.

## Abordagens
1. **Posição gravada em cada assunto (escolhida):** igual às notas; exige uma coluna nova no banco.
2. Ordenar por critério (nome ou data): sem mudança no banco, mas não dá liberdade de escolha.

## Decidido
Coluna `ordem` em `assuntos`, com migração pelo instalador; empate em `ordem` desempata por data de criação.

## A critério de quem implementa
Posição dos botões no bloco, nomes de funções, testes.
