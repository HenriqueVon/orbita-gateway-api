import { describe, it, expect } from 'vitest';
import { SignJWT } from 'jose';
import { env } from '@config/env';
import { AccessTokenExpiredError, JwtService } from '../../services/jwt.service';

const secret = new TextEncoder().encode(env.auth.jwtSecret);

describe('JwtService', () => {
  const sut = new JwtService();

  it('should sign a token that it verifies back', async () => {
    const token = await sut.sign({ sub: 'user-1', sessionId: 'session-1' });

    expect(await sut.verify(token)).toEqual({ sub: 'user-1', sessionId: 'session-1' });
  });

  it('should tell an expired token apart', async () => {
    const token = await new SignJWT({ session_id: 'session-1' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(secret);

    await expect(sut.verify(token)).rejects.toBeInstanceOf(AccessTokenExpiredError);
  });

  it('should refuse a token signed with another secret', async () => {
    const token = await new SignJWT({ session_id: 'session-1' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('another-secret-of-at-least-32-characters'));

    await expect(sut.verify(token)).rejects.not.toBeInstanceOf(AccessTokenExpiredError);
  });

  it('should refuse a token without the session claim', async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setExpirationTime('5m')
      .sign(secret);

    await expect(sut.verify(token)).rejects.toThrow('Access token without the required claims');
  });

  it('should refuse an unsigned token', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: 'user-1', session_id: 'session-1', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url');

    await expect(sut.verify(`${header}.${payload}.`)).rejects.toThrow();
  });
});
