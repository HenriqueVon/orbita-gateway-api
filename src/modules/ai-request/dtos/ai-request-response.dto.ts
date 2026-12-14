import { z } from 'zod';
import { aiRequestResponseSchema } from '../schemas/ai-request-response.schema';

export type AiRequestResponseDto = z.infer<typeof aiRequestResponseSchema>;
