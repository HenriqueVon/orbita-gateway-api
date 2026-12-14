import { inject, injectable } from 'tsyringe';
import { Unauthorized } from '@shared/errors/app-error';
import { logger } from '@shared/logging/logger';
import { SessionService } from '../services/session.service';
import { RefreshTokenDto } from '../dtos';

@injectable()
export class LogoutAllIdentityUseCase {
  constructor(
    @inject(SessionService)
    private readonly sessionService: SessionService,
  ) {}

  // Ends every session of the user of the refresh token, the current one included. Only the current token of
  // an active session can do it: any other token is refused, so the user learns that nothing was ended.
  async execute(input: RefreshTokenDto): Promise<void> {
    const check = await this.sessionService.checkRefreshToken(input.refreshToken);

    if (check.outcome !== 'valid') {
      throw new Unauthorized('Invalid token', 'AUTH_TOKEN_INVALID');
    }

    const revokedSessions = await this.sessionService.revokeAllOfUser(check.session.userId);

    logger.info('logout_all', { userId: check.session.userId, revokedSessions });
  }
}
