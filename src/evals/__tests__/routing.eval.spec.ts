import { describe, it, expect } from 'vitest';
import { ModelAdapterService } from '@modules/ai-request/services/model-adapter.service';
import { ModelRouterService } from '@modules/ai-request/services/model-router.service';
import { inputOf, runRoutingEval } from '../routing.eval';
import type { RoutingCase } from '../types';

const router = new ModelRouterService();
const adapters = new ModelAdapterService();

function routingCase(overrides: Partial<RoutingCase>): RoutingCase {
  return {
    id            : 'T-01',
    taskType      : 'classify',
    group         : 'typical',
    description   : 'test case',
    input         : 'texto curto',
    expectedModel : 'orbita-lite',
    rationale     : 'test',
    ...overrides,
  };
}

describe('runRoutingEval', () => {
  it('should build the text of a case given by length', () => {
    expect(inputOf(routingCase({ input: undefined, inputLength: 2500 }))).toHaveLength(2500);
    expect(inputOf(routingCase({ input: 'abc' }))).toBe('abc');
  });

  it('should agree when the router chooses the labelled model', () => {
    const { results, summary } = runRoutingEval([routingCase({})], router, adapters);

    expect(results[0].agrees).toBe(true);
    expect(results[0].divergence).toBeNull();
    expect(summary).toMatchObject({ total: 1, agreed: 1, agreementRate: 1, underRouted: 0, overRouted: 0 });
  });

  it('should call a case under-routed when the label asks for the advanced model and the router chooses the cheap one', () => {
    const { results, summary } = runRoutingEval(
      [routingCase({ taskType: 'review-code', input: 'x'.repeat(200), expectedModel: 'orbita-pro' })],
      router,
      adapters,
    );

    expect(results[0].decision.model).toBe('orbita-lite');
    expect(results[0].divergence).toBe('under-routed');
    expect(summary.underRouted).toBe(1);
  });

  it('should call a case over-routed when the cheap model was enough and the router chooses the advanced one', () => {
    const { results, summary } = runRoutingEval(
      [routingCase({ taskType: 'classify', input: undefined, inputLength: 4000, expectedModel: 'orbita-lite' })],
      router,
      adapters,
    );

    expect(results[0].decision.model).toBe('orbita-pro');
    expect(results[0].divergence).toBe('over-routed');
    expect(summary.overRouted).toBe(1);
  });

  it('should set the cost of the router decisions against the cost of the labels', () => {
    const { results, summary } = runRoutingEval(
      [routingCase({ taskType: 'classify', input: undefined, inputLength: 4000, expectedModel: 'orbita-lite' })],
      router,
      adapters,
    );

    // 4,000 characters are four started thousands: the cheap model costs 2 + 4 * 1 and the advanced one 10 + 4 * 5
    expect(results[0].expectedCostCents).toBe(6);
    expect(results[0].actualCostCents).toBe(30);
    expect(summary.actualCostCents).toBe(30);
    expect(summary.expectedCostCents).toBe(6);
  });

  it('should keep what the over-routed cases cost beyond their labels apart from what the under-routed ones saved', () => {
    const { summary } = runRoutingEval(
      [
        routingCase({ id: 'T-OVER', taskType: 'classify', input: undefined, inputLength: 4000, expectedModel: 'orbita-lite' }),
        routingCase({ id: 'T-UNDER', taskType: 'review-code', input: 'x'.repeat(200), expectedModel: 'orbita-pro' }),
      ],
      router,
      adapters,
    );

    // over: 30 spent against 6 labelled. under: 3 spent against 15 labelled
    expect(summary.extraCostCents).toBe(24);
    expect(summary.savedCostCents).toBe(12);
  });

  it('should report an agreement rate of zero for no cases, not NaN', () => {
    expect(runRoutingEval([], router, adapters).summary.agreementRate).toBe(0);
  });
});
