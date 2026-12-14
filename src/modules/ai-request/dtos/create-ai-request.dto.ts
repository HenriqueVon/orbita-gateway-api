import { z } from 'zod';
import { createAiRequestSchema } from '../schemas/create-ai-request.schema';

export type CreateAiRequestDto = z.infer<typeof createAiRequestSchema>;
