# 0002. Módulos compostos por rota, controller, use case e repositório

- **Status:** Aceito
- **Data:** 2026-11-23

## Contexto

As regras de negócio devem ser testáveis sem HTTP e sem banco de dados, o código que conversa com o banco deve ficar em um só lugar, e uma pessoa desenvolvedora deve encontrar os mesmos arquivos nas mesmas pastas em todo recurso. O excesso de engenharia também é um risco: os serviços são centrados em CRUD, e um design com muitas camadas custaria mais do que devolve.

## Decisão

Todo recurso é um **módulo** em `src/modules/<nome>/` com uma rota, um controller, um use case por operação, uma interface de repositório com sua implementação, schemas Zod e DTOs. O fluxo é rota → `validateRequest` → controller → use case → repositório → Prisma. O controller define o status e não contém regras; o use case contém as regras e nunca importa o Prisma; só o repositório toca o banco de dados; **os módulos nunca importam uns aos outros**.

## Alternativas consideradas

- **Controllers que chamam o Prisma diretamente.** Menos arquivos, mas as regras ficam amarradas ao Express e ao banco, então testá-las exige os dois.
- **Uma classe de service por módulo.** Ela junta operações sem relação e cresce; um use case por operação mantém cada regra pequena e o seu teste ao lado.
- **DDD, hexagonal ou CQRS.** Rejeitados por enquanto (`docs/CONVENTIONS.md`, "Design e legibilidade"): acrescentam conceitos de que os serviços ainda não precisam, e um padrão adicionado sem um problema demonstrado é um custo para toda pessoa que lê o código.

## Consequências

- Os use cases são testados com um mock de repositório escrito à mão, em milissegundos; o repositório é testado contra um banco real ([testes de integração](../DEVELOPMENT.md#10-testes)).
- Um módulo CRUD tem cerca de vinte arquivos. Isso é cerimônia para um recurso trivial, por isso o template traz o módulo `example` para copiar e os passos para fazê-lo ([DEVELOPMENT.md §4](../DEVELOPMENT.md#4-como-adicionar-um-novo-módulo)).
- Como os módulos são isolados, uma regra que atravessa dois módulos não tem um lar óbvio. Ela exige uma decisão explícita (um novo ADR), não um import.
