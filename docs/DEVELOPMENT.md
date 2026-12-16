# Guia de desenvolvimento do Órbita Gateway API

Como trabalhar neste repositório usando os padrões que o código já segue. Ele complementa o [ARCHITECTURE.md](ARCHITECTURE.md), que descreve *o que* é a arquitetura, e o [CONVENTIONS.md](CONVENTIONS.md), que lista as regras.

---

## 1. Primeiros passos

### Requisitos locais

| Requisito | Notas |
|---|---|
| **Node.js 24** | `.nvmrc`, o CI (`node-version: 24`) e o runtime do Lambda (`nodejs24.x`) concordam. |
| **npm** | O `package-lock.json` é commitado e o CI instala com `npm ci`. |
| **PostgreSQL** | `docker compose up -d` inicia um PostgreSQL 17 local (`docker-compose.yml`) com os três bancos para os quais o `.env.example` aponta: o banco da aplicação, o banco shadow do `prisma migrate dev` e o banco `_test` dos testes de integração. A porta é vinculada a `127.0.0.1`. Se a porta 5432 estiver ocupada na sua máquina, defina `DB_PORT` no `.env` e use a mesma porta nas três URLs. Qualquer outro PostgreSQL também funciona (crie você mesmo os bancos shadow e de teste). `docker compose down` o para e mantém os dados; `docker compose down -v` também apaga os dados. Os bancos extras só são criados quando o volume de dados é criado: para um volume que já existe, rode os comandos `CREATE DATABASE` de `docker/initdb/01-shadow-database.sql` com `docker compose exec db psql -U user -d orbita_gateway_api`. |

### Instalar e configurar

```bash
npm install
```

Crie o `.env` a partir de [`.env.example`](../.env.example) e defina `API_KEY` com um valor longo e aleatório. O `.env` é ignorado pelo git; o `.env.example` é commitado.

| Variável | Lida por | Obrigatória? | Notas |
|---|---|---|---|
| `NODE_ENV` | `config/env.ts`, `serverless.yml` | opcional (padrão `development`) | `development` habilita o log de queries do Prisma. `production` desabilita o `/docs`. |
| `PORT` | `config/env.ts` | opcional (padrão `3000`) | Usada pelo `npm run dev`. |
| `API_KEY` | `config/env.ts` | **obrigatória**, pelo menos 16 caracteres | Os clientes a enviam como `x-api-key`. Use um valor longo e aleatório; a aplicação não inicia com um menor. |
| `JWT_SECRET` | `config/env.ts` | **obrigatória**, pelo menos 32 caracteres | Assina os tokens de acesso (HS256). Use um valor longo e aleatório; trocá-lo invalida todo token de acesso emitido, e os usuários renovam pelo refresh. |
| `ACCESS_TOKEN_TTL_SECONDS` | `config/env.ts` | opcional (padrão `900`, de 60 a 3600) | Tempo de vida do token de acesso. |
| `SESSION_TTL_SECONDS` | `config/env.ts` | opcional (padrão `604800`, de 3600 a 2592000) | Tempo de vida da sessão. O refresh não o estende. |
| `ROUTING_COMPLEXITY_THRESHOLD` | `config/env.ts` | opcional (padrão `3`, de 1 a 10) | Complexidade a partir da qual um pedido vai para o modelo avançado. Veja o [DOMAIN.md](DOMAIN.md#32-pedidos-à-ia). |
| `ADAPTER_TIMEOUT_MS` | `config/env.ts` | opcional (padrão `10000`, de 50 a 60000) | Quanto um modelo pode demorar antes de o pedido falhar com `504` e a reserva de orçamento ser devolvida. Os testes de integração usam `300`. |
| `SEED_PASSWORD` | `src/scripts/seed.ts` | usada pelo `npm run seed` | Senha de todo usuário de demonstração, com pelo menos 12 caracteres. O seed também cria os orçamentos de demonstração; rodá-lo de novo redefine os limites, nunca o que as equipes já gastaram no mês. Não é lida pela aplicação e nunca é impressa. |
| `DATABASE_URL` | `config/env.ts`, `prisma.config.ts` | **obrigatória** | A inicialização da aplicação falha sem ela. |
| `SHADOW_DATABASE_URL` | `prisma.config.ts` | usada pela CLI do Prisma | Necessária para o `prisma migrate dev`. Não é lida pela aplicação. |
| `TEST_DATABASE_URL` | `src/test/integration/` | usada pelo `npm run test:integration` | Um banco cujo nome termina em `_test`: os testes esvaziam todas as tabelas e recusam qualquer outro nome. Não é lida pela aplicação. |
| `DB_POOL_MAX` | `config/env.ts`, `serverless.yml` | opcional (padrão `2`, de 1 a 20) | Conexões que o pool de banco de um processo pode abrir. No Lambda cada container tem o seu próprio pool: leia o [SERVERLESS.md](SERVERLESS.md#conexões-com-o-banco-de-dados) antes de aumentá-la. |
| `DOCS_ENABLED` | `config/env.ts` | opcional (padrão `false`) | `true` serve o Swagger UI em `/docs` (apenas quando `NODE_ENV !== 'production'`). Ela não é repassada ao Lambda. |
| `DB_PORT` | `docker-compose.yml` | opcional (padrão `5432`) | Porta do host do banco do Docker. Não é lida pela aplicação. |

O `config/env.ts` valida toda variável com Zod quando o app carrega. Um valor inválido interrompe a inicialização com uma única mensagem que lista todos os problemas (nunca os valores). Um valor vazio conta como não definido. O `config/env.ts` e o `prisma.config.ts` importam `dotenv/config`, então o `.env` é carregado automaticamente.

### Prisma e o banco de dados

```bash
npm run prisma:generate
```

```bash
npm run prisma:migrate:dev
```

O `prisma generate` também é necessário antes da checagem de tipos e dos testes: o código importa tipos de model de `@prisma/client`. O CI o executa primeiro.

### Rodar localmente

**Servidor Express (trabalho do dia a dia)**

```bash
npm run dev
```

Executa `tsc --noEmit --watch` e `tsx watch src/local.ts` juntos: erros de tipo ao vivo e reinício a cada mudança. Escuta em `PORT`. É a única forma de obter o Swagger UI.

**Serverless Offline (emulação do Lambda)**

```bash
npm run offline
```

Executa `serverless offline` com o [`src/handler.ts`](../src/handler.ts) na porta 3000. Ele não serve o `/docs`.

Quem usa o VS Code tem uma configuração de execução, **"Debug (tsx watch local.ts)"**, em [`.vscode/launch.json`](../.vscode/launch.json).

Todos os endpoints da API ficam em `/v1/api/...` e precisam do header `x-api-key: <API_KEY>`. O `GET /health` é público.

---

## 2. Comandos comuns

| Tarefa | Comando | Notas |
|---|---|---|
| Instalar | `npm install` (CI: `npm ci`) | |
| Iniciar / parar o banco local | `docker compose up -d` / `docker compose down` | Veja a [§1](#1-primeiros-passos). |
| Rodar localmente | `npm run dev` | Express com watch e checagem de tipos. |
| Exportar o documento OpenAPI | `npm run docs:openapi -- <file>` | Escreve o documento em JSON (padrão `openapi.json`, ignorado pelo git), para clientes de API ou Postman. |
| Rodar como Lambda | `npm run offline` | |
| Lint / correção | `npm run lint` / `npm run lint:fix` | O CI executa o `lint`. |
| Checagem de tipos | `npm run check:ts` | O CI a executa. |
| Testes, uma execução | `npm run test:run` | A suíte unitária, sem banco. O que o job `validate` executa. |
| Testes de integração | `npm run test:integration` | Repositórios e a API inteira em PostgreSQL. Precisa de `docker compose up -d` e `TEST_DATABASE_URL`. O que o job `integration` executa. |
| Testes, filtrados | `npm run test:run -- <path-or-pattern>` | Exemplo: `npm run test:run -- src/modules/audit`. `-t "<name>"` filtra pelo nome do teste. |
| Testes, watch | `npm run test` / `npm run test:watch` | O `npm run test` inicia o modo watch em um terminal interativo: não o use em scripts. |
| Rodar os evals | `npm run evals` | Passa os casos de `src/evals/datasets/` pelo roteador e pelos adapters simulados, sem banco, sem orçamento e sem `.env`, e escreve o relatório em `evals/results/`. Veja o `EVALS.md` do `orbita-product-docs`. |
| Auditar as dependências de produção | `npm run audit:prod` | `npm audit --omit=dev`. Ele reporta; não bloqueia o CI. Veja a [§14](#14-armadilhas-comuns), armadilha 24. |
| Gerar o client do Prisma | `npm run prisma:generate` | Depois da instalação e depois de toda mudança no `schema.prisma`. |
| Criar/aplicar migration de dev | `npm run prisma:migrate:dev -- --name <name>` | Veja a [§6](#6-alterando-o-banco-de-dados). Escreve no seu banco de dados. |
| Aplicar migrations (modo deploy) | `npm run prisma:migrate:prod` | `prisma migrate deploy`; o pipeline o executa. |
| Prisma Studio | `npm run prisma:studio` | |
| Deploy / logs / remoção | `npm run deploy:<stage>` / `logs:<stage>` / `remove:<stage>` | Precisam de credenciais da AWS. Normalmente o pipeline faz o deploy; o `remove` é destrutivo. |

Não há script `build` (o empacotamento acontece dentro do `serverless deploy`) nem ferramenta de cobertura.

---

## 3. Estrutura do repositório

```
.
├── CLAUDE.md  README.md  docs/          documentation (docs/adr/ holds the decision records)
├── .github/workflows/deploy.yml         validate + integration → migrate → deploy
├── .github/dependabot.yml               weekly dependency updates, grouped
├── docker-compose.yml  docker/initdb/   local PostgreSQL and its shadow database
├── serverless.yml                       Lambda, HTTP API, esbuild
├── prisma.config.ts                     Prisma CLI: schema, migrations, URLs
├── eslint.config.mjs  tsconfig.json
├── vitest.config.ts  vitest.integration.config.ts    unit and integration test configuration
├── evals/results/                       reports of `npm run evals`, kept as evidence
└── src/
    ├── app.ts  handler.ts  local.ts  routes.ts
    ├── config/        env.ts (validated with Zod), zod-openapi.ts
    ├── shared/        container, errors, http (adapter + middlewares), logging, dtos, schemas, security, types
    ├── services/database/prisma/        client, schema.prisma, migrations/
    ├── docs/openapi/  registry, responses, tags, modules, document, export, openapi.routes, __tests__/
    ├── modules/       one folder per resource (see example/)
    ├── evals/         datasets, router and quality runners, rubric and report of `npm run evals`
    └── test/          setup.ts, integration/ (global setup, database helpers)
```

---

## 4. Como adicionar um novo módulo

O template trazia um módulo CRUD de exemplo, removido na S0. A referência hoje é o `src/modules/audit`, o menor módulo completo: rota, controller, use case, repositório com a sua interface e o seu token, schemas Zod, OpenAPI e specs unitárias e de integração. Para um caso de uso com transação e chamada externa, veja o `src/modules/ai-request`. Substitua `<m>` (kebab-case), `<Module>` (PascalCase), `<module>` (camelCase) e `<MODULE>` (UPPER_SNAKE) como em [CONVENTIONS.md §3](CONVENTIONS.md#3-convenções-de-nomenclatura).

1. **Estrutura.** Crie `src/modules/<m>` com as mesmas pastas do `audit` (`dtos/`, `repositories/`, `schemas/`, `usecases/`, `__tests__/`) e os arquivos `<m>.routes.ts`, `<m>.controller.ts` e `<m>.openapi.ts`.
2. **Model e migration.** Adicione o model ao `schema.prisma`, depois siga a [§6](#6-alterando-o-banco-de-dados) para criar a migration e regenerar o client, e descreva-o em [DATA-MODEL.md](DATA-MODEL.md).
3. **Schemas e DTOs.** Defina os schemas de entrada em `schemas/` e o schema de resposta a partir do model do Prisma. Os DTOs seguem os schemas.
4. **Repositório.** Uma interface (`i<m>.repository.ts`), a implementação com o Prisma e o token (`<m>.tokens.ts`). Só o repositório acessa o banco.
5. **Use cases.** Coloque as regras de negócio nos use cases, que dependem da interface do repositório pelo token.
6. **Registros centrais** (quatro arquivos; esquecer um é o erro mais comum):
   - `src/shared/container/index.ts`: `container.registerSingleton<I<Module>Repository>(<MODULE>_REPOSITORY, <Module>Repository);`
   - `src/routes.ts`: `router.use(`${basePath}/<plural-path>`, <module>Route);` (um path mais específico antes do seu prefixo)
   - `src/docs/openapi/modules.ts`: `import '@modules/<m>/<m>.openapi';`
   - `src/docs/openapi/tags.ts`: a tag, correspondendo às `tags` das operações.
7. **Arquivo OpenAPI.** Paths, exemplos e respostas em `<m>.openapi.ts`, com `BearerAuth` nas operações que usam o `authenticateMiddleware`. Um módulo CRUD com rotas `/{id}` também entra na tabela `modules` do `openapi-contract.spec.ts`; hoje ela está vazia, porque nenhum módulo é CRUD.
8. **Testes.** Specs de use case e as duas de integração (`<m>.repository.integration.spec.ts` e `<m>.api.integration.spec.ts`): o repositório contra o PostgreSQL e o fluxo da API por HTTP.
9. **Verifique.** `npm run lint`, `npm run check:ts`, `npm run test:run` e `npm run test:integration` ([CONVENTIONS.md §18](CONVENTIONS.md#18-pull-request--definição-de-pronto)).

---

## 5. Como adicionar ou alterar um endpoint

1. Adicione ou altere o schema Zod (`schemas/`) e o DTO.
2. Adicione a rota em `<m>.routes.ts`: `validateRequest({ ... })` e depois `controllerAdapter(<Module>Controller, '<method>')`.
3. Adicione o método ao controller (o status no controller) e, para um comportamento novo, um use case exportado de `usecases/index.ts` e injetado no controller.
4. Adicione o método do repositório à interface e à implementação (escritas dentro do `prismaCall`).
5. Atualize o `<m>.openapi.ts`: path, requisição, resposta de sucesso, `400`, `404` quando há um `{id}`, `409` quando pode haver conflito, `...globalErrorResponses`.
6. Adicione testes e depois rode as verificações.

As specs do OpenAPI presumem as cinco operações CRUD por módulo (um `POST` responde 201, um `DELETE` 204). Uma rota fora desse formato, por exemplo `POST /orders/{id}/cancel` respondendo 200, exige que as specs sejam adaptadas: adicione uma exceção para o status de sucesso dela em `openapi-document.spec.ts` e cubra as respostas `409` e o exemplo dela nas specs do próprio módulo. Elas já a verificam contra as rotas do Express e as respostas de erro globais.

---

## 6. Alterando o banco de dados

1. Edite o `src/services/database/prisma/schema.prisma` (regras: [CONVENTIONS.md §16](CONVENTIONS.md#16-banco-de-dados-prisma-e-variáveis-de-ambiente)). Descreva todo novo model, coluna, valor de enum, CHECK, índice e chave estrangeira no [DATA-MODEL.md](DATA-MODEL.md); o `docs-coverage.spec.ts` falha quando um model, coluna ou valor de enum está ausente.
2. Crie a migration. Isso escreve no banco de `DATABASE_URL` e no seu banco shadow, então confirme o destino primeiro:
   ```bash
   npm run prisma:migrate:dev -- --name add_column_status_to_table_examples
   ```
3. Abra o `migration.sql` gerado e envolva-o em `BEGIN;` … `COMMIT;`. Nunca edite uma migration que já está commitada: crie uma nova.
4. `npm run prisma:generate`.
5. Atualize o schema de resposta, o exemplo de entidade no `<m>.openapi.ts`, os schemas de create/update e os testes. O `openapi-document.spec.ts` falha quando o schema de resposta e o model do Prisma diferem.
6. Mantenha a migration compatível com o código que ainda está implantado: o pipeline a aplica antes de o código novo ser publicado ([abaixo](#alterando-o-schema-sem-quebrar-a-versão-em-execução)).
7. Verifique o efeito nos dados e constraints existentes; quando uma nova constraint puder falhar nas linhas atuais, escreva uma consulta de diagnóstico e compartilhe-a antes de aplicar.
8. Rode `npm run test:integration`. Ele aplica toda migration a um banco vazio e falha se o resultado diferir do `schema.prisma` (uma migration esquecida ou um SQL editado à mão que não corresponde), depois executa nele as specs de repositório e de API. Ele não vê **os seus dados existentes**: uma constraint que poderia falhar nas linhas atuais ainda precisa da consulta de diagnóstico do passo 7.

### Alterando o schema sem quebrar a versão em execução

O pipeline aplica a migration primeiro e implanta o código novo depois, então por um momento o **código antigo roda no schema novo**, e se o deploy falhar ou sofrer rollback ele continua rodando ali. Uma mudança só é segura se o código antigo ainda funciona no schema novo. Divida uma mudança que quebra compatibilidade em etapas, cada uma o seu próprio release (*expand → migrate → contract*):

| Release | Schema | Código |
|---|---|---|
| 1. Expand | Adicione a nova coluna (anulável ou com um padrão), tabela ou índice; mantenha o antigo | Escreva nos dois; continue lendo o antigo |
| 2. Migrate | Preencha as linhas existentes com uma migration ou um script | Leia o novo |
| 3. Contract | Apague a coluna, tabela ou constraint antiga, em um release posterior, quando nenhuma versão implantada a usar | Pare de escrever no antigo antes deste release |

Exemplos: para renomear uma coluna, adicione a nova, copie, troque o código e apague a antiga em um release posterior; para tornar uma coluna `NOT NULL`, primeiro faça todo escritor preenchê-la, preencha as linhas existentes e só então adicione a constraint. Uma migration que apaga ou renomeia algo no mesmo release que deixa de usá-lo quebra o código antigo durante o deploy e não pode sofrer rollback junto com a aplicação.

### Fazendo rollback

- **A aplicação.** O pipeline implanta o que está na branch, então reverta a mudança (`git revert -m 1 <merge commit>` para um merge commit) e faça o merge do revert: o pipeline reimplanta o código anterior. Em uma emergência, `npx serverless deploy list --stage <stage>` lista os deploys que o plugin de prune mantém (os três últimos) e `npx serverless rollback --timestamp <timestamp> --stage <stage>` reimplanta um deles; ele precisa de credenciais da AWS e pula o pipeline, então reverta o commit também, ou o próximo push implantará a versão ruim de novo.
- **O banco de dados.** As migrations só avançam. Desfaça uma mudança com uma **nova migration** que a reverta. Como cada migration roda dentro de `BEGIN;` … `COMMIT;`, uma falha não deixa nada aplicado, mas o Prisma registra a migration como falha e recusa o próximo `migrate deploy`: corrija o SQL e depois siga a orientação do Prisma para uma migration com falha (`prisma migrate resolve --rolled-back <name>`) antes de reimplantar.
- **Por que os passos acima importam.** Um rollback da aplicação só é seguro quando a versão anterior ainda funciona no schema atual, que é exatamente o que o *expand → migrate → contract* mantém verdadeiro.

---

## 7. Adicionando uma variável de ambiente

1. Declare-a no schema Zod de `src/config/env.ts` com seu tipo, seu intervalo e, se for opcional, um `.default(...)`; exponha-a no objeto que o `parseEnv` retorna. Uma variável obrigatória recebe `{ error: 'is required' }`; nunca faça cast de uma string para um tipo sem validar.
2. Adicione-a ao `.env.example`.
3. Se o Lambda a lê: adicione-a a `provider.environment` no `serverless.yml`. Uma variável **obrigatória** também vai no `env:` dos **dois** steps de deploy em `.github/workflows/deploy.yml`, com o secret (ou variável) do GitHub criado nos environments `dev` e `prd`. Uma **opcional** com padrão pode ser escrita como `${env:NAME, "default"}` no `serverless.yml` e só precisa dos steps de deploy para ser sobrescrita.
4. Adicione um teste para a nova regra em `src/config/__tests__/env.spec.ts`. Se ela for `required`, adicione também um valor de teste em `src/test/setup.ts`, ou toda spec que importa o `config/env.ts` falha no carregamento.
5. Documente-a na tabela da [§1](#1-primeiros-passos).

---

## 8. OpenAPI / Swagger

- Defina `DOCS_ENABLED=true` e rode `npm run dev`: o Swagger UI fica em `http://localhost:<PORT>/docs` e o JSON em `/docs/openapi.json`. Nenhum dos dois está disponível no Lambda.
- Tudo é escrito à mão em `<m>.openapi.ts`; as specs em `src/docs/openapi/__tests__/` o mantêm honesto:
  - `openapi-document.spec.ts`: operações documentadas = rotas do Express; status de sucesso por método; respostas de erro globais e o header `x-request-id` delas; regras de `400`/`404`/`409`; tags, `$ref`s e components não usados; schemas de resposta = models do Prisma.
  - `openapi-contract.spec.ts`: todo exemplo documentado passa pelo pipeline real.
  - `openapi-errors.spec.ts`: os corpos de erro correspondem aos seus schemas.
- Rode-as depois de qualquer mudança de contrato: `npm run test:run -- src/docs`.
- Um exemplo no documento deve ser aceito pelo use case real: a spec de contrato o envia com um mock de repositório que encontra apenas o id do próprio exemplo.

---

## 9. Tratamento de erros

Lance a classe que corresponde à situação ([ARCHITECTURE.md §9](ARCHITECTURE.md#9-tratamento-de-erros)); nunca monte uma resposta de erro em um use case ou controller. Para adicionar um tipo de erro:

1. Adicione a subclasse em `src/shared/errors/app-error.ts`.
2. Adicione o `code` dela ao `appErrorResponseSchema` (`src/shared/schemas/error-response.schema.ts`).
3. Se o status for novo, adicione uma resposta em `src/docs/openapi/responses.ts` e referencie-a nas operações que podem retorná-la.
4. Adicione-a à lista em `openapi-errors.spec.ts`.

---

## 10. Testes

Duas suítes, ambas Vitest com Supertest:

| Suíte | Comando | Precisa de | Cobre |
|---|---|---|---|
| **Unitária** | `npm run test:run` | nada | Use cases (repositório mockado), rotas (controller mockado), middlewares, logger, validação do ambiente, `safeCompare`, `prismaCall` e as specs do OpenAPI. Segundos, roda em qualquer lugar. |
| **Integração** | `npm run test:integration` | PostgreSQL (`docker compose up -d`) e `TEST_DATABASE_URL` | O repositório e a API inteira em um banco real: constraints, limites de coluna, ordenação e paginação, escritas concorrentes, os erros do Prisma que o `prismaCall` traduz e que as migrations produzem exatamente o `schema.prisma`. Cerca de vinte segundos, a maior parte aplicando as migrations. |

Como a suíte de integração funciona:

- O `src/test/integration/global-setup.ts` roda uma vez: ele aplica as migrations ao `TEST_DATABASE_URL` e compara o resultado com o `schema.prisma`.
- **Segurança.** O nome do banco precisa terminar em `_test` ou a execução para: toda spec começa com `resetDatabase()`, que esvazia todas as tabelas. Nunca aponte o `TEST_DATABASE_URL` para um banco que guarde dados que você quer.
- As specs compartilham o banco, então rodam um arquivo por vez; escreva cada teste para começar de um banco vazio e não depender de outro.
- No CI, o job `integration` as executa contra um service container de PostgreSQL, e uma falha interrompe as migrations e o deploy.

Padrões a seguir: `src/modules/audit/__tests__/` e `src/modules/ai-request/__tests__/` (inclusive os arquivos `*.integration.spec.ts`) e [CONVENTIONS.md §14](CONVENTIONS.md#14-testes). As specs unitárias definem valores de teste de `DATABASE_URL`, `API_KEY` e `JWT_SECRET` em `src/test/setup.ts`, então nunca leem o seu `.env`.

Os testes não cobrem os seus dados existentes, o desempenho de uma query nem o comportamento com muitos containers do Lambda ao mesmo tempo ([SERVERLESS.md](SERVERLESS.md)).

---

## 11. Deploy

O workflow `.github/workflows/deploy.yml` roda em pull requests e em pushes para `develop` e `main`, e sob demanda.

| Job | Quando | O que faz |
|---|---|---|
| `validate` | sempre | `npm ci`, `prisma generate`, lint, checagem de tipos, `npm run test:run`, empacotamento da Lambda (`serverless package`, sem deploy) |
| `integration` | sempre | `npm run test:integration` contra um service container de PostgreSQL |
| `migrate-dev` → `deploy-dev` | push para `develop`, depois de `validate` e `integration` | `prisma migrate deploy`, depois `serverless deploy --stage dev` |
| `migrate-prod` → `deploy-prod` | push para `main`, depois de `validate` e `integration` | o mesmo para `--stage prod` |

Configure uma vez por projeto, em GitHub → Settings → Environments (`dev` e `prd`):

| Tipo | Nome | Valor |
|---|---|---|
| Variable | `AWS_ROLE_ARN` | ARN da role IAM que o workflow assume por meio do GitHub OIDC (`id-token: write`) |
| Variable | `AWS_REGION` | `sa-east-1`, correspondendo a `provider.region` |
| Secret | `DATABASE_URL` | Connection string que o Lambda usa (um endpoint com pool serve) |
| Secret | `DIRECT_DATABASE_URL` | Connection string direta para o `prisma migrate deploy`: um pooler como o PgBouncer pode quebrar o schema engine. Sem um pooler, use o mesmo valor de `DATABASE_URL`. |
| Secret | `API_KEY` | O valor que os clientes enviam como `x-api-key` |
| Secret | `JWT_SECRET` | Assina os tokens de acesso; um valor aleatório diferente por stage |

O primeiro deploy de um stage precisa do bucket S3 nomeado em `provider.deploymentBucket` (`<service>-deployments-<stage>`). Se o Serverless informar que ele não existe, crie-o uma vez por stage (privado, com criptografia).

Um push para `develop` ou `main` faz deploy. Faça merge apenas do que você quer lançar.

### Protegendo a produção

Uma migration ou um deploy que chega ao `prd` por um merge acidental é difícil de desfazer, então adicione estas proteções no GitHub (são configurações do repositório, não código):

- **Required reviewers no environment `prd`** (Settings → Environments → `prd`). Tanto o `migrate-prod` quanto o `deploy-prod` usam o environment, então cada um espera uma aprovação: alguém vê a migration e a aprova, e aprova o deploy. Adicione um wait timer se quiser uma pausa entre eles.
- **Uma branch protection rule em `main`** que exija pull requests e a aprovação dos checks `validate` e `integration`.
- **A branch `develop` como staging.** Tudo chega ao `dev` primeiro; a `main` recebe apenas o que já estava rodando lá.
- Leia a migration do pull request antes de aprová-la: um `DROP`, um `RENAME` ou um novo `NOT NULL` no mesmo release que muda o código quebra a versão em execução ([§6](#6-alterando-o-banco-de-dados)).

---

## 12. Fluxo de desenvolvimento

1. Trabalhe em `develop` (ou em uma branch criada para a tarefa) e mantenha cada mudança focada.
2. Antes de pedir revisão: lint, checagem de tipos e as duas suítes de teste passam (`npm run test:run` e `npm run test:integration`), e o diff contém apenas os arquivos pretendidos.
3. As mensagens de commit seguem conventional commits: `<type>: <summary>`, uma linha em branco e um corpo.
4. Abra um pull request usando o template em `.github/pull_request_template.md`. O CI executa o `validate` nele.
5. As migrations chegam a cada environment pelo pipeline quando a mudança é mesclada em `develop` ou `main`.

---

## 13. Definição de pronto

[CONVENTIONS.md §18](CONVENTIONS.md#18-pull-request--definição-de-pronto).

---

## 14. Armadilhas comuns

1. **Esquecer um registro central.** Um módulo precisa de entradas em `shared/container/index.ts`, `routes.ts`, `docs/openapi/modules.ts` e `docs/openapi/tags.ts`. O `openapi-document.spec.ts` falha se `routes.ts`, `modules.ts` e `tags.ts` discordarem; a suíte unitária não verifica o `shared/container/index.ts`, porque a spec de contrato registra os próprios mocks de repositório. Um registro ausente é pego pela spec de integração da API, que usa o container real; sem ela, aparece em runtime como um erro de resolução do tsyringe.
2. **Ordem de montagem das rotas.** Um router montado sob um prefixo de outro path o captura por meio de `/:id`. Monte primeiro o path mais específico.
3. **Presumir que o OpenAPI é derivado do código.** Paths, exemplos e schemas de resposta são escritos à mão. As specs pegam a maior parte dos desvios, mas não a nulabilidade das respostas, e presumem as cinco operações CRUD por módulo.
4. **Presumir que o container da requisição dá dependências com escopo de requisição.** Ele não dá; nada é registrado com ciclo de vida com escopo.
5. **Esperar que os use cases detectem registros ausentes em update/delete.** Eles não verificam a existência; o 404 vem do `prismaCall` traduzindo o `P2025` do Prisma. Um use case que precisa do registro antes de escrever deve buscá-lo por conta própria.
6. **Filtros `undefined` do Prisma.** Passar `undefined` em um filtro de `findMany` remove essa condição em vez de casar com null. Verifique a chave completa.
7. **Pular o `prisma generate`.** A checagem de tipos e os testes falham sem um client gerado, e ele precisa ser regenerado após toda mudança de schema.
8. **Usar `npm run test` em um script esperando que ele termine.** Ele inicia o modo watch em um terminal interativo; use `npm run test:run`.
9. **Um push para `develop` ou `main` faz deploy.** O workflow faz o deploy depois da validação.
10. **Novas variáveis de ambiente ausentes no deploy.** Veja a [§7](#7-adicionando-uma-variável-de-ambiente): o Lambda só recebe o que o `serverless.yml` lista.
11. **Ignorar o valor retornado por `openApiRegistry.register()`.** Passar o schema original ao `registerPath` o coloca inline e deixa um component sem uso; o `openapi-document.spec.ts` falha em components sem uso.
12. **Exemplos do OpenAPI que quebram uma regra de negócio.** A spec de contrato envia cada exemplo documentado pelos use cases reais; um exemplo que um use case rejeita faz a spec falhar com esse erro.
13. **Finais de linha.** O repositório usa LF (`.gitattributes`). O `sed -i` ou um editor no Windows pode reescrever os finais de linha de um arquivo e mostrar um diff do arquivo inteiro; confira com `git ls-files --eol <file>`.
14. **Uma migration que só funciona com os dados que você tem.** Os testes de integração aplicam as migrations a um banco vazio: provam que o SQL executa e corresponde ao schema, não que funciona nas suas linhas. Aplique as novas migrations a um banco de desenvolvimento com dados realistas antes do pull request.
15. **O `serverless.yml` avisa sobre `nodejs24.x`.** O Serverless 3 não conhece o runtime no seu schema de configuração e imprime um aviso de validação; o deploy funciona. Isso está registrado como um item conhecido do template.
16. **Uma `API_KEY` menor que 16 caracteres.** A aplicação se recusa a iniciar, e os testes de integração e qualquer script que carregue o `config/env.ts` também. O `.env.example` traz um placeholder longo; substitua-o por um valor aleatório.
17. **O `test:integration` falha por falta do `TEST_DATABASE_URL`, ou recusa o banco.** Copie a variável do `.env.example`, inicie o banco (`docker compose up -d`) e confira que o nome termina em `_test`. Um volume do Docker criado antes de o banco `_test` existir não o tem: crie-o como descrito na [§1](#1-primeiros-passos).
18. **Porta 5432 já em uso.** Defina `DB_PORT` no `.env` e use a mesma porta em `DATABASE_URL`, `SHADOW_DATABASE_URL` e `TEST_DATABASE_URL`.
19. **Registrar logs com `console`, ou registrar dados da requisição.** Use o `logger`, que adiciona o request id, e nunca registre um header, um body, uma chave ou uma connection string ([CONVENTIONS.md §15](CONVENTIONS.md#15-imports-e-formatação)).
20. **Perder o request id em um lugar novo.** O contexto da requisição começa depois do body parser; o código que roda antes dele, ou em um event listener, não recebe o id por ele e precisa receber o `requestId` explicitamente (como o `accessLogMiddleware` e o `errorHandler` fazem).
21. **Conexões demais com o banco no Lambda.** Cada container abre até `DB_POOL_MAX` conexões: veja o [SERVERLESS.md](SERVERLESS.md#conexões-com-o-banco-de-dados).
22. **Um 429 que a aplicação nunca produziu.** O API Gateway limita toda a API (`serverless.yml`) antes de o Lambda executar, então não há linha de log da aplicação para ele, apenas as métricas do gateway.
23. **Um lockfile que funciona na sua máquina mas falha no `npm ci` do CI.** O CI roda no Linux. Um lockfile gerado no Windows ou no macOS, especialmente com `npm install --package-lock-only`, pode deixar de fora dependências opcionais de outras plataformas, e o `npm ci` então para com `Missing: <package> from lock file`. Depois de mudar uma dependência, regenere o lockfile no Linux com o Node do CI e confira o `npm ci` lá antes do push: `docker run --rm -v "${PWD}:/app" -w /app node:24-slim sh -c "npm install --package-lock-only && npm ci"` (PowerShell; use `$(pwd)` em um shell POSIX). Os pull requests do Dependabot não têm esse problema: eles rodam no Linux.
24. **Achados do `npm run audit:prod`.** O script executa `npm audit --omit=dev`, e novos advisories aparecem sem qualquer mudança aqui, então rode-o ao fim de uma tarefa e compare o resultado com esta lista. Ele não bloqueia o CI: três achados ainda não podem ser corrigidos, e um bloqueio faria toda execução falhar.
   - **Conhecidos:** três achados na cadeia da CLI do Prisma (`effect` → `@prisma/config` → `prisma`). O `npm audit` os conta porque o `@prisma/client` lista o `prisma` como peer, mas o bundle do Lambda não importa nenhum deles, e a única correção que ele oferece faz downgrade do `prisma` para a 6.12. Trate-os como conhecidos até o Prisma lançar uma correção, e não rode `npm audit fix --force`.
   - **Qualquer outra coisa** é nova: reporte-a e corrija o que tiver correção mudando apenas o lockfile, no Linux como na armadilha 23: `npm audit fix --omit=dev --package-lock-only` no mesmo tipo de container. Sem `--omit=dev` ele também muda as ferramentas de desenvolvimento.
25. **O DMMF de runtime do Prisma 7 não lista enums.** O `Prisma.dmmf.datamodel.enums` é vazio (e também não descreve constraints unique), então uma spec que o percorre não verifica nada e passa. Leia os enums de `$Enums` de `@prisma/client` (`Object.keys($Enums.Status)`), como o `docs-coverage.spec.ts` faz.
26. **O `openapi-document.spec.ts` presume CRUD.** Ele espera 201 em todo POST, só a API key como segurança, o `Unauthorized` como 401, um 400 em toda operação e um schema de resposta para cada model do Prisma. Uma operação fora desse padrão (as rotas de `/auth`, um model que nunca é devolvido como está) entra nas listas comentadas do topo da spec (`SUCCESS_STATUS_BY_OPERATION`, `BEARER_OPERATIONS`, `INTERNAL_MODELS`...), não em um `if` no meio de um teste.
27. **Um schema Zod com `.pipe()` perde o formato no OpenAPI.** O `z.string().trim().toLowerCase().pipe(z.email())` normaliza antes de validar, mas o documento gerado mostra só `type: string`, sem `format` nem `maxLength`. Declare-os com `.openapi({ type: 'string', format: 'email', maxLength: 254 })`, como em `login.schema.ts`. Normalize antes do `z.email()`: sem isso, um e-mail com maiúsculas ou espaços recebe 400 em vez de ser aceito.
28. **Uma chave estrangeira composta com uma coluna nula não é conferida.** O PostgreSQL usa `MATCH SIMPLE`: se qualquer coluna da chave é nula, a linha passa sem checar nada. O `AuditLog` usa isso de propósito (`team_id` nulo no acesso negado, com a FK `(team_id, tenant_id)` conferindo o resto), mas só porque um CHECK `(team_id IS NULL) = (status = 'TEAM_ACCESS_DENIED')` fecha o buraco. Sem um CHECK assim, uma coluna opcional numa FK composta deixa o isolamento entre tenants sem garantia.
29. **Um script que importa `@config/env` precisa definir as variáveis antes do import.** O `env.ts` valida as variáveis quando é carregado, e um `import` estático é içado para antes de qualquer linha do arquivo, então um `process.env.X ??= ...` escrito antes dele chega tarde e o script para com "Invalid environment variables". Defina os valores e carregue o que depende do `env` com `await import()` dentro de uma função `main`, como o `src/evals/run.ts` faz para rodar sem `.env`. Os valores definidos só satisfazem a validação: nada se conecta a eles.
30. **Um módulo com binário nativo quebra o bundle, não os testes.** O `@node-rs/argon2` carrega um binário `.node` por plataforma, e o esbuild não tem loader para esse tipo de arquivo: o `serverless package` falha com "No loader is configured for ".node" files" enquanto lint, tipos e testes passam. Todo pacote assim entra em `custom.esbuild.external` no `serverless.yml`, para seguir no `node_modules` do zip em vez de ir para o bundle. O zip só leva o binário certo quando o `npm ci` roda em Linux x64, como o CI e a Lambda x86_64; um deploy a partir do Windows levaria o binário errado, e trocar a `architecture` da função para arm64 exige o binário `arm64-gnu`. O passo "Package the Lambda" do job `validate` gera o zip e confere que o binário Linux está nele, então a falha aparece no pull request.
31. **Um `.regex()` do Zod 4 gera uma segunda issue para a string vazia, e o `when` só tem tipo em `.refine()`.** Para exigir um caractere que não seja espaço em branco sem mudar o texto (um `trim` mudaria o tamanho, o roteamento e o custo), o `createAiRequestSchema` usa `.refine(fn, { error, when: (payload) => payload.issues.length === 0 })`: a entrada vazia segue com a única issue `too_small`, e só a de espaços recebe `custom`. Como o `.refine()` não aparece no OpenAPI, o `.openapi({ pattern: '\\S' })` documenta a regra; o teste `create-ai-request.schema.spec.ts` confere isso no documento gerado.
32. **O Python no Windows grava CRLF.** Um script que lê e grava um arquivo com `open(...)` troca `\n` por `\r\n` na escrita, e o Git avisa que o CRLF será trocado por LF. Para editar um arquivo por script, abra-o com `newline=''` nas duas pontas, ou converta o resultado de volta com `sed -i 's/\r$//'`; o `.gitattributes` mantém LF no repositório.

---

## 15. Referência rápida

```
npm run dev                 local server (Swagger UI with DOCS_ENABLED=true)
npm run lint                0 errors, no new warnings
npm run check:ts            tsc --noEmit
npm run test:run            unit suite, once, no database
npm run test:integration    repositories and API on PostgreSQL (docker compose up -d)
npm run prisma:generate     after every schema change
npm run prisma:migrate:dev -- --name <name>
```

| Eu quero… | Vá para |
|---|---|
| Adicionar um recurso | [§4](#4-como-adicionar-um-novo-módulo) |
| Mudar o banco de dados | [§6](#6-alterando-o-banco-de-dados) |
| Adicionar um valor de configuração | [§7](#7-adicionando-uma-variável-de-ambiente) |
| Entender uma spec do OpenAPI que falha | [§8](#8-openapi--swagger) |
| Configurar o deploy | [§11](#11-deploy) |
| Fazer uma migration arriscada com segurança | [§6](#alterando-o-schema-sem-quebrar-a-versão-em-execução) |
| Entender os limites do Lambda | [SERVERLESS.md](SERVERLESS.md) |
