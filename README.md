# Órbita Gateway API

> Gateway de IA da plataforma Órbita: autentica o usuário, roteia cada pedido para um entre dois modelos, aplica o orçamento mensal por equipe e audita o uso, com isolamento por tenant.

API REST executando no AWS Lambda. Os conceitos de negócio estão descritos em [docs/DOMAIN.md](docs/DOMAIN.md).

**Stack:** TypeScript · Express 4 · Zod · tsyringe · Prisma 7 (PostgreSQL) · Vitest · AWS Lambda (Serverless Framework).

## Início rápido

Requisitos: Node.js 24 (veja `.nvmrc`), npm e Docker (ou qualquer banco PostgreSQL sob seu controle).

```bash
npm install
```

Crie o `.env` a partir de [`.env.example`](.env.example) (defina `API_KEY`, `JWT_SECRET` e, para os dados de demonstração, `SEED_PASSWORD`; as URLs do banco já correspondem ao banco do Docker). Depois inicie o banco:

```bash
docker compose up -d
```

```bash
npm run prisma:generate
```

```bash
npm run prisma:migrate:dev
```

Para criar os dados de demonstração (dois tenants com equipes, um administrador e um membro em cada, todos com a senha de `SEED_PASSWORD`):

```bash
npm run seed
```

```bash
npm run dev
```

A API escuta em `http://localhost:<PORT>/v1/api`. `GET /health` é público; toda outra requisição precisa do header `x-api-key: <API_KEY>`.

Defina `DOCS_ENABLED=true` para servir o Swagger UI em `http://localhost:<PORT>/docs`. A documentação é servida apenas pelo servidor local.

Configuração completa, comandos, migrations e fluxo de trabalho: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Git hooks

Hooks versionados em `.githooks/` bloqueiam commits diretos em `main` e `develop`, e pushes que atualizam ou apagam essas branches. O `npm install` os ativa apontando `core.hooksPath` para essa pasta. Para ativá-los manualmente, rode `git config core.hooksPath .githooks`.

Eles são uma proteção local: `--no-verify` os ignora. A proteção de branch no remoto é a barreira de verdade.

## Verificações

```bash
npm run lint
```

```bash
npm run check:ts
```

```bash
npm run test:run
```

Os testes de integração precisam do banco do Docker (`docker compose up -d`) e do `TEST_DATABASE_URL` de `.env.example`:

```bash
npm run test:integration
```

O CI executa as mesmas verificações, mais os testes de integração contra um service container de PostgreSQL, em pull requests para `develop`/`main` e antes de todo deploy.

## Deploy

Um push para `develop` faz o deploy do stage `dev`; um push para `main` faz o deploy de `prod` (GitHub Actions + Serverless). As migrations de banco pendentes são aplicadas pelo pipeline no stage de destino antes do deploy. Os environments, variáveis e secrets necessários do GitHub estão listados em [docs/DEVELOPMENT.md §11](docs/DEVELOPMENT.md#11-deploy).

## Documentação

| Documento | Finalidade |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Como um assistente de IA opera neste repositório. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Como o sistema é construído hoje. |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Configuração, comandos, guias passo a passo e armadilhas. |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | As regras que o código novo segue. |
| [docs/SERVERLESS.md](docs/SERVERLESS.md) | Rodando no Lambda: trade-offs e a checklist antes da produção. |
| [docs/SECURITY.md](docs/SECURITY.md) | O que é protegido, os limites da API key e o que adicionar. |
| [docs/adr/](docs/adr/README.md) | Architecture decision records. |
| [docs/DOMAIN.md](docs/DOMAIN.md) | Conceitos e regras de negócio. |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | Toda tabela, coluna, constraint e enum do banco de dados. |

## Licença

[MIT](LICENSE)
