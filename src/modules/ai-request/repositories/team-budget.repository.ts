import { randomUUID } from 'node:crypto';
import { injectable } from 'tsyringe';
import { prisma } from '@services/database/prisma/prisma.client';
import { asClient, type Transaction } from '@shared/database/transaction';
import { BudgetReservation, ITeamBudgetRepository, TeamBudgetOverview } from './iteam-budget.repository';

// The month as a calendar date, so the database never converts it with its own time zone
const toDate = (periodStart: Date) => periodStart.toISOString().slice(0, 10);

@injectable()
export class TeamBudgetRepository implements ITeamBudgetRepository {
  async findForUser(userId: string, tenantId: string, periodStart: Date): Promise<TeamBudgetOverview[]> {
    const memberships = await prisma.teamMember.findMany({
      where  : { userId, tenantId },
      select : { team: { select: { id: true, name: true, budget: { select: { monthlyLimitCents: true } } } } },
    });
    const teamIds = memberships.map((membership) => membership.team.id);
    const usages = await prisma.teamBudgetUsage.findMany({
      where  : { teamId: { in: teamIds }, periodStart },
      select : { teamId: true, usedCents: true },
    });
    const usedByTeam = new Map(usages.map((usage) => [usage.teamId, usage.usedCents]));

    return memberships
      .map(({ team }) => ({
        teamId            : team.id,
        teamName          : team.name,
        monthlyLimitCents : team.budget?.monthlyLimitCents ?? null,
        usedCents         : usedByTeam.get(team.id) ?? 0,
      }))
      .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.teamId.localeCompare(b.teamId));
  }

  async findLimit(teamId: string, tx?: Transaction): Promise<number | null> {
    const budget = await asClient(tx).teamBudget.findUnique({
      where  : { teamId },
      select : { monthlyLimitCents: true },
    });

    return budget?.monthlyLimitCents ?? null;
  }

  // Why one conditional UPDATE is enough under concurrency: docs/adr/0008-budget-reservation-with-a-conditional-update.md
  async reserve(teamId: string, periodStart: Date, costCents: number, tx?: Transaction): Promise<BudgetReservation | null> {
    const client = asClient(tx);
    const period = toDate(periodStart);

    // The first request of the month creates the row. Concurrent first requests meet the unique index and do
    // nothing, so every one of them goes on to the UPDATE below with the row in place.
    await client.$executeRaw`
      INSERT INTO team_budget_usages (id, team_id, period_start, used_cents, updated_at)
      VALUES (${randomUUID()}, ${teamId}, ${period}::date, 0, now())
      ON CONFLICT (team_id, period_start) DO NOTHING
    `;

    // The check and the write are one statement: the UPDATE locks the row, a concurrent UPDATE waits for it and
    // then evaluates the WHERE again against the new value, so two requests never spend the same balance.
    const rows = await client.$queryRaw<{ used_cents: number, monthly_limit_cents: number }[]>`
      UPDATE team_budget_usages AS usage
      SET used_cents = usage.used_cents + ${costCents}::int, updated_at = now()
      FROM team_budgets AS budget
      WHERE budget.team_id = usage.team_id
        AND usage.team_id = ${teamId}
        AND usage.period_start = ${period}::date
        AND usage.used_cents + ${costCents}::int <= budget.monthly_limit_cents
      RETURNING usage.used_cents, budget.monthly_limit_cents
    `;

    if (rows.length === 0) return null;

    return { usedCents: rows[0].used_cents, limitCents: rows[0].monthly_limit_cents };
  }

  async release(teamId: string, periodStart: Date, costCents: number, tx?: Transaction): Promise<void> {
    await asClient(tx).$executeRaw`
      UPDATE team_budget_usages
      SET used_cents = used_cents - ${costCents}::int, updated_at = now()
      WHERE team_id = ${teamId}
        AND period_start = ${toDate(periodStart)}::date
        AND used_cents >= ${costCents}::int
    `;
  }
}
