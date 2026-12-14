import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { MODEL_IDS, TASK_TYPES } from '@modules/ai-request/models';
import type { QualityDataset, RoutingDataset } from './types';

const routingCaseSchema = z.object({
  id            : z.string().min(1),
  taskType      : z.enum(TASK_TYPES),
  group         : z.enum(['typical', 'boundary', 'size-misleads', 'content-matters']),
  description   : z.string().min(1),
  input         : z.string().min(1).optional(),
  inputLength   : z.number().int().min(1).optional(),
  expectedModel : z.enum(MODEL_IDS),
  rationale     : z.string().min(1),
}).refine((value) => (value.input === undefined) !== (value.inputLength === undefined), {
  message: 'give exactly one of input and inputLength',
});

const qualityCaseSchema = z.object({
  id          : z.string().min(1),
  flow        : z.enum(['office', 'dev', 'privacy']),
  taskType    : z.enum(TASK_TYPES),
  description : z.string().min(1),
  input       : z.string().min(1),
  blockedBy   : z.string().min(1).optional(),
  criteria    : z.array(z.object({ id: z.string().min(1), text: z.string().min(1), critical: z.boolean() })).min(1),
});

const routingDatasetSchema = z.object({ version: z.string().min(1), cases: z.array(routingCaseSchema).min(1) });
const qualityDatasetSchema = z.object({ version: z.string().min(1), cases: z.array(qualityCaseSchema).min(1) });

function assertUniqueIds(ids: string[], where: string): void {
  const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (repeated.length > 0) {
    throw new Error(`Repeated case ids in ${where}: ${[...new Set(repeated)].join(', ')}`);
  }
}

export function parseRoutingDataset(raw: unknown): RoutingDataset {
  const dataset = routingDatasetSchema.parse(raw);
  assertUniqueIds(dataset.cases.map((item) => item.id), 'the routing dataset');
  return dataset as RoutingDataset;
}

export function parseQualityDataset(raw: unknown): QualityDataset {
  const dataset = qualityDatasetSchema.parse(raw);
  assertUniqueIds(dataset.cases.map((item) => item.id), 'the quality dataset');
  for (const item of dataset.cases) {
    assertUniqueIds(item.criteria.map((criterion) => criterion.id), `the criteria of ${item.id}`);
  }
  return dataset as QualityDataset;
}

export function loadRoutingDataset(path: string): RoutingDataset {
  return parseRoutingDataset(JSON.parse(readFileSync(path, 'utf-8')));
}

export function loadQualityDataset(path: string): QualityDataset {
  return parseQualityDataset(JSON.parse(readFileSync(path, 'utf-8')));
}
