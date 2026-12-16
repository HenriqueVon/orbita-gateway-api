// Runs the evals and writes the report: `npm run evals`. It reads no database and spends no budget: the router and the
// simulated adapters are called in this process. The variables below only satisfy the validation of src/config/env.ts
// (nothing connects to them), so the command does not need a .env.
import 'reflect-metadata';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ModelId } from '@modules/ai-request/models';

process.env.DATABASE_URL ??= 'postgresql://evals:evals@localhost:5432/evals';
process.env.API_KEY ??= 'evals-api-key-not-used-0123456789';
process.env.JWT_SECRET ??= 'evals-jwt-secret-not-used-0123456789-abcdef';

async function main() {
  // Loaded after the defaults above: an import is hoisted, and env.ts validates the variables when it loads
  const { env } = await import('@config/env');
  const { ModelRouterService } = await import('@modules/ai-request/services/model-router.service');
  const { ModelAdapterService } = await import('@modules/ai-request/services/model-adapter.service');
  const { PiiMaskingService } = await import('@modules/ai-request/services/pii-masking.service');
  const { loadQualityDataset, loadRoutingDataset } = await import('./dataset');
  const { runRoutingEval } = await import('./routing.eval');
  const { gradeAnsweredCase, gradePrivacyCase, runQualityEval } = await import('./quality.eval');
  const { renderReport } = await import('./report');
  const { logger } = await import('@shared/logging/logger');

  const routingDataset = loadRoutingDataset(resolve('src/evals/datasets/routing.json'));
  const qualityDataset = loadQualityDataset(resolve('src/evals/datasets/quality.json'));

  const router = new ModelRouterService();
  const adapters = new ModelAdapterService();
  const masking = new PiiMaskingService();
  const routing = runRoutingEval(routingDataset.cases, router, adapters);

  // Each quality case goes the way of a request in the Gateway: the router decides on the text as sent, and the
  // adapter of the chosen model receives the masked text. The answer graded is the one that adapter returns.
  const answers = new Map<string, { model: ModelId, input: string, answer: string }>();
  for (const qualityCase of qualityDataset.cases) {
    if (qualityCase.blockedBy) {
      continue;
    }
    const { model } = router.route(qualityCase.taskType, qualityCase.input);
    const input = masking.mask(qualityCase.input).text;
    const answer = await adapters.get(model).complete({ taskType: qualityCase.taskType, input });
    answers.set(qualityCase.id, { model, input, answer });
  }

  const quality = runQualityEval(qualityDataset.cases, (qualityCase) => {
    const answered = answers.get(qualityCase.id);
    if (!answered) return null;
    if (qualityCase.flow === 'privacy') {
      return gradePrivacyCase(qualityCase, answered.input, answered.answer);
    }
    return gradeAnsweredCase(qualityCase, answered.model, answered.answer);
  });

  const date = new Date().toISOString().slice(0, 10);
  const report = renderReport({
    date,
    threshold      : env.routing.complexityThreshold,
    routingVersion : routingDataset.version,
    qualityVersion : qualityDataset.version,
    routing,
    quality,
  });

  const directory = resolve('evals/results');
  mkdirSync(directory, { recursive: true });
  // A report of the same day is evidence of that run: a new run of the day gets the next number instead of replacing it
  let file = resolve(directory, `${date}-evals.md`);
  for (let run = 2; existsSync(file); run++) {
    file = resolve(directory, `${date}-evals-${run}.md`);
  }
  writeFileSync(file, report, 'utf-8');

  const { summary } = routing;
  logger.info('evals_done', {
    routingAgreed : summary.agreed,
    routingTotal  : summary.total,
    qualityGraded : quality.filter((item) => item.status === 'graded').length,
    qualityTotal  : quality.length,
    report        : file,
  });
}

main().catch(async (error) => {
  const { logger, errorFields } = await import('@shared/logging/logger');
  logger.error('evals_failed', errorFields(error));
  process.exitCode = 1;
});
