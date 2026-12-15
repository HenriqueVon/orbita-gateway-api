# Convenções do Órbita Gateway API

## 1. Finalidade

Este documento responde a uma pergunta: **quando eu escrevo código novo neste repositório, quais regras devo seguir?** É um livro de regras. A maioria das regras vem do código de que o template foi extraído e é aplicada por ferramentas ou testes; outras registram decisões, como os princípios de design e legibilidade da [Seção 2](#2-princípios-gerais).

| Documento | Responde |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Como o sistema é construído hoje, incluindo inconsistências conhecidas. |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Como trabalhar no repositório: configuração, comandos, guias passo a passo. |
| **CONVENTIONS.md** | Quais regras o código novo segue. |

O código novo segue estas convenções. Desviar-se de um **MUST** ou **SHOULD** exige uma justificativa explícita no pull request. O código existente que quebra uma regra está listado na [Seção 17](#17-código-que-não-deve-ser-copiado); ele não é um precedente.

| Nível | Significado |
|---|---|
| **MUST** | Obrigatório: uma invariante do projeto, aplicada por ferramentas ou testes, necessária para o comportamento correto, ou uma decisão arquitetural consolidada. |
| **SHOULD** | Convenção fortemente estabelecida; exceções são possíveis, mas devem ser justificadas. |
| **AVOID** | Identificado como inconsistência, legado, comportamento acidental ou problema conhecido, ou um padrão que não deve ser introduzido sem uma decisão explícita. Não o replique nem o introduza. |

---

## 2. Princípios gerais

1. **Os módulos são isolados.** Um módulo nunca importa outro módulo; as relações existem apenas no schema do banco de dados.
2. **O HTTP fica na borda.** Rotas e controllers lidam com o Express; os use cases recebem dados simples e nunca veem `req`/`res`.
3. **Só os repositórios tocam o banco de dados.** Os use cases dependem de interfaces de repositório, nunca do Prisma.
4. **Valide na borda.** Toda entrada de requisição é validada com Zod pelo `validateRequest` antes de chegar a um controller.
5. **Dependências explícitas.** As classes recebem dependências por injeção no construtor (tsyringe).
6. **Copie a estrutura, não o comportamento.** As regras de domínio de um módulo não são modelo para outro.
7. **Runtime e documentação continuam alinhados.** Os testes do OpenAPI falham quando eles se desviam.
8. **A legibilidade para humanos vem primeiro.** O código é escrito para que pessoas desenvolvedoras o entendam e o mantenham, não para minimizar o número de linhas nem maximizar a abstração.
9. **Prefira designs consagrados.** Use soluções simples, convencionais e comprovadas antes de introduzir abstrações novas ou padrões arquiteturais adicionais.

### Design e legibilidade

**MUST**
- Escreva código para leitores humanos. O código novo deve ser direto para outra pessoa desenvolvedora ler, entender e manter sem precisar fazer engenharia reversa de abstrações espertas. Prefira:
  - nomes descritivos que expressem a intenção;
  - fluxo de controle explícito e previsível;
  - unidades pequenas e coesas com responsabilidades claras;
  - transformações de dados óbvias;
  - dependências visíveis;
  - idiomas convencionais de TypeScript, Express, Prisma e OOP;
  - código cujo caminho normal de execução possa ser seguido sem contexto desnecessário.
- Não troque clareza por esperteza. Evite:
  - esperteza pela esperteza;
  - expressões densas que economizam linhas mas reduzem a clareza;
  - efeitos colaterais ocultos;
  - indireção desnecessária;
  - lógica profundamente aninhada quando pode ser expressa com mais clareza;
  - abstrações que exigem navegar por vários arquivos para entender uma operação simples;
  - comentários que explicam o que um código desnecessariamente complicado faz, em vez de simplificar o código.

O código é lido muito mais vezes do que é escrito. Otimize para a próxima pessoa que precisará entendê-lo.

**SHOULD**
- Prefira princípios consagrados de orientação a objetos e padrões de design conhecidos quando resolverem o problema com clareza. Favoreça composição em vez de herança desnecessária, responsabilidades únicas e claras, dependências explícitas, inversão de dependência quando trouxer um benefício concreto, e soluções simples que possam evoluir quando os requisitos ficarem mais claros. OOP e SOLID são ferramentas e heurísticas para um código compreensível, não metas a maximizar mecanicamente.
- Prefira código explícito a código esperto. Quando duas implementações são igualmente corretas, prefira aquela cujo comportamento é mais fácil de inferir lendo-a. Menos linhas não é, por si só, um código melhor.

**AVOID**
- Sofisticação arquitetural sem uma necessidade concreta. Não introduza, sem um problema demonstrado e uma decisão arquitetural explícita: camadas ou padrões táticos de DDD, CQRS, Event Sourcing, Arquitetura Hexagonal, camadas adicionais de Clean Architecture, buses genéricos de command/query, mecanismos próprios de injeção de dependência, frameworks genéricos de repositório, sistemas de plugin especulativos, frameworks internos próprios, ou abstrações criadas apenas para requisitos futuros hipotéticos.

> Prefira código simples, comprovado e legível a abstrações novas e espertas.
>
> A arquitetura existe para tornar o sistema mais fácil de entender e de mudar, não para maximizar o número de padrões arquiteturais usados.

---

## 3. Convenções de nomenclatura

`<Module>` = PascalCase (`PaymentMethod`), `<module>` = camelCase (`paymentMethod`), `<m>` = kebab-case (`payment-method`), `<MODULE>` = UPPER_SNAKE (`PAYMENT_METHOD`).

| Nível | Elemento | Convenção | Exemplo |
|---|---|---|---|
| MUST | Arquivos-fonte | kebab-case `<m>.<role>.ts`, role ∈ `routes`, `controller`, `openapi`, `schema`, `dto`, `usecase`, `repository`, `tokens` | `payment-method.routes.ts` |
| MUST | Arquivos de use case | `<operation>-<m>.usecase.ts`, operation ∈ `create`, `update`, `list`, `get-by-id`, `delete` | `get-by-id-payment-method.usecase.ts` |
| MUST | Interface do repositório | arquivo `i<m>.repository.ts`, interface `I<Module>Repository` | `IPaymentMethodRepository` |
| MUST | Token do repositório | `export const <MODULE>_REPOSITORY = '<Module>Repository' as const;` em `<m>.tokens.ts` | `PAYMENT_METHOD_REPOSITORY` |
| MUST | Classes | `<Module>Controller`, `<Module>Repository`, `<Operation><Module>UseCase` | `GetByIdPaymentMethodUseCase` |
| MUST | Schemas | `create<Module>Schema`, `update<Module>Schema`, `list<Module>QuerySchema`, `<module>Schema` (resposta), `list<Module>ResponseSchema` | `listPaymentMethodQuerySchema` |
| MUST | Tipos de DTO | `Create<Module>Dto`, `Update<Module>Dto` | `CreatePaymentMethodDto` |
| MUST | Métodos do controller | `create`, `list`, `getById`, `update`, `delete` | `controllerAdapter(ExampleController, 'getById')` |
| MUST | Tabelas e colunas | snake_case: tabelas no plural via `@@map`, colunas com mais de uma palavra via `@map` | `@@map("payment_methods")`, `@map("created_at")` |
| SHOULD | Diretório do módulo | `src/modules/<m>/`; agrupe módulos relacionados em uma pasta (`src/modules/<group>/<m>/`) só quando houver vários | `src/modules/example/` |
| SHOULD | Variáveis de router | `const router = Router()` + `export default router`; importado em `routes.ts` como `<module>Route` | `exampleRoute` |
| SHOULD | Campos injetados | `private readonly <operation><Module>UseCase`, `private readonly <module>Repository` | `private readonly exampleRepository` |
| SHOULD | Models e enums do Prisma | models em PascalCase no singular; enums em PascalCase com valores em UPPER_CASE | `enum Status { ACTIVE INACTIVE }` |
| SHOULD | Nomes no OpenAPI | components `<Module>`, `List<Module>Response`, `Create<Module>Input`, `Update<Module>Input`; operationIds `list<Module>`, `create<Module>`, `get<Module>ById`, `update<Module>`, `delete<Module>`; tag = título no plural | `getExampleById`, tag `Examples` |
| SHOULD | Arquivos e nomes de teste | `__tests__/<m>.routes.spec.ts`, `__tests__/usecases/<operation>-<m>.usecase.spec.ts`; `describe('<ClassUnderTest>')`; `it('should …')`; SUT `sut`, mock de repositório `repo` | `describe('CreateExampleUseCase')` |
| SHOULD | Migrations | timestamp do Prisma + descrição da mudança em snake_case | `create_table_examples`, `add_column_status_to_table_examples` |

---

## 4. Estrutura de arquivos e módulos

Módulo canônico (detalhes: [DEVELOPMENT.md §4](DEVELOPMENT.md#4-como-adicionar-um-novo-módulo)):

```
src/modules/<m>/
├── <m>.routes.ts  <m>.controller.ts  <m>.openapi.ts
├── dtos/          create-<m>.dto.ts  update-<m>.dto.ts  index.ts
├── schemas/       create-<m>.schema.ts  update-<m>.schema.ts  list-<m>-query.schema.ts
│                  <m>.schema.ts  list-<m>-response.schema.ts  index.ts
├── usecases/      create-  update-  list-  get-by-id-  delete-<m>.usecase.ts  index.ts
├── repositories/  i<m>.repository.ts  <m>.repository.ts  <m>.tokens.ts
└── __tests__/     <m>.routes.spec.ts  usecases/<operation>-<m>.usecase.spec.ts
```

**MUST**
- Coloque cada recurso em sua própria pasta de módulo com os arquivos acima.
- Forneça barrels `index.ts` em `dtos/`, `schemas/` e `usecases/`; `repositories/` não tem barrel.
- Nunca importe outro módulo: nada de `@modules/...` nem de caminho relativo que saia da pasta do módulo. Uma dependência entre módulos exige uma decisão arquitetural explícita (hoje não existe nenhuma).

---

## 5. Rotas

**MUST**
- Um `Router()` do Express por módulo, exportado como default.
- Componha todo endpoint como `validateRequest({ params?, query?, body? })` seguido de `controllerAdapter(<Module>Controller, '<method>')`, nessa ordem, sem nada entre eles.
- Valide o `:id` com o `idParamsSchema` compartilhado (`@shared/schemas/id.schema`).
- Monte o router em `src/routes.ts` sob `/v1/api/...`.
- Monte um path mais específico antes de um path que é seu prefixo. Se `/orders/items` for montado depois de `/orders`, a rota `/:id` de `/orders` captura `items`.
- Documente toda rota no OpenAPI ([Seção 13](#13-openapi)); o `openapi-document.spec.ts` falha caso contrário.

**SHOULD**
- Use paths em kebab-case no plural; aninhe sub-recursos (`/orders/items`).
- Para recursos CRUD, exponha `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`. Atualizações parciais usam `PATCH`; não há `PUT`.
- Importe o `validateRequest` de `@shared/http/middlewares/validate.middleware` e o `controllerAdapter` de `@shared/http/controller.adapter`.

**AVOID**
- Lógica de negócio, formatação de resposta ou `try/catch` em arquivos de rota.
- Middleware extra por rota sem uma decisão.

---

## 6. Controllers

**MUST**
- Classe `@injectable()` cujo construtor injeta apenas as classes de use case do módulo, cada uma com `@inject(<UseCaseClass>)`.
- Leia a entrada de `req.params`, `req.query` e `req.body`, que o `validateRequest` já substituiu pelos valores parseados.
- Defina o status no controller: `create` → `res.status(201).json(...)`; `list`, `getById`, `update` → `res.status(200).json(...)`; `delete` → `res.status(204).send()`. Os testes do OpenAPI conferem esses códigos.
- Retorne o resultado do use case como está (registro do Prisma ou `{ items, total }`); não há mappers de resposta.
- Deixe os erros se propagarem: o `controllerAdapter` os encaminha ao `errorHandler`.

**AVOID**
- Regras de negócio, normalização, verificações de unicidade ou acesso ao banco em um controller.
- Injetar repositórios, o Prisma ou services em um controller.
- Capturar erros ou montar respostas de erro.
- Registrar logs diretamente com `console` (veja a [Seção 15](#15-imports-e-formatação) para o `logger`).

---

## 7. Schemas e validação

**MUST**
- Valide toda entrada com um schema Zod passado ao `validateRequest`.
- Os schemas de criação terminam com `.strict()` (chaves desconhecidas → 400).
- Schemas de atualização: todo campo `.optional()`, `.strict()` e `.refine((data) => Object.keys(data).length > 0, { message: 'At least one field must be provided' })`.
- Schemas de query de listagem: `limit: z.coerce.number().int().min(1).max(100).optional()`, `offset: z.coerce.number().int().min(0).optional()`, `orderBy: z.enum([...sortable fields]).optional()`, `orderDirection: z.enum(['asc', 'desc']).optional()`, `.strict()`.
- Dê a cada número com coerção de uma query de listagem `.openapi({ type: 'integer', minimum, maximum })` com os limites do schema. O zod-to-openapi documenta como nullable um schema que aceita `null`, e o `z.coerce.number()` transforma `null` em `0`, então sem isso `limit` e `offset` ficam documentados como `number | null`. O `type` substitui o schema gerado, então os limites precisam ser repetidos.
- Mantenha os schemas de resposta separados dos schemas de entrada ([Seção 13](#13-openapi)).

**SHOULD**
- Use enums do Prisma para campos enum: `z.enum(Status)`.
- Espelhe os limites das colunas com mensagens explícitas: `.max(100, 'Name must have at most 100 characters')` para `VarChar(100)`.
- Faça coerção apenas em parâmetros de query; campos do body usam `z.number()` / `z.boolean()`.
- Valide entradas só de data com `z.iso.date({ error: '<Field> must be a valid ISO date' })`.

**AVOID**
- Schemas de atualização sem `.strict()`: chaves desconhecidas seriam descartadas em silêncio em vez de rejeitadas.
- Derivar schemas de resposta de schemas de entrada com `.extend(...)`.

Os ids de chave estrangeira nos bodies são `z.string()`: a existência deles é garantida pelo banco de dados, não verificada antes da escrita ([Seção 12](#12-tratamento-de-erros)).

---

## 8. DTOs

**MUST**
- Os DTOs de criação/atualização são type aliases da saída do schema, em `dtos/<operation>-<m>.dto.ts` e reexportados de `dtos/index.ts`: `export type CreateExampleDto = z.infer<typeof createExampleSchema>;`
- Não escreva à mão uma interface que duplique um schema.

**SHOULD**
- Use os DTOs compartilhados para listagens: `ListParamsDto` (entrada) e `PaginatedResponseDto<T>` (saída) de `src/shared/dtos/`.
- Entradas dos use cases: `create` → `Create<Module>Dto`; `update` → `(id: string, Update<Module>Dto)`; `list` → `ListParamsDto`; `getById`/`delete` → `id: string`.

Os DTOs são acoplados aos schemas HTTP por design ([ARCHITECTURE.md §5](ARCHITECTURE.md#5-direção-das-dependências)).

---

## 9. Use cases

**MUST**
- Uma classe por operação em `usecases/<operation>-<m>.usecase.ts`, exportada de `usecases/index.ts`.
- `@injectable()`, um único método público `execute(...)`.
- Exatamente uma dependência no construtor: o repositório do módulo, `@inject(<MODULE>_REPOSITORY) private readonly <module>Repository: I<Module>Repository`.
- `getById`: lance `NotFoundError` quando o repositório retornar `null`, e declare o tipo de retorno sem `| null`.
- Para cada constraint unique do banco de dados: pré-verificação em `create` e `update` e lance `ConflictError`; em `update`, ignore o registro que está sendo atualizado (`existing.id !== id`).
- Lance subclasses de `AppError` para falhas esperadas ([Seção 12](#12-tratamento-de-erros)).

**AVOID**
- Importar o client do Prisma ou chamar `prisma`.
- Importar tipos do Express ou receber `req`/`res`.
- Chamar controllers, outros use cases ou o repositório de outro módulo.
- Copiar uma regra de domínio de outro módulo porque os módulos se parecem.

**SHOULD**
- Normalize os valores de negócio únicos (`trim()` e, quando a caixa não deve importar, `toUpperCase()`) antes da verificação, e persista o valor normalizado: verifique e grave o mesmo valor.
- Chaves unique de uma coluna: use um finder dedicado (`findByName`). Chaves compostas: `findMany({ ...completeKey }, { limit: 1 })` com **todos** os campos da chave definidos; o Prisma descarta filtros `undefined`, então uma chave incompleta amplia a verificação em silêncio.
- `update`: monte `const data = { ...input }` e sobrescreva os campos normalizados.
- `list`: `return this.<module>Repository.findMany({}, params);`.
- `update`/`delete`: conte com o `prismaCall` para o 404 de um registro ausente (Prisma `P2025`); não adicione uma pré-verificação de existência só para produzi-lo.

---

## 10. Repositórios

**MUST**
- Interface em `repositories/i<m>.repository.ts`; implementação `@injectable() export class <Module>Repository implements I<Module>Repository` em `repositories/<m>.repository.ts`; token em `repositories/<m>.tokens.ts`.
- Só as implementações de repositório importam o `prisma` de `@services/database/prisma/prisma.client`.
- Envolva toda escrita (`create`, `update`, `delete`) em `prismaCall`. Ele traduz `P2002` e `P2003` → `ConflictError` e `P2025` → `NotFoundError`.
- Registre o token em `src/shared/container/index.ts` ([Seção 11](#11-injeção-de-dependência)).
- Dê ao `findMany` uma ordenação total: sem `orderBy`, ordene por `createdAt` (por `id` em um model sem timestamps) e, depois de qualquer outro campo, adicione `id` como critério de desempate. Sem uma ordenação total o PostgreSQL devolve as linhas em qualquer ordem, então as páginas de `offset` podem repetir ou pular registros.

**SHOULD**
- Implemente o contrato padrão: `create`, `findById`, `findMany(filters?, params?)`, `update`, `delete`, mais um finder por chave unique de uma coluna (`findByName`).
- Pagine o `findMany` como o exemplo faz: `limit = Math.min(params.limit ?? 20, 100)`, `offset = params.offset ?? 0`, `Promise.all([findMany, count])`, retorne `{ items, total }`.
- Desestruture explicitamente os campos filtráveis de `filters: Partial<Entity>`.
- Retorne os tipos de model do Prisma; `null` dos finders; `void` do `delete`.
- Deixe as leituras sem envolver (o `prismaCall` só importa para escritas).
- Um método de repositório que pode participar de uma transação recebe `tx?: Transaction` por último e usa `asClient(tx)` de `@shared/database/transaction` no lugar do `prisma`. Usar o `prisma` global dentro da transação pega outra conexão do pool e, com `DB_POOL_MAX` pequeno, pode travar.

**AVOID**
- Um método `exists(id)`. Ele adiciona código de que nenhum use case precisa, e não deve ser usado para produzir 404 (o `prismaCall` faz isso).

---

## 11. Injeção de dependência

**MUST**
- Use injeção por construtor com `@inject(...)` em todo parâmetro: classes de use case nos controllers, tokens de repositório nos use cases.
- Marque controllers, use cases e repositórios como `@injectable()`.
- Registre os repositórios em `src/shared/container/index.ts`: `container.registerSingleton<I<Module>Repository>(<MODULE>_REPOSITORY, <Module>Repository);`.
- Não registre controllers nem use cases; o tsyringe os resolve pela classe (transientes) por meio do `controllerAdapter`.

**AVOID**
- Depender de instâncias com escopo de requisição. O container filho por requisição não tem registros com escopo ([ARCHITECTURE.md §6](ARCHITECTURE.md#6-injeção-de-dependência)).
- Instanciar dependências com `new` dentro de handlers ou middlewares: isso contorna a DI.
- Resolver a partir do container no código da aplicação (service locator); só o `controllerAdapter` faz isso.

---

## 12. Tratamento de erros

**MUST**
- Lance subclasses de `AppError` de `@shared/errors/app-error` para falhas esperadas:
  - `BadRequestError` (400) para violações de regra de negócio;
  - `NotFoundError` (404) quando um registro pedido não existe;
  - `ConflictError` (409) para conflitos de valor único e, via `prismaCall`, violações de chave estrangeira;
  - `Unauthorized` (401) e `Forbidden` (403) são lançados pela camada de autenticação, não pelos use cases.
- Deixe os erros se propagarem. Só o `validateRequest` (erros do Zod) e o `errorHandler` (todo o resto) escrevem corpos de erro.
- Deixe a validação do formato da requisição para o Zod; os use cases validam apenas regras de negócio.
- Deixe a existência dos ids referenciados para o banco de dados. O `prismaCall` traduz a violação de chave estrangeira (`P2003`) para `409 { message: 'Operation conflicts with related records', code: 'CONFLICT' }` em toda operação; os use cases não carregam registros de outro módulo para verificar referências.
- Ao adicionar uma subclasse de `AppError` ou um novo `code`, atualize o `appErrorResponseSchema` (`src/shared/schemas/error-response.schema.ts`), as respostas em `src/docs/openapi/responses.ts` quando surgir um novo status, e a lista em `openapi-errors.spec.ts`.

**SHOULD**
- Dê ao `ConflictError` uma mensagem que nomeie o valor em conflito, por exemplo `'Example name already exists!'`.

**AVOID**
- `try/catch` em use cases ou controllers para traduzir erros do Prisma de forma ad hoc.

**Erros do body parser.** O `errorHandler` traduz JSON malformado para 400 `BAD_REQUEST` e um body acima do limite para 413 `PAYLOAD_TOO_LARGE`. Não os trate por módulo.

---

## 13. OpenAPI

Detalhes e fluxo: [ARCHITECTURE.md §11](ARCHITECTURE.md#11-openapi-e-testes), [DEVELOPMENT.md §8](DEVELOPMENT.md#8-openapi--swagger).

**MUST**
- Atualize o `<m>.openapi.ts` sempre que uma rota, schema de requisição, formato de resposta ou status code mudar. Importe os novos arquivos de módulo em `src/docs/openapi/modules.ts` e adicione a tag em `src/docs/openapi/tags.ts`.
- Registre os schemas de entrada e use o valor retornado: `const createExampleInput = openApiRegistry.register('CreateExampleInput', createExampleSchema);`. A entrada de atualização adiciona `.openapi({ minProperties: 1 })`.
- Escreva os schemas de resposta explicitamente em `<m>.schema.ts`, seguindo o model do Prisma serializado para JSON: `decimalString` para `Decimal`, `dateTimeString` para `DateTime`, `.nullable()` para colunas opcionais, nomeados com `.openapi('<Module>')`. A resposta de listagem é `paginatedResponseSchema(<module>Schema).openapi('List<Module>Response')`.
- Documente erros apenas com `responseRef(...)` e `...globalErrorResponses` de `src/docs/openapi/responses.ts`.
- Documente apenas os status codes que o runtime produz: o código de sucesso por método, `400` em toda operação, `404` nas operações com `{id}`, `409` em create/update de models com constraint unique ou chaves estrangeiras e em delete de models referenciados por outros, mais os globais `401`/`403`/`413`/`500`. O `openapi-document.spec.ts` os faz valer.
- Mantenha a segurança global em `document.ts`; não adicione alternativas por operação.
- Escreva os exemplos de entidade na forma JSON que a API devolve: decimais como strings, datas como date-time ISO.
- Adicione novos módulos à tabela `modules` em `src/docs/openapi/__tests__/openapi-contract.spec.ts`.
- Rode `npm run test:run -- src/docs` depois de qualquer mudança de contrato.

**SHOULD**
- Defina um exemplo de entidade e um exemplo de entrada por módulo e reutilize-os em todas as operações.
- Use os resumos `List`, `Create`, `Get by id`, `Update`, `Delete by id`.

**AVOID**
- Schemas de erro genéricos, blocos de resposta de erro inline, schemas de resposta construídos com `.extend()` a partir de schemas de entrada, e registrar um schema sem usar o valor retornado.

---

## 14. Testes

**MUST**
- Use o Vitest; os arquivos de spec são `*.spec.ts` dentro de `__tests__/`, ao lado do código testado.
- Teste os use cases isoladamente: instancie com `new`, passe um mock de repositório escrito à mão; sem container de DI, Prisma ou banco de dados.
- Nas specs de rota, mocke o `controllerAdapter` (`vi.mock('@shared/http/controller.adapter', ...)`) e teste apenas validação e roteamento.
- Mantenha o `npm run test:run` verde, incluindo as specs do OpenAPI.
- Dê a todo repositório uma spec de integração, e a todo módulo uma spec de integração do seu fluxo de API: `<m>.repository.integration.spec.ts` e `<m>.api.integration.spec.ts` em `__tests__/` do módulo, executadas com `npm run test:integration` contra o PostgreSQL. Use a spec de integração para o que um mock não consegue mostrar: constraints e limites de coluna, ordenação e paginação, escritas concorrentes, os erros do Prisma que o `prismaCall` traduz e o que é registrado em log para eles.
- Comece cada teste de integração com um banco vazio (`resetDatabase()` em `beforeEach`) e feche a conexão em `afterAll` (`closeDatabase()`). Nunca os aponte para um banco cujo nome não termine em `_test`: a execução o recusa.

**SHOULD**
- Dê à spec de use case o nome da classe, `describe('CreateExampleUseCase')`, e a todo caso `it('should …')`.
- Construa os mocks e o SUT em `beforeEach`: `repo = { findByName: vi.fn(), create: vi.fn() } as unknown as IExampleRepository; sut = new CreateExampleUseCase(repo);`, e defina os resultados com `mockResolvedValue`.
- Escreva uma spec por use case e cubra os cinco use cases de um módulo.
- Monte o router sob o mesmo path de `routes.ts` nas specs de rota.
- Faça cada caso poder falhar: uma requisição rejeitada por uma regra é válida para todas as outras regras (envie um campo desconhecido junto de um body válido), e os valores que um bug poderia trocar são diferentes (cada chave estrangeira tem o seu próprio valor).
- Quando uma chamada ganhar um argumento opcional, passe-o também no `toHaveBeenCalledWith` (`undefined`). O Vitest compara o número de argumentos, então `fn(a, b, undefined)` não casa com `toHaveBeenCalledWith(a, b)`.
- Ao descartar um campo de uma fixture por desestruturação, adicione `// eslint-disable-next-line @typescript-eslint/no-unused-vars` para que o lint continue sem warnings.

**AVOID**
- `import 'reflect-metadata'` nas specs; o `src/test/setup.ts` já o carrega.
- Afirmar comportamento sabidamente errado como esperado.
- Ler o `.env` real da pessoa desenvolvedora nos testes: o `src/test/setup.ts` define os valores de teste primeiro, e o `dotenv` não os sobrescreve.
- Uma asserção condicional (`if (x) expect(...)`): um teste que passa sem verificar nada. Torne a situação determinística.
- Testar o comportamento do banco de dados apenas com mocks: um mock repete o que você acredita que o banco faz.

---

## 15. Imports e formatação

**MUST**
- Sem imports entre módulos ([Seção 4](#4-estrutura-de-arquivos-e-módulos)).
- Importe primeiro a extensão OpenAPI do Zod nos pontos de entrada: o `app.ts` começa com `import './config/zod-openapi';`, e o `local.ts` importa o `app` antes de qualquer módulo de docs.
- `npm run lint` com 0 erros e `npm run check:ts` passando; o CI roda os dois em pull requests e antes do deploy. Nenhum novo warning de lint.

**SHOULD**
- Dentro de um módulo, use imports relativos (`./`, `../`). Fora do módulo, use os aliases do tsconfig `@shared`, `@services`, `@docs`, `@config` (também definidos no Vitest) e `@modules` (apenas fora de `src/modules`).
- Importe por meio de barrels: `from './usecases'`, `from './schemas'`, `from '../dtos'` (não `./usecases/index`).
- Importe os tipos de model e os enums do Prisma de `@prisma/client`.
- Rode `npm run lint:fix` para aplicar o alinhamento e outras regras corrigíveis.
- Registre logs por meio do `logger` de `@shared/logging/logger`: `logger.info('event_name', { field: value })`. Ele escreve uma linha JSON e adiciona o request id a partir do contexto da requisição. Dê ao evento um nome em `snake_case`, coloque os dados em campos e nunca registre um header, um body, um token, uma chave ou uma connection string. Onde não há contexto de requisição (um listener de `finish`, código que roda antes de o contexto começar), passe `requestId` nos campos.

As ferramentas são a fonte da verdade: [`eslint.config.mjs`](../eslint.config.mjs) e [`tsconfig.json`](../tsconfig.json). Elas exigem indentação de 2 espaços, aspas simples, chaves de objeto alinhadas nos dois-pontos (`key-spacing`), nenhum método de `console` além de `warn`, `error` e `info`, nenhuma variável não usada (argumentos prefixados com `_` são ignorados) e o modo `strict` do TypeScript com decorators e metadata de decorators habilitados. Os finais de linha são LF (`.gitattributes`).

---

## 16. Banco de dados, Prisma e variáveis de ambiente

Fluxos de trabalho: [DEVELOPMENT.md §6](DEVELOPMENT.md#6-alterando-o-banco-de-dados) e [§7](DEVELOPMENT.md#7-adicionando-uma-variável-de-ambiente).

**MUST**
- Toda mudança de schema vem com uma migration commitada, criada por `npm run prisma:migrate:dev -- --name <name>`, seguida de `npm run prisma:generate`.
- Nunca edite uma pasta de migration que já existe; crie uma nova.
- Uma migration é compatível com o código anterior, porque o pipeline a aplica antes de o código novo ser implantado: adicione antes de remover, e nunca renomeie nem apague uma coluna na mesma mudança que deixa de usá-la.
- O SQL de uma nova migration é envolvido em `BEGIN;` / `COMMIT;`, para que uma execução com falha não deixe nada aplicado. O Prisma não desfaz os comandos que rodaram antes de um erro.
- Todo model tem `id String @id @default(cuid())`, `createdAt DateTime @default(now()) @map("created_at")` e `updatedAt DateTime @updatedAt @map("updated_at")`.
- As tabelas usam `@@map("<snake_plural>")`; campos com mais de uma palavra usam `@map("<snake_case>")`.
- Valores monetários usam `Decimal @db.Decimal(18, 2)`.
- Toda constraint unique tem uma pré-verificação no use case ([Seção 9](#9-use-cases)).
- Quando campos mudam, atualize o schema de resposta e o exemplo de entidade; o `openapi-document.spec.ts` os compara com o model do Prisma.
- Uma mudança no `schema.prisma` sem a sua migration faz o `npm run test:integration` falhar antes de qualquer teste (o banco migrado deve ser igual ao schema): crie a migration, não silencie a verificação.
- Leia as variáveis de ambiente por meio do `env` de `src/config/env.ts`, declaradas no seu schema Zod com o tipo, o intervalo e, para uma variável opcional, um padrão (`.default(...)`). Um valor inválido deve interromper a inicialização com uma mensagem clara; nunca faça cast de uma string para um tipo sem verificá-la.
- Adicione toda variável ao `.env.example`. Se o Lambda precisar dela, adicione-a a `provider.environment` no `serverless.yml`. Uma variável **obrigatória** também vai nos dois jobs de deploy do `.github/workflows/deploy.yml`; uma opcional com padrão (como `DB_POOL_MAX`, `${env:DB_POOL_MAX, "2"}`) só precisa deles para ser sobrescrita.
- Adicione um teste em `src/config/__tests__/env.spec.ts` para uma nova regra, e um valor de teste em `src/test/setup.ts` para uma nova variável obrigatória.

**SHOULD**
- Chaves estrangeiras: `<relation>Id String @map("<relation>_id")` com `@@index([<relation>Id])`.
- Colunas de texto: `@db.VarChar(n)`; nomes usam 100.

**AVOID**
- `process.env` fora do `config/env.ts` (e do `prisma.config.ts`, que roda na CLI do Prisma).
- Declarar uma variável como `required` sem ligá-la ao deploy (`serverless.yml`, os jobs de deploy e os secrets do GitHub).
- Aumentar o `DB_POOL_MAX` sem fazer a conta do [SERVERLESS.md](SERVERLESS.md#conexões-com-o-banco-de-dados): no Lambda o banco enxerga os containers vezes o pool.
- Constraints unique compostas que incluem uma coluna anulável e dependem apenas do banco: o PostgreSQL trata os `NULL`s como distintos, então uma constraint assim não impede duplicatas onde a coluna é `NULL`.

---

## 17. Código que não deve ser copiado

Problemas confirmados presentes no código commitado. Não os use como referência. Nenhum registrado ainda.

| # | Padrão | Onde | Por que não | Em vez disso |
|---|---|---|---|---|
| — | — | — | — | — |

Adicione uma linha quando encontrar código que quebre uma regra acima, e espelhe-a em [ARCHITECTURE.md §12](ARCHITECTURE.md#12-inconsistências-arquiteturais-conhecidas).

---

## 18. Pull request / definição de pronto

- [ ] O código segue este documento; qualquer desvio está justificado no PR.
- [ ] O código é direto para outra pessoa desenvolvedora ler e manter.
- [ ] Nenhuma abstração, indireção ou padrão arquitetural desnecessário foi introduzido.
- [ ] Schemas de validação atualizados (`.strict()`, refine, `idParamsSchema`).
- [ ] OpenAPI atualizado se o contrato mudou (paths, schemas de resposta, exemplos, status codes).
- [ ] Testes adicionados/atualizados (specs de use case, spec de rota, tabela de contrato OpenAPI para novos módulos).
- [ ] `npm run lint` (0 erros, sem novos warnings), `npm run check:ts`, `npm run test:run` e `npm run test:integration` passam.
- [ ] `npm run audit:prod` executado, e as diferenças em relação aos achados conhecidos reportadas (ele não bloqueia: [DEVELOPMENT.md §14](DEVELOPMENT.md#14-armadilhas-comuns), armadilha 24).
- [ ] Migration commitada e `prisma generate` executado quando o `schema.prisma` mudou; o [DATA-MODEL.md](DATA-MODEL.md) descreve a mudança.
- [ ] Variáveis de ambiente ligadas em `env.ts`, `.env.example`, `serverless.yml` e no CI quando adicionadas.
- [ ] Registros centrais feitos: `shared/container`, `routes.ts`, `docs/openapi/modules.ts`, `tags.ts`.
- [ ] Diff revisado; sem código de debug; nada da [Seção 17](#17-código-que-não-deve-ser-copiado) copiado.

---

## 19. Referência rápida

```
route ─► validateRequest ─► controllerAdapter ─► Controller ─► UseCase.execute
                                                                  │ @inject(<MODULE>_REPOSITORY)
                                                                  ▼
                                    prisma ◄─ <Module>Repository ◄─ I<Module>Repository
```

| Preocupação | Convenção |
|---|---|
| Legibilidade | Primeiro código legível para humanos, explícito e de fácil manutenção |
| Design | Prefira OOP/padrões simples e consagrados; evite arquitetura especulativa |
| Isolamento de módulos | Sem imports entre módulos |
| Endpoint | `validateRequest(...)` → `controllerAdapter(Controller, 'method')` |
| `:id` | `idParamsSchema` (CUID) |
| Status de sucesso | create 201, list/get/update 200, delete 204 |
| Controller | Apenas use cases; sem lógica, sem try/catch |
| Use case | `@injectable`, um `execute`, um repositório por token |
| Erros esperados | Lance `BadRequestError` / `NotFoundError` / `ConflictError` |
| Acesso ao banco | Apenas a implementação do repositório; escritas envolvidas em `prismaCall` |
| DI | `registerSingleton(TOKEN, Repository)` em `shared/container/index.ts` |
| Schemas de create / update | `.strict()`; update + refine de pelo menos um campo |
| DTOs | `z.infer<typeof schema>` |
| Schemas de resposta | Explícitos, model do Prisma como JSON, `.openapi('<Module>')` |
| Erros no OpenAPI | `responseRef(...)` + `...globalErrorResponses` |
| Variáveis de ambiente | `env` de `config/env.ts` + `.env.example` + serverless + CI |
| Pronto | lint, check:ts, test:run verdes |
