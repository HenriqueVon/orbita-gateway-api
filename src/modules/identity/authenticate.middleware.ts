import type { Request, Response, NextFunction } from 'express';
import { Unauthorized } from '@shared/errors/app-error';
import { IUserRepository } from './repositories/iuser.repository';
import { USER_REPOSITORY } from './repositories/user.tokens';
import { AccessTokenClaims, AccessTokenExpiredError, JwtService } from './services/jwt.service';
import { SessionService } from './services/session.service';

// Requires a valid access token of an active session, and sets req.auth with the user, its tenant and its
// role, read from the database. Other modules put it in front of their routes (ADR 0007): it is the one
// export of this module to them. Like controllerAdapter, it resolves its dependencies from the request
// container: an Express middleware is a plain function and cannot receive constructor injection.
export async function authenticateMiddleware(req: Request, _res: Response, next: NextFunction) {
  try {
    const authorization = req.header('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      throw new Unauthorized('Invalid token', 'AUTH_TOKEN_INVALID');
    }

    const requestContainer = req.container;
    if (!requestContainer) {
      throw new Error('Request container not found. Is requestContainerMiddleware before this route?');
    }

    const jwtService = requestContainer.resolve(JwtService);
    const sessionService = requestContainer.resolve(SessionService);
    const userRepository = requestContainer.resolve<IUserRepository>(USER_REPOSITORY);

    const claims = await verifyToken(jwtService, authorization.substring('Bearer '.length));

    // Logout and a detected token reuse end the session before the access token expires
    const session = await sessionService.findActive(claims.sessionId);
    if (!session || session.userId !== claims.sub) {
      throw new Unauthorized('Session revoked', 'AUTH_SESSION_REVOKED');
    }

    const user = await userRepository.findById(claims.sub);
    if (!user) {
      throw new Unauthorized('Invalid token', 'AUTH_TOKEN_INVALID');
    }

    req.auth = {
      userId    : user.id,
      tenantId  : user.tenantId,
      role      : user.role,
      sessionId : session.id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

// An expired token is told apart from an invalid one: the caller renews the first and signs out on the second
async function verifyToken(jwtService: JwtService, token: string): Promise<AccessTokenClaims> {
  try {
    return await jwtService.verify(token);
  } catch (error) {
    if (error instanceof AccessTokenExpiredError) {
      throw new Unauthorized('Token expired', 'AUTH_TOKEN_EXPIRED');
    }

    throw new Unauthorized('Invalid token', 'AUTH_TOKEN_INVALID');
  }
}
