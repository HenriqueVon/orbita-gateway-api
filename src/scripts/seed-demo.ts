import type { PrismaClient, UserRole } from '@prisma/client';
import { PasswordHasherService } from '@modules/identity/services/password-hasher.service';

// Synthetic demo data: two tenants, so the isolation can be shown, each with two teams, an administrator who
// reads the audit trail and a member. Every name and email is fictitious (example.com). The monthly budgets
// show each case: a comfortable one, a small one that reaches the warning and the block in a few requests,
// and a team without a budget, whose requests are refused.
const DEMO_TENANTS: {
  name  : string;
  teams : { name: string, monthlyLimitCents: number | null }[];
  users : { email: string, name: string, role: UserRole, teams: string[] }[];
}[] = [
  {
    name  : 'Alfa Varejo',
    teams : [{ name: 'Atendimento', monthlyLimitCents: 500 }, { name: 'Engenharia', monthlyLimitCents: 60 }],
    users : [
      { email: 'admin.alfa@example.com', name: 'Admin Alfa', role: 'TENANT_ADMIN', teams: ['Atendimento', 'Engenharia'] },
      { email: 'membro.alfa@example.com', name: 'Membro Alfa', role: 'MEMBER', teams: ['Atendimento'] },
    ],
  },
  {
    name  : 'Beta Seguros',
    teams : [{ name: 'Jurídico', monthlyLimitCents: null }, { name: 'Engenharia', monthlyLimitCents: 500 }],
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
    for (const demoTeam of demoTenant.teams) {
      const team = await prisma.team.upsert({
        where  : { tenantId_name: { tenantId: tenant.id, name: demoTeam.name } },
        create : { tenantId: tenant.id, name: demoTeam.name },
        update : {},
      });
      teamIds.set(demoTeam.name, team.id);

      // Running it again resets the limit, never what the team already used this month
      if (demoTeam.monthlyLimitCents !== null) {
        await prisma.teamBudget.upsert({
          where  : { teamId: team.id },
          create : { tenantId: tenant.id, teamId: team.id, monthlyLimitCents: demoTeam.monthlyLimitCents },
          update : { monthlyLimitCents: demoTeam.monthlyLimitCents },
        });
      }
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
