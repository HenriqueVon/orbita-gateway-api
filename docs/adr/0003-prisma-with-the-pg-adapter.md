# 0003. Prisma 7 com o driver adapter `pg`

- **Status:** Aceito
- **Data:** 2026-11-23

## Contexto

Os serviços usam PostgreSQL e querem queries tipadas, um schema que seja a única fonte da verdade e migrations que o pipeline consiga aplicar. O código roda no Lambda, onde cada container abre as próprias conexões e o tamanho do pacote importa.

## Decisão

Usar o **Prisma** como ORM e ferramenta de migrations, com o **`@prisma/adapter-pg`**: as queries passam pelo driver `pg` e seu pool, que a aplicação configura (`DB_POOL_MAX`). O schema é o `schema.prisma`; as migrations são SQL commitado e são aplicadas pelo `prisma migrate deploy` no pipeline.

## Alternativas consideradas

- **Drizzle ou Kysely.** Mais próximos do SQL e mais leves. O Prisma foi mantido pelas suas migrations, pelos tipos gerados para cada model e pela velocidade de escrever CRUD.
- **TypeORM.** Entities baseadas em decorators e um estilo active-record, que se encaixam pior no design em camadas do que um client atrás de uma interface de repositório.
- **`pg` puro.** Controle máximo, mas todo tipo, mapeamento e migration é escrito à mão.

## Consequências

- Os tipos acompanham o schema, e uma mudança de schema sem a sua migration é pega pelos testes de integração (eles comparam o banco migrado com o `schema.prisma`).
- Os erros do Prisma trazem códigos próprios. O `prismaCall` traduz os que têm significado HTTP (`P2002`, `P2003`, `P2025`) e é o único lugar que os conhece. O formato desses erros depende do driver e da versão: o adapter pg do Prisma 7 informa a constraint violada como `meta.driverAdapterError.cause.constraint.index`, e não como as colunas, o que os testes unitários com mocks não tinham mostrado e os de integração mostraram.
- O pool é por processo, então no Lambda as conexões se multiplicam com os containers: veja [SERVERLESS.md](../SERVERLESS.md#conexões-com-o-banco-de-dados).
- A ferramenta de migrations precisa de uma conexão direta, não de um pooler (`DIRECT_DATABASE_URL`), e o client precisa ser gerado (`prisma generate`) antes da checagem de tipos e dos testes.
