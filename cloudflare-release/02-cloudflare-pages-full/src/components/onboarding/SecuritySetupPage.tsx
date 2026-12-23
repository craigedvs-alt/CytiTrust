import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { OnboardingLayout } from './OnboardingLayout';
import { saveSecuritySetup } from '../../lib/onboardingApi';
import { useOnboarding } from '../../context/OnboardingContext';

interface SecuritySetupPageProps {
  onNavigate: (path: string) => void;
  onReturnHome: () => void;
}

function getPasswordStrength(password: string): {
  score: number;
  label: string;
  barClass: string;
} {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (!password) return { score: 0, label: 'Not entered', barClass: 'bg-[#E2E7ED]' };
  if (score <= 2) return { score: 1, label: 'Weak', barClass: 'bg-[#DC2626]' };
  if (score === 3) return { score: 2, label: 'Fair', barClass: 'bg-[#D97706]' };
  if (score === 4) return { score: 3, label: 'Strong', barClass: 'bg-[#2457A7]' };
  return { score: 4, label: 'Very Strong', barClass: 'bg-[#0F766E]' };
}

export function SecuritySetupPage({ onNavigate, onReturnHome }: SecuritySetupPageProps) {
  const { application, setApplication } = useOnboarding();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [transactionPin, setTransactionPin] = useState('');
  const [confirmTransactionPin, setConfirmTransactionPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const passwordValid = useMemo(() => {
    return (
      password.length >= 8 &&
      /[A-Z]/.test(password) &&
      /[a-z]/.test(password) &&
      /\d/.test(password)
    );
  }, [password]);

  const passwordMatch = Boolean(password && confirmPassword && password === confirmPassword);
  const pinValid = /^\d{4,6}$/.test(transactionPin);
  const pinMatch = Boolean(
    transactionPin && confirmTransactionPin && transactionPin === confirmTransactionPin
  );
  const canSubmit = passwordValid && passwordMatch && pinValid && pinMatch;

  if (!application) {
    return (
      <OnboardingLayout
        currentStage="security_setup"
        completedStages={[]}
        title="Security Setup"
        subtitle="Sign in or start registration to configure your password and transaction PIN."
        onReturnHome={onReturnHome}
      >
        <div className="py-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/register')}
            className="px-6 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold hover:bg-[#2457A7]"
          >
            Start Registration
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/dashboard')}
            className="px-6 py-3 rounded-md border border-[#D0D7DE] bg-white text-[#102B50] text-sm font-semibold"
          >
            Customer Sign In
          </button>
        </div>
      </OnboardingLayout>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || submitting) return;
    setServerError(null);
    setSubmitting(true);
    try {
      const res = await saveSecuritySetup({
        password,
        confirmPassword,
        pin: transactionPin,
        confirmPin: confirmTransactionPin,
      });
      setApplication(res.application);
      onNavigate(res.nextRoute);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Unable to save security settings.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OnboardingLayout
      currentStage="security_setup"
      completedStages={application.completedStages}
      applicationId={application.appId}
      onReturnHome={onReturnHome}
      onNavigateDashboard={() => onNavigate('/dashboard')}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-8">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-md border border-[#DC2626]/30 bg-[#DC2626]/5 text-sm text-[#B91C1C]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        {/* Section A: Create Password */}
        <section aria-labelledby="security-password-heading" className="space-y-4">
          <div className="border-b border-[#E2E7ED] pb-2">
            <h2 id="security-password-heading" className="text-sm font-semibold text-[#102B50]">
              A. Create Password
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Minimum 8 characters with uppercase, lowercase, and at least one number.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="sec-password"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Password <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <input
                  id="sec-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full h-11 pl-3.5 pr-11 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#102B50]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {password && (
                <div className="pt-1 space-y-1">
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className={`h-1 rounded-full ${
                          idx <= strength.score ? strength.barClass : 'bg-[#E2E7ED]'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Strength: <span className="font-semibold text-[#102B50]">{strength.label}</span>
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sec-confirm-password"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Confirm Password <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <input
                  id="sec-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className={`w-full h-11 pl-3.5 pr-11 rounded-md border text-sm focus:outline-none ${
                    confirmPassword && !passwordMatch
                      ? 'border-[#DC2626]'
                      : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#102B50]"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {confirmPassword && !passwordMatch && (
                <p className="text-xs text-[#DC2626]">Passwords do not match.</p>
              )}
            </div>
          </div>
        </section>

        {/* Section B: Set Transaction PIN */}
        <section aria-labelledby="security-pin-heading" className="space-y-4">
          <div className="border-b border-[#E2E7ED] pb-2">
            <h2 id="security-pin-heading" className="text-sm font-semibold text-[#102B50]">
              B. Set Transaction PIN
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Choose a 4 to 6 digit numeric PIN used to authorize transfers and account actions.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="sec-pin"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Transaction PIN <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <input
                  id="sec-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="off"
                  value={transactionPin}
                  onChange={(e) => setTransactionPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                  placeholder="4–6 digits"
                  className={`w-full h-11 pl-3.5 pr-11 rounded-md border font-mono tracking-widest text-sm focus:outline-none ${
                    transactionPin && !pinValid
                      ? 'border-[#DC2626]'
                      : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Hide transaction PIN' : 'Show transaction PIN'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#102B50]"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {transactionPin && !pinValid && (
                <p className="text-xs text-[#DC2626]">PIN must be 4 to 6 numeric digits.</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sec-confirm-pin"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Confirm Transaction PIN <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <input
                  id="sec-confirm-pin"
                  type={showConfirmPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="off"
                  value={confirmTransactionPin}
                  onChange={(e) =>
                    setConfirmTransactionPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6))
                  }
                  placeholder="Re-enter 4–6 digits"
                  className={`w-full h-11 pl-3.5 pr-11 rounded-md border font-mono tracking-widest text-sm focus:outline-none ${
                    confirmTransactionPin && !pinMatch
                      ? 'border-[#DC2626]'
                      : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPin((prev) => !prev)}
                  aria-label={showConfirmPin ? 'Hide confirm transaction PIN' : 'Show confirm transaction PIN'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#667085] hover:text-[#102B50]"
                >
                  {showConfirmPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmTransactionPin && !pinMatch && (
                <p className="text-xs text-[#DC2626]">Transaction PIN entries do not match.</p>
              )}
            </div>
          </div>
        </section>

        <div className="pt-4 border-t border-[#E2E7ED] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/account-configuration')}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-[#D0D7DE] bg-white text-sm font-semibold text-[#102B50] hover:bg-[#F4F6F8] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>BACK</span>
          </button>

          <button
            type="submit"
            disabled={!canSubmit || submitting}
            className="inline-flex items-center gap-2 px-8 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold tracking-wide hover:bg-[#2457A7] disabled:bg-[#98A2B3] disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <span>{submitting ? 'SUBMITTING...' : 'PROCEED'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </OnboardingLayout>
  );
}
