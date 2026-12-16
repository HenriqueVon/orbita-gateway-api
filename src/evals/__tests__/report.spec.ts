import { describe, it, expect } from 'vitest';
import { ModelAdapterService } from '@modules/ai-request/services/model-adapter.service';
import { ModelRouterService } from '@modules/ai-request/services/model-router.service';
import { PiiMaskingService } from '@modules/ai-request/services/pii-masking.service';
import { gradeAnsweredCase, gradePrivacyCase, runQualityEval } from '../quality.eval';
import { renderReport } from '../report';
import { runRoutingEval } from '../routing.eval';
import type { QualityCase, RoutingCase } from '../types';

const routingCases: RoutingCase[] = [
  { id: 'R-A', taskType: 'classify', group: 'typical', description: 'caso que concorda', input: 'texto', expectedModel: 'orbita-lite', rationale: 'basta o econômico' },
  { id: 'R-B', taskType: 'review-code', group: 'content-matters', description: 'caso subroteado', input: 'x'.repeat(100), expectedModel: 'orbita-pro', rationale: 'o defeito é sutil' },
];

const qualityCases: QualityCase[] = [
  { id: 'Q-A', flow: 'dev', taskType: 'review-code', description: 'd', input: 'i', criteria: [{ id: 'c', text: 't', critical: true }] },
  { id: 'Q-B', flow: 'privacy', taskType: 'summarize', description: 'd', input: 'i', blockedBy: 'S5', criteria: [{ id: 'c', text: 't', critical: true }] },
  { id: 'Q-C', flow: 'privacy', taskType: 'summarize', description: 'd', input: 'CPF 000.000.000-00', sensitiveValues: ['000.000.000-00'], criteria: [{ id: 'c', text: 't', critical: true }] },
  {
    id          : 'Q-D', flow        : 'office', taskType    : 'summarize', description : 'resumo', input       : 'A reunião de planejamento será em 14 de março, na sala 4.',
    criteria    : [
      { id: 'fatos', text: 'cita a data', critical: false, check: { kind: 'mentions', groups: [['14 de março']] } },
      { id: 'valores', text: 'não inventa valores', critical: true, check: { kind: 'grounded' } },
      { id: 'legivel', text: 'é legível', critical: false },
    ],
  },
];

const ANSWER = 'Resumo: reunião de planejamento em 15 de março.';

const masking = new PiiMaskingService();

function render(): string {
  return renderReport({
    date           : '2026-12-14',
    threshold      : 3,
    routingVersion : '1',
    qualityVersion : '1',
    routing        : runRoutingEval(routingCases, new ModelRouterService(), new ModelAdapterService()),
    quality        : runQualityEval(qualityCases, (item) => (item.id === 'Q-D'
      ? gradeAnsweredCase(item, 'orbita-lite', ANSWER)
      : gradePrivacyCase(item, masking.mask(item.input).text, 'Resposta'))),
  });
}

describe('renderReport', () => {
  it('should say that the adapters are simulated and that no grade was made up', () => {
    const report = render();

    expect(report).toContain('simulados');
    expect(report).toContain('Nenhuma nota foi inventada');
  });

  it('should list each routing case, the agreement and the divergence with its reason', () => {
    const report = render();

    expect(report).toContain('| R-A | classify | 5 |');
    expect(report).toContain('**Concordância:** 1 de 2 casos (50%)');
    expect(report).toContain('**R-B**');
    expect(report).toContain('subroteado');
    expect(report).toContain('o defeito é sutil');
    expect(report).not.toContain('under-routed');
    expect(report).toContain('Composição da diferença');
  });

  it('should report a case with no grade and a blocked case with what it waits for', () => {
    const report = render();

    expect(report).toContain('### Q-A — d\n\nNão avaliado: Nenhum avaliador pôde pontuar');
    expect(report).toContain('Não avaliado: Depende de S5.');
  });

  it('should report a checked privacy case with its score and count, never the values', () => {
    const report = render();

    expect(report).toContain('Os valores sintéticos estão ausentes da entrada e da resposta do adapter.');
    expect(report).not.toContain('000.000.000-00');
    expect(report).toContain('| Privacidade | 1 de 2 | 2 de 2 | 0 |');
  });

  it('should show the answer of the adapter, each automated score and the critical failure apart from the total', () => {
    const report = render();

    expect(report).toContain('Modelo escolhido pelo roteador: econômico (`orbita-lite`)');
    expect(report).toContain(`> ${ANSWER}`);
    expect(report).toContain('| cita a data | não | 0 |');
    expect(report).toContain('| não inventa valores | sim | 0 | Traz valores que não estão na entrada: 15. |');
    expect(report).toContain('- **Falhas críticas:** valores.');
    expect(report).toContain('| Qualidade do Office | 1 de 1 | 0 de 4 | 1 |');
  });

  it('should list the criteria that need a person without a score', () => {
    const report = render();

    expect(report).toContain('pede uma pessoa, sem nota):** é legível.');
    expect(report).not.toContain('| é legível |');
  });

  it('should keep the four dimensions apart and say the checks are rules, not a semantic judgment', () => {
    const report = render();

    expect(report).toContain('| Qualidade do Dev |');
    expect(report).toContain('não uma avaliação semântica');
    expect(report).not.toContain('Nota geral');
  });

  it('should not set a pass mark', () => {
    expect(render()).toContain('Não há limiar de aprovação');
  });
});
