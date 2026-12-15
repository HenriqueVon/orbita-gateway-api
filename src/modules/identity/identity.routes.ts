import { Router } from 'express';
import { controllerAdapter } from '@shared/http/controller.adapter';
import { validateRequest } from '@shared/http/middlewares/validate.middleware';
import { IdentityController } from './identity.controller';
import { authenticateMiddleware } from './authenticate.middleware';
import { loginSchema, refreshTokenSchema } from './schemas';

const router = Router();

router.post(
  '/login',
  validateRequest({ body: loginSchema }),
  controllerAdapter(IdentityController, 'login')
);

router.post(
  '/refresh',
  validateRequest({ body: refreshTokenSchema }),
  controllerAdapter(IdentityController, 'refresh')
);

router.post(
  '/logout',
  validateRequest({ body: refreshTokenSchema }),
  controllerAdapter(IdentityController, 'logout')
);

router.post(
  '/logout-all',
  validateRequest({ body: refreshTokenSchema }),
  controllerAdapter(IdentityController, 'logoutAll')
);

router.get(
  '/me',
  authenticateMiddleware,
  controllerAdapter(IdentityController, 'me')
);

export default router;
