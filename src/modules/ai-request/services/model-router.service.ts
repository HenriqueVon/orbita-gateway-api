import { injectable } from 'tsyringe';
import { env } from '@config/env';
import { ModelId, TASK_BASE_COMPLEXITY, TaskType } from '../models';

const CHARS_PER_COMPLEXITY_POINT = 1000;
const MAX_SIZE_COMPLEXITY = 3;

export type RoutingDecision = {
  model      : ModelId;
  complexity : number;
  reason     : string;
};

// Decides, for each request, which model answers it: the cheap one for simple work and the advanced one for
// demanding work. The decision uses only the task type and the size of the input, never its content.
@injectable()
export class ModelRouterService {
  route(taskType: TaskType, input: string): RoutingDecision {
    const sizeComplexity = Math.min(Math.floor(input.length / CHARS_PER_COMPLEXITY_POINT), MAX_SIZE_COMPLEXITY);
    const complexity = TASK_BASE_COMPLEXITY[taskType] + sizeComplexity;
    const threshold = env.routing.complexityThreshold;

    if (complexity >= threshold) {
      return { model: 'orbita-pro', complexity, reason: `complexidade ${complexity} >= ${threshold}: modelo avançado` };
    }

    return { model: 'orbita-lite', complexity, reason: `complexidade ${complexity} < ${threshold}: modelo econômico` };
  }
}
