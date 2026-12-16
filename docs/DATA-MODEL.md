# Modelo de dados

Toda tabela, coluna, constraint e enum do banco de dados, como o código os tem hoje. O schema é o [`schema.prisma`](../src/services/database/prisma/schema.prisma) e as migrations ficam ao lado dele; este documento é a versão de leitura. Para o que as tabelas significam, veja [DOMAIN.md](DOMAIN.md).

O [`docs-coverage.spec.ts`](../src/__tests__/docs-coverage.spec.ts) falha quando um model, uma coluna ou um valor de enum está ausente aqui. O que cada linha diz é revisado à mão, então atualize este arquivo na mesma mudança do `schema.prisma` e da sua migration.

## Convenções

- Banco de dados: PostgreSQL.
- As tabelas são snake_case no plural (`@@map`) e as colunas com mais de uma palavra são snake_case (`@map`).
- Toda tabela tem `id` (cuid), `created_at` e `updated_at`.
- Um "Null" igual a `yes` significa que a coluna aceita `NULL`.

## Como descrever um model

Para cada model, adicione uma seção com o título ``### `<Model>` (`<table>`)`` e uma linha por coluna no formato ``| `<field>` | `<column>` | ...``, seguida das suas constraints, índices e chaves estrangeiras (com seus `ON DELETE` e `ON UPDATE`). Uma constraint CHECK que só a migration declara entra na mesma lista. Para cada enum, adicione uma linha à tabela abaixo com todos os valores entre crases.

## Enums

| Enum | Values | Used by |
| --- | --- | --- |
| `UserRole` | `MEMBER`, `TENANT_ADMIN` | `User.role`: só `TENANT_ADMIN` lê a auditoria do próprio tenant |
| `AuditStatus` | `PENDING`, `SUCCESS`, `BUDGET_EXCEEDED`, `BUDGET_NOT_CONFIGURED`, `MODEL_TIMEOUT`, `MODEL_ERROR`, `TEAM_ACCESS_DENIED` | `AuditLog.status`: o resultado do pedido. `PENDING` é o único estado que muda, uma vez, para um dos outros |

## Tabelas

### `Tenant` (`tenants`)

Uma empresa cliente. Os seus usuários, equipes, orçamentos e auditoria ficam isolados dos de outro tenant.

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `name` | `name` | VarChar(100) | no |  | unique |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- unique on `name`

### `User` (`users`)

Uma pessoa que entra no Gateway. Pertence a um único tenant.

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `tenantId` | `tenant_id` | text | no |  | FK → `tenants.id` |
| `email` | `email` | VarChar(254) | no |  | unique; guardado sem espaços e em minúsculas |
| `name` | `name` | VarChar(100) | no |  |  |
| `passwordHash` | `password_hash` | VarChar(255) | no |  | Argon2id no formato codificado; nunca sai da API |
| `role` | `role` | `UserRole` | no | `MEMBER` |  |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- unique on `email`
- unique on (`id`, `tenant_id`): alvo da chave estrangeira composta de `team_members`
- index on `tenant_id`
- FK `tenant_id` → `tenants.id`, `ON DELETE RESTRICT`, `ON UPDATE CASCADE`

### `Team` (`teams`)

Uma equipe de um tenant. O orçamento mensal será por equipe.

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `tenantId` | `tenant_id` | text | no |  | FK → `tenants.id` |
| `name` | `name` | VarChar(100) | no |  | único no tenant |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- unique on (`tenant_id`, `name`)
- unique on (`id`, `tenant_id`): alvo da chave estrangeira composta de `team_members`
- FK `tenant_id` → `tenants.id`, `ON DELETE RESTRICT`, `ON UPDATE CASCADE`

### `TeamMember` (`team_members`)

A participação de um usuário em uma equipe. As duas chaves estrangeiras compostas usam o mesmo `tenant_id`, então o banco recusa um usuário em uma equipe de outro tenant.

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `tenantId` | `tenant_id` | text | no |  | parte das duas chaves estrangeiras |
| `teamId` | `team_id` | text | no |  | FK (`team_id`, `tenant_id`) → `teams` |
| `userId` | `user_id` | text | no |  | FK (`user_id`, `tenant_id`) → `users` |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- unique on (`team_id`, `user_id`)
- index on `user_id`
- FK (`team_id`, `tenant_id`) → `teams` (`id`, `tenant_id`), `ON DELETE CASCADE`, `ON UPDATE CASCADE`
- FK (`user_id`, `tenant_id`) → `users` (`id`, `tenant_id`), `ON DELETE CASCADE`, `ON UPDATE CASCADE`

### `Session` (`sessions`)

Um login. O refresh token é `<id>.<segredo>`; só o SHA-256 do segredo é guardado, e cada refresh o substitui.

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `userId` | `user_id` | text | no |  | FK → `users.id` |
| `refreshTokenHash` | `refresh_token_hash` | VarChar(64) | no |  | SHA-256 em hexadecimal do segredo atual |
| `expiresAt` | `expires_at` | timestamp(3) | no |  | fim absoluto da sessão; o refresh não o estende |
| `revokedAt` | `revoked_at` | timestamp(3) | yes |  | logout, logout-all ou reuso detectado |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- index on `user_id`
- FK `user_id` → `users.id`, `ON DELETE CASCADE`, `ON UPDATE CASCADE`

### `RateLimitCounter` (`rate_limit_counters`)

Contadores de janela fixa do limite de logins com falha. A chave é o SHA-256 do valor contado e da janela, então nenhum e-mail é guardado.

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `key` | `key` | VarChar(64) | no |  | unique |
| `count` | `count` | integer | no | `0` |  |
| `expiresAt` | `expires_at` | timestamp(3) | no |  | fim da janela |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- unique on `key`
- index on `expires_at`

### `TeamBudget` (`team_budgets`)

O limite mensal de uma equipe, em centavos inteiros. Uma equipe sem linha aqui não tem orçamento, e os seus pedidos são recusados.

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `tenantId` | `tenant_id` | text | no |  | parte da chave estrangeira composta |
| `teamId` | `team_id` | text | no |  | unique; FK (`team_id`, `tenant_id`) → `teams` |
| `monthlyLimitCents` | `monthly_limit_cents` | integer | no |  | `CHECK > 0` |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- unique on `team_id`
- unique on (`team_id`, `tenant_id`)
- index on `tenant_id`
- CHECK `monthly_limit_cents > 0` (na migration; o schema do Prisma não o expressa)
- FK (`team_id`, `tenant_id`) → `teams` (`id`, `tenant_id`), `ON DELETE CASCADE`, `ON UPDATE CASCADE`

### `TeamBudgetUsage` (`team_budget_usages`)

O que uma equipe gastou em um mês UTC, em centavos inteiros. Cada pedido reserva o seu custo com um UPDATE condicional que se recusa a passar do limite ([ADR 0008](adr/0008-budget-reservation-with-a-conditional-update.md)).

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key; a linha criada pela reserva usa um UUID |
| `teamId` | `team_id` | text | no |  | FK → `team_budgets.team_id` |
| `periodStart` | `period_start` | date | no |  | primeiro dia do mês UTC |
| `usedCents` | `used_cents` | integer | no | `0` | `CHECK >= 0` |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  | gravado com `now()` pelos comandos da reserva |

Constraints and indexes:

- unique on (`team_id`, `period_start`)
- CHECK `used_cents >= 0` (na migration)
- FK `team_id` → `team_budgets.team_id`, `ON DELETE CASCADE`, `ON UPDATE CASCADE`

### `AuditLog` (`audit_logs`)

Uma linha por pedido ao Gateway: quem pediu, para qual equipe, quando, qual modelo, o custo e o resultado, nunca o prompt nem a resposta. Nenhuma linha é apagada, e a única alteração aceita é a conclusão de uma linha `PENDING` (status, custo e instante de conclusão); as recusas já nascem finais ([ADR 0009](adr/0009-audit-trail-written-in-two-steps.md)).

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `tenantId` | `tenant_id` | text | no |  | FK → `tenants`; parte das chaves compostas |
| `teamId` | `team_id` | text | yes |  | nulo só em `TEAM_ACCESS_DENIED`: o id que o chamador enviou não é gravado |
| `userId` | `user_id` | text | no |  | quem pediu |
| `status` | `status` | `AuditStatus` | no |  |  |
| `taskType` | `task_type` | varchar(20) | no |  | `classify`, `summarize`, `draft` ou `review-code` |
| `model` | `model` | varchar(30) | yes |  | nulo quando o pedido foi recusado antes do roteamento |
| `complexity` | `complexity` | integer | yes |  | a complexidade calculada pelo roteador |
| `inputLength` | `input_length` | integer | no |  | só o tamanho da entrada, `CHECK >= 0` |
| `costCents` | `cost_cents` | integer | no | `0` | a reserva enquanto `PENDING`; depois, o que foi cobrado (0 se recusado ou devolvido) |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` | o instante do pedido, em UTC |
| `completedAt` | `completed_at` | timestamp(3) | yes |  | nulo só enquanto `PENDING` |

Constraints and indexes:

- index on (`tenant_id`, `created_at` DESC, `id` DESC): a leitura paginada do tenant
- index on `team_id`
- index on `user_id`
- FK `tenant_id` → `tenants`, `ON DELETE RESTRICT`
- FK (`team_id`, `tenant_id`) → `teams` (`id`, `tenant_id`), `ON DELETE RESTRICT`: com `team_id` nulo a chave não é conferida
- FK (`user_id`, `tenant_id`) → `users` (`id`, `tenant_id`), `ON DELETE RESTRICT`
- CHECK `(status = 'PENDING') = (completed_at IS NULL)` (na migration)
- CHECK `(team_id IS NULL) = (status = 'TEAM_ACCESS_DENIED')` (na migration)
- CHECK `cost_cents >= 0 AND input_length >= 0 AND (complexity IS NULL OR complexity >= 0)` (na migration)
- trigger `audit_logs_guard` (na migration): recusa `DELETE` e recusa `UPDATE` de uma linha que não está `PENDING` ou que muda qualquer coluna além de `status`, `cost_cents` e `completed_at`. `TRUNCATE` não é coberto, para o banco de testes poder ser reiniciado.

