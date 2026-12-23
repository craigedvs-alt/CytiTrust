import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, AlertCircle } from 'lucide-react';
import { OnboardingLayout } from './OnboardingLayout';
import { SearchableSelect, type SelectOption } from './SearchableSelect';
import { COUNTRIES, getCountryByName } from '../../data/internationalData';
import { registerCustomer } from '../../lib/onboardingApi';
import { useOnboarding } from '../../context/OnboardingContext';
import { isTurnstileEnabled, TurnstileWidget } from '../TurnstileWidget';

interface RegistrationPageProps {
  onNavigate: (path: string) => void;
  onReturnHome: () => void;
}

const COUNTRY_OPTIONS: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.name,
  label: c.name,
  secondary: c.dialCode,
  searchKeywords: `${c.code} ${c.nationality}`,
}));

const CALLING_CODE_OPTIONS: SelectOption[] = Array.from(
  new Map(
    COUNTRIES.map((c) => [
      `${c.code}:${c.dialCode}`,
      {
        value: `${c.code}:${c.dialCode}`,
        label: `${c.dialCode}`,
        secondary: c.code,
        searchKeywords: `${c.name} ${c.dialCode}`,
      },
    ])
  ).values()
);

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function RegistrationPage({ onNavigate, onReturnHome }: RegistrationPageProps) {
  const { setSession } = useOnboarding();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [countryOfResidence, setCountryOfResidence] = useState('');
  const [dialSelection, setDialSelection] = useState('US:+1');
  const [mobileNumber, setMobileNumber] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');

  const selectedDialCode = useMemo(
    () => dialSelection.split(':')[1] || '+1',
    [dialSelection]
  );

  const cleanedPhone = useMemo(
    () => mobileNumber.replace(/[^\d]/g, ''),
    [mobileNumber]
  );

  const errors = useMemo(() => {
    const map: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      map.fullName = 'Enter your full legal name as it appears on your identification.';
    }
    if (!email.trim()) {
      map.email = 'Email address is required.';
    } else if (!isValidEmail(email)) {
      map.email = 'Enter a valid email address (for example, name@domain.com).';
    }
    if (!cleanedPhone) {
      map.mobileNumber = 'Mobile number is required.';
    } else if (cleanedPhone.length < 6 || cleanedPhone.length > 15) {
      map.mobileNumber = 'Enter between 6 and 15 numeric digits without the country code.';
    }
    if (!countryOfResidence) {
      map.countryOfResidence = 'Select your country of residence.';
    }
    return map;
  }, [fullName, email, cleanedPhone, countryOfResidence]);

  const isFormValid = Object.keys(errors).length === 0;

  function handleCountryChange(name: string) {
    setCountryOfResidence(name);
    setTouched((prev) => ({ ...prev, countryOfResidence: true }));
    const info = getCountryByName(name);
    if (info) {
      setDialSelection(`${info.code}:${info.dialCode}`);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched({
      fullName: true,
      email: true,
      mobileNumber: true,
      countryOfResidence: true,
    });
    if (!isFormValid || submitting) return;

    if (isTurnstileEnabled() && !turnstileToken) {
      setServerError('Please complete the security verification check before proceeding.');
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const result = await registerCustomer({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        mobileCountryCode: selectedDialCode,
        mobileNumber: cleanedPhone,
        countryOfResidence,
        turnstileToken: turnstileToken || undefined,
      });
      setSession(result.token, result.application);
      onNavigate(result.nextRoute);
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : 'Unable to complete registration. Please review your details and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OnboardingLayout
      currentStage="registration"
      completedStages={[]}
      title="Account Registration"
      onReturnHome={onReturnHome}
      onNavigateDashboard={() => onNavigate('/dashboard')}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-md border border-[#DC2626]/30 bg-[#DC2626]/5 text-sm text-[#B91C1C]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">{serverError}</p>
              {serverError.toLowerCase().includes('already exists') && (
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard')}
                  className="text-xs font-semibold text-[#102B50] underline hover:text-[#2457A7]"
                >
                  Go to Customer Sign In &amp; Dashboard
                </button>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="md:col-span-2 space-y-1.5">
            <label
              htmlFor="reg-full-name"
              className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
            >
              Full Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="reg-full-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, fullName: true }))}
              placeholder="e.g. James Arthur Bennett"
              className={`w-full h-11 px-3.5 rounded-md border text-sm text-[#202A35] placeholder:text-[#667085] focus:outline-none transition-colors ${
                touched.fullName && errors.fullName
                  ? 'border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/15'
                  : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
              }`}
            />
            {touched.fullName && errors.fullName && (
              <p className="text-xs text-[#DC2626]">{errors.fullName}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-email"
              className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
            >
              Email Address <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
              placeholder="name@example.com"
              className={`w-full h-11 px-3.5 rounded-md border text-sm text-[#202A35] placeholder:text-[#667085] focus:outline-none transition-colors ${
                touched.email && errors.email
                  ? 'border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/15'
                  : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
              }`}
            />
            {touched.email && errors.email && (
              <p className="text-xs text-[#DC2626]">{errors.email}</p>
            )}
          </div>

          <SearchableSelect
            id="reg-country"
            label="Country of Residence"
            placeholder="Search or select country"
            value={countryOfResidence}
            options={COUNTRY_OPTIONS}
            onChange={handleCountryChange}
            required
            error={touched.countryOfResidence ? errors.countryOfResidence : undefined}
          />

          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4 items-start">
            <SearchableSelect
              id="reg-calling-code"
              label="Calling Code"
              placeholder="+1"
              value={dialSelection}
              options={CALLING_CODE_OPTIONS}
              onChange={setDialSelection}
              required
            />

            <div className="space-y-1.5">
              <label
                htmlFor="reg-mobile"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Mobile Number <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="reg-mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, mobileNumber: true }))}
                placeholder="e.g. 2125550198"
                className={`w-full h-11 px-3.5 rounded-md border font-mono text-sm text-[#202A35] placeholder:font-sans placeholder:text-[#667085] focus:outline-none transition-colors ${
                  touched.mobileNumber && errors.mobileNumber
                    ? 'border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/15'
                    : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                }`}
              />
              {touched.mobileNumber && errors.mobileNumber && (
                <p className="text-xs text-[#DC2626]">{errors.mobileNumber}</p>
              )}
            </div>
          </div>
        </div>

        <TurnstileWidget
          onToken={setTurnstileToken}
          onReset={() => setTurnstileToken('')}
        />

        <div className="pt-4 border-t border-[#E2E7ED] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-[#667085]">
            Already registered?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="font-semibold text-[#2457A7] hover:text-[#102B50] underline"
            >
              Sign in to resume or track status
            </button>
          </div>

          <button
            type="submit"
            disabled={!isFormValid || submitting}
            className="inline-flex items-center justify-center gap-2 px-8 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold tracking-wide hover:bg-[#2457A7] disabled:bg-[#98A2B3] disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <span>{submitting ? 'SAVING...' : 'PROCEED'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </OnboardingLayout>
  );
}
