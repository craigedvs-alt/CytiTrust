import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Pencil,
  PlusCircle,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  accountStatusLabel,
  approvePendingTransaction,
  BANKING_LIMITS,
  categoryLabel,
  declinePendingTransaction,
  deleteTransactionHistoryEntry,
  formatCurrencyAmount,
  initiateAdminTransaction,
  todayIsoDate,
  transactionStatusLabel,
  updateAccountMonitoring,
  updateTransactionHistoryEntry,
  type AccountStatus,
  type BankAccount,
  type BankTransaction,
  type CurrencyCode,
  type TransactionCategory,
  type TransactionDirection,
  type TransactionStatus,
} from '../../lib/bankingService';
import { HorizontalScrollRow } from '../HorizontalScrollRow';

interface FirestoreAccountsViewProps {
  accounts: BankAccount[];
  accountsLoaded: boolean;
  transactions: BankTransaction[];
  initialSelectedUid?: string | null;
}

type StatusFilter = 'all' | AccountStatus;

export function FirestoreAccountsView({
  accounts,
  accountsLoaded,
  transactions,
  initialSelectedUid,
}: FirestoreAccountsViewProps) {
  const [selectedUid, setSelectedUid] = useState<string | null>(initialSelectedUid ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Monitoring form
  const [monStatus, setMonStatus] = useState<AccountStatus>('active');
  const [monNote, setMonNote] = useState('');
  const [savingMon, setSavingMon] = useState(false);

  // Initiate transaction form
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>('USD');
  const [txDirection, setTxDirection] = useState<TransactionDirection>('credit');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState<TransactionCategory>('deposit');
  const [txStatus, setTxStatus] = useState<'approved' | 'pending'>('approved');
  const [txDescription, setTxDescription] = useState('');
  const [txReference, setTxReference] = useState('');
  const [txEffectiveDate, setTxEffectiveDate] = useState(() => todayIsoDate());
  const [txAdminNote, setTxAdminNote] = useState('');
  const [submittingTx, setSubmittingTx] = useState(false);

  // Inline history edit/delete
  const [editingTx, setEditingTx] = useState<BankTransaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStatus, setEditStatus] = useState<TransactionStatus>('approved');
  const [editNote, setEditNote] = useState('');
  const [busyTxId, setBusyTxId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [errorText, setErrorText] = useState<string | null>(null);
  const [successText, setSuccessText] = useState<string | null>(null);

  useEffect(() => {
    if (initialSelectedUid) {
      setSelectedUid(initialSelectedUid);
    }
  }, [initialSelectedUid]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (statusFilter !== 'all' && acc.accountStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        acc.ownerName.toLowerCase().includes(q) ||
        acc.ownerEmail.toLowerCase().includes(q) ||
        acc.accountNumberUsd.toLowerCase().includes(q) ||
        acc.accountNumberEur.toLowerCase().includes(q) ||
        acc.accountNumberGbp.toLowerCase().includes(q)
      );
    });
  }, [accounts, searchQuery, statusFilter]);

  const pendingCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tx of transactions) {
      if (tx.status === 'pending') {
        map[tx.ownerUid] = (map[tx.ownerUid] || 0) + 1;
      }
    }
    return map;
  }, [transactions]);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.uid === selectedUid) ?? null,
    [accounts, selectedUid]
  );

  useEffect(() => {
    if (selectedAccount) {
      setMonStatus(selectedAccount.accountStatus);
      setMonNote(selectedAccount.riskNote || '');
    }
  }, [selectedAccount]);

  const clientTransactions = useMemo(() => {
    if (!selectedAccount) return [];
    return transactions.filter((tx) => tx.ownerUid === selectedAccount.uid);
  }, [transactions, selectedAccount]);

  async function handleSaveMonitoring(e: FormEvent) {
    e.preventDefault();
    if (!selectedAccount || savingMon) return;
    setSavingMon(true);
    setErrorText(null);
    setSuccessText(null);
    try {
      await updateAccountMonitoring({
        uid: selectedAccount.uid,
        accountStatus: monStatus,
        riskNote: monNote,
      });
      setSuccessText(
        `Monitoring status updated to ${accountStatusLabel(monStatus)} for ${selectedAccount.ownerName}.`
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to update monitoring status.');
    } finally {
      setSavingMon(false);
    }
  }

  async function handleInitiateTx(e: FormEvent) {
    e.preventDefault();
    if (!selectedAccount || submittingTx) return;
    setSubmittingTx(true);
    setErrorText(null);
    setSuccessText(null);
    try {
      await initiateAdminTransaction({
        account: selectedAccount,
        currency: txCurrency,
        direction: txDirection,
        amount: Number(txAmount),
        category: txCategory,
        status: txStatus,
        description: txDescription,
        reference: txReference,
        effectiveDate: txEffectiveDate,
        adminNote: txAdminNote,
      });
      setTxAmount('');
      setTxDescription('');
      setTxReference('');
      setTxAdminNote('');
      setSuccessText(
        txStatus === 'approved'
          ? `Transaction posted immediately and ${txCurrency} balance updated.`
          : 'Transaction queued as Pending Approval.'
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to initiate transaction.');
    } finally {
      setSubmittingTx(false);
    }
  }

  async function handleQuickApprove(txId: string) {
    setBusyTxId(txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await approvePendingTransaction({ txId, adminNote: 'Approved from account monitor.' });
      setSuccessText('Pending transaction approved.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to approve transaction.');
    } finally {
      setBusyTxId(null);
    }
  }

  async function handleQuickDecline(txId: string) {
    setBusyTxId(txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await declinePendingTransaction({ txId, adminNote: 'Declined from account monitor.' });
      setSuccessText('Pending transaction declined.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to decline transaction.');
    } finally {
      setBusyTxId(null);
    }
  }

  async function handleSaveHistoryEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingTx) return;
    setBusyTxId(editingTx.txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await updateTransactionHistoryEntry({
        txId: editingTx.txId,
        currency: editingTx.currency,
        direction: editingTx.direction,
        amount: Number(editAmount),
        category: editingTx.category,
        status: editStatus,
        description: editDesc,
        reference: editingTx.reference,
        effectiveDate: editingTx.effectiveDate,
        adminNote: editNote,
      });
      setEditingTx(null);
      setSuccessText('Client history entry updated and balance reconciled.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Failed to update entry.');
    } finally {
      setBusyTxId(null);
    }
  }

  async function handleDeleteHistory(txId: string) {
    setBusyTxId(txId);
    setErrorText(null);
    setSuccessText(null);
    try {
      await deleteTransactionHistoryEntry(txId);
      setConfirmDeleteId(null);
      setSuccessText('History entry deleted.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Failed to delete entry.');
    } finally {
      setBusyTxId(null);
    }
  }

  return (
    <div className="flex-1 flex min-h-0">
      {/* Client Accounts Directory */}
      <section
        aria-label="Client accounts directory"
        className={`${
          selectedAccount ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-[340px] xl:w-[360px] shrink-0 bg-[#0F172A] border-r border-[#1E293B] flex-col`}
      >
        <div className="p-3.5 border-b border-[#1E293B] space-y-2.5">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, acct #..."
              aria-label="Search accounts"
              className="w-full h-9 pl-9 pr-3 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <HorizontalScrollRow
            tone="dark-deep"
            ariaLabel="Account status filters"
            scrollerClassName="gap-1"
          >
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['under_review', 'Review'],
                ['restricted', 'Restricted'],
              ] as Array<[StatusFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  statusFilter === id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-white bg-[#111827]'
                }`}
              >
                {label}
              </button>
            ))}
          </HorizontalScrollRow>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#1E293B]">
          {!accountsLoaded ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-20 rounded-md bg-[#111827] animate-pulse" />
              ))}
            </div>
          ) : filteredAccounts.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-300">No accounts found</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                When clients sign in to Online Banking and activate their multi-currency profile, their accounts appear here live.
              </p>
            </div>
          ) : (
            filteredAccounts.map((acc) => {
              const isSelected = acc.uid === selectedUid;
              const pending = pendingCounts[acc.uid] || 0;
              return (
                <button
                  key={acc.uid}
                  type="button"
                  onClick={() => {
                    setSelectedUid(acc.uid);
                    setErrorText(null);
                    setSuccessText(null);
                  }}
                  className={`w-full text-left px-4 py-3.5 transition-colors ${
                    isSelected ? 'bg-[#1E293B]' : 'hover:bg-[#111827]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-white truncate">
                      {acc.ownerName}
                    </span>
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        acc.accountStatus === 'active'
                          ? 'text-emerald-400'
                          : acc.accountStatus === 'under_review'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {accountStatusLabel(acc.accountStatus)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate font-mono mt-0.5">
                    {acc.ownerEmail}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-300">
                    <span>USD {formatCurrencyAmount(acc.balanceUsd, 'USD')}</span>
                    {pending > 0 && (
                      <span className="text-amber-400 font-semibold">
                        {pending} pending
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Account Detail, Monitoring & Initiate Workspace */}
      <main
        className={`${
          selectedAccount ? 'flex' : 'hidden lg:flex'
        } flex-1 flex-col bg-[#0B111A] min-w-0 overflow-y-auto`}
      >
        {!selectedAccount ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
            <ShieldAlert className="w-7 h-7 text-slate-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">
              Select a client account to monitor
            </h2>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              Inspect live USD, EUR, and GBP balances, update monitoring status and compliance notes, initiate transactions, or modify the client&apos;s account history.
            </p>
          </div>
        ) : (
          <div className="p-4 sm:p-6 space-y-6">
            {/* Client Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E293B] pb-4">
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedUid(null)}
                  aria-label="Back to account list"
                  className="lg:hidden p-1.5 rounded-md bg-[#111827] border border-[#1E293B] text-slate-300"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-white truncate">
                      {selectedAccount.ownerName}
                    </h2>
                    <span
                      className={`text-xs font-semibold ${
                        selectedAccount.accountStatus === 'active'
                          ? 'text-emerald-400'
                          : selectedAccount.accountStatus === 'under_review'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {accountStatusLabel(selectedAccount.accountStatus)}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-400 mt-0.5 truncate">
                    {selectedAccount.ownerEmail} · UID {selectedAccount.uid.slice(0, 12)}
                  </p>
                </div>
              </div>
            </div>

            {errorText && (
              <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-md bg-red-950/50 border border-red-900/60 text-xs text-red-300">
                <span>{errorText}</span>
                <button
                  type="button"
                  onClick={() => setErrorText(null)}
                  aria-label="Dismiss error"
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
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Live Multi-Currency Balance Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(
                [
                  ['USD', selectedAccount.balanceUsd, selectedAccount.accountNumberUsd],
                  ['EUR', selectedAccount.balanceEur, selectedAccount.accountNumberEur],
                  ['GBP', selectedAccount.balanceGbp, selectedAccount.accountNumberGbp],
                ] as const
              ).map(([code, balance, acctNum]) => (
                <div
                  key={code}
                  className="bg-[#111827] border border-[#1E293B] rounded-lg p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">{code} Account</span>
                    <span className="font-mono text-[#38BDF8] font-semibold">{code}</span>
                  </div>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-white">
                    {formatCurrencyAmount(balance, code)}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500">{acctNum}</p>
                </div>
              ))}
            </div>

            {/* Monitoring & Initiate Transaction Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Account Monitoring Form */}
              <form
                onSubmit={handleSaveMonitoring}
                className="xl:col-span-5 bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-4"
              >
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Account Monitoring &amp; Status
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Restricted or under-review accounts prevent new client-initiated requests.
                  </p>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Account Status</span>
                  <select
                    value={monStatus}
                    onChange={(e) => setMonStatus(e.target.value as AccountStatus)}
                    className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
                  >
                    <option value="active">Active — Full Access</option>
                    <option value="under_review">Under Review — Monitoring</option>
                    <option value="restricted">Restricted — Requests Blocked</option>
                  </select>
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Monitoring / Compliance Note</span>
                  <textarea
                    rows={3}
                    maxLength={BANKING_LIMITS.maxNoteLength}
                    value={monNote}
                    onChange={(e) => setMonNote(e.target.value)}
                    placeholder="Record review reasons, KYC checks, or client guidance..."
                    className="w-full rounded-md bg-[#0B111A] border border-[#1E293B] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 resize-none"
                  />
                </label>

                <button
                  type="submit"
                  disabled={savingMon}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#1E293B] hover:bg-slate-700 border border-[#334155] rounded-md disabled:opacity-50"
                >
                  {savingMon ? 'Saving Status...' : 'Update Monitoring Status'}
                </button>
              </form>

              {/* Initiate Transaction for Client */}
              <form
                onSubmit={handleInitiateTx}
                className="xl:col-span-7 bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-white">
                    Initiate Transaction for Client
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Currency</span>
                    <select
                      value={txCurrency}
                      onChange={(e) => setTxCurrency(e.target.value as CurrencyCode)}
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
                      value={txDirection}
                      onChange={(e) =>
                        setTxDirection(e.target.value as TransactionDirection)
                      }
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    >
                      <option value="credit">Credit (+ Add)</option>
                      <option value="debit">Debit (- Deduct)</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Amount</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder="500.00"
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100 font-mono"
                    />
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Category</span>
                    <select
                      value={txCategory}
                      onChange={(e) =>
                        setTxCategory(e.target.value as TransactionCategory)
                      }
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    >
                      <option value="deposit">Deposit</option>
                      <option value="transfer">Transfer</option>
                      <option value="withdrawal">Withdrawal</option>
                      <option value="adjustment">Adjustment</option>
                      <option value="fee">Fee</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Posting Status</span>
                    <select
                      value={txStatus}
                      onChange={(e) =>
                        setTxStatus(e.target.value as 'approved' | 'pending')
                      }
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    >
                      <option value="approved">Post Immediately (Approved)</option>
                      <option value="pending">Queue as Pending Approval</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Effective Date</span>
                    <input
                      type="date"
                      required
                      value={txEffectiveDate}
                      onChange={(e) => setTxEffectiveDate(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100 font-mono"
                    />
                  </label>

                  <label className="block space-y-1 text-xs sm:col-span-2">
                    <span className="text-slate-400">Description</span>
                    <input
                      type="text"
                      required
                      maxLength={BANKING_LIMITS.maxDescriptionLength}
                      value={txDescription}
                      onChange={(e) => setTxDescription(e.target.value)}
                      placeholder="e.g. Wire settlement credit"
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    />
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Reference (Optional)</span>
                    <input
                      type="text"
                      maxLength={BANKING_LIMITS.maxReferenceLength}
                      value={txReference}
                      onChange={(e) => setTxReference(e.target.value)}
                      placeholder="Auto-generated"
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100 font-mono"
                    />
                  </label>

                  <label className="block space-y-1 text-xs sm:col-span-3">
                    <span className="text-slate-400">Administrator Note (Optional)</span>
                    <input
                      type="text"
                      maxLength={BANKING_LIMITS.maxNoteLength}
                      value={txAdminNote}
                      onChange={(e) => setTxAdminNote(e.target.value)}
                      placeholder="Context visible on client statement..."
                      className="w-full h-9 px-2.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    />
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingTx}
                    className="px-5 py-2.5 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
                  >
                    {submittingTx
                      ? 'Submitting...'
                      : txStatus === 'approved'
                        ? 'Post Transaction Now'
                        : 'Queue for Approval'}
                  </button>
                </div>
              </form>
            </div>

            {/* Client Account History */}
            <div className="bg-[#111827] border border-[#1E293B] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#1E293B] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  Client Account History ({clientTransactions.length})
                </h3>
              </div>

              {editingTx && (
                <form
                  onSubmit={handleSaveHistoryEdit}
                  className="p-4 bg-[#0F172A] border-b border-[#1E293B] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
                >
                  <label className="block space-y-1 text-xs lg:col-span-2">
                    <span className="text-slate-400">Description</span>
                    <input
                      type="text"
                      required
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className="w-full h-8 px-2 rounded bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Amount ({editingTx.currency})</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      className="w-full h-8 px-2 rounded bg-[#0B111A] border border-[#1E293B] text-slate-100 font-mono"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-400">Status</span>
                    <select
                      value={editStatus}
                      onChange={(e) =>
                        setEditStatus(e.target.value as TransactionStatus)
                      }
                      className="w-full h-8 px-2 rounded bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="declined">Declined</option>
                    </select>
                  </label>
                  <div className="flex gap-1.5">
                    <button
                      type="submit"
                      disabled={busyTxId === editingTx.txId}
                      className="flex-1 h-8 text-[11px] font-semibold bg-[#2563EB] text-white rounded hover:bg-[#1D4ED8]"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTx(null)}
                      className="h-8 px-2.5 text-[11px] text-slate-300 bg-[#1E293B] rounded"
                    >
                      Cancel
                    </button>
                  </div>
                  <label className="block space-y-1 text-xs sm:col-span-2 lg:col-span-5">
                    <span className="text-slate-400">Admin Note</span>
                    <input
                      type="text"
                      maxLength={BANKING_LIMITS.maxNoteLength}
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      className="w-full h-8 px-2 rounded bg-[#0B111A] border border-[#1E293B] text-slate-100"
                    />
                  </label>
                </form>
              )}

              {clientTransactions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No transactions recorded for this client yet. Use the form above to initiate one.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400 uppercase tracking-[0.04em] text-[11px]">
                        <th className="py-2.5 px-4 font-medium">Date &amp; Ref</th>
                        <th className="py-2.5 px-4 font-medium">Description</th>
                        <th className="py-2.5 px-4 font-medium">Status</th>
                        <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                        <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B]">
                      {clientTransactions.map((tx) => {
                        const isBusy = busyTxId === tx.txId;
                        const isConfirmDelete = confirmDeleteId === tx.txId;
                        return (
                          <tr key={tx.txId} className="hover:bg-[#0F172A]/50">
                            <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                              <p className="text-slate-200">{tx.effectiveDate}</p>
                              <p className="text-[11px] text-slate-500">{tx.reference}</p>
                            </td>
                            <td className="py-3 px-4 min-w-[180px]">
                              <p className="text-slate-100 font-medium">{tx.description}</p>
                              <p className="text-[11px] text-slate-400">
                                {categoryLabel(tx.category)} · {tx.initiatedBy}
                              </p>
                              {tx.adminNote && (
                                <p className="text-[11px] text-[#C5A46D] mt-0.5">
                                  {tx.adminNote}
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
                                tx.direction === 'credit'
                                  ? 'text-emerald-400'
                                  : 'text-slate-100'
                              }`}
                            >
                              {tx.direction === 'credit' ? '+' : '-'}
                              {formatCurrencyAmount(tx.amount, tx.currency)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {isConfirmDelete ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteHistory(tx.txId)}
                                    className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 text-[11px] text-slate-400"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  {tx.status === 'pending' && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleQuickApprove(tx.txId)}
                                        title="Approve"
                                        aria-label="Approve transaction"
                                        className="p-1.5 rounded bg-emerald-950/60 text-emerald-400 hover:bg-emerald-900/60"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleQuickDecline(tx.txId)}
                                        title="Decline"
                                        aria-label="Decline transaction"
                                        className="p-1.5 rounded bg-rose-950/60 text-rose-400 hover:bg-rose-900/60"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTx(tx);
                                      setEditAmount(String(tx.amount));
                                      setEditDesc(tx.description);
                                      setEditStatus(tx.status);
                                      setEditNote(tx.adminNote);
                                    }}
                                    title="Edit entry"
                                    aria-label="Edit entry"
                                    className="p-1.5 rounded bg-[#1E293B] text-slate-300 hover:text-white"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(tx.txId)}
                                    title="Delete entry"
                                    aria-label="Delete entry"
                                    className="p-1.5 rounded bg-[#1E293B] text-rose-400 hover:bg-rose-950/60"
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
        )}
      </main>
    </div>
  );
}
