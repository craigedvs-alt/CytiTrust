import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  FileText,
  LayoutDashboard,
  Wallet,
} from 'lucide-react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import type { ModalKind } from './InfoModal';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { useBankingProfile } from '../context/BankingProfileContext';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../lib/firebase';
import {
  bankingApi,
  formatMoneyString,
  type BankAccountRecord,
  type CustomerTransactionRecord,
} from '../lib/bankingApi';
import {
  formatCurrencyAmount,
  transactionStatusLabel,
  type BankAccount as FirestoreBankAccount,
  type BankTransaction as FirestoreBankTransaction,
} from '../lib/bankingService';

interface DigitalBankingSectionProps {
  onOpenModal: (kind: ModalKind) => void;
  onOpenCustomerPortal?: () => void;
}

const SAMPLE_ACCOUNTS = [
  {
    name: 'Personal Checking',
    code: 'USD',
    number: '•••• 4812',
    balance: '$18,450.00',
  },
  {
    name: 'Euro Account',
    code: 'EUR',
    number: '•••• 9034',
    balance: '€7,240.50',
  },
  {
    name: 'Sterling Account',
    code: 'GBP',
    number: '•••• 2190',
    balance: '£5,610.25',
  },
];

const SAMPLE_ACTIVITY = [
  {
    date: '14 Dec 2026',
    description: 'Salary Credit — Northbridge Consulting',
    account: 'USD •••• 4812',
    amount: '+$4,200.00',
    isCredit: true,
    status: 'Posted',
  },
  {
    date: '12 Dec 2026',
    description: 'Euro Reserve Allocation',
    account: 'EUR •••• 9034',
    amount: '+€1,150.00',
    isCredit: true,
    status: 'Posted',
  },
  {
    date: '10 Dec 2026',
    description: 'Utility Direct Debit — Thames Water',
    account: 'GBP •••• 2190',
    amount: '-£84.40',
    isCredit: false,
    status: 'Posted',
  },
  {
    date: '08 Dec 2026',
    description: 'Beneficiary Payment — L. Bennett',
    account: 'USD •••• 4812',
    amount: '-$620.00',
    isCredit: false,
    status: 'Posted',
  },
];

export function DigitalBankingSection({
  onOpenModal,
  onOpenCustomerPortal,
}: DigitalBankingSectionProps) {
  const { authReady, user } = useFirebaseAuth();
  const { authMe, isBackendOffline } = useBankingProfile();
  const [liveAccounts, setLiveAccounts] = useState<BankAccountRecord[] | null>(null);
  const [liveTx, setLiveTx] = useState<CustomerTransactionRecord[]>([]);
  const [fsAccount, setFsAccount] = useState<FirestoreBankAccount | null>(null);
  const [fsTx, setFsTx] = useState<FirestoreBankTransaction[]>([]);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let active = true;
    if (!authReady || !user || !authMe || isBackendOffline) {
      setLiveAccounts(null);
      setLiveTx([]);
      return;
    }

    Promise.all([bankingApi.getMyAccounts(), bankingApi.getMyTransactions({ page: 1 })])
      .then(([accs, txs]) => {
        if (!active) return;
        setLiveAccounts(accs);
        setLiveTx(txs.results.slice(0, 4));
      })
      .catch(() => {
        if (!active) return;
        setLiveAccounts(null);
      });

    return () => {
      active = false;
    };
  }, [authReady, user, authMe, isBackendOffline]);

  useEffect(() => {
    if (!authReady || !user || !isBackendOffline) {
      setFsAccount(null);
      setFsTx([]);
      return;
    }

    const unsubAcc = onSnapshot(
      doc(db, 'bank_accounts', user.uid),
      (snap) => {
        setFsAccount(snap.exists() ? (snap.data() as FirestoreBankAccount) : null);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `bank_accounts/${user.uid}`);
      }
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('ownerUid', '==', user.uid), limit(20)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as FirestoreBankTransaction);
        rows.sort((a, b) => {
          const aMs = a.createdAt ? a.createdAt.toMillis() : 0;
          const bMs = b.createdAt ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
        setFsTx(rows.slice(0, 4));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'transactions');
      }
    );

    return () => {
      unsubAcc();
      unsubTx();
    };
  }, [authReady, user, isBackendOffline]);

  async function handleSignInAndOpenPortal() {
    setSigningIn(true);
    try {
      if (!user) {
        await signInWithGoogle();
      }
      onOpenCustomerPortal?.();
    } catch {
      // ignore popup cancel
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <section
      id="digital-banking"
      className="bg-white border-b border-[#E2E7ED]"
      aria-labelledby="digital-heading"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#2457A7] mb-3">
              {liveAccounts ? 'Client Online Banking' : 'Digital Banking Preview'}
            </p>
            <h2
              id="digital-heading"
              className="text-2xl sm:text-3xl lg:text-[2.1rem] font-semibold tracking-tight text-[#102B50] leading-snug mb-3"
            >
              Your banking, clearly presented.
            </h2>
            <p className="text-sm sm:text-base text-[#667085] leading-relaxed">
              Review segregated USD, EUR, and GBP balances, initiate customer transfers with maker-checker oversight, and inspect double-entry ledger statements.
            </p>
          </div>

          {user && onOpenCustomerPortal ? (
            <button
              type="button"
              onClick={onOpenCustomerPortal}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors self-start lg:self-auto whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102B50]"
            >
              <span>Open Customer Banking Portal</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleSignInAndOpenPortal()}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] disabled:opacity-60 transition-colors self-start lg:self-auto whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102B50]"
            >
              <span>{signingIn ? 'Signing in...' : 'Access Online Banking'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Live Firestore Summary Frame when signed in without Django backend */}
        {user && isBackendOffline && fsAccount ? (
          <div
            className="border border-[#E2E7ED] rounded-lg overflow-hidden bg-[#F4F6F8] shadow-sm mb-8"
            aria-label="Live Cytitrustfund online banking summary"
          >
            <div className="bg-[#102B50] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-bold tracking-[0.12em] uppercase">
                CYTITRUSTFUND ONLINE BANKING · {fsAccount.ownerName}
              </span>
              {onOpenCustomerPortal && (
                <button
                  type="button"
                  onClick={onOpenCustomerPortal}
                  className="text-xs font-semibold text-[#C5A46D] hover:text-white"
                >
                  Open Full Banking Workspace →
                </button>
              )}
            </div>

            <div className="p-5 sm:p-7 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {(
                  [
                    ['Personal Checking', 'USD', fsAccount.balanceUsd, fsAccount.accountNumberUsd],
                    ['Euro Account', 'EUR', fsAccount.balanceEur, fsAccount.accountNumberEur],
                    ['Sterling Account', 'GBP', fsAccount.balanceGbp, fsAccount.accountNumberGbp],
                  ] as const
                ).map(([label, code, balance, num]) => (
                  <div key={code} className="bg-white border border-[#E2E7ED] rounded-md p-4">
                    <div className="flex items-center justify-between text-xs text-[#667085] mb-2">
                      <span>{label}</span>
                      <span className="font-mono font-semibold text-[#2457A7]">{code}</span>
                    </div>
                    <p className="text-xl font-bold text-[#102B50] font-mono tabular-nums mb-1">
                      {formatCurrencyAmount(balance, code)}
                    </p>
                    <p className="text-xs font-mono text-[#667085] tabular-nums">{num}</p>
                  </div>
                ))}
              </div>

              {fsTx.length > 0 && (
                <div className="bg-white border border-[#E2E7ED] rounded-md overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E7ED] flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#102B50]">Recent Activity</h3>
                    {onOpenCustomerPortal && (
                      <button
                        type="button"
                        onClick={onOpenCustomerPortal}
                        className="text-xs font-semibold text-[#2457A7] hover:text-[#102B50]"
                      >
                        Request Transaction →
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F4F6F8] border-b border-[#E2E7ED] text-[#667085]">
                          <th className="py-2.5 px-4">Reference</th>
                          <th className="py-2.5 px-4">Description</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E7ED]">
                        {fsTx.map((row) => (
                          <tr key={row.txId}>
                            <td className="py-3 px-4 font-mono text-[#667085] whitespace-nowrap">
                              {row.reference}
                            </td>
                            <td className="py-3 px-4 font-medium text-[#202A35]">
                              {row.description}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {transactionStatusLabel(row.status)}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                row.direction === 'credit' ? 'text-[#2457A7]' : 'text-[#202A35]'
                              }`}
                            >
                              {row.direction === 'credit' ? '+' : '-'}
                              {formatCurrencyAmount(row.amount, row.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : user && isBackendOffline ? (
          <div className="mb-8 p-5 rounded-lg bg-[#F4F6F8] border border-[#E2E7ED] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs space-y-1">
              <p className="font-semibold text-[#102B50]">
                Signed in as {user.email}
              </p>
              <p className="text-[#667085]">
                Open the Customer Banking Portal to activate your USD, EUR, and GBP accounts and submit transactions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => (onOpenCustomerPortal ? onOpenCustomerPortal() : onOpenModal('signin'))}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] whitespace-nowrap"
            >
              Open Banking Portal
            </button>
          </div>
        ) : null}

        {/* Live Authenticated Summary Frame */}
        {liveAccounts ? (
          <div
            className="border border-[#E2E7ED] rounded-lg overflow-hidden bg-[#F4F6F8] shadow-sm"
            aria-label="Live Cytitrustfund online banking summary"
          >
            <div className="bg-[#102B50] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-bold tracking-[0.12em] uppercase">
                CYTITRUSTFUND ONLINE BANKING · {authMe?.customer_profile?.customer_number || 'ACTIVE'}
              </span>
              {onOpenCustomerPortal && (
                <button
                  type="button"
                  onClick={onOpenCustomerPortal}
                  className="text-xs font-semibold text-[#C5A46D] hover:text-white"
                >
                  Open Full Banking Workspace →
                </button>
              )}
            </div>

            <div className="p-5 sm:p-7 space-y-6">
              {liveAccounts.length === 0 ? (
                <div className="bg-white border border-[#E2E7ED] rounded-md p-6 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#102B50]">
                    No accounts opened yet
                  </p>
                  <p className="text-xs text-[#667085]">
                    Open the Customer Banking Portal to create a USD, EUR, or GBP account.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {liveAccounts.slice(0, 3).map((acc) => (
                    <div
                      key={acc.id}
                      className="bg-white border border-[#E2E7ED] rounded-md p-4"
                    >
                      <div className="flex items-center justify-between text-xs text-[#667085] mb-2">
                        <span>{acc.account_name}</span>
                        <span className="font-mono font-semibold text-[#2457A7]">
                          {acc.currency}
                        </span>
                      </div>
                      <p className="text-xl font-bold text-[#102B50] font-mono tabular-nums mb-1">
                        {formatMoneyString(acc.balance, acc.currency)}
                      </p>
                      <p className="text-xs font-mono text-[#667085] tabular-nums">
                        {acc.account_number}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {liveTx.length > 0 && (
                <div className="bg-white border border-[#E2E7ED] rounded-md overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E7ED] flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#102B50]">Recent Ledger Activity</h3>
                    {onOpenCustomerPortal && (
                      <button
                        type="button"
                        onClick={onOpenCustomerPortal}
                        className="text-xs font-semibold text-[#2457A7] hover:text-[#102B50]"
                      >
                        Manage Transfers →
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F4F6F8] border-b border-[#E2E7ED] text-[#667085]">
                          <th className="py-2.5 px-4">Reference</th>
                          <th className="py-2.5 px-4">Description</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E7ED]">
                        {liveTx.map((row) => (
                          <tr key={row.id}>
                            <td className="py-3 px-4 font-mono text-[#667085] whitespace-nowrap">
                              {row.reference}
                            </td>
                            <td className="py-3 px-4 font-medium text-[#202A35]">
                              {row.reason}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">{row.status_display}</td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                row.direction === 'credit' ? 'text-[#2457A7]' : 'text-[#202A35]'
                              }`}
                            >
                              {row.direction === 'credit' ? '+' : '-'}
                              {formatMoneyString(row.amount, row.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : !(user && isBackendOffline && fsAccount) ? (
          /* Illustrative Public Preview Frame when Signed Out */
          <div
            className="border border-[#E2E7ED] rounded-lg overflow-hidden bg-[#F4F6F8] shadow-sm"
            aria-label="Preview of Cytitrustfund online banking dashboard"
          >
            <div className="bg-[#102B50] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-bold tracking-[0.12em] uppercase">
                CYTITRUSTFUND ONLINE BANKING (ILLUSTRATIVE PREVIEW)
              </span>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignInAndOpenPortal()}
                className="text-xs text-[#C5A46D] hover:text-white font-semibold transition-colors"
              >
                {signingIn
                  ? 'Connecting...'
                  : 'Sign in with Google for Live Account Access →'}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-3 bg-white border-b lg:border-b-0 lg:border-r border-[#E2E7ED] p-5">
                <p className="text-xs font-semibold text-[#667085] mb-3 px-2">
                  Account Navigation
                </p>
                <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1.5 text-sm">
                  <li className="flex items-center gap-2.5 px-3 py-2 rounded-md bg-[#102B50] text-white font-medium">
                    <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Overview</span>
                  </li>
                  <li className="flex items-center gap-2.5 px-3 py-2 rounded-md text-[#202A35]">
                    <Wallet className="w-4 h-4 text-[#667085] shrink-0" aria-hidden="true" />
                    <span>My Accounts</span>
                  </li>
                  <li className="flex items-center gap-2.5 px-3 py-2 rounded-md text-[#202A35]">
                    <ArrowLeftRight className="w-4 h-4 text-[#667085] shrink-0" aria-hidden="true" />
                    <span>Transfers</span>
                  </li>
                  <li className="flex items-center gap-2.5 px-3 py-2 rounded-md text-[#202A35]">
                    <FileText className="w-4 h-4 text-[#667085] shrink-0" aria-hidden="true" />
                    <span>Statements</span>
                  </li>
                </ul>

                <div className="hidden lg:block mt-8 pt-5 border-t border-[#E2E7ED] px-2">
                  <p className="text-xs text-[#667085] leading-relaxed">
                    Sign in to access segregated USD, EUR, and GBP balances, initiate transfers, and track maker-checker approvals.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-9 p-5 sm:p-7 space-y-6">
                <div>
                  <div className="flex items-center justify-between gap-4 mb-3.5">
                    <h3 className="text-sm font-semibold text-[#102B50]">
                      Sample Account Overview
                    </h3>
                    <span className="text-xs text-[#667085]">
                      Illustrative demonstration figures
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {SAMPLE_ACCOUNTS.map((acc) => (
                      <div
                        key={acc.code}
                        className="bg-white border border-[#E2E7ED] rounded-md p-4"
                      >
                        <div className="flex items-center justify-between text-xs text-[#667085] mb-2">
                          <span>{acc.name}</span>
                          <span className="font-mono font-semibold text-[#2457A7]">
                            {acc.code}
                          </span>
                        </div>
                        <p className="text-xl font-bold text-[#102B50] font-mono tabular-nums mb-1">
                          {acc.balance}
                        </p>
                        <p className="text-xs font-mono text-[#667085] tabular-nums">
                          {acc.number}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#E2E7ED] rounded-md overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E2E7ED] flex items-center justify-between gap-4">
                    <h3 className="text-sm font-semibold text-[#102B50]">
                      Sample Recent Activity
                    </h3>
                    <span className="text-xs text-[#667085]">
                      Illustrative ledger entries
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F4F6F8] border-b border-[#E2E7ED] text-xs font-semibold text-[#667085]">
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Description</th>
                          <th className="py-2.5 px-4">Account</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E7ED] text-xs sm:text-sm">
                        {SAMPLE_ACTIVITY.map((row) => (
                          <tr key={`${row.date}-${row.description}`}>
                            <td className="py-3 px-4 font-mono text-xs text-[#667085] tabular-nums whitespace-nowrap">
                              {row.date}
                            </td>
                            <td className="py-3 px-4 font-medium text-[#202A35]">
                              {row.description}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-[#667085] whitespace-nowrap">
                              {row.account}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#202A35] whitespace-nowrap">
                              {row.status}
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                row.isCredit ? 'text-[#2457A7]' : 'text-[#202A35]'
                              }`}
                            >
                              {row.amount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
