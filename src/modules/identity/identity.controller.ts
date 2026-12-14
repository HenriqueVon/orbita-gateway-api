import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import {
  LoginIdentityUseCase,
  RefreshTokenIdentityUseCase,
  LogoutIdentityUseCase,
  LogoutAllIdentityUseCase,
  GetMeIdentityUseCase
} from './usecases';

@injectable()
export class IdentityController {
  constructor(
    @inject(LoginIdentityUseCase)
    private readonly loginIdentityUseCase: LoginIdentityUseCase,
    @inject(RefreshTokenIdentityUseCase)
    private readonly refreshTokenIdentityUseCase: RefreshTokenIdentityUseCase,
    @inject(LogoutIdentityUseCase)
    private readonly logoutIdentityUseCase: LogoutIdentityUseCase,
    @inject(LogoutAllIdentityUseCase)
    private readonly logoutAllIdentityUseCase: LogoutAllIdentityUseCase,
    @inject(GetMeIdentityUseCase)
    private readonly getMeIdentityUseCase: GetMeIdentityUseCase
  ) {}

  async login(req: Request, res: Response) {
    const tokens = await this.loginIdentityUseCase.execute(req.body);
    return res.status(200).json(tokens);
  }

  async refresh(req: Request, res: Response) {
    const tokens = await this.refreshTokenIdentityUseCase.execute(req.body);
    return res.status(200).json(tokens);
  }

  async logout(req: Request, res: Response) {
    await this.logoutIdentityUseCase.execute(req.body);
    return res.status(204).send();
  }

  async logoutAll(req: Request, res: Response) {
    await this.logoutAllIdentityUseCase.execute(req.body);
    return res.status(204).send();
  }

  async me(req: Request, res: Response) {
    const me = await this.getMeIdentityUseCase.execute(req.auth!.userId);
    return res.status(200).json(me);
  }
}
