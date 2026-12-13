<!-- @template:only:start -->
# template-nodejs-express-lambda-prisma-api

[![CI](https://github.com/HenriqueVon/template-nodejs-express-lambda-prisma-api/actions/workflows/deploy.yml/badge.svg)](https://github.com/HenriqueVon/template-nodejs-express-lambda-prisma-api/actions/workflows/deploy.yml)
[![CodeQL](https://github.com/HenriqueVon/template-nodejs-express-lambda-prisma-api/actions/workflows/codeql.yml/badge.svg)](https://github.com/HenriqueVon/template-nodejs-express-lambda-prisma-api/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Um ponto de partida pensado para produção para APIs REST no **AWS Lambda**: Node.js 24, TypeScript, Express, Zod, tsyringe e Prisma 7 sobre PostgreSQL. Crie um projeto, rode um comando e comece com uma arquitetura em camadas, um documento OpenAPI testado, CI/CD e convenções escritas já prontos.

[**Use este template**](https://github.com/HenriqueVon/template-nodejs-express-lambda-prisma-api/generate) · [**Veja a documentação da API**](https://henriquevon.github.io/template-nodejs-express-lambda-prisma-api/) (Swagger UI estático do módulo de exemplo)

## Por que é útil

- **Um fluxo claro em todo módulo.** rota → validação com Zod → controller → use case → repositório → Prisma. Cada camada tem uma única função, e as regras estão escritas em [docs/CONVENTIONS.md](docs/CONVENTIONS.md).
- **Documentação que não se desatualiza.** Testes verificam o documento OpenAPI contra as rotas do Express, o modelo do Prisma, os corpos de erro e o pipeline real de requisições. Uma mudança em uma rota sem a documentação correspondente quebra o build.
- **Testado contra um banco de dados real.** Além dos testes unitários rápidos, uma suíte de integração executa os repositórios e a API inteira em PostgreSQL (localmente com Docker Compose, no CI com um service container) e confere que as migrations produzem exatamente o `schema.prisma`.
- **Feito para o Lambda, não apenas implantado nele.** Um pool de banco pequeno e configurável por container, um throttle na API, logs JSON estruturados e um request id igual ao do API Gateway. Os trade-offs estão escritos em [docs/SERVERLESS.md](docs/SERVERLESS.md).
- **Decisões, não apenas código.** Seis [architecture decision records](docs/adr/README.md) explicam por que Express, por que use cases e repositórios, por que Prisma, por que um único Lambda e quanto cada escolha custa.
- **Um comando para começar.** `npm run init -- --name orders-api` renomeia o serviço em todos os lugares, cria o `.env` com uma API key aleatória e pode remover o módulo de exemplo.
- **Um módulo de referência.** `src/modules/example` é um CRUD completo com use case, rota e testes de contrato, para copiar ao adicionar um recurso.
- **Pipeline de deploy incluído.** O GitHub Actions executa lint, checagem de tipos e testes, aplica as migrations do Prisma e faz o deploy na AWS com o Serverless Framework, por ambiente, por meio de uma role OIDC.
- **Pronto para trabalho assistido por IA.** `CLAUDE.md` e `docs/` dão a um assistente, ou a uma pessoa nova no time, a arquitetura, as convenções e as verificações a executar.

## Como usar

1. Clique em **Use this template** (ou copie esta pasta).
2. Rode `npm run init -- --name orders-api` (adicione `--remove-example` para começar sem o módulo de exemplo).
3. Rode `docker compose up -d` (um PostgreSQL local), depois `npm install`, `npm run prisma:generate`, `npm run prisma:migrate:dev` e `npm run dev`.

Todas as opções, as decisões por trás do template e como evoluí-lo estão em [TEMPLATE.md](TEMPLATE.md).

## Os primeiros minutos, com saída real

Como é criar um projeto chamado `orders-api`. A saída abaixo foi copiada de uma execução real, com os cortes marcados; seus tempos serão diferentes, e o `npm install` foi omitido porque só baixa pacotes.

<details>
<summary>Criar o projeto, iniciar o banco, aplicar as migrations e rodar os testes</summary>

**1. Crie o projeto a partir do template**

```text
$ npm run init -- --name orders-api

Project "orders-api" (Orders API) is ready.
The example module was kept: delete it when you no longer need it as a reference.
.env was created from .env.example with a generated API_KEY. Its database URLs match docker-compose.yml.

Next steps:
  1. npm install
  2. docker compose up -d         (local PostgreSQL; or point DATABASE_URL and SHADOW_DATABASE_URL in .env to yours)
  3. npm run prisma:generate
  4. npm run prisma:migrate:dev   (applies the migrations to your local database)
  5. npm run dev                  (http://localhost:3000/health, docs at /docs)
  6. npm run lint && npm run check:ts && npm run test:run

Before the first deploy: set the AWS_ROLE_ARN and AWS_REGION variables, and the DATABASE_URL,
DIRECT_DATABASE_URL and API_KEY secrets, in the dev and prd GitHub environments.
```

**2. Inicie um PostgreSQL local** (ele cria os bancos da aplicação, shadow e de teste)

```text
$ docker compose up -d
 Network orders-api_default  Creating
 Network orders-api_default  Created
 Volume "orders-api_db-data"  Creating
 Volume "orders-api_db-data"  Created
 Container orders-api-db  Creating
 Container orders-api-db  Created
 Container orders-api-db  Starting
 Container orders-api-db  Started
```

**3. Aplique as migrations** (as linhas sobre a configuração do Prisma e o aviso de atualização foram cortadas)

```text
$ npm run prisma:migrate:dev

Applying migration `20260101000000_create_table_examples`

The following migration(s) have been applied:

migrations/
  └─ 20260101000000_create_table_examples/
    └─ migration.sql

Your database is now in sync with your schema.
```

**4. Rode os testes unitários** (não precisam de banco; a lista de arquivos foi cortada)

```text
$ npm run test:run

 Test Files  17 passed (17)
      Tests  107 passed (107)
   Duration  3.11s (transform 2.29s, setup 8.28s, import 11.67s, tests 1.19s, environment 4ms)
```

**5. Rode os testes de integração** (contra o banco do passo 2; a lista de arquivos foi cortada)

```text
$ npm run test:integration

 Test Files  2 passed (2)
      Tests  26 passed (26)
   Duration  15.70s (transform 295ms, setup 241ms, import 810ms, tests 860ms, environment 0ms)
```

A maior parte dos 15 segundos vai para aplicar as migrations e conferir que elas produzem exatamente o `schema.prisma`. Depois, `npm run dev` inicia a API, e a próxima seção mostra uma requisição.

</details>

## Como uma requisição flui

```mermaid
flowchart LR
  req["HTTP request"] --> key["API key check"]
  key --> val["Route + Zod validation"]
  val --> ctrl["Controller"]
  ctrl --> uc["Use case: business rules"]
  uc --> repo["Repository"]
  repo --> db[("PostgreSQL")]
  key -. "401 / 403" .-> err["errorHandler"]
  val -. "400" .-> err
  uc -. "AppError: 404 / 409" .-> err
```

`GET /health` é a única rota pública. Um controller nunca contém lógica de negócio, um use case nunca toca o Prisma, e só o repositório fala com o banco de dados.

## Experimente

Com o servidor rodando (`npm run dev`) e a `API_KEY` do seu `.env`:

```bash
curl -X POST http://localhost:3000/v1/api/examples \
  -H "x-api-key: $API_KEY" -H "content-type: application/json" \
  -d '{"name": "First example", "description": "A record used to show the pattern of a module"}'
```

```json
{
  "id": "cm1234567890abcdefghijkl",
  "name": "First example",
  "description": "A record used to show the pattern of a module",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

A mesma requisição sem `x-api-key` responde `401 {"message":"Missing x-api-key header","code":"UNAUTHORIZED"}`, e um nome com menos de 3 caracteres responde `400` com a lista dos campos inválidos. Toda resposta acima faz parte do documento OpenAPI, que os testes comparam com o comportamento real.

Toda resposta traz um header `x-request-id`, e o servidor escreve uma linha JSON por requisição com o mesmo id. Estas são as linhas de uma chamada que falhou e de uma que deu certo, como o servidor as imprimiu:

```json
{"time":"2026-11-23T12:13:59.213Z","level":"info","event":"http_request","requestId":"60533a06-c764-411f-8415-3280c1d2bf54","method":"POST","path":"/v1/api/examples","status":201,"durationMs":156.1}
{"time":"2026-11-23T12:13:59.217Z","level":"warn","event":"app_error","requestId":"d66932b9-8a0c-47a8-b48f-2fd30f6e24c9","status":409,"code":"CONFLICT","message":"Example name already exists!","method":"POST","path":"/v1/api/examples"}
```

## Notas de design

| Leia | Para aprender |
|---|---|
| [docs/adr/](docs/adr/README.md) | Por que cada fundação foi escolhida, as alternativas e o que ela custa |
| [docs/SERVERLESS.md](docs/SERVERLESS.md) | Cold starts, conexões com o banco, concorrência, limites e quando não usar o Lambda |
| [docs/SECURITY.md](docs/SECURITY.md) | O que a API key garante, o que não garante e o que adicionar antes de usar dados reais |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | O ciclo de vida da requisição, as camadas e a estratégia de testes |

## O que há dentro

```
src/
├── app.ts  handler.ts  local.ts  routes.ts     Express app, Lambda handler, local server
├── config/                                      typed environment variables
├── shared/                                      errors, middlewares, DI container, shared schemas
├── services/database/prisma/                    schema and migrations
├── docs/openapi/                                OpenAPI registry, document and its tests
└── modules/example/                             reference CRUD: routes, use cases, repository, tests
```

| Preocupação | Escolha |
|---|---|
| Runtime | Node.js 24, AWS Lambda atrás de uma HTTP API, empacotado com esbuild |
| Web | Express 4 via `serverless-http` |
| Validação e docs | Zod 4 e `zod-to-openapi`, Swagger UI no servidor local |
| Injeção de dependência | tsyringe |
| Dados | Prisma 7 com o adapter `pg`, PostgreSQL |
| Testes | Vitest e Supertest |
| CI/CD | GitHub Actions e Serverless Framework |

---

*Abaixo está o README com o qual todo projeto novo começa; `npm run init` substitui tudo que está acima desta linha.*

<!-- @template:only:end -->
# My Service API

> Uma frase sobre o que este serviço faz. Substitua esta linha.

API REST executando no AWS Lambda. Os conceitos de negócio estão descritos em [docs/DOMAIN.md](docs/DOMAIN.md).

**Stack:** TypeScript · Express 4 · Zod · tsyringe · Prisma 7 (PostgreSQL) · Vitest · AWS Lambda (Serverless Framework).

## Início rápido

Requisitos: Node.js 24 (veja `.nvmrc`), npm e Docker (ou qualquer banco PostgreSQL sob seu controle).

```bash
npm install
```

Crie o `.env` a partir de [`.env.example`](.env.example) (defina `API_KEY`; as URLs do banco já correspondem ao banco do Docker). Depois inicie o banco:

```bash
docker compose up -d
```

```bash
npm run prisma:generate
```

```bash
npm run prisma:migrate:dev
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
