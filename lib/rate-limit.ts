import { pool } from '@/lib/db';

let tableInitialized = false;

async function ensureRateLimitTable() {
  if (tableInitialized) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      bucket_key TEXT PRIMARY KEY,
      attempts INT NOT NULL DEFAULT 0,
      window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
      blocked_until TIMESTAMPTZ NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_updated ON auth_rate_limits(updated_at);
  `);
  tableInitialized = true;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

export interface RateLimitCheck {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
}

/**
 * Checks whether a bucket (e.g., "login:email:user@co.com" or "login:ip:1.2.3.4")
 * is currently rate-limited without incrementing the failure counter.
 */
export async function checkRateLimit(
  bucketKey: string,
  maxAttempts: number,
  windowMinutes: number
): Promise<RateLimitCheck> {
  try {
    await ensureRateLimitTable();
    const res = await pool.query(
      `SELECT attempts, window_start, blocked_until,
              EXTRACT(EPOCH FROM (blocked_until - now()))::int AS block_secs,
              EXTRACT(EPOCH FROM (now() - window_start))::int AS elapsed_secs
       FROM auth_rate_limits
       WHERE bucket_key = $1
       LIMIT 1`,
      [bucketKey]
    );

    const row = res.rows[0];
    if (!row) {
      return { allowed: true, retryAfterSeconds: 0, remainingAttempts: maxAttempts };
    }

    if (row.blocked_until && row.block_secs > 0) {
      return { allowed: false, retryAfterSeconds: row.block_secs, remainingAttempts: 0 };
    }

    if (row.elapsed_secs > windowMinutes * 60) {
      return { allowed: true, retryAfterSeconds: 0, remainingAttempts: maxAttempts };
    }

    if (row.attempts >= maxAttempts) {
      const remainingWin = Math.max(1, windowMinutes * 60 - row.elapsed_secs);
      return { allowed: false, retryAfterSeconds: remainingWin, remainingAttempts: 0 };
    }

    return {
      allowed: true,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, maxAttempts - row.attempts),
    };
  } catch (err) {
    console.warn('Rate-limit check warning:', err);
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: maxAttempts };
  }
}

/**
 * Records a failed attempt or rate-counted event and locks the bucket once maxAttempts is hit.
 */
export async function recordRateLimitHit(
  bucketKey: string,
  maxAttempts: number,
  windowMinutes: number,
  lockMinutes: number
): Promise<void> {
  try {
    await ensureRateLimitTable();
    await pool.query(
      `INSERT INTO auth_rate_limits (bucket_key, attempts, window_start, blocked_until, updated_at)
       VALUES (
         $1,
         1,
         now(),
         CASE WHEN 1 >= $2 THEN now() + make_interval(mins => $4) ELSE NULL END,
         now()
       )
       ON CONFLICT (bucket_key) DO UPDATE SET
         attempts = CASE
           WHEN EXTRACT(EPOCH FROM (now() - auth_rate_limits.window_start)) > ($3 * 60) THEN 1
           ELSE auth_rate_limits.attempts + 1
         END,
         window_start = CASE
           WHEN EXTRACT(EPOCH FROM (now() - auth_rate_limits.window_start)) > ($3 * 60) THEN now()
           ELSE auth_rate_limits.window_start
         END,
         blocked_until = CASE
           WHEN (
             CASE
               WHEN EXTRACT(EPOCH FROM (now() - auth_rate_limits.window_start)) > ($3 * 60) THEN 1
               ELSE auth_rate_limits.attempts + 1
             END
           ) >= $2 THEN now() + make_interval(mins => $4)
           ELSE NULL
         END,
         updated_at = now()`,
      [bucketKey, maxAttempts, windowMinutes, lockMinutes]
    );
  } catch (err) {
    console.warn('Rate-limit record warning:', err);
  }
}

export async function clearRateLimit(bucketKey: string): Promise<void> {
  try {
    await ensureRateLimitTable();
    await pool.query('DELETE FROM auth_rate_limits WHERE bucket_key = $1', [bucketKey]);
  } catch (err) {
    console.warn('Rate-limit clear warning:', err);
  }
}
