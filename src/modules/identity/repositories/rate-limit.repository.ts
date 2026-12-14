import { injectable } from 'tsyringe';
import { prisma } from '@services/database/prisma/prisma.client';
import { IRateLimitRepository } from './irate-limit.repository';

@injectable()
export class RateLimitRepository implements IRateLimitRepository {
  async getCount(key: string): Promise<number> {
    const counter = await prisma.rateLimitCounter.findUnique({
      where  : { key },
      select : { count: true },
    });

    return counter?.count ?? 0;
  }

  async increment(key: string, expiresAt: Date): Promise<void> {
    // A where on the unique key only, with the same key in create and no nested writes, so Prisma runs it
    // as one INSERT ... ON CONFLICT DO UPDATE: concurrent failures are all counted
    await prisma.rateLimitCounter.upsert({
      where  : { key },
      create : { key, count: 1, expiresAt },
      update : { count: { increment: 1 } },
    });
  }
}
