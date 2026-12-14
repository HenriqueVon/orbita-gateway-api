import { Router } from 'express';

export const basePath = '/v1/api';
const router = Router();

// Mount a more specific path before a path that is its prefix: otherwise the `/:id` route of the
// shorter path would capture it.

import identityRoute from '@modules/identity/identity.routes';
router.use(`${basePath}/auth`, identityRoute);

export default router;
