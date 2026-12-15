# 0010. Máscara de CPF e e-mail antes do modelo

- **Status:** Aceito
- **Data:** 2026-12-15

## Contexto

O texto de um pedido pode trazer dados pessoais, e o requisito desejável do MVA é mascarar CPF e e-mail antes de enviá-lo a um modelo. A prova pedida é observar o que o adapter recebe. Até aqui o adapter recebia só o tipo e o tamanho do pedido, nunca o texto, então não havia o que mascarar nem o que provar.

As forças em jogo:

- uma detecção que falha vaza o dado; uma detecção a mais só tira um número do texto que o modelo lê;
- o roteamento e o custo já foram validados com os evals e com a demonstração, e a máscara não deveria mudar o modelo escolhido;
- a entrada vai até 20.000 caracteres, e a busca não pode travar o Gateway com um texto feito para isso.

## Decisão

**O caso de uso mascara a entrada logo antes do adapter**, com o `PiiMaskingService` do módulo `ai-request`. O adapter passa a receber `{ taskType, input }`, onde `input` é o texto já mascarado. Um adapter novo não precisa lembrar de mascarar.

**Formatos:**

- e-mail no formato comum `nome@dominio.tld`, com limite de tamanho em cada parte, para que um texto longo sem `@` custe pouco;
- CPF como 11 dígitos, com ou sem os pontos e o traço de `000.000.000-00`, sem dígitos colados antes ou depois. O dígito verificador não é conferido de propósito: um CPF digitado errado continua sendo dado pessoal.

Os e-mails são mascarados primeiro, para que um endereço feito de dígitos não vire um CPF.

**Substituição:** `[CPF]` e `[EMAIL]`. O modelo sabe que havia um dado ali, sem saber qual.

**Roteamento e custo continuam sobre o texto como o usuário mandou.** A máscara nunca move um pedido para outro modelo, e o tamanho gravado na auditoria é o do texto original.

**A resposta conta o que foi mascarado** (`masked: { cpf, email }`), nunca os valores. A auditoria não muda: ela já não guarda o conteúdo.

## Alternativas consideradas

- **Cada adapter mascara.** Repete a regra em cada adapter, e o adapter que esquecer vaza o dado.
- **Rotear e cobrar pelo texto mascarado.** Mais fiel ao que um provider cobraria, mas o custo passaria a depender da máscara, e um caso de fronteira poderia mudar de modelo.
- **Conferir o dígito verificador do CPF sem pontuação.** Mascara menos números de telefone, mas deixa passar um CPF digitado com erro.
- **Marcadores numerados (`[CPF_1]`).** Só servem para desfazer a máscara na resposta, o que não está no MVA.

## Consequências

- A prova é direta: o teste do caso de uso e o de integração registram o que chega ao adapter, e o eval de privacidade (PRIV-01 e PRIV-02) confere que nenhum valor sintético listado no caso chega lá.
- Um número de 11 dígitos que não é CPF, como um celular com DDD, também é mascarado. Aceitamos: também é dado pessoal, e o custo é o modelo perder o número.
- Não é anonimização nem prevenção de perda de dados (DLP). Passam sem máscara: e-mail escrito por extenso ("nome arroba dominio"), CPF separado por espaços ou quebrado em linhas, nomes, telefones com outro formato, RG e endereços.
- A resposta simulada passa a contar os caracteres do texto mascarado, que é o que o modelo recebe.
