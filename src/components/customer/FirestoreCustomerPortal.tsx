import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  FileText,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { fetchLiveFxRates, type AppUser, type LiveFxRatesResponse } from '../../lib/cloudflareClient';
import {
  accountStatusLabel,
  BANKING_LIMITS,
  categoryLabel,
  ensureUserBankAccount,
  fetchMyBankAccount,
  fetchMyTransactions,
  formatCurrencyAmount,
  submitUserTransactionRequest,
  transactionStatusLabel,
  type BankAccount,
  type BankTransaction,
  type CurrencyCode,
  type TransactionCategory,
  type TransactionDirection,
} from '../../lib/bankingService';
import { HorizontalScrollRow } from '../HorizontalScrollRow';

interface FirestoreCustomerPortalProps {
  user: AppUser;
  isAdmin: boolean;
  onExitPortal: () => void;
  onOpenAdmin?: () => void;
}

type PortalTab = 'overview' | 'request' | 'history';

export function FirestoreCustomerPortal({
  user,
  isAdmin,
  onExitPortal,
  onOpenAdmin,
}: FirestoreCustomerPortalProps) {
  const { signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [account, setAccount] = useState<BankAccount | null>(null);
  const [accountLoading, setAccountLoading] = useState(true);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [activating, setActivating] = useState(false);

  // Request form
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [direction, setDirection] = useState<TransactionDirection>('debit');
  const [category, setCategory] = useState<TransactionCategory>('transfer');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successText, setSuccessText] = useState<string | null>(null);

  // Live free FX reference rates (ECB Frankfurter)
  const [fxBase, setFxBase] = useState<CurrencyCode>('USD');
  const [fxData, setFxData] = useState<LiveFxRatesResponse | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setFxError(null);
    fetchLiveFxRates(fxBase)
      .then((res) => {
        if (active) setFxData(res);
      })
      .catch(() => {
        if (active) {
          setFxData(null);
          setFxError('Live FX rates are temporarily unavailable.');
        }
      });
    return () => {
      active = false;
    };
  }, [fxBase]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [acc, rows] = await Promise.all([
          fetchMyBankAccount(),
          fetchMyTransactions(),
        ]);
        if (!active) return;
        setAccount(acc);
        setTransactions(rows);
      } catch (err) {
        if (active) {
          setErrorText(err instanceof Error ? err.message : 'Unable to load account data.');
        }
      } finally {
        if (active) setAccountLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user.uid]);

  async function handleActivateAccount() {
    if (activating) return;
    setActivating(true);
    setErrorText(null);
    try {
      const created = await ensureUserBankAccount();
      setAccount(created);
      setSuccessText('Your USD, EUR, and GBP multi-currency accounts are now active.');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to activate account.');
    } finally {
      setActivating(false);
    }
  }

  async function handleSubmitRequest(e: FormEvent) {
    e.preventDefault();
    if (submitting || !account) return;
    setSubmitting(true);
    setErrorText(null);
    setSuccessText(null);
    try {
      await submitUserTransactionRequest({
        user,
        currency,
        direction,
        category,
        amount: Number(amount),
        description,
        reference,
      });
      setAmount('');
      setDescription('');
      setReference('');
      setSuccessText(
        'Transaction request submitted and queued for administrator approval.'
      );
      setActiveTab('history');
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmitRequests = account?.accountStatus === 'active';

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-[#202A35] flex flex-col">
      <header className="bg-[#102B50] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExitPortal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Public Site</span>
            </button>
            <span className="text-slate-500" aria-hidden="true">
              |
            </span>
            <span className="text-sm font-semibold tracking-tight truncate">
              Cytitrustfund Online Banking
            </span>
          </div>

          <div className="flex items-center gap-3">
            {isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#2457A7] text-white hover:bg-[#1e488a] whitespace-nowrap shrink-0"
              >
                Admin Console
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 flex flex-col lg:flex-row gap-6">
        <aside className="w-full min-w-0 lg:w-60 shrink-0">
          <HorizontalScrollRow
            as="nav"
            tone="light"
            desktopVertical
            ariaLabel="Online banking navigation"
            className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden"
            scrollerClassName="p-2.5 gap-1"
          >
            {(
              [
                ['overview', 'Overview', LayoutDashboard],
                ['request', 'Request Transaction', ArrowLeftRight],
                ['history', 'Account History', FileText],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === id
                    ? 'bg-[#102B50] text-white'
                    : 'text-[#202A35] hover:bg-[#F4F6F8]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </HorizontalScrollRow>
        </aside>

        <main className="flex-1 min-w-0 space-y-5">
          {errorText && (
            <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {errorText}
            </div>
          )}
          {successText && (
            <div className="p-3.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{successText}</span>
            </div>
          )}

          {accountLoading ? (
            <div className="bg-white border border-[#E2E7ED] rounded-lg p-10 text-center text-sm text-[#667085]">
              Loading your multi-currency account...
            </div>
          ) : !account ? (
            <div className="bg-white border border-[#E2E7ED] rounded-lg p-8 text-center space-y-4">
              <div className="w-11 h-11 mx-auto rounded-md bg-[#F4F6F8] border border-[#E2E7ED] text-[#102B50] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-semibold text-[#102B50]">
                  Activate Your Multi-Currency Account
                </h1>
                <p className="text-xs sm:text-sm text-[#667085] max-w-md mx-auto leading-relaxed">
                  Provision your dedicated USD, EUR, and GBP account numbers and begin submitting transactions for review.
                </p>
              </div>
              <button
                type="button"
                disabled={activating}
                onClick={() => void handleActivateAccount()}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] disabled:opacity-60"
              >
                {activating ? 'Activating...' : 'Activate USD · EUR · GBP Account'}
              </button>
            </div>
          ) : (
            <>
              {account.accountStatus !== 'active' && (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      Account Status: {accountStatusLabel(account.accountStatus)}
                    </p>
                    <p>
                      {account.riskNote ||
                        'New client-initiated transaction requests are temporarily paused while your account is reviewed.'}
                    </p>
                  </div>
                </div>
              )}

              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <div className="bg-white border border-[#E2E7ED] rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2457A7]">
                        Client Profile
                      </p>
                      <h1 className="text-xl font-semibold text-[#102B50] mt-0.5">
                        {account.ownerName}
                      </h1>
                      <p className="text-xs text-[#667085] mt-1 font-mono">
                        {account.ownerEmail} · Status: {accountStatusLabel(account.accountStatus)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('request')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7]"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Request Transaction</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {(
                      [
                        ['Personal Checking', 'USD', account.balanceUsd, account.accountNumberUsd],
                        ['Euro Account', 'EUR', account.balanceEur, account.accountNumberEur],
                        ['Sterling Account', 'GBP', account.balanceGbp, account.accountNumberGbp],
                      ] as const
                    ).map(([label, code, balance, acctNum]) => (
                      <div
                        key={code}
                        className="bg-white border border-[#E2E7ED] rounded-lg p-5 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#667085]">{label}</span>
                          <span className="font-mono font-bold text-[#2457A7]">{code}</span>
                        </div>
                        <p className="text-2xl font-bold font-mono tabular-nums text-[#102B50]">
                          {formatCurrencyAmount(balance, code)}
                        </p>
                        <p className="text-xs font-mono text-[#667085] pt-2 border-t border-[#E2E7ED]">
                          {acctNum}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white border border-[#E2E7ED] rounded-lg p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[#102B50]">
                          Live Reference Exchange Rates
                        </h2>
                        <p className="text-xs text-[#667085]">
                          {fxData ? `Source: ${fxData.source}` : 'Free European Central Bank feed'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {(['USD', 'EUR', 'GBP'] as CurrencyCode[]).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setFxBase(code)}
                            className={`px-2.5 py-1 rounded text-xs font-mono font-semibold border transition-colors ${
                              fxBase === code
                                ? 'bg-[#102B50] text-white border-[#102B50]'
                                : 'bg-[#F4F6F8] text-[#102B50] border-[#E2E7ED] hover:border-[#2457A7]'
                            }`}
                          >
                            {code}
                          </button>
                        ))}
                      </div>
                    </div>
                    {fxError ? (
                      <p className="text-xs text-[#667085]">{fxError}</p>
                    ) : !fxData ? (
                      <p className="text-xs text-[#667085]">Loading live rates...</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                        {Object.entries(fxData.rates).map(([code, rate]) => (
                          <div
                            key={code}
                            className="bg-[#F4F6F8] border border-[#E2E7ED] rounded-md px-3 py-2 text-center"
                          >
                            <p className="text-[11px] font-semibold text-[#667085]">
                              1 {fxBase} → {code}
                            </p>
                            <p className="text-sm font-mono font-bold tabular-nums text-[#102B50] mt-0.5">
                              {rate.toFixed(code === 'JPY' ? 2 : 4)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#E2E7ED] flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[#102B50]">
                        Recent Activity
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('history')}
                        className="text-xs font-semibold text-[#2457A7] hover:text-[#102B50]"
                      >
                        Full History →
                      </button>
                    </div>
                    {transactions.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[#667085]">
                        No transactions yet. Submit a request to see it tracked live.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#F4F6F8] border-b border-[#E2E7ED] text-[#667085]">
                              <th className="py-2.5 px-4">Date &amp; Ref</th>
                              <th className="py-2.5 px-4">Description</th>
                              <th className="py-2.5 px-4">Status</th>
                              <th className="py-2.5 px-4 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E7ED]">
                            {transactions.slice(0, 5).map((tx) => (
                              <tr key={tx.txId}>
                                <td className="py-3 px-4 font-mono whitespace-nowrap text-[#667085]">
                                  <p className="text-[#202A35]">{tx.effectiveDate}</p>
                                  <p className="text-[11px]">{tx.reference}</p>
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-semibold text-[#202A35]">
                                    {tx.description}
                                  </p>
                                  {tx.adminNote && (
                                    <p className="text-[11px] text-[#2457A7] mt-0.5">
                                      Bank note: {tx.adminNote}
                                    </p>
                                  )}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap font-semibold">
                                  <span
                                    className={
                                      tx.status === 'approved'
                                        ? 'text-[#15803D]'
                                        : tx.status === 'pending'
                                          ? 'text-amber-700'
                                          : 'text-[#DC2626]'
                                    }
                                  >
                                    {transactionStatusLabel(tx.status)}
                                  </span>
                                </td>
                                <td
                                  className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                    tx.direction === 'credit'
                                      ? 'text-[#2457A7]'
                                      : 'text-[#202A35]'
                                  }`}
                                >
                                  {tx.direction === 'credit' ? '+' : '-'}
                                  {formatCurrencyAmount(tx.amount, tx.currency)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'request' && (
                <form
                  onSubmit={handleSubmitRequest}
                  className="bg-white border border-[#E2E7ED] rounded-lg p-6 max-w-2xl space-y-5"
                >
                  <div>
                    <h1 className="text-lg font-semibold text-[#102B50]">
                      Submit Transaction Request
                    </h1>
                    <p className="text-xs text-[#667085] mt-1">
                      Submitted requests enter the administrator approval queue. Approved transactions update your balance immediately.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-[#202A35]">Currency</span>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                        className="w-full h-10 px-3 rounded border border-[#E2E7ED]"
                      >
                        <option value="USD">USD</option>
                        <option value="EUR">EUR</option>
                        <option value="GBP">GBP</option>
                      </select>
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-[#202A35]">Type</span>
                      <select
                        value={direction}
                        onChange={(e) =>
                          setDirection(e.target.value as TransactionDirection)
                        }
                        className="w-full h-10 px-3 rounded border border-[#E2E7ED]"
                      >
                        <option value="debit">Send / Withdraw (-)</option>
                        <option value="credit">Deposit / Receive (+)</option>
                      </select>
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-[#202A35]">Category</span>
                      <select
                        value={category}
                        onChange={(e) =>
                          setCategory(e.target.value as TransactionCategory)
                        }
                        className="w-full h-10 px-3 rounded border border-[#E2E7ED]"
                      >
                        <option value="transfer">Transfer</option>
                        <option value="deposit">Deposit</option>
                        <option value="withdrawal">Withdrawal</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-[#202A35]">
                        Amount ({currency})
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="250.00"
                        className="w-full h-10 px-3 rounded border border-[#E2E7ED] font-mono"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-[#202A35]">
                        Reference (Optional)
                      </span>
                      <input
                        type="text"
                        maxLength={BANKING_LIMITS.maxReferenceLength}
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="Auto-generated if blank"
                        className="w-full h-10 px-3 rounded border border-[#E2E7ED] font-mono"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#202A35]">Description</span>
                    <input
                      type="text"
                      required
                      maxLength={BANKING_LIMITS.maxDescriptionLength}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. International supplier payment"
                      className="w-full h-10 px-3 rounded border border-[#E2E7ED]"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submitting || !canSubmitRequests}
                    className="px-5 py-2.5 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] disabled:opacity-50"
                  >
                    {submitting
                      ? 'Submitting...'
                      : !canSubmitRequests
                        ? `Requests Disabled (${accountStatusLabel(account.accountStatus)})`
                        : 'Submit for Approval'}
                  </button>
                </form>
              )}

              {activeTab === 'history' && (
                <div className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E7ED]">
                    <h1 className="text-sm font-semibold text-[#102B50]">
                      Full Account History ({transactions.length})
                    </h1>
                  </div>
                  {transactions.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#667085]">
                      No transaction history recorded yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F4F6F8] border-b border-[#E2E7ED] text-[#667085]">
                            <th className="py-2.5 px-4">Date &amp; Ref</th>
                            <th className="py-2.5 px-4">Details</th>
                            <th className="py-2.5 px-4">Status</th>
                            <th className="py-2.5 px-4 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E7ED]">
                          {transactions.map((tx) => (
                            <tr key={tx.txId}>
                              <td className="py-3 px-4 font-mono whitespace-nowrap text-[#667085]">
                                <p className="text-[#202A35]">{tx.effectiveDate}</p>
                                <p className="text-[11px]">{tx.reference}</p>
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#202A35]">
                                  {tx.description}
                                </p>
                                <p className="text-[11px] text-[#667085]">
                                  {categoryLabel(tx.category)} ·{' '}
                                  {tx.initiatedBy === 'admin'
                                    ? 'Bank initiated'
                                    : 'Client request'}
                                </p>
                                {tx.adminNote && (
                                  <p className="text-[11px] text-[#2457A7] mt-0.5">
                                    Bank note: {tx.adminNote}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap font-semibold">
                                <span
                                  className={
                                    tx.status === 'approved'
                                      ? 'text-[#15803D]'
                                      : tx.status === 'pending'
                                        ? 'text-amber-700'
                                        : 'text-[#DC2626]'
                                  }
                                >
                                  {transactionStatusLabel(tx.status)}
                                </span>
                              </td>
                              <td
                                className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                  tx.direction === 'credit'
                                    ? 'text-[#2457A7]'
                                    : 'text-[#202A35]'
                                }`}
                              >
                                {tx.direction === 'credit' ? '+' : '-'}
                                {formatCurrencyAmount(tx.amount, tx.currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
