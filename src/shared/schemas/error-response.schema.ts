import { z } from 'zod';

// Body produced by errorHandler for AppError subclasses.
// When an AppError subclass gets a new `code`, add it here.
export const appErrorResponseSchema = z.object({
  message : z.string(),
  code    : z.enum([
    'BAD_REQUEST',
    'UNAUTHORIZED',
    'FORBIDDEN',
    'NOT_FOUND',
    'CONFLICT',
    'PAYLOAD_TOO_LARGE',
    'RATE_LIMITED',
    'AUTH_INVALID_CREDENTIALS',
    'AUTH_TOKEN_EXPIRED',
    'AUTH_TOKEN_INVALID',
    'AUTH_SESSION_REVOKED',
    'BUDGET_EXCEEDED',
    'BUDGET_NOT_CONFIGURED',
    'MODEL_TIMEOUT',
    'INSUFFICIENT_ROLE',
  ]),
});

// Body produced by validateRequest when params, query or body fail Zod validation
export const validationErrorResponseSchema = z.object({
  message : z.enum(['Invalid params', 'Invalid query', 'Invalid body']),
  errors  : z.record(z.string(), z.unknown()),
  issues  : z.array(z.object({
    path    : z.string(),
    message : z.string(),
    code    : z.string(),
  })),
});

// Body produced by errorHandler for any error that is not an AppError
export const internalErrorResponseSchema = z.object({
  message: z.literal('Internal server error'),
});
