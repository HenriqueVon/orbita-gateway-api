import { inject, injectable } from 'tsyringe';
import { Unauthorized } from '@shared/errors/app-error';
import { IUserRepository } from '../repositories/iuser.repository';
import { USER_REPOSITORY } from '../repositories/user.tokens';
import { MeResponseDto } from '../dtos';

@injectable()
export class GetMeIdentityUseCase {
  constructor(
    @inject(USER_REPOSITORY)
    private readonly userRepository: IUserRepository,
  ) {}

  async execute(userId: string): Promise<MeResponseDto> {
    const user = await this.userRepository.findProfileById(userId);
    if (!user) {
      // Deleted between the authentication and this read
      throw new Unauthorized('Invalid token', 'AUTH_TOKEN_INVALID');
    }

    return {
      id     : user.id,
      name   : user.name,
      email  : user.email,
      role   : user.role,
      tenant : user.tenant,
      teams  : user.teams,
    };
  }
}
