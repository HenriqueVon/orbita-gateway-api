import { Session } from '@prisma/client';

export type CreateSessionData = {
  userId           : string;
  refreshTokenHash : string;
  expiresAt        : Date;
};

export interface ISessionRepository {
  create(data: CreateSessionData): Promise<Session>;
  findById(id: string): Promise<Session | null>;
  // Replaces the hash only while it is still currentHash and the session is not revoked. Returns false when
  // another request replaced it first.
  replaceRefreshTokenHash(id: string, currentHash: string, newHash: string): Promise<boolean>;
  revoke(id: string): Promise<void>;
  revokeAllByUserId(userId: string): Promise<number>;
}
