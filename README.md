# Órbita Gateway API

> Gateway de IA da plataforma Órbita: autentica o usuário, roteia cada pedido para um entre dois modelos, aplica o orçamento mensal por equipe e audita o uso, com isolamento por tenant.

Este é o backend do desafio de Tech Lead. A documentação central, com o SDD, a arquitetura, os fluxos, os evals, o roadmap, a instalação e as evidências, está no [orbita-product-docs](https://github.com/HenriqueVon/orbita-product-docs); a interface do Office, do Dev e da auditoria está no [orbita-assistant-web](https://github.com/HenriqueVon/orbita-assistant-web). Os conceitos de negócio deste serviço estão em [docs/DOMAIN.md](docs/DOMAIN.md).

## O que o Gateway faz

- **Identidade:** login por senha (Argon2id), sessão com refresh token rotativo, logout e `GET /auth/me`; cada usuário pertence a um tenant e a uma ou mais equipes.
- **Roteamento:** cada pedido vai para o modelo econômico ou para o avançado, por uma regra de complexidade (tipo de tarefa e tamanho do texto), e a resposta traz o modelo e o motivo.
- **Orçamento:** limite mensal por equipe, com reserva atômica, aviso a partir de 80% e bloqueio sem cobrança quando o pedido não cabe no saldo.
- **Privacidade:** CPF e e-mail são trocados por `[CPF]` e `[EMAIL]` antes de o texto chegar ao modelo.
- **Auditoria:** uma linha por pedido, recusados inclusive, sem o texto nem a resposta; só o `TENANT_ADMIN` lê, e só a do próprio tenant.
- **Modelos simulados:** os dois modelos são adapters determinísticos; nenhum provider real é chamado.

**Stack:** TypeScript · Express 4 · Zod · tsyringe · Prisma 7 (PostgreSQL 17) · Vitest · AWS Lambda (Serverless Framework).

## Início rápido

Requisitos: Node.js 24 (veja `.nvmrc`), npm e Docker com o Compose (ou qualquer PostgreSQL 17 sob seu controle). As portas padrão são a `3000` da API e a `5432` do banco; se alguma estiver ocupada, veja "Portas ocupadas" abaixo.

**1. Dependências**

```bash
npm ci
```

**2. Variáveis de ambiente.** Copie o exemplo e edite o `.env` (nunca o versione):

```bash
cp .env.example .env
```

No PowerShell, use `Copy-Item .env.example .env`. Defina três valores, todos obrigatórios para a demonstração:

| Variável | Regra | Para que serve |
|---|---|---|
| `API_KEY` | pelo menos 16 caracteres | Identifica o chamador (o BFF do web). Toda rota, menos `/health`, exige o header `x-api-key`. |
| `JWT_SECRET` | pelo menos 32 caracteres | Assina os tokens de acesso. |
| `SEED_PASSWORD` | pelo menos 12 caracteres | Senha dos quatro usuários de demonstração; só o `npm run seed` a usa. |

Gere cada valor aleatório com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. As três URLs do banco do `.env.example` já correspondem ao banco do Docker. O resto das variáveis é opcional e está comentado no próprio arquivo.

**3. Banco.** Inicie o PostgreSQL e espere ficar saudável:

```bash
docker compose up -d --wait
```

Isso cria três bancos: o da aplicação, o shadow do Prisma e o `_test` dos testes de integração.

**4. Prisma Client e migrations**

```bash
npm run prisma:generate
```

```bash
npx prisma migrate deploy
```

O `migrate deploy` aplica as migrations que já existem num banco novo, sem criar nenhuma. Para criar uma migration nova, veja o [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

**5. Dados de demonstração.** Dois tenants, com equipes e orçamentos, um administrador e um membro em cada:

```bash
npm run seed
```

| Usuário | Papel | Tenant |
|---|---|---|
| `admin.alfa@example.com` | `TENANT_ADMIN` | Alfa Varejo |
| `membro.alfa@example.com` | `MEMBER` | Alfa Varejo |
| `admin.beta@example.com` | `TENANT_ADMIN` | Beta Seguros |
| `membro.beta@example.com` | `MEMBER` | Beta Seguros |

Todos entram com a senha de `SEED_PASSWORD`. Os orçamentos de cada equipe estão na [tabela de usuários e orçamentos](https://github.com/HenriqueVon/orbita-product-docs/blob/develop/INSTALACAO.md#usuários-e-orçamentos-da-demonstração).

**6. Iniciar**

```bash
npm run dev
```

A API escuta em `http://localhost:<PORT>/v1/api`. Confira com `curl http://localhost:3000/health`: o `GET /health` é público, e toda outra requisição precisa do header `x-api-key: <API_KEY>`. Para ver a interface, siga o README do [orbita-assistant-web](https://github.com/HenriqueVon/orbita-assistant-web).

### Portas ocupadas

- **API:** defina `PORT` no `.env`. O web precisa da mesma porta no `API_URL` do `.dev.vars`.
- **Banco:** defina `DB_PORT` no `.env` e use a **mesma porta nas três URLs**: `DATABASE_URL`, `SHADOW_DATABASE_URL` e `TEST_DATABASE_URL`. Depois do primeiro `docker compose up`, mudar a porta pede `docker compose down` e `up` de novo.
- O compose não fixa o nome do container, então dois clones do repositório não colidem.

## Documentação da API

Defina `DOCS_ENABLED=true` (já vem assim no `.env.example`) e rode `npm run dev`: o Swagger UI fica em `http://localhost:<PORT>/docs` e o JSON em `/docs/openapi.json`. Eles são servidos só pelo servidor local, não pelo Lambda. Para gerar o documento: `npm run docs:openapi`.

## Como interpretar a simulação

O Office seleciona frases do texto mascarado, estrutura rascunhos ou classifica a intenção por regras. O Dev analisa a sintaxe de trechos de JavaScript e TypeScript sem rodar o código. O Lite e o Pro compartilham as verificações e diferem no nível de detalhe. Veja [domínio e limites](docs/DOMAIN.md#simuladores-de-office-e-dev). Use dados sintéticos, pois o resumo e o rascunho podem reproduzir trechos do texto.

## Testes

```bash
npm run lint
```

```bash
npm run check:ts
```

```bash
npm run test:run
```

Os testes de integração precisam do banco do Docker e do `TEST_DATABASE_URL` do `.env.example` (um banco cujo nome termina em `_test`: os testes esvaziam todas as tabelas):

```bash
npm run test:integration
```

O CI executa as mesmas verificações, mais os testes de integração contra um service container de PostgreSQL, em pull requests para `develop`/`main` e antes de todo deploy.

## Evals

```bash
npm run evals
```

Passa os casos de `src/evals/datasets/` pelo roteador real e pelos adapters simulados, sem banco, sem orçamento e sem `.env`, e escreve o relatório em `evals/results/<data>-evals.md` (uma segunda execução no mesmo dia vira `<data>-evals-2.md`, sem apagar a anterior). Mede quatro dimensões separadas: a decisão de roteamento (12 casos), a qualidade do Office (4 casos), a do Dev (4 casos) e a privacidade (2 casos). Os casos de Office e Dev pontuam a resposta real do adapter por regras declaradas no dataset (uma aproximação, não avaliação semântica). A execução com o dataset v3 e as regras 3.1 está no [relatório de 16/12](evals/results/2026-12-16-evals-5.md). Resultados e limites: [EVALS.md](https://github.com/HenriqueVon/orbita-product-docs/blob/develop/EVALS.md).

## Git hooks

Hooks versionados em `.githooks/` bloqueiam commits diretos em `main` e `develop`, e pushes que atualizam ou apagam essas branches. O `npm install` os ativa apontando `core.hooksPath` para essa pasta. Para ativá-los manualmente, rode `git config core.hooksPath .githooks`.

Eles são uma proteção local: `--no-verify` os ignora. A proteção de branch no remoto é a barreira de verdade.

## Verificações

```bash
npm run lint
```

```bash
npm run check:ts
```

```bash
npm run test:run
```

Os testes de integração precisam do banco do Docker (`docker compose up -d`) e do `TEST_DATABASE_URL` de `.env.example`:

```bash
npm run test:integration
```

O CI executa as mesmas verificações, mais os testes de integração contra um service container de PostgreSQL, em pull requests para `develop`/`main` e antes de todo deploy.

## Deploy

Um push para `develop` faz o deploy do stage `dev`; um push para `main` faz o deploy de `prod` (GitHub Actions + Serverless). As migrations de banco pendentes são aplicadas pelo pipeline no stage de destino antes do deploy. Os environments, variáveis e secrets necessários do GitHub estão listados em [docs/DEVELOPMENT.md §11](docs/DEVELOPMENT.md#11-deploy).

## Documentação

| Documento | Finalidade |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Como um assistente de IA opera neste repositório. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Como o sistema é construído hoje. |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Configuração, comandos, guias passo a passo e armadilhas. |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | As regras que o código novo segue. |
| [docs/SERVERLESS.md](docs/SERVERLESS.md) | Rodando no Lambda: trade-offs e a checklist antes da produção. |
| [docs/SECURITY.md](docs/SECURITY.md) | O que é protegido, os limites da API key e o que adicionar. |
| [docs/adr/](docs/adr/README.md) | Architecture decision records. |
| [docs/DOMAIN.md](docs/DOMAIN.md) | Conceitos e regras de negócio. |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | Toda tabela, coluna, constraint e enum do banco de dados. |

## Licença

[MIT](LICENSE)
