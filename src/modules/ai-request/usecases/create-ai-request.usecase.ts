import { inject, injectable } from 'tsyringe';
import { NotFoundError } from '@shared/errors/app-error';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';
import { ITeamAccessRepository } from '../repositories/iteam-access.repository';
import { TEAM_ACCESS_REPOSITORY } from '../repositories/team-access.tokens';
import { ModelRouterService } from '../services/model-router.service';
import { ModelAdapterService } from '../services/model-adapter.service';
import { AiRequestResponseDto, CreateAiRequestDto } from '../dtos';

@injectable()
export class CreateAiRequestUseCase {
  constructor(
    @inject(TEAM_ACCESS_REPOSITORY)
    private readonly teamAccessRepository: ITeamAccessRepository,
    @inject(ModelRouterService)
    private readonly modelRouter: ModelRouterService,
    @inject(ModelAdapterService)
    private readonly modelAdapters: ModelAdapterService,
  ) {}

  async execute(user: AuthenticatedUser, dto: CreateAiRequestDto): Promise<AiRequestResponseDto> {
    // The same answer for a team that does not exist, one of another tenant and one the user is not in:
    // the caller cannot learn which teams exist
    const isMember = await this.teamAccessRepository.isMember(user.userId, dto.teamId, user.tenantId);
    if (!isMember) {
      throw new NotFoundError('Team not found');
    }

    const { model, complexity, reason } = this.modelRouter.route(dto.taskType, dto.input);
    const { output, costCents } = await this.modelAdapters.get(model).complete({
      taskType    : dto.taskType,
      inputLength : dto.input.length,
    });

    return { teamId: dto.teamId, taskType: dto.taskType, model, complexity, reason, costCents, output };
  }
}
