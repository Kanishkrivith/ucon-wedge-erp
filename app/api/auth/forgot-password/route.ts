import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { pool } from '@/lib/db';
import { hashToken } from '@/lib/auth';
import { checkRateLimit, recordRateLimitHit, getClientIp } from '@/lib/rate-limit';

export async function POST(req: Request) {
  try {
    const { email } = await req.json();
    const cleanEmail = String(email || '').trim().toLowerCase();

    const genericResponse = {
      ok: true,
      message: 'If an active account exists for that email, password reset instructions have been generated.',
    };

    if (!cleanEmail) {
      return NextResponse.json({ error: 'Please enter your email address.' }, { status: 400 });
    }

    const clientIp = getClientIp(req);
    const emailBucket = `forgot:email:${cleanEmail}`;
    const ipBucket = `forgot:ip:${clientIp}`;
    const [emailLimit, ipLimit] = await Promise.all([
      checkRateLimit(emailBucket, 3, 15),
      checkRateLimit(ipBucket, 10, 15),
    ]);
    if (!emailLimit.allowed || !ipLimit.allowed) {
      const waitSecs = Math.max(emailLimit.retryAfterSeconds, ipLimit.retryAfterSeconds, 60);
      return NextResponse.json(
        { error: 'Too many password reset requests. Please try again in a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(waitSecs) } }
      );
    }
    await Promise.all([
      recordRateLimitHit(emailBucket, 3, 15, 15),
      recordRateLimitHit(ipBucket, 10, 15, 15),
    ]);

    // Look up user
    const res = await pool.query(
      'SELECT id, name, email, active, account_status FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [cleanEmail]
    );

    const user = res.rows[0];

    // If no user or user is not active, return generic response to prevent user enumeration
    if (!user || !user.active || user.account_status !== 'ACTIVE') {
      return NextResponse.json(genericResponse);
    }

    // Generate 32-byte secure random token
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);

    // Invalidate prior unused tokens
    await pool.query(
      'DELETE FROM password_reset_tokens WHERE user_id = $1 OR expires_at < now()',
      [user.id]
    );

    // Insert new token valid for 30 minutes
    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '30 minutes')`,
      [user.id, tokenHash]
    );

    const resetUrl = `/reset-password?token=${token}`;
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[UCON ERP DEV] Password Reset link for ${cleanEmail}: ${resetUrl}`);
    } else {
      console.log(`[UCON ERP] Password Reset token issued for user ${user.id}`);
    }

    // In local development, return resetUrl to assist immediate testing
    return NextResponse.json({
      ...genericResponse,
      resetUrl: process.env.NODE_ENV !== 'production' ? resetUrl : undefined,
    });
  } catch (error: any) {
    console.error('Forgot password error:', error);
    return NextResponse.json(
      { error: 'Unable to process password reset request at this time.' },
      { status: 500 }
    );
  }
}
