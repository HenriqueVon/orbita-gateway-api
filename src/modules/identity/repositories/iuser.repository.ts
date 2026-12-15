import { User } from '@prisma/client';

// The user with the names of its tenant and of its teams, for GET /auth/me
export type UserProfile = User & {
  tenant : { id: string, name: string };
  teams  : { id: string, name: string }[];
};

export interface IUserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  findProfileById(id: string): Promise<UserProfile | null>;
}
