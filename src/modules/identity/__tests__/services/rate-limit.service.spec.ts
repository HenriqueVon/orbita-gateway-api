import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RateLimitService } from '../../services/rate-limit.service';
import type { IRateLimitRepository } from '../../repositories/irate-limit.repository';

describe('RateLimitService', () => {
  let repo: IRateLimitRepository;
  let sut: RateLimitService;

  beforeEach(() => {
    repo = { getCount: vi.fn(), increment: vi.fn() } as unknown as IRateLimitRepository;
    sut = new RateLimitService(repo);
  });

  it('should answer null below the limit', async () => {
    (repo.getCount as any).mockResolvedValue(4);

    expect(await sut.getRetryAfter('login-failures:a@example.com', 5, 900)).toBeNull();
  });

  it('should answer the seconds left in the window at the limit', async () => {
    (repo.getCount as any).mockResolvedValue(5);

    const retryAfter = await sut.getRetryAfter('login-failures:a@example.com', 5, 900);

    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(900);
  });

  it('should store a hash of the key, never the key itself', async () => {
    await sut.hit('login-failures:a@example.com', 900);

    const [storedKey, expiresAt] = (repo.increment as any).mock.calls[0];
    expect(storedKey).toMatch(/^[0-9a-f]{64}$/);
    expect(storedKey).not.toContain('example.com');
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('should count a hit and a check of the same key in the same window on the same row', async () => {
    await sut.hit('k', 900);
    await sut.getRetryAfter('k', 5, 900);

    expect((repo.getCount as any).mock.calls[0][0]).toBe((repo.increment as any).mock.calls[0][0]);
  });
});
