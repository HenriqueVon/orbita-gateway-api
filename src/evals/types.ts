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

// How a criterion is checked without a person, declared in the dataset. Every check is a rule over the answer text:
// an approximation that is written down, not a semantic judgment. A criterion with no check needs a person.
// - mentions: each group lists alternatives; every group found scores 2, some groups 1, none 0
// - grounded: no number of the answer may be missing from the input, and the answer must reuse the input's content
// - concise: the answer reuses the input's content and is at most maxRatio of its length
// - repeats: the term appears at least once and at most `max` times
// - absent: none of the forbidden phrases appear; requireAny, when given, must appear for the full score
export type CriterionCheck =
  | { kind: 'mentions', groups: string[][] }
  | { kind: 'grounded' }
  | { kind: 'concise', maxRatio: number }
  | { kind: 'repeats', term: string, max: number }
  | { kind: 'absent', forbidden: string[], requireAny?: string[] };

// One criterion of the quality rubric. A critical criterion cannot be made up for by the average.
export type QualityCriterion = { id: string, text: string, critical: boolean, check?: CriterionCheck };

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
