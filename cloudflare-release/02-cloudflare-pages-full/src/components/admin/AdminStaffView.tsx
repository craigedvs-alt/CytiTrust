import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  bankingApi,
  type AuthUserSummary,
  type BankRole,
} from '../../lib/bankingApi';

interface AdminStaffViewProps {
  isSuperAdmin: boolean;
  currentUserId: string;
}

const ROLE_OPTIONS: Array<{ value: BankRole; label: string }> = [
  { value: 'customer', label: 'Customer' },
  { value: 'support_officer', label: 'Support Officer' },
  { value: 'operations_admin', label: 'Operations Administrator' },
  { value: 'transaction_approver', label: 'Transaction Approver' },
  { value: 'auditor', label: 'Auditor' },
  { value: 'super_admin', label: 'Client Super Administrator' },
];

export function AdminStaffView({ isSuperAdmin, currentUserId }: AdminStaffViewProps) {
  const [staff, setStaff] = useState<AuthUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<BankRole>('operations_admin');
  const [submitting, setSubmitting] = useState(false);

  const loadStaff = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await bankingApi.listStaffDirectory(false);
      setStaff(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff directory.');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  async function handleProvision(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const created = await bankingApi.provisionStaffMember({
        email: newEmail.trim(),
        full_name: newName.trim(),
        role: newRole,
      });
      setFeedback(`Assigned ${created.role_display} role to ${created.email}.`);
      setShowModal(false);
      setNewEmail('');
      setNewName('');
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign staff role.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(member: AuthUserSummary, role: BankRole) {
    setError(null);
    setFeedback(null);
    try {
      const updated = await bankingApi.updateStaffRole(member.id, { role });
      setFeedback(`Updated ${updated.email} to ${updated.role_display}.`);
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  }

  if (!isSuperAdmin) {
    return (
      <div className="flex-1 p-6">
        <div className="max-w-lg bg-[#111827] border border-[#1E293B] rounded-md p-6 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <span>Client Super Administrator Required</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Staff provisioning and banking role assignment are restricted exclusively to the Client Super Administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Staff &amp; Role Permissions</h2>
          <p className="text-xs text-slate-400">
            Assign explicit operational roles for maker-checker separation across staff users.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8]"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Assign Staff Role</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-950/60 border border-red-900/70 text-xs text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 rounded-md bg-emerald-950/50 border border-emerald-800/60 text-xs text-emerald-300">
          {feedback}
        </div>
      )}

      <div className="bg-[#111827] border border-[#1E293B] rounded-md overflow-auto">
        {loading ? (
          <div className="p-6 text-xs text-slate-400">Loading staff directory...</div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400">
                <th className="py-2.5 px-4">Staff Member</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Assigned Role</th>
                <th className="py-2.5 px-4 text-right">Change Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {staff.map((member) => (
                <tr key={member.id} className="hover:bg-[#0F172A]/60">
                  <td className="py-3 px-4 font-semibold text-white">
                    <span className="inline-flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#C5A46D]" aria-hidden="true" />
                      <span>{member.full_name || 'Staff Member'}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-300">{member.email}</td>
                  <td className="py-3 px-4 text-[#38BDF8] font-semibold">
                    {member.role_display}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <select
                      aria-label={`Change role for ${member.email}`}
                      disabled={member.id === currentUserId}
                      value={member.role}
                      onChange={(e) => void handleRoleChange(member, e.target.value as BankRole)}
                      className="h-8 px-2.5 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white disabled:opacity-50"
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={handleProvision}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111827] border border-[#1E293B] rounded-lg max-w-md w-full p-6 space-y-4 text-slate-100"
          >
            <h3 className="text-base font-semibold text-white">Provision or Elevate Staff User</h3>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Google Sign-In Email</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="staff.member@example.com"
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Banking Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as BankRole)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              >
                {ROLE_OPTIONS.filter((r) => r.value !== 'customer').map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs rounded bg-[#1E293B] text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold rounded bg-[#2563EB] text-white"
              >
                {submitting ? 'Saving...' : 'Assign Role'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
