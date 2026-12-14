import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CreateAiRequestUseCase } from '../../usecases/create-ai-request.usecase';
import { ModelRouterService } from '../../services/model-router.service';
import { ModelAdapterService } from '../../services/model-adapter.service';
import type { ITeamAccessRepository } from '../../repositories/iteam-access.repository';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';

const user: AuthenticatedUser = { userId: 'user-1', tenantId: 'tenant-1', role: 'MEMBER', sessionId: 'session-1' };

describe('CreateAiRequestUseCase', () => {
  let teamAccess: ITeamAccessRepository;
  let sut: CreateAiRequestUseCase;

  beforeEach(() => {
    teamAccess = { isMember: vi.fn() } as unknown as ITeamAccessRepository;
    sut = new CreateAiRequestUseCase(teamAccess, new ModelRouterService(), new ModelAdapterService());
  });

  it('should route the request and answer the model, the reason and the cost', async () => {
    (teamAccess.isMember as any).mockResolvedValue(true);

    const result = await sut.execute(user, { teamId: 'team-1', taskType: 'review-code', input: 'a'.repeat(1500) });

    expect(teamAccess.isMember).toHaveBeenCalledWith('user-1', 'team-1', 'tenant-1');
    expect(result).toEqual({
      teamId     : 'team-1',
      taskType   : 'review-code',
      model      : 'orbita-pro',
      complexity : 4,
      reason     : 'complexity 4 >= 3: advanced model',
      costCents  : 20,
      output     : '[orbita-pro] Simulated answer for a review-code task over 1500 characters.',
    });
  });

  it('should answer 404 for a team the user is not in, before routing anything', async () => {
    (teamAccess.isMember as any).mockResolvedValue(false);

    await expect(sut.execute(user, { teamId: 'team-2', taskType: 'classify', input: 'x' }))
      .rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });
});
