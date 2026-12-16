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

const phrase = z.string().min(1);

const checkSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('mentions'), groups: z.array(z.array(phrase).min(1)).min(1) }),
  z.object({ kind: z.literal('grounded') }),
  z.object({ kind: z.literal('concise'), maxRatio: z.number().gt(0).lt(1) }),
  z.object({ kind: z.literal('repeats'), term: phrase, max: z.number().int().min(1) }),
  z.object({ kind: z.literal('absent'), forbidden: z.array(phrase).min(1), requireAny: z.array(phrase).min(1).optional() }),
]);

const qualityCaseSchema = z.object({
  id              : z.string().min(1),
  flow            : z.enum(['office', 'dev', 'privacy']),
  taskType        : z.enum(TASK_TYPES),
  description     : z.string().min(1),
  input           : z.string().min(1),
  blockedBy       : z.string().min(1).optional(),
  sensitiveValues : z.array(z.string().min(1)).min(1).optional(),
  criteria        : z.array(z.object({
    id       : z.string().min(1),
    text     : z.string().min(1),
    critical : z.boolean(),
    check    : checkSchema.optional(),
  })).min(1),
});

const routingDatasetSchema = z.object({ version: z.string().min(1), cases: z.array(routingCaseSchema).min(1) });
const qualityDatasetSchema = z.object({ version: z.string().min(1), cases: z.array(qualityCaseSchema).min(1) });

function assertUniqueIds(ids: string[], where: string): void {
  const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (repeated.length > 0) {
    throw new Error(`Repeated case ids in ${where}: ${[...new Set(repeated)].join(', ')}`);
  }
}

// A privacy case is graded without a person (gradePrivacyCase): it needs the values to look for, each one written in its
// input, and a single criterion, which the check scores
function assertPrivacyCase(item: z.infer<typeof qualityCaseSchema>): void {
  if (item.flow !== 'privacy' || item.blockedBy) {
    return;
  }
  if (!item.sensitiveValues || item.criteria.length !== 1) {
    throw new Error(`The privacy case ${item.id} needs sensitiveValues and exactly one criterion`);
  }
  const missing = item.sensitiveValues.filter((value) => !item.input.includes(value));
  if (missing.length > 0) {
    throw new Error(`The privacy case ${item.id} lists ${missing.length} sensitive value(s) that are not in its input`);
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
    assertPrivacyCase(item);
  }
  return dataset as QualityDataset;
}

export function loadRoutingDataset(path: string): RoutingDataset {
  return parseRoutingDataset(JSON.parse(readFileSync(path, 'utf-8')));
}

export function loadQualityDataset(path: string): QualityDataset {
  return parseQualityDataset(JSON.parse(readFileSync(path, 'utf-8')));
}
