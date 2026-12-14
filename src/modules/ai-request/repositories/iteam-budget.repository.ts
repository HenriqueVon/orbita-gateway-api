import type { Transaction } from '@shared/database/transaction';

export type BudgetReservation = {
  limitCents : number;
  // What the team used in the month, this reservation included
  usedCents  : number;
};

export interface ITeamBudgetRepository {
  // The monthly limit of the team, or null when it has no budget
  findLimit(teamId: string, tx?: Transaction): Promise<number | null>;
  // Adds the cost to the usage of the month only if the total stays within the limit, in one atomic step.
  // Null when it would pass the limit: nothing changes then. Given a transaction, the reservation is part of
  // it: it stands or falls with the rest of the work, and the row stays locked until the transaction ends.
  reserve(teamId: string, periodStart: Date, costCents: number, tx?: Transaction): Promise<BudgetReservation | null>;
  // Gives back a reservation whose request did not happen
  release(teamId: string, periodStart: Date, costCents: number, tx?: Transaction): Promise<void>;
}
