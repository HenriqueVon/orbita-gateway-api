import { injectable } from 'tsyringe';
import { User } from '@prisma/client';
import { prisma } from '@services/database/prisma/prisma.client';
import { IUserRepository, UserProfile } from './iuser.repository';

@injectable()
export class UserRepository implements IUserRepository {
  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { email },
    });
  }

  async findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({
      where: { id },
    });
  }

  async findProfileById(id: string): Promise<UserProfile | null> {
    const user = await prisma.user.findUnique({
      where   : { id },
      include : {
        tenant      : { select: { id: true, name: true } },
        teamMembers : {
          select  : { team: { select: { id: true, name: true } } },
          orderBy : [{ team: { name: 'asc' } }, { team: { id: 'asc' } }],
        },
      },
    });

    if (!user) return null;

    const { teamMembers, ...rest } = user;

    return { ...rest, teams: teamMembers.map(({ team }) => team) };
  }
}
