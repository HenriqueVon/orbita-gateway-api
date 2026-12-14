import { z } from 'zod';
import { tokenResponseSchema } from '../schemas/token-response.schema';
import { meResponseSchema } from '../schemas/me-response.schema';

export type TokenResponseDto = z.infer<typeof tokenResponseSchema>;
export type MeResponseDto = z.infer<typeof meResponseSchema>;
