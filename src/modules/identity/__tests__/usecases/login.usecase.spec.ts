import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LoginIdentityUseCase, LOGIN_FAILURE_LIMIT, LOGIN_FAILURE_WINDOW_SECONDS } from '../../usecases/login.usecase';
import type { IUserRepository } from '../../repositories/iuser.repository';
import type { PasswordHasherService } from '../../services/password-hasher.service';
import type { JwtService } from '../../services/jwt.service';
import type { SessionService } from '../../services/session.service';
import type { RateLimitService } from '../../services/rate-limit.service';
import { TooManyRequestsError, Unauthorized } from '@shared/errors/app-error';

const user = { id: 'user-1', tenantId: 'tenant-1', email: 'ana@example.com', passwordHash: 'stored-hash' };

describe('LoginIdentityUseCase', () => {
  let users: IUserRepository;
  let hasher: PasswordHasherService;
  let jwt: JwtService;
  let sessions: SessionService;
  let rateLimit: RateLimitService;
  let sut: LoginIdentityUseCase;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    users = { findByEmail: vi.fn() } as unknown as IUserRepository;
    hasher = { verify: vi.fn(), verifyDummy: vi.fn().mockResolvedValue(false) } as unknown as PasswordHasherService;
    jwt = { sign: vi.fn().mockResolvedValue('access-token') } as unknown as JwtService;
    sessions = { create: vi.fn().mockResolvedValue({ session: { id: 'session-1' }, refreshToken: 'session-1.secret' }) } as unknown as SessionService;
    rateLimit = { getRetryAfter: vi.fn().mockResolvedValue(null), hit: vi.fn() } as unknown as RateLimitService;

    sut = new LoginIdentityUseCase(users, hasher, jwt, sessions, rateLimit);
  });

  it('should normalize the email, create a session and answer the tokens', async () => {
    (users.findByEmail as any).mockResolvedValue(user);
    (hasher.verify as any).mockResolvedValue(true);

    const result = await sut.execute({ email: '  Ana@Example.com ', password: 'right' });

    expect(users.findByEmail).toHaveBeenCalledWith('ana@example.com');
    expect(hasher.verify).toHaveBeenCalledWith('stored-hash', 'right');
    expect(sessions.create).toHaveBeenCalledWith('user-1');
    expect(jwt.sign).toHaveBeenCalledWith({ sub: 'user-1', sessionId: 'session-1' });
    expect(result).toEqual({ accessToken: 'access-token', tokenType: 'Bearer', expiresIn: 900, refreshToken: 'session-1.secret' });
    expect(rateLimit.hit).not.toHaveBeenCalled();
  });

  it('should count a wrong password and answer the generic 401', async () => {
    (users.findByEmail as any).mockResolvedValue(user);
    (hasher.verify as any).mockResolvedValue(false);

    const error = await sut.execute({ email: 'ana@example.com', password: 'wrong' }).catch((e) => e);

    expect(error).toBeInstanceOf(Unauthorized);
    expect(error.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(rateLimit.hit).toHaveBeenCalledWith('login-failures:ana@example.com', LOGIN_FAILURE_WINDOW_SECONDS);
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('should spend one password verification on an unknown email and answer the same 401', async () => {
    (users.findByEmail as any).mockResolvedValue(null);

    const error = await sut.execute({ email: 'nobody@example.com', password: 'any' }).catch((e) => e);

    expect(hasher.verifyDummy).toHaveBeenCalledWith('any');
    expect(error.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(rateLimit.hit).toHaveBeenCalledTimes(1);
  });

  it('should answer 429 at the limit before any lookup or password verification', async () => {
    (rateLimit.getRetryAfter as any).mockResolvedValue(120);

    const error = await sut.execute({ email: 'ana@example.com', password: 'right' }).catch((e) => e);

    expect(rateLimit.getRetryAfter).toHaveBeenCalledWith('login-failures:ana@example.com', LOGIN_FAILURE_LIMIT, LOGIN_FAILURE_WINDOW_SECONDS);
    expect(error).toBeInstanceOf(TooManyRequestsError);
    expect(error.retryAfterSeconds).toBe(120);
    expect(users.findByEmail).not.toHaveBeenCalled();
    expect(hasher.verify).not.toHaveBeenCalled();
    expect(hasher.verifyDummy).not.toHaveBeenCalled();
  });
});
