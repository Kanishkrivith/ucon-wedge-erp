import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { hashPassword } from '@/lib/auth';

const ROLE_CONFIG: Record<
  string,
  { dbRole: string; prefix: string; department: string; designation: string }
> = {
  'Super Admin': {
    dbRole: 'Super Admin',
    prefix: 'SA',
    department: 'System Administration & Executive Command',
    designation: 'Super Admin',
  },
  MD: {
    dbRole: 'MD',
    prefix: 'MD',
    department: 'Executive Management & Financial Oversight',
    designation: 'Managing Director',
  },
  'Managing Director': {
    dbRole: 'MD',
    prefix: 'MD',
    department: 'Executive Management & Financial Oversight',
    designation: 'Managing Director',
  },
  Director: {
    dbRole: 'DIRECTOR',
    prefix: 'DIR',
    department: 'Plant Operations, CAPEX & Costing Strategy',
    designation: 'Director',
  },
  DIRECTOR: {
    dbRole: 'DIRECTOR',
    prefix: 'DIR',
    department: 'Plant Operations, CAPEX & Costing Strategy',
    designation: 'Director',
  },
  'Purchase Manager': {
    dbRole: 'PURCHASE_MANAGER',
    prefix: 'PUR',
    department: 'Procurement, Vendors, POs & Subcontract Rates',
    designation: 'Purchase Manager',
  },
  PURCHASE_MANAGER: {
    dbRole: 'PURCHASE_MANAGER',
    prefix: 'PUR',
    department: 'Procurement, Vendors, POs & Subcontract Rates',
    designation: 'Purchase Manager',
  },
  'Production Staff': {
    dbRole: 'PRODUCTION_STAFF',
    prefix: 'PRD',
    department: '15-Stage Shopfloor Production, Stock & Heat Lot QC',
    designation: 'Production Engineer',
  },
  PRODUCTION_STAFF: {
    dbRole: 'PRODUCTION_STAFF',
    prefix: 'PRD',
    department: '15-Stage Shopfloor Production, Stock & Heat Lot QC',
    designation: 'Production Engineer',
  },
  'Document Admin': {
    dbRole: 'DOCUMENT_ADMIN',
    prefix: 'DOC',
    department: '535 Scanned Documents Vault, OCR Audit & Tally XML',
    designation: 'Document & Accounts Admin',
  },
  DOCUMENT_ADMIN: {
    dbRole: 'DOCUMENT_ADMIN',
    prefix: 'DOC',
    department: '535 Scanned Documents Vault, OCR Audit & Tally XML',
    designation: 'Document & Accounts Admin',
  },
};

async function generateNextUserCode(prefix: string): Promise<string> {
  const res = await pool.query(
    `SELECT user_code FROM users WHERE user_code ILIKE $1 ORDER BY user_code DESC`,
    [`UCON-${prefix}-%`]
  );
  let maxNum = 0;
  for (const row of res.rows) {
    const m = String(row.user_code || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `UCON-${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const cleanName = String(body.name || '').trim();
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const customUserCode = String(body.userCode || '').trim().toUpperCase();
    const cleanPassword = String(body.password || '');
    const cleanConfirm = String(body.confirmPassword ?? body.password ?? '');
    const roleKey = String(body.requestedRole || 'Production Staff').trim();
    const cfg = ROLE_CONFIG[roleKey] || ROLE_CONFIG['Production Staff'];

    if (!cleanName || !cleanEmail || !cleanPassword) {
      return NextResponse.json(
        { error: 'Please provide your full name, email address, and password.' },
        { status: 400 }
      );
    }

    if (cleanPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    if (cleanPassword !== cleanConfirm) {
      return NextResponse.json(
        { error: 'Passwords do not match. Please verify and re-enter.' },
        { status: 400 }
      );
    }

    // Check if email already exists
    const existingEmail = await pool.query(
      'SELECT id, user_code, account_status FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [cleanEmail]
    );

    if (existingEmail.rows[0]) {
      return NextResponse.json(
        {
          error: `An account with email '${cleanEmail}' already exists (User ID: ${existingEmail.rows[0].user_code || 'Assigned'}).`,
        },
        { status: 409 }
      );
    }

    let finalUserCode = customUserCode;
    if (finalUserCode) {
      const existingCode = await pool.query(
        'SELECT id FROM users WHERE UPPER(user_code) = UPPER($1) LIMIT 1',
        [finalUserCode]
      );
      if (existingCode.rows[0]) {
        return NextResponse.json(
          { error: `User ID '${finalUserCode}' is already taken. Leave blank to auto-generate.` },
          { status: 409 }
        );
      }
    } else {
      finalUserCode = await generateNextUserCode(cfg.prefix);
    }

    const department = String(body.department || cfg.department).trim();
    const designation = String(body.designation || cfg.designation).trim();
    const passwordHash = hashPassword(cleanPassword);

    // Activate role-based account immediately so the user can sign in right away with their User ID
    const result = await pool.query(
      `INSERT INTO users (
        user_code, name, email, password_hash, role, department, designation,
        active, account_status, requested_at, reviewed_at, password_changed_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, true, 'ACTIVE', now(), now(), now())
      RETURNING id, user_code, name, email, role, department, designation, account_status`,
      [
        finalUserCode,
        cleanName,
        cleanEmail,
        passwordHash,
        cfg.dbRole,
        department,
        designation,
      ]
    );

    const newUser = result.rows[0];

    try {
      await pool.query(
        `INSERT INTO audit_log (entity_type, entity_id, action, new_value)
         VALUES ('users', $1, 'ROLE_USER_REGISTERED', $2)`,
        [
          newUser.id,
          JSON.stringify({
            userCode: newUser.user_code,
            name: cleanName,
            email: cleanEmail,
            role: cfg.dbRole,
            status: newUser.account_status,
          }),
        ]
      );
    } catch (auditErr) {
      console.warn('Audit log write error:', auditErr);
    }

    return NextResponse.json({
      ok: true,
      message: `Account registered & activated! Your official User ID is ${newUser.user_code}. You can now sign in using User ID ${newUser.user_code} or ${newUser.email}.`,
      user: {
        id: newUser.id,
        userCode: newUser.user_code,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        department: newUser.department,
        designation: newUser.designation,
        status: newUser.account_status,
      },
    });
  } catch (error: any) {
    console.error('Registration error:', error);
    return NextResponse.json(
      { error: error.message || 'Unable to process account registration at this time.' },
      { status: 500 }
    );
  }
}
