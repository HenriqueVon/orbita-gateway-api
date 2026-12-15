# Architecture Decision Records

Um ADR registra **uma decisão, por que ela foi tomada e o que ela custa**, para que a próxima pessoa desenvolvedora distinga uma escolha deliberada de um acidente e possa mudá-la sabendo o que ela protegia. Eles são curtos de propósito.

Estes registros descrevem as fundações do template. Foram escritos quando o template foi criado, a partir de dois serviços que já usavam essas escolhas. Um projeto os mantém como ponto de partida e **substitui** um deles por um novo ADR quando decidir diferente (marque o antigo como `Substituído por NNNN`). Nunca edite uma decisão aceita para dizer outra coisa: adicione um novo registro.

| # | Decisão | Status |
|---|---|---|
| [0001](0001-express-instead-of-nestjs.md) | Express com uma estrutura de módulos explícita, e não NestJS | Aceito |
| [0002](0002-modules-with-use-cases-and-repositories.md) | Módulos compostos por rota, controller, use case e repositório | Aceito |
| [0003](0003-prisma-with-the-pg-adapter.md) | Prisma 7 com o driver adapter `pg` | Aceito |
| [0004](0004-lambda-with-the-serverless-framework.md) | Um único Lambda para a API inteira, implantado com o Serverless Framework | Aceito |
| [0005](0005-tsyringe-for-dependency-injection.md) | tsyringe para injeção de dependência | Aceito |
| [0006](0006-openapi-written-by-hand-and-checked-by-tests.md) | OpenAPI escrito à mão e verificado por testes | Aceito |
| [0007](0007-identity-module-and-user-sessions.md) | Módulo de identidade com sessões de usuário | Aceito |
| [0008](0008-budget-reservation-with-a-conditional-update.md) | Reserva do orçamento com um UPDATE condicional | Aceito |
| [0009](0009-audit-trail-written-in-two-steps.md) | Trilha de auditoria gravada em duas etapas | Aceito |
| [0010](0010-masking-cpf-and-email-before-the-model.md) | Máscara de CPF e e-mail antes do modelo | Aceito |

## Formato

Copie este esqueleto para `NNNN-titulo-curto.md` (próximo número, título em kebab-case) e adicione uma linha à tabela acima.

```markdown
# NNNN. Título da decisão

- **Status:** Proposto | Aceito | Substituído por NNNN
- **Data:** AAAA-MM-DD

## Contexto
A situação e as forças em jogo: o que faz disto uma decisão.

## Decisão
O que fazemos, em uma ou duas frases.

## Alternativas consideradas
Cada opção e por que não foi escolhida.

## Consequências
O que fica mais fácil, o que fica mais difícil e o que aceitamos.
```
