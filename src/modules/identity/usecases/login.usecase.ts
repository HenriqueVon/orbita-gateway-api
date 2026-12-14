import { inject, injectable } from 'tsyringe';
import { env } from '@config/env';
import { TooManyRequestsError, Unauthorized } from '@shared/errors/app-error';
import { logger } from '@shared/logging/logger';
import { IUserRepository } from '../repositories/iuser.repository';
import { USER_REPOSITORY } from '../repositories/user.tokens';
import { PasswordHasherService } from '../services/password-hasher.service';
import { JwtService } from '../services/jwt.service';
import { SessionService } from '../services/session.service';
import { RateLimitService } from '../services/rate-limit.service';
import { LoginDto, TokenResponseDto } from '../dtos';

// Failed logins allowed per email in each window
export const LOGIN_FAILURE_LIMIT = 5;
export const LOGIN_FAILURE_WINDOW_SECONDS = 15 * 60;

@injectable()
export class LoginIdentityUseCase {
  constructor(
    @inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
    @inject(PasswordHasherService)
    private readonly passwordHasherService: PasswordHasherService,
    @inject(JwtService)
    private readonly jwtService: JwtService,
    @inject(SessionService)
    private readonly sessionService: SessionService,
    @inject(RateLimitService)
    private readonly rateLimitService: RateLimitService,
  ) {}

  async execute(input: LoginDto): Promise<TokenResponseDto> {
    const email = input.email.trim().toLowerCase();

    // Checked before any lookup or password verification, so a limited attempt costs no Argon2id. Unknown
    // emails are counted the same way, so the limit reveals nothing about the account.
    const rateLimitKey = `login-failures:${email}`;
    const retryAfter = await this.rateLimitService.getRetryAfter(rateLimitKey, LOGIN_FAILURE_LIMIT, LOGIN_FAILURE_WINDOW_SECONDS);
    if (retryAfter !== null) {
      // Never log the email
      logger.warn('login_rate_limited', { retryAfter });

      throw new TooManyRequestsError(retryAfter, 'Too many failed login attempts. Try again later.');
    }

    const user = await this.userRepository.findByEmail(email);

    // Always one password verification, so an unknown email takes as long as a wrong password
    const passwordMatches = user
      ? await this.passwordHasherService.verify(user.passwordHash, input.password)
      : await this.passwordHasherService.verifyDummy(input.password);

    if (!user || !passwordMatches) {
      await this.rateLimitService.hit(rateLimitKey, LOGIN_FAILURE_WINDOW_SECONDS);

      // Internal diagnostics only; the response stays generic. Never log the email or the password.
      logger.warn('login_failed', { reason: user ? 'wrong_password' : 'unknown_email', userId: user?.id });

      throw new Unauthorized('Invalid credentials', 'AUTH_INVALID_CREDENTIALS');
    }

    const { session, refreshToken } = await this.sessionService.create(user.id);
    const accessToken = await this.jwtService.sign({ sub: user.id, sessionId: session.id });

    logger.info('login_succeeded', { userId: user.id, sessionId: session.id });

    return {
      accessToken,
      tokenType : 'Bearer',
      expiresIn : env.auth.accessTokenTtlSeconds,
      refreshToken,
    };
  }
}
