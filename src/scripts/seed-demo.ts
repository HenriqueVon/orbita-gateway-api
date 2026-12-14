import type { PrismaClient, UserRole } from '@prisma/client';
import { PasswordHasherService } from '@modules/identity/services/password-hasher.service';

// Synthetic demo data: two tenants, so the isolation can be shown, each with two teams, an administrator who
// reads the audit trail and a member. Every name and email is fictitious (example.com).
const DEMO_TENANTS: {
  name  : string;
  teams : string[];
  users : { email: string, name: string, role: UserRole, teams: string[] }[];
}[] = [
  {
    name  : 'Alfa Varejo',
    teams : ['Atendimento', 'Engenharia'],
    users : [
      { email: 'admin.alfa@example.com', name: 'Admin Alfa', role: 'TENANT_ADMIN', teams: ['Atendimento', 'Engenharia'] },
      { email: 'membro.alfa@example.com', name: 'Membro Alfa', role: 'MEMBER', teams: ['Atendimento'] },
    ],
  },
  {
    name  : 'Beta Seguros',
    teams : ['Jurídico', 'Engenharia'],
    users : [
      { email: 'admin.beta@example.com', name: 'Admin Beta', role: 'TENANT_ADMIN', teams: ['Jurídico', 'Engenharia'] },
      { email: 'membro.beta@example.com', name: 'Membro Beta', role: 'MEMBER', teams: ['Engenharia'] },
    ],
  },
];

export const SEED_PASSWORD_MIN_LENGTH = 12;

// Creates what is missing and leaves what exists, so it can run again. An existing user gets the password
// given, so a forgotten demo password is replaced by running it again. Returns the emails of the users.
export async function seedDemo(prisma: PrismaClient, password: string): Promise<string[]> {
  if (password.length < SEED_PASSWORD_MIN_LENGTH) {
    throw new Error(`The seed password must have at least ${SEED_PASSWORD_MIN_LENGTH} characters`);
  }

  const passwordHash = await new PasswordHasherService().hash(password);
  const emails: string[] = [];

  for (const demoTenant of DEMO_TENANTS) {
    const tenant = await prisma.tenant.upsert({
      where  : { name: demoTenant.name },
      create : { name: demoTenant.name },
      update : {},
    });

    const teamIds = new Map<string, string>();
    for (const teamName of demoTenant.teams) {
      const team = await prisma.team.upsert({
        where  : { tenantId_name: { tenantId: tenant.id, name: teamName } },
        create : { tenantId: tenant.id, name: teamName },
        update : {},
      });
      teamIds.set(teamName, team.id);
    }

    for (const demoUser of demoTenant.users) {
      const user = await prisma.user.upsert({
        where  : { email: demoUser.email },
        create : { tenantId: tenant.id, email: demoUser.email, name: demoUser.name, role: demoUser.role, passwordHash },
        update : { passwordHash },
      });

      for (const teamName of demoUser.teams) {
        await prisma.teamMember.upsert({
          where  : { teamId_userId: { teamId: teamIds.get(teamName)!, userId: user.id } },
          create : { tenantId: tenant.id, teamId: teamIds.get(teamName)!, userId: user.id },
          update : {},
        });
      }

      emails.push(demoUser.email);
    }
  }

  return emails;
}
