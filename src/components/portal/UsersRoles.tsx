import React, { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  Shield,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import {
  AuthUser,
  PermissionKey,
  PortalUserRecord,
  UserRole,
} from '../../types';
import {
  ALL_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  apiClient,
} from '../../services/apiClient';
import { ConfirmModal } from '../ConfirmModal';

interface UsersRolesProps {
  currentUser: AuthUser;
  users: PortalUserRecord[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const ROLE_OPTIONS: { value: UserRole; label: string; badge: string }[] = [
  { value: 'super_admin', label: 'Super Admin', badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  { value: 'manager', label: 'Manager', badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  { value: 'billing', label: 'Billing', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  { value: 'support', label: 'Support', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { value: 'viewer', label: 'Viewer', badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
];

const PERM_LABELS: Record<PermissionKey, string> = {
  dashboard: 'Dashboard',
  clients: 'Clients & Services',
  renewals: 'Renewals & Alerts',
  quotations: 'Quotations Queue',
  invoices: 'GST Billing',
  settings: 'Business Settings',
  users: 'Users & Roles',
  setup: 'Hostinger Setup',
};

export function UsersRoles({
  currentUser,
  users,
  onRefresh,
  onToast,
}: UsersRolesProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PortalUserRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PortalUserRecord | null>(null);

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('manager');
  const [permissions, setPermissions] = useState<PermissionKey[]>([
    ...ROLE_DEFAULT_PERMISSIONS.manager,
  ]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const openCreate = () => {
    setEditing(null);
    setUsername('');
    setFullName('');
    setPassword('');
    setRole('manager');
    setPermissions([...ROLE_DEFAULT_PERMISSIONS.manager]);
    setIsActive(true);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (u: PortalUserRecord) => {
    setEditing(u);
    setUsername(u.username);
    setFullName(u.full_name);
    setPassword('');
    setRole(u.role);
    setPermissions([...u.permissions]);
    setIsActive(u.is_active);
    setFormError('');
    setModalOpen(true);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setPermissions([...ROLE_DEFAULT_PERMISSIONS[nextRole]]);
  };

  const togglePerm = (perm: PermissionKey) => {
    if (role === 'super_admin') return;
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      await apiClient.saveUser({
        id: editing?.id,
        username,
        full_name: fullName,
        role,
        permissions: role === 'super_admin' ? [...ALL_PERMISSIONS] : permissions,
        is_active: isActive,
        password: password.trim() || undefined,
      });
      setModalOpen(false);
      await onRefresh();
      onToast(editing ? 'User privileges updated.' : 'New user account created.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: PortalUserRecord) => {
    if (u.id === currentUser.id) {
      onToast('You cannot disable your own active session.');
      return;
    }
    try {
      await apiClient.saveUser({
        id: u.id,
        username: u.username,
        full_name: u.full_name,
        role: u.role,
        permissions: u.permissions,
        is_active: !u.is_active,
      });
      await onRefresh();
      onToast(u.is_active ? `${u.username} disabled.` : `${u.username} reactivated.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-400" />
            Users &amp; Role Privileges
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Control who can access clients, renewals, quotations, GST invoices, and system setup.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add User
        </button>
      </div>

      {/* Users Table */}
      <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1A2845] bg-[#0A1224] text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-5 font-semibold">User</th>
                <th className="py-3.5 px-5 font-semibold">Role</th>
                <th className="py-3.5 px-5 font-semibold">Permissions</th>
                <th className="py-3.5 px-5 font-semibold">Status</th>
                <th className="py-3.5 px-5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16233B] text-sm">
              {users.map((u) => {
                const roleMeta =
                  ROLE_OPTIONS.find((r) => r.value === u.role) || ROLE_OPTIONS[4];
                const isSelf = u.id === currentUser.id;
                return (
                  <tr key={u.id} className="hover:bg-[#101C34] transition-colors">
                    <td className="py-4 px-5">
                      <p className="font-semibold text-white">
                        {u.full_name}
                        {isSelf && (
                          <span className="ml-2 text-[10px] font-mono text-blue-300">(you)</span>
                        )}
                      </p>
                      <p className="text-xs font-mono text-slate-400">@{u.username}</p>
                    </td>
                    <td className="py-4 px-5">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold border ${roleMeta.badge}`}
                      >
                        {roleMeta.label}
                      </span>
                    </td>
                    <td className="py-4 px-5">
                      <p className="text-xs text-slate-300 max-w-xs leading-relaxed">
                        {u.role === 'super_admin'
                          ? 'Full access to all modules'
                          : u.permissions.length > 0
                            ? u.permissions.map((p) => PERM_LABELS[p] || p).join(', ')
                            : 'No modules assigned'}
                      </p>
                    </td>
                    <td className="py-4 px-5">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        disabled={isSelf}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border transition-colors ${
                          u.is_active
                            ? 'text-emerald-300 bg-emerald-950/40 border-emerald-800/50'
                            : 'text-slate-400 bg-slate-900 border-slate-700'
                        } ${isSelf ? 'opacity-70 cursor-default' : 'hover:opacity-85'}`}
                      >
                        {u.is_active ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <UserX className="w-3.5 h-3.5" />
                        )}
                        {u.is_active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                    <td className="py-4 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#14223D] hover:bg-[#1D3157] rounded-md mr-2"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-300 bg-red-950/40 hover:bg-red-900/50 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-[#0D1629] border border-[#1E2D4A] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-bold text-white">
                {editing ? `Edit User · @${editing.username}` : 'Create Admin Portal User'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {!editing && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g., priya_ops"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Priya Venkatesh"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {editing ? 'Reset Password (leave blank to keep current)' : 'Password * (min 8 chars)'}
                </label>
                <input
                  type="password"
                  required={!editing}
                  minLength={editing ? 0 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Role Preset
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      disabled={editing?.id === currentUser.id}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-4 h-4 rounded border-[#223455] accent-blue-600"
                    />
                    Account Active
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Module Permissions
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_PERMISSIONS.map((perm) => {
                    const checked = role === 'super_admin' || permissions.includes(perm);
                    return (
                      <label
                        key={perm}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs transition-colors ${
                          checked
                            ? 'bg-blue-600/15 border-blue-500/40 text-blue-200'
                            : 'bg-[#080F1E] border-[#1E2D4A] text-slate-400'
                        } ${role === 'super_admin' ? 'opacity-70 cursor-default' : 'cursor-pointer'}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={role === 'super_admin'}
                          onChange={() => togglePerm(perm)}
                          className="accent-blue-600"
                        />
                        {PERM_LABELS[perm]}
                      </label>
                    );
                  })}
                </div>
              </div>

              {formError && (
                <p className="text-xs text-red-300 bg-red-950/40 border border-red-900/60 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete user @${deleteTarget?.username}?`}
        message="This removes the account and invalidates any active sessions immediately."
        confirmLabel="Delete User"
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await apiClient.deleteUser(deleteTarget.id);
            setDeleteTarget(null);
            await onRefresh();
            onToast('User account deleted.');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Unable to delete user.');
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
