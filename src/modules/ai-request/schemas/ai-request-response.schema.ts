import { z } from 'zod';
import { MODEL_IDS, TASK_TYPES } from '../models';

export const aiRequestResponseSchema = z.object({
  teamId     : z.string(),
  taskType   : z.enum(TASK_TYPES),
  model      : z.enum(MODEL_IDS),
  complexity : z.number().int(),
  reason     : z.string(),
  costCents  : z.number().int(),
  output     : z.string(),
  // How many values were masked before the model, never the values
  masked     : z.object({
    cpf   : z.number().int(),
    email : z.number().int(),
  }),
  budget: z.object({
    limitCents     : z.number().int(),
    usedCents      : z.number().int(),
    remainingCents : z.number().int(),
    warning        : z.boolean(),
  }),
}).openapi('AiRequestResult');
