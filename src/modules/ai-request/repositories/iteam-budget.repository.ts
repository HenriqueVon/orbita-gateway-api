export type BudgetReservation = {
  limitCents : number;
  // What the team used in the month, this reservation included
  usedCents  : number;
};

export interface ITeamBudgetRepository {
  // The monthly limit of the team, or null when it has no budget
  findLimit(teamId: string): Promise<number | null>;
  // Adds the cost to the usage of the month only if the total stays within the limit, in one atomic step.
  // Null when it would pass the limit: nothing changes then.
  reserve(teamId: string, periodStart: Date, costCents: number): Promise<BudgetReservation | null>;
  // Gives back a reservation whose request did not happen
  release(teamId: string, periodStart: Date, costCents: number): Promise<void>;
}
