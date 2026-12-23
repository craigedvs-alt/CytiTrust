import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import {
  addDecimalStrings,
  bankingApi,
  createIdempotencyKey,
  formatMoneyString,
  type AdminTransactionRecord,
  type BankAccountRecord,
} from '../../lib/bankingApi';

interface AdminCreditDebitModalProps {
  account: BankAccountRecord;
  mode: 'credit' | 'debit';
  initiatorEmail: string;
  onClose: () => void;
  onSubmitted: (tx: AdminTransactionRecord) => void;
}

export function AdminCreditDebitModal({
  account,
  mode,
  initiatorEmail,
  onClose,
  onSubmitted,
}: AdminCreditDebitModalProps) {
  const [step, setStep] = useState<'form' | 'confirm' | 'receipt'>('form');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [idempotencyKey] = useState(() => createIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedTx, setSubmittedTx] = useState<AdminTransactionRecord | null>(null);

  const isCredit = mode === 'credit';
  const cleanAmount = amount.trim();
  const projectedBalance = /^\d+(\.\d{1,2})?$/.test(cleanAmount)
    ? addDecimalStrings(account.balance, cleanAmount, isCredit ? 'add' : 'sub')
    : account.balance;
  const wouldOverdraft = !isCredit && projectedBalance.startsWith('-');

  function handleReview(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!/^\d+(\.\d{1,2})?$/.test(cleanAmount) || Number(cleanAmount) <= 0) {
      setError('Enter a valid positive amount with up to two decimal places.');
      return;
    }
    if (wouldOverdraft) {
      setError(
        `Insufficient account balance (${formatMoneyString(account.balance, account.currency)}) for debit of ${formatMoneyString(cleanAmount, account.currency)}.`
      );
      return;
    }
    if (reason.trim().length < 3) {
      setError('Provide a clear operational reason.');
      return;
    }
    setStep('confirm');
  }

  async function handleConfirmSubmit() {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        account_id: account.id,
        amount: cleanAmount,
        reason: reason.trim(),
        internal_note: internalNote.trim(),
        idempotency_key: idempotencyKey,
      };
      const tx = isCredit
        ? await bankingApi.initiateAdminCredit(payload)
        : await bankingApi.initiateAdminDebit(payload);
      setSubmittedTx(tx);
      setStep('receipt');
      onSubmitted(tx);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit transaction.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-cd-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#111827] border border-[#1E293B] rounded-lg max-w-lg w-full shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#0F172A] border-b border-[#1E293B] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#C5A46D]">
              Maker-Checker Financial Entry
            </p>
            <h2 id="admin-cd-modal-title" className="text-base font-semibold text-white mt-0.5">
              {isCredit ? 'Credit Customer Account' : 'Debit Customer Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1E293B]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-md bg-red-950/60 border border-red-900/70 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {step === 'form' && (
            <form onSubmit={handleReview} className="space-y-4">
              <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-3.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-400">Customer</p>
                  <p className="text-white font-semibold mt-0.5">{account.customer_name}</p>
                  <p className="font-mono text-slate-400">{account.customer_number || '—'}</p>
                </div>
                <div className="text-right">
                  <p className="text-slate-400">Account ({account.currency})</p>
                  <p className="font-mono text-white font-semibold mt-0.5">
                    {account.account_number}
                  </p>
                  <p className="font-mono text-[#38BDF8]">
                    Bal: {formatMoneyString(account.balance, account.currency)}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-cd-amount"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Amount ({account.currency})
                </label>
                <input
                  id="admin-cd-amount"
                  type="text"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="1000.00"
                  className="w-full h-10 px-3 rounded-md bg-[#0B111A] border border-[#1E293B] text-sm font-mono tabular-nums text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-cd-reason"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Customer-Visible Reason
                </label>
                <input
                  id="admin-cd-reason"
                  type="text"
                  required
                  maxLength={255}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    isCredit
                      ? 'e.g. Verified wire capital deposit'
                      : 'e.g. Administrative compliance fee recovery'
                  }
                  className="w-full h-10 px-3 rounded-md bg-[#0B111A] border border-[#1E293B] text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-cd-internal-note"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Internal Staff Note (Hidden from Customer)
                </label>
                <textarea
                  id="admin-cd-internal-note"
                  rows={2}
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder="Optional reference ticket or compliance memo"
                  className="w-full px-3 py-2 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-300 bg-[#1E293B] rounded-md hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8]"
                >
                  Review &amp; Confirm
                </button>
              </div>
            </form>
          )}

          {step === 'confirm' && (
            <div className="space-y-4">
              <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-[#C5A46D] font-semibold pb-2 border-b border-[#1E293B]">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Confirm {isCredit ? 'Administrator Credit' : 'Administrator Debit'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Customer Name</span>
                  <span className="text-white font-medium">{account.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Customer Number</span>
                  <span className="font-mono text-slate-200">{account.customer_number || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Account Number</span>
                  <span className="font-mono text-white">{account.account_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Currency</span>
                  <span className="font-mono text-white">{account.currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Current Balance</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatMoneyString(account.balance, account.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Transaction Type</span>
                  <span className="text-white font-semibold">
                    {isCredit ? 'Administrator Credit (+)' : 'Administrator Debit (-)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Proposed Amount</span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      isCredit ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {isCredit ? '+' : '-'}
                    {formatMoneyString(cleanAmount, account.currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#1E293B]">
                  <span className="text-slate-300 font-semibold">Projected Balance After Approval</span>
                  <span className="font-mono tabular-nums font-bold text-[#38BDF8]">
                    {formatMoneyString(projectedBalance, account.currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-1">
                  <span className="text-slate-400">Reason</span>
                  <span className="text-slate-200 text-right max-w-[60%]">{reason.trim()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Initiating Staff</span>
                  <span className="font-mono text-slate-300">{initiatorEmail}</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                This action queues the entry in <strong className="text-slate-200">Pending Approval</strong> status. Balances update only after a separate Transaction Approver authorizes the entry.
              </p>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setStep('form')}
                  className="px-4 py-2 text-xs font-semibold text-slate-300 bg-[#1E293B] rounded-md hover:bg-slate-700"
                >
                  Edit Details
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmSubmit()}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit to Approval Queue'}
                </button>
              </div>
            </div>
          )}

          {step === 'receipt' && submittedTx && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-md bg-emerald-950/40 border border-emerald-800/60">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-emerald-300">
                    Queued for Transaction Approval
                  </p>
                  <p className="text-slate-300">
                    Reference <span className="font-mono text-white">{submittedTx.reference}</span> has been recorded as{' '}
                    <span className="font-semibold text-amber-300">{submittedTx.status_display}</span>.
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8]"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
