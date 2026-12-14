import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { CreateAiRequestUseCase } from './usecases';

@injectable()
export class AiRequestController {
  constructor(
    @inject(CreateAiRequestUseCase)
    private readonly createAiRequestUseCase: CreateAiRequestUseCase
  ) {}

  async create(req: Request, res: Response) {
    const result = await this.createAiRequestUseCase.execute(req.auth!, req.body);
    return res.status(200).json(result);
  }
}
