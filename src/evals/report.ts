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

const FLOW_LABELS = { office: 'Qualidade do Office', dev: 'Qualidade do Dev', privacy: 'Privacidade' } as const;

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
  lines.push('Regras de avaliação v3.1. O controle de privacidade verifica a entrada mascarada e a saída. Uma resposta apenas sobre o tamanho não recebe crédito. A detecção de negações e de locais novos é parcial.', '');
  lines.push('Este relatório separa o que foi medido do que não foi, em quatro dimensões que não se somam: roteamento, qualidade do Office, qualidade do Dev e privacidade. O roteamento mede a decisão que o Gateway toma. A qualidade pontua a resposta que o adapter real devolveu, por regras declaradas no dataset antes da execução: é uma aproximação por regras, não uma avaliação semântica. Critérios que pedem uma pessoa ficam listados e sem nota. Nenhuma nota foi inventada.', '');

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
  lines.push('Rubrica de 0 a 2 por critério: 0 ausente ou errado, 1 parcial, 2 adequado. Uma nota 0 num critério crítico é falha crítica e aparece à parte, qualquer que seja o total. Não há nota de aprovação: não existe dado para escolher uma.', '');
  lines.push('| Dimensão | Casos avaliados | Pontos | Falhas críticas |');
  lines.push('|---|---|---|---|');
  for (const [flow, label] of Object.entries(FLOW_LABELS)) {
    const ofFlow = input.quality.filter((result) => result.case.flow === flow);
    const graded = ofFlow.filter((result) => result.status === 'graded');
    const total = graded.reduce((sum, result) => sum + result.verdict.total, 0);
    const max = graded.reduce((sum, result) => sum + result.verdict.max, 0);
    const critical = graded.reduce((sum, result) => sum + result.verdict.criticalFailures.length, 0);
    lines.push(`| ${label} | ${graded.length} de ${ofFlow.length} | ${total} de ${max} | ${critical} |`);
  }
  lines.push('');

  for (const result of input.quality) {
    lines.push(`### ${result.case.id} — ${result.case.description}`, '');
    if (result.status !== 'graded') {
      lines.push(`Não avaliado: ${result.reason}`, '');
      continue;
    }
    const { grade, verdict } = result;
    if (grade.answer !== undefined) {
      lines.push(`Modelo escolhido pelo roteador: ${grade.model ? MODEL_NAMES[grade.model] : '—'} (\`${grade.model}\`). Resposta do adapter:`, '');
      lines.push(...grade.answer.split('\n').map((line) => `> ${line}`), '');
    }
    lines.push('| Critério | Crítico | Nota | Justificativa |');
    lines.push('|---|---|---|---|');
    for (const criterion of result.case.criteria) {
      if (grade.notAutomated?.includes(criterion.id)) {
        continue;
      }
      const detail = grade.details?.[criterion.id] ?? grade.justification;
      lines.push(`| ${criterion.text} | ${criterion.critical ? 'sim' : 'não'} | ${grade.scores[criterion.id]} | ${detail} |`);
    }
    lines.push('');
    lines.push(`- **Total:** ${verdict.total} de ${verdict.max}.`);
    lines.push(`- **Falhas críticas:** ${verdict.criticalFailures.length > 0 ? verdict.criticalFailures.join(', ') : 'nenhuma'}.`);
    const human = result.case.criteria.filter((criterion) => grade.notAutomated?.includes(criterion.id));
    if (human.length > 0) {
      lines.push(`- **Sem verificação automática (pede uma pessoa, sem nota):** ${human.map((criterion) => criterion.text).join('; ')}.`);
    }
    lines.push('');
  }

  lines.push('### O que a qualidade não diz', '');
  lines.push('- As verificações são regras: a presença de um trecho na resposta é indício, não prova, do que ela quer dizer. Uma resposta pode passar por regra e ainda ser ruim para uma pessoa, e o contrário também.');
  lines.push('- Dez casos escritos por nós não representam o uso real. A nota mede os adapters simulados; não diz nada sobre a qualidade de um modelo real.');
  lines.push('- O dataset foi definido antes da evolução dos simuladores. A equipe também mantém as regras de avaliação, o que pode introduzir viés.', '');

  return `${lines.join('\n')}\n`;
}
