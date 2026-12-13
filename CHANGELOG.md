# Changelog

Todas as mudanças relevantes do template são registradas aqui, seguindo o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Os projetos criados a partir do template não herdam este arquivo (o `npm run init` o apaga).

## [Não lançado]

### Adicionado

- Testes de integração em um PostgreSQL real (`npm run test:integration`): o repositório e a API inteira do módulo de exemplo, com uma verificação de que as migrations produzem exatamente o `schema.prisma`. A execução recusa um banco cujo nome não termine em `_test`. O CI os executa em um job `integration` (service container de PostgreSQL) que precisa passar antes das migrations e do deploy.
- Logs JSON estruturados por meio do `logger`, uma linha de log de acesso por requisição e um request id: o id do API Gateway no Lambda, um `x-request-id` válido enviado pelo chamador, ou um UUID. Ele é devolvido no header `x-request-id` e levado até o código sem `req` por um `AsyncLocalStorage`.
- `DB_POOL_MAX` (padrão 2) para limitar as conexões de cada container do Lambda, e um throttle global no API Gateway (50 requisições por segundo, burst de 100) no `serverless.yml`.
- Um workflow que testa o script `init` (apenas no repositório do template): ele roda `npm run init` em uma cópia nos dois modos e confere que nenhum texto do template nem arquivo exclusivo dele restou no projeto gerado, depois roda `npm ci`, lint, checagem de tipos e as duas suítes de teste nele.
- `npm run audit:prod` (`npm audit --omit=dev`), uma regra no `CLAUDE.md` e na definição de pronto para rodá-lo ao fim de toda tarefa e reportar as diferenças em relação aos achados conhecidos, e uma armadilha que os lista: três na cadeia da CLI do Prisma, que só um downgrade do `prisma` resolve. Ele não bloqueia o CI.
- O documento OpenAPI descreve o header `x-request-id` em toda resposta de erro compartilhada e diz na sua descrição que toda resposta o traz, e que o `429` do throttle do API Gateway vem do gateway, antes de a API executar. Uma spec mantém os dois no lugar.
- Documentação: seis architecture decision records (`docs/adr/`), `docs/SERVERLESS.md` (cold starts, conexões com o banco, concorrência, limites, quando não usar o Lambda) e `docs/SECURITY.md` (limites da API key, rotação, o que adicionar antes de usar dados reais). O guia de desenvolvimento ganhou a estratégia expand → migrate → contract, como fazer rollback e como proteger o `prd`.

### Alterado

- O `config/env.ts` valida toda variável com um schema Zod e interrompe a inicialização com uma mensagem que lista todos os problemas. A `API_KEY` precisa ter pelo menos 16 caracteres, o `NODE_ENV` precisa ser um valor conhecido e o `DOCS_ENABLED` é um booleano.
- O `safeCompare` compara hashes SHA-256, então não retorna mais cedo quando os comprimentos diferem e não revela o comprimento da chave.
- O `errorHandler` e o `prismaCall` registram logs por meio do `logger` com o request id, em vez de linhas simples de `console`.
- Os middlewares seguem a ordem request id, log de acesso, body parser, contexto da requisição, então uma requisição rejeitada pelo body parser também tem um id e uma linha de log.
- O `tsconfig.json` não usa mais `moduleResolution: "Node"` e `baseUrl`, ambos obsoletos no TypeScript 6 e removidos no 7: ele define `module: "preserve"` (que implica a resolução `bundler` que o esbuild e o tsx já usam) e escreve os aliases de path relativos ao arquivo (`"@shared/*": ["./src/shared/*"]`). A checagem de tipos, o lint, as duas suítes de teste, o `tsx`, o servidor local e o bundle do esbuild dão o mesmo resultado no TypeScript 5.9.3 e 6.0.3, então um projeto pode atualizar o TypeScript sem tocar na configuração.
- O ESLint e o `@eslint/js` passaram para a versão 10 (devem mudar juntos: o `@eslint/js` 10 exige o `eslint` 10 como peer). A nova regra `preserve-caught-error` pede o erro original como `cause` de um erro relançado, o que o setup de integração agora faz.
- O `cross-spawn` passa de 7.0.6 para 7.1.2 no lockfile, o que corrige o advisory GHSA-ghv9-86vm-4v8m (injeção de comando no Windows ao executar arquivos batch; é uma dependência transitiva, e o Lambda roda no Linux). Só o lockfile mudou, feito no Linux com `npm audit fix --omit=dev --package-lock-only`.
- Atualizações de dependências: `@asteasolutions/zod-to-openapi` 9 (breaking change apenas de tipos, não usada pelo código), `dotenv` 18, `esbuild` 0.28, `globals` 17 e `concurrently` 10. As versões major de Express, Serverless, TypeScript, `serverless-offline`, Vitest e `@types/node` são ignoradas de propósito.

### Corrigido

- O log de uma violação de unicidade no `prismaCall` não trazia a constraint: com o adapter pg do Prisma 7, o erro traz o nome do índice (`meta.driverAdapterError.cause.constraint.index`), e não as colunas. Os dois formatos são lidos agora.

## [1.0.0] - 2026-11-20

Primeiro release.

### Adicionado

- API Express 4 no AWS Lambda (`serverless-http`, Serverless Framework 3, esbuild) com servidor local e Swagger UI.
- Estrutura de módulos em camadas (rota → validação Zod → controller → use case → repositório → Prisma) com injeção de dependência por meio do tsyringe, e um módulo CRUD de referência `example` com testes.
- Prisma 7 em PostgreSQL com o adapter `pg`, tradução de erros do `prismaCall` e uma primeira migration.
- Autenticação estática por `x-api-key`, uma rota `/health` pública e um modelo de erro compartilhado (`AppError`, erros do body parser).
- Documento OpenAPI escrito à mão e verificado por testes contra as rotas do Express, o modelo do Prisma, os corpos de erro e o pipeline real de requisições.
- `npm run init`, um script sem dependências que dá nome a um projeto novo e pode remover o módulo de exemplo.
- Pipeline do GitHub Actions (validate, migrate, deploy por environment por meio de uma role OIDC da AWS).
- `docker-compose.yml` com um PostgreSQL local que corresponde ao `.env.example`.
- `npm run docs:openapi` para exportar o documento OpenAPI, publicado como uma página estática de Swagger UI no GitHub Pages.
- Dependabot, CodeQL e uma política de segurança.
- `CLAUDE.md` e `docs/` com arquitetura, convenções, guia de desenvolvimento e um esqueleto de domínio.

[Não lançado]: https://github.com/HenriqueVon/template-nodejs-express-lambda-prisma-api/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/HenriqueVon/template-nodejs-express-lambda-prisma-api/releases/tag/v1.0.0
