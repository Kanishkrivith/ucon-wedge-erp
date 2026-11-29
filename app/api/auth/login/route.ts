import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { pool } from '@/lib/db';
import { verifyPassword, hashToken } from '@/lib/auth';

export async function GET() {
  try {
    const res = await pool.query(`
      SELECT
        user_code,
        name,
        email,
        role,
        department,
        designation,
        account_status
      FROM users
      WHERE active = true AND account_status = 'ACTIVE'
      ORDER BY
        CASE role
          WHEN 'Super Admin' THEN 1
          WHEN 'MD' THEN 2
          WHEN 'DIRECTOR' THEN 3
          WHEN 'PURCHASE_MANAGER' THEN 4
          WHEN 'PRODUCTION_STAFF' THEN 5
          WHEN 'DOCUMENT_ADMIN' THEN 6
          ELSE 7
        END,
        user_code ASC
    `);
    return NextResponse.json({ ok: true, accounts: res.rows });
  } catch (err: any) {
    return NextResponse.json({ ok: false, accounts: [], error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawIdentifier = String(body.identifier || body.userId || body.email || '').trim();
    const password = String(body.password || '');

    if (!rawIdentifier || !password) {
      return NextResponse.json(
        { error: 'User ID (or Email Address) and password are required.' },
        { status: 400 }
      );
    }

    const res = await pool.query(
      `SELECT id, user_code, name, email, password_hash, role, department, designation, active, account_status
       FROM users
       WHERE LOWER(email) = LOWER($1)
          OR UPPER(user_code) = UPPER($1)
       LIMIT 1`,
      [rawIdentifier]
    );

    const user = res.rows[0];

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid User ID / Email or password. Please check your credentials.' },
        { status: 401 }
      );
    }

    if (!user.active || user.account_status !== 'ACTIVE') {
      return NextResponse.json(
        {
          error: `Account (${user.user_code || user.email}) is currently ${user.account_status}. Please contact Super Admin for activation.`,
        },
        { status: 403 }
      );
    }

    const isValid = verifyPassword(password, user.password_hash);
    if (!isValid) {
      return NextResponse.json(
        { error: 'Invalid User ID / Email or password.' },
        { status: 401 }
      );
    }

    // Generate secure session token
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14 days

    await pool.query(
      `INSERT INTO auth_sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);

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
        userCode: user.user_code,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        designation: user.designation,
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
        {
          error:
            'Database is currently paused on Supabase. Please open your Supabase dashboard and click "Restore Project" to resume.',
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
