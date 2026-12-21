import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Search,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  bankingApi,
  formatMoneyString,
  type BankAccountRecord,
  type CustomerProfileData,
} from '../../lib/bankingApi';
import { AdminCreditDebitModal } from './AdminCreditDebitModal';

interface AdminCustomersViewProps {
  canEdit: boolean;
  initiatorEmail: string;
}

export function AdminCustomersView({ canEdit, initiatorEmail }: AdminCustomersViewProps) {
  const [customers, setCustomers] = useState<CustomerProfileData[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCustomer, setSelectedCustomer] = useState<CustomerProfileData | null>(null);
  const [customerAccounts, setCustomerAccounts] = useState<BankAccountRecord[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createName, setCreateName] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createAddress, setCreateAddress] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  const [creditDebitTarget, setCreditDebitTarget] = useState<{
    account: BankAccountRecord;
    mode: 'credit' | 'debit';
  } | null>(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await bankingApi.listAdminCustomers({
        page,
        search: search.trim() || undefined,
        is_active: activeFilter === 'all' ? undefined : activeFilter,
      });
      setCustomers(res.results);
      setTotalCount(res.count);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, [page, search, activeFilter]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  async function inspectCustomer(cust: CustomerProfileData) {
    setSelectedCustomer(cust);
    setAccountsLoading(true);
    try {
      const accs = await bankingApi.listAdminAccounts({ customer_id: cust.id });
      setCustomerAccounts(accs);
    } catch {
      setCustomerAccounts([]);
    } finally {
      setAccountsLoading(false);
    }
  }

  async function handleCreateCustomer(e: FormEvent) {
    e.preventDefault();
    if (savingCustomer) return;
    setError(null);
    setSavingCustomer(true);
    try {
      await bankingApi.createAdminCustomer({
        email: createEmail.trim(),
        full_name: createName.trim(),
        phone: createPhone.trim(),
        address: createAddress.trim(),
      });
      setShowCreateModal(false);
      setCreateEmail('');
      setCreateName('');
      setCreatePhone('');
      setCreateAddress('');
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create customer.');
    } finally {
      setSavingCustomer(false);
    }
  }

  async function handleToggleActive(cust: CustomerProfileData) {
    setError(null);
    try {
      const updated = await bankingApi.toggleAdminCustomerActive(cust.id, !cust.is_active);
      setCustomers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (selectedCustomer?.id === updated.id) {
        setSelectedCustomer(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update customer status.');
    }
  }

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Left List */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative w-full sm:w-72">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search customer #, name, email..."
                className="w-full h-9 pl-9 pr-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <select
              aria-label="Filter customer status"
              value={activeFilter}
              onChange={(e) => {
                setPage(1);
                setActiveFilter(e.target.value);
              }}
              className="h-9 px-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white focus:outline-none focus:border-[#38BDF8]"
            >
              <option value="all">All Customers ({totalCount})</option>
              <option value="true">Active Only</option>
              <option value="false">Deactivated Only</option>
            </select>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Register Customer</span>
            </button>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-md bg-red-950/60 border border-red-900/70 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="flex-1 bg-[#111827] border border-[#1E293B] rounded-md overflow-auto">
          {loading ? (
            <div className="p-6 text-xs text-slate-400">Loading customer directory...</div>
          ) : customers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No matching customers found.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400">
                  <th className="py-2.5 px-4">Customer #</th>
                  <th className="py-2.5 px-4">Name &amp; Email</th>
                  <th className="py-2.5 px-4">Accounts</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {customers.map((cust) => (
                  <tr
                    key={cust.id}
                    className={`hover:bg-[#0F172A]/60 ${
                      selectedCustomer?.id === cust.id ? 'bg-[#1E293B]/60' : ''
                    }`}
                  >
                    <td className="py-3 px-4 font-mono text-white whitespace-nowrap">
                      {cust.customer_number}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-white">{cust.full_name || '—'}</p>
                      <p className="text-slate-400 font-mono text-[11px]">{cust.email}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-300">
                      {cust.accounts_count ?? 0}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          cust.is_active ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {cust.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void inspectCustomer(cust)}
                        className="px-2.5 py-1 rounded bg-[#1E293B] text-slate-200 hover:bg-slate-700 font-semibold"
                      >
                        Inspect
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(cust)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#1E293B] text-slate-300 hover:text-white hover:bg-[#0F172A]"
                        >
                          {cust.is_active ? (
                            <>
                              <UserX className="w-3 h-3 text-red-400" aria-hidden="true" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                              <span>Reactivate</span>
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right Inspection Drawer */}
      {selectedCustomer && (
        <aside className="w-full md:w-[380px] shrink-0 bg-[#0F172A] border-l border-[#1E293B] flex flex-col overflow-y-auto p-5 space-y-5">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#1E293B]">
            <div>
              <p className="font-mono text-xs text-[#C5A46D]">{selectedCustomer.customer_number}</p>
              <h3 className="text-base font-semibold text-white mt-0.5">
                {selectedCustomer.full_name}
              </h3>
              <p className="text-xs font-mono text-slate-400">{selectedCustomer.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCustomer(null)}
              aria-label="Close customer details"
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Phone</span>
              <span className="text-slate-200">{selectedCustomer.phone || 'Not provided'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Address</span>
              <span className="text-slate-200 text-right max-w-[60%]">
                {selectedCustomer.address || 'Not provided'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Registered</span>
              <span className="font-mono text-slate-300">
                {new Date(selectedCustomer.registered_at).toLocaleDateString()}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-400">
              Multi-Currency Accounts
            </h4>
            {accountsLoading ? (
              <p className="text-xs text-slate-400">Loading accounts...</p>
            ) : customerAccounts.length === 0 ? (
              <p className="text-xs text-slate-500">No bank accounts opened for this customer.</p>
            ) : (
              customerAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="bg-[#111827] border border-[#1E293B] rounded-md p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-white font-semibold">{acc.account_number}</span>
                    <span className="font-mono text-[#38BDF8] font-semibold">{acc.currency}</span>
                  </div>
                  <p className="text-lg font-bold font-mono tabular-nums text-white">
                    {formatMoneyString(acc.balance, acc.currency)}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {acc.account_name} · Status:{' '}
                    <span
                      className={
                        acc.status === 'active' ? 'text-emerald-400' : 'text-amber-300'
                      }
                    >
                      {acc.status_display}
                    </span>
                  </p>
                  {canEdit && acc.status === 'active' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setCreditDebitTarget({ account: acc, mode: 'credit' })}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold rounded bg-emerald-600/20 text-emerald-300 border border-emerald-600/30 hover:bg-emerald-600/30"
                      >
                        <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                        <span>Credit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreditDebitTarget({ account: acc, mode: 'debit' })}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold rounded bg-amber-600/20 text-amber-300 border border-amber-600/30 hover:bg-amber-600/30"
                      >
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                        <span>Debit</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Register Customer Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateCustomer}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111827] border border-[#1E293B] rounded-lg max-w-md w-full p-6 space-y-4 text-slate-100"
          >
            <h3 className="text-base font-semibold text-white">Register New Bank Customer</h3>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Full Legal Name</label>
              <input
                type="text"
                required
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Phone</label>
              <input
                type="text"
                value={createPhone}
                onChange={(e) => setCreatePhone(e.target.value)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Address</label>
              <input
                type="text"
                value={createAddress}
                onChange={(e) => setCreateAddress(e.target.value)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 text-xs rounded bg-[#1E293B] text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCustomer}
                className="px-4 py-2 text-xs font-semibold rounded bg-[#2563EB] text-white"
              >
                {savingCustomer ? 'Creating...' : 'Create Customer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {creditDebitTarget && (
        <AdminCreditDebitModal
          account={creditDebitTarget.account}
          mode={creditDebitTarget.mode}
          initiatorEmail={initiatorEmail}
          onClose={() => setCreditDebitTarget(null)}
          onSubmitted={() => {
            if (selectedCustomer) void inspectCustomer(selectedCustomer);
          }}
        />
      )}
    </div>
  );
}
