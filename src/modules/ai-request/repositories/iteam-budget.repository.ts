import type { Transaction } from '@shared/database/transaction';

export type BudgetReservation = {
  limitCents : number;
  // What the team used in the month, this reservation included
  usedCents  : number;
};

export type TeamBudgetOverview = {
  teamId            : string;
  teamName          : string;
  // Null when the team has no budget
  monthlyLimitCents : number | null;
  usedCents         : number;
};

export interface ITeamBudgetRepository {
  // The teams of the user, with the limit and what each used in the month. Only the teams the user belongs to.
  findForUser(userId: string, tenantId: string, periodStart: Date): Promise<TeamBudgetOverview[]>;
  // The monthly limit of the team, or null when it has no budget
  findLimit(teamId: string, tx?: Transaction): Promise<number | null>;
  // Adds the cost to the usage of the month only if the total stays within the limit, in one atomic step.
  // Null when it would pass the limit: nothing changes then. Given a transaction, the reservation is part of
  // it: it stands or falls with the rest of the work, and the row stays locked until the transaction ends.
  reserve(teamId: string, periodStart: Date, costCents: number, tx?: Transaction): Promise<BudgetReservation | null>;
  // Gives back a reservation whose request did not happen
  release(teamId: string, periodStart: Date, costCents: number, tx?: Transaction): Promise<void>;
}
