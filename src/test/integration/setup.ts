import { testDatabaseUrl } from './test-database';

// Runs in every worker before the specs import the application: src/config/env.ts must read the test
// database, and a wrong database name stops the run here
process.env.DATABASE_URL = testDatabaseUrl();

// Enough connections for the concurrency specs to really race for the same rows (the default is 2)
process.env.DB_POOL_MAX = '10';

// A short adapter timeout, so the spec of a model that does not answer runs in a fraction of a second
process.env.ADAPTER_TIMEOUT_MS = '300';
