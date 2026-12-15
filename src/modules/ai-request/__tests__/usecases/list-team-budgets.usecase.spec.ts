import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ListTeamBudgetsUseCase } from '../../usecases/list-team-budgets.usecase';
import type { ITeamBudgetRepository } from '../../repositories/iteam-budget.repository';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';

const user: AuthenticatedUser = { userId: 'user-1', tenantId: 'tenant-1', role: 'MEMBER', sessionId: 'session-1' };

describe('ListTeamBudgetsUseCase', () => {
  let repository: ITeamBudgetRepository;
  let sut: ListTeamBudgetsUseCase;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
    repository = { findForUser: vi.fn() } as unknown as ITeamBudgetRepository;
    sut = new ListTeamBudgetsUseCase(repository);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should read the teams of the user for the current UTC month', async () => {
    (repository.findForUser as any).mockResolvedValue([]);

    expect(await sut.execute(user)).toEqual({ items: [] });
    expect(repository.findForUser).toHaveBeenCalledWith('user-1', 'tenant-1', new Date('2026-12-01T00:00:00Z'));
  });

  it.each([
    [0, 500, false],
    [399, 101, false],
    [400, 100, true],
    [500, 0, true],
  ])('should say %i used of 500 leaves %i, and warns: %s', async (usedCents, remainingCents, warning) => {
    (repository.findForUser as any).mockResolvedValue([{ teamId: 't-1', teamName: 'Sales', monthlyLimitCents: 500, usedCents }]);

    const { items } = await sut.execute(user);

    expect(items).toEqual([{ teamId: 't-1', teamName: 'Sales', limitCents: 500, usedCents, remainingCents, warning }]);
  });

  it('should answer a team without a budget with a null limit and remainder, and no warning', async () => {
    (repository.findForUser as any).mockResolvedValue([{ teamId: 't-2', teamName: 'Legal', monthlyLimitCents: null, usedCents: 0 }]);

    expect((await sut.execute(user)).items).toEqual([
      { teamId: 't-2', teamName: 'Legal', limitCents: null, usedCents: 0, remainingCents: null, warning: false },
    ]);
  });
});
