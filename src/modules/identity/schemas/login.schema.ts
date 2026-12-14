import { z } from 'zod';

// Trimmed and lowercased before the check, the way it is stored
const emailSchema = z.string().trim().toLowerCase()
  .pipe(z.email('Invalid email').max(254, 'Email must have at most 254 characters'))
  .openapi({ type: 'string', format: 'email', maxLength: 254 });

// The password limit keeps a huge body from costing a long Argon2id run
export const loginSchema = z.object({
  email    : emailSchema,
  password : z.string().min(1, 'Password is required').max(1024, 'Password must have at most 1024 characters'),
}).strict();
