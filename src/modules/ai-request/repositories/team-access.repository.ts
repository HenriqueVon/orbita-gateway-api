import { injectable } from 'tsyringe';
import { prisma } from '@services/database/prisma/prisma.client';
import { ITeamAccessRepository } from './iteam-access.repository';

@injectable()
export class TeamAccessRepository implements ITeamAccessRepository {
  async isMember(userId: string, teamId: string, tenantId: string): Promise<boolean> {
    const membership = await prisma.teamMember.findFirst({
      where  : { userId, teamId, tenantId },
      select : { id: true },
    });

    return membership !== null;
  }
}
