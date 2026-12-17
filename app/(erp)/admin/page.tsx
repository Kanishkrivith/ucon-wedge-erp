'use client';
import { useERP } from '../_components/ModulePage';
import { useState } from 'react';

const ROLE_LABELS: Record<string, string> = {
  'Super Admin': 'Super Admin (Full Control)',
  MD: 'MD (Executive Management)',
  DIRECTOR: 'Director (Management)',
  PLANT_MANAGER: 'Plant Manager',
  PURCHASE_MANAGER: 'Purchase Manager',
  PRODUCTION_STAFF: 'Production Staff',
  STORE_INCHARGE: 'Store In-Charge',
  QUALITY_ENGINEER: 'Quality Engineer',
  DOCUMENT_ADMIN: 'Document Admin',
  ACCOUNTS_ADMIN: 'Accounts Admin',
};

const DESIGNATION_SUGGESTIONS = [
  'Managing Director',
  'Director',
  'Plant Manager',
  'Production Manager',
  'Production Engineer',
  'Production Supervisor',
  'Purchase Manager',
  'Store In-Charge',
  'Quality Engineer',
  'Document & Accounts Admin',
  'Accounts Manager',
  'Super Admin',
];

export default function AdminPage() {
  const { data, loading, reload } = useERP('admin');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  // Role & Designation Editor state
  const [editingUser, setEditingUser] = useState<any>(null);
  const [editForm, setEditForm] = useState({
    userId: '',
    name: '',
    role: '',
    designation: '',
    department: '',
  });

  const users = data?.users || [];
  const audit = data?.audit || [];
  const availableRoles: string[] = data?.availableRoles || Object.keys(ROLE_LABELS);

  function openEditUser(u: any) {
    setEditingUser(u);
    setEditForm({
      userId: u.id,
      name: u.name || '',
      role: u.role || 'PRODUCTION_STAFF',
      designation: u.designation || '',
      department: u.department || '',
    });
    setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveUserRoleAndDesignation(e: React.FormEvent) {
    e.preventDefault();
    if (!editForm.userId || !editForm.role) return;
    setSubmitting(true);
    setMessage('');
    try {
      const res = await fetch('/api/erp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'user_update',
          ...editForm,
        }),
      });
      const x = await res.json();
      if (!res.ok) {
        setMessage(`Error: ${x.error || 'Failed to update role & designation'}`);
      } else {
        setMessage(`Updated ${editForm.name}: Role set to "${editForm.role}" & Designation set to "${editForm.designation || editForm.role}".`);
        setEditingUser(null);
        reload();
      }
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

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
        setMessage(`User account status updated to ${status}.`);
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
          <div className="eyebrow">SECURITY &amp; SYSTEM CONTROL</div>
          <h1>Super Admin Controls</h1>
          <p>Manage user activation, assign or update system roles, designations, departments, and monitor full audit logging.</p>
        </div>
        <button className="ghost" onClick={reload}>Refresh</button>
      </div>

      {message && (
        <div className={message.startsWith('Error') ? 'error-box' : 'notice'} style={{ marginBottom: 16 }}>
          {message}
        </div>
      )}

      {/* Inline Edit Role & Designation Panel */}
      {editingUser && (
        <form
          onSubmit={saveUserRoleAndDesignation}
          className="panel"
          style={{ marginBottom: 18, border: '2px solid #0b2345', background: '#f8fbff' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <div className="eyebrow" style={{ color: '#1d4ed8' }}>EDIT ACCESS ROLE &amp; DESIGNATION</div>
              <h2 style={{ margin: 0, fontSize: 17 }}>
                Update Profile for {editingUser.name} ({editingUser.email})
              </h2>
            </div>
            <button type="button" className="ghost" onClick={() => setEditingUser(null)}>
              Cancel ✕
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 12 }}>
            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Full Name
              <input
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                style={{ width: '100%', padding: 9, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>

            <label style={{ fontSize: 12, fontWeight: 750 }}>
              System Access Role *
              <select
                required
                value={editForm.role}
                onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                style={{ width: '100%', padding: 9, borderRadius: 7, border: '1.5px solid #0b2345', marginTop: 4, background: '#fff', fontWeight: 700 }}
              >
                {availableRoles.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role] || role}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Designation (Title Shown on Profile) *
              <input
                required
                list="ucon-designations-list"
                value={editForm.designation}
                onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                placeholder="e.g. Production Manager / Plant Head"
                style={{ width: '100%', padding: 9, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
              <datalist id="ucon-designations-list">
                {DESIGNATION_SUGGESTIONS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </label>

            <label style={{ fontSize: 12, fontWeight: 750 }}>
              Department / Scope
              <input
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                placeholder="e.g. Production & Shopfloor"
                style={{ width: '100%', padding: 9, borderRadius: 7, border: '1px solid #cbd5e1', marginTop: 4, background: '#fff' }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="primary" disabled={submitting}>
              {submitting ? 'Saving Changes…' : 'Save Role & Designation'}
            </button>
            <button type="button" className="ghost" onClick={() => setEditingUser(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Users Management */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>System Users, Designations &amp; Roles</h2>
            <small className="muted">Change any user&apos;s designation, system role, or approval status whenever required</small>
          </div>
        </div>

        {loading ? (
          <div className="empty">Loading users…</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead className="navy-head">
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Designation &amp; Department</th>
                  <th>System Role</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.length ? (
                  users.map((u: any) => (
                    <tr key={u.id} style={{ background: editingUser?.id === u.id ? '#eff6ff' : undefined }}>
                      <td>
                        <b>{u.name}</b>
                        {u.user_code && <div style={{ fontSize: 10, color: '#64748b' }}><code>{u.user_code}</code></div>}
                      </td>
                      <td>{u.email}</td>
                      <td style={{ whiteSpace: 'normal', minWidth: 180 }}>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>{u.designation || '—'}</div>
                        {u.department && <div style={{ fontSize: 10.5, color: '#64748b' }}>{u.department}</div>}
                      </td>
                      <td>
                        <span className="badge">{ROLE_LABELS[u.role] ? u.role : u.role}</span>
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
                      <td>{u.last_login_at ? new Date(u.last_login_at).toLocaleDateString() : 'Never'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="ghost"
                            style={{ padding: '4px 9px', fontSize: 11, fontWeight: 750, borderColor: '#93c5fd', color: '#1d4ed8', background: '#eff6ff' }}
                            disabled={submitting}
                            onClick={() => openEditUser(u)}
                          >
                            Edit Role / Designation
                          </button>

                          {u.account_status !== 'ACTIVE' && (
                            <button
                              type="button"
                              className="ghost"
                              style={{ padding: '4px 8px', fontSize: 11, color: 'var(--green)' }}
                              disabled={submitting}
                              onClick={() => updateStatus(u.id, 'ACTIVE')}
                            >
                              Approve
                            </button>
                          )}
                          {u.account_status === 'ACTIVE' && (
                            <button
                              type="button"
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
                    <td colSpan={7}><div className="empty">No users found.</div></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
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
                      <td><b>{new Date(al.changed_at).toLocaleString()}</b></td>
                      <td><span className="badge">{al.entity_type}</span></td>
                      <td><b>{al.action}</b></td>
                      <td>{al.user_name || 'System'}</td>
                      <td style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <code>{displayValue}</code>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5}><div className="empty">No audit events recorded yet.</div></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
