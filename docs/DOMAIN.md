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
| Só `TENANT_ADMIN` lê a auditoria, e só a do próprio tenant | Enforced | `ListAuditLogsUseCase` (`403 INSUFFICIENT_ROLE`); o tenant vem da sessão, nunca do pedido |

### 3.2 Pedidos à IA

Um pedido leva uma equipe, um tipo de tarefa e um texto de entrada. Os dois modelos são simulados: a resposta e o custo dependem só do pedido, então um teste ou uma demonstração vê sempre o mesmo resultado, e o custo estimado é o custo final.

| Regra | Status | Onde é aplicada |
|---|---|---|
| Só um membro da equipe faz pedidos em nome dela; uma equipe de outro tenant, uma em que o usuário não está e uma que não existe recebem o mesmo `404` | Enforced | `CreateAiRequestUseCase`, `TeamAccessRepository` |
| O servidor escolhe o modelo a cada pedido; o cliente nunca o indica | Enforced | `ModelRouterService`; o schema recusa campos desconhecidos |
| Complexidade = base do tipo de tarefa (`classify` 1, `summarize` 1, `draft` 2, `review-code` 2) + 1 a cada 1.000 caracteres da entrada, no máximo 3 | Enforced | `ModelRouterService`, `TASK_BASE_COMPLEXITY` |
| Complexidade igual ou maior que `ROUTING_COMPLEXITY_THRESHOLD` (padrão 3) vai para o `orbita-pro`; menor, para o `orbita-lite` | Enforced | `ModelRouterService` |
| A resposta traz o modelo, a complexidade e o motivo. O motivo (`complexidade 3 >= 3: modelo avançado`) e a resposta simulada são escritos em português, porque a tela os mostra como chegam; a resposta de um provider real não segue esta regra | Enforced | `CreateAiRequestUseCase`, `ModelRouterService`, `ModelAdapterService` |
| Custo em centavos inteiros: `orbita-lite` 2 + 1 por 1.000 caracteres iniciados; `orbita-pro` 10 + 5 por 1.000 caracteres iniciados | Enforced | `ModelAdapterService`, `MODELS` |
| A entrada tem de 1 a 20.000 caracteres e pelo menos um caractere que não seja espaço em branco; uma entrada só de espaços, tabulações ou quebras de linha recebe `400`, sem custo, reserva, linha de auditoria nem chamada ao modelo. O texto válido segue como foi enviado, sem `trim`: o tamanho original decide o modelo e o custo | Enforced | `createAiRequestSchema` |
| A auditoria não armazena entrada nem saída | Enforced | O Office pode devolver trechos já mascarados ao solicitante. A trilha guarda metadados, incluindo o tamanho da entrada original. |
| O modelo recebe a entrada com CPFs (11 dígitos, com ou sem `.` e `-`) e e-mails trocados por `[CPF]` e `[EMAIL]`; a resposta conta quantos foram mascarados (`masked`), nunca os valores | Enforced | `PiiMaskingService`, chamado pelo `CreateAiRequestUseCase` antes do adapter ([ADR 0010](adr/0010-masking-cpf-and-email-before-the-model.md)) |
| O roteamento, o custo e o tamanho na auditoria são os do texto como o usuário mandou, não os do texto mascarado | Enforced | `CreateAiRequestUseCase` |
| A máscara não é anonimização: e-mail por extenso, CPF separado por espaços, nomes, telefones, RG e endereços passam | Open | Limite documentado no ADR 0010 |
| O orçamento é mensal, por equipe, em centavos, e o mês é o mês do calendário em UTC | Enforced | `team_budgets`, `team_budget_usages`, `monthStartUtc` |
| Uma equipe sem orçamento tem os pedidos recusados com `403 BUDGET_NOT_CONFIGURED` | Enforced | `CreateAiRequestUseCase` |
| O custo é reservado antes da chamada ao modelo; um pedido que passaria do limite é recusado com `429 BUDGET_EXCEEDED`, sem cobrança, e o `Retry-After` diz quando começa o próximo mês | Enforced | `TeamBudgetRepository.reserve` ([ADR 0008](adr/0008-budget-reservation-with-a-conditional-update.md)) |
| Pedidos simultâneos nunca passam do limite juntos | Enforced | UPDATE condicional; provado em `team-budget.concurrency.integration.spec.ts` |
| A resposta avisa (`budget.warning`) quando o gasto do mês, com o pedido, chega a 80% do limite | Enforced | `CreateAiRequestUseCase` |
| Se o modelo não responde em `ADAPTER_TIMEOUT_MS` ou falha, a reserva é devolvida e o pedido responde `504 MODEL_TIMEOUT` (ou o erro do modelo) | Enforced | `CreateAiRequestUseCase`, `TeamBudgetRepository.release`. Vale para o modelo simulado; um provider real precisa de reconciliação |
| `GET /ai/budgets` mostra, para cada equipe do usuário, o limite, o gasto do mês UTC, o que resta e o aviso de 80%; só lê, e só das equipes de que o usuário faz parte | Enforced | `ListTeamBudgetsUseCase`, `TeamBudgetRepository.findForUser` |
| O limite só muda pelo seed; não há API de administração | Stored only | `npm run seed`. A administração pelo `TENANT_ADMIN` está no roadmap |
| Cada pedido ao Gateway deixa uma linha na auditoria, os recusados inclusive: tenant, equipe, usuário, instante UTC, tipo de tarefa, modelo, complexidade, tamanho da entrada, custo e status. Nunca o prompt nem a resposta | Enforced | `CreateAiRequestUseCase`, `AuditLogRepository` ([ADR 0009](adr/0009-audit-trail-written-in-two-steps.md)) |
| A reserva do orçamento e a linha `PENDING` nascem na mesma transação; se o modelo falha ou estoura o tempo, a devolução e a conclusão da linha também | Enforced | `ITransactionRunner`; provado em `audit-log.repository.integration.spec.ts` |
| Um pedido para uma equipe de que o usuário não faz parte é gravado como `TEAM_ACCESS_DENIED`, sem equipe: o id enviado não é guardado | Enforced | `CreateAiRequestUseCase`; CHECK `team_id` no banco |
| Na auditoria não se apaga uma linha, e a única alteração é uma linha `PENDING` virar o status final (status, custo e instante de conclusão) | Enforced | trigger `audit_logs_guard` e `RESTRICT` nas chaves estrangeiras |
| Uma linha `PENDING` que não vira final é um pedido cujo processo parou; a reconciliação não existe | Open | Fora do MVA |

## Simuladores de Office e Dev

O contrato `ModelAdapter` recebe a tarefa e o texto depois da máscara. O preço usa o tamanho original. Os dois modelos usam as mesmas regras de negócio.

- **Resumo.** O segmentador `Intl.Segmenter` para português separa frases. A seleção considera posição, termos recorrentes, quantidades e valores financeiros, reduz repetições e mantém a ordem original. O limite é de 80% do texto, com até três frases e 540 caracteres no Lite, cinco e 950 no Pro. Se nenhuma frase completa couber, o usuário recebe orientação para ampliar o trecho.
- **Redação.** O simulador organiza a mensagem com saudação e espaço para assinatura. Padrões de pedido vago geram perguntas sobre informações ausentes. O corpo do rascunho tem limite de 1.400 caracteres.
- **Classificação.** O primeiro indicador reconhecido em português define a categoria na ordem reclamação, dúvida, solicitação e comunicado. A ausência de indicadores produz “Inconclusivo”. O resultado informa o termo que motivou a escolha.
- **Revisão.** O parser do TypeScript lê uma árvore sintática em memória, sem executar o trecho ou resolver módulos. As regras procuram laços crescentes com `<=` e leitura indexada da mesma coleção, leitura de `lista[lista.length]` e divisão pelo tamanho sem uma das guardas conhecidas. As verificações operam em nomes simples, mostram até seis achados e não analisam fluxo completo, tipos ou aliases. Comentários e literais não são tratados como instruções. Há risco de omissões e falsos positivos. O Pro inclui orientações adicionais. Uma falha de sintaxe ou trecho incompleto gera um aviso de escopo.

O TypeScript passou de dependência de desenvolvimento a dependência de execução, na mesma versão. O módulo da revisão é carregado sob demanda. Esse recurso aumenta o pacote da função. A resposta é texto simples e pode conter trechos mascarados do usuário. A máscara é limitada a formatos conhecidos de CPF e e-mail.

Para conectar um provedor no futuro, implementar `ModelAdapter` e adaptar a estimativa, liquidação e reconciliação de custo antes de habilitar chamadas externas. Repetir os evals e registrar a versão do modelo e os parâmetros da execução.

## 4. Perguntas em aberto

- [ ] 
