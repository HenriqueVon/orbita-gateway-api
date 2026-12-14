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
