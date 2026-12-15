import { z } from 'zod';
import { teamBudgetsResponseSchema } from '../schemas/team-budgets-response.schema';

export type TeamBudgetsResponseDto = z.infer<typeof teamBudgetsResponseSchema>;
