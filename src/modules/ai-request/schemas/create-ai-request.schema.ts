import { z } from 'zod';
import { TASK_TYPES } from '../models';

// The input limit keeps one request from carrying a whole repository
export const MAX_INPUT_LENGTH = 20000;

export const createAiRequestSchema = z.object({
  teamId   : z.string().min(1, 'Team is required').max(64, 'Team id must have at most 64 characters'),
  taskType : z.enum(TASK_TYPES),
  input    : z.string().min(1, 'Input is required').max(MAX_INPUT_LENGTH, `Input must have at most ${MAX_INPUT_LENGTH} characters`),
}).strict();
