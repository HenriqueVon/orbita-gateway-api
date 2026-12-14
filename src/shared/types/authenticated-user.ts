import type { UserRole } from '@prisma/client';

// Who made the request, set by the authenticate middleware of the identity module. The tenant and the role
// are read from the database on every request, never from the token.
export type AuthenticatedUser = {
  userId    : string;
  tenantId  : string;
  role      : UserRole;
  sessionId : string;
};
