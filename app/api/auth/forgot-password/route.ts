import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { pool } from '@/lib/db';
import { hashPassword, hashToken } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawIdentifier = String(body.identifier || body.userId || body.email || '').trim();
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword ?? body.newPassword ?? '');

    if (!rawIdentifier) {
      return NextResponse.json(
        { error: 'Please enter your registered User ID (e.g. UCON-SA-001) or Email Address.' },
        { status: 400 }
      );
    }

    // Look up user by User ID or Email
    const res = await pool.query(
      `SELECT id, user_code, name, email, role, active, account_status
       FROM users
       WHERE LOWER(email) = LOWER($1)
          OR UPPER(user_code) = UPPER($1)
       LIMIT 1`,
      [rawIdentifier]
    );

    const user = res.rows[0];

    if (!user) {
      return NextResponse.json(
        { error: `No registered account found matching '${rawIdentifier}'. Please check your User ID or Email.` },
        { status: 404 }
      );
    }

    // Mode 1: Direct Password Reset from the Front Page Forgot Password form
    if (newPassword) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: 'New password must be at least 6 characters long.' },
          { status: 400 }
        );
      }

      if (newPassword !== confirmPassword) {
        return NextResponse.json(
          { error: 'New password and confirm password do not match.' },
          { status: 400 }
        );
      }

      const newHash = hashPassword(newPassword);
      await pool.query(
        `UPDATE users
         SET password_hash = $1,
             password_changed_at = now(),
             updated_at = now(),
             active = true,
             account_status = 'ACTIVE'
         WHERE id = $2`,
        [newHash, user.id]
      );

      await pool.query('DELETE FROM auth_sessions WHERE user_id = $1', [user.id]);

      try {
        await pool.query(
          `INSERT INTO audit_log (entity_type, entity_id, action, new_value)
           VALUES ('users', $1, 'PASSWORD_RESET_DIRECT', $2)`,
          [
            user.id,
            JSON.stringify({
              userCode: user.user_code,
              email: user.email,
              resetAt: new Date().toISOString(),
            }),
          ]
        );
      } catch (_) {}

      return NextResponse.json({
        ok: true,
        directReset: true,
        userCode: user.user_code,
        email: user.email,
        role: user.role,
        message: `Password updated successfully for ${user.name} (User ID: ${user.user_code} · Role: ${user.role}). You can now sign in.`,
      });
    }

    // Mode 2: Generate 32-byte single-use reset token link
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);

    await pool.query(
      'DELETE FROM password_reset_tokens WHERE user_id = $1 OR expires_at < now()',
      [user.id]
    );

    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '30 minutes')`,
      [user.id, tokenHash]
    );

    const resetUrl = `/reset-password?token=${token}`;

    return NextResponse.json({
      ok: true,
      userCode: user.user_code,
      email: user.email,
      role: user.role,
      message: `Password recovery token generated for ${user.name} (User ID: ${user.user_code}).`,
      resetUrl,
    });
  } catch (error: any) {
    console.error('Forgot password error:', error);
    return NextResponse.json(
      { error: 'Unable to process password reset request at this time.' },
      { status: 500 }
    );
  }
}
