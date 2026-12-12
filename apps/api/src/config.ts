import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  ALPHA_VANTAGE_API_KEY: z.string().min(1),
  ALPACA_API_KEY: z.string().min(1).optional(),
  ALPACA_API_SECRET: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1),
  SEC_USER_AGENT: z.string().min(8).refine(value => /\S+@\S+\.\S+/.test(value) && !value.includes('your-email@example.com'), 'must contain a real contact email'),
  ADMIN_SYNC_TOKEN: z.string().min(16).refine(value => !value.includes('change-me'), 'must not use the example token'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173')
});

export type AppConfig = z.infer<typeof schema>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map(issue => issue.path.join('.')).join(', ');
    throw new Error(`Invalid or missing environment configuration: ${fields}. Copy .env.example to .env and provide values.`);
  }
  return parsed.data;
}
