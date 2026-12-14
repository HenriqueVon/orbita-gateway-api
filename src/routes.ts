import { Router } from 'express';

export const basePath = '/v1/api';
const router = Router();

// Mount a more specific path before a path that is its prefix: otherwise the `/:id` route of the
// shorter path would capture it.

import identityRoute from '@modules/identity/identity.routes';
import aiRequestRoute from '@modules/ai-request/ai-request.routes';
import auditRoute from '@modules/audit/audit.routes';
router.use(`${basePath}/auth`, identityRoute);
router.use(`${basePath}/ai/requests`, aiRequestRoute);
router.use(`${basePath}/audit-logs`, auditRoute);

export default router;
