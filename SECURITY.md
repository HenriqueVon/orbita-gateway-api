# Política de segurança

## Escopo

Este repositório é um **template**. Ele não contém dados de produção, e suas configurações padrão servem ao desenvolvimento local: as credenciais de exemplo em `.env.example` e `docker-compose.yml` são placeholders para um banco descartável. Um problema de segurança no template é um problema no código ou nos padrões que todo projeto novo herda, por exemplo um middleware que falha aberto, um padrão inseguro no workflow de deploy ou uma dependência vulnerável.

## Versões suportadas

Apenas o último commit em `main` e o último release são mantidos.

## Reportar uma vulnerabilidade

Por favor, **não abra uma issue pública** para uma vulnerabilidade. Use o reporte privado do GitHub: abra a aba **Security** deste repositório e escolha **Report a vulnerability**. Inclua o que você encontrou, como reproduzir e quais arquivos estão envolvidos.

Você pode esperar uma confirmação de recebimento em alguns dias. Este é um projeto pessoal, então não há prazo de resposta garantido nem programa de recompensas.

## Para projetos criados a partir deste template

Este arquivo pertence ao template e é apagado pelo `npm run init`. Adicione a sua própria política ao seu projeto e tenha estes pontos em mente desde o início:

- Nunca faça commit do `.env`; configure os secrets nos environments do GitHub e no seu provedor de nuvem.
- Use uma `API_KEY` longa e aleatória (o `npm run init` gera uma para o `.env` local).
- Revise os pull requests do Dependabot: eles trazem as atualizações de segurança das suas dependências.
