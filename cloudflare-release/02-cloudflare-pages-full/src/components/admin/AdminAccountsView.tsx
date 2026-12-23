import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Lock,
  Plus,
  Search,
  Unlock,
  XCircle,
} from 'lucide-react';
import {
  bankingApi,
  formatMoneyString,
  type BankAccountRecord,
  type CustomerProfileData,
  type SupportedCurrency,
} from '../../lib/bankingApi';
import { AdminCreditDebitModal } from './AdminCreditDebitModal';

interface AdminAccountsViewProps {
  canEdit: boolean;
  initiatorEmail: string;
}

export function AdminAccountsView({ canEdit, initiatorEmail }: AdminAccountsViewProps) {
  const [accounts, setAccounts] = useState<BankAccountRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerProfileData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showOpenModal, setShowOpenModal] = useState(false);
  const [openCustomerId, setOpenCustomerId] = useState('');
  const [openCurrency, setOpenCurrency] = useState<SupportedCurrency>('USD');
  const [openAccountName, setOpenAccountName] = useState('');
  const [opening, setOpening] = useState(false);

  const [creditDebitTarget, setCreditDebitTarget] = useState<{
    account: BankAccountRecord;
    mode: 'credit' | 'debit';
  } | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await bankingApi.listAdminAccounts({
        search: search.trim() || undefined,
        currency: currencyFilter || undefined,
        status: statusFilter || undefined,
      });
      setAccounts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load bank accounts.');
    } finally {
      setLoading(false);
    }
  }, [search, currencyFilter, statusFilter]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  async function openNewAccountDialog() {
    setShowOpenModal(true);
    if (customers.length === 0) {
      try {
        const res = await bankingApi.listAdminCustomers({ page: 1, is_active: 'true' });
        setCustomers(res.results);
        if (res.results[0]) setOpenCustomerId(res.results[0].id);
      } catch {
        // handled on submit
      }
    }
  }

  async function handleOpenAccount(e: FormEvent) {
    e.preventDefault();
    if (!openCustomerId || opening) return;
    setError(null);
    setOpening(true);
    try {
      const created = await bankingApi.openAdminAccount({
        customer_id: openCustomerId,
        currency: openCurrency,
        account_name: openAccountName.trim() || undefined,
      });
      setShowOpenModal(false);
      setOpenAccountName('');
      setFeedback(`Opened ${created.currency} account ${created.account_number}.`);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open account.');
    } finally {
      setOpening(false);
    }
  }

  async function handleFreeze(acc: BankAccountRecord) {
    setError(null);
    setFeedback(null);
    try {
      const updated = await bankingApi.freezeAdminAccount(
        acc.id,
        'Administrative compliance hold'
      );
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setFeedback(`Account ${acc.account_number} has been frozen.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to freeze account.');
    }
  }

  async function handleUnfreeze(acc: BankAccountRecord) {
    setError(null);
    setFeedback(null);
    try {
      const updated = await bankingApi.unfreezeAdminAccount(acc.id);
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setFeedback(`Account ${acc.account_number} has been reactivated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unfreeze account.');
    }
  }

  async function handleClose(acc: BankAccountRecord) {
    setError(null);
    setFeedback(null);
    try {
      const updated = await bankingApi.closeAdminAccount(acc.id);
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setFeedback(`Account ${acc.account_number} has been closed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close account.');
    }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 p-4 sm:p-6 space-y-4 overflow-hidden">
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
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search account #, customer, email..."
              className="w-full h-9 pl-9 pr-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <select
            aria-label="Filter by currency"
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="h-9 px-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white"
          >
            <option value="">All Currencies</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
          </select>

          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="frozen">Frozen</option>
            <option value="closed">Closed</option>
          </select>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => void openNewAccountDialog()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8]"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Customer Account</span>
          </button>
        )}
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

      <div className="flex-1 bg-[#111827] border border-[#1E293B] rounded-md overflow-auto">
        {loading ? (
          <div className="p-6 text-xs text-slate-400">Loading customer accounts...</div>
        ) : accounts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No bank accounts match your filter criteria.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400">
                <th className="py-2.5 px-4">Account Number</th>
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Currency</th>
                <th className="py-2.5 px-4 text-right">Ledger Balance</th>
                <th className="py-2.5 px-4">Status</th>
                {canEdit && <th className="py-2.5 px-4 text-right">Operations</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {accounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-[#0F172A]/60">
                  <td className="py-3 px-4">
                    <p className="font-mono font-semibold text-white">{acc.account_number}</p>
                    <p className="text-[11px] text-slate-400">{acc.account_name}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-white">{acc.customer_name}</p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {acc.customer_number || acc.customer_email}
                    </p>
                  </td>
                  <td className="py-3 px-4 font-mono text-[#38BDF8] font-semibold">
                    {acc.currency}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white">
                    {formatMoneyString(acc.balance, acc.currency)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-semibold ${
                        acc.status === 'active'
                          ? 'text-emerald-400'
                          : acc.status === 'frozen'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {acc.status_display}
                    </span>
                  </td>
                  {canEdit && (
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      {acc.status === 'active' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setCreditDebitTarget({ account: acc, mode: 'credit' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600/20 text-emerald-300 border border-emerald-600/30 hover:bg-emerald-600/30 font-semibold"
                          >
                            <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                            <span>Credit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreditDebitTarget({ account: acc, mode: 'debit' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600/20 text-amber-300 border border-amber-600/30 hover:bg-amber-600/30 font-semibold"
                          >
                            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                            <span>Debit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleFreeze(acc)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1E293B] text-slate-300 hover:text-white"
                            title="Freeze account"
                          >
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Freeze</span>
                          </button>
                          {acc.balance === '0.00' && (
                            <button
                              type="button"
                              onClick={() => void handleClose(acc)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1E293B] text-red-300 hover:bg-red-950"
                              title="Close zero-balance account"
                            >
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                              <span>Close</span>
                            </button>
                          )}
                        </>
                      )}
                      {acc.status === 'frozen' && (
                        <button
                          type="button"
                          onClick={() => void handleUnfreeze(acc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#2563EB]/20 text-[#38BDF8] border border-[#2563EB]/40 hover:bg-[#2563EB]/30 font-semibold"
                        >
                          <Unlock className="w-3 h-3" aria-hidden="true" />
                          <span>Unfreeze</span>
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Open Account Modal */}
      {showOpenModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowOpenModal(false)}
        >
          <form
            onSubmit={handleOpenAccount}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111827] border border-[#1E293B] rounded-lg max-w-md w-full p-6 space-y-4 text-slate-100"
          >
            <h3 className="text-base font-semibold text-white">Open Multi-Currency Account</h3>
            <p className="text-xs text-slate-400">
              All newly opened accounts initialize at 0.00 balance. Funds enter only via approved credits or transfers.
            </p>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Customer</label>
              <select
                required
                value={openCustomerId}
                onChange={(e) => setOpenCustomerId(e.target.value)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customer_number} — {c.full_name} ({c.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Currency (USD / EUR / GBP)</label>
              <select
                value={openCurrency}
                onChange={(e) => setOpenCurrency(e.target.value as SupportedCurrency)}
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              >
                <option value="USD">USD — US Dollar</option>
                <option value="EUR">EUR — Euro</option>
                <option value="GBP">GBP — British Pound</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Account Label (Optional)</label>
              <input
                type="text"
                value={openAccountName}
                onChange={(e) => setOpenAccountName(e.target.value)}
                placeholder="e.g. Executive USD Operating Account"
                className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowOpenModal(false)}
                className="px-4 py-2 text-xs rounded bg-[#1E293B] text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={opening || !openCustomerId}
                className="px-4 py-2 text-xs font-semibold rounded bg-[#2563EB] text-white"
              >
                {opening ? 'Opening...' : 'Open Account (0.00)'}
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
          onSubmitted={(tx) => {
            setFeedback(
              `Transaction ${tx.reference} (${tx.amount} ${tx.currency}) submitted to Pending Approvals.`
            );
          }}
        />
      )}
    </div>
  );
}
