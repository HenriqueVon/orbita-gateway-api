import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RefreshTokenIdentityUseCase } from '../../usecases/refresh-token.usecase';
import { LogoutIdentityUseCase } from '../../usecases/logout.usecase';
import { LogoutAllIdentityUseCase } from '../../usecases/logout-all.usecase';
import { GetMeIdentityUseCase } from '../../usecases/get-me.usecase';
import type { IUserRepository } from '../../repositories/iuser.repository';
import type { JwtService } from '../../services/jwt.service';
import type { SessionService } from '../../services/session.service';

const session = { id: 'session-1', userId: 'user-1' };

describe('session use cases', () => {
  let users: IUserRepository;
  let jwt: JwtService;
  let sessions: SessionService;

  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    users = { findById: vi.fn(), findProfileById: vi.fn() } as unknown as IUserRepository;
    jwt = { sign: vi.fn().mockResolvedValue('access-token') } as unknown as JwtService;
    sessions = {
      checkRefreshToken : vi.fn(),
      rotate            : vi.fn(),
      revoke            : vi.fn(),
      revokeAllOfUser   : vi.fn().mockResolvedValue(2),
    } as unknown as SessionService;
  });

  describe('RefreshTokenIdentityUseCase', () => {
    const refresh = () => new RefreshTokenIdentityUseCase(users, jwt, sessions).execute({ refreshToken: 'session-1.secret' });

    it('should rotate the refresh token and sign a new access token', async () => {
      (sessions.checkRefreshToken as any).mockResolvedValue({ outcome: 'valid', session });
      (users.findById as any).mockResolvedValue({ id: 'user-1' });
      (sessions.rotate as any).mockResolvedValue('session-1.new-secret');

      expect(await refresh()).toEqual({ accessToken: 'access-token', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'session-1.new-secret' });
      expect(jwt.sign).toHaveBeenCalledWith({ sub: 'user-1', sessionId: 'session-1' });
    });

    it.each([
      ['invalid', 'AUTH_TOKEN_INVALID'],
      ['revoked', 'AUTH_SESSION_REVOKED'],
      ['reused', 'AUTH_SESSION_REVOKED'],
    ])('should answer 401 %s with %s', async (outcome, code) => {
      (sessions.checkRefreshToken as any).mockResolvedValue({ outcome, session });

      await expect(refresh()).rejects.toMatchObject({ statusCode: 401, code });
      expect(sessions.rotate).not.toHaveBeenCalled();
    });

    it('should answer AUTH_SESSION_REVOKED when another request rotated the token first', async () => {
      (sessions.checkRefreshToken as any).mockResolvedValue({ outcome: 'valid', session });
      (users.findById as any).mockResolvedValue({ id: 'user-1' });
      (sessions.rotate as any).mockResolvedValue(null);

      await expect(refresh()).rejects.toMatchObject({ statusCode: 401, code: 'AUTH_SESSION_REVOKED' });
      expect(jwt.sign).not.toHaveBeenCalled();
    });
  });

  describe('LogoutIdentityUseCase', () => {
    it('should revoke the session of a valid token', async () => {
      (sessions.checkRefreshToken as any).mockResolvedValue({ outcome: 'valid', session });

      await new LogoutIdentityUseCase(sessions).execute({ refreshToken: 'session-1.secret' });

      expect(sessions.revoke).toHaveBeenCalledWith(session);
    });

    it.each(['invalid', 'revoked', 'reused'])('should succeed without revoking anything more for a %s token', async (outcome) => {
      (sessions.checkRefreshToken as any).mockResolvedValue({ outcome, session });

      await expect(new LogoutIdentityUseCase(sessions).execute({ refreshToken: 'x.y' })).resolves.toBeUndefined();
      expect(sessions.revoke).not.toHaveBeenCalled();
    });
  });

  describe('LogoutAllIdentityUseCase', () => {
    it('should revoke every session of the user of a valid token', async () => {
      (sessions.checkRefreshToken as any).mockResolvedValue({ outcome: 'valid', session });

      await new LogoutAllIdentityUseCase(sessions).execute({ refreshToken: 'session-1.secret' });

      expect(sessions.revokeAllOfUser).toHaveBeenCalledWith('user-1');
    });

    it.each(['invalid', 'revoked', 'reused'])('should answer AUTH_TOKEN_INVALID for a %s token', async (outcome) => {
      (sessions.checkRefreshToken as any).mockResolvedValue({ outcome, session });

      await expect(new LogoutAllIdentityUseCase(sessions).execute({ refreshToken: 'x.y' })).rejects.toMatchObject({ statusCode: 401, code: 'AUTH_TOKEN_INVALID' });
      expect(sessions.revokeAllOfUser).not.toHaveBeenCalled();
    });
  });

  describe('GetMeIdentityUseCase', () => {
    it('should answer the user, its tenant and its teams, without the password hash', async () => {
      (users.findProfileById as any).mockResolvedValue({
        id           : 'user-1',
        tenantId     : 'tenant-1',
        name         : 'Ana',
        email        : 'ana@example.com',
        passwordHash : 'stored-hash',
        role         : 'MEMBER',
        tenant       : { id: 'tenant-1', name: 'Tenant' },
        teams        : [{ id: 'team-1', name: 'Team' }],
      });

      expect(await new GetMeIdentityUseCase(users).execute('user-1')).toEqual({
        id     : 'user-1',
        name   : 'Ana',
        email  : 'ana@example.com',
        role   : 'MEMBER',
        tenant : { id: 'tenant-1', name: 'Tenant' },
        teams  : [{ id: 'team-1', name: 'Team' }],
      });
    });

    it('should answer AUTH_TOKEN_INVALID when the user no longer exists', async () => {
      (users.findProfileById as any).mockResolvedValue(null);

      await expect(new GetMeIdentityUseCase(users).execute('user-1')).rejects.toMatchObject({ statusCode: 401, code: 'AUTH_TOKEN_INVALID' });
    });
  });
});
