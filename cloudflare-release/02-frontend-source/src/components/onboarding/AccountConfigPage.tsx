import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { OnboardingLayout } from './OnboardingLayout';
import { SearchableSelect, type SelectOption } from './SearchableSelect';
import { ACCOUNT_TYPES, CURRENCIES } from '../../data/internationalData';
import { saveAccountConfiguration } from '../../lib/onboardingApi';
import { useOnboarding } from '../../context/OnboardingContext';

interface AccountConfigPageProps {
  onNavigate: (path: string) => void;
  onReturnHome: () => void;
}

const CURRENCY_OPTIONS: SelectOption[] = CURRENCIES.map((c) => ({
  value: c.code,
  label: `${c.code} — ${c.name}`,
  secondary: c.symbol,
}));

export function AccountConfigPage({ onNavigate, onReturnHome }: AccountConfigPageProps) {
  const { application, setApplication } = useOnboarding();

  const [accountType, setAccountType] = useState(ACCOUNT_TYPES[0].id);
  const [baseCurrency, setBaseCurrency] = useState('USD');
  const [additionalCurrencies, setAdditionalCurrencies] = useState<string[]>([]);
  const [statementPreference, setStatementPreference] = useState('digital');
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [smsAlerts, setSmsAlerts] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!application?.accountConfig) return;
    setAccountType(application.accountConfig.accountType);
    setBaseCurrency(application.accountConfig.baseCurrency);
    setAdditionalCurrencies(application.accountConfig.additionalCurrencies || []);
    setStatementPreference(application.accountConfig.statementPreference || 'digital');
    setEmailAlerts(application.accountConfig.emailAlerts);
    setSmsAlerts(application.accountConfig.smsAlerts);
    setAcceptedTerms(application.accountConfig.acceptedTerms);
  }, [application]);

  const optionalCurrencies = useMemo(
    () => CURRENCIES.filter((c) => c.code !== baseCurrency).slice(0, 10),
    [baseCurrency]
  );

  function toggleAdditionalCurrency(code: string) {
    setAdditionalCurrencies((prev) =>
      prev.includes(code)
        ? prev.filter((item) => item !== code)
        : prev.length < 6
          ? [...prev, code]
          : prev
    );
  }

  const canSubmit = Boolean(accountType && baseCurrency && acceptedTerms);

  if (!application) {
    return (
      <OnboardingLayout
        currentStage="account_configuration"
        completedStages={[]}
        title="Account Configuration"
        subtitle="Sign in or start registration to configure your account preferences."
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
      const res = await saveAccountConfiguration({
        accountType,
        baseCurrency,
        additionalCurrencies: additionalCurrencies.filter((c) => c !== baseCurrency),
        statementPreference,
        emailAlerts,
        smsAlerts,
        acceptedTerms,
      });
      setApplication(res.application);
      onNavigate(res.nextRoute);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Unable to save account configuration.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OnboardingLayout
      currentStage="account_configuration"
      completedStages={application.completedStages}
      applicationId={application.appId}
      title="Account Configuration"
      onReturnHome={onReturnHome}
      onNavigateDashboard={() => onNavigate('/dashboard')}
    >
      <form onSubmit={handleSubmit} className="space-y-8">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-md border border-[#DC2626]/30 bg-[#DC2626]/5 text-sm text-[#B91C1C]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        {/* Account Type */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#102B50] border-b border-[#E2E7ED] pb-2">
            Account Type <span className="text-[#DC2626]">*</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {ACCOUNT_TYPES.map((type) => {
              const selected = accountType === type.id;
              return (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => setAccountType(type.id)}
                  className={`text-left p-4 rounded-md border transition-colors ${
                    selected
                      ? 'border-[#102B50] bg-[#102B50]/[0.03] ring-1 ring-[#102B50]'
                      : 'border-[#D0D7DE] bg-white hover:border-[#2457A7]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-[#102B50]">{type.title}</span>
                    {selected && (
                      <Check className="w-4 h-4 text-[#0F766E] shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-xs text-[#667085] mt-1 leading-relaxed">{type.summary}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Currency Selection */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-[#102B50] border-b border-[#E2E7ED] pb-2">
            Currency Configuration
          </h2>
          <div className="max-w-md">
            <SearchableSelect
              id="ac-base-currency"
              label="Preferred Base Currency"
              placeholder="Search currency (USD, EUR, GBP, CHF...)"
              value={baseCurrency}
              options={CURRENCY_OPTIONS}
              onChange={(code) => {
                setBaseCurrency(code);
                setAdditionalCurrencies((prev) => prev.filter((c) => c !== code));
              }}
              required
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]">
              Additional Currencies (Optional, up to 6)
            </p>
            <div className="flex flex-wrap gap-2">
              {optionalCurrencies.map((currency) => {
                const selected = additionalCurrencies.includes(currency.code);
                return (
                  <button
                    key={currency.code}
                    type="button"
                    onClick={() => toggleAdditionalCurrency(currency.code)}
                    className={`px-3 py-1.5 rounded-md border text-xs font-mono transition-colors ${
                      selected
                        ? 'bg-[#102B50] border-[#102B50] text-white font-semibold'
                        : 'bg-white border-[#D0D7DE] text-[#202A35] hover:border-[#2457A7]'
                    }`}
                  >
                    {currency.code}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Statement & Alert Preferences */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-[#102B50] border-b border-[#E2E7ED] pb-2">
            Statement &amp; Notification Preferences
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="ac-statements"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Statement Delivery
              </label>
              <select
                id="ac-statements"
                value={statementPreference}
                onChange={(e) => setStatementPreference(e.target.value)}
                className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] bg-white text-sm text-[#202A35] focus:outline-none focus:border-[#2457A7]"
              >
                <option value="digital">Digital Monthly PDF Statements</option>
                <option value="on-demand">On-Demand Portal Download</option>
                <option value="both">Digital &amp; On-Demand Archive</option>
              </select>
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex items-center gap-2.5 text-sm text-[#202A35] cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailAlerts}
                  onChange={(e) => setEmailAlerts(e.target.checked)}
                  className="w-4 h-4 accent-[#102B50]"
                />
                <span>Receive transaction alerts by email</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-[#202A35] cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsAlerts}
                  onChange={(e) => setSmsAlerts(e.target.checked)}
                  className="w-4 h-4 accent-[#102B50]"
                />
                <span>Receive security alerts by SMS</span>
              </label>
            </div>
          </div>
        </div>

        {/* Terms & Privacy Mandatory Agreement */}
        <div className="rounded-md border border-[#D0D7DE] bg-[#F4F6F8] p-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[#102B50] shrink-0"
              required
            />
            <span className="text-sm text-[#102B50] font-medium leading-relaxed">
              I have read and agree to the Terms and Conditions and Privacy Policy.
            </span>
          </label>
        </div>

        <div className="pt-4 border-t border-[#E2E7ED] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/identity-verification')}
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
            <span>{submitting ? 'SAVING...' : 'PROCEED'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </OnboardingLayout>
  );
}
