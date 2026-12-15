// Creates the demo data in the database of DATABASE_URL: `npm run seed`. The password of every demo user is
// read from SEED_PASSWORD and never printed. It refuses to run with NODE_ENV=production.
import 'reflect-metadata';
import { env } from '@config/env';
import { prisma } from '@services/database/prisma/prisma.client';
import { logger, errorFields } from '@shared/logging/logger';
import { seedDemo } from './seed-demo';

async function main() {
  if (env.nodeEnv === 'production') {
    throw new Error('The demo seed does not run with NODE_ENV=production');
  }

  const password = process.env.SEED_PASSWORD;
  if (!password) {
    throw new Error('Set SEED_PASSWORD in .env: the password of every demo user');
  }

  const emails = await seedDemo(prisma, password);

  logger.info('demo_seed_done', { users: emails });
}

main()
  .catch((error) => {
    logger.error('demo_seed_failed', errorFields(error));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
