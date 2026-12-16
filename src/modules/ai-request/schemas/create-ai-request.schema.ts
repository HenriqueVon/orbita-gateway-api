import { z } from 'zod';
import { TASK_TYPES } from '../models';

// The input limit keeps one request from carrying a whole repository
export const MAX_INPUT_LENGTH = 20000;

// The input needs one character that is not whitespace. It is only checked, never trimmed: the length of the original
// text decides the model and the cost, and an indented piece of code has to reach the model as it was sent. The check
// runs only when the earlier ones passed, so an empty input still gets the single "required" issue.
export const createAiRequestSchema = z.object({
  teamId   : z.string().min(1, 'Team is required').max(64, 'Team id must have at most 64 characters'),
  taskType : z.enum(TASK_TYPES),
  input    : z.string()
    .min(1, 'Input is required')
    .max(MAX_INPUT_LENGTH, `Input must have at most ${MAX_INPUT_LENGTH} characters`)
    .refine((value) => /\S/.test(value), { error: 'Input must have a character that is not whitespace', when: (payload) => payload.issues.length === 0 })
    .openapi({ pattern: '\\S' }),
}).strict();
