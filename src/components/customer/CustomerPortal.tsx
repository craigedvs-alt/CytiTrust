import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  FileText,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ServerCrash,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBankingProfile } from '../../context/BankingProfileContext';
import {
  bankingApi,
  createIdempotencyKey,
  formatMoneyString,
  type BankAccountRecord,
  type CustomerTransactionRecord,
  type DestinationLookupRecord,
  type NotificationRecord,
  type SupportedCurrency,
} from '../../lib/bankingApi';
import cytitrustfundLogo from '../../assets/images/cytitrustfund-logo.png';
import { FirestoreCustomerPortal } from './FirestoreCustomerPortal';
import { HorizontalScrollRow } from '../HorizontalScrollRow';

type CustomerModule =
  | 'dashboard'
  | 'accounts'
  | 'transfers'
  | 'history'
  | 'notifications'
  | 'profile';

interface CustomerPortalProps {
  onExitPortal: () => void;
  onOpenAdmin?: () => void;
}

export function CustomerPortal({ onExitPortal, onOpenAdmin }: CustomerPortalProps) {
  const { authReady, user, isAdmin: isFirestoreAdmin, signIn, signUp, signOut } = useAuth();
  const {
    authMe,
    loading: profileLoading,
    error: profileError,
    isBackendOffline,
    isBankStaff,
    refreshProfile,
  } = useBankingProfile();

  const [activeModule, setActiveModule] = useState<CustomerModule>('dashboard');
  const [accounts, setAccounts] = useState<BankAccountRecord[]>([]);
  const [transactions, setTransactions] = useState<CustomerTransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  // Open new account modal/form
  const [showOpenAccount, setShowOpenAccount] = useState(false);
  const [newAccCurrency, setNewAccCurrency] = useState<SupportedCurrency>('USD');
  const [newAccName, setNewAccName] = useState('');
  const [openingAcc, setOpeningAcc] = useState(false);

  // Transfer form state
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [destAccountNumber, setDestAccountNumber] = useState('');
  const [destLookup, setDestLookup] = useState<DestinationLookupRecord | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferStep, setTransferStep] = useState<'form' | 'confirm' | 'receipt'>('form');
  const [transferKey, setTransferKey] = useState(() => createIdempotencyKey());
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [submittedTransfer, setSubmittedTransfer] =
    useState<CustomerTransactionRecord | null>(null);

  // History filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyAccountId, setHistoryAccountId] = useState('');
  const [historyCurrency, setHistoryCurrency] = useState('');
  const [historyStatus, setHistoryStatus] = useState('');

  // Profile form state
  const [profileFullName, setProfileFullName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  const loadCustomerData = useCallback(async () => {
    if (!user || !authMe || isBackendOffline) return;
    setDataLoading(true);
    setDataError(null);
    try {
      const [accs, txs, notifs] = await Promise.all([
        bankingApi.getMyAccounts(),
        bankingApi.getMyTransactions({
          search: historySearch.trim() || undefined,
          account_id: historyAccountId || undefined,
          currency: historyCurrency || undefined,
          status: historyStatus || undefined,
        }),
        bankingApi.getNotifications(),
      ]);
      setAccounts(accs);
      setTransactions(txs.results);
      setNotifications(notifs.results);
      if (accs.length > 0 && !sourceAccountId) {
        const firstActive = accs.find((a) => a.status === 'active') ?? accs[0];
        setSourceAccountId(firstActive.id);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load banking data.');
    } finally {
      setDataLoading(false);
    }
  }, [
    user,
    authMe,
    isBackendOffline,
    historySearch,
    historyAccountId,
    historyCurrency,
    historyStatus,
    sourceAccountId,
  ]);

  useEffect(() => {
    void loadCustomerData();
  }, [loadCustomerData]);

  useEffect(() => {
    if (authMe?.customer_profile) {
      setProfileFullName(authMe.customer_profile.full_name || authMe.user.full_name || '');
      setProfilePhone(authMe.customer_profile.phone || '');
      setProfileAddress(authMe.customer_profile.address || '');
    } else if (authMe?.user) {
      setProfileFullName(authMe.user.full_name || '');
    }
  }, [authMe]);

  async function handlePortalAuth(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        await signIn(authEmail.trim().toLowerCase(), authPassword);
      } else {
        await signUp(authName.trim(), authEmail.trim().toLowerCase(), authPassword);
      }
      setAuthPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleOpenAccount(e: FormEvent) {
    e.preventDefault();
    if (openingAcc) return;
    setDataError(null);
    setOpeningAcc(true);
    try {
      await bankingApi.openMyAccount({
        currency: newAccCurrency,
        account_name: newAccName.trim() || undefined,
      });
      setShowOpenAccount(false);
      setNewAccName('');
      await loadCustomerData();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to open new account.');
    } finally {
      setOpeningAcc(false);
    }
  }

  async function handleLookupDestination() {
    const num = destAccountNumber.trim();
    if (!num) return;
    setLookupError(null);
    setDestLookup(null);
    setLookingUp(true);
    try {
      const info = await bankingApi.lookupDestinationAccount(num);
      setDestLookup(info);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Destination account lookup failed.');
    } finally {
      setLookingUp(false);
    }
  }

  function handleReviewTransfer(e: FormEvent) {
    e.preventDefault();
    setTransferError(null);
    const src = accounts.find((a) => a.id === sourceAccountId);
    if (!src) {
      setTransferError('Select a source account.');
      return;
    }
    if (src.status !== 'active') {
      setTransferError(`Source account ${src.account_number} is ${src.status}.`);
      return;
    }
    if (!destAccountNumber.trim()) {
      setTransferError('Enter a destination account number.');
      return;
    }
    if (destLookup && destLookup.currency !== src.currency) {
      setTransferError(
        `Currency mismatch: source is ${src.currency} but destination is ${destLookup.currency}.`
      );
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(transferAmount.trim()) || Number(transferAmount) <= 0) {
      setTransferError('Enter a valid positive amount.');
      return;
    }
    if (transferReason.trim().length < 3) {
      setTransferError('Enter a transfer description.');
      return;
    }
    setTransferStep('confirm');
  }

  async function handleSubmitTransfer() {
    if (submittingTransfer) return;
    setTransferError(null);
    setSubmittingTransfer(true);
    try {
      const tx = await bankingApi.submitCustomerTransfer({
        source_account_id: sourceAccountId,
        destination_account_number: destAccountNumber.trim(),
        amount: transferAmount.trim(),
        reason: transferReason.trim(),
        idempotency_key: transferKey,
      });
      setSubmittedTransfer(tx);
      setTransferStep('receipt');
      setTransferKey(createIdempotencyKey());
      await loadCustomerData();
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Transfer submission failed.');
    } finally {
      setSubmittingTransfer(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileSavedMsg(null);
    setDataError(null);
    try {
      await bankingApi.updateSelfProfile({
        full_name: profileFullName.trim(),
        phone: profilePhone.trim(),
        address: profileAddress.trim(),
      });
      await refreshProfile();
      setProfileSavedMsg('Your profile details have been updated.');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleMarkRead(id: string) {
    try {
      await bankingApi.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch {
      // ignore
    }
  }

  async function handleMarkAllRead() {
    try {
      await bankingApi.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // ignore
    }
  }

  const unreadNotifsCount = notifications.filter((n) => !n.is_read).length;

  if (!authReady || (user && profileLoading)) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center px-5">
        <p className="text-sm font-medium text-[#102B50]">
          Connecting to Cytitrustfund Online Banking...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex flex-col justify-between p-6">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
          <img
            src={cytitrustfundLogo}
            alt="Cytitrustfund Bank Plc"
            className="h-10 w-auto object-contain"
          />
          <button
            type="button"
            onClick={onExitPortal}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102B50] hover:text-[#2457A7]"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Public Website</span>
          </button>
        </div>

        <div className="max-w-md w-full mx-auto bg-white border border-[#E2E7ED] rounded-lg p-8 shadow-sm space-y-5">
          <div className="w-10 h-10 rounded-md bg-[#F4F6F8] text-[#102B50] flex items-center justify-center border border-[#E2E7ED]">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold text-[#102B50]">
              Customer Online Banking
            </h1>
            <p className="text-sm text-[#667085] leading-relaxed">
              Sign in with your email and password to view your USD, EUR, and GBP balances, initiate transfers, and inspect your transaction ledger.
            </p>
          </div>
          <form onSubmit={handlePortalAuth} className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setAuthMode('login'); setAuthError(null); }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md border ${
                  authMode === 'login'
                    ? 'bg-[#102B50] text-white border-[#102B50]'
                    : 'bg-[#F4F6F8] text-[#102B50] border-[#E2E7ED]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('register'); setAuthError(null); }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md border ${
                  authMode === 'register'
                    ? 'bg-[#102B50] text-white border-[#102B50]'
                    : 'bg-[#F4F6F8] text-[#102B50] border-[#E2E7ED]'
                }`}
              >
                Create Account
              </button>
            </div>
            {authMode === 'register' && (
              <input
                type="text"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="Full Name (e.g. James Arthur Bennett)"
                className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
              />
            )}
            <input
              type="email"
              required
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="Email address"
              className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
            />
            <input
              type="password"
              required
              minLength={8}
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder={authMode === 'register' ? 'Password (min 8 characters)' : 'Password'}
              className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
            />
            {authError && (
              <p className="text-xs text-[#DC2626] bg-[#DC2626]/10 border border-[#DC2626]/20 rounded-md px-3 py-2">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] disabled:opacity-60 transition-colors"
            >
              {authBusy ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-[#667085]">
          Cytitrustfund Bank Plc · Cloudflare D1 &amp; R2
        </p>
      </div>
    );
  }

  if (isBackendOffline) {
    return (
      <FirestoreCustomerPortal
        user={user}
        isAdmin={isFirestoreAdmin}
        onExitPortal={onExitPortal}
        onOpenAdmin={onOpenAdmin}
      />
    );
  }

  if (!authMe) {
    return (
      <div className="min-h-screen bg-[#F4F6F8] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-[#E2E7ED] rounded-lg p-7 space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5 text-[#DC2626]">
            <ServerCrash className="w-5 h-5" aria-hidden="true" />
            <h1 className="text-base font-semibold text-[#102B50]">
              Banking Backend Service Unavailable
            </h1>
          </div>
          <p className="text-sm text-[#667085] leading-relaxed">
            {profileError ||
              'Your session is authenticated with Cloudflare D1, and balances are served from the built-in D1 API while the optional Django backend is offline.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry Connection</span>
            </button>
            <button
              type="button"
              onClick={onExitPortal}
              className="px-4 py-2 text-xs font-semibold text-[#202A35] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md"
            >
              Return to Public Site
            </button>
            {(isBankStaff || isFirestoreAdmin) && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="px-4 py-2 text-xs font-semibold text-[#2457A7]"
              >
                Open Staff Operations
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{
    id: CustomerModule;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'accounts', label: 'My Accounts', icon: Wallet },
    { id: 'transfers', label: 'Transfers', icon: ArrowLeftRight },
    { id: 'history', label: 'Transaction History', icon: FileText },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotifsCount > 0 ? unreadNotifsCount : undefined,
    },
    { id: 'profile', label: 'Profile & Settings', icon: User },
  ];

  const activeSourceAccount = accounts.find((a) => a.id === sourceAccountId) ?? null;

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-[#202A35] flex flex-col">
      {/* Top Institutional Header */}
      <header className="bg-[#102B50] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={onExitPortal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white"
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
            {authMe.customer_profile && (
              <span className="hidden md:inline-block font-mono text-xs text-[#C5A46D]">
                {authMe.customer_profile.customer_number}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {(isBankStaff || isFirestoreAdmin) && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#2457A7] text-white hover:bg-[#1e488a]"
              >
                Admin Console
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 flex flex-col lg:flex-row gap-6">
        {/* Sidebar Navigation */}
        <aside className="w-full min-w-0 lg:w-60 shrink-0">
          <HorizontalScrollRow
            as="nav"
            tone="light"
            desktopVertical
            ariaLabel="Customer banking navigation"
            className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden"
            scrollerClassName="p-2.5 gap-1"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveModule(item.id)}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#102B50] text-white'
                      : 'text-[#202A35] hover:bg-[#F4F6F8]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#C5A46D] text-[#102B50] font-bold">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </HorizontalScrollRow>
        </aside>

        {/* Active Module Panel */}
        <main className="flex-1 min-w-0 space-y-6">
          {dataError && (
            <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {dataError}
            </div>
          )}

          {/* 1. Dashboard */}
          {activeModule === 'dashboard' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E2E7ED] rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#2457A7]">
                    Welcome back
                  </p>
                  <h1 className="text-xl font-semibold text-[#102B50] mt-0.5">
                    {authMe.user.full_name || authMe.user.email}
                  </h1>
                  <p className="text-xs text-[#667085] mt-1 font-mono">
                    Customer ID: {authMe.customer_profile?.customer_number || 'Staff Session'} ·{' '}
                    {authMe.customer_profile?.is_active === false ? 'Profile Inactive' : 'Profile Active'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => void loadCustomerData()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveModule('transfers')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7]"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>New Transfer</span>
                  </button>
                </div>
              </div>

              {/* Segregated Multi-Currency Account Cards */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-[#102B50]">
                    Your Accounts (USD · EUR · GBP)
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModule('accounts');
                      setShowOpenAccount(true);
                    }}
                    className="text-xs font-semibold text-[#2457A7] hover:text-[#102B50]"
                  >
                    + Open Account
                  </button>
                </div>

                {accounts.length === 0 ? (
                  <div className="bg-white border border-[#E2E7ED] rounded-lg p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#102B50]">
                      No Multi-Currency Accounts Yet
                    </p>
                    <p className="text-xs text-[#667085] max-w-md mx-auto">
                      Open a USD, EUR, or GBP account to start holding segregated balances and sending transfers. New accounts initialize at 0.00.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModule('accounts');
                        setShowOpenAccount(true);
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7]"
                    >
                      Open First Account
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {accounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="bg-white border border-[#E2E7ED] rounded-lg p-5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#667085]">{acc.account_name}</span>
                          <span className="font-mono font-bold text-[#2457A7]">
                            {acc.currency}
                          </span>
                        </div>
                        <p className="text-2xl font-bold font-mono tabular-nums text-[#102B50]">
                          {formatMoneyString(acc.balance, acc.currency)}
                        </p>
                        <div className="flex items-center justify-between pt-2 border-t border-[#E2E7ED] text-xs">
                          <span className="font-mono text-[#667085]">{acc.account_number}</span>
                          <span
                            className={`font-semibold ${
                              acc.status === 'active'
                                ? 'text-[#15803D]'
                                : acc.status === 'frozen'
                                  ? 'text-amber-700'
                                  : 'text-[#667085]'
                            }`}
                          >
                            {acc.status_display}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Transactions */}
              <div className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2E7ED] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#102B50]">
                    Recent Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveModule('history')}
                    className="text-xs font-semibold text-[#2457A7] hover:text-[#102B50]"
                  >
                    Full History →
                  </button>
                </div>
                {transactions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#667085]">
                    No transactions recorded yet.
                  </div>
                ) : (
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
                        {transactions.slice(0, 6).map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-3 px-4 font-mono text-[#667085] whitespace-nowrap">
                              {tx.reference}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-[#202A35]">{tx.reason}</p>
                              <p className="text-[11px] text-[#667085]">{tx.counterparty_label}</p>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-semibold">
                              <span
                                className={
                                  tx.status === 'posted'
                                    ? 'text-[#15803D]'
                                    : tx.status === 'pending'
                                      ? 'text-amber-700'
                                      : 'text-[#DC2626]'
                                }
                              >
                                {tx.status_display}
                              </span>
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                tx.direction === 'credit' ? 'text-[#2457A7]' : 'text-[#202A35]'
                              }`}
                            >
                              {tx.direction === 'credit' ? '+' : '-'}
                              {formatMoneyString(tx.amount, tx.currency)}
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

          {/* 2. My Accounts */}
          {activeModule === 'accounts' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-[#102B50]">My Bank Accounts</h1>
                  <p className="text-xs text-[#667085]">
                    Dedicated multi-currency accounts in USD, EUR, and GBP.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOpenAccount((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open New Account</span>
                </button>
              </div>

              {showOpenAccount && (
                <form
                  onSubmit={handleOpenAccount}
                  className="bg-white border border-[#E2E7ED] rounded-lg p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#202A35] mb-1">
                      Currency
                    </label>
                    <select
                      value={newAccCurrency}
                      onChange={(e) => setNewAccCurrency(e.target.value as SupportedCurrency)}
                      className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs"
                    >
                      <option value="USD">USD — US Dollar</option>
                      <option value="EUR">EUR — Euro</option>
                      <option value="GBP">GBP — British Pound</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202A35] mb-1">
                      Account Title (Optional)
                    </label>
                    <input
                      type="text"
                      value={newAccName}
                      onChange={(e) => setNewAccName(e.target.value)}
                      placeholder="e.g. Travel EUR Reserve"
                      className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={openingAcc}
                      className="flex-1 h-10 text-xs font-semibold text-white bg-[#102B50] rounded hover:bg-[#2457A7]"
                    >
                      {openingAcc ? 'Opening...' : 'Create Account (0.00)'}
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="bg-white border border-[#E2E7ED] rounded-lg p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[#102B50]">{acc.account_name}</p>
                        <p className="font-mono text-xs text-[#667085] mt-0.5">
                          {acc.account_number}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#F4F6F8] border border-[#E2E7ED] text-[#2457A7]">
                        {acc.currency}
                      </span>
                    </div>
                    <p className="text-2xl font-bold font-mono tabular-nums text-[#102B50]">
                      {formatMoneyString(acc.balance, acc.currency)}
                    </p>
                    {acc.frozen_reason && (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                        Hold note: {acc.frozen_reason}
                      </p>
                    )}
                    <div className="flex items-center justify-between pt-3 border-t border-[#E2E7ED] text-xs">
                      <span className="text-[#667085]">
                        Opened {new Date(acc.opened_at).toLocaleDateString()} ·{' '}
                        <strong className="text-[#202A35]">{acc.status_display}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryAccountId(acc.id);
                          setActiveModule('history');
                        }}
                        className="font-semibold text-[#2457A7] hover:text-[#102B50]"
                      >
                        View Statement →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Transfers */}
          {activeModule === 'transfers' && (
            <div className="bg-white border border-[#E2E7ED] rounded-lg p-6 max-w-2xl space-y-5">
              <div>
                <h1 className="text-lg font-semibold text-[#102B50]">
                  Customer-to-Customer Transfer
                </h1>
                <p className="text-xs text-[#667085] mt-1">
                  Transfers occur between active accounts of matching currency and enter Pending Approval until authorized by a Transaction Approver.
                </p>
              </div>

              {transferError && (
                <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-700">
                  {transferError}
                </div>
              )}

              {transferStep === 'form' && (
                <form onSubmit={handleReviewTransfer} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#202A35] mb-1">
                      Source Account
                    </label>
                    <select
                      required
                      value={sourceAccountId}
                      onChange={(e) => setSourceAccountId(e.target.value)}
                      className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.account_number} ({acc.currency}) — Bal:{' '}
                          {formatMoneyString(acc.balance, acc.currency)} [{acc.status_display}]
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#202A35] mb-1">
                      Destination Account Number
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={destAccountNumber}
                        onChange={(e) => {
                          setDestAccountNumber(e.target.value);
                          setDestLookup(null);
                          setLookupError(null);
                        }}
                        placeholder="e.g. 101849201944"
                        className="flex-1 h-10 px-3 rounded border border-[#E2E7ED] text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={lookingUp || !destAccountNumber.trim()}
                        onClick={() => void handleLookupDestination()}
                        className="px-4 h-10 text-xs font-semibold rounded bg-[#F4F6F8] border border-[#E2E7ED] text-[#102B50] hover:bg-[#E2E7ED]/60"
                      >
                        {lookingUp ? 'Checking...' : 'Verify Recipient'}
                      </button>
                    </div>
                    {lookupError && (
                      <p className="text-xs text-red-600 mt-1">{lookupError}</p>
                    )}
                    {destLookup && (
                      <div className="mt-2 p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                        Verified Recipient: <strong>{destLookup.recipient_name}</strong> ·{' '}
                        {destLookup.account_name} ({destLookup.currency})
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#202A35] mb-1">
                        Amount {activeSourceAccount ? `(${activeSourceAccount.currency})` : ''}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        placeholder="250.00"
                        className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#202A35] mb-1">
                        Transfer Reference / Purpose
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={255}
                        value={transferReason}
                        onChange={(e) => setTransferReason(e.target.value)}
                        placeholder="e.g. Consulting invoice #104"
                        className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={accounts.length === 0}
                      className="px-5 py-2.5 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] disabled:opacity-50"
                    >
                      Review Transfer
                    </button>
                  </div>
                </form>
              )}

              {transferStep === 'confirm' && activeSourceAccount && (
                <div className="space-y-4">
                  <div className="bg-[#F4F6F8] border border-[#E2E7ED] rounded-md p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#667085]">From Account</span>
                      <span className="font-mono font-semibold text-[#102B50]">
                        {activeSourceAccount.account_number} ({activeSourceAccount.currency})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#667085]">To Account</span>
                      <span className="font-mono font-semibold text-[#102B50]">
                        {destAccountNumber.trim()}
                        {destLookup ? ` — ${destLookup.recipient_name}` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#667085]">Transfer Amount</span>
                      <span className="font-mono font-bold text-[#102B50]">
                        {formatMoneyString(transferAmount, activeSourceAccount.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#667085]">Description</span>
                      <span className="text-[#202A35]">{transferReason.trim()}</span>
                    </div>
                  </div>
                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      disabled={submittingTransfer}
                      onClick={() => setTransferStep('form')}
                      className="px-4 py-2 text-xs font-semibold bg-[#F4F6F8] border border-[#E2E7ED] rounded-md"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submittingTransfer}
                      onClick={() => void handleSubmitTransfer()}
                      className="px-5 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7]"
                    >
                      {submittingTransfer ? 'Submitting...' : 'Confirm & Queue Transfer'}
                    </button>
                  </div>
                </div>
              )}

              {transferStep === 'receipt' && submittedTransfer && (
                <div className="space-y-4">
                  <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-emerald-900">
                        Transfer Queued for Approval
                      </p>
                      <p className="text-emerald-800">
                        Reference <span className="font-mono font-semibold">{submittedTransfer.reference}</span> is now{' '}
                        <strong>{submittedTransfer.status_display}</strong>.
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setTransferAmount('');
                        setTransferReason('');
                        setDestLookup(null);
                        setTransferStep('form');
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#102B50] rounded-md"
                    >
                      Make Another Transfer
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveModule('history')}
                      className="px-4 py-2 text-xs font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md"
                    >
                      View History
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. Transaction History */}
          {activeModule === 'history' && (
            <div className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden">
              <div className="p-4 border-b border-[#E2E7ED] flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px]">
                  <Search
                    className="w-3.5 h-3.5 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search reference or description..."
                    className="w-full h-9 pl-9 pr-3 rounded border border-[#E2E7ED] text-xs"
                  />
                </div>
                <select
                  value={historyAccountId}
                  onChange={(e) => setHistoryAccountId(e.target.value)}
                  className="h-9 px-3 rounded border border-[#E2E7ED] text-xs"
                >
                  <option value="">All My Accounts</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.account_number} ({a.currency})
                    </option>
                  ))}
                </select>
                <select
                  value={historyCurrency}
                  onChange={(e) => setHistoryCurrency(e.target.value)}
                  className="h-9 px-3 rounded border border-[#E2E7ED] text-xs"
                >
                  <option value="">All Currencies</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
                <select
                  value={historyStatus}
                  onChange={(e) => setHistoryStatus(e.target.value)}
                  className="h-9 px-3 rounded border border-[#E2E7ED] text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="posted">Posted</option>
                  <option value="rejected">Rejected</option>
                  <option value="reversed">Reversed</option>
                </select>
              </div>

              {transactions.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#667085]">
                  No transactions match your filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F4F6F8] border-b border-[#E2E7ED] text-[#667085]">
                        <th className="py-2.5 px-4">Date &amp; Ref</th>
                        <th className="py-2.5 px-4">Type &amp; Description</th>
                        <th className="py-2.5 px-4">Counterparty</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                        <th className="py-2.5 px-4 text-right">Balance After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E7ED]">
                      {transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono text-[#102B50] font-semibold">
                              {tx.reference}
                            </p>
                            <p className="text-[11px] font-mono text-[#667085]">
                              {new Date(tx.created_at).toLocaleString()}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#202A35]">{tx.reason}</p>
                            <p className="text-[11px] text-[#667085]">
                              {tx.transaction_type_display}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-[#667085]">{tx.counterparty_label}</td>
                          <td className="py-3 px-4 whitespace-nowrap font-semibold">
                            <span
                              className={
                                tx.status === 'posted'
                                  ? 'text-[#15803D]'
                                  : tx.status === 'pending'
                                    ? 'text-amber-700'
                                    : 'text-[#DC2626]'
                              }
                            >
                              {tx.status_display}
                            </span>
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              tx.direction === 'credit' ? 'text-[#2457A7]' : 'text-[#202A35]'
                            }`}
                          >
                            {tx.direction === 'credit' ? '+' : '-'}
                            {formatMoneyString(tx.amount, tx.currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#667085] whitespace-nowrap">
                            {tx.balance_after
                              ? formatMoneyString(tx.balance_after, tx.currency)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 5. Notifications */}
          {activeModule === 'notifications' && (
            <div className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E7ED] flex items-center justify-between">
                <h1 className="text-sm font-semibold text-[#102B50]">
                  Banking Notifications ({unreadNotifsCount} unread)
                </h1>
                {unreadNotifsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2457A7] hover:text-[#102B50]"
                  >
                    <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#667085]">
                  You have no notifications yet.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E7ED]">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 flex items-start justify-between gap-4 ${
                        n.is_read ? 'bg-white' : 'bg-[#F4F6F8]/70'
                      }`}
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#102B50]">{n.title}</p>
                        <p className="text-xs text-[#667085]">{n.message}</p>
                        <p className="text-[11px] font-mono text-[#667085]">
                          {new Date(n.created_at).toLocaleString()}
                        </p>
                      </div>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(n.id)}
                          className="text-[11px] font-semibold text-[#2457A7] hover:text-[#102B50] whitespace-nowrap"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. Profile & Settings */}
          {activeModule === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="bg-white border border-[#E2E7ED] rounded-lg p-6 max-w-xl space-y-4"
            >
              <div>
                <h1 className="text-lg font-semibold text-[#102B50]">
                  Customer Profile &amp; Settings
                </h1>
                <p className="text-xs text-[#667085]">
                  Customer numbers, banking roles, and account balances are managed strictly by institutional ledger rules and cannot be edited here.
                </p>
              </div>

              {profileSavedMsg && (
                <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {profileSavedMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#F4F6F8] p-3.5 rounded border border-[#E2E7ED]">
                <div>
                  <span className="text-[#667085] block">Customer Number</span>
                  <span className="font-mono font-semibold text-[#102B50]">
                    {authMe.customer_profile?.customer_number || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[#667085] block">Email Address</span>
                  <span className="font-mono font-semibold text-[#102B50]">
                    {authMe.user.email}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202A35] mb-1">
                  Full Legal Name
                </label>
                <input
                  type="text"
                  required
                  value={profileFullName}
                  onChange={(e) => setProfileFullName(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202A35] mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#202A35] mb-1">
                  Residential / Correspondence Address
                </label>
                <input
                  type="text"
                  value={profileAddress}
                  onChange={(e) => setProfileAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded border border-[#E2E7ED] text-xs"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] disabled:opacity-50"
                >
                  {savingProfile ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
