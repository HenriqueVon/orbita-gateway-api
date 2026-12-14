// Register one repository per module (import { container } from 'tsyringe'):
//   container.registerSingleton<I<Module>Repository>(<MODULE>_REPOSITORY, <Module>Repository);
// Controllers and use cases are not registered: tsyringe resolves them by class.
import { container } from 'tsyringe';
import { IUserRepository } from '@modules/identity/repositories/iuser.repository';
import { UserRepository } from '@modules/identity/repositories/user.repository';
import { USER_REPOSITORY } from '@modules/identity/repositories/user.tokens';
import { ISessionRepository } from '@modules/identity/repositories/isession.repository';
import { SessionRepository } from '@modules/identity/repositories/session.repository';
import { SESSION_REPOSITORY } from '@modules/identity/repositories/session.tokens';
import { IRateLimitRepository } from '@modules/identity/repositories/irate-limit.repository';
import { RateLimitRepository } from '@modules/identity/repositories/rate-limit.repository';
import { RATE_LIMIT_REPOSITORY } from '@modules/identity/repositories/rate-limit.tokens';

import { ITeamAccessRepository } from '@modules/ai-request/repositories/iteam-access.repository';
import { TeamAccessRepository } from '@modules/ai-request/repositories/team-access.repository';
import { TEAM_ACCESS_REPOSITORY } from '@modules/ai-request/repositories/team-access.tokens';
import { ITeamBudgetRepository } from '@modules/ai-request/repositories/iteam-budget.repository';
import { TeamBudgetRepository } from '@modules/ai-request/repositories/team-budget.repository';
import { TEAM_BUDGET_REPOSITORY } from '@modules/ai-request/repositories/team-budget.tokens';
import { IAuditLogRepository } from '@modules/audit/repositories/iaudit-log.repository';
import { AuditLogRepository } from '@modules/audit/repositories/audit-log.repository';
import { AUDIT_LOG_REPOSITORY } from '@modules/audit/repositories/audit-log.tokens';
import { ITransactionRunner, TRANSACTION_RUNNER } from '@shared/database/transaction';
import { PrismaTransactionRunner } from '@shared/database/prisma-transaction-runner';

container.registerSingleton<IUserRepository>(USER_REPOSITORY, UserRepository);
container.registerSingleton<ISessionRepository>(SESSION_REPOSITORY, SessionRepository);
container.registerSingleton<IRateLimitRepository>(RATE_LIMIT_REPOSITORY, RateLimitRepository);
container.registerSingleton<ITeamAccessRepository>(TEAM_ACCESS_REPOSITORY, TeamAccessRepository);
container.registerSingleton<ITeamBudgetRepository>(TEAM_BUDGET_REPOSITORY, TeamBudgetRepository);
container.registerSingleton<IAuditLogRepository>(AUDIT_LOG_REPOSITORY, AuditLogRepository);
container.registerSingleton<ITransactionRunner>(TRANSACTION_RUNNER, PrismaTransactionRunner);
