# Órbita Gateway API — Instruções para o Claude

Como operar neste repositório. As regras detalhadas ficam em `docs/`; este arquivo não as repete.

## 1. Leia antes de mudar o código

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): como o sistema é construído hoje, incluindo inconsistências conhecidas.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): como trabalhar aqui, com comandos, guias passo a passo e armadilhas.
- [docs/CONVENTIONS.md](docs/CONVENTIONS.md): as regras que o código novo deve seguir (MUST / SHOULD / AVOID).
- [docs/DOMAIN.md](docs/DOMAIN.md): conceitos e regras de negócio deste serviço.
- [docs/DATA-MODEL.md](docs/DATA-MODEL.md): toda tabela, coluna, constraint e enum, como são hoje.
- [docs/SECURITY.md](docs/SECURITY.md), [docs/SERVERLESS.md](docs/SERVERLESS.md) e [docs/adr/](docs/adr/README.md): limites de segurança, trade-offs do Lambda e as decisões por trás das fundações. Leia-os antes de mudar a autenticação, a conexão com o banco, o logging ou o deploy.

Leia as seções relevantes para a tarefa antes de editar.

## 2. Fonte da verdade

- **O código commitado é a fonte da verdade.** Infira arquitetura, padrões e convenções a partir do `HEAD`.
- Mudanças locais não commitadas não são arquitetura oficial. Não as copie, não as documente e não as trate como padrão. Considere-as apenas quando o usuário pedir explicitamente.
- Se a branch local estiver atrás do remoto ou divergir dele, avise antes de fazer mudanças. Não faça pull, merge, rebase nem mude para o estado do remoto, a menos que o usuário peça explicitamente.
- Quando a documentação e o código discordarem, o código vence. Reporte a divergência.
- Uma decisão arquitetural documentada pode descrever, de propósito, uma regra-alvo ainda não implementada. Não a trate silenciosamente como comportamento atual de runtime.

## 3. Disciplina de mudança

- Faça mudanças mínimas e focadas, que façam só o que a tarefa pede.
- Não refatore, renomeie nem "melhore" código fora do escopo.
- Não mude contratos HTTP (paths, status codes, formatos de request/response), a menos que a tarefa exija.
- Não mude regras de negócio de forma implícita. Toda mudança de comportamento deve constar no resumo.
- Não introduza novas abstrações, helpers ou dependências sem necessidade demonstrada.
- Não copie bugs ou exceções conhecidos como padrão: [CONVENTIONS.md §17](docs/CONVENTIONS.md#17-código-que-não-deve-ser-copiado), [ARCHITECTURE.md §12](docs/ARCHITECTURE.md#12-inconsistências-arquiteturais-conhecidas).
- Escreva código simples e legível para a próxima pessoa desenvolvedora. Prefira designs simples e consagrados (OOP padrão, composição, padrões conhecidos) a soluções espertas ou muito abstratas.
- Não introduza padrões arquiteturais (DDD, CQRS, event sourcing, Hexagonal, camadas extras de Clean Architecture, frameworks próprios) por pureza arquitetural. Detalhes: [CONVENTIONS.md §2 — Design e legibilidade](docs/CONVENTIONS.md#design-e-legibilidade).

## 4. Guardrails de arquitetura

Detalhes: [ARCHITECTURE.md](docs/ARCHITECTURE.md).

- Fluxo: rota → `validateRequest` (Zod) → controller → use case → repositório → Prisma.
- Controllers não contêm lógica de negócio; chamam use cases e definem o status.
- Use cases nunca acessam o Prisma; dependem da interface de repositório do módulo por meio do seu token.
- Só as implementações de repositório acessam o banco de dados.
- Módulos nunca importam outros módulos, a menos que haja uma decisão arquitetural explícita.
- A injeção de dependência segue o padrão documentado do tsyringe. Não dependa de instâncias com escopo de requisição.
- O Zod valida a borda HTTP.
- Regras de integridade de dados entre registros devem seguir a arquitetura documentada e as decisões aprovadas. Não presuma que pertencem a constraints do banco ou ao código da aplicação quando a abordagem ainda não foi decidida.

## 5. Convenções

Siga [docs/CONVENTIONS.md](docs/CONVENTIONS.md):

- **MUST**: respeite sempre.
- **SHOULD**: siga, a menos que haja uma exceção justificada. Declare a justificativa.
- **AVOID**: nunca reproduza em código novo, mesmo que o código existente o faça.

## 6. OpenAPI / contratos HTTP

- Toda mudança de contrato (rota, schema, status code, erro) deve atualizar o contrato OpenAPI e o schema de resposta correspondentes, quando aplicável, seguindo a arquitetura OpenAPI documentada.
- Os status codes documentados devem corresponder ao que o runtime retorna. Não documente comportamento aspiracional.
- Os schemas de request, response e erro permanecem alinhados com o código. Os corpos de erro usam as respostas compartilhadas.
- A segurança no documento deve refletir a cadeia real de middlewares.
- Não confie cegamente na documentação existente; verifique contra o código.
- As specs OpenAPI (`src/docs/openapi/__tests__/`) devem passar.

## 7. Banco de dados / Prisma

- Toda mudança em `schema.prisma` vem com uma nova migration; depois rode `npm run prisma:generate`.
- Nunca edite uma pasta de migration que já existe; crie uma nova.
- Quando uma mudança de schema exigir uma migration, prepare os artefatos da migration sem aplicá-los a um banco do usuário sempre que a ferramenta permitir. Se gerar a migration exigir escrita em um banco shadow, local ou de develop, peça aprovação antes.
- **Pergunte antes de qualquer escrita no banco, local ou de develop.** Isso cobre a aplicação de migrations (`prisma:migrate:dev`, `prisma migrate deploy`, `db push`), seeds e `INSERT`/`UPDATE`/`DELETE` em SQL. Primeiro mostre a migration ou o SQL a executar e o banco de destino (nunca as credenciais), depois espere aprovação explícita para que o usuário possa revisar.
- Nunca escreva no banco de produção. O usuário aplica as mudanças de produção.
- Consultas somente leitura: informe a consulta e o banco de destino antes de executá-las.
- Verifique o impacto em constraints, relações e ações referenciais, e nos dados existentes. Forneça consultas de diagnóstico quando uma constraint puder falhar.
- Mudanças de integridade precisam de testes, e uma mudança em repositório, constraint ou migration precisa de um teste de integração (`*.integration.spec.ts`, executado contra o PostgreSQL). Testes unitários mockam os repositórios e não mostram como o banco se comporta.
- Os testes de integração escrevem em um banco descartável cujo nome termina em `_test` (`TEST_DATABASE_URL`), e recusam qualquer outro. Rodar `npm run test:integration` contra ele não precisa de aprovação; toda outra escrita em banco continua precisando.

## 8. Testes e verificação

Antes de reportar uma mudança como concluída, execute e reporte cada passo:

1. `npm run lint`: 0 erros, sem novos warnings.
2. `npm run check:ts`.
3. Testes relacionados: `npm run test:run -- <path>`.
4. Suíte completa: `npm run test:run`, quando a mudança não for trivialmente isolada.
5. `npm run test:integration` quando a mudança tocar um repositório, o schema, uma migration ou o pipeline de requisições (precisa de `docker compose up -d`); se o banco não estiver disponível, diga que os testes de integração não foram executados.
6. `git diff` / `git status`: só os arquivos pretendidos mudaram; sem arquivos perdidos.
7. Sem código de debug (`console.log`, código comentado); nenhuma exceção conhecida copiada. Registre logs por meio do `logger`, nunca com `console`, e nunca registre um header, um body, uma chave ou uma connection string.
8. `npm run audit:prod`, ao fim de toda tarefa: novos avisos aparecem sem qualquer mudança aqui. Compare a saída com os achados conhecidos ([docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#14-armadilhas-comuns), armadilha 24) e reporte as diferenças; não bloqueie por elas. Quando `package.json` ou `package-lock.json` mudarem, diga isso no relatório.

Use apenas os scripts do `package.json`. `npm run test` inicia o modo watch; use `test:run`. Nunca execute os scripts `deploy:*`, `remove:*` ou `logs:*`. "Compila" não é "pronto".

## 9. Atualização da documentação

Atualize a documentação apenas quando a mudança realmente alterar:

- a arquitetura → `docs/ARCHITECTURE.md`;
- o fluxo de desenvolvimento → `docs/DEVELOPMENT.md`;
- uma convenção → `docs/CONVENTIONS.md`;
- uma regra de negócio ou conceito de domínio → `docs/DOMAIN.md`;
- um model, coluna, enum, CHECK, índice ou chave estrangeira → `docs/DATA-MODEL.md`.

`src/__tests__/docs-coverage.spec.ts` falha quando um model, coluna ou valor de enum está ausente de `docs/DATA-MODEL.md`; o que o documento diz continua sendo revisado à mão.

Mudanças internas que não alteram comportamento ou regras documentados não exigem atualização da documentação.

### Registro de aprendizados

Ao fim de toda tarefa, verifique se algo foi **descoberto** no caminho e que a próxima pessoa ou sessão tropeçaria: uma pegadinha de ferramenta, ambiente ou deploy, uma regra que se mostrou necessária, código existente que não deve ser copiado, uma escolha feita durante a implementação.

- Registre apenas fatos verificados e não óbvios. Nada de especulação, e nada que o código ou o histórico do git já mostrem.
- Coloque cada um onde ele pertence; não crie um arquivo separado de "lições aprendidas":
  - pegadinha → `docs/DEVELOPMENT.md` §14 Armadilhas comuns;
  - regra para código novo → `docs/CONVENTIONS.md`;
  - código existente que não deve ser copiado → `docs/CONVENTIONS.md` §17 e `docs/ARCHITECTURE.md` §12;
  - regra de negócio ou conceito de domínio → `docs/DOMAIN.md`;
  - escolha de design já resolvida → o documento do seu assunto (`docs/ARCHITECTURE.md` ou `docs/DOMAIN.md`); uma escolha ainda em aberto é uma decisão, não um aprendizado: apresente as opções ao usuário;
  - preferência sobre como o Claude trabalha → memória do Claude, não o repositório.
- Liste os aprendizados e seu destino no resumo final, e adicione-os ao mesmo pull request depois que o usuário concordar. Se não houver nada a registrar, diga isso explicitamente.

### Documentação de produto

A documentação de produto e de arquitetura da Órbita fica no repositório `orbita-product-docs`. Antes de dar uma mudança por concluída, verifique se ela altera comportamento, contrato, arquitetura, segurança, operação ou decisões do produto:

- Se alterar, atualize o documento correspondente no `orbita-product-docs` no mesmo trabalho e cite o link no PR. Mapa: regra de produto, escopo ou requisito → `SDD.md` e `MATRIZ-REQUISITOS.md`; arquitetura e fluxo de requisição → `ARQUITETURA.md`; decisão nova ou revisada → um ADR em `decisoes/`; fluxos de Office e Dev → `FLUXOS.md`; roteamento e qualidade das respostas → `EVALS.md`; comandos de execução → `INSTALACAO.md`, cenários e resultados → `EVIDENCIAS.md`, prioridades e evolução → `ROADMAP.md`.
- Se não alterar, escreva no PR uma frase dizendo que nenhum documento de produto mudou.
- Não edite o `orbita-product-docs` sem que o usuário peça ou aprove; proponha a mudança.

## 10. Regras de Git

- **Antes de escrever qualquer código, verifique a branch atual (`git branch --show-current`). Ela deve ser `develop`.** Se não for, pare, reporte a branch e peça ao usuário para trocar. Não troque de branch, não faça pull nem crie branches por conta própria.
- Não faça commit.
- Não faça push. Um push para `develop` ou `main` dispara um deploy.
- Crie uma branch apenas quando o usuário pedir. Fora isso, não troque, crie nem apague branches.
- Não faça force push, rebase, amend nem reescreva o histórico de outra forma.
- Não execute comandos destrutivos (`reset --hard`, `clean`, `checkout -- <file>` em trabalho não commitado, apagar arquivos) sem autorização explícita.
- Nunca imprima nem commite o conteúdo do `.env`.
- Não crie issues do GitHub, não modifique Projects, labels, milestones nem configurações do repositório, a menos que o usuário peça explicitamente.

Mensagens de commit e PRs são em português, com o prefixo do conventional commits (`docs:`, `feat:`, `fix:`) e os termos técnicos em inglês; código e comentários continuam em inglês.

O usuário revisa e faz o commit manualmente.

## 11. Escopo e segurança

- Se a tarefa for ambígua, inspecione o código primeiro, depois pergunte. Não adivinhe.
- Não presuma a intenção do produto. Consulte [docs/DOMAIN.md](docs/DOMAIN.md); se a resposta não estiver lá, pergunte.
- Decisões em aberto são decisões, não tarefas. Apresente opções em vez de implementar uma.
- Não corrija vários itens de dívida técnica em uma tarefa, a menos que peçam; mencione-os.
- Preserve o comportamento existente fora do escopo.

## 12. Checklist de conclusão

- [ ] Escopo respeitado; sem mudanças não relacionadas
- [ ] Guardrails de arquitetura respeitados
- [ ] Convenções respeitadas; nada de AVOID copiado
- [ ] O código é direto para outra pessoa desenvolvedora ler e manter
- [ ] Nenhuma abstração, indireção ou padrão arquitetural desnecessário introduzido
- [ ] OpenAPI atualizado se o contrato mudou
- [ ] Migration adicionada se `schema.prisma` mudou; client regenerado; aplicada só depois que o usuário aprovou
- [ ] Testes adicionados/atualizados
- [ ] lint ok · checagem de tipos ok · testes ok (resultados mostrados)
- [ ] Diff revisado; sem arquivos não intencionais
- [ ] Documentação atualizada apenas onde necessário
- [ ] Documentação de produto (`orbita-product-docs`) verificada: atualizada, ou PR diz que nada mudou
- [ ] Aprendizados revisados (§9): listados com seu destino, ou "nada a registrar" declarado
- [ ] Sem commit, sem push

## 13. Modelo e esforço

- No início de cada tarefa nova, diga em uma linha o modelo e o nível de esforço que melhor se encaixam nela, e explique por que esse modelo é o mais adequado em comparação com as alternativas (por exemplo: "Sonnet, esforço baixo: atualização mecânica de documentação; o raciocínio mais profundo do Opus aumentaria o custo sem melhorar o resultado").
- Se o modelo ou o esforço recomendado for diferente do da sessão atual, não comece a tarefa: peça ao usuário que troque e encerre o turno. Quando o usuário responder, confirme a troca lendo o modelo e o esforço da sessão atual (ferramenta de informações da sessão, `get_session` com `"self"`), reporte o resultado e só então comece a tarefa. Se a sessão ainda estiver diferente, diga isso e peça de novo.
- Reavalie se a tarefa se mostrar mais difícil ou mais fácil do que o estimado, e peça a troca de novo da mesma forma.

## 14. Registro de uso de IA

- O registro de uso de IA fica no `USO-DE-IA.md` do repositório `orbita-product-docs`. Ele é geral: por fase e decisão, não por interação nem por commit.
- Ao concluir um marco relevante neste repositório (uma fase de implementação, uma decisão de arquitetura, um conjunto de protótipos), proponha ao usuário a linha ou a correção correspondente e só edite o registro depois do ok.
- Registre apenas fatos verificáveis: o que a IA fez, o que o usuário decidiu e o que precisou ser corrigido, com a causa. Nunca invente sugestões rejeitadas, testes ou resultados.
