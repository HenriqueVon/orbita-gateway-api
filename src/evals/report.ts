import type { QualityCaseResult } from './quality.eval';
import type { RoutingCaseResult, RoutingSummary } from './routing.eval';

export type ReportInput = {
  date              : string;
  threshold         : number;
  routingVersion    : string;
  qualityVersion    : string;
  routing           : { results: RoutingCaseResult[], summary: RoutingSummary };
  quality           : QualityCaseResult[];
};

const MODEL_NAMES: Record<string, string> = { 'orbita-lite': 'econômico', 'orbita-pro': 'avançado' };

const DIVERGENCE_TEXT = {
  'under-routed' : 'subroteado (a regra escolheu o econômico, o rótulo pedia o avançado)',
  'over-routed'  : 'superroteado (a regra escolheu o avançado, o rótulo aceitava o econômico)',
} as const;

const DIVERGENCE_LABEL = { 'under-routed': 'subroteado', 'over-routed': 'superroteado' } as const;

function cents(value: number): string {
  return `R$ ${(value / 100).toFixed(2).replace('.', ',')}`;
}

function percent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

// The report of one run, in Portuguese because it is a deliverable. It says what was measured and, as much, what was not.
export function renderReport(input: ReportInput): string {
  const { summary, results } = input.routing;
  const divergent = results.filter((result) => !result.agrees);
  const lines: string[] = [];

  lines.push('# Resultado dos evals', '');
  lines.push(`Execução de ${input.date}. Adapters **simulados**: nenhum modelo real foi chamado e os custos são centavos fictícios.`);
  lines.push(`Dataset de roteamento v${input.routingVersion}, dataset de qualidade v${input.qualityVersion}, limiar de complexidade ${input.threshold}.`, '');
  lines.push('Este relatório separa o que foi medido do que não foi. O eval de roteamento mede a decisão que o Gateway toma, e é determinístico. O eval de qualidade pontua só os casos de privacidade, que conferem o que chega ao modelo; os casos de Office e Dev ficam sem nota semântica, e o motivo está abaixo. Nenhuma nota foi inventada.', '');

  lines.push('## Roteamento', '');
  lines.push('Cada caso passou pelo roteador real. O rótulo é o modelo que o julgamento de produto considera adequado ao pedido, e foi aprovado antes da execução. O roteador decide só pelo tipo de tarefa e pelo tamanho do texto, nunca pelo conteúdo.', '');
  lines.push('| Caso | Tarefa | Caracteres | Rótulo | Decisão | Complexidade | Resultado |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const result of results) {
    lines.push(
      `| ${result.case.id} | ${result.case.taskType} | ${result.inputLength} | ${MODEL_NAMES[result.case.expectedModel]} | ${MODEL_NAMES[result.decision.model]} | ${result.decision.complexity} | ${result.agrees ? 'concorda' : DIVERGENCE_LABEL[result.divergence!]} |`,
    );
  }
  lines.push('');
  lines.push(`- **Concordância:** ${summary.agreed} de ${summary.total} casos (${percent(summary.agreementRate)}).`);
  lines.push(`- **Subroteados:** ${summary.underRouted}. **Superroteados:** ${summary.overRouted}.`);
  lines.push(`- **Custo simulado:** ${cents(summary.actualCostCents)} com as decisões do roteador, contra ${cents(summary.expectedCostCents)} se os rótulos fossem seguidos.`);
  lines.push(`- **Composição da diferença:** o superroteamento gastou ${cents(summary.extraCostCents)} a mais e o subroteamento deixou de gastar ${cents(summary.savedCostCents)}. Quando os dois se compensam, o total sozinho esconde os erros: o custo não mede o risco de qualidade.`, '');

  if (divergent.length > 0) {
    lines.push('### Divergências', '');
    for (const result of divergent) {
      lines.push(`- **${result.case.id}**, ${result.case.description}: ${DIVERGENCE_TEXT[result.divergence!]}. ${result.case.rationale}`);
    }
    lines.push('');
  }

  lines.push('### O que este resultado não diz', '');
  lines.push('- Um conjunto de 12 casos escritos por nós não representa o tráfego real, e os rótulos são um julgamento, não uma medição.');
  lines.push('- Não há limiar de aprovação: não existe dado para escolher um. A concordância é um número a discutir, não uma meta atingida.');
  lines.push('- O custo é simulado. Serve para comparar as duas decisões entre si, não para estimar uma fatura.', '');

  lines.push('## Qualidade das respostas', '');
  const graded = input.quality.filter((result) => result.status === 'graded').length;
  lines.push('A rubrica (0 a 2 por critério, com falha crítica que a média não esconde) e o runner existem e têm testes.');
  lines.push(`${graded} de ${input.quality.length} casos receberam nota. Os casos de privacidade são verificados sem pessoa: o texto que chegaria ao adapter não pode conter nenhum dos valores sintéticos listados no caso. Os de Office e Dev ficam sem nota semântica.`, '');
  lines.push('| Caso | Fluxo | Situação | Motivo |');
  lines.push('|---|---|---|---|');
  for (const result of input.quality) {
    const situation = { 'graded': 'avaliado', 'not-evaluable': 'não avaliável', 'blocked': 'bloqueado' }[result.status];
    const detail = result.status === 'graded'
      ? `${result.verdict.total} de ${result.verdict.max}${result.verdict.criticalFailures.length > 0 ? ', falha crítica' : ''}. ${result.grade.justification}`
      : result.reason;
    lines.push(`| ${result.case.id} | ${result.case.flow} | ${situation} | ${detail} |`);
  }
  lines.push('');
  lines.push('Os casos de Office e Dev ficam sem nota porque o adapter simulado atual devolve sempre a mesma frase. Pontuá-los pede respostas que dependam da entrada, de um provider real ou de um simulador que as produza, e alguém, ou um avaliador, para dar as notas. Com um provider autorizado, registrar provider, modelo, data, parâmetros e custo observado, sem enviar conteúdo confidencial.', '');

  return `${lines.join('\n')}\n`;
}
