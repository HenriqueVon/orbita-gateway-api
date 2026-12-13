# Template: nodejs-express-lambda-prisma-api

Base para APIs REST que rodam no AWS Lambda: **Node.js 24 · TypeScript · Express 4 · Zod · tsyringe · Prisma 7 (PostgreSQL) · Vitest · Serverless Framework**.

Ele foi extraído de dois serviços do mesmo autor, uma API de negócio e um serviço de identidade, que compartilham a mesma estrutura, e mantém o que os dois têm em comum. Este arquivo é para quem **usa ou evolui o template**. O `npm run init` o apaga, então ele nunca chega a um projeto.

## Criar um projeto

Há duas formas de obter uma cópia: no GitHub, **Use this template** no repositório do template (copia os arquivos sem o histórico); ou copiar esta pasta à mão. Depois:

1. Copie esta pasta para o local do novo repositório (não copie `node_modules` nem `.git`). Pule este passo se você usou **Use this template**.
2. Na cópia, rode:

   ```bash
   npm run init -- --name orders-api
   ```

   | Opção | Efeito |
   |---|---|
   | `--name <name>` | Obrigatória. kebab-case, no máximo 38 caracteres (limites de nome de role e bucket da AWS). Substitui o nome do pacote, o serviço do Serverless, os nomes do bucket e da role de deploy, o payload de health e os nomes dos bancos em `.env.example`. |
   | `--title "<Title>"` | Título usado no documento OpenAPI. Padrão: derivado do nome (`orders-api` → `Orders API`). |
   | `--remove-example` | Apaga o módulo de referência `example`, sua migration e todos os registros dele. |

   O `init` também cria o `.env` a partir de `.env.example` com uma `API_KEY` aleatória (a chave nunca é impressa), remove este arquivo e o script `init`, e apaga a si mesmo. Não precisa de `npm install` antes.
3. Siga os "Next steps" que ele imprime: `docker compose up -d` (ou defina `DATABASE_URL` e `SHADOW_DATABASE_URL` para o seu próprio PostgreSQL), `npm install`, `npm run prisma:generate`, `npm run prisma:migrate:dev`, `npm run dev`.
4. Edite a descrição de uma linha no `README.md`, preencha `docs/DOMAIN.md`, depois rode `git init` e faça o primeiro commit.
5. Crie a branch `develop`: o `CLAUDE.md` e o workflow presumem `develop` e `main`, e **Use this template** copia apenas a branch padrão.
6. Antes do primeiro deploy, crie os environments `dev` e `prd` no GitHub (variáveis e secrets: [docs/DEVELOPMENT.md §11](docs/DEVELOPMENT.md#11-deploy)).

## O que está incluído

| Área | Conteúdo |
|---|---|
| Runtime | App Express envolvido pelo `serverless-http` (`handler.ts`), servidor local com Swagger UI (`local.ts`), `serverless.yml` (HTTP API, `nodejs24.x`, bundle esbuild, `sa-east-1`) |
| Pipeline de requisição | request id (id do API Gateway no Lambda, header `x-request-id`) → log de acesso em JSON → body parser → container de DI filho e contexto da requisição → `/health` (público) → API key → rotas → error handler |
| Configuração | `config/env.ts` valida toda variável com Zod e interrompe a inicialização com uma mensagem clara; um pool de banco pequeno e configurável (`DB_POOL_MAX`) para o Lambda |
| Observabilidade | o `logger` escreve uma linha JSON por evento com o request id (levado por um `AsyncLocalStorage` até o código que não tem `req`); o id é devolvido em `x-request-id` |
| Camadas | rota → `validateRequest` (Zod) → controller → use case → repositório → Prisma, com as regras em [docs/CONVENTIONS.md](docs/CONVENTIONS.md) |
| Erros | subclasses de `AppError`, `prismaCall` (Prisma `P2002`/`P2003`/`P2025` → 409/409/404), erros do body parser → 400/413 |
| OpenAPI | registry do zod-to-openapi, respostas de erro compartilhadas, Swagger UI só no servidor local |
| Testes | Vitest. **Suíte unitária** (use cases, rotas, middlewares, logger, ambiente, specs OpenAPI que comparam o documento com as rotas do Express, o modelo do Prisma, os corpos de erro e o pipeline real) e uma **suíte de integração** em PostgreSQL (repositórios e a API inteira; aplica as migrations e falha se elas diferirem de `schema.prisma`; recusa um banco cujo nome não termine em `_test`) |
| Banco de dados | Prisma 7 com o adapter `pg`, uma migration para o módulo de exemplo e `docker-compose.yml` com um PostgreSQL local (e o banco shadow) que corresponde ao `.env.example` |
| CI/CD | `validate` + `integration` (service container de PostgreSQL) → `migrate` → `deploy` por environment (GitHub Actions + role OIDC da AWS), um throttle global no API Gateway e o Dependabot (semanal, agrupado; upgrades major de Express e Serverless são ignorados de propósito) |
| Exportação OpenAPI | `npm run docs:openapi` escreve o documento em JSON |
| Docs e IA | `CLAUDE.md` e `docs/` com arquitetura, convenções, guia de desenvolvimento, um esqueleto de domínio, uma referência do modelo de dados com uma spec que a mantém completa (`docs/DATA-MODEL.md`), seis decision records (`docs/adr/`), os trade-offs de rodar no Lambda (`docs/SERVERLESS.md`) e os limites da API key (`docs/SECURITY.md`) |
| Exemplo | `src/modules/example`: um CRUD completo com testes e OpenAPI, para copiar ao adicionar um módulo |

## Apenas no repositório do template

Estes arquivos descrevem ou exibem o template, então o `npm run init` os apaga e um projeto nunca os herda:

| Arquivo | Finalidade | Configuração única no GitHub |
|---|---|---|
| `TEMPLATE.md`, `CHANGELOG.md`, `SECURITY.md` | O guia, o histórico de versões e a política de segurança do template | Settings → Security → habilite **Private vulnerability reporting** (a política aponta para ele) |
| `.github/workflows/docs.yml`, `.github/pages/` | Publica o documento OpenAPI como uma página estática de Swagger UI (GitHub Pages) | Settings → Pages → Source: **GitHub Actions** |
| `.github/workflows/codeql.yml` | Code scanning com CodeQL, gratuito apenas em repositórios públicos (os privados precisam do GitHub Advanced Security) | nenhuma (roda a cada push e semanalmente) |
| `.github/workflows/template-init.yml` | Testa o template **como gerador**: roda `npm run init` em uma cópia, nos dois modos (com e sem o exemplo), confere que nenhum nome, marcador ou arquivo exclusivo do template restou, e roda `npm ci`, lint, checagem de tipos e as duas suítes de teste no projeto gerado (os testes de integração em um service container de PostgreSQL) | nenhuma |

O bloco do `README.md` entre `<!-- @template:only:start -->` e `<!-- @template:only:end -->` (a vitrine) também some. O site do Pages carrega o Swagger UI de `unpkg.com` em uma versão fixa; atualize `swagger-ui-dist` em `.github/pages/index.html` quando atualizar.

Para lançar uma versão: adicione as mudanças em `[Não lançado]` no `CHANGELOG.md`, mova-as para uma nova versão e crie o release no GitHub com a tag `vX.Y.Z`.

## Decisões por trás do template

Elas foram tomadas quando o template foi criado. Mude-as no template, não em cada projeto.

1. **Módulo de referência.** Um CRUD `example` completo está incluído e pode ser removido com `--remove-example`. Um módulo vivo mantém o padrão documentado executável e testado.
2. **Personalização.** Um script `init` sem dependências, e não um find/replace manual nem uma CLI geradora.
3. **Autenticação.** Apenas a checagem estática de `x-api-key`. Projetos que ficam atrás de um serviço de identidade adicionam eles mesmos um middleware de bearer token.
4. **`/health` é público.** Na API de negócio ele exigia a API key e um bearer token, o que quebra as checagens de load balancer e de uptime. No serviço de identidade ele já era público.
5. **As migrations usam `DIRECT_DATABASE_URL`** (vindo do serviço de identidade): um connection pooler como o PgBouncer pode quebrar o schema engine do Prisma. Um projeto sem pooler define os dois secrets com o mesmo valor.
6. **O acesso às variáveis de ambiente** passa por `config/env.ts` em todo lugar, inclusive em `prisma.client.ts` (a API de negócio lia `process.env` ali). O arquivo valida as variáveis com um schema Zod, então um valor errado falha na inicialização. Os valores de teste das variáveis obrigatórias ficam em `src/test/setup.ts`.
7. **Os logs são linhas JSON escritas com `console`**, não uma biblioteca de logging. Não custa dependência nem cold start, e o CloudWatch consegue filtrar por campo. Pino ou o AWS Lambda Powertools são upgrades razoáveis quando um projeto precisar de sampling, child loggers ou tracing; o `logger` é o único lugar a mudar.
8. **O pool de banco é pequeno por padrão** (`DB_POOL_MAX=2`) e o API Gateway limita a API (50 requisições por segundo, burst de 100). Ambos são pontos de partida para um Lambda que divide um banco com outros containers; o [docs/SERVERLESS.md](docs/SERVERLESS.md) explica a conta. Mude-os por projeto.
9. **Os testes de integração usam o mesmo PostgreSQL do desenvolvimento** (Docker Compose localmente, um service container no CI), não Testcontainers: sem dependência extra e sem acesso dos testes ao socket do Docker, ao preço de um banco que precisa ser iniciado antes. A suíte unitária continua livre de qualquer banco.
10. **Duas coisas que os mocks não mostraram.** A primeira execução de integração descobriu que, com o adapter pg do Prisma 7, uma violação de unicidade informa o nome da constraint (`meta.driverAdapterError.cause.constraint.index`), e não as colunas que o código herdado procurava, então o `prismaCall` registrava uma linha incompleta; agora ele lê os dois formatos. E o `safeCompare`, herdado dos dois serviços, retornava cedo quando os comprimentos diferiam; agora ele compara hashes SHA-256.

## O que ficou de fora de propósito

- Tudo que é específico de domínio: os módulos financeiros da API de negócio, os módulos do serviço de identidade (usuários, sessões, login social, MFA), jobs e scripts.
- Autenticação por bearer token e os tipos `UpstreamAuthError`/`TooManyRequestsError`. Adicione-os junto com a funcionalidade que precisar deles.
- Endpoints de exclusão/pagamento em lote e seus tipos `Resources*Error` (existem apenas na API de negócio).
- O método `exists()` do repositório, que todo repositório da API de negócio declara e nenhum usa.
- Uma biblioteca de logging, JWT ou RBAC, rate limits por chamador, CORS e headers de segurança. São extensões para um projeto que precise delas; o [docs/SECURITY.md](docs/SECURITY.md) lista o que o template não entrega.
- Eliminar o container de DI filho por requisição. Hoje ele não é usado (nada tem escopo de requisição) e está documentado assim no [ADR 0005](docs/adr/0005-tsyringe-for-dependency-injection.md); removê-lo é uma pequena simplificação para um projeto que tenha certeza de que nunca precisará de um.

## Diferenças em relação aos repositórios de origem (corrigidas na extração)

| Problema na origem | No template |
|---|---|
| O pacote npm `crypto` em `dependencies` (um stub obsoleto; o Node já tem `crypto` embutido) | Removido |
| `typescript-eslint` em `dependencies`, mais pacotes `@typescript-eslint/*` redundantes | Apenas `typescript-eslint`, em `devDependencies` |
| `eslint.config.mjs` importa `globals` e `@eslint/js`, que não estavam declarados | Declarados em `devDependencies` |
| O CI rodava `npm run test` (modo watch) | O CI roda `npm run test:run` |
| `findMany` sem ordenação total em quatro repositórios da API de negócio | Ordenado por `createdAt` (ou pelo campo pedido) mais `id` |
| `limit`/`offset` com coerção documentados como `number \| null` | `.openapi({ type: 'integer', ... })` |
| Finais de linha CRLF/LF misturados | `.gitattributes` força LF |
| Uma pasta solta `undefined/temp` e texto de README de projeto pessoal na API de negócio | Não foram trazidos |
| `tsconfig.json` com `moduleResolution: "Node"` e `baseUrl`, que o TypeScript 6 reporta como erros (removidos no 7) | `module: "preserve"` e `paths` relativos; verificado no TypeScript 5.9.3 e 6.0.3. Adicionar `ignoreDeprecations` em vez disso não basta: o TypeScript 6 também verifica `import 'dotenv/config'`, que a resolução antiga não encontra |

## Itens conhecidos herdados dos repositórios de origem

- O **Serverless Framework v3** chegou ao fim da vida. O `serverless package` imprime `provider.runtime must be equal to one of the allowed values` para `nodejs24.x` (apenas um aviso de validação: os dois repositórios de origem fazem deploy assim), e a árvore de dependências traz pacotes obsoletos (`aws-sdk` v2, `glob` antigo). Migrar para a v4 muda as regras de licenciamento e de login, então é uma decisão a tomar à parte.
- O **Express 4** foi mantido para acompanhar os dois repositórios. O `openapi/__tests__/helpers.ts` lê internos do router do Express 4 para listar as rotas; migrar para o Express 5 significa reescrever esse helper.
- O `provider = "prisma-client-js"` do Prisma (o gerador padrão da 7.x) com imports de `@prisma/client`, como nos dois repositórios.
- **Três achados do `npm audit` na cadeia da CLI do Prisma** (`effect` → `@prisma/config` → `prisma`) que só um downgrade do `prisma` resolve. Eles não estão no bundle do Lambda, então o `npm run audit:prod` os reporta e o CI não bloqueia por isso ([docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#14-armadilhas-comuns), armadilha 24). Qualquer outra coisa que ele reportar é nova. Reverifique após cada release do Prisma: quando uma corrigir a cadeia, remova o achado conhecido.

## Evoluir o template

- No GitHub, o repositório está marcado como **template repository** (Settings → General). Os jobs de migrate e deploy do `deploy.yml` o ignoram por meio de `!github.event.repository.is_template`, então só `validate` e `integration` rodam ali (verificado no push de 2026-12-01: ambos passaram e os quatro jobs de migrate e deploy foram pulados).
- Mantenha-o **executável**, e mantenha executável o que ele **gera**: o workflow `Test the init script` faz isso a cada push e pull request (roda o `init` nos dois modos e as verificações do projeto gerado). Para reproduzir localmente, copie a pasta para outro lugar, rode `npm run init -- --name x-api` (e de novo com `--remove-example`), depois `npm ci`, `npm run prisma:generate`, `npm run lint`, `npm run check:ts` e `npm run test:run`; faça isso no Linux, como o CI (veja a nota sobre o lockfile abaixo).
- Uma spec que você adicionar também precisa passar no projeto gerado **sem** o módulo de exemplo, onde o documento OpenAPI não tem operações: sem paths, sem respostas compartilhadas e sem schemas, então `document.components` pode estar ausente. Leia-o com um fallback e exija conteúdo apenas quando `Object.keys(document.paths).length > 0`, como a spec de integridade faz. Procurar nomes que sobraram no projeto gerado não pega isso, mas os testes dele pegam: rode os dois modos com os testes antes de fazer push.
- Ao adicionar um arquivo que só faz sentido no template, inclua-o em `TEMPLATE_ONLY` em `scripts/init.mjs` **e** na lista do workflow acima, ou um projeto o herdará e o workflow falhará.
- Comentários marcadores permitem que o `init` personalize arquivos. `// @template:example:start` … `// @template:example:end` envolvem toda linha que registra o módulo de exemplo (e `<!-- @template:only:start/end -->` envolve o texto de que só o template precisa). Ao adicionar um registro do exemplo em algum lugar, envolva-o nesses marcadores.
- Os placeholders são valores reais: `my-service-api`, `My Service API` e `my_service_api`. Não os use para mais nada, porque o `init` substitui toda ocorrência.
- Melhorias descobertas em um projeto (um middleware melhor, uma convenção) são portadas para o template à mão, com as verificações acima. Os projetos não sincronizam automaticamente com o template.
- O `package-lock.json` é commitado para que o `npm ci` funcione na primeira execução do CI. Regenere-o **no Linux** ao mudar uma dependência (um lockfile feito no Windows pode não ter pacotes opcionais de outras plataformas e quebrar o `npm ci` no CI): veja [docs/DEVELOPMENT.md §14](docs/DEVELOPMENT.md#14-armadilhas-comuns), armadilha 23. O Dependabot roda no Linux, então os pull requests dele são seguros.
