import crypto from 'crypto';
import { inject, injectable } from 'tsyringe';
import { Session } from '@prisma/client';
import { env } from '@config/env';
import { logger } from '@shared/logging/logger';
import { safeCompare } from '@shared/security/safe-compare';
import { ISessionRepository } from '../repositories/isession.repository';
import { SESSION_REPOSITORY } from '../repositories/session.tokens';

export type RefreshTokenCheck =
  | { outcome: 'valid', session: Session }
  // Malformed, or no such session
  | { outcome: 'invalid' }
  // The session is revoked or expired
  | { outcome: 'revoked' }
  // The token was already replaced, so it may have been stolen: the session is revoked now
  | { outcome: 'reused', session: Session };

// The session rules in one place: the refresh token format and its hash, the absolute expiration, and the
// rotation with reuse detection. Returns plain data; the use cases decide which error each outcome is.
@injectable()
export class SessionService {
  constructor(
    @inject(SESSION_REPOSITORY)
    private readonly sessionRepository: ISessionRepository,
  ) {}

  async create(userId: string): Promise<{ session: Session, refreshToken: string }> {
    const secret = generateSecret();

    const session = await this.sessionRepository.create({
      userId,
      refreshTokenHash : hashSecret(secret),
      expiresAt        : new Date(Date.now() + env.auth.sessionTtlSeconds * 1000),
    });

    return { session, refreshToken: buildRefreshToken(session.id, secret) };
  }

  // The session of an access token, if it can still be used
  async findActive(sessionId: string): Promise<Session | null> {
    const session = await this.sessionRepository.findById(sessionId);

    return session && isActive(session) ? session : null;
  }

  async checkRefreshToken(refreshToken: string): Promise<RefreshTokenCheck> {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) {
      return { outcome: 'invalid' };
    }

    const session = await this.sessionRepository.findById(parsed.sessionId);
    if (!session) {
      return { outcome: 'invalid' };
    }

    if (!safeCompare(hashSecret(parsed.secret), session.refreshTokenHash)) {
      // A token of this session that is not the current one was already replaced, so it may have been
      // stolen: end the session for whoever holds the current token too
      await this.revokeReused(session);

      return { outcome: 'reused', session };
    }

    if (!isActive(session)) {
      return { outcome: 'revoked' };
    }

    return { outcome: 'valid', session };
  }

  // Replaces the refresh token of a session that checkRefreshToken accepted. Returns null when another
  // request used the same token first; the session is revoked then, like any reuse.
  async rotate(session: Session): Promise<string | null> {
    const secret = generateSecret();

    const replaced = await this.sessionRepository.replaceRefreshTokenHash(session.id, session.refreshTokenHash, hashSecret(secret));

    if (!replaced) {
      await this.revokeReused(session);

      return null;
    }

    return buildRefreshToken(session.id, secret);
  }

  async revoke(session: Session): Promise<void> {
    await this.sessionRepository.revoke(session.id);
  }

  async revokeAllOfUser(userId: string): Promise<number> {
    return this.sessionRepository.revokeAllByUserId(userId);
  }

  private async revokeReused(session: Session): Promise<void> {
    // A security signal: ids only, never the token
    logger.warn('refresh_token_reused', { sessionId: session.id, userId: session.userId });

    await this.sessionRepository.revoke(session.id);
  }
}

function isActive(session: Session): boolean {
  return session.revokedAt === null && session.expiresAt > new Date();
}

// A long random value, shown once to the caller and stored only as a hash. It is not a password, so a fast
// hash is enough.
function generateSecret(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function buildRefreshToken(sessionId: string, secret: string): string {
  return `${sessionId}.${secret}`;
}

// The session id is a cuid and the secret is base64url, so neither contains a dot
function parseRefreshToken(refreshToken: string): { sessionId: string, secret: string } | null {
  const parts = refreshToken.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  return { sessionId: parts[0], secret: parts[1] };
}
