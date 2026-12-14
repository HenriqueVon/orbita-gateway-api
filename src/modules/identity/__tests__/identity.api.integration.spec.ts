import request from 'supertest';
import { SignJWT } from 'jose';
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { env } from '@config/env';
import { prisma } from '@services/database/prisma/prisma.client';
import { closeDatabase, resetDatabase } from '../../../test/integration/database';
import { app } from '../../../app';
import { PasswordHasherService } from '../services/password-hasher.service';
import { LOGIN_FAILURE_LIMIT } from '../usecases/login.usecase';

// Synthetic values only
const PASSWORD = 'a-synthetic-password-for-tests';

const post = (path: string, body: object) =>
  request(app).post(`/v1/api/auth${path}`).set('x-api-key', env.apiKey).send(body);

const me = (accessToken: string) =>
  request(app).get('/v1/api/auth/me').set('x-api-key', env.apiKey).set('authorization', `Bearer ${accessToken}`);

let passwordHash: string;

async function seed() {
  const tenantA = await prisma.tenant.create({ data: { name: 'Tenant A' } });
  const tenantB = await prisma.tenant.create({ data: { name: 'Tenant B' } });
  const ana = await prisma.user.create({
    data: { tenantId: tenantA.id, email: 'ana@example.com', name: 'Ana', passwordHash, role: 'TENANT_ADMIN' },
  });
  const bruno = await prisma.user.create({
    data: { tenantId: tenantB.id, email: 'bruno@example.com', name: 'Bruno', passwordHash },
  });
  const sales = await prisma.team.create({ data: { tenantId: tenantA.id, name: 'Sales' } });
  const backend = await prisma.team.create({ data: { tenantId: tenantA.id, name: 'Backend' } });
  const support = await prisma.team.create({ data: { tenantId: tenantB.id, name: 'Support' } });
  await prisma.teamMember.createMany({
    data: [
      { tenantId: tenantA.id, teamId: sales.id, userId: ana.id },
      { tenantId: tenantA.id, teamId: backend.id, userId: ana.id },
    ],
  });

  return { tenantA, tenantB, ana, bruno, sales, backend, support };
}

async function login(email = 'ana@example.com', password = PASSWORD) {
  return post('/login', { email, password });
}

describe('Identity API (PostgreSQL)', () => {
  let data: Awaited<ReturnType<typeof seed>>;

  beforeAll(async () => {
    passwordHash = await new PasswordHasherService().hash(PASSWORD);
  });

  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await resetDatabase();
    data = await seed();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('login', () => {
    it('should sign in with the email in any case and answer the tokens', async () => {
      const res = await login(' ANA@example.com ');

      expect(res.status).toBe(200);
      expect(Object.keys(res.body).sort()).toEqual(['accessToken', 'expiresIn', 'refreshToken', 'tokenType']);
      expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: env.auth.accessTokenTtlSeconds });
      expect(await prisma.session.count({ where: { userId: data.ana.id, revokedAt: null } })).toBe(1);
    });

    it('should store only the hash of the refresh token', async () => {
      const { body } = await login();
      const secret = body.refreshToken.split('.')[1];

      const stored = await prisma.session.findFirstOrThrow({ where: { userId: data.ana.id } });
      expect(stored.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(stored.refreshTokenHash).not.toBe(secret);
    });

    it('should answer the same 401 for a wrong password and an unknown email', async () => {
      const wrongPassword = await login('ana@example.com', 'wrong-password');
      const unknownEmail = await login('nobody@example.com', PASSWORD);

      for (const res of [wrongPassword, unknownEmail]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: 'Invalid credentials', code: 'AUTH_INVALID_CREDENTIALS' });
      }
    });

    it('should block the email after the failure limit, even for the right password, with Retry-After', async () => {
      for (let i = 0; i < LOGIN_FAILURE_LIMIT; i++) {
        expect((await login('ana@example.com', 'wrong-password')).status).toBe(401);
      }

      const res = await login();

      expect(res.status).toBe(429);
      expect(res.body.code).toBe('RATE_LIMITED');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      // Another email is not affected, and no email is stored
      expect((await login('bruno@example.com')).status).toBe(200);
      const keys = await prisma.rateLimitCounter.findMany({ select: { key: true } });
      expect(keys.every(({ key }) => /^[0-9a-f]{64}$/.test(key))).toBe(true);
    });

    it('should count concurrent failures without losing any', async () => {
      await Promise.all(Array.from({ length: LOGIN_FAILURE_LIMIT }, () => login('ana@example.com', 'wrong-password')));

      expect((await login()).status).toBe(429);
    });

    it('should answer 400 for a malformed body', async () => {
      const res = await post('/login', { email: 'not-an-email', password: '' });

      expect(res.status).toBe(400);
      expect(res.body.issues.map((issue: { path: string }) => issue.path).sort()).toEqual(['email', 'password']);
    });

    it('should require the API key', async () => {
      const res = await request(app).post('/v1/api/auth/login').send({ email: 'ana@example.com', password: PASSWORD });

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    });
  });

  describe('refresh', () => {
    it('should rotate the refresh token: the new one works and the old one stops working', async () => {
      const first = (await login()).body;

      const refreshed = await post('/refresh', { refreshToken: first.refreshToken });
      expect(refreshed.status).toBe(200);
      expect(refreshed.body.refreshToken).not.toBe(first.refreshToken);
      expect((await me(refreshed.body.accessToken)).status).toBe(200);

      const again = await post('/refresh', { refreshToken: refreshed.body.refreshToken });
      expect(again.status).toBe(200);
    });

    it('should end the whole session when a replaced refresh token is used again', async () => {
      const first = (await login()).body;
      const refreshed = (await post('/refresh', { refreshToken: first.refreshToken })).body;

      const reused = await post('/refresh', { refreshToken: first.refreshToken });
      expect(reused.status).toBe(401);
      expect(reused.body.code).toBe('AUTH_SESSION_REVOKED');

      // The holder of the current tokens is signed out too
      expect((await post('/refresh', { refreshToken: refreshed.refreshToken })).body.code).toBe('AUTH_SESSION_REVOKED');
      expect((await me(refreshed.accessToken)).body.code).toBe('AUTH_SESSION_REVOKED');
    });

    it('should accept only one of several refreshes made at once with the same token', async () => {
      const { refreshToken } = (await login()).body;

      const results = await Promise.all([1, 2, 3].map(() => post('/refresh', { refreshToken })));

      expect(results.filter((res) => res.status === 200).length).toBeLessThanOrEqual(1);
      expect(results.filter((res) => res.status === 401).every((res) => res.body.code === 'AUTH_SESSION_REVOKED')).toBe(true);
    });

    it('should answer AUTH_TOKEN_INVALID for an unknown token', async () => {
      const res = await post('/refresh', { refreshToken: 'unknown-session.secret' });

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_INVALID');
    });
  });

  describe('logout', () => {
    it('should end the session: its refresh and access tokens stop working', async () => {
      const tokens = (await login()).body;

      const res = await post('/logout', { refreshToken: tokens.refreshToken });

      expect(res.status).toBe(204);
      expect((await post('/refresh', { refreshToken: tokens.refreshToken })).body.code).toBe('AUTH_SESSION_REVOKED');
      expect((await me(tokens.accessToken)).body.code).toBe('AUTH_SESSION_REVOKED');
    });

    it('should end the session also with a refresh token that was already replaced', async () => {
      const first = (await login()).body;
      const refreshed = (await post('/refresh', { refreshToken: first.refreshToken })).body;

      expect((await post('/logout', { refreshToken: first.refreshToken })).status).toBe(204);
      expect((await me(refreshed.accessToken)).body.code).toBe('AUTH_SESSION_REVOKED');
    });

    it('should answer 204 for an unknown token', async () => {
      expect((await post('/logout', { refreshToken: 'unknown-session.secret' })).status).toBe(204);
    });
  });

  describe('logout-all', () => {
    it('should end every session of the user and no session of another user', async () => {
      const phone = (await login()).body;
      const laptop = (await login()).body;
      const other = (await login('bruno@example.com')).body;

      expect((await post('/logout-all', { refreshToken: laptop.refreshToken })).status).toBe(204);

      expect((await me(phone.accessToken)).body.code).toBe('AUTH_SESSION_REVOKED');
      expect((await me(laptop.accessToken)).body.code).toBe('AUTH_SESSION_REVOKED');
      expect((await me(other.accessToken)).status).toBe(200);
    });

    it('should answer AUTH_TOKEN_INVALID for a token that is not the current one', async () => {
      const first = (await login()).body;
      await post('/logout', { refreshToken: first.refreshToken });

      const res = await post('/logout-all', { refreshToken: first.refreshToken });

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_INVALID');
    });
  });

  describe('me', () => {
    it('should answer the user, its tenant and its teams ordered by name, never the password hash', async () => {
      const { accessToken } = (await login()).body;

      const res = await me(accessToken);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        id     : data.ana.id,
        name   : 'Ana',
        email  : 'ana@example.com',
        role   : 'TENANT_ADMIN',
        tenant : { id: data.tenantA.id, name: 'Tenant A' },
        teams  : [{ id: data.backend.id, name: 'Backend' }, { id: data.sales.id, name: 'Sales' }],
      });
    });

    it('should answer AUTH_TOKEN_EXPIRED for an expired access token', async () => {
      const session = await prisma.session.create({
        data: { userId: data.ana.id, refreshTokenHash: '0'.repeat(64), expiresAt: new Date(Date.now() + 60_000) },
      });
      const now = Math.floor(Date.now() / 1000);
      const expired = await new SignJWT({ session_id: session.id })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(data.ana.id)
        .setIssuedAt(now - 120)
        .setExpirationTime(now - 60)
        .sign(new TextEncoder().encode(env.auth.jwtSecret));

      const res = await me(expired);

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_EXPIRED');
    });

    it.each([
      ['no header', undefined],
      ['a token that is not a JWT', 'Bearer not-a-jwt'],
      ['another scheme', 'Basic abc'],
    ])('should answer AUTH_TOKEN_INVALID for %s', async (_label, authorization) => {
      const call = request(app).get('/v1/api/auth/me').set('x-api-key', env.apiKey);
      const res = await (authorization ? call.set('authorization', authorization) : call);

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_INVALID');
    });

    it('should refuse an access token whose session belongs to another user', async () => {
      const brunoSession = (await login('bruno@example.com')).body;
      const brunoSessionId = brunoSession.refreshToken.split('.')[0];
      const forged = await new SignJWT({ session_id: brunoSessionId })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(data.ana.id)
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(env.auth.jwtSecret));

      expect((await me(forged)).body.code).toBe('AUTH_SESSION_REVOKED');
    });
  });

  describe('tenant integrity in the database', () => {
    it('should refuse a team member whose user is of another tenant', async () => {
      await expect(prisma.teamMember.create({
        data: { tenantId: data.tenantA.id, teamId: data.sales.id, userId: data.bruno.id },
      })).rejects.toThrow();

      await expect(prisma.teamMember.create({
        data: { tenantId: data.tenantB.id, teamId: data.sales.id, userId: data.bruno.id },
      })).rejects.toThrow();

      expect(await prisma.teamMember.count({ where: { userId: data.bruno.id } })).toBe(0);
    });

    it('should accept a team member of the same tenant', async () => {
      await prisma.teamMember.create({ data: { tenantId: data.tenantB.id, teamId: data.support.id, userId: data.bruno.id } });

      expect(await prisma.teamMember.count({ where: { userId: data.bruno.id } })).toBe(1);
    });
  });
});
