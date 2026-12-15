import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { CreateAiRequestUseCase, ListTeamBudgetsUseCase } from './usecases';

@injectable()
export class AiRequestController {
  constructor(
    @inject(CreateAiRequestUseCase)
    private readonly createAiRequestUseCase: CreateAiRequestUseCase,
    @inject(ListTeamBudgetsUseCase)
    private readonly listTeamBudgetsUseCase: ListTeamBudgetsUseCase
  ) {}

  async create(req: Request, res: Response) {
    const result = await this.createAiRequestUseCase.execute(req.auth!, req.body);
    return res.status(200).json(result);
  }

  async listBudgets(req: Request, res: Response) {
    const result = await this.listTeamBudgetsUseCase.execute(req.auth!);
    return res.status(200).json(result);
  }
}
