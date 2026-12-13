# 0006. OpenAPI escrito à mão e verificado por testes

- **Status:** Aceito
- **Data:** 2026-11-23

## Contexto

O contrato da API é aquilo de que outros times e clientes dependem, e uma documentação que se afasta do código é pior que nenhuma. Uma documentação gerada a partir de decorators ou anotações ainda pode estar errada sobre o que o runtime faz (os status codes, os corpos de erro, os exemplos).

## Decisão

Manter o documento OpenAPI **no código, escrito à mão** com o `zod-to-openapi`, reaproveitando os schemas Zod que validam as requisições, e fazer os **testes falharem quando ele se desviar**:

- toda rota do Express é documentada, e só essas rotas;
- cada operação documenta o status de sucesso que o seu método usa, os erros globais, `400`, `404` onde há um `{id}`, e `409` onde uma constraint de unicidade ou chave estrangeira pode falhar;
- todo exemplo documentado passa pela rota, validação, controller e use case reais (com um repositório mockado) e deve produzir o status e o corpo documentados;
- os corpos de erro correspondem ao que os middlewares produzem, e cada schema de resposta tem os campos e tipos JSON do seu model do Prisma.

## Alternativas consideradas

- **Gerar o documento a partir das rotas** (decorators, `tsoa`, NestJS Swagger). Menos a escrever, mas o documento gerado descreve o que foi anotado, não necessariamente o que executa, e acrescenta anotações ao código.
- **Contract first** (escrever o arquivo OpenAPI, gerar stubs de servidor e validadores). A garantia mais forte e a escolha certa para APIs públicas com muitos consumidores, mas traz uma etapa de geração de código e uma segunda fonte da verdade para manter em ordem.
- **Sem documentação.** Não é uma opção para uma API com consumidores.

## Consequências

- O contrato é verificado em todo pull request, e os exemplos no Swagger têm a garantia de serem aceitos pela API.
- Há alguma duplicação (um schema Zod e uma definição de path para cada operação) e as specs presumem as cinco operações CRUD de um módulo. Uma rota fora desse formato precisa das suas próprias verificações ([DEVELOPMENT.md §5](../DEVELOPMENT.md#5-como-adicionar-ou-alterar-um-endpoint)).
- O helper de listagem de rotas depende dos internos do router do Express 4 ([ADR 0001](0001-express-instead-of-nestjs.md)).
