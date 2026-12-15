// Runs the evals and writes the report: `npm run evals`. It reads no database and spends no budget: the router and the
// simulated adapters are called in this process. The variables below only satisfy the validation of src/config/env.ts
// (nothing connects to them), so the command does not need a .env.
import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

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
  const { gradePrivacyCase, runQualityEval } = await import('./quality.eval');
  const { renderReport } = await import('./report');
  const { logger } = await import('@shared/logging/logger');

  const routingDataset = loadRoutingDataset(resolve('src/evals/datasets/routing.json'));
  const qualityDataset = loadQualityDataset(resolve('src/evals/datasets/quality.json'));

  const routing = runRoutingEval(routingDataset.cases, new ModelRouterService(), new ModelAdapterService());
  const masking = new PiiMaskingService();
  const quality = runQualityEval(qualityDataset.cases, (qualityCase) => gradePrivacyCase(qualityCase, (text) => masking.mask(text).text));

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
  const file = resolve(directory, `${date}-evals.md`);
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
