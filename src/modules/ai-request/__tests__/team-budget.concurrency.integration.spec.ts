import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@services/database/prisma/prisma.client';
import { closeDatabase, resetDatabase } from '../../../test/integration/database';
import { TeamBudgetRepository } from '../repositories/team-budget.repository';

// Stress specs of the budget reservation: many reservations race for the same row of the same month, through
// a pool of 10 connections (src/test/integration/setup.ts), so PostgreSQL really runs them at the same time.
// The invariants hold for any interleaving: the usage never passes the limit, it equals the sum of the
// reservations that were accepted, and no reservation is refused while it would still fit.

const DECEMBER = new Date('2026-12-01T00:00:00Z');
const JANUARY = new Date('2027-01-01T00:00:00Z');

const repository = new TeamBudgetRepository();

async function createTeamWithBudget(name: string, monthlyLimitCents: number) {
  const tenant = await prisma.tenant.upsert({ where: { name: 'Tenant' }, create: { name: 'Tenant' }, update: {} });
  const team = await prisma.team.create({ data: { tenantId: tenant.id, name } });
  await prisma.teamBudget.create({ data: { tenantId: tenant.id, teamId: team.id, monthlyLimitCents } });
  return team.id;
}

async function usedCents(teamId: string, periodStart = DECEMBER) {
  const usage = await prisma.teamBudgetUsage.findUnique({ where: { teamId_periodStart: { teamId, periodStart } } });
  return usage?.usedCents ?? 0;
}

// A deterministic sequence of costs, so a failure can be reproduced
function costs(count: number, max: number, seed: number) {
  let state = seed;
  return Array.from({ length: count }, () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return 1 + (state % max);
  });
}

describe('TeamBudgetRepository under concurrency (PostgreSQL)', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it.each([
    // [cost, limit, concurrent reservations]
    [7, 1000, 400],
    [1, 100, 300],
    [33, 1000, 200],
    [10, 1000, 100],
    [1000, 1000, 50],
    [1001, 1000, 50],
  ])('should accept exactly floor(limit / cost) of the concurrent reservations of %i cents against %i', async (cost, limit, count) => {
    const teamId = await createTeamWithBudget('Team', limit);

    const results = await Promise.all(Array.from({ length: count }, () => repository.reserve(teamId, DECEMBER, cost)));

    const accepted = results.filter((result) => result !== null);
    const expected = Math.min(count, Math.floor(limit / cost));
    expect(accepted).toHaveLength(expected);
    expect(await usedCents(teamId)).toBe(expected * cost);
    // Each accepted reservation saw a different total, and none passed the limit
    const totals = accepted.map((result) => result!.usedCents).sort((a, b) => a - b);
    expect(totals).toEqual(Array.from({ length: expected }, (_, index) => (index + 1) * cost));
  });

  it.each([1, 2, 3, 4, 5])('should keep the invariants with concurrent reservations of mixed costs (seed %i)', async (seed) => {
    const limit = 2000;
    const teamId = await createTeamWithBudget('Team', limit);
    const requested = costs(300, 50, seed);

    const results = await Promise.all(requested.map((cost) => repository.reserve(teamId, DECEMBER, cost)));

    const used = await usedCents(teamId);
    const acceptedCosts = requested.filter((_, index) => results[index] !== null);
    const refusedCosts = requested.filter((_, index) => results[index] === null);
    expect(used).toBeLessThanOrEqual(limit);
    expect(used).toBe(acceptedCosts.reduce((sum, cost) => sum + cost, 0));
    // The usage only grows, so a refused reservation did not fit even in what was left at the end
    for (const cost of refusedCosts) {
      expect(cost).toBeGreaterThan(limit - used);
    }
  });

  it('should create the row of a new month once when its first reservations arrive together', async () => {
    const teamId = await createTeamWithBudget('Team', 10_000);

    const results = await Promise.all(Array.from({ length: 100 }, () => repository.reserve(teamId, JANUARY, 5)));

    expect(results.every((result) => result !== null)).toBe(true);
    expect(await prisma.teamBudgetUsage.count({ where: { teamId, periodStart: JANUARY } })).toBe(1);
    expect(await usedCents(teamId, JANUARY)).toBe(500);
  });

  it('should keep each month apart', async () => {
    const teamId = await createTeamWithBudget('Team', 100);

    await Promise.all([
      ...Array.from({ length: 30 }, () => repository.reserve(teamId, DECEMBER, 10)),
      ...Array.from({ length: 30 }, () => repository.reserve(teamId, JANUARY, 10)),
    ]);

    expect(await usedCents(teamId, DECEMBER)).toBe(100);
    expect(await usedCents(teamId, JANUARY)).toBe(100);
  });

  it('should keep the usage exact when releases race with reservations', async () => {
    const limit = 600;
    const teamId = await createTeamWithBudget('Team', limit);
    let released = 0;

    // Every third accepted reservation is released at once, as a request whose model timed out
    const results = await Promise.all(Array.from({ length: 200 }, async (_, index) => {
      const reservation = await repository.reserve(teamId, DECEMBER, 10);
      if (reservation && index % 3 === 0) {
        await repository.release(teamId, DECEMBER, 10);
        released += 1;
      }
      return reservation;
    }));

    const accepted = results.filter((result) => result !== null).length;
    const used = await usedCents(teamId);
    expect(used).toBe((accepted - released) * 10);
    expect(used).toBeLessThanOrEqual(limit);
    expect(results.every((result) => result === null || result.usedCents <= limit)).toBe(true);
  });

  it('should not let the reservations of one team touch the budget of another', async () => {
    const small = await createTeamWithBudget('Small', 50);
    const large = await createTeamWithBudget('Large', 5000);

    await Promise.all(Array.from({ length: 150 }, (_, index) => repository.reserve(index % 2 ? small : large, DECEMBER, 10)));

    expect(await usedCents(small)).toBe(50);
    expect(await usedCents(large)).toBe(750);
  });

  it('should never let a release take the usage below zero', async () => {
    const teamId = await createTeamWithBudget('Team', 100);
    await repository.reserve(teamId, DECEMBER, 10);

    await Promise.all(Array.from({ length: 20 }, () => repository.release(teamId, DECEMBER, 10)));

    expect(await usedCents(teamId)).toBe(0);
  });

  it('should refuse a reservation for a team without a budget', async () => {
    const tenant = await prisma.tenant.create({ data: { name: 'Tenant' } });
    const team = await prisma.team.create({ data: { tenantId: tenant.id, name: 'No budget' } });

    await expect(repository.reserve(team.id, DECEMBER, 10)).rejects.toThrow();
    expect(await prisma.teamBudgetUsage.count()).toBe(0);
  });

  it('should refuse a budget of zero and a negative usage in the database', async () => {
    const tenant = await prisma.tenant.create({ data: { name: 'Tenant' } });
    const team = await prisma.team.create({ data: { tenantId: tenant.id, name: 'Team' } });

    await expect(prisma.teamBudget.create({ data: { tenantId: tenant.id, teamId: team.id, monthlyLimitCents: 0 } })).rejects.toThrow();

    const teamId = await createTeamWithBudget('Other', 100);
    await expect(prisma.teamBudgetUsage.create({ data: { teamId, periodStart: DECEMBER, usedCents: -1 } })).rejects.toThrow();
  });
});
