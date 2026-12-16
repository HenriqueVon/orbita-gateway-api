import { injectable } from 'tsyringe';
import { classify, draft, summarize } from './office-simulator';
import { MODELS, ModelDefinition, ModelId, TaskType } from '../models';

// What a model receives: the input is the text of the request after the masking of CPFs and e-mails, never the
// text as the user sent it
export type CompletionRequest = {
  taskType : TaskType;
  input    : string;
};

export interface ModelAdapter {
  readonly model: ModelId;
  // The cost of a request, known before the call so the budget can be reserved first
  estimateCostCents(inputLength: number): number;
  complete(request: CompletionRequest): Promise<string>;
}

// Pricing uses the original input length. Only the masked input reaches completion.
class SimulatedModelAdapter implements ModelAdapter {
  constructor(private readonly definition: ModelDefinition) {}

  get model(): ModelId {
    return this.definition.id;
  }

  estimateCostCents(inputLength: number): number {
    const startedThousands = Math.max(1, Math.ceil(inputLength / 1000));
    return this.definition.baseCostCents + startedThousands * this.definition.perThousandCharsCents;
  }

  async complete({ taskType, input }: CompletionRequest): Promise<string> {
    const detailed = this.model === 'orbita-pro';
    switch (taskType) {
      case 'summarize': return summarize(input, detailed);
      case 'classify': return classify(input);
      case 'draft': return draft(input);
      case 'review-code': {
        const { reviewCode } = await import('./code-review-simulator');
        return reviewCode(input, detailed);
      }
    }
  }
}

const ADAPTERS: Record<ModelId, ModelAdapter> = {
  'orbita-lite' : new SimulatedModelAdapter(MODELS['orbita-lite']),
  'orbita-pro'  : new SimulatedModelAdapter(MODELS['orbita-pro']),
};

@injectable()
export class ModelAdapterService {
  get(model: ModelId): ModelAdapter {
    return ADAPTERS[model];
  }
}
