import { describe, it, expect } from 'vitest';
import { env } from '@config/env';
import { ModelRouterService } from '../../services/model-router.service';
import { TASK_TYPES } from '../../models';

describe('ModelRouterService', () => {
  const sut = new ModelRouterService();
  const threshold = env.routing.complexityThreshold;

  it.each([
    ['classify', 100, 1, 'orbita-lite'],
    ['summarize', 999, 1, 'orbita-lite'],
    ['summarize', 1000, 2, 'orbita-lite'],
    ['draft', 100, 2, 'orbita-lite'],
    ['draft', 1000, 3, 'orbita-pro'],
    ['classify', 2000, 3, 'orbita-pro'],
    ['review-code', 100, 2, 'orbita-lite'],
    ['review-code', 999, 2, 'orbita-lite'],
    ['review-code', 1000, 3, 'orbita-pro'],
    ['review-code', 50000, 5, 'orbita-pro'],
  ])('should send a %s of %i characters, complexity %i, to %s', (taskType, length, complexity, model) => {
    const decision = sut.route(taskType as (typeof TASK_TYPES)[number], 'a'.repeat(length));

    expect(decision.complexity).toBe(complexity);
    expect(decision.model).toBe(model);
  });

  it('should count at most three points for the size of the input', () => {
    expect(sut.route('classify', 'a'.repeat(100000)).complexity).toBe(1 + 3);
  });

  it('should state the reason with the complexity and the threshold', () => {
    expect(sut.route('classify', 'x').reason).toBe(`complexidade 1 < ${threshold}: modelo econômico`);
    expect(sut.route('review-code', 'x'.repeat(1000)).reason).toBe(`complexidade 3 >= ${threshold}: modelo avançado`);
  });

  it('should decide only from the type and the size, not from the content', () => {
    expect(sut.route('draft', 'a'.repeat(500))).toEqual(sut.route('draft', 'b'.repeat(500)));
  });

  it('should use both models across the task types', () => {
    const models = new Set(TASK_TYPES.map((taskType) => sut.route(taskType, 'a'.repeat(1500)).model));

    expect(models).toEqual(new Set(['orbita-lite', 'orbita-pro']));
  });
});
