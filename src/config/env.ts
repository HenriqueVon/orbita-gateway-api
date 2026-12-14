import 'dotenv/config';
import { z } from 'zod';

// Every variable the application reads, validated once at load time. A missing or invalid value stops the
// start with one message that lists all the problems (never the values, which can be secrets).
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production'], { error: 'must be development, test or production' }).default('development'),

  PORT: z.coerce.number({ error: 'must be a number' }).int().min(1).max(65535).default(3000),

  DATABASE_URL: z.string({ error: 'is required' }).min(1, 'is required'),

  // Connections that the pool of one Lambda container may open. A container handles one request at a time,
  // so a small number is enough; many containers running together multiply it. See docs/SERVERLESS.md.
  DB_POOL_MAX: z.coerce.number({ error: 'must be a number' }).int().min(1).max(20).default(2),

  API_KEY: z.string({ error: 'is required' }).min(16, 'must have at least 16 characters'),

  // Signs the access tokens (HS256). A long random value, at least 32 characters.
  JWT_SECRET: z.string({ error: 'is required' }).min(32, 'must have at least 32 characters'),

  // Lifetime of an access token, in seconds (default 15 minutes)
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number({ error: 'must be a number' }).int().min(60).max(3600).default(900),

  // Lifetime of a session, in seconds (default 7 days). A refresh never extends it.
  // Complexity from which a request goes to the advanced model (see ModelRouterService)
  ROUTING_COMPLEXITY_THRESHOLD: z.coerce.number({ error: 'must be a number' }).int().min(1).max(10).default(3),

  // How long a model adapter may take before the request fails and its budget reservation is released
  ADAPTER_TIMEOUT_MS: z.coerce.number({ error: 'must be a number' }).int().min(50).max(60000).default(10000),

  SESSION_TTL_SECONDS: z.coerce.number({ error: 'must be a number' }).int().min(3600).max(2592000).default(604800),

  DOCS_ENABLED: z.enum(['true', 'false'], { error: 'must be true or false' }).default('false').transform((value) => value === 'true'),
});

// An empty value counts as not set, so `PORT=` in a .env file falls back to the default
export function parseEnv(source: NodeJS.ProcessEnv) {
  const present = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== '')
  );

  const result = envSchema.safeParse(present);

  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
  }

  const values = result.data;

  return {
    nodeEnv     : values.NODE_ENV,
    app         : { port: values.PORT },
    databaseUrl : values.DATABASE_URL,
    dbPoolMax   : values.DB_POOL_MAX,
    apiKey      : values.API_KEY,
    docsEnabled : values.DOCS_ENABLED,
    auth        : {
      jwtSecret             : values.JWT_SECRET,
      accessTokenTtlSeconds : values.ACCESS_TOKEN_TTL_SECONDS,
      sessionTtlSeconds     : values.SESSION_TTL_SECONDS,
    },
    routing: {
      complexityThreshold : values.ROUTING_COMPLEXITY_THRESHOLD,
      adapterTimeoutMs    : values.ADAPTER_TIMEOUT_MS,
    },
  } as const;
}

export const env = parseEnv(process.env);
