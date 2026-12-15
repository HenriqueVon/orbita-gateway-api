import crypto from 'crypto';
import { inject, injectable } from 'tsyringe';
import { IRateLimitRepository } from '../repositories/irate-limit.repository';
import { RATE_LIMIT_REPOSITORY } from '../repositories/rate-limit.tokens';

// Fixed-window counters in PostgreSQL. Windows are aligned to the epoch and the window number is part of the
// stored key, so each window has its own row. Keys may contain personal data (an email), so only their
// SHA-256 is stored.
@injectable()
export class RateLimitService {
  constructor(
    @inject(RATE_LIMIT_REPOSITORY)
    private readonly rateLimitRepository: IRateLimitRepository,
  ) {}

  // Seconds until the current window ends when the key already reached the limit in it; null below the limit
  async getRetryAfter(key: string, limit: number, windowSeconds: number): Promise<number | null> {
    const window = currentWindow(windowSeconds);
    const count = await this.rateLimitRepository.getCount(storedKey(key, window.index));

    if (count < limit) return null;

    return Math.max(1, Math.ceil((window.endsAt.getTime() - Date.now()) / 1000));
  }

  async hit(key: string, windowSeconds: number): Promise<void> {
    const window = currentWindow(windowSeconds);

    await this.rateLimitRepository.increment(storedKey(key, window.index), window.endsAt);
  }
}

function currentWindow(windowSeconds: number) {
  const windowMs = windowSeconds * 1000;
  const index = Math.floor(Date.now() / windowMs);

  return { index, endsAt: new Date((index + 1) * windowMs) };
}

function storedKey(key: string, windowIndex: number): string {
  return crypto.createHash('sha256').update(`${key}:${windowIndex}`).digest('hex');
}
