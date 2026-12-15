// The two simulated models. Costs are whole cents: a fixed part plus a part per started 1,000 characters of input.
export const MODEL_IDS = ['orbita-lite', 'orbita-pro'] as const;

export type ModelId = typeof MODEL_IDS[number];

export type ModelDefinition = {
  id                    : ModelId;
  baseCostCents         : number;
  perThousandCharsCents : number;
};

export const MODELS: Record<ModelId, ModelDefinition> = {
  'orbita-lite' : { id: 'orbita-lite', baseCostCents: 2, perThousandCharsCents: 1 },
  'orbita-pro'  : { id: 'orbita-pro', baseCostCents: 10, perThousandCharsCents: 5 },
};

export const TASK_TYPES = ['classify', 'summarize', 'draft', 'review-code'] as const;

export type TaskType = typeof TASK_TYPES[number];

// How demanding each kind of task is, before the size of the input is counted
export const TASK_BASE_COMPLEXITY: Record<TaskType, number> = {
  'classify'    : 1,
  'summarize'   : 1,
  'draft'       : 2,
  'review-code' : 2,
};
