import { inject, injectable } from 'tsyringe';
import { logger } from '@shared/logging/logger';
import { SessionService } from '../services/session.service';
import { RefreshTokenDto } from '../dtos';

@injectable()
export class LogoutIdentityUseCase {
  constructor(
    @inject(SessionService)
    private readonly sessionService: SessionService,
  ) {}

  // Ends the whole session of the refresh token, also when the token was already replaced (the reuse check
  // revokes it), so a refresh answered an instant before cannot leave a working token behind. Always
  // succeeds: the caller cannot learn whether the token or the session existed.
  async execute(input: RefreshTokenDto): Promise<void> {
    const check = await this.sessionService.checkRefreshToken(input.refreshToken);

    if (check.outcome === 'valid') {
      await this.sessionService.revoke(check.session);
    }

    logger.info('logout', {
      // 'logged_out', or why nothing was revoked here: an 'invalid' token, a session already 'revoked', or a
      // 'reused' token, whose session the check revoked
      outcome   : check.outcome === 'valid' ? 'logged_out' : check.outcome,
      sessionId : check.outcome === 'valid' || check.outcome === 'reused' ? check.session.id : undefined,
    });
  }
}
