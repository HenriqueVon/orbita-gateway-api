import { inject, injectable } from 'tsyringe';
import { env } from '@config/env';
import { Unauthorized } from '@shared/errors/app-error';
import { IUserRepository } from '../repositories/iuser.repository';
import { USER_REPOSITORY } from '../repositories/user.tokens';
import { JwtService } from '../services/jwt.service';
import { SessionService } from '../services/session.service';
import { RefreshTokenDto, TokenResponseDto } from '../dtos';

@injectable()
export class RefreshTokenIdentityUseCase {
  constructor(
    @inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    @inject(JwtService)
    private readonly jwtService: JwtService,
    @inject(SessionService)
    private readonly sessionService: SessionService,
  ) {}

  // Answers a new access token and a new refresh token; the one received stops working
  async execute(input: RefreshTokenDto): Promise<TokenResponseDto> {
    const check = await this.sessionService.checkRefreshToken(input.refreshToken);

    if (check.outcome === 'invalid') {
      throw new Unauthorized('Invalid token', 'AUTH_TOKEN_INVALID');
    }

    if (check.outcome === 'revoked' || check.outcome === 'reused') {
      throw new Unauthorized('Session revoked', 'AUTH_SESSION_REVOKED');
    }

    const { session } = check;

    const user = await this.userRepository.findById(session.userId);
    if (!user) {
      throw new Unauthorized('Invalid token', 'AUTH_TOKEN_INVALID');
    }

    const refreshToken = await this.sessionService.rotate(session);
    if (!refreshToken) {
      // Another request used the same token first: rotate revoked the session
      throw new Unauthorized('Session revoked', 'AUTH_SESSION_REVOKED');
    }

    const accessToken = await this.jwtService.sign({ sub: user.id, sessionId: session.id });

    return {
      accessToken,
      tokenType : 'Bearer',
      expiresIn : env.auth.accessTokenTtlSeconds,
      refreshToken,
    };
  }
}
