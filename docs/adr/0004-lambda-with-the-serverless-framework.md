# 0004. Um único Lambda para a API inteira, implantado com o Serverless Framework

- **Status:** Aceito
- **Data:** 2026-11-23

## Contexto

Os serviços têm tráfego moderado e irregular, um time pequeno e nenhuma vontade de operar servidores. Eles rodam na AWS em uma região, e a mesma API também deve rodar como um servidor Node.js comum na máquina de uma pessoa desenvolvedora.

## Decisão

Rodar o **app Express inteiro em uma única função Lambda** atrás de uma HTTP API do API Gateway, empacotá-lo com esbuild e implantá-lo com o **Serverless Framework 3** a partir do GitHub Actions, autenticando na AWS com uma role OIDC em vez de chaves armazenadas. O `src/local.ts` roda o mesmo app como um servidor normal.

## Alternativas consideradas

- **Uma função por rota.** Artefatos menores e permissões e configurações por rota, ao custo de mais configuração e de um bootstrap repetido em cada função. Compensa quando as rotas têm necessidades muito diferentes.
- **Containers (ECS Fargate ou App Runner).** Sem cold starts e com desempenho estável para tráfego contínuo, conexões longas e trabalho pesado, mas você paga por capacidade ociosa e opera mais infraestrutura. Veja [SERVERLESS.md](../SERVERLESS.md#quando-o-lambda-deixa-de-ser-a-escolha-certa).
- **AWS SAM, CDK ou SST em vez do Serverless Framework.** Válidos, e alguns são mais bem mantidos hoje. O Serverless Framework foi mantido porque os dois serviços já o usavam e a configuração é curta.
- **Serverless Framework 4.** A atualização muda as regras de licenciamento e de login e é uma decisão à parte.

## Consequências

- Uma única unidade implantável, um único conjunto de logs e um único caminho de cold start para raciocinar, e o app é portátil.
- Todas as rotas compartilham a memória, o timeout e o pool de conexões da função; uma rota pesada não consegue ter configurações próprias sem ser separada.
- O Serverless Framework 3 chegou ao fim da vida e o schema de configuração dele não conhece o runtime `nodejs24.x` (apenas avisa). Atualizar é uma decisão à parte, e a configuração do Dependabot ignora a versão major até que ela seja tomada.
- As consequências de rodar no Lambda (cold starts, conexões com o banco, concorrência, limites) estão em [SERVERLESS.md](../SERVERLESS.md).
