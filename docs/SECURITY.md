# Segurança

O que o template protege, o que ele deliberadamente não protege e o que um projeto deve adicionar antes de lidar com dados reais. Foi escrito para quem opera um serviço construído a partir do template.

## O que já existe

| Controle | Onde | O que garante |
|---|---|---|
| API key em toda rota, exceto `/health` | `api-key.middleware.ts`, montado antes das rotas | Só chega à API quem conhece a chave. `401` sem o header e `401` com uma chave errada: o `403` fica reservado a quem está autenticado e não pode fazer aquilo. |
| Comparação que não vaza a chave | `safe-compare.ts` | A chave é comparada pelo hash SHA-256 com `crypto.timingSafeEqual`, então nem o conteúdo nem o comprimento dela podem ser descobertos pelo tempo de resposta. |
| Força da chave | `config/env.ts` | A aplicação não inicia com uma `API_KEY` menor que 16 caracteres. Gere um valor aleatório longo, por exemplo `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (64 caracteres hexadecimais). |
| Sessões de usuário | módulo `identity` ([ADR 0007](adr/0007-identity-module-and-user-sessions.md)) | Senhas em Argon2id; o refresh token guardado só como SHA-256 e trocado a cada uso, com o reuso encerrando a sessão; a sessão consultada a cada pedido, então o logout vale na hora. |
| Limite de logins com falha | `LoginIdentityUseCase`, `rate_limit_counters` | Cinco falhas por e-mail em 15 minutos bloqueiam o e-mail até o fim da janela, com `429` e `Retry-After`; o e-mail é guardado só como hash. |
| Força do segredo dos tokens | `config/env.ts` | A aplicação não inicia com um `JWT_SECRET` menor que 32 caracteres. |
| Validação de entrada | `validateRequest` + schemas Zod estritos | Campos desconhecidos e valores inválidos são recusados com `400` antes de qualquer código executar. |
| Limite de tamanho do body | `express.json()` | Bodies acima de 100 KB são recusados com `413`. |
| Limite de requisições | `serverless.yml` (throttle do API Gateway) | Um teto global de requisições por segundo; acima dele a AWS responde `429` antes de o Lambda executar. |
| Sem segredos nos logs | `shared/logging/logger.ts` e seus testes | O logger escreve apenas o que o código lhe passa; headers, bodies e chaves nunca são passados. Os testes garantem que a chave não aparece. |
| Segredos fora do código | `.env` (ignorado pelo git), secrets dos environments do GitHub | Nada sensível é commitado; o pipeline lê os secrets do environment. |
| Credenciais de nuvem de curta duração | Role OIDC no workflow de deploy | Nenhuma chave de acesso da AWS fica armazenada no GitHub. |
| Análise estática e atualização de dependências | CodeQL e Dependabot (no repositório do template; o Dependabot também nos projetos) | Padrões de código vulneráveis e dependências desatualizadas são reportados. |

## Limites da API key

Uma única chave estática basta para chamadas **serviço a serviço** de poucos chamadores confiáveis, e nada além disso. Saiba o que ela não consegue fazer:

- **Sem identidade.** A API não sabe quem chamou, apenas que o chamador conhecia a chave. Não há usuário, nem permissão por chamador, nem auditoria de quem fez o quê. Adicione autenticação de usuários (por exemplo, um bearer token validado por um serviço de identidade) antes de expor dados de usuários; veja a nota de decisão em [ARCHITECTURE.md §10](ARCHITECTURE.md#10-fronteira-de-segurança).
- **Uma chave para todos.** Dar a mesma chave a vários chamadores significa que revogar uma revoga todas. Use um deploy diferente, ou uma extensão que aceite várias chaves, se os chamadores precisarem ser independentes.
- **Sem rotação nem expiração automáticas.** A chave vive até alguém mudá-la ([rotação](#rotação-da-api-key)).
- **Ela precisa continuar secreta.** Tudo que roda em um navegador ou em um app móvel pode ser lido por quem o usa, então **um front-end nunca deve guardar a chave**: chame a API a partir de um backend.
- **Sem suporte a navegador.** O template não define headers CORS nem headers de segurança (como os do `helmet`), porque mira o uso servidor a servidor. Um navegador que chame a API diretamente precisa dos dois, e de outra autenticação.
- **Sem rate limit por chamador.** O throttle é global ([SERVERLESS.md](SERVERLESS.md#concorrência-e-throttling)); um chamador pode usar todo o orçamento.
- **Uma chave vazada é um comprometimento total** da API até que seja rotacionada.

## Rotação da API key

A aplicação aceita exatamente uma chave, então uma rotação tem uma janela curta em que os chamadores que ainda não mudaram recebem `401`. Para rotacionar:

1. Gere uma nova chave (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
2. Atualize o secret `API_KEY` no environment do GitHub (`dev` ou `prd`) e rode o workflow de deploy, que reimplanta a função com o novo valor.
3. Atualize todos os chamadores no mesmo momento e acompanhe as linhas `http_request` com `status` 401 até elas pararem.

Se a janela não for aceitável, estenda o `api-key.middleware.ts` e o `config/env.ts` para aceitar uma segunda chave durante a rotação, remova a antiga no release seguinte e adicione um teste para cada caso. Isso é uma mudança em um controle de segurança: trate-a como uma decisão.

## O que um projeto deve adicionar antes de lidar com dados reais

- Autorização por recurso além do tenant e do `role`, se a API servir dados mais sensíveis; e a limpeza de sessões e contadores expirados.
- Um **usuário de banco com privilégio mínimo** para a aplicação (leitura e escrita apenas nas suas tabelas), distinto do usuário que roda as migrations (`DIRECT_DATABASE_URL`, que precisa de direitos sobre o schema).
- TLS até o banco de dados, e o banco fora da internet pública sempre que possível.
- Uma política de retenção para os logs: eles guardam paths, status codes e mensagens de erro, e podem guardar identificadores dentro das mensagens.
- Alarmes em `4xx`/`5xx`, throttles e falhas de autenticação, e alguém que os leia.
- Uma decisão sobre backups e sobre como se faz o rollback de uma migration ruim ([DEVELOPMENT.md §6](DEVELOPMENT.md#6-alterando-o-banco-de-dados)).
