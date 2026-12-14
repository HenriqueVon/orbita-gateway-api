import { injectable } from 'tsyringe';
import { SignJWT, errors, jwtVerify } from 'jose';
import { env } from '@config/env';

// The access token says who the user is and which session it belongs to. The tenant and the role are not
// in it: the authenticate middleware reads them from the database, so a change applies at once.
export type AccessTokenClaims = {
  sub       : string;
  sessionId : string;
};

export class AccessTokenExpiredError extends Error {}

const ALGORITHM = 'HS256';

@injectable()
export class JwtService {
  private readonly secret = new TextEncoder().encode(env.auth.jwtSecret);

  async sign(claims: AccessTokenClaims): Promise<string> {
    return new SignJWT({ session_id: claims.sessionId })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(claims.sub)
      .setIssuedAt()
      .setExpirationTime(`${env.auth.accessTokenTtlSeconds}s`)
      .sign(this.secret);
  }

  // Throws AccessTokenExpiredError for an expired token, and any other error for a token that is not valid
  async verify(token: string): Promise<AccessTokenClaims> {
    try {
      const { payload } = await jwtVerify(token, this.secret, { algorithms: [ALGORITHM] });

      if (!payload.sub || typeof payload.session_id !== 'string') {
        throw new Error('Access token without the required claims');
      }

      return { sub: payload.sub, sessionId: payload.session_id };
    } catch (error) {
      if (error instanceof errors.JWTExpired) {
        throw new AccessTokenExpiredError('Access token expired', { cause: error });
      }

      throw error;
    }
  }
}
