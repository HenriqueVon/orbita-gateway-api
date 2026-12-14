import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { ListAuditLogsUseCase } from './usecases';

@injectable()
export class AuditController {
  constructor(
    @inject(ListAuditLogsUseCase)
    private readonly listAuditLogsUseCase: ListAuditLogsUseCase
  ) {}

  async list(req: Request, res: Response) {
    const page = await this.listAuditLogsUseCase.execute(req.auth!, req.query as any);
    return res.status(200).json(page);
  }
}
