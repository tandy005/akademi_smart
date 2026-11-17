import { neon, NeonQueryFunction } from '@neondatabase/serverless';

// Configure fetch for local SSL inspection if needed in development
if (process.env.NODE_ENV !== 'production' && process.env.NODE_TLS_REJECT_UNAUTHORIZED === undefined) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
}

const FALLBACK_DATABASE_URL =
  'postgresql://neondb_owner:npg_fxYR0vU8XZkJ@ep-wandering-morning-b3hkhjs0-pooler.c-4.ap-southeast-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require';

export function getDatabaseConnectionString(): string {
  const envUrl = process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
  if (typeof envUrl === 'string' && envUrl.trim().length > 0) {
    return envUrl.trim();
  }
  return FALLBACK_DATABASE_URL;
}

export function hasDatabaseUrl(): boolean {
  const url = getDatabaseConnectionString();
  return typeof url === 'string' && url.length > 0;
}

let cachedSql: NeonQueryFunction<false, false> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  if (cachedSql) return cachedSql;
  const connectionString = getDatabaseConnectionString();
  cachedSql = neon(connectionString);
  return cachedSql;
}

// Lazy proxy function to avoid eager neon('') initialization at module evaluation time
export const sql: NeonQueryFunction<false, false> = ((strings: TemplateStringsArray, ...values: any[]) => {
  const runner = getSql();
  return runner(strings, ...values);
}) as unknown as NeonQueryFunction<false, false>;
