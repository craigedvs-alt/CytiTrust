import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Pencil,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  approvePendingTransaction,
  BANKING_LIMITS,
  categoryLabel,
  declinePendingTransaction,
  deleteTransactionHistoryEntry,
  formatCurrencyAmount,
  transactionStatusLabel,
  updateTransactionHistoryEntry,
  type BankTransaction,
  type CurrencyCode,
  type TransactionCategory,
  type TransactionDirection,
  type TransactionStatus,
} from '../../lib/bankingService';
import { HorizontalScrollRow } from '../HorizontalScrollRow';

interface FirestoreApprovalsViewProps {
  transactions: BankTransaction[];
  loaded: boolean;
  onJumpToAccount?: (uid: string) => void;
}

type StatusFilter = 'pending' | 'all' | 'approved' | 'declined';

interface EditDraft {
  txId: string;
  currency: CurrencyCode;
  direction: TransactionDirection;
  amount: string;
  category: TransactionCategory;
  status: TransactionStatus;
  description: string;
  reference: string;
  effectiveDate: string;
  adminNote: string;
}

export function FirestoreApprovalsView({
  transactions,
  loaded,
  onJumpToAccount,
}: FirestoreApprovalsViewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [reviewingTxId, setReviewingTxId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successText, setSuccessText] = useState<string | null>(null);

  const stats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let declined = 0;
    for (const tx of transactions) {
      if (tx.status === 'pending') pending += 1;
      else if (tx.status === 'approved') approved += 1;
      else if (tx.status === 'declined') declined += 1;
    }
    return { pending, approved, declined, total: transactions.length };
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (!q) return true;
      return (
        tx.ownerName.toLowerCase().includes(q) ||
        tx.ownerEmail.toLowerCase().includes(q) ||
        tx.reference.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.currency.toLowerCase().includes(q)
      );
    });
  }, [transactions, statusFilter, searchQuery]);

  function openEdit(tx: BankTransaction) {
    setErrorText(null);
    setSuccessText(null);
    setReviewingTxId(null);
    setConfirmDeleteId(null);
    setEditDraft({
      txId: tx.txId,
      currency: tx.currency,
      direction: tx.direction,
      amount: String(tx.amount),
      category: tx.category,
      status: tx.status,
      description: tx.description,
      reference: tx.reference,
      effectiveDate: tx.effectiveDate,
      adminNote: tx.adminNote,
    });
  }

  async function handleApprove(txId: string, note: string) {
    setBusyId(txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await approvePendingTransaction({ txId, adminNote: note });
      setReviewingTxId(null);
      setReviewNote('');
      setSuccessText('Transaction approved and client balance updated.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to approve transaction.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecline(txId: string, note: string) {
    setBusyId(txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await declinePendingTransaction({ txId, adminNote: note });
      setReviewingTxId(null);
      setReviewNote('');
      setSuccessText('Transaction marked as declined.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to decline transaction.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editDraft) return;
    setBusyId(editDraft.txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await updateTransactionHistoryEntry({
        txId: editDraft.txId,
        currency: editDraft.currency,
        direction: editDraft.direction,
        amount: Number(editDraft.amount),
        category: editDraft.category,
        status: editDraft.status,
        description: editDraft.description,
        reference: editDraft.reference,
        effectiveDate: editDraft.effectiveDate,
        adminNote: editDraft.adminNote,
      });
      setEditDraft(null);
      setSuccessText('Account history entry updated and balances reconciled.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Failed to update entry.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(txId: string) {
    setBusyId(txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await deleteTransactionHistoryEntry(txId);
      setConfirmDeleteId(null);
      setSuccessText('Transaction removed and approved balance impact reversed.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Failed to delete entry.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#111827] border border-[#1E293B] rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
            Pending Review
          </p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-amber-400">
            {stats.pending}
          </p>
        </div>
        <div className="bg-[#111827] border border-[#1E293B] rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
            Approved
          </p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {stats.approved}
          </p>
        </div>
        <div className="bg-[#111827] border border-[#1E293B] rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
            Declined
          </p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-rose-400">
            {stats.declined}
          </p>
        </div>
        <div className="bg-[#111827] border border-[#1E293B] rounded-lg p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
            Ledger Entries
          </p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-white">
            {stats.total}
          </p>
        </div>
      </div>

      {/* Feedback Alerts */}
      {errorText && (
        <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-md bg-red-950/50 border border-red-900/60 text-xs text-red-300">
          <span>{errorText}</span>
          <button
            type="button"
            onClick={() => setErrorText(null)}
            aria-label="Dismiss error"
            className="text-red-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {successText && (
        <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-md bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-300">
          <span>{successText}</span>
          <button
            type="button"
            onClick={() => setSuccessText(null)}
            aria-label="Dismiss notice"
            className="text-emerald-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inline Edit History Form */}
      {editDraft && (
        <form
          onSubmit={handleSaveEdit}
          className="bg-[#111827] border border-[#38BDF8]/40 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Edit Account History Entry
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Updating currency, direction, amount, or status automatically reconciles the client&apos;s balance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditDraft(null)}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E293B]"
              aria-label="Close editor"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Currency</span>
              <select
                value={editDraft.currency}
                onChange={(e) =>
                  setEditDraft({ ...editDraft, currency: e.target.value as CurrencyCode })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Direction</span>
              <select
                value={editDraft.direction}
                onChange={(e) =>
                  setEditDraft({
                    ...editDraft,
                    direction: e.target.value as TransactionDirection,
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
              >
                <option value="credit">Credit (+)</option>
                <option value="debit">Debit (-)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Amount</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={editDraft.amount}
                onChange={(e) => setEditDraft({ ...editDraft, amount: e.target.value })}
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100 font-mono"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Status</span>
              <select
                value={editDraft.status}
                onChange={(e) =>
                  setEditDraft({
                    ...editDraft,
                    status: e.target.value as TransactionStatus,
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
              >
                <option value="pending">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="declined">Declined</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Category</span>
              <select
                value={editDraft.category}
                onChange={(e) =>
                  setEditDraft({
                    ...editDraft,
                    category: e.target.value as TransactionCategory,
                  })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
              >
                <option value="transfer">Transfer</option>
                <option value="deposit">Deposit</option>
                <option value="withdrawal">Withdrawal</option>
                <option value="adjustment">Adjustment</option>
                <option value="fee">Fee</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Effective Date</span>
              <input
                type="date"
                required
                value={editDraft.effectiveDate}
                onChange={(e) =>
                  setEditDraft({ ...editDraft, effectiveDate: e.target.value })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100 font-mono"
              />
            </label>

            <label className="block space-y-1 text-xs sm:col-span-2">
              <span className="text-slate-400">Reference</span>
              <input
                type="text"
                required
                maxLength={BANKING_LIMITS.maxReferenceLength}
                value={editDraft.reference}
                onChange={(e) => setEditDraft({ ...editDraft, reference: e.target.value })}
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100 font-mono"
              />
            </label>

            <label className="block space-y-1 text-xs sm:col-span-2">
              <span className="text-slate-400">Description</span>
              <input
                type="text"
                required
                maxLength={BANKING_LIMITS.maxDescriptionLength}
                value={editDraft.description}
                onChange={(e) =>
                  setEditDraft({ ...editDraft, description: e.target.value })
                }
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
              />
            </label>

            <label className="block space-y-1 text-xs sm:col-span-2">
              <span className="text-slate-400">Administrator Note</span>
              <input
                type="text"
                maxLength={BANKING_LIMITS.maxNoteLength}
                value={editDraft.adminNote}
                onChange={(e) => setEditDraft({ ...editDraft, adminNote: e.target.value })}
                placeholder="Visible on client history statement..."
                className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEditDraft(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-300 bg-[#1E293B] rounded-md hover:bg-slate-700 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyId === editDraft.txId}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
            >
              {busyId === editDraft.txId ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Toolbar */}
      <div className="bg-[#111827] border border-[#1E293B] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <HorizontalScrollRow
            tone="dark"
            ariaLabel="Transaction status filters"
            className="flex-1 min-w-0"
            scrollerClassName="gap-1.5"
          >
            {(
              [
                ['pending', `Pending (${stats.pending})`],
                ['all', `All (${stats.total})`],
                ['approved', `Approved (${stats.approved})`],
                ['declined', `Declined (${stats.declined})`],
              ] as Array<[StatusFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  statusFilter === id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-white bg-[#0B111A] border border-[#1E293B]'
                }`}
              >
                {label}
              </button>
            ))}
          </HorizontalScrollRow>

          <div className="relative w-full sm:w-64 shrink-0">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search client, ref, description..."
              aria-label="Search transactions"
              className="w-full h-9 pl-9 pr-3 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
        </div>

        {/* Transactions Table */}
        {!loaded ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-12 rounded-md bg-[#0B111A] animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-200">
              {statusFilter === 'pending'
                ? 'No pending transactions right now'
                : 'No transactions match your filter'}
            </p>
            <p className="text-xs text-slate-500">
              Client transaction requests and admin-initiated entries appear here immediately in real time.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400 uppercase tracking-[0.04em] text-[11px]">
                  <th className="py-2.5 px-4 font-medium">Date &amp; Ref</th>
                  <th className="py-2.5 px-4 font-medium">Client</th>
                  <th className="py-2.5 px-4 font-medium">Details</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {filtered.map((tx) => {
                  const isBusy = busyId === tx.txId;
                  const isReviewing = reviewingTxId === tx.txId;
                  const isConfirmDelete = confirmDeleteId === tx.txId;
                  return (
                    <tr key={tx.txId} className="hover:bg-[#0F172A]/60 align-top">
                      <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums">
                        <p className="text-slate-200">{tx.effectiveDate}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{tx.reference}</p>
                      </td>
                      <td className="py-3 px-4 min-w-[160px]">
                        <button
                          type="button"
                          onClick={() => onJumpToAccount?.(tx.ownerUid)}
                          className="text-left group"
                        >
                          <p className="font-semibold text-white group-hover:text-[#38BDF8] transition-colors">
                            {tx.ownerName}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono truncate max-w-[200px]">
                            {tx.ownerEmail}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-4 min-w-[200px] max-w-[280px]">
                        <p className="text-slate-100 font-medium">{tx.description}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {categoryLabel(tx.category)} ·{' '}
                          {tx.initiatedBy === 'admin' ? 'Admin initiated' : 'Client request'}
                        </p>
                        {tx.adminNote && (
                          <p className="text-[11px] text-[#C5A46D] mt-1">
                            Note: {tx.adminNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium">
                        <span
                          className={
                            tx.status === 'approved'
                              ? 'text-emerald-400'
                              : tx.status === 'pending'
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }
                        >
                          {transactionStatusLabel(tx.status)}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          tx.direction === 'credit' ? 'text-emerald-400' : 'text-slate-100'
                        }`}
                      >
                        {tx.direction === 'credit' ? '+' : '-'}
                        {formatCurrencyAmount(tx.amount, tx.currency)}
                        <span className="block text-[10px] text-slate-500 font-normal">
                          {tx.currency}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isReviewing ? (
                          <div className="inline-flex flex-col items-end gap-2 min-w-[210px]">
                            <input
                              type="text"
                              value={reviewNote}
                              maxLength={BANKING_LIMITS.maxNoteLength}
                              onChange={(e) => setReviewNote(e.target.value)}
                              placeholder="Optional decision note..."
                              className="w-full h-8 px-2.5 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-slate-100"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApprove(tx.txId, reviewNote)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-500 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecline(tx.txId, reviewNote)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-500 disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Decline</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewingTxId(null);
                                  setReviewNote('');
                                }}
                                className="px-2 py-1 rounded text-[11px] text-slate-400 hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : isConfirmDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(tx.txId)}
                              className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-500 disabled:opacity-50"
                            >
                              {isBusy ? 'Removing...' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded text-[11px] text-slate-400 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {tx.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewingTxId(tx.txId);
                                  setReviewNote(tx.adminNote || '');
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2.5 py-1.5 rounded bg-[#2563EB] text-white text-[11px] font-semibold hover:bg-[#1D4ED8] whitespace-nowrap"
                              >
                                Review
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(tx)}
                              title="Edit history entry"
                              aria-label="Edit history entry"
                              className="p-1.5 rounded bg-[#1E293B] text-slate-300 hover:text-white hover:bg-slate-700"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(tx.txId);
                                setReviewingTxId(null);
                              }}
                              title="Delete history entry"
                              aria-label="Delete history entry"
                              className="p-1.5 rounded bg-[#1E293B] text-rose-400 hover:text-rose-200 hover:bg-rose-950/60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
