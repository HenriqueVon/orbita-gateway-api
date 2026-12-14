import { injectable } from 'tsyringe';
import { Session } from '@prisma/client';
import { prisma } from '@services/database/prisma/prisma.client';
import { prismaCall } from '@shared/database/prisma/prisma-call';
import { CreateSessionData, ISessionRepository } from './isession.repository';

@injectable()
export class SessionRepository implements ISessionRepository {
  async create(data: CreateSessionData): Promise<Session> {
    return prismaCall(() => prisma.session.create({ data }));
  }

  async findById(id: string): Promise<Session | null> {
    return prisma.session.findUnique({
      where: { id },
    });
  }

  async replaceRefreshTokenHash(id: string, currentHash: string, newHash: string): Promise<boolean> {
    // One conditional UPDATE: of two requests with the same token, only the first one matches
    const { count } = await prisma.session.updateMany({
      where : { id, refreshTokenHash: currentHash, revokedAt: null },
      data  : { refreshTokenHash: newHash },
    });

    return count === 1;
  }

  async revoke(id: string): Promise<void> {
    await prisma.session.updateMany({
      where : { id, revokedAt: null },
      data  : { revokedAt: new Date() },
    });
  }

  async revokeAllByUserId(userId: string): Promise<number> {
    const { count } = await prisma.session.updateMany({
      where : { userId, revokedAt: null },
      data  : { revokedAt: new Date() },
    });

    return count;
  }
}
