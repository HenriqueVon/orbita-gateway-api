import { Router } from 'express';
import { controllerAdapter } from '@shared/http/controller.adapter';
import { validateRequest } from '@shared/http/middlewares/validate.middleware';
import { authenticateMiddleware } from '@modules/identity/authenticate.middleware';
import { AiRequestController } from './ai-request.controller';
import { createAiRequestSchema } from './schemas';

const router = Router();

router.post(
  '/',
  authenticateMiddleware,
  validateRequest({ body: createAiRequestSchema }),
  controllerAdapter(AiRequestController, 'create')
);

export default router;
