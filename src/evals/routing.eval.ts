import type { ModelAdapterService } from '@modules/ai-request/services/model-adapter.service';
import type { ModelRouterService, RoutingDecision } from '@modules/ai-request/services/model-router.service';
import type { RoutingCase } from './types';

export type Divergence = 'under-routed' | 'over-routed';

export type RoutingCaseResult = {
  case              : RoutingCase;
  inputLength       : number;
  decision          : RoutingDecision;
  agrees            : boolean;
  // under-routed: the label asked for the advanced model and the router chose the cheap one (a risk to quality);
  // over-routed: the label was satisfied by the cheap model and the router chose the advanced one (wasted cost)
  divergence        : Divergence | null;
  actualCostCents   : number;
  expectedCostCents : number;
};

export type RoutingSummary = {
  total             : number;
  agreed            : number;
  agreementRate     : number;
  underRouted       : number;
  overRouted        : number;
  actualCostCents   : number;
  expectedCostCents : number;
  // What the over-routed cases cost beyond their labels, and what the under-routed ones did not spend. The two can
  // offset each other in the totals, which then hide both errors.
  extraCostCents    : number;
  savedCostCents    : number;
};

// The text of a case. The router never reads the content, so a generated text is enough for the cases given by length.
export function inputOf(routingCase: RoutingCase): string {
  if (routingCase.input !== undefined) {
    return routingCase.input;
  }
  return 'a'.repeat(routingCase.inputLength ?? 0);
}

// Runs every case through the real router and compares the decision with the label. The simulated adapters give the
// cost of each model, so the cost of the router's choices is set against the cost of the labels.
export function runRoutingEval(
  cases: RoutingCase[],
  router: ModelRouterService,
  adapters: ModelAdapterService,
): { results: RoutingCaseResult[], summary: RoutingSummary } {
  const results = cases.map((routingCase): RoutingCaseResult => {
    const input = inputOf(routingCase);
    const decision = router.route(routingCase.taskType, input);
    const agrees = decision.model === routingCase.expectedModel;

    let divergence: Divergence | null = null;
    if (!agrees) {
      divergence = routingCase.expectedModel === 'orbita-pro' ? 'under-routed' : 'over-routed';
    }

    return {
      case              : routingCase,
      inputLength       : input.length,
      decision,
      agrees,
      divergence,
      actualCostCents   : adapters.get(decision.model).estimateCostCents(input.length),
      expectedCostCents : adapters.get(routingCase.expectedModel).estimateCostCents(input.length),
    };
  });

  const agreed = results.filter((result) => result.agrees).length;

  return {
    results,
    summary: {
      total             : results.length,
      agreed,
      agreementRate     : results.length === 0 ? 0 : agreed / results.length,
      underRouted       : results.filter((result) => result.divergence === 'under-routed').length,
      overRouted        : results.filter((result) => result.divergence === 'over-routed').length,
      actualCostCents   : results.reduce((sum, result) => sum + result.actualCostCents, 0),
      expectedCostCents : results.reduce((sum, result) => sum + result.expectedCostCents, 0),
      extraCostCents    : results.filter((result) => result.divergence === 'over-routed').reduce((sum, result) => sum + result.actualCostCents - result.expectedCostCents, 0),
      savedCostCents    : results.filter((result) => result.divergence === 'under-routed').reduce((sum, result) => sum + result.expectedCostCents - result.actualCostCents, 0),
    },
  };
}
