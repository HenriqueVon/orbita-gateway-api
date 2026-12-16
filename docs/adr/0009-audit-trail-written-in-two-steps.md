# 0009. Trilha de auditoria gravada em duas etapas

- **Status:** Aceito
- **Data:** 2026-12-14

## Contexto

Cada pedido ao Gateway precisa deixar um registro: quem pediu, para qual equipe, quando, qual modelo, quanto custou e o que aconteceu, sem guardar o prompt nem a resposta. O pedido recusado também conta, porque o bloqueio de orçamento e o acesso negado são o que a trilha existe para mostrar. Duas coisas pesam no desenho:

- uma reserva de orçamento nunca pode existir sem o seu registro, e o registro nunca pode dizer que algo foi cobrado quando não foi;
- a chamada ao modelo leva segundos e não pode acontecer dentro de uma transação, que seguraria a linha do orçamento e uma conexão do pool ([ADR 0008](0008-budget-reservation-with-a-conditional-update.md)).

## Decisão

**Uma linha por pedido, em duas etapas para o que chega ao modelo.**

1. Uma transação reserva o orçamento e grava a linha como `PENDING`, com o custo reservado. Ela termina antes de o modelo ser chamado. Se a linha não puder ser gravada, a reserva é desfeita junto.
2. Quando o modelo responde, a linha é completada como `SUCCESS`. Quando falha ou estoura o tempo, uma segunda transação devolve a reserva e completa a linha como `MODEL_TIMEOUT` ou `MODEL_ERROR`, com custo 0.

Os outros resultados são gravados já finais: `BUDGET_EXCEEDED` (na mesma transação da tentativa de reserva, que não mudou nada), `BUDGET_NOT_CONFIGURED` e `TEAM_ACCESS_DENIED`. Este último não tem equipe, e o id que o chamador enviou não é gravado: é texto que ele controla, e o registro serve para mostrar que houve a tentativa, não para guardá-la.

Uma linha `PENDING` que não vira final é um pedido cujo processo parou no meio. Ela fica visível na leitura, e a reconciliação dessas linhas fica fora do MVA.

**A leitura é `GET /audit-logs`**, só para `TENANT_ADMIN` (`403 INSUFFICIENT_ROLE` para os outros), sempre do tenant da sessão: não existe parâmetro para ler outro tenant. A ordem é do mais novo para o mais antigo, com cursor (instante e id, para linhas no mesmo instante), tamanho de página padrão 50 e máximo 200, e filtros por equipe e status.

**Nenhuma linha apagada e só a conclusão de um `PENDING`, garantido no banco.** (O título original, "só inserção", era amplo demais: a conclusão de uma linha `PENDING` é uma atualização controlada.) As chaves estrangeiras compostas `(team_id, tenant_id)` e `(user_id, tenant_id)` recusam uma linha com equipe ou usuário de outro tenant, e usam `RESTRICT`: quem tem trilha não pode ser apagado. Com `team_id` nulo a chave não é conferida (`MATCH SIMPLE`), e um CHECK garante que só `TEAM_ACCESS_DENIED` não tem equipe. Um trigger recusa `DELETE` e recusa `UPDATE` de uma linha que não está `PENDING` ou que muda qualquer coluna além do status, do custo e do instante de conclusão. O `TRUNCATE` não é coberto, para o banco de testes poder ser reiniciado.

**Duas exceções às regras de módulos, assumidas aqui:**

1. O `ai-request` depende do token e da interface de gravação do módulo `audit` (`IAuditLogWriter`). Só a gravação; a leitura é só do `audit`.
2. A transação atravessa dois módulos, então há uma alça compartilhada em `shared/database`: `ITransactionRunner` abre a transação e entrega uma `Transaction` opaca ao use case, que só a repassa. Os repositórios a recebem como parâmetro opcional e a usam como cliente (`asClient`). O use case continua sem acessar o Prisma.

## Alternativas consideradas

- **Uma linha só, no fim do pedido.** Mais simples, mas uma falha entre a reserva e a gravação deixaria orçamento cobrado sem registro, e um processo que parasse no meio não deixaria rastro nenhum.
- **O `ai-request` grava na tabela e o `audit` só lê.** Evita a exceção 1, mas divide a mesma tabela entre dois módulos, e a transação continuaria precisando de uma alça compartilhada.
- **Transação aberta durante a chamada ao modelo.** Daria atomicidade total, mas seguraria a linha do orçamento e uma conexão por segundos: com `DB_POOL_MAX` pequeno, no Lambda, esgotaria o pool.
- **Só os ids, sem chaves estrangeiras.** Mais flexível, mas o isolamento entre tenants deixaria de ser garantido pelo banco.

## Consequências

- Uma falha ao completar a linha depois que o modelo respondeu devolve `500` e deixa a reserva contada e a linha `PENDING`: o lado seguro, porque nada fica cobrado sem registro. O mesmo vale se a devolução falhar depois de o modelo falhar: o pedido responde `500` em vez do erro do modelo.
- Cada pedido que chega ao modelo faz duas transações curtas e uma gravação, no lugar de uma gravação. Com o modelo simulado o custo é irrelevante; com um provider real, as duas etapas se mantêm.
- Auditar o pedido recusado por acesso negado deixa um usuário gerar linhas na trilha do próprio tenant. Um limite de pedidos por usuário fica no roadmap.
- Retenção, exportação e assinatura da trilha ficam fora do MVA.
