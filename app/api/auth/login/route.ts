import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { pool } from '@/lib/db';
import { verifyPassword, hashToken } from '@/lib/auth';
import {
  checkRateLimit,
  recordRateLimitHit,
  clearRateLimit,
  getClientIp,
} from '@/lib/rate-limit';

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const clientIp = getClientIp(req);
    const emailBucket = `login:email:${cleanEmail}`;
    const ipBucket = `login:ip:${clientIp}`;

    // Brute-force lockout check: max 5 failures per email or 15 per IP per 15-minute window
    const [emailLimit, ipLimit] = await Promise.all([
      checkRateLimit(emailBucket, 5, 15),
      checkRateLimit(ipBucket, 15, 15),
    ]);

    if (!emailLimit.allowed || !ipLimit.allowed) {
      const waitSecs = Math.max(emailLimit.retryAfterSeconds, ipLimit.retryAfterSeconds, 60);
      const waitMins = Math.ceil(waitSecs / 60);
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Please wait ${waitMins} minute${waitMins === 1 ? '' : 's'} before trying again.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(waitSecs) },
        }
      );
    }

    const res = await pool.query(
      `SELECT id, name, email, password_hash, role, active, account_status
       FROM users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [cleanEmail]
    );

    const user = res.rows[0];

    if (!user) {
      await Promise.all([
        recordRateLimitHit(emailBucket, 5, 15, 15),
        recordRateLimitHit(ipBucket, 15, 15, 15),
      ]);
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    if (!user.active || user.account_status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Account is pending approval or inactive. Please contact Super Admin.' },
        { status: 403 }
      );
    }

    const isValid = verifyPassword(password, user.password_hash);
    if (!isValid) {
      await Promise.all([
        recordRateLimitHit(emailBucket, 5, 15, 15),
        recordRateLimitHit(ipBucket, 15, 15, 15),
      ]);
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    // Clear failed-attempt counter on successful authentication
    await clearRateLimit(emailBucket);

    // Generate secure session token
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14 days

    await pool.query(
      `INSERT INTO auth_sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    await pool.query(
      'UPDATE users SET last_login_at = now() WHERE id = $1',
      [user.id]
    );

    const cookieStore = await cookies();
    cookieStore.set('ucon_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
    });

    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: any) {
    console.error('Login error:', error);
    const msg = String(error?.message || '');
    if (
      msg.includes('ENOTFOUND') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('ETIMEDOUT') ||
      msg.includes('tenant') ||
      error?.code === 'XX000' ||
      error?.code === 'ECONNREFUSED'
    ) {
      return NextResponse.json(
        { error: 'Database is currently paused on Supabase. Please open your Supabase dashboard and click "Restore Project" to resume.' },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
