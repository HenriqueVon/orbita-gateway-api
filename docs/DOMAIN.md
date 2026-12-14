# Domínio do Órbita Gateway API

Os conceitos e as regras de negócio deste serviço, em linguagem simples. A estrutura técnica está em [ARCHITECTURE.md](ARCHITECTURE.md); este arquivo trata de *o que o serviço significa*, não de como ele é construído.

Marque cada regra com o seu status para que ninguém trate um desejo como comportamento atual:

| Status | Significado |
|---|---|
| **Enforced** | O código ou o banco de dados rejeita violações. |
| **Stored only** | O dado existe, mas nada faz valer a regra ainda. |
| **Open** | Uma pergunta ainda não decidida. Não implemente um palpite: apresente opções. |

## 1. Finalidade

O Gateway de IA da plataforma Órbita: autentica o usuário de uma empresa cliente (tenant), roteia cada pedido para um entre dois modelos, aplica o orçamento mensal da equipe e audita o uso. Os dados de um tenant nunca aparecem para outro. O escopo de produto, as decisões e o que fica fora estão no repositório `orbita-product-docs`.

## 2. Conceitos

| Conceito | Significado | Módulo |
|---|---|---|
| Tenant | Uma empresa cliente. Tudo o que é dela fica isolado dos outros tenants. | `identity` |
| Usuário | Uma pessoa de um único tenant, com o `role` `MEMBER` ou `TENANT_ADMIN`. | `identity` |
| Equipe | Um grupo de usuários do mesmo tenant. O orçamento mensal será por equipe. | `identity` |
| Sessão | Um login. Termina no logout, no logout-all, no reuso de um refresh token já trocado ou quando expira. | `identity` |

## 3. Regras por módulo

### 3.1 Identidade

| Regra | Status | Onde é aplicada |
|---|---|---|
| Um usuário pertence a um único tenant; o e-mail é único em todo o Gateway | Enforced | `users.tenant_id` e unique em `users.email` |
| Um usuário só participa de equipes do próprio tenant | Enforced | Chaves estrangeiras compostas de `team_members` |
| Senha errada e e-mail desconhecido recebem a mesma resposta, no mesmo tempo | Enforced | `LoginIdentityUseCase` |
| Cinco logins com falha para um e-mail em 15 minutos bloqueiam esse e-mail até o fim da janela | Enforced | `LoginIdentityUseCase`, `rate_limit_counters` |
| Reusar um refresh token já trocado encerra a sessão inteira | Enforced | `SessionService` |
| O logout encerra a sessão mesmo com um refresh token já trocado | Enforced | `LogoutIdentityUseCase` |
| Uma sessão revogada deixa de valer na hora, mesmo com um token de acesso ainda não expirado | Enforced | `authenticateMiddleware` |
| Só `TENANT_ADMIN` lê a auditoria, e só a do próprio tenant | Stored only | `users.role`; a auditoria chega na fatia S4 |

### 3.2 Pedidos à IA

Um pedido leva uma equipe, um tipo de tarefa e um texto de entrada. Os dois modelos são simulados: a resposta e o custo dependem só do pedido, então um teste ou uma demonstração vê sempre o mesmo resultado, e o custo estimado é o custo final.

| Regra | Status | Onde é aplicada |
|---|---|---|
| Só um membro da equipe faz pedidos em nome dela; uma equipe de outro tenant, uma em que o usuário não está e uma que não existe recebem o mesmo `404` | Enforced | `CreateAiRequestUseCase`, `TeamAccessRepository` |
| O servidor escolhe o modelo a cada pedido; o cliente nunca o indica | Enforced | `ModelRouterService`; o schema recusa campos desconhecidos |
| Complexidade = base do tipo de tarefa (`classify` 1, `summarize` 1, `draft` 2, `review-code` 3) + 1 a cada 1.000 caracteres da entrada, no máximo 3 | Enforced | `ModelRouterService`, `TASK_BASE_COMPLEXITY` |
| Complexidade igual ou maior que `ROUTING_COMPLEXITY_THRESHOLD` (padrão 3) vai para o `orbita-pro`; menor, para o `orbita-lite` | Enforced | `ModelRouterService` |
| A resposta traz o modelo, a complexidade e o motivo | Enforced | `CreateAiRequestUseCase` |
| Custo em centavos inteiros: `orbita-lite` 2 + 1 por 1.000 caracteres iniciados; `orbita-pro` 10 + 5 por 1.000 caracteres iniciados | Enforced | `ModelAdapterService`, `MODELS` |
| A entrada tem de 1 a 20.000 caracteres | Enforced | `createAiRequestSchema` |
| O conteúdo do pedido não é guardado nem devolvido | Enforced | Nada é gravado nesta fatia; a saída simulada não repete a entrada |
| O orçamento é mensal, por equipe, em centavos, e o mês é o mês do calendário em UTC | Enforced | `team_budgets`, `team_budget_usages`, `monthStartUtc` |
| Uma equipe sem orçamento tem os pedidos recusados com `403 BUDGET_NOT_CONFIGURED` | Enforced | `CreateAiRequestUseCase` |
| O custo é reservado antes da chamada ao modelo; um pedido que passaria do limite é recusado com `429 BUDGET_EXCEEDED`, sem cobrança, e o `Retry-After` diz quando começa o próximo mês | Enforced | `TeamBudgetRepository.reserve` ([ADR 0008](adr/0008-budget-reservation-with-a-conditional-update.md)) |
| Pedidos simultâneos nunca passam do limite juntos | Enforced | UPDATE condicional; provado em `team-budget.concurrency.integration.spec.ts` |
| A resposta avisa (`budget.warning`) quando o gasto do mês, com o pedido, chega a 80% do limite | Enforced | `CreateAiRequestUseCase` |
| Se o modelo não responde em `ADAPTER_TIMEOUT_MS` ou falha, a reserva é devolvida e o pedido responde `504 MODEL_TIMEOUT` (ou o erro do modelo) | Enforced | `CreateAiRequestUseCase`, `TeamBudgetRepository.release`. Vale para o modelo simulado; um provider real precisa de reconciliação |
| O limite só muda pelo seed; não há API de administração | Stored only | `npm run seed`. A administração pelo `TENANT_ADMIN` está no roadmap |
| Auditoria de cada pedido, inclusive os recusados | Open | Fatia S4 do plano de implementação |

## 4. Perguntas em aberto

- [ ] 
