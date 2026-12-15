import { Router } from 'express';
import { controllerAdapter } from '@shared/http/controller.adapter';
import { validateRequest } from '@shared/http/middlewares/validate.middleware';
import { authenticateMiddleware } from '@modules/identity/authenticate.middleware';
import { AiRequestController } from './ai-request.controller';
import { createAiRequestSchema } from './schemas';

const router = Router();

router.post(
  '/requests',
  authenticateMiddleware,
  validateRequest({ body: createAiRequestSchema }),
  controllerAdapter(AiRequestController, 'create')
);

router.get(
  '/budgets',
  authenticateMiddleware,
  controllerAdapter(AiRequestController, 'listBudgets')
);

export default router;
