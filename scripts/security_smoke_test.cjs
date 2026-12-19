/**
 * UCON Wedge ERP — Automated Pre-Deploy & Live Production Security Smoke Test
 *
 * Usage:
 *   node scripts/security_smoke_test.cjs                                  (Static codebase audit)
 *   node scripts/security_smoke_test.cjs --live https://uconwedgeerp.vercel.app  (Static + Live HTTP verification)
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = process.cwd();
let failures = 0;

function pass(msg) {
  console.log(`  [PASS] ${msg}`);
}
function fail(msg) {
  console.error(`  [FAIL] ${msg}`);
  failures += 1;
}

function walkRoutes(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkRoutes(full, out);
    else if (entry.name === 'route.ts') out.push(full);
  }
  return out;
}

function runStaticAudit() {
  console.log('\n=== 1. STATIC SECURITY AUDIT ===');
  const apiDir = path.join(ROOT, 'app', 'api');
  const routes = walkRoutes(apiDir);
  const publicAllowed = new Set([
    'app/api/auth/login/route.ts',
    'app/api/auth/logout/route.ts',
    'app/api/auth/register/route.ts',
    'app/api/auth/forgot-password/route.ts',
    'app/api/auth/reset-password/route.ts',
    'app/api/health/keepalive/route.ts',
  ]);

  let authProtectedCount = 0;
  for (const file of routes) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf8');

    // Check 1: Zero envCheck / keyPrefix / hasGeminiKey leaks
    if (/envCheck|hasGeminiKey|keyPrefix/.test(src)) {
      fail(`Server env metadata leak detected in ${rel}`);
    }

    // Check 2: Every non-public route enforces session auth
    if (!publicAllowed.has(rel)) {
      if (/getSessionUser|requireUser|requireSuperAdmin|requirePermission/.test(src)) {
        authProtectedCount += 1;
      } else {
        fail(`Unauthenticated private API route: ${rel}`);
      }
    }
  }
  pass(`All ${authProtectedCount} private API routes enforce server-side session authentication.`);

  // Check 3: Role-based guards on sensitive routes
  const roleGuarded = [
    'app/api/tally/export/route.ts',
    'app/api/documents/route.ts',
    'app/api/management-summary/route.ts',
    'app/api/executive-dashboard/route.ts',
    'app/api/process-labor/route.ts',
  ];
  for (const rel of roleGuarded) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (/hasAnyRole|requireSuperAdmin|requirePermission/.test(src)) {
      pass(`RBAC role enforcement verified in ${rel}`);
    } else {
      fail(`Missing RBAC role check in ${rel}`);
    }
  }

  // Check 4: Rate limiting on auth endpoints
  const rateLimited = [
    'app/api/auth/login/route.ts',
    'app/api/auth/forgot-password/route.ts',
    'app/api/auth/register/route.ts',
  ];
  for (const rel of rateLimited) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (/checkRateLimit/.test(src)) {
      pass(`PostgreSQL brute-force rate limiting verified in ${rel}`);
    } else {
      fail(`Missing rate limiting in ${rel}`);
    }
  }

  // Check 5: Security headers in next.config.ts
  const nextCfg = fs.readFileSync(path.join(ROOT, 'next.config.ts'), 'utf8');
  for (const h of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Permissions-Policy', 'poweredByHeader: false']) {
    if (nextCfg.includes(h)) pass(`next.config.ts includes ${h}`);
    else fail(`next.config.ts missing ${h}`);
  }
}

async function runLiveAudit(baseUrl) {
  console.log(`\n=== 2. LIVE HTTP PENETRATION SMOKE TEST (${baseUrl}) ===`);
  const cleanBase = baseUrl.replace(/\/+$/, '');

  // Test with BOTH no cookie AND a forged fake cookie (verifies DB session check, not just middleware!)
  const protectedPaths = [
    '/api/tally/export',
    '/api/documents',
    '/api/executive-dashboard',
    '/api/management-summary',
    '/api/process-labor',
    '/api/erp?resource=dashboard',
    '/api/auth/me',
  ];

  for (const ep of protectedPaths) {
    // 1. No cookie
    const r1 = await fetch(`${cleanBase}${ep}`, { redirect: 'manual' });
    if (r1.status === 401) {
      pass(`GET ${ep} (no cookie) -> 401 Unauthorized`);
    } else {
      fail(`GET ${ep} (no cookie) returned ${r1.status} instead of 401`);
    }

    // 2. Forged fake cookie
    const r2 = await fetch(`${cleanBase}${ep}`, {
      redirect: 'manual',
      headers: { Cookie: 'ucon_session=forged_invalid_attack_token_999999' },
    });
    const body2 = await r2.text();
    if (r2.status === 401) {
      pass(`GET ${ep} (forged cookie) -> 401 Rejected`);
    } else {
      fail(`GET ${ep} (forged cookie) returned ${r2.status} instead of 401`);
    }

    if (ep === '/api/auth/me') {
      if (/envCheck|hasGeminiKey|keyPrefix|keyLength/i.test(body2)) {
        fail(`/api/auth/me still leaks server settings: ${body2.slice(0, 120)}`);
      } else {
        pass(`/api/auth/me hides all server/Gemini configuration metadata`);
      }
    }
  }

  // Test security headers on /login
  const loginRes = await fetch(`${cleanBase}/login`, { redirect: 'manual' });
  const requiredHeaders = [
    'x-content-type-options',
    'x-frame-options',
    'strict-transport-security',
    'referrer-policy',
    'permissions-policy',
  ];
  for (const h of requiredHeaders) {
    const v = loginRes.headers.get(h);
    if (v) pass(`Header ${h}: ${v}`);
    else fail(`Missing live HTTP security header: ${h}`);
  }
  const poweredBy = loginRes.headers.get('x-powered-by');
  if (!poweredBy) pass(`Header x-powered-by cleanly suppressed`);
  else fail(`Header x-powered-by exposed: ${poweredBy}`);
}

(async () => {
  runStaticAudit();
  const liveIdx = process.argv.indexOf('--live');
  if (liveIdx >= 0 && process.argv[liveIdx + 1]) {
    await runLiveAudit(process.argv[liveIdx + 1]);
  }
  console.log(`\nSecurity Audit Summary: ${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURE(S)`}`);
  process.exit(failures === 0 ? 0 : 1);
})();
