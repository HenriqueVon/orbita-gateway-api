import { z } from 'zod';

// expiresIn is the lifetime of the access token, in seconds
export const tokenResponseSchema = z.object({
  accessToken  : z.string(),
  tokenType    : z.literal('Bearer'),
  expiresIn    : z.number().int(),
  refreshToken : z.string(),
}).openapi('TokenResponse');
