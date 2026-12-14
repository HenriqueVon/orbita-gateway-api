import { describe, it, expect } from 'vitest';
import { ModelAdapterService } from '@modules/ai-request/services/model-adapter.service';
import { ModelRouterService } from '@modules/ai-request/services/model-router.service';
import { runQualityEval } from '../quality.eval';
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
];

function render(): string {
  return renderReport({
    date           : '2026-12-14',
    threshold      : 3,
    routingVersion : '1',
    qualityVersion : '1',
    routing        : runRoutingEval(routingCases, new ModelRouterService(), new ModelAdapterService()),
    quality        : runQualityEval(qualityCases),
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

  it('should report the quality cases as not evaluable or blocked, never with a score', () => {
    const report = render();

    expect(report).toContain('| Q-A | dev | não avaliável |');
    expect(report).toContain('| Q-B | privacy | bloqueado | Depende de S5. |');
    expect(report).not.toMatch(/nota registrada/);
  });

  it('should not set a pass mark', () => {
    expect(render()).toContain('Não há limiar de aprovação');
  });
});
