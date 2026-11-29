'use client';

import { useERP } from '../_components/ModulePage';
import Link from 'next/link';
import { useState } from 'react';

const ROLE_OPTIONS = [
  { value: 'Super Admin', label: '👑 Super Admin (UCON-SA)', prefix: 'SA' },
  { value: 'MD', label: '🏛️ Managing Director / MD (UCON-MD)', prefix: 'MD' },
  { value: 'DIRECTOR', label: '📊 Director (UCON-DIR)', prefix: 'DIR' },
  { value: 'PURCHASE_MANAGER', label: '🛒 Purchase Manager (UCON-PUR)', prefix: 'PUR' },
  { value: 'PRODUCTION_STAFF', label: '⚙️ Production Staff (UCON-PRD)', prefix: 'PRD' },
  { value: 'DOCUMENT_ADMIN', label: '📄 Document Admin (UCON-DOC)', prefix: 'DOC' },
];

const RBAC_MATRIX = [
  {
    role: 'Super Admin',
    userId: 'UCON-SA-001',
    holder: 'Kanishkrivith S',
    email: 'kanishkrivith@gmail.com',
    scope: 'Full System Control, User Activation, Role Assignment & All 13 ERP Modules',
    modules: 'Command Center, CAPEX, 535 Docs, Inward/Outward, POs, 15-Stage Prod, Tally XML, Admin',
  },
  {
    role: 'MD (Managing Director)',
    userId: 'UCON-MD-001',
    holder: 'Managing Director (UCON)',
    email: 'md@ucon.co.in',
    scope: 'Executive Unit Oversight, Total CAPEX Investment (₹58.37L), Costing & Financial Approval',
    modules: 'Command Center, Machines & CAPEX, Monthly Costing, Tally Export, PO vs. Invoice Audit',
  },
  {
    role: 'DIRECTOR',
    userId: 'UCON-DIR-001',
    holder: 'Plant Director (UCON)',
    email: 'director@ucon.co.in',
    scope: 'Plant Operations, CAPEX Machinery Verification, Vendor Rates & Production Yield',
    modules: 'Command Center, Machines & CAPEX, Vendor Directory, Routing & Flow, Monthly Costing',
  },
  {
    role: 'PURCHASE_MANAGER',
    userId: 'UCON-PUR-001',
    holder: 'Purchase & Procurement Head',
    email: 'purchase@ucon.co.in',
    scope: '193 Purchase Orders, 44 Registered Vendors, Subcontract Rates & Supplier Invoices',
    modules: 'Purchase & Vendors, Vendor Master Directory, Material & CNC Stock Flow, PO vs. Invoice',
  },
  {
    role: 'PRODUCTION_STAFF',
    userId: 'UCON-PRD-001',
    holder: 'Logesh K',
    email: 'logesh71994@gmail.com',
    scope: '15-Stage Manufacturing Execution, Daily Logs, Tool Life & 6-Tier Heat Lot Traceability',
    modules: 'Production (15 Stages), Inward/Outward & Heat Lot Traceability, Inventory, Tools',
  },
  {
    role: 'DOCUMENT_ADMIN',
    userId: 'UCON-DOC-001',
    holder: 'Vaitheeswaran S',
    email: 'equiments@ucon.co.in',
    scope: '535 Scanned Documents Vault, OCR Extraction, PO Comparison & Tally Prime Vouchers',
    modules: 'Documents & OCR, 535 Scanned Docs vs. PO Compare, Inward/Outward Registry, Tally XML',
  },
];

export default function AdminPage() {
  const { data, loading, reload } = useERP('admin');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ id: string; userCode: string; name: string } | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('admin123');

  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    userCode: '',
    requestedRole: 'PRODUCTION_STAFF',
    password: 'admin123',
  });

  const users = data?.users || [];
  const audit = data?.audit || [];

  async function updateStatus(userId: string, status: string) {
    setSubmitting(true);
    setMessage('');
    try {
      const res = await fetch('/api/erp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resource: 'user_status', userId, status }),
      });
      const x = await res.json();
      if (!res.ok) {
        setMessage(`Error: ${x.error || 'Failed to update user'}`);
      } else {
        setMessage(`User status updated to ${status}.`);
        reload();
      }
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(userId: string, newRole: string) {
    setSubmitting(true);
    setMessage('');
    try {
      const res = await fetch('/api/erp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'user_status',
          action: 'update_role',
          userId,
          role: newRole,
        }),
      });
      const x = await res.json();
      if (!res.ok) {
        setMessage(`Error: ${x.error || 'Failed to update role'}`);
      } else {
        setMessage(`Updated user role to ${newRole}.`);
        reload();
      }
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setSubmitting(true);
    setMessage('');
    try {
      const res = await fetch('/api/erp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'user_status',
          action: 'reset_password',
          userId: resetTarget.id,
          newPassword: newPasswordInput,
        }),
      });
      const x = await res.json();
      if (!res.ok) {
        setMessage(`Error: ${x.error || 'Failed to reset password'}`);
      } else {
        setMessage(
          `Password for ${resetTarget.name} (User ID: ${resetTarget.userCode}) updated to '${newPasswordInput}'.`
        );
        setResetTarget(null);
        reload();
      }
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...createForm,
          confirmPassword: createForm.password,
        }),
      });
      const x = await res.json();
      if (!res.ok) {
        setMessage(`Error: ${x.error || 'Failed to create role user'}`);
      } else {
        setMessage(x.message || 'Role-based user and User ID created.');
        setCreateForm({
          name: '',
          email: '',
          userCode: '',
          requestedRole: 'PRODUCTION_STAFF',
          password: 'admin123',
        });
        setShowCreateForm(false);
        reload();
      }
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page">
      <div className="section-intro">
        <div>
          <div className="eyebrow">SECURITY, USER IDs &amp; ROLE-BASED ACCESS CONTROL</div>
          <h1>Super Admin Controls &amp; Role-Based User IDs</h1>
          <p>
            Manage all role-based ERP users, official User IDs (<code>UCON-SA-001</code> to{' '}
            <code>UCON-DOC-001</code>), passwords, module permissions, and system audit logs.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Link
            href="/login"
            className="ghost"
            style={{ textDecoration: 'none', fontWeight: 700, fontSize: 12 }}
          >
            🔑 Open Front Page Login / Register Portal
          </Link>
          <button
            type="button"
            className="primary"
            onClick={() => setShowCreateForm(!showCreateForm)}
          >
            {showCreateForm ? '✕ Close Form' : '+ Create Role User & User ID'}
          </button>
          <button className="ghost" onClick={reload}>
            ↻ Refresh
          </button>
        </div>
      </div>

      {/* KPI Banner */}
      <div className="stats-grid" style={{ marginBottom: 16 }}>
        <div className="stat-card" style={{ borderLeft: '4px solid var(--navy)' }}>
          <div className="stat-label">TOTAL REGISTERED USERS</div>
          <div className="stat-value">{loading ? '…' : users.length}</div>
          <div className="stat-sub">All assigned unique UCON User IDs</div>
        </div>
        <div className="stat-card" style={{ borderLeft: '4px solid #16a34a' }}>
          <div className="stat-label">ACTIVE ROLE ACCOUNTS</div>
          <div className="stat-value" style={{ color: '#15803d' }}>
            {loading ? '…' : users.filter((u: any) => u.account_status === 'ACTIVE').length}
          </div>
          <div className="stat-sub">Ready for User ID or Email login</div>
        </div>
        <div className="stat-card" style={{ borderLeft: '4px solid #2563eb' }}>
          <div className="stat-label">OPERATIONAL ROLES</div>
          <div className="stat-value" style={{ color: '#1d4ed8' }}>6 Tiers</div>
          <div className="stat-sub">Super Admin · MD · Director · Purchase · Prod · Doc</div>
        </div>
        <div className="stat-card" style={{ borderLeft: '4px solid #d97706' }}>
          <div className="stat-label">STANDARD ROLE PASSWORD</div>
          <div className="stat-value" style={{ color: '#b45309', fontFamily: 'monospace' }}>
            admin123
          </div>
          <div className="stat-sub">Or reset via Front Page Forgot Password</div>
        </div>
      </div>

      {message && (
        <div
          className={message.startsWith('Error') ? 'error-box' : 'notice'}
          style={{ marginBottom: 16 }}
        >
          {message}
        </div>
      )}

      {/* Collapsible Create Role-Based User Form */}
      {showCreateForm && (
        <form
          className="form-card"
          onSubmit={handleCreateUser}
          style={{ marginBottom: 18, border: '1.5px solid #93c5fd', background: '#f8fafc' }}
        >
          <h3>Create New Role-Based User &amp; User ID</h3>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
            <label>
              Operational Role *
              <select
                value={createForm.requestedRole}
                onChange={(e) =>
                  setCreateForm({ ...createForm, requestedRole: e.target.value })
                }
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              User ID (Auto if blank)
              <input
                placeholder="e.g. UCON-PRD-002"
                value={createForm.userCode}
                onChange={(e) =>
                  setCreateForm({ ...createForm, userCode: e.target.value.toUpperCase() })
                }
              />
            </label>
            <label>
              Full Name *
              <input
                required
                placeholder="e.g. Suresh M"
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              />
            </label>
            <label>
              Email Address *
              <input
                type="email"
                required
                placeholder="suresh@ucon.co.in"
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
              />
            </label>
            <label>
              Initial Password *
              <input
                type="text"
                required
                minLength={6}
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
              />
            </label>
          </div>
          <div>
            <button className="primary" type="submit" disabled={submitting}>
              {submitting ? 'Creating…' : 'Create & Activate Role User'}
            </button>
          </div>
        </form>
      )}

      {/* Inline Password Reset Modal / Banner */}
      {resetTarget && (
        <form
          className="form-card"
          onSubmit={handleResetPassword}
          style={{
            marginBottom: 18,
            border: '1.5px solid #16a34a',
            background: '#f0fdf4',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3>
              Reset Password for {resetTarget.name} (User ID: <code>{resetTarget.userCode}</code>)
            </h3>
            <button type="button" className="ghost" onClick={() => setResetTarget(null)}>
              Cancel
            </button>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', maxWidth: 460 }}>
            <label style={{ flex: 1 }}>
              New Password (min 6 characters)
              <input
                type="text"
                required
                minLength={6}
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
              />
            </label>
            <button className="primary" type="submit" disabled={submitting}>
              Save New Password
            </button>
          </div>
        </form>
      )}

      {/* Users Management Table */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>System Users, Official User IDs &amp; Roles</h2>
            <small className="muted">
              Every user can sign in on the front page using either their <b>User ID</b> or{' '}
              <b>Email Address</b>
            </small>
          </div>
        </div>

        {loading ? (
          <div className="empty">Loading users…</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>User ID (Login ID)</th>
                  <th>Name</th>
                  <th>Email Address</th>
                  <th>Operational Role</th>
                  <th>Department &amp; Scope</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.length ? (
                  users.map((u: any) => (
                    <tr key={u.id}>
                      <td>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontWeight: 900,
                            fontSize: 12,
                            padding: '4px 8px',
                            borderRadius: 6,
                            background: '#0b2345',
                            color: '#fde047',
                          }}
                        >
                          {u.user_code || 'UCON-USR'}
                        </span>
                      </td>
                      <td>
                        <b>{u.name}</b>
                        {u.designation && (
                          <div style={{ fontSize: 10, color: '#64748b' }}>{u.designation}</div>
                        )}
                      </td>
                      <td>
                        <code>{u.email}</code>
                      </td>
                      <td>
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          disabled={submitting}
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: '#f8fafc',
                          }}
                        >
                          <option value="Super Admin">Super Admin</option>
                          <option value="MD">MD (Managing Director)</option>
                          <option value="DIRECTOR">DIRECTOR</option>
                          <option value="PURCHASE_MANAGER">PURCHASE_MANAGER</option>
                          <option value="PRODUCTION_STAFF">PRODUCTION_STAFF</option>
                          <option value="DOCUMENT_ADMIN">DOCUMENT_ADMIN</option>
                        </select>
                      </td>
                      <td style={{ fontSize: 11, color: '#475569' }}>
                        {u.department || 'Standard ERP Operations'}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            u.account_status === 'ACTIVE'
                              ? 'green'
                              : u.account_status === 'PENDING'
                              ? 'amber'
                              : 'red'
                          }`}
                        >
                          {u.account_status}
                        </span>
                      </td>
                      <td>
                        {u.last_login_at
                          ? new Date(u.last_login_at).toLocaleDateString()
                          : 'Ready'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="ghost"
                            style={{ padding: '4px 8px', fontSize: 11 }}
                            onClick={() => {
                              setResetTarget({
                                id: u.id,
                                userCode: u.user_code || u.email,
                                name: u.name,
                              });
                              setNewPasswordInput('admin123');
                            }}
                          >
                            Reset Pass
                          </button>
                          {u.account_status !== 'ACTIVE' && (
                            <button
                              className="ghost"
                              style={{ padding: '4px 8px', fontSize: 11, color: 'var(--green)' }}
                              disabled={submitting}
                              onClick={() => updateStatus(u.id, 'ACTIVE')}
                            >
                              Activate
                            </button>
                          )}
                          {u.account_status === 'ACTIVE' && (
                            <button
                              className="danger"
                              style={{ padding: '4px 8px', fontSize: 11 }}
                              disabled={submitting}
                              onClick={() => updateStatus(u.id, 'DEACTIVATED')}
                            >
                              Deactivate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8}>
                      <div className="empty">No users found.</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Role-Based Access Control (RBAC) Reference Matrix */}
      <section className="panel" style={{ marginTop: 20 }}>
        <div className="panel-head">
          <div>
            <h2>Role-Based User ID &amp; Module Permissions Matrix</h2>
            <small className="muted">
              Complete credential and access breakdown across all 6 UCON Wedge ERP operational roles
            </small>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Role Tier</th>
                <th>Official User ID</th>
                <th>Assigned User</th>
                <th>Registered Email</th>
                <th>Operational Responsibility</th>
                <th>Authorized ERP Modules</th>
              </tr>
            </thead>
            <tbody>
              {RBAC_MATRIX.map((r) => (
                <tr key={r.userId}>
                  <td>
                    <b>{r.role}</b>
                  </td>
                  <td>
                    <code
                      style={{
                        fontWeight: 900,
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        padding: '3px 7px',
                        borderRadius: 5,
                      }}
                    >
                      {r.userId}
                    </code>
                  </td>
                  <td>
                    <b>{r.holder}</b>
                  </td>
                  <td>{r.email}</td>
                  <td>{r.scope}</td>
                  <td style={{ color: '#15803d', fontWeight: 600 }}>{r.modules}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit Log Table */}
      <section className="panel" style={{ marginTop: 20 }}>
        <div className="panel-head">
          <div>
            <h2>System Audit Trail</h2>
            <small className="muted">Immutable log of system changes and user actions</small>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Entity</th>
                <th>Action</th>
                <th>User</th>
                <th>Changes</th>
              </tr>
            </thead>
            <tbody>
              {audit.length ? (
                audit.map((al: any) => {
                  const displayValue =
                    typeof al.new_value === 'object'
                      ? JSON.stringify(al.new_value)
                      : typeof al.old_value === 'object'
                      ? JSON.stringify(al.old_value)
                      : String(al.new_value || al.old_value || '—');
                  return (
                    <tr key={al.id}>
                      <td>
                        <b>{new Date(al.changed_at).toLocaleString()}</b>
                      </td>
                      <td>
                        <span className="badge">{al.entity_type}</span>
                      </td>
                      <td>
                        <b>{al.action}</b>
                      </td>
                      <td>
                        {al.user_name
                          ? `${al.user_name} (${al.user_code || ''})`
                          : 'System'}
                      </td>
                      <td
                        style={{
                          maxWidth: 320,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        <code>{displayValue}</code>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5}>
                    <div className="empty">No audit events recorded yet.</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
