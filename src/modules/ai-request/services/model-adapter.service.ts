import { injectable } from 'tsyringe';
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

// The text of a task in the simulated answer. The reason and the answer are shown to the user as they come, so they are
// written in Portuguese, the language of the product.
const TASK_LABELS: Record<TaskType, string> = {
  'classify'    : 'classificação',
  'summarize'   : 'resumo',
  'draft'       : 'redação',
  'review-code' : 'revisão de código',
};

// A model that answers without any provider: the output and the cost depend only on the request, so a
// test or a demo always sees the same result, and the estimated cost is the cost. The input itself is
// never echoed back, only its size.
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
    return `[${this.model}] Resposta simulada para uma tarefa de ${TASK_LABELS[taskType]} com ${input.length} caracteres.`;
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
