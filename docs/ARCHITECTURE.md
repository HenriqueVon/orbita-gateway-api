# Arquitetura do Órbita Gateway API

Como o sistema é construído hoje. Este documento responde *qual é a arquitetura*; o [DEVELOPMENT.md](DEVELOPMENT.md) responde *como trabalhar nela* e o [CONVENTIONS.md](CONVENTIONS.md) lista *as regras que o código novo segue*. Quando este documento e o código discordarem, o código vence: reporte a divergência.

## 1. Visão geral do sistema

Uma API REST que roda no AWS Lambda atrás de uma HTTP API do API Gateway.

| Preocupação | Escolha |
|---|---|
| Linguagem / runtime | TypeScript, Node.js 24 (`nodejs24.x` no Lambda) |
| HTTP | Express 4, envolvido pelo `serverless-http` |
| Validação | Zod 4 na borda HTTP |
| Injeção de dependência | tsyringe (injeção por construtor, decorators) |
| Persistência | PostgreSQL por meio do Prisma 7 com o driver adapter `pg` |
| Documentação da API | OpenAPI 3 gerado com `@asteasolutions/zod-to-openapi`, Swagger UI apenas no servidor local |
| Logging | Um objeto JSON por linha por meio do `console`, com um request id (CloudWatch Logs no Lambda) |
| Testes | Vitest, Supertest; testes unitários com mocks, testes de integração em PostgreSQL |
| Empacotamento / deploy | Serverless Framework 3 + `serverless-esbuild`, GitHub Actions |

Os motivos dessas escolhas e o que elas custam estão em [adr/](adr/README.md); o que muda no Lambda está em [SERVERLESS.md](SERVERLESS.md).

Pontos de entrada:

| Arquivo | Finalidade |
|---|---|
| `src/handler.ts` | Handler do Lambda: `serverless(app)` |
| `src/local.ts` | Servidor local (`npm run dev`): monta `/docs` quando habilitado, depois o `app` |
| `src/app.ts` | Composição do Express, compartilhada pelos dois |
| `src/routes.ts` | Monta o router de cada módulo em `/v1/api` |

## 2. Arquitetura de alto nível

```
HTTP request
   │
   ▼
requestIdMiddleware ─► accessLogMiddleware ─► express.json ─► requestContainerMiddleware ─► /health (public)
   │
   ▼
apiKeyMiddleware ─► routes (/v1/api/...) ─► errorHandler
                       │
                       ▼
   validateRequest ─► controllerAdapter ─► Controller ─► UseCase ─► Repository ─► Prisma ─► PostgreSQL
```

Cada camada tem uma única função:

| Camada | Responsabilidade | Conhece |
|---|---|---|
| Rota | Liga um path e um método a um schema de validação e a um método de controller | Express, schemas Zod, a classe do controller |
| Controller | Lê a requisição validada, chama use cases, define o status HTTP | `req`/`res` do Express, use cases |
| Use case | Uma operação de negócio; aplica as regras de negócio; lança subclasses de `AppError` | Interface do repositório (por token), DTOs, erros |
| Repositório | O único código que fala com o banco de dados | Prisma, DTOs |

## 3. Estrutura de módulos

Todo recurso é um módulo autocontido em `src/modules/<nome>/`:

```
src/modules/<m>/
├── <m>.routes.ts  <m>.controller.ts  <m>.openapi.ts
├── dtos/          create-<m>.dto.ts  update-<m>.dto.ts  index.ts
├── schemas/       create-  update-  list-<m>-query-  <m>-  list-<m>-response-.schema.ts  index.ts
├── usecases/      create-  update-  list-  get-by-id-  delete-<m>.usecase.ts  index.ts
├── repositories/  i<m>.repository.ts  <m>.repository.ts  <m>.tokens.ts
└── __tests__/     <m>.routes.spec.ts  usecases/<operation>-<m>.usecase.spec.ts
```

O `src/modules/identity` é o primeiro módulo. Ele não é um CRUD: tem também `services/` (senha, JWT, sessão e limite de logins) e o `authenticate.middleware.ts`, a única coisa que outros módulos importam dele ([ADR 0007](adr/0007-identity-module-and-user-sessions.md)). O `src/modules/ai-request` (pedidos à IA) segue o mesmo desenho: ele tem `services/` (o roteador de modelos e os adapters simulados), um repositório que confere se o usuário está na equipe e outro que reserva o orçamento com um UPDATE condicional, em SQL parametrizado ([ADR 0008](adr/0008-budget-reservation-with-a-conditional-update.md)). A chamada ao modelo acontece fora de qualquer transação. O `src/modules/audit` guarda e lê a trilha de auditoria: o `ai-request` a grava em duas etapas, e a reserva do orçamento e a linha `PENDING` saem da mesma transação ([ADR 0009](adr/0009-audit-trail-written-in-two-steps.md)). O código compartilhado fica em `src/shared/`:

| Pasta | Conteúdo |
|---|---|
| `shared/container` | Registros dos repositórios para o tsyringe |
| `shared/database` | A alça de transação (`Transaction`, `ITransactionRunner`, `asClient`): o use case a repassa e os repositórios a usam como cliente |
| `shared/database/prisma` | `prismaCall`, a tradução dos erros do Prisma |
| `shared/dtos`, `shared/schemas` | Parâmetros de listagem, resposta paginada, `idParamsSchema`, schemas de resposta de erro |
| `shared/errors` | `AppError` e suas subclasses |
| `shared/http` | `controllerAdapter` e os middlewares |
| `shared/logging` | `logger` (linhas JSON) e o contexto da requisição que carrega o request id |
| `shared/security` | `safeCompare` |
| `shared/types` | Extensões do tipo de request do Express |

## 4. Ciclo de vida da requisição

A ordem em `src/app.ts` faz parte do contrato:

1. O `requestIdMiddleware` dá um id à requisição (o request id do API Gateway no Lambda, um `x-request-id` válido enviado pelo chamador ou um novo UUID) e o devolve no header de resposta `x-request-id`, que o documento OpenAPI descreve (`requestIdHeader` em `docs/openapi/responses.ts`).
2. O `accessLogMiddleware` escreve uma linha `http_request` quando a resposta termina: método, path (sem query string), status e duração.
3. O `express.json()` faz o parse do body. Um body malformado ou grande demais gera um erro que o `errorHandler` transforma em 400 ou 413. Os passos 1 e 2 vêm antes para que essas respostas também tenham o id e uma linha de log.
4. O `requestContainerMiddleware` cria o container de DI filho e inicia o contexto da requisição, que carrega o request id através de todo `await` (ele começa depois do body parser porque o parser continua a partir de um evento de stream que perderia o contexto).
5. O `GET /health` responde sem autenticação.
6. O `apiKeyMiddleware` exige `x-api-key` para tudo que vem depois dele: 401 quando ausente e 401 quando diferente de `API_KEY`.
7. O `routes` despacha para o router do módulo em `/v1/api`.
8. No router, o `validateRequest` faz o parse de params, query e body com o Zod e os substitui pelos valores parseados (400 com os problemas em caso de falha).
   Nas rotas que exigem um usuário, o `authenticateMiddleware` do módulo `identity` vem depois: ele valida o token de acesso, confere que a sessão está ativa e preenche `req.auth` com o usuário, o tenant e o `role` lidos do banco.
9. O `controllerAdapter` resolve o controller a partir do container da requisição e chama o método; qualquer erro vai para o `next`.
10. O `errorHandler` registra o erro em log e responde um `AppError` com o seu status e `{ message, code }`, e qualquer outra coisa com 500 `{ message: 'Internal server error' }`.

## 5. Direção das dependências

```
routes ──► controller ──► use case ──► repository interface ◄── repository ──► Prisma
```

- Um use case depende da *interface* do seu repositório, injetada por token; ele nunca importa o Prisma nem o Express.
- Só a implementação do repositório importa o `prisma`.
- Os módulos não importam uns aos outros. As relações entre registros existem apenas no schema do banco de dados. A exceção é o `authenticateMiddleware` do módulo `identity` ([ADR 0007](adr/0007-identity-module-and-user-sessions.md)).
- Os DTOs são o `z.infer` dos schemas Zod, então os schemas HTTP e as camadas internas compartilham seus tipos por design.

## 6. Injeção de dependência

- Os repositórios são registrados uma única vez como singletons em `src/shared/container/index.ts`: `container.registerSingleton<I<Module>Repository>(<MODULE>_REPOSITORY, <Module>Repository)`.
- Controllers e use cases são `@injectable()` e **não** são registrados: o tsyringe os resolve pela classe, como novas instâncias (transientes) a cada resolução.
- O `controllerAdapter` resolve o controller a partir de `req.container`, um container filho criado para cada requisição. Nenhum registro usa um ciclo de vida com escopo, então o container filho não torna nada com escopo de requisição: toda requisição compartilha os singletons dos repositórios. Não guarde dados da requisição em uma classe injetada.

## 7. Dados e persistência

- Um único client do Prisma (`src/services/database/prisma/prisma.client.ts`) construído com `@prisma/adapter-pg`, `DATABASE_URL` e um pool de no máximo `DB_POOL_MAX` conexões (padrão 2); fora de produção ele é cacheado em `global` para que o modo watch o reutilize. O pool pertence ao processo, então no Lambda as conexões que o banco enxerga são os containers vezes `DB_POOL_MAX`: veja [SERVERLESS.md](SERVERLESS.md#conexões-com-o-banco-de-dados).
- O schema é o `src/services/database/prisma/schema.prisma`; as migrations ficam em `migrations/` ao lado dele. O `prisma.config.ts` aponta a CLI para os dois.
- Todo model tem `id` (cuid), `createdAt` e `updatedAt`. As tabelas são snake_case no plural por meio de `@@map`. Toda tabela e coluna está descrita em [DATA-MODEL.md](DATA-MODEL.md).
- Os repositórios envolvem as escritas em `prismaCall`, que traduz `P2002` (unique) e `P2003` (foreign key) para `ConflictError` (409) e `P2025` (registro não encontrado) para `NotFoundError` (404). Os use cases, portanto, não verificam se um registro existe antes de um update ou delete.
- As listagens são paginadas com `limit` (padrão 20, no máximo 100) e `offset`, retornam `{ items, total }` e têm uma ordenação total (campo pedido, depois `id`) para que as páginas sejam estáveis.
- O usuário de banco do Lambda é uma preocupação de runtime; as migrations rodam a partir do pipeline com `DIRECT_DATABASE_URL` (veja [DEVELOPMENT.md §11](DEVELOPMENT.md#11-deploy)).

## 8. Validação e DTOs

- O `validateRequest({ params?, query?, body? })` é o único lugar que valida a entrada da requisição.
- Os schemas de criação terminam com `.strict()`; os schemas de atualização tornam todo campo opcional, adicionam `.strict()` e exigem pelo menos um campo.
- As queries de listagem aceitam `limit`, `offset`, `orderBy` (uma lista fechada de campos) e `orderDirection`.
- O `:id` do path é validado pelo `idParamsSchema` (um cuid).
- Os schemas de resposta são escritos à mão, separados dos schemas de entrada, e seguem o model do Prisma serializado para JSON (datas como strings ISO, decimais como strings, colunas opcionais como `.nullable()`).

## 9. Tratamento de erros

| Classe | Status | `code` |
|---|---|---|
| `BadRequestError` | 400 | `BAD_REQUEST` |
| `Unauthorized` | 401 | `UNAUTHORIZED` |
| `Forbidden` | 403 | `FORBIDDEN` |
| `NotFoundError` | 404 | `NOT_FOUND` |
| `ConflictError` | 409 | `CONFLICT` |
| `PayloadTooLargeError` | 413 | `PAYLOAD_TOO_LARGE` |
| qualquer outro erro | 500 | nenhum (`{ message: 'Internal server error' }`) |

As falhas de validação da requisição são respondidas pelo próprio `validateRequest` com 400 `{ message: 'Invalid params|query|body', errors, issues }`. As falhas esperadas são lançadas pelos use cases (e pelo `prismaCall`); nada mais escreve corpos de erro. Os construtores de `AppError` para 400, 401 e 403 aceitam um `code` personalizado.

### Logging e o request id

Tudo que é registrado em log passa pelo `logger` (`src/shared/logging/logger.ts`), que escreve **um objeto JSON por linha** com `console.info`, `console.warn` ou `console.error`, para que o CloudWatch Logs e a maioria das ferramentas de log consigam filtrar por campo. As linhas que a aplicação escreve:

| `event` | Nível | Escrito por | Campos além de `time`, `level`, `event` e `requestId` |
|---|---|---|---|
| `http_request` | info | `accessLogMiddleware`, quando a resposta termina | `method`, `path` (sem query string), `status`, `durationMs` |
| `app_error` | warn | `errorHandler`, para um `AppError` | `status`, `code`, `message`, `method`, `path` |
| `unhandled_error` | error | `errorHandler`, para qualquer outra coisa (a resposta é 500) | `method`, `path`, `errorName`, `errorMessage`, `stack` |
| `unique_constraint_violation` | warn | `prismaCall` | `model`, `constraint` (e `fields` quando o driver os informa), nunca os valores |

O **request id** é definido pelo `requestIdMiddleware` ([§4](#4-ciclo-de-vida-da-requisição)) e devolvido no header `x-request-id`. Ele chega ao código que não tem `req` por meio de um `AsyncLocalStorage` (`request-context.ts`): o `logger` o lê, então o `prismaCall` registra o id da requisição que falhou sem recebê-lo. Dois lugares o passam explicitamente, porque o contexto ainda não foi iniciado ou não é alcançável ali: o log de acesso (um listener de `finish`) e o `errorHandler` (um erro do body parser acontece antes de o contexto começar).

Regras: use o `logger`, nunca o `console` diretamente; registre eventos e campos, não frases; nunca registre um header, um body, um token, uma chave ou uma connection string.

## 10. Fronteira de segurança

- A autenticação é uma API key estática: o `x-api-key` é comparado com `API_KEY` usando o `safeCompare` (o SHA-256 dos dois lados por meio de `crypto.timingSafeEqual`, então o comprimento da chave também não é revelado). Ela identifica a aplicação chamadora, não um usuário.
- O `GET /health` é público. Tudo sob `/v1/api` é protegido, porque o middleware de API key é montado antes das rotas.
- O documento OpenAPI declara a API key como segurança global, e as operações que exigem usuário declaram também o `BearerAuth` (veja o último item desta lista). Os testes do OpenAPI falham se isso deixar de corresponder à cadeia de middlewares.
- Os segredos vivem em variáveis de ambiente lidas e validadas por meio do `src/config/env.ts` (a aplicação não inicia com uma `API_KEY` menor que 16 caracteres); eles chegam ao Lambda por meio do `serverless.yml` e do workflow de deploy.
- O API Gateway limita toda a API (`serverless.yml`) e responde `429` antes de o Lambda executar. Essa resposta é produzida pela AWS, então não está no documento OpenAPI.
- A autenticação por usuário é do módulo `identity` ([ADR 0007](adr/0007-identity-module-and-user-sessions.md)): as rotas que a exigem usam o `authenticateMiddleware`, e o documento OpenAPI as marca com `BearerAuth` além da API key. A API key continua obrigatória em toda rota: ela identifica o BFF, e o token identifica o usuário.

O que essa fronteira **não** garante (sem identidade, uma chave para todos os chamadores, sem rotação, sem CORS nem headers de segurança, sem limite por chamador) e o que adicionar antes de usar dados reais está em [SECURITY.md](SECURITY.md).

## 11. OpenAPI e testes

### Documentação OpenAPI

- O `src/docs/openapi/registry.ts` guarda o registry e o security scheme; o `responses.ts` registra as respostas de erro compartilhadas (`responseRef`, `globalErrorResponses`); o `tags.ts` lista as tags; o `modules.ts` importa cada `<m>.openapi.ts`; o `document.ts` constrói o documento.
- Cada `<m>.openapi.ts` registra à mão os schemas de entrada e os paths do módulo. Nada é derivado das rotas do Express.
- O `src/local.ts` monta o router de docs em um servidor externo, antes do middleware de API key, e apenas quando `NODE_ENV !== 'production'` e `DOCS_ENABLED=true`. O bundle do Lambda nunca contém a documentação.

### Arquitetura de testes

| Tipo | Onde | O que prova |
|---|---|---|
| Spec de use case | `modules/<m>/__tests__/usecases/` | Regras de negócio, com um mock de repositório escrito à mão; sem container, sem banco de dados |
| Spec de rota | `modules/<m>/__tests__/<m>.routes.spec.ts` | Validação e ligações, com o `controllerAdapter` mockado |
| Spec do app | `src/__tests__/app.spec.ts` | Ordem dos middlewares globais, o request id e o que os logs contêm |
| Specs de código compartilhado | `shared/**/__tests__/`, `config/__tests__/` | Middlewares, logger e contexto da requisição, `safeCompare`, `prismaCall`, validação do ambiente |
| **Specs de integração** | `modules/<m>/__tests__/*.integration.spec.ts` | O repositório e a API inteira contra um PostgreSQL real: constraints, limites de coluna, ordenação, paginação, escritas concorrentes e os erros do Prisma que o `prismaCall` traduz |
| Spec do documento OpenAPI | `docs/openapi/__tests__/openapi-document.spec.ts` | Rotas documentadas = rotas do Express; status codes; erros globais; 409 de unique/foreign key; tags e components; schemas de resposta = model do Prisma |
| Spec de contrato OpenAPI | `docs/openapi/__tests__/openapi-contract.spec.ts` | Cada exemplo documentado passa pela rota, validação, controller e use case reais com um repositório mockado, e deve corresponder ao status, ao exemplo e ao schema documentados |
| Spec de erros OpenAPI | `docs/openapi/__tests__/openapi-errors.spec.ts` | Os corpos de erro documentados correspondem ao que os middlewares produzem |

A **suíte unitária** (`npm run test:run`) nunca toca um banco de dados: os repositórios são mockados, então ela roda em qualquer lugar em segundos. O `src/test/setup.ts` carrega o `reflect-metadata` e define valores de teste para `DATABASE_URL` e `API_KEY`.

A **suíte de integração** (`npm run test:integration`, configurada pelo `vitest.integration.config.ts`) cobre o que os mocks não conseguem:

- Antes das specs, o `src/test/integration/global-setup.ts` aplica as migrations commitadas ao banco de teste e confere que elas produzem **exatamente** o schema do `schema.prisma` (`prisma migrate diff --exit-code`): uma mudança de schema sem a sua migration faz a execução falhar.
- O banco é o `TEST_DATABASE_URL`, e a execução **recusa qualquer nome que não termine em `_test`**, porque cada spec esvazia todas as tabelas primeiro (`resetDatabase`). Localmente é o banco `orbita_gateway_api_test` do `docker-compose.yml`; no CI é um service container de PostgreSQL do job `integration`, que precisa passar antes das migrations e do deploy.
- As specs rodam um arquivo por vez, porque compartilham o banco.

Os testes de integração já encontraram algo que os mocks não conseguiam: com o adapter pg do Prisma 7, uma violação de unicidade informa o nome da constraint, e não as colunas, então a primeira versão do log no `prismaCall` não as trazia.

## 12. Inconsistências arquiteturais conhecidas

Nenhuma registrada ainda. Registre aqui, com o arquivo e o motivo, qualquer coisa no código que quebre as regras deste documento e não deva ser copiada, e liste-a em [CONVENTIONS.md §17](CONVENTIONS.md#17-código-que-não-deve-ser-copiado).

## 13. Adicionando um novo módulo — checklist arquitetural

- [ ] O módulo é uma pasta em `src/modules/` com a estrutura da [§3](#3-estrutura-de-módulos) e não importa nenhum outro módulo.
- [ ] Os use cases dependem apenas da interface do repositório e do seu token; só o repositório importa o `prisma`.
- [ ] As escritas passam pelo `prismaCall`; toda coluna unique tem uma pré-verificação em `create` e `update`.
- [ ] O repositório está registrado em `src/shared/container/index.ts`.
- [ ] O router está montado em `src/routes.ts` (um path mais específico antes do seu prefixo).
- [ ] O arquivo OpenAPI está importado em `src/docs/openapi/modules.ts` e a tag está em `tags.ts`.
- [ ] O módulo está adicionado à tabela `modules` do `openapi-contract.spec.ts`.
- [ ] O model, a sua migration e o seu schema de resposta existem e correspondem.
- [ ] O repositório tem uma spec de integração (constraints, ordenação, erros) e a API tem uma para o seu fluxo.
- [ ] Lint, checagem de tipos, a suíte unitária e a suíte de integração passam.

Passo a passo: [DEVELOPMENT.md §4](DEVELOPMENT.md#4-como-adicionar-um-novo-módulo).

## Simulação por tarefa

O caso de uso entrega a entrada mascarada ao adapter escolhido pelo roteador. O adapter chama as funções de Office ou carrega o analisador de sintaxe do Dev. As regras produtivas não importam datasets nem avaliadores. A execução offline usa as mesmas funções de roteamento, máscara e conclusão e pontua o texto em uma camada separada. Consulte [as regras e os limites](DOMAIN.md#simuladores-de-office-e-dev).
