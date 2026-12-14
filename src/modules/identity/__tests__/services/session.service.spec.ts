import crypto from 'crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Session } from '@prisma/client';
import { SessionService } from '../../services/session.service';
import type { ISessionRepository } from '../../repositories/isession.repository';

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

function session(overrides: Partial<Session> = {}): Session {
  return {
    id               : 'session-1',
    userId           : 'user-1',
    refreshTokenHash : sha256('current-secret'),
    expiresAt        : new Date(Date.now() + 60_000),
    revokedAt        : null,
    createdAt        : new Date(),
    updatedAt        : new Date(),
    ...overrides,
  };
}

describe('SessionService', () => {
  let repo: ISessionRepository;
  let sut: SessionService;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    repo = {
      create                  : vi.fn(),
      findById                : vi.fn(),
      replaceRefreshTokenHash : vi.fn(),
      revoke                  : vi.fn(),
      revokeAllByUserId       : vi.fn(),
    } as unknown as ISessionRepository;

    sut = new SessionService(repo);
  });

  it('should create a session that stores only the hash of the secret of the refresh token', async () => {
    (repo.create as any).mockImplementation(async (data: any) => session({ ...data, id: 'new-session' }));

    const { refreshToken } = await sut.create('user-1');

    const [sessionId, secret] = refreshToken.split('.');
    const data = (repo.create as any).mock.calls[0][0];
    expect(sessionId).toBe('new-session');
    expect(data.refreshTokenHash).toBe(sha256(secret));
    expect(data.refreshTokenHash).not.toContain(secret);
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it.each(['', 'no-dot', 'a.b.c', '.secret', 'session.'])('should answer invalid for the malformed token %j without a lookup', async (token) => {
    expect(await sut.checkRefreshToken(token)).toEqual({ outcome: 'invalid' });
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it('should answer invalid for an unknown session', async () => {
    (repo.findById as any).mockResolvedValue(null);

    expect(await sut.checkRefreshToken('missing.secret')).toEqual({ outcome: 'invalid' });
  });

  it('should answer valid for the current token of an active session', async () => {
    const current = session();
    (repo.findById as any).mockResolvedValue(current);

    expect(await sut.checkRefreshToken('session-1.current-secret')).toEqual({ outcome: 'valid', session: current });
    expect(repo.revoke).not.toHaveBeenCalled();
  });

  it('should revoke the session when a replaced token is used again', async () => {
    const current = session();
    (repo.findById as any).mockResolvedValue(current);

    expect(await sut.checkRefreshToken('session-1.old-secret')).toEqual({ outcome: 'reused', session: current });
    expect(repo.revoke).toHaveBeenCalledWith('session-1');
  });

  it.each([
    ['revoked', { revokedAt: new Date() }],
    ['expired', { expiresAt: new Date(Date.now() - 1000) }],
  ])('should answer revoked for the current token of a %s session', async (_label, overrides) => {
    (repo.findById as any).mockResolvedValue(session(overrides));

    expect(await sut.checkRefreshToken('session-1.current-secret')).toEqual({ outcome: 'revoked' });
  });

  it('should rotate to a new secret when the current hash is still the stored one', async () => {
    (repo.replaceRefreshTokenHash as any).mockResolvedValue(true);

    const refreshToken = await sut.rotate(session());

    const [sessionId, secret] = refreshToken!.split('.');
    expect(sessionId).toBe('session-1');
    expect(repo.replaceRefreshTokenHash).toHaveBeenCalledWith('session-1', sha256('current-secret'), sha256(secret));
  });

  it('should revoke the session and answer null when another request rotated it first', async () => {
    (repo.replaceRefreshTokenHash as any).mockResolvedValue(false);

    expect(await sut.rotate(session())).toBeNull();
    expect(repo.revoke).toHaveBeenCalledWith('session-1');
  });

  it('should treat only an active session as found', async () => {
    (repo.findById as any).mockResolvedValueOnce(session()).mockResolvedValueOnce(session({ revokedAt: new Date() }));

    expect(await sut.findActive('session-1')).not.toBeNull();
    expect(await sut.findActive('session-1')).toBeNull();
  });
});
