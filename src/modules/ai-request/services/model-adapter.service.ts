import { injectable } from 'tsyringe';
import { MODELS, ModelDefinition, ModelId, TaskType } from '../models';

export type CompletionRequest = {
  taskType    : TaskType;
  inputLength : number;
};

export interface ModelAdapter {
  readonly model: ModelId;
  // The cost of a request, known before the call so the budget can be reserved first
  estimateCostCents(inputLength: number): number;
  complete(request: CompletionRequest): Promise<string>;
}

// A model that answers without any provider: the output and the cost depend only on the request, so a
// test or a demo always sees the same result, and the estimated cost is the cost. The input itself is
// never echoed back.
class SimulatedModelAdapter implements ModelAdapter {
  constructor(private readonly definition: ModelDefinition) {}

  get model(): ModelId {
    return this.definition.id;
  }

  estimateCostCents(inputLength: number): number {
    const startedThousands = Math.max(1, Math.ceil(inputLength / 1000));
    return this.definition.baseCostCents + startedThousands * this.definition.perThousandCharsCents;
  }

  async complete({ taskType, inputLength }: CompletionRequest): Promise<string> {
    return `[${this.model}] Simulated answer for a ${taskType} task over ${inputLength} characters.`;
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
