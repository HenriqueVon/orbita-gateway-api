import type { ModelId, TaskType } from '@modules/ai-request/models';

// A routing case: a synthetic request and the model that product judgment says it deserves. The router decides
// only from the task type and the size of the input, so the label is what shows where that rule and the judgment
// part ways. Exactly one of `input` (a literal text) and `inputLength` (a generated text of that many characters).
export type RoutingCase = {
  id            : string;
  taskType      : TaskType;
  group         : 'typical' | 'boundary' | 'size-misleads' | 'content-matters';
  description   : string;
  input?        : string;
  inputLength?  : number;
  expectedModel : ModelId;
  rationale     : string;
};

export type RoutingDataset = { version: string, cases: RoutingCase[] };

// One criterion of the quality rubric. A critical criterion cannot be made up for by the average.
export type QualityCriterion = { id: string, text: string, critical: boolean };

export type QualityCase = {
  id          : string;
  flow        : 'office' | 'dev' | 'privacy';
  taskType    : TaskType;
  description : string;
  input       : string;
  criteria    : QualityCriterion[];
  // A privacy case lists the synthetic values of its input that must never reach the model
  sensitiveValues? : string[];
  // Set when the case cannot run yet, with what it waits for
  blockedBy?  : string;
};

export type QualityDataset = { version: string, cases: QualityCase[] };
