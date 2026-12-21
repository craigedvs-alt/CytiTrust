import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  CreditCard,
  LogOut,
  PlusCircle,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  fundDemoAccount,
  loginCustomer,
} from '../../lib/onboardingApi';
import { formatCountdown, formatDurationLabel } from '../../data/internationalData';
import { useOnboarding } from '../../context/OnboardingContext';
import { CustomerAvatarPicker } from './CustomerAvatarPicker';

interface CustomerDashboardPageProps {
  onNavigate: (path: string) => void;
  onReturnHome: () => void;
}

function nextRouteForStage(stage: string): string {
  switch (stage) {
    case 'personal_information':
      return '/personal-information';
    case 'identity_verification':
      return '/identity-verification';
    case 'account_configuration':
      return '/account-configuration';
    case 'security_setup':
      return '/security-setup';
    case 'account_verification':
      return '/account-verification';
    default:
      return '/dashboard';
  }
}

export function CustomerDashboardPage({
  onNavigate,
  onReturnHome,
}: CustomerDashboardPageProps) {
  const { application, setSession, setApplication, refreshApplication, clearSession } =
    useOnboarding();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState(Date.now());

  const [fundAmount, setFundAmount] = useState('500');
  const [fundMethod, setFundMethod] = useState('DEMO Bank Transfer');
  const [funding, setFunding] = useState(false);
  const [fundMessage, setFundMessage] = useState<string | null>(null);
  const [fundError, setFundError] = useState<string | null>(null);

  const appStatus = application?.status ?? null;
  const verificationDeadline = application?.verificationDeadline ?? null;

  // Live countdown ticker while VERIFICATION PENDING
  useEffect(() => {
    if (appStatus !== 'VERIFICATION PENDING' || !verificationDeadline) {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [appStatus, verificationDeadline]);

  // Poll server when timer hits 0 so backend auto-approval propagates cleanly
  useEffect(() => {
    if (appStatus !== 'VERIFICATION PENDING' || !verificationDeadline) {
      return;
    }
    const remaining = Math.ceil((verificationDeadline - nowMs) / 1000);
    if (remaining <= 0) {
      void refreshApplication().catch(() => {});
    }
  }, [nowMs, appStatus, verificationDeadline, refreshApplication]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await loginCustomer({ email: email.trim().toLowerCase(), password });
      setSession(res.token, res.application);
      setPassword('');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Unable to sign in. Check your email and password.'
      );
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleFundSubmit(e: FormEvent) {
    e.preventDefault();
    setFundError(null);
    setFundMessage(null);
    const amountNum = Number(fundAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFundError('Enter a valid positive funding amount.');
      return;
    }
    setFunding(true);
    try {
      const res = await fundDemoAccount({ amount: amountNum, method: fundMethod });
      setApplication(res.application);
      setFundMessage(
        `Added ${application?.accountConfig?.baseCurrency || 'USD'} ${amountNum.toFixed(2)} (DEMO simulation).`
      );
    } catch (err) {
      setFundError(err instanceof Error ? err.message : 'Unable to process demo funding.');
    } finally {
      setFunding(false);
    }
  }

  const remainingSeconds =
    application?.status === 'VERIFICATION PENDING' && application.verificationDeadline
      ? Math.max(0, Math.ceil((application.verificationDeadline - nowMs) / 1000))
      : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F8] text-[#202A35]">
      <header className="bg-white border-b border-[#E2E7ED] sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 h-18 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0 min-w-0">
            <CustomerAvatarPicker
              profileKey={application?.appId || 'guest'}
              customerName={application?.fullName}
            />
            <span className="text-xs font-bold tracking-[0.12em] uppercase text-[#102B50] truncate">
              CUSTOMER DASHBOARD
            </span>
          </div>

          <div className="flex items-center gap-3">
            {application && (
              <button
                type="button"
                onClick={() => void clearSession()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#667085] hover:text-[#102B50] border border-[#E2E7ED] rounded-md bg-white whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onReturnHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102B50] hover:text-[#2457A7] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-6 py-8 sm:py-10">
        {!application ? (
          <div className="max-w-md mx-auto bg-white border border-[#E2E7ED] rounded-lg shadow-sm overflow-hidden">
            <div className="bg-[#102B50] px-6 py-6 border-b-[3px] border-[#C5A46D]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C5A46D]">
                Customer Access
              </p>
              <h1 className="text-xl font-semibold text-white mt-1">
                Sign In to Your Application Dashboard
              </h1>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                Track verification status, resume onboarding, or manage your approved account.
              </p>
            </div>

            <form onSubmit={handleLogin} className="p-6 space-y-5">
              {loginError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-md border border-[#DC2626]/30 bg-[#DC2626]/5 text-xs text-[#B91C1C]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{loginError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="dash-email"
                  className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
                >
                  Registered Email Address
                </label>
                <input
                  id="dash-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dash-password"
                  className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
                >
                  Password
                </label>
                <input
                  id="dash-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15"
                />
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold hover:bg-[#2457A7] disabled:opacity-60 transition-colors"
              >
                {loginLoading ? 'Signing in...' : 'Sign In'}
              </button>

              <div className="pt-3 border-t border-[#E2E7ED] text-center text-xs text-[#667085]">
                New customer?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/register')}
                  className="font-semibold text-[#2457A7] hover:text-[#102B50] underline"
                >
                  Start Account Registration
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Save & Continue Banner if Incomplete */}
            {application.currentStage !== 'completed' &&
              application.status !== 'VERIFICATION PENDING' &&
              application.status !== 'APPROVED' &&
              application.status !== 'REJECTED' && (
                <section className="bg-white border border-[#2457A7]/30 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#102B50]">
                      Continue Your Saved Application
                    </p>
                    <p className="text-xs text-[#667085] mt-0.5">
                      Pick up right where you left off to complete onboarding.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(nextRouteForStage(application.currentStage))}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#102B50] text-white text-xs font-semibold hover:bg-[#2457A7] whitespace-nowrap shrink-0"
                  >
                    <span>Save &amp; Continue</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </section>
              )}

            {/* Minimal status notice when pending or rejected */}
            {application.status === 'VERIFICATION PENDING' && (
              <section className="bg-white border border-[#E2E7ED] rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-[#B45309]">
                  VERIFICATION PENDING
                  {application.verificationDurationSeconds
                    ? ` — review window: ${formatDurationLabel(application.verificationDurationSeconds)}`
                    : ''}
                </p>
                {application.verificationDeadline && (
                  <div className="inline-flex items-center gap-2 text-xs font-mono tabular-nums text-[#B45309] bg-[#FEF3C7]/60 border border-[#D97706]/30 rounded px-3 py-1.5">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Auto-review window: <strong>{formatCountdown(remainingSeconds)}</strong>
                    </span>
                  </div>
                )}
              </section>
            )}

            {application.status === 'REJECTED' && (
              <section className="p-4 rounded-md bg-[#DC2626]/5 border border-[#DC2626]/30 text-sm text-[#B91C1C]">
                <strong>Application Rejected:</strong>{' '}
                {application.statusNote || 'Please contact support via Live Chat for details.'}
              </section>
            )}

            {/* APPROVED (DEMO APPROVAL) Account, Virtual Card & Simulation Funding */}
            {application.status === 'APPROVED' && application.demoAccount && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Account Details + Virtual Card */}
                <section className="lg:col-span-2 bg-white border border-[#E2E7ED] rounded-lg p-6 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E7ED] pb-4">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-[#0F766E]" aria-hidden="true" />
                      <div>
                        <h2 className="text-base font-semibold text-[#102B50]">
                          DEMO APPROVAL — Active Test Account
                        </h2>
                        <p className="text-xs text-[#667085]">
                          All account numbers, virtual cards, and balances below are simulation records for testing only.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-md bg-[#F4F6F8] border border-[#E2E7ED] space-y-3">
                      <div className="flex items-center justify-between text-xs text-[#667085]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#102B50]">
                          <Wallet className="w-4 h-4 text-[#2457A7]" />
                          <span>{application.accountConfig?.accountType || 'Account'}</span>
                        </span>
                        <span className="font-mono font-semibold text-[#102B50]">
                          {application.accountConfig?.baseCurrency || 'USD'}
                        </span>
                      </div>

                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-[#667085]">
                          Available Demo Balance
                        </p>
                        <p className="text-2xl font-semibold font-mono tabular-nums text-[#102B50] mt-0.5">
                          {application.accountConfig?.baseCurrency || 'USD'}{' '}
                          {application.demoAccount.demoBalance.toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </p>
                      </div>

                      <dl className="space-y-1.5 text-xs pt-2 border-t border-[#E2E7ED]">
                        <div className="flex justify-between gap-2">
                          <dt className="text-[#667085]">Demo Account No.</dt>
                          <dd className="font-mono font-semibold text-[#102B50]">
                            {application.demoAccount.demoAccountNumber}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-[#667085]">Demo IBAN</dt>
                          <dd className="font-mono text-[#202A35] truncate">
                            {application.demoAccount.demoIban}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-[#667085]">Routing Ref</dt>
                          <dd className="font-mono text-[#202A35]">
                            {application.demoAccount.demoRoutingRef}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* DEMO VIRTUAL CARD */}
                    <div className="p-5 rounded-lg bg-[#102B50] text-white flex flex-col justify-between min-h-[190px] border border-[#C5A46D]/40">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C5A46D]">
                            {application.demoAccount.demoCardLabel}
                          </p>
                          <p className="text-xs text-slate-300 mt-0.5">Cytitrustfund Bank Plc</p>
                        </div>
                        <CreditCard className="w-5 h-5 text-[#C5A46D]" aria-hidden="true" />
                      </div>

                      <p className="font-mono text-base tracking-[0.18em] my-4">
                        •••• •••• •••• {application.demoAccount.demoCardLast4}
                      </p>

                      <div className="flex items-end justify-between gap-2 text-xs">
                        <div>
                          <p className="text-[10px] uppercase text-slate-400">Cardholder</p>
                          <p className="font-semibold truncate max-w-[160px]">
                            {application.fullName}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] uppercase text-slate-400">Expires</p>
                          <p className="font-mono">{application.demoAccount.demoCardExpiry}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Demo Funding Ledger */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#667085]">
                      Recent Demo Funding Activity
                    </h3>
                    {application.demoAccount.demoLedger.length === 0 ? (
                      <p className="text-xs text-[#667085] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md px-4 py-3">
                        No simulation deposits yet. Use the Fund Account panel to add test funds.
                      </p>
                    ) : (
                      <div className="border border-[#E2E7ED] rounded-md divide-y divide-[#E2E7ED]">
                        {application.demoAccount.demoLedger.slice(0, 6).map((entry) => (
                          <div
                            key={entry.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#102B50] truncate">
                                {entry.method}
                              </p>
                              <p className="text-[11px] font-mono text-[#667085]">
                                {entry.reference} ·{' '}
                                {new Date(entry.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-[#0F766E] whitespace-nowrap shrink-0">
                              +{entry.currency} {entry.amount.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                {/* Fund Account (Simulation Only) */}
                <section className="bg-white border border-[#E2E7ED] rounded-lg p-6 space-y-4">
                  <div className="border-b border-[#E2E7ED] pb-3">
                    <h2 className="text-base font-semibold text-[#102B50] flex items-center gap-2">
                      <PlusCircle className="w-4 h-4 text-[#2457A7]" aria-hidden="true" />
                      <span>Fund Account (DEMO)</span>
                    </h2>
                    <p className="text-xs text-[#667085] mt-1">
                      Simulation only — no real money or payment cards are charged.
                    </p>
                  </div>

                  <form onSubmit={handleFundSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="demo-fund-amount"
                        className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
                      >
                        Amount ({application.accountConfig?.baseCurrency || 'USD'})
                      </label>
                      <input
                        id="demo-fund-amount"
                        type="number"
                        min="1"
                        max="1000000"
                        step="0.01"
                        value={fundAmount}
                        onChange={(e) => setFundAmount(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] font-mono text-sm focus:outline-none focus:border-[#2457A7]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="demo-fund-method"
                        className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
                      >
                        Simulation Method
                      </label>
                      <select
                        id="demo-fund-method"
                        value={fundMethod}
                        onChange={(e) => setFundMethod(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] bg-white text-sm focus:outline-none focus:border-[#2457A7]"
                      >
                        <option value="DEMO Bank Transfer">DEMO Bank Transfer</option>
                        <option value="DEMO Wire Settlement">DEMO Wire Settlement</option>
                        <option value="DEMO Test Deposit">DEMO Test Deposit</option>
                      </select>
                    </div>

                    {fundError && (
                      <p className="text-xs text-[#DC2626] bg-[#DC2626]/5 border border-[#DC2626]/20 rounded px-3 py-2">
                        {fundError}
                      </p>
                    )}
                    {fundMessage && (
                      <p className="text-xs text-[#0F766E] bg-[#0F766E]/5 border border-[#0F766E]/20 rounded px-3 py-2">
                        {fundMessage}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={funding}
                      className="w-full py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold hover:bg-[#2457A7] disabled:opacity-60 transition-colors"
                    >
                      {funding ? 'Adding Demo Funds...' : 'Add Simulated Funds'}
                    </button>
                  </form>
                </section>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
