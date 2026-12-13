# 0001. Express com uma estrutura de módulos explícita, e não NestJS

- **Status:** Aceito
- **Data:** 2026-11-23

## Contexto

A API roda no AWS Lambda, onde o tamanho do bundle e o trabalho feito quando o código carrega se somam ao cold start. O time precisa de uma estrutura que seja a mesma de um serviço para o outro, e de validação, injeção de dependência e documentação que uma pessoa nova consiga ler no código.

## Decisão

Usar o **Express 4** (envolvido pelo `serverless-http`) e colocar a estrutura no código e nas regras, em vez de em um framework: módulos ([ADR 0002](0002-modules-with-use-cases-and-repositories.md)), Zod na borda HTTP, tsyringe para injeção ([ADR 0005](0005-tsyringe-for-dependency-injection.md)) e convenções documentadas que os testes fazem valer onde podem.

## Alternativas consideradas

- **NestJS.** Entrega módulos, injeção, validation pipes e guards prontos, mas é um framework maior para carregar a cada cold start, amarra o código aos seus decorators e ao seu sistema de módulos, e a maior parte da sua estrutura duplicaria o que o `docs/CONVENTIONS.md` já declara. É a melhor escolha para um time grande que quer que o framework imponha a estrutura.
- **Fastify.** Mais leve e mais rápido que o Express, com um bom adapter para Lambda. O Express foi mantido pelo tamanho do seu ecossistema e porque os dois serviços de onde o template veio já o usavam; o código da aplicação não está preso a ele, então uma troca continua possível.
- **Hono.** Muito pequeno e feito para runtimes como o Lambda, mas mais novo, com menos exemplos e middlewares disponíveis.

## Consequências

- O bundle continua pequeno e o código é Express puro, que a maioria das pessoas de backend já conhece.
- A estrutura é sustentada por convenções e testes, não pelo framework: um módulo que as ignore ainda compila. Por isso as regras estão escritas e as specs OpenAPI falham quando o código se desvia.
- O Express 4 é a linha mais antiga. O `src/docs/openapi/__tests__/helpers.ts` lê os internos do seu router para listar as rotas, então migrar para o Express 5 significa reescrever esse helper. A configuração do Dependabot ignora a versão major de propósito.
