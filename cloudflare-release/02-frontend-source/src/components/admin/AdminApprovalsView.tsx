import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import {
  bankingApi,
  formatMoneyString,
  type AdminTransactionRecord,
  type BankRole,
} from '../../lib/bankingApi';

interface AdminApprovalsViewProps {
  currentUserId: string;
  currentUserRole: BankRole;
}

export function AdminApprovalsView({
  currentUserId,
  currentUserRole,
}: AdminApprovalsViewProps) {
  const [queue, setQueue] = useState<AdminTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isApproverRole = currentUserRole === 'transaction_approver';

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await bankingApi.listApprovalQueue();
      setQueue(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pending approvals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleApprove(tx: AdminTransactionRecord) {
    setError(null);
    setFeedback(null);
    setBusyId(tx.id);
    try {
      const updated = await bankingApi.approveTransaction(tx.id, notes[tx.id] ?? '');
      setFeedback(`Approved & posted ${updated.reference} (${updated.amount} ${updated.currency}).`);
      setQueue((prev) => prev.filter((item) => item.id !== tx.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve transaction.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(tx: AdminTransactionRecord) {
    const note = (notes[tx.id] ?? '').trim();
    if (!note) {
      setError('A rejection reason is required before rejecting a pending transaction.');
      return;
    }
    setError(null);
    setFeedback(null);
    setBusyId(tx.id);
    try {
      const updated = await bankingApi.rejectTransaction(tx.id, note);
      setFeedback(`Rejected transaction ${updated.reference}.`);
      setQueue((prev) => prev.filter((item) => item.id !== tx.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reject transaction.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Maker-Checker Approval Queue</h2>
          <p className="text-xs text-slate-400">
            All administrative credits, administrative debits, and customer transfers settle only upon independent Transaction Approver authorization.
          </p>
        </div>
        <span className="px-3 py-1 rounded bg-[#111827] border border-[#1E293B] text-xs font-mono text-amber-300">
          {queue.length} pending
        </span>
      </div>

      {!isApproverRole && (
        <div className="p-4 rounded-md bg-amber-950/40 border border-amber-700/40 text-xs text-amber-200 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Read-Only Queue View (Separation of Duties)</p>
            <p className="text-amber-200/80 mt-0.5">
              Your active role does not hold Transaction Approver authority. Only a dedicated{' '}
              <strong>Transaction Approver</strong> who did not initiate the entry can approve or reject queued transactions.
            </p>
          </div>
        </div>
      )}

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

      {loading ? (
        <div className="p-6 text-xs text-slate-400">Loading pending approval queue...</div>
      ) : queue.length === 0 ? (
        <div className="bg-[#111827] border border-[#1E293B] rounded-md p-10 text-center space-y-2">
          <Clock className="w-7 h-7 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-white">No Pending Approvals</p>
          <p className="text-xs text-slate-400">
            All queued credits, debits, and customer transfers have been processed.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {queue.map((tx) => {
            const isSelfInitiated = tx.initiated_by_id === currentUserId;
            const canDecide = isApproverRole && !isSelfInitiated;
            return (
              <div
                key={tx.id}
                className="bg-[#111827] border border-[#1E293B] rounded-md p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-[#C5A46D]">
                        {tx.reference}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#0B111A] border border-[#1E293B] text-slate-300">
                        {tx.transaction_type_display}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-white">{tx.reason}</p>
                    <p className="text-xs text-slate-400">
                      Initiated by <span className="font-mono text-slate-200">{tx.initiated_by_email}</span> ·{' '}
                      {new Date(tx.created_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xl font-bold font-mono tabular-nums text-white">
                      {formatMoneyString(tx.amount, tx.currency)} {tx.currency}
                    </p>
                    <p className="text-xs font-mono text-slate-400 mt-0.5">
                      {tx.source_account_number} → {tx.destination_account_number}
                    </p>
                  </div>
                </div>

                {tx.internal_note && (
                  <div className="p-2.5 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-amber-200/90">
                    Internal Staff Note: {tx.internal_note}
                  </div>
                )}

                {isSelfInitiated && (
                  <p className="text-xs text-red-300">
                    Maker-checker safeguard: you initiated this transaction and cannot approve or reject it.
                  </p>
                )}

                {canDecide && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2 border-t border-[#1E293B]">
                    <input
                      type="text"
                      value={notes[tx.id] ?? ''}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [tx.id]: e.target.value }))
                      }
                      placeholder="Decision note (required if rejecting)..."
                      className="flex-1 h-9 px-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-white"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === tx.id}
                        onClick={() => void handleReject(tx)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-red-600/20 text-red-300 border border-red-600/30 hover:bg-red-600/30 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === tx.id}
                        onClick={() => void handleApprove(tx)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Approve &amp; Post</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
