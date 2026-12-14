import { Router } from 'express';
import { controllerAdapter } from '@shared/http/controller.adapter';
import { validateRequest } from '@shared/http/middlewares/validate.middleware';
import { authenticateMiddleware } from '@modules/identity/authenticate.middleware';
import { AuditController } from './audit.controller';
import { listAuditLogsQuerySchema } from './schemas';

const router = Router();

router.get(
  '/',
  authenticateMiddleware,
  validateRequest({ query: listAuditLogsQuerySchema }),
  controllerAdapter(AuditController, 'list')
);

export default router;
