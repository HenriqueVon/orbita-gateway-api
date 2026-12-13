# 0005. tsyringe para injeção de dependência

- **Status:** Aceito
- **Data:** 2026-11-23

## Contexto

Os use cases dependem de interfaces de repositório, e os controllers dependem de use cases. Os testes precisam construí-los com fakes, e a aplicação precisa de um único lugar que decida qual implementação é a real.

## Decisão

Usar o **tsyringe** com injeção por construtor. Os repositórios são registrados uma única vez, como singletons, sob um token string em `src/shared/container/index.ts`. Controllers e use cases são classes `@injectable()` resolvidas pela classe, e todo parâmetro de construtor leva um `@inject(...)` explícito.

## Alternativas consideradas

- **Ligação manual** (um arquivo que chama `new` para cada classe). Sem decorators e sem `reflect-metadata`, e as dependências ficam o mais visíveis possível. É uma escolha razoável e a mais barata de entender, mas o arquivo de ligação cresce a cada módulo e a cada operação.
- **InversifyJS ou a injeção do NestJS.** Mais recursos (escopos, módulos) do que os serviços usam, e uma dependência mais pesada.

## Consequências

- Os decorators exigem `experimentalDecorators` e `emitDecoratorMetadata` no `tsconfig.json` e `import 'reflect-metadata'` primeiro. O esbuild, que empacota o Lambda e roda os testes, não emite metadata de decorators, então os tipos não podem ser usados para achar uma dependência: o `@inject(...)` é obrigatório em **todo** parâmetro.
- O `controllerAdapter` resolve o controller a partir de um container filho por requisição. Nada é registrado com ciclo de vida com escopo, então esse container não torna nada com escopo de requisição: toda requisição compartilha os singletons. Ele foi mantido para que uma futura dependência com escopo de requisição (a pessoa usuária atual, por exemplo) tenha um lugar; se essa necessidade nunca vier, removê-lo é uma simplificação pequena e segura.
- Um repositório não registrado só falha quando uma requisição o resolve. Nenhum teste verifica o `src/shared/container/index.ts`: os testes de integração que passam pelo app real é que pegam um registro faltando.
