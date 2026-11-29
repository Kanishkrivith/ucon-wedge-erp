const crypto = require('node:crypto');
const { pool } = require('./batch_utils.cjs');

const N = 16384;
const r = 8;
const p = 1;
const keyLength = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('base64url');
  const hash = crypto.scryptSync(password, salt, keyLength, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt}$${hash.toString('base64url')}`;
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    console.log('1. Adding user_code (User ID), department, and designation columns to public.users...');
    await client.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS user_code TEXT,
        ADD COLUMN IF NOT EXISTS department TEXT,
        ADD COLUMN IF NOT EXISTS designation TEXT;
    `);

    // Create unique index on UPPER(user_code)
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_user_code_unique
      ON users (UPPER(user_code))
      WHERE user_code IS NOT NULL;
    `);

    // Ensure default password hash (admin123) is ready
    const existingAdminRes = await client.query(
      `SELECT password_hash FROM users WHERE LOWER(email) = 'kanishkrivith@gmail.com' LIMIT 1`
    );
    const defaultPasswordHash =
      existingAdminRes.rows[0]?.password_hash || hashPassword('admin123');

    console.log('2. Upserting all 6 core Role-Based Users with official User IDs...');
    const roleBasedUsers = [
      {
        userCode: 'UCON-SA-001',
        name: 'Kanishkrivith S',
        email: 'kanishkrivith@gmail.com',
        role: 'Super Admin',
        department: 'System Administration & Executive Command',
        designation: 'Super Admin',
      },
      {
        userCode: 'UCON-MD-001',
        name: 'Managing Director (UCON)',
        email: 'md@ucon.co.in',
        role: 'MD',
        department: 'Executive Management & Financial Oversight',
        designation: 'Managing Director',
      },
      {
        userCode: 'UCON-DIR-001',
        name: 'Plant Director (UCON)',
        email: 'director@ucon.co.in',
        role: 'DIRECTOR',
        department: 'Plant Operations, CAPEX & Costing Strategy',
        designation: 'Director',
      },
      {
        userCode: 'UCON-PUR-001',
        name: 'Purchase & Procurement Head',
        email: 'purchase@ucon.co.in',
        role: 'PURCHASE_MANAGER',
        department: 'Procurement, Vendors, POs & Subcontract Rates',
        designation: 'Purchase Manager',
      },
      {
        userCode: 'UCON-PRD-001',
        name: 'Logesh K',
        email: 'logesh71994@gmail.com',
        role: 'PRODUCTION_STAFF',
        department: '15-Stage Shopfloor Production, Stock & Heat Lot QC',
        designation: 'Production Engineer',
      },
      {
        userCode: 'UCON-DOC-001',
        name: 'Vaitheeswaran S',
        email: 'equiments@ucon.co.in',
        role: 'DOCUMENT_ADMIN',
        department: '535 Scanned Documents Vault, OCR Audit & Tally XML',
        designation: 'Document & Accounts Admin',
      },
    ];

    for (const u of roleBasedUsers) {
      const existing = await client.query(
        `SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR UPPER(user_code) = UPPER($2) LIMIT 1`,
        [u.email, u.userCode]
      );

      if (existing.rows.length > 0) {
        await client.query(
          `UPDATE users
           SET user_code = $1,
               name = COALESCE(name, $2),
               role = $3,
               department = $4,
               designation = $5,
               active = true,
               account_status = 'ACTIVE',
               password_hash = COALESCE(password_hash, $6)
           WHERE id = $7`,
          [
            u.userCode,
            u.name,
            u.role,
            u.department,
            u.designation,
            defaultPasswordHash,
            existing.rows[0].id,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO users (
            user_code, name, email, password_hash, role, department, designation,
            active, account_status, requested_at, reviewed_at, password_changed_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, true, 'ACTIVE', now(), now(), now())`,
          [
            u.userCode,
            u.name,
            u.email,
            defaultPasswordHash,
            u.role,
            u.department,
            u.designation,
          ]
        );
      }
    }

    // Assign user_code to any other existing users that don't have one yet
    const uncoded = await client.query(`SELECT id, role FROM users WHERE user_code IS NULL`);
    let seq = 2;
    for (const row of uncoded.rows) {
      const prefix =
        row.role === 'Super Admin'
          ? 'SA'
          : row.role === 'MD'
          ? 'MD'
          : row.role === 'DIRECTOR'
          ? 'DIR'
          : row.role === 'PURCHASE_MANAGER'
          ? 'PUR'
          : row.role === 'DOCUMENT_ADMIN'
          ? 'DOC'
          : 'PRD';
      const code = `UCON-${prefix}-${String(seq++).padStart(3, '0')}`;
      await client.query(`UPDATE users SET user_code = $1 WHERE id = $2`, [code, row.id]);
    }

    await client.query('COMMIT');

    const allUsers = await client.query(`
      SELECT user_code, name, email, role, department, designation, active, account_status
      FROM users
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
        user_code
    `);
    console.log('=== VERIFIED ROLE-BASED USERS IN POSTGRESQL ===');
    console.table(allUsers.rows);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error seeding role-based users:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
