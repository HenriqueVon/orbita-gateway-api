import { z } from 'zod';

const namedSchema = z.object({
  id   : z.string(),
  name : z.string(),
});

// The signed-in user, its tenant and its teams, ordered by name
export const meResponseSchema = z.object({
  id     : z.string(),
  name   : z.string(),
  email  : z.string(),
  role   : z.enum(['MEMBER', 'TENANT_ADMIN']),
  tenant : namedSchema,
  teams  : z.array(namedSchema),
}).openapi('Me');
