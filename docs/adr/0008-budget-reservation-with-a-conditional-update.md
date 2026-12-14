# 0008. Reserva do orçamento com um UPDATE condicional

- **Status:** Aceito
- **Data:** 2026-12-14

## Contexto

Cada pedido à IA consome o orçamento mensal da equipe. O custo é reservado antes de chamar o modelo, e um pedido que passaria do limite é recusado. Pedidos da mesma equipe chegam ao mesmo tempo, de abas, usuários ou containers do Lambda diferentes, e disputam o mesmo saldo. O erro clássico é ler o gasto, comparar no código e depois gravar: dois pedidos leem o mesmo saldo e os dois passam. A chamada ao modelo leva segundos e não pode acontecer com um lock ou uma transação aberta.

## Decisão

O gasto de cada equipe em cada mês UTC é uma linha de `team_budget_usages`. A reserva são dois comandos, sem transação explícita, em `TeamBudgetRepository.reserve`:

1. `INSERT … ON CONFLICT (team_id, period_start) DO NOTHING` cria a linha do mês no primeiro pedido. Primeiros pedidos simultâneos encontram o índice unique e não fazem nada.
2. `UPDATE team_budget_usages SET used_cents = used_cents + custo … WHERE … AND used_cents + custo <= monthly_limit_cents RETURNING …`. Nenhuma linha devolvida significa que o pedido passaria do limite: ele é recusado, e nada muda.

O UPDATE é o lock. Ele trava a linha antes de alterá-la; um UPDATE concorrente na mesma linha espera o primeiro terminar e, no `READ COMMITTED` padrão do PostgreSQL, avalia o `WHERE` de novo contra o valor já gravado. A checagem e a escrita são uma operação só, então dois pedidos nunca gastam o mesmo saldo. O lock dura só o comando.

A chamada ao modelo vem depois, fora de qualquer transação. Se o modelo simulado não responde em `ADAPTER_TIMEOUT_MS` ou falha, a reserva é devolvida por outro UPDATE condicional, que nunca deixa o gasto abaixo de zero.

Os dois comandos usam SQL parametrizado (`$executeRaw` e `$queryRaw` do Prisma), porque o Prisma não expressa `coluna + valor <= outra coluna`. O mês vai como data (`YYYY-MM-DD`), não como timestamp, para o fuso da sessão do banco não deslocá-lo.

## Alternativas consideradas

- **Transação com `SELECT … FOR UPDATE`.** Também correta: trava a linha, compara no código e grava. Segura o lock por três idas ao banco e convida, numa mudança futura, a pôr a chamada ao modelo dentro da transação. A garantia é a mesma do UPDATE condicional, com mais código.
- **Livro-razão de reservas com soma a cada pedido.** Mais rastreável, mas soma as reservas do mês em todo pedido e ainda precisa de um lock para não somar duas vezes o mesmo saldo. A rastreabilidade por pedido chega com a auditoria.
- **Contador sem condição, conferido depois.** Deixaria passar do limite e exigiria desfazer.

## Consequências

- A garantia é provada contra o PostgreSQL real em `team-budget.concurrency.integration.spec.ts`: centenas de reservas simultâneas, por um pool de 10 conexões, nunca passam do limite, o gasto é a soma das aceitas e nenhuma é recusada enquanto ainda caberia. Trocar a reserva por ler-comparar-gravar faz 14 dos 18 casos falharem.
- Um `FOR UPDATE` numa linha que ainda não existe não travaria nada. Por isso o primeiro passo cria a linha do mês antes do UPDATE.
- A devolução em timeout só vale para o modelo simulado, que não cobra uma chamada que falhou. Um provider real pode cobrar por uma chamada sem resposta e precisa de uma regra de reconciliação antes de substituir a simulação.
- O custo estimado é o custo final, porque a simulação é determinística. Com um provider real, a diferença entre estimado e cobrado também entra na reconciliação.
