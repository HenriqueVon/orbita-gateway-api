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
  ] as const)('should charge %s for %i characters %i cents', async (model, inputLength, costCents) => {
    const completion = await sut.get(model).complete({ taskType: 'draft', inputLength });

    expect(completion.costCents).toBe(costCents);
  });

  it('should answer the same thing every time and never echo the input', async () => {
    const adapter = sut.get('orbita-lite');

    const first = await adapter.complete({ taskType: 'summarize', inputLength: 36 });
    const second = await adapter.complete({ taskType: 'summarize', inputLength: 36 });

    expect(first).toEqual(second);
    expect(first.output).toBe('[orbita-lite] Simulated answer for a summarize task over 36 characters.');
  });

  it('should give each model its own adapter', () => {
    expect(sut.get('orbita-lite').model).toBe('orbita-lite');
    expect(sut.get('orbita-pro').model).toBe('orbita-pro');
  });
});
