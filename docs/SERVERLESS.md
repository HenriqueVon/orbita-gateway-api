# Rodando no AWS Lambda: trade-offs

O que muda quando esta API roda no Lambda em vez de em um servidor, e o que o template faz a respeito. A decisão de usar o Lambda é o [ADR 0004](adr/0004-lambda-with-the-serverless-framework.md); este documento são as consequências dela, escritas para que um projeto as confronte com o seu próprio tráfego. Os números (limites e cotas) são os padrões da AWS na época da escrita: confirme-os na sua conta e na documentação da AWS antes de depender deles.

## Como o app roda

- O `src/handler.ts` envolve o app Express com o `serverless-http`. O API Gateway (uma HTTP API) encaminha todo path para uma única função (`/` e `/{proxy+}` no `serverless.yml`).
- Um **container** do Lambda é reutilizado nas próximas invocações enquanto está quente. Tudo que é criado quando o código carrega, o app Express, o container de DI e o client do Prisma com seu pool de conexões, é criado uma vez por container e compartilhado pelas requisições que ele atende uma depois da outra. Um container trata **uma requisição por vez**; mais requisições concorrentes significam mais containers.
- O `src/local.ts` roda o mesmo app como um servidor Node.js comum. O Swagger UI existe apenas ali: o bundle do Lambda não o contém.

## Cold starts

Um cold start acontece quando uma requisição precisa de um container que ainda não existe: a AWS o inicia e o código carrega antes de a requisição ser atendida. O que o torna mais longo, e o que o template faz:

| Fator | No template |
|---|---|
| Tamanho do bundle | O esbuild empacota e faz tree-shaking do código; o documento OpenAPI, o Swagger UI e os testes não estão no Lambda. Mantenha poucas dependências e confira o tamanho do pacote depois de adicionar uma. Um pacote com binário nativo (`.node`), como o `@node-rs/argon2`, não pode entrar no bundle: ele vai em `custom.esbuild.external` e segue no `node_modules` do zip ([DEVELOPMENT.md, armadilha 30](DEVELOPMENT.md#14-armadilhas-comuns)). |
| Trabalho feito no carregamento | O client do Prisma e o pool são criados no carregamento, mas nenhuma conexão é aberta até a primeira query. Evite I/O no nível superior de um módulo. |
| Memória | O Lambda dá CPU em proporção à memória, então mais memória encurta o carregamento e as requisições. O template começa com 256 MB; meça antes de mudar. |

Como observar: toda invocação termina com uma linha `REPORT` no CloudWatch Logs, e um cold start acrescenta `Init Duration`. Para eliminar cold starts em rotas sensíveis a latência, use provisioned concurrency (você paga pela capacidade ociosa) ou mova essa rota para um container ([abaixo](#quando-o-lambda-deixa-de-ser-a-escolha-certa)).

## Conexões com o banco de dados

Este é o limite que primeiro surpreende os times. O client do Prisma de **cada container** tem o seu próprio pool `pg`, então as conexões que o banco enxerga são

```
containers executando ao mesmo tempo × DB_POOL_MAX
```

O PostgreSQL tem um `max_connections` que depende do tamanho da instância. Um pico de tráfego inicia muitos containers, e um pool de 10 em cada um (o padrão da biblioteca `pg`) pode esgotar o banco mesmo quando a carga sobre o banco é pequena. Os sintomas são erros `too many clients already` e requisições que dão timeout esperando por uma conexão.

O que o template faz:

- O `DB_POOL_MAX` tem padrão **2**, definido em `src/config/env.ts` e passado ao adapter em `prisma.client.ts`. Um container atende uma requisição por vez, então um pool pequeno basta (dois permitem que as duas queries de uma listagem rodem juntas).
- As migrations usam uma conexão direta separada (`DIRECT_DATABASE_URL`), então nunca competem com o pool da aplicação.

O que um projeto deve adicionar conforme cresce:

1. **Faça a conta.** A concorrência de pico esperada × `DB_POOL_MAX` deve ficar bem abaixo do `max_connections` do banco.
2. **Limite os containers.** Defina uma *reserved concurrency* na função: ela é um teto de containers e, portanto, de conexões. O throttling da API no `serverless.yml` ([abaixo](#concorrência-e-throttling)) também protege contra picos.
3. **Ponha um pooler entre o Lambda e o banco** quando a conta não fechar: RDS Proxy, PgBouncer ou o endpoint com pool de um PostgreSQL gerenciado. Aponte o `DATABASE_URL` para o pooler e mantenha o `DIRECT_DATABASE_URL` apontando para o banco. Consulte a documentação do Prisma sobre o modo do pooler que você usa, porque alguns modos exigem configurações específicas.
4. **Crie um alarme para isso.** Um alarme do CloudWatch sobre a contagem de conexões do banco avisa antes que os erros apareçam.

## Concorrência e throttling

- A AWS limita as execuções concorrentes de todas as funções em uma conta e região (1.000 por padrão; pode ser aumentado). Uma API muito ocupada pode usar toda a cota e deixar outras funções sem recursos, o que é mais um motivo para definir uma reserved concurrency.
- O `serverless.yml` define um throttle em toda a HTTP API (`ThrottlingRateLimit` 50 requisições por segundo, `ThrottlingBurstLimit` 100). Acima dele, o **API Gateway responde `429 Too Many Requests` antes de o Lambda executar**, então a requisição não custa nada e não chega ao banco. Essa resposta é produzida pela AWS, não pela aplicação, então não está no documento OpenAPI e não tem `requestId`. Os números são um ponto de partida: ajuste-os ao tráfego real.
- O limite é global, compartilhado por toda rota e todo chamador. Limites por chamador exigem usage plans do API Gateway (REST APIs, não HTTP APIs) ou um limiter na aplicação.

## Limites que moldam a API

| Limite | Valor para projetar em torno |
|---|---|
| Tempo | A HTTP API desiste da integração após 30 segundos. O timeout da função é de 15 s no `serverless.yml`, então uma requisição lenta termina com um timeout do Lambda registrado em log, em vez de um erro opaco do gateway. Trabalho longo pertence a uma fila e a um worker, não a uma requisição. |
| Payload | Um Lambda síncrono aceita e devolve até 6 MB, e a HTTP API repassa até 10 MB. Uploads e downloads grandes devem usar URLs pré-assinadas do S3. |
| Tamanho do body | O `express.json()` aceita 100 KB por padrão e responde `413` acima disso. Aumente para uma rota que precise de mais, ciente do limite acima. |
| Arquivos locais | Só o `/tmp` é gravável, e ele pertence ao container: não guarde ali dados que precisem sobreviver. |
| Estado | Um container pode ser parado a qualquer momento e as requisições de um mesmo cliente chegam a containers diferentes. Nada que precise ser consistente pode viver na memória. Clients (banco de dados, HTTP) podem ser singletons no nível do módulo, porque o container os reutiliza. |

## Observabilidade

- Os logs são JSON, um objeto por linha, escritos com `console` no CloudWatch Logs. Cada requisição escreve uma linha `http_request` (método, path, status e duração) e, quando falha, uma linha `app_error` ou `unhandled_error`. Toda linha carrega o `requestId`.
- No Lambda, o `requestId` é o **request id do API Gateway**, o mesmo que a AWS mostra nos seus próprios logs e métricas, então os logs da aplicação e os da AWS podem ser casados. Localmente, é um UUID. Um chamador pode enviar o seu próprio `x-request-id` (letras, dígitos, `.`, `_`, `-`, até 100 caracteres) para acompanhar uma requisição entre serviços; no Lambda, o id do gateway prevalece. A resposta sempre devolve o header.
- O formato de log padrão do Lambda coloca um timestamp, o request id do Lambda e o nível antes do texto, então o JSON não fica no começo da linha. O CloudWatch Logs Insights ainda consegue buscar no texto, e o formato de log JSON do Lambda (controles avançados de logging da função) remove o prefixo. Consulte a documentação da AWS para o seu runtime e habilite o que servir às suas consultas.
- Nunca registre em log um header, um body, um token, uma chave ou uma connection string. O logger não tem função para isso e os testes conferem que a API key não aparece nas linhas.

A retenção é de 14 dias (`logRetentionInDays`). Adicione alarmes em `5xx`, em throttles (`Throttles`), em duração e na contagem de conexões do banco; o template não os cria porque os limites dependem do serviço.

## Quando o Lambda deixa de ser a escolha certa

O Lambda é uma boa escolha para tráfego irregular e moderado e para times que não querem operar servidores. Considere um container (ECS Fargate ou App Runner) quando:

- o tráfego é **constante e alto**: você paga por requisição e por milissegundo, e a partir de certo volume um container sempre ligado custa menos;
- você precisa de **conexões longas ou streaming** (WebSockets, server-sent events, long polling) ou de trabalho que roda por minutos;
- você precisa de **baixa latência previsível** na cauda e não quer pagar por provisioned concurrency;
- o trabalho exige **muita memória ou CPU** para uma única requisição;
- o banco não suporta muitas conexões de vida curta e você não quer operar um pooler.

A mudança é pequena porque o app Express não sabe onde roda: o `src/local.ts` já o inicia como um servidor. O que muda é o deploy (um Dockerfile e a definição do serviço) e as configurações de conexão com o banco (um processo de vida longa pode usar um `DB_POOL_MAX` maior).

## Antes do primeiro deploy em produção

- [ ] `DB_POOL_MAX` e a concorrência esperada conferidos contra o `max_connections` do banco.
- [ ] Reserved concurrency definida, ou um pooler na frente do banco.
- [ ] Os dois números do throttle no `serverless.yml` ajustados ao tráfego.
- [ ] Alarmes em `5xx`, throttles, duração e conexões do banco.
- [ ] Environment `prd` protegido com revisores obrigatórios ([DEVELOPMENT.md §11](DEVELOPMENT.md#11-deploy)).
- [ ] Um plano para rotacionar a API key ([SECURITY.md](SECURITY.md#rotação-da-api-key)).
