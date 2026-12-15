import { describe, it, expect } from 'vitest';
import { ModelAdapterService } from '../../services/model-adapter.service';

describe('ModelAdapterService', () => {
  const sut = new ModelAdapterService();

  it.each([
    ['orbita-lite', 1, 3],
    ['orbita-lite', 1000, 3],
    ['orbita-lite', 1001, 4],
    ['orbita-pro', 1, 15],
    ['orbita-pro', 1001, 20],
    ['orbita-pro', 20000, 110],
  ] as const)('should estimate %s for %i characters at %i cents', (model, inputLength, costCents) => {
    expect(sut.get(model).estimateCostCents(inputLength)).toBe(costCents);
  });

  it('should answer the same thing every time and never echo the input', async () => {
    const adapter = sut.get('orbita-lite');

    const input = 'Resumo da reunião de planejamento.';

    const first = await adapter.complete({ taskType: 'summarize', input });

    expect(await adapter.complete({ taskType: 'summarize', input })).toBe(first);
    expect(first).toBe(`[orbita-lite] Resposta simulada para uma tarefa de resumo com ${input.length} caracteres.`);
    expect(first).not.toContain('reunião');
  });

  it('should give each model its own adapter', () => {
    expect(sut.get('orbita-lite').model).toBe('orbita-lite');
    expect(sut.get('orbita-pro').model).toBe('orbita-pro');
  });
});
