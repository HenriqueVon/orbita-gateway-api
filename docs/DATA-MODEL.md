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

## Tabelas

<!-- @template:example:start -->
### `Example` (`examples`)

| Field | Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `id` | `id` | text | no | `cuid()` | primary key |
| `name` | `name` | VarChar(100) | no |  | unique |
| `description` | `description` | VarChar(255) | yes |  |  |
| `createdAt` | `created_at` | timestamp(3) | no | `now()` |  |
| `updatedAt` | `updated_at` | timestamp(3) | no |  |  |

Constraints and indexes:

- unique on `name`
<!-- @template:example:end -->
