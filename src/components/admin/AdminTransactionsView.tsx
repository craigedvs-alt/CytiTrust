import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import {
  bankingApi,
  formatMoneyString,
  type AdminTransactionRecord,
} from '../../lib/bankingApi';

interface AdminTransactionsViewProps {
  canReverse: boolean;
}

export function AdminTransactionsView({ canReverse }: AdminTransactionsViewProps) {
  const [transactions, setTransactions] = useState<AdminTransactionRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedTx, setSelectedTx] = useState<AdminTransactionRecord | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await bankingApi.listAdminTransactions({
        page,
        search: search.trim() || undefined,
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        currency: currencyFilter || undefined,
      });
      setTransactions(res.results);
      setTotalCount(res.count);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load transactions.');
    } finally {
      setLoading(false);
    }
  }, [page, search, typeFilter, statusFilter, currencyFilter]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  async function handleReverse(e: FormEvent) {
    e.preventDefault();
    if (!selectedTx || reversing || !reversalReason.trim()) return;
    setError(null);
    setFeedback(null);
    setReversing(true);
    try {
      const rev = await bankingApi.reverseTransaction(selectedTx.id, reversalReason.trim());
      setFeedback(`Posted compensating reversal ${rev.reference} for ${selectedTx.reference}.`);
      setReversalReason('');
      setSelectedTx(null);
      await loadTransactions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reverse transaction.');
    } finally {
      setReversing(false);
    }
  }

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0 p-4 sm:p-6 space-y-4 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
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
              placeholder="Reference, account, customer..."
              className="w-full h-9 pl-9 pr-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white placeholder:text-slate-500"
            />
          </div>

          <select
            aria-label="Filter by transaction type"
            value={typeFilter}
            onChange={(e) => {
              setPage(1);
              setTypeFilter(e.target.value);
            }}
            className="h-9 px-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white"
          >
            <option value="">All Types</option>
            <option value="admin_credit">Admin Credit</option>
            <option value="admin_debit">Admin Debit</option>
            <option value="customer_transfer">Customer Transfer</option>
            <option value="reversal">Reversal</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="h-9 px-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white"
          >
            <option value="">All Statuses ({totalCount})</option>
            <option value="pending">Pending Approval</option>
            <option value="posted">Posted</option>
            <option value="rejected">Rejected</option>
            <option value="failed">Failed</option>
            <option value="reversed">Reversed</option>
          </select>

          <select
            aria-label="Filter by currency"
            value={currencyFilter}
            onChange={(e) => {
              setPage(1);
              setCurrencyFilter(e.target.value);
            }}
            className="h-9 px-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white"
          >
            <option value="">All Currencies</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
          </select>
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
            <div className="p-6 text-xs text-slate-400">Loading ledger transactions...</div>
          ) : transactions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No transactions match your filters.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400">
                  <th className="py-2.5 px-4">Reference &amp; Date</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Source → Destination</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={`hover:bg-[#0F172A]/60 ${
                      selectedTx?.id === tx.id ? 'bg-[#1E293B]/60' : ''
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono font-semibold text-white">{tx.reference}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {new Date(tx.created_at).toLocaleString()}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {tx.transaction_type_display}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-200">
                        <span className="font-mono">{tx.source_account_number}</span> →{' '}
                        <span className="font-mono">{tx.destination_account_number}</span>
                      </p>
                      <p className="text-[11px] text-slate-400 truncate max-w-xs">{tx.reason}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                      {formatMoneyString(tx.amount, tx.currency)} {tx.currency}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          tx.status === 'posted'
                            ? 'text-emerald-400'
                            : tx.status === 'pending'
                              ? 'text-amber-300'
                              : tx.status === 'rejected' || tx.status === 'failed'
                                ? 'text-red-400'
                                : 'text-slate-400'
                        }`}
                      >
                        {tx.status_display}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedTx(tx)}
                        className="px-2.5 py-1 rounded bg-[#1E293B] text-slate-200 hover:bg-slate-700 font-semibold"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Transaction Detail & Ledger Drawer */}
      {selectedTx && (
        <aside className="w-full md:w-[400px] shrink-0 bg-[#0F172A] border-l border-[#1E293B] overflow-y-auto p-5 space-y-5">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#1E293B]">
            <div>
              <p className="font-mono text-xs text-[#C5A46D]">{selectedTx.reference}</p>
              <h3 className="text-sm font-semibold text-white mt-0.5">
                {selectedTx.transaction_type_display}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTx(null)}
              aria-label="Close transaction details"
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="bg-[#111827] border border-[#1E293B] rounded-md p-3.5 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Amount</span>
              <span className="font-mono font-bold text-white">
                {formatMoneyString(selectedTx.amount, selectedTx.currency)} {selectedTx.currency}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Status</span>
              <span className="font-semibold text-slate-200">{selectedTx.status_display}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Initiated By</span>
              <span className="font-mono text-slate-200">{selectedTx.initiated_by_email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Decided By</span>
              <span className="font-mono text-slate-200">
                {selectedTx.approved_by_email || 'Pending'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Reason</span>
              <span className="text-slate-200">{selectedTx.reason}</span>
            </div>
            {selectedTx.internal_note && (
              <div>
                <span className="text-slate-400 block">Internal Note</span>
                <span className="text-amber-200/90">{selectedTx.internal_note}</span>
              </div>
            )}
            {selectedTx.decision_note && (
              <div>
                <span className="text-slate-400 block">Decision Note</span>
                <span className="text-slate-200">{selectedTx.decision_note}</span>
              </div>
            )}
            {selectedTx.failure_reason && (
              <div>
                <span className="text-red-400 block">Failure Reason</span>
                <span className="text-red-300">{selectedTx.failure_reason}</span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-400">
              Double-Entry Ledger Legs
            </h4>
            {selectedTx.ledger_entries.length === 0 ? (
              <p className="text-xs text-slate-500">
                No ledger entries posted (transaction is {selectedTx.status_display.toLowerCase()}).
              </p>
            ) : (
              selectedTx.ledger_entries.map((entry) => (
                <div
                  key={entry.id}
                  className="bg-[#111827] border border-[#1E293B] rounded-md p-3 text-xs space-y-1"
                >
                  <div className="flex justify-between font-mono">
                    <span
                      className={
                        entry.entry_type === 'credit'
                          ? 'text-emerald-400 font-bold uppercase'
                          : 'text-amber-300 font-bold uppercase'
                      }
                    >
                      {entry.entry_type}
                    </span>
                    <span className="text-white font-semibold">
                      {formatMoneyString(entry.amount, entry.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span className="font-mono">{entry.account_number}</span>
                    <span className="font-mono">
                      Bal After: {formatMoneyString(entry.balance_after, entry.currency)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {canReverse &&
            selectedTx.status === 'posted' &&
            selectedTx.transaction_type !== 'reversal' && (
              <form
                onSubmit={handleReverse}
                className="bg-[#111827] border border-red-900/40 rounded-md p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-red-300">
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Compensating Reversal</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Posted ledger entries are never deleted. Issue an immutable compensating reversal entry instead.
                </p>
                <input
                  type="text"
                  required
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="Reversal justification..."
                  className="w-full h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={reversing}
                  className="w-full py-2 text-xs font-semibold rounded bg-red-600/80 hover:bg-red-600 text-white disabled:opacity-50"
                >
                  {reversing ? 'Posting Reversal...' : 'Post Compensating Reversal'}
                </button>
              </form>
            )}
        </aside>
      )}
    </div>
  );
}
