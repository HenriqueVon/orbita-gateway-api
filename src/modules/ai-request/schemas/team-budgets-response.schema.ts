import { z } from 'zod';

export const teamBudgetSchema = z.object({
  teamId         : z.string(),
  teamName       : z.string(),
  // Null when the team has no budget: its requests are refused
  limitCents     : z.number().int().nullable(),
  usedCents      : z.number().int(),
  remainingCents : z.number().int().nullable(),
  warning        : z.boolean(),
}).openapi('TeamBudget');

export const teamBudgetsResponseSchema = z.object({
  items: z.array(teamBudgetSchema),
}).openapi('TeamBudgetList');
