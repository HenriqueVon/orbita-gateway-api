# 0007. Módulo de identidade com sessões de usuário

- **Status:** Aceito
- **Data:** 2026-12-13

## Contexto

O Gateway precisa saber quem faz cada pedido: o tenant isola os dados, a equipe paga o orçamento e o `role` decide quem lê a auditoria. A API key do template identifica só a aplicação chamadora (o BFF do frontend), não o usuário. A decisão de produto de autenticar dentro do Gateway, sem serviço de identidade externo, está no ADR-0002 do `orbita-product-docs`. O contrato de sessão que o BFF já espera (login, refresh com rotação, logout, logout-all e `GET /auth/me`) está no `docs/API-CONTRACT.md` do `orbita-assistant-web`.

## Decisão

Um módulo `identity` concentra tenants, usuários, equipes, sessões e o limite de logins:

- **Login por senha** com Argon2id. Um e-mail desconhecido gasta uma verificação fictícia, e a resposta é a mesma de uma senha errada.
- **Sessão no banco.** O refresh token é `<id da sessão>.<segredo>`, e só o SHA-256 do segredo é guardado. Cada refresh troca o segredo por um UPDATE condicional; reusar um token já trocado revoga a sessão inteira.
- **Token de acesso JWT HS256** com o usuário e a sessão. O tenant e o `role` não vão no token: o middleware os lê do banco a cada pedido, junto com a sessão, então o logout e um reuso detectado valem na hora.
- **Limite de logins com falha** em contadores de janela fixa no PostgreSQL, por e-mail guardado só como hash.
- **Integridade do tenant no banco.** `team_members` referencia equipe e usuário por chaves compostas com o mesmo `tenant_id`, então o banco recusa um membro de outro tenant.

Duas exceções às regras do template, assumidas aqui:

1. **Outros módulos importam o `authenticateMiddleware` deste módulo.** É a única coisa exportada, e quem a importa a coloca na frente das suas rotas. O ADR 0002 proíbe módulos de importar uns aos outros; aqui a alternativa seria espalhar usuário e sessão por `shared/`.
2. **Os use cases dependem de serviços do módulo** (senha, JWT, sessão, limite), além do repositório. As regras de sessão ficam em um lugar só e são usadas por quatro use cases e pelo middleware.

## Alternativas consideradas

- **Serviço de identidade separado.** Mais um processo e uma chamada de rede por pedido, sem ganho para um MVA com um único consumidor.
- **Middleware e repositórios de usuário em `shared/`.** Evitaria a exceção 1, mas tiraria o domínio de identidade do seu módulo.
- **Tenant e `role` no token.** Pouparia uma consulta, mas uma mudança de `role` ou uma sessão revogada só valeria quando o token expirasse.
- **Checar o tenant da equipe só na aplicação.** Mais simples, mas um bug deixaria passar um membro de outro tenant.

## Consequências

- Todo pedido autenticado faz duas leituras por chave primária (a sessão e o usuário). É o preço da revogação imediata.
- Trocar o `JWT_SECRET` invalida todo token de acesso; as sessões continuam, e o cliente renova pelo refresh.
- O módulo `ai-request` segue as duas exceções: importa o `authenticateMiddleware` e os seus use cases dependem de serviços (o roteador e os adapters dos modelos), além do repositório de acesso à equipe. O módulo `audit` também importa o `authenticateMiddleware`, e o `ai-request` grava a trilha pela interface do `audit` ([ADR 0009](0009-audit-trail-written-in-two-steps.md)).
- Fora do escopo: login social, MFA, papéis configuráveis, administração de usuários por API e limpeza de sessões e contadores expirados.
