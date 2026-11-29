'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface RoleAccount {
  user_code: string;
  name: string;
  email: string;
  role: string;
  department: string;
  designation: string;
  icon: string;
  roleLabel: string;
  defaultRoute: string;
  modulesText: string;
}

const DEFAULT_ROLE_ACCOUNTS: RoleAccount[] = [
  {
    user_code: 'UCON-SA-001',
    name: 'Kanishkrivith S',
    email: 'kanishkrivith@gmail.com',
    role: 'Super Admin',
    roleLabel: 'Super Admin',
    department: 'System Administration & Executive Command',
    designation: 'Super Admin',
    icon: '👑',
    defaultRoute: '/dashboard',
    modulesText: 'Full ERP Access · All 13 Modules & User Approvals',
  },
  {
    user_code: 'UCON-MD-001',
    name: 'Managing Director (UCON)',
    email: 'md@ucon.co.in',
    role: 'MD',
    roleLabel: 'Managing Director (MD)',
    department: 'Executive Management & Financial Oversight',
    designation: 'Managing Director',
    icon: '🏛️',
    defaultRoute: '/dashboard',
    modulesText: 'Command Center · CAPEX (₹58.37L) · Costing & Tally',
  },
  {
    user_code: 'UCON-DIR-001',
    name: 'Plant Director (UCON)',
    email: 'director@ucon.co.in',
    role: 'DIRECTOR',
    roleLabel: 'Director',
    department: 'Plant Operations, CAPEX & Costing Strategy',
    designation: 'Director',
    icon: '📊',
    defaultRoute: '/dashboard',
    modulesText: 'Plant Operations · CAPEX Machines · Monthly Costing',
  },
  {
    user_code: 'UCON-PUR-001',
    name: 'Purchase & Procurement Head',
    email: 'purchase@ucon.co.in',
    role: 'PURCHASE_MANAGER',
    roleLabel: 'Purchase Manager',
    department: 'Procurement, Vendors, POs & Subcontract Rates',
    designation: 'Purchase Manager',
    icon: '🛒',
    defaultRoute: '/procurement',
    modulesText: '193 POs · 44 Vendors · Subcontract Rates & Invoices',
  },
  {
    user_code: 'UCON-PRD-001',
    name: 'Logesh K',
    email: 'logesh71994@gmail.com',
    role: 'PRODUCTION_STAFF',
    roleLabel: 'Production Staff',
    department: '15-Stage Shopfloor Production, Stock & Heat Lot QC',
    designation: 'Production Engineer',
    icon: '⚙️',
    defaultRoute: '/production',
    modulesText: '15-Stage Production · Stock Flow · Heat Lot Traceability',
  },
  {
    user_code: 'UCON-DOC-001',
    name: 'Vaitheeswaran S',
    email: 'equiments@ucon.co.in',
    role: 'DOCUMENT_ADMIN',
    roleLabel: 'Document Admin',
    department: '535 Scanned Documents Vault, OCR Audit & Tally XML',
    designation: 'Document & Accounts Admin',
    icon: '📄',
    defaultRoute: '/documents/compare',
    modulesText: '535 Scanned Docs · PO vs. Invoice Audit · Inward/Outward',
  },
];

const ROLE_META: Record<
  string,
  { icon: string; roleLabel: string; defaultRoute: string; prefix: string; modulesText: string }
> = {
  'Super Admin': {
    icon: '👑',
    roleLabel: 'Super Admin',
    defaultRoute: '/dashboard',
    prefix: 'SA',
    modulesText: 'Full ERP Access · All 13 Modules & User Approvals',
  },
  MD: {
    icon: '🏛️',
    roleLabel: 'Managing Director (MD)',
    defaultRoute: '/dashboard',
    prefix: 'MD',
    modulesText: 'Command Center · CAPEX (₹58.37L) · Costing & Tally',
  },
  DIRECTOR: {
    icon: '📊',
    roleLabel: 'Director',
    defaultRoute: '/dashboard',
    prefix: 'DIR',
    modulesText: 'Plant Operations · CAPEX Machines · Monthly Costing',
  },
  PURCHASE_MANAGER: {
    icon: '🛒',
    roleLabel: 'Purchase Manager',
    defaultRoute: '/procurement',
    prefix: 'PUR',
    modulesText: '193 POs · 44 Vendors · Subcontract Rates & Invoices',
  },
  PRODUCTION_STAFF: {
    icon: '⚙️',
    roleLabel: 'Production Staff',
    defaultRoute: '/production',
    prefix: 'PRD',
    modulesText: '15-Stage Production · Stock Flow · Heat Lot Traceability',
  },
  DOCUMENT_ADMIN: {
    icon: '📄',
    roleLabel: 'Document Admin',
    defaultRoute: '/documents/compare',
    prefix: 'DOC',
    modulesText: '535 Scanned Docs · PO vs. Invoice Audit · Inward/Outward',
  },
};

export default function LoginPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [accounts, setAccounts] = useState<RoleAccount[]>(DEFAULT_ROLE_ACCOUNTS);

  // Sign In state
  const [selectedRole, setSelectedRole] = useState<string>('Super Admin');
  const [identifier, setIdentifier] = useState<string>('UCON-SA-001');
  const [loginEmailPreview, setLoginEmailPreview] = useState<string>('kanishkrivith@gmail.com');
  const [password, setPassword] = useState<string>('admin123');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loginLoading, setLoginLoading] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string>('');

  // Registration state
  const [regForm, setRegForm] = useState({
    name: '',
    email: '',
    userCode: '',
    requestedRole: 'PRODUCTION_STAFF',
    department: '15-Stage Shopfloor Production, Stock & Heat Lot QC',
    password: '',
    confirmPassword: '',
  });
  const [regLoading, setRegLoading] = useState<boolean>(false);
  const [regError, setRegError] = useState<string>('');
  const [regSuccess, setRegSuccess] = useState<{ message: string; userCode: string; email: string } | null>(null);

  // Forgot Password state
  const [forgotForm, setForgotForm] = useState({
    identifier: 'UCON-SA-001',
    newPassword: '',
    confirmPassword: '',
  });
  const [forgotLoading, setForgotLoading] = useState<boolean>(false);
  const [forgotError, setForgotError] = useState<string>('');
  const [forgotSuccess, setForgotSuccess] = useState<string>('');
  const [resetUrl, setResetUrl] = useState<string>('');

  async function loadAccounts() {
    try {
      const res = await fetch('/api/auth/login');
      const data = await res.json();
      if (data?.ok && Array.isArray(data.accounts) && data.accounts.length > 0) {
        const mapped: RoleAccount[] = data.accounts.map((a: any) => {
          const meta = ROLE_META[a.role] || ROLE_META['PRODUCTION_STAFF'];
          return {
            user_code: a.user_code || `UCON-${meta.prefix}-001`,
            name: a.name,
            email: a.email,
            role: a.role,
            department: a.department || meta.modulesText,
            designation: a.designation || meta.roleLabel,
            icon: meta.icon,
            roleLabel: meta.roleLabel,
            defaultRoute: meta.defaultRoute,
            modulesText: meta.modulesText,
          };
        });
        setAccounts(mapped);
      }
    } catch (_) {}
  }

  useEffect(() => {
    loadAccounts();
  }, []);

  function selectRoleAccount(acc: RoleAccount) {
    setActiveTab('login');
    setSelectedRole(acc.role);
    setIdentifier(acc.user_code);
    setLoginEmailPreview(acc.email);
    setPassword('admin123');
    setLoginError('');
  }

  function handleRoleDropdownChange(roleCode: string) {
    setSelectedRole(roleCode);
    const match = accounts.find((a) => a.role === roleCode);
    if (match) {
      setIdentifier(match.user_code);
      setLoginEmailPreview(match.email);
      if (!password) setPassword('admin123');
    }
    setLoginError('');
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, email: identifier, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Login failed. Please verify User ID / Email and password.');
      }

      router.push('/dashboard');
      router.refresh();
    } catch (err: any) {
      setLoginError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setRegLoading(true);
    setRegError('');
    setRegSuccess(null);

    if (regForm.password.length < 6) {
      setRegError('Password must be at least 6 characters long.');
      setRegLoading(false);
      return;
    }

    if (regForm.password !== regForm.confirmPassword) {
      setRegError('Passwords do not match. Please verify.');
      setRegLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(regForm),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Registration failed.');
      }

      setRegSuccess({
        message: data.message,
        userCode: data.user?.userCode || '',
        email: data.user?.email || regForm.email,
      });
      await loadAccounts();
    } catch (err: any) {
      setRegError(err.message || 'Unable to register account.');
    } finally {
      setRegLoading(false);
    }
  }

  async function handleForgot(e: FormEvent) {
    e.preventDefault();
    setForgotLoading(true);
    setForgotError('');
    setForgotSuccess('');
    setResetUrl('');

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: forgotForm.identifier,
          email: forgotForm.identifier,
          newPassword: forgotForm.newPassword,
          confirmPassword: forgotForm.confirmPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to process password reset.');
      }

      setForgotSuccess(data.message || 'Password updated successfully.');
      if (data.resetUrl) {
        setResetUrl(data.resetUrl);
      }
      if (data.directReset) {
        setIdentifier(data.userCode || forgotForm.identifier);
        setPassword(forgotForm.newPassword);
      }
    } catch (err: any) {
      setForgotError(err.message || 'Unable to reset password.');
    } finally {
      setForgotLoading(false);
    }
  }

  const matchedAccount = accounts.find(
    (a) =>
      a.user_code.toUpperCase() === identifier.trim().toUpperCase() ||
      a.email.toLowerCase() === identifier.trim().toLowerCase()
  );

  return (
    <main className="auth-page">
      {/* Left Branding & Role-Based User ID Directory Hero Panel */}
      <section className="auth-brand-panel" style={{ padding: '42px 42px' }}>
        <div className="auth-brand-top">
          <div className="auth-brand-logo">UW</div>
          <div className="auth-brand-text">
            <b>UCON WEDGE ERP</b>
            <span>Manufacturing Management System</span>
          </div>
        </div>

        <div className="auth-brand-hero" style={{ padding: '24px 0', maxWidth: 560 }}>
          <span className="auth-hero-kicker">MANUFACTURING COMMAND CENTER · ROLE-BASED ACCESS</span>
          <h1 style={{ fontSize: 32, marginBottom: 12 }}>
            One secure platform for your entire production operation.
          </h1>
          <p style={{ fontSize: 13, marginBottom: 18 }}>
            Complete end-to-end visibility: 15-stage manufacturing sequence, 535 verified scanned
            documents, ₹58.37L CAPEX machinery register, Inward/Outward heat lot traceability, and Tally Prime XML integration.
          </p>

          {/* Live Role-Based User ID Directory on Front Page Left Panel */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.07)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              borderRadius: 14,
              padding: '14px 16px',
              backdropFilter: 'blur(6px)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  letterSpacing: 1.2,
                  color: '#93c5fd',
                  textTransform: 'uppercase',
                }}
              >
                ROLE-BASED USER ID &amp; LOGIN DIRECTORY (CLICK ANY ROLE TO AUTO-FILL)
              </span>
              <span
                style={{
                  fontSize: 10,
                  background: 'rgba(74, 222, 128, 0.18)',
                  color: '#86efac',
                  padding: '2px 8px',
                  borderRadius: 12,
                  fontWeight: 800,
                }}
              >
                Default Pass: admin123
              </span>
            </div>

            <div style={{ display: 'grid', gap: 7 }}>
              {accounts.map((acc) => {
                const isSelected =
                  matchedAccount?.user_code === acc.user_code && activeTab === 'login';
                return (
                  <div
                    key={acc.user_code}
                    onClick={() => selectRoleAccount(acc)}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '120px 1fr auto',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 9,
                      cursor: 'pointer',
                      background: isSelected
                        ? 'rgba(47, 111, 237, 0.32)'
                        : 'rgba(255, 255, 255, 0.04)',
                      border: isSelected
                        ? '1px solid #60a5fa'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div>
                      <span
                        style={{
                          display: 'inline-block',
                          fontFamily: 'monospace',
                          fontWeight: 900,
                          fontSize: 11.5,
                          color: '#fde047',
                          background: 'rgba(0, 0, 0, 0.28)',
                          padding: '3px 7px',
                          borderRadius: 6,
                        }}
                      >
                        {acc.user_code}
                      </span>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: '#ffffff',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {acc.icon} {acc.roleLabel} — {acc.name}
                      </div>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: '#bcd0ea',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {acc.email} · {acc.modulesText}
                      </div>
                    </div>
                    <div>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: '#86efac',
                          background: 'rgba(22, 163, 74, 0.25)',
                          padding: '3px 7px',
                          borderRadius: 6,
                        }}
                      >
                        Use ID →
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="auth-features-list" style={{ marginTop: 16, gap: 8 }}>
            <div className="auth-feature-item">
              <span className="bullet">✓</span>
              <span>
                <b>Login via User ID or Email:</b> Sign in using official User ID (<code>UCON-SA-001</code> to <code>UCON-DOC-001</code>) or Email
              </span>
            </div>
            <div className="auth-feature-item">
              <span className="bullet">✓</span>
              <span>
                <b>Role-Scoped ERP Access:</b> Super Admin, Managing Director (MD), Director, Purchase Manager, Production Staff &amp; Document Admin
              </span>
            </div>
          </div>
        </div>

        <div className="auth-brand-foot">
          <span>Private Business System · Audit-First Architecture</span>
          <span>PostgreSQL 17</span>
        </div>
      </section>

      {/* Right Unified Auth Card Panel: Sign In | Registration | Forgot Password */}
      <section className="auth-form-panel" style={{ padding: '28px 20px' }}>
        <div className="auth-form-wrap">
          {/* Mobile Header */}
          <div className="auth-mobile-header">
            <div className="auth-brand-logo" style={{ margin: '0 auto 10px' }}>
              UW
            </div>
            <div className="auth-kicker">UCON WEDGE ERP</div>
            <h2 style={{ margin: '4px 0 2px', fontSize: 20, fontWeight: 900 }}>
              Role-Based Access Portal
            </h2>
          </div>

          {/* Front Page 3-Mode Tab Bar: Login | Registration | Forgot Password */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: 6,
              padding: 5,
              background: '#f1f5f9',
              borderRadius: 11,
              marginBottom: 20,
              border: '1px solid #e2e8f0',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('login')}
              style={{
                padding: '9px 8px',
                borderRadius: 8,
                border: 'none',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                background: activeTab === 'login' ? 'var(--navy)' : 'transparent',
                color: activeTab === 'login' ? '#ffffff' : '#475569',
                boxShadow: activeTab === 'login' ? '0 2px 8px rgba(11,35,69,0.18)' : 'none',
              }}
            >
              🔑 Sign In
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              style={{
                padding: '9px 8px',
                borderRadius: 8,
                border: 'none',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                background: activeTab === 'register' ? 'var(--navy)' : 'transparent',
                color: activeTab === 'register' ? '#ffffff' : '#475569',
                boxShadow: activeTab === 'register' ? '0 2px 8px rgba(11,35,69,0.18)' : 'none',
              }}
            >
              📝 Registration
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('forgot')}
              style={{
                padding: '9px 8px',
                borderRadius: 8,
                border: 'none',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                background: activeTab === 'forgot' ? 'var(--navy)' : 'transparent',
                color: activeTab === 'forgot' ? '#ffffff' : '#475569',
                boxShadow: activeTab === 'forgot' ? '0 2px 8px rgba(11,35,69,0.18)' : 'none',
              }}
            >
              🔄 Forgot Password
            </button>
          </div>

          {/* ============================================================
              TAB 1: SIGN IN (ROLE-BASED USER ID / EMAIL LOGIN)
              ============================================================ */}
          {activeTab === 'login' && (
            <>
              <div className="auth-kicker">SECURE ROLE-BASED ACCESS</div>
              <h1 className="auth-title" style={{ marginBottom: 2 }}>
                Sign In to UCON ERP
              </h1>
              <p className="auth-muted" style={{ marginBottom: 16 }}>
                Select your role or enter your assigned <b>User ID</b> (e.g. <code>UCON-SA-001</code>) or <b>Email Address</b>.
              </p>

              <form onSubmit={handleLogin} className="auth-form" style={{ gap: 13 }}>
                <label>
                  Select Operational Role (Auto-Fills User ID &amp; Email)
                  <select
                    value={selectedRole}
                    onChange={(e) => handleRoleDropdownChange(e.target.value)}
                    style={{ fontWeight: 700, color: 'var(--navy)' }}
                  >
                    <option value="Super Admin">👑 Super Admin — UCON-SA-001 (Kanishkrivith S)</option>
                    <option value="MD">🏛️ Managing Director (MD) — UCON-MD-001</option>
                    <option value="DIRECTOR">📊 Director — UCON-DIR-001</option>
                    <option value="PURCHASE_MANAGER">🛒 Purchase Manager — UCON-PUR-001</option>
                    <option value="PRODUCTION_STAFF">⚙️ Production Staff — UCON-PRD-001 (Logesh K)</option>
                    <option value="DOCUMENT_ADMIN">📄 Document Admin — UCON-DOC-001 (Vaitheeswaran S)</option>
                  </select>
                </label>

                <label>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>User ID or Email Address *</span>
                    {matchedAccount && (
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          color: '#15803d',
                          background: '#dcfce7',
                          padding: '2px 7px',
                          borderRadius: 6,
                        }}
                      >
                        ID: {matchedAccount.user_code} · {matchedAccount.email}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="e.g. UCON-SA-001 or kanishkrivith@gmail.com"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      const m = accounts.find(
                        (a) =>
                          a.user_code.toUpperCase() === e.target.value.trim().toUpperCase() ||
                          a.email.toLowerCase() === e.target.value.trim().toLowerCase()
                      );
                      if (m) {
                        setSelectedRole(m.role);
                        setLoginEmailPreview(m.email);
                      }
                    }}
                  />
                </label>

                <label>
                  Password *
                  <div className="password-wrap">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="eye-button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </label>

                <div className="auth-row">
                  <label className="remember">
                    <input type="checkbox" defaultChecked />
                    <span>Remember me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotForm({
                        ...forgotForm,
                        identifier: identifier || 'UCON-SA-001',
                      });
                      setActiveTab('forgot');
                    }}
                    className="auth-link"
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                  >
                    Forgot password?
                  </button>
                </div>

                {loginError && <div className="error-box">{loginError}</div>}

                <button type="submit" className="auth-submit" disabled={loginLoading}>
                  {loginLoading
                    ? 'Signing in…'
                    : `Sign In as ${matchedAccount ? `${matchedAccount.roleLabel} (${matchedAccount.user_code})` : 'UCON ERP User'}`}
                </button>
              </form>

              {/* Quick Role-Based Account Selector Grid (All 6 Roles with User ID) */}
              <div className="quick-creds" style={{ marginTop: 16 }}>
                <div className="quick-creds-title">
                  <span>ROLE-BASED QUICK ACCOUNT SELECTOR (6 ROLES)</span>
                  <span style={{ color: '#2563eb' }}>CLICK TO AUTO-FILL ID &amp; PASS</span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 6,
                  }}
                >
                  {accounts.map((acc) => {
                    const active = matchedAccount?.user_code === acc.user_code;
                    return (
                      <button
                        key={acc.user_code}
                        type="button"
                        onClick={() => selectRoleAccount(acc)}
                        style={{
                          textAlign: 'left',
                          padding: '7px 9px',
                          borderRadius: 8,
                          background: active ? '#eff6ff' : '#ffffff',
                          border: active ? '1.5px solid #2563eb' : '1px solid #dbe3ed',
                          cursor: 'pointer',
                          transition: 'all 0.12s',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--navy)' }}>
                            {acc.icon} {acc.roleLabel}
                          </span>
                          <span
                            style={{
                              fontSize: 9.5,
                              fontFamily: 'monospace',
                              fontWeight: 900,
                              padding: '1px 5px',
                              borderRadius: 4,
                              background: active ? '#1d4ed8' : '#e2e8f0',
                              color: active ? '#ffffff' : '#0f172a',
                            }}
                          >
                            {acc.user_code}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: '#64748b',
                            marginTop: 2,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {acc.name} · {acc.email}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="auth-footer" style={{ marginTop: 16, paddingTop: 14 }}>
                Need a new role-based User ID?{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('register')}
                  className="auth-link"
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                >
                  Create Account (Registration) →
                </button>
              </div>
            </>
          )}

          {/* ============================================================
              TAB 2: REGISTRATION (CREATE ROLE-BASED USER & USER ID)
              ============================================================ */}
          {activeTab === 'register' && (
            <>
              <div className="auth-kicker">NEW ROLE-BASED USER REGISTRATION</div>
              <h1 className="auth-title" style={{ marginBottom: 2 }}>
                Create Account &amp; User ID
              </h1>
              <p className="auth-muted" style={{ marginBottom: 14 }}>
                Register a new role-based ERP account. An official <b>User ID</b> (e.g.{' '}
                <code>
                  UCON-{ROLE_META[regForm.requestedRole]?.prefix || 'PRD'}-002
                </code>
                ) is generated automatically for your role.
              </p>

              <form onSubmit={handleRegister} className="auth-form" style={{ gap: 12 }}>
                <label>
                  Operational Role *
                  <select
                    value={regForm.requestedRole}
                    onChange={(e) => {
                      const r = e.target.value;
                      const meta = ROLE_META[r] || ROLE_META['PRODUCTION_STAFF'];
                      setRegForm({
                        ...regForm,
                        requestedRole: r,
                        department: meta.modulesText,
                      });
                    }}
                    style={{ fontWeight: 700, color: 'var(--navy)' }}
                  >
                    <option value="PRODUCTION_STAFF">⚙️ Production Staff (Prefix: UCON-PRD-XXX)</option>
                    <option value="PURCHASE_MANAGER">🛒 Purchase Manager (Prefix: UCON-PUR-XXX)</option>
                    <option value="DOCUMENT_ADMIN">📄 Document Admin (Prefix: UCON-DOC-XXX)</option>
                    <option value="DIRECTOR">📊 Director (Prefix: UCON-DIR-XXX)</option>
                    <option value="MD">🏛️ Managing Director / MD (Prefix: UCON-MD-XXX)</option>
                    <option value="Super Admin">👑 Super Admin (Prefix: UCON-SA-XXX)</option>
                  </select>
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 10 }}>
                  <label>
                    Full Name *
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ramesh Kumar"
                      value={regForm.name}
                      onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                    />
                  </label>

                  <label>
                    User ID (Auto or Custom)
                    <input
                      type="text"
                      placeholder={`Auto: UCON-${ROLE_META[regForm.requestedRole]?.prefix || 'PRD'}-002`}
                      value={regForm.userCode}
                      onChange={(e) =>
                        setRegForm({ ...regForm, userCode: e.target.value.toUpperCase() })
                      }
                    />
                  </label>
                </div>

                <label>
                  Email Address *
                  <input
                    type="email"
                    required
                    placeholder="name@ucon.co.in"
                    value={regForm.email}
                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  />
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label>
                    Password (min 6 chars) *
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Enter password"
                      value={regForm.password}
                      onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    />
                  </label>

                  <label>
                    Confirm Password *
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Confirm password"
                      value={regForm.confirmPassword}
                      onChange={(e) =>
                        setRegForm({ ...regForm, confirmPassword: e.target.value })
                      }
                    />
                  </label>
                </div>

                {regError && <div className="error-box">{regError}</div>}

                {regSuccess && (
                  <div
                    style={{
                      background: '#f0fdf4',
                      border: '1.5px solid #16a34a',
                      borderRadius: 10,
                      padding: 12,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#14532d' }}>
                      ✓ {regSuccess.message}
                    </div>
                    <button
                      type="button"
                      className="primary"
                      style={{ marginTop: 10, width: '100%' }}
                      onClick={() => {
                        setIdentifier(regSuccess.userCode || regSuccess.email);
                        setPassword(regForm.password);
                        setActiveTab('login');
                      }}
                    >
                      Sign In Now with User ID {regSuccess.userCode} →
                    </button>
                  </div>
                )}

                <button type="submit" className="auth-submit" disabled={regLoading}>
                  {regLoading ? 'Creating Role-Based Account…' : 'Register & Generate User ID'}
                </button>
              </form>

              <div className="auth-footer" style={{ marginTop: 16, paddingTop: 14 }}>
                Already have a User ID?{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className="auth-link"
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                >
                  ← Back to Sign In
                </button>
              </div>
            </>
          )}

          {/* ============================================================
              TAB 3: FORGOT PASSWORD (RESET BY USER ID OR EMAIL)
              ============================================================ */}
          {activeTab === 'forgot' && (
            <>
              <div className="auth-kicker">CREDENTIAL RECOVERY</div>
              <h1 className="auth-title" style={{ marginBottom: 2 }}>
                Forgot / Reset Password
              </h1>
              <p className="auth-muted" style={{ marginBottom: 14 }}>
                Enter your <b>User ID</b> (e.g. <code>UCON-SA-001</code>) or <b>Email Address</b> and set your new password directly below.
              </p>

              {/* Quick User ID Picker for Forgot Password */}
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 12 }}>
                {accounts.map((acc) => (
                  <button
                    key={acc.user_code}
                    type="button"
                    onClick={() =>
                      setForgotForm({ ...forgotForm, identifier: acc.user_code })
                    }
                    style={{
                      fontSize: 10.5,
                      padding: '4px 8px',
                      borderRadius: 6,
                      border:
                        forgotForm.identifier.toUpperCase() === acc.user_code
                          ? '1.5px solid #2563eb'
                          : '1px solid #cbd5e1',
                      background:
                        forgotForm.identifier.toUpperCase() === acc.user_code
                          ? '#eff6ff'
                          : '#f8fafc',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {acc.icon} {acc.user_code}
                  </button>
                ))}
              </div>

              <form onSubmit={handleForgot} className="auth-form" style={{ gap: 12 }}>
                <label>
                  Registered User ID or Email Address *
                  <input
                    type="text"
                    required
                    placeholder="e.g. UCON-SA-001 or kanishkrivith@gmail.com"
                    value={forgotForm.identifier}
                    onChange={(e) =>
                      setForgotForm({ ...forgotForm, identifier: e.target.value })
                    }
                  />
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label>
                    New Password (min 6 chars) *
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="e.g. admin123"
                      value={forgotForm.newPassword}
                      onChange={(e) =>
                        setForgotForm({ ...forgotForm, newPassword: e.target.value })
                      }
                    />
                  </label>

                  <label>
                    Confirm New Password *
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Confirm password"
                      value={forgotForm.confirmPassword}
                      onChange={(e) =>
                        setForgotForm({ ...forgotForm, confirmPassword: e.target.value })
                      }
                    />
                  </label>
                </div>

                {forgotError && <div className="error-box">{forgotError}</div>}

                {forgotSuccess && (
                  <div
                    style={{
                      background: '#f0fdf4',
                      border: '1.5px solid #16a34a',
                      borderRadius: 10,
                      padding: 12,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#14532d' }}>
                      ✓ {forgotSuccess}
                    </div>
                    <button
                      type="button"
                      className="primary"
                      style={{ marginTop: 10, width: '100%' }}
                      onClick={() => setActiveTab('login')}
                    >
                      Proceed to Sign In with Updated Password →
                    </button>
                  </div>
                )}

                {resetUrl && (
                  <div style={{ marginTop: 4 }}>
                    <Link href={resetUrl} className="auth-link">
                      Or open token reset page →
                    </Link>
                  </div>
                )}

                <button type="submit" className="auth-submit" disabled={forgotLoading}>
                  {forgotLoading ? 'Updating Password…' : 'Reset Password for User ID'}
                </button>
              </form>

              <div className="auth-footer" style={{ marginTop: 16, paddingTop: 14 }}>
                Remembered your credentials?{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className="auth-link"
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
                >
                  ← Back to Sign In
                </button>
              </div>
            </>
          )}

          <div className="auth-security-badge" style={{ marginTop: 14 }}>
            <span>🔒 Protected with scrypt password hashing &amp; 6-tier role-based access control</span>
          </div>
        </div>
      </section>
    </main>
  );
}
