# Data Model

Every table, column, constraint and enum of the database, as the code has them today. The schema is [`schema.prisma`](../src/services/database/prisma/schema.prisma) and the migrations are next to it; this document is the reading version. For what the tables mean, see [DOMAIN.md](DOMAIN.md).

[`docs-coverage.spec.ts`](../src/__tests__/docs-coverage.spec.ts) fails when a model, a column or an enum value is missing here. What each row says is reviewed by hand, so update this file in the same change as `schema.prisma` and its migration.

## Conventions

- Database: PostgreSQL.
- Tables are plural snake_case (`@@map`) and multi-word columns are snake_case (`@map`).
- Every table has `id` (cuid), `created_at` and `updated_at`.
- A "Null" of `yes` means the column accepts `NULL`.

## How to describe a model

For each model, add a section with the heading ``### `<Model>` (`<table>`)`` and one row per column in the form ``| `<field>` | `<column>` | ...``, followed by its constraints, indexes and foreign keys (with their `ON DELETE` and `ON UPDATE`). A CHECK constraint that only the migration declares goes in the same list. For each enum, add a row to the table below with every value in backticks.

## Enums

| Enum | Values | Used by |
| --- | --- | --- |

## Tables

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
