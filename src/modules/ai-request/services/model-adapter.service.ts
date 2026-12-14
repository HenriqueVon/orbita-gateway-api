import { injectable } from 'tsyringe';
import { MODELS, ModelDefinition, ModelId, TaskType } from '../models';

export type CompletionRequest = {
  taskType    : TaskType;
  inputLength : number;
};

export type Completion = {
  output    : string;
  costCents : number;
};

export interface ModelAdapter {
  readonly model: ModelId;
  complete(request: CompletionRequest): Promise<Completion>;
}

// A model that answers without any provider: the output and the cost depend only on the request, so a
// test or a demo always sees the same result. The input itself is never echoed back.
class SimulatedModelAdapter implements ModelAdapter {
  constructor(private readonly definition: ModelDefinition) {}

  get model(): ModelId {
    return this.definition.id;
  }

  async complete({ taskType, inputLength }: CompletionRequest): Promise<Completion> {
    const startedThousands = Math.max(1, Math.ceil(inputLength / 1000));
    const costCents = this.definition.baseCostCents + startedThousands * this.definition.perThousandCharsCents;

    return {
      output: `[${this.model}] Simulated answer for a ${taskType} task over ${inputLength} characters.`,
      costCents,
    };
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
