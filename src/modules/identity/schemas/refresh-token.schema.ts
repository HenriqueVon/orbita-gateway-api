import { z } from 'zod';

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required').max(512, 'Refresh token must have at most 512 characters'),
}).strict();
