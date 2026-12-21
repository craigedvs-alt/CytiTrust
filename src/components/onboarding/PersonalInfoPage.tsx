import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight } from 'lucide-react';
import { OnboardingLayout } from './OnboardingLayout';
import { SearchableSelect, type SelectOption } from './SearchableSelect';
import {
  COUNTRIES,
  extractNameParts,
  getAddressFieldsForCountry,
  getCountryByName,
} from '../../data/internationalData';
import { savePersonalInformation } from '../../lib/onboardingApi';
import { useOnboarding } from '../../context/OnboardingContext';

interface PersonalInfoPageProps {
  onNavigate: (path: string) => void;
  onReturnHome: () => void;
}

const COUNTRY_OPTIONS: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.name,
  label: c.name,
  secondary: c.code,
  searchKeywords: c.nationality,
}));

const NATIONALITY_OPTIONS: SelectOption[] = Array.from(
  new Map(
    COUNTRIES.map((c) => [
      c.nationality,
      {
        value: c.nationality,
        label: c.nationality,
        secondary: c.name,
      },
    ])
  ).values()
);

function isoToUsDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso;
  return `${match[2]}/${match[3]}/${match[1]}`;
}

function parseUsDateToIso(input: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return null;
  const test = new Date(Date.UTC(year, month - 1, day));
  if (
    test.getUTCFullYear() !== year ||
    test.getUTCMonth() !== month - 1 ||
    test.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[3]}-${match[1]}-${match[2]}`;
}

function formatUsDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function PersonalInfoPage({ onNavigate, onReturnHome }: PersonalInfoPageProps) {
  const { application, setApplication } = useOnboarding();

  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nationality, setNationality] = useState('');
  const [countryOfResidence, setCountryOfResidence] = useState('');
  const [address, setAddress] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!application) return;
    if (application.personalInfo) {
      setFirstName(application.personalInfo.firstName);
      setMiddleName(application.personalInfo.middleName);
      setLastName(application.personalInfo.lastName);
      setDateOfBirth(isoToUsDate(application.personalInfo.dateOfBirth));
      setNationality(application.personalInfo.nationality);
      setCountryOfResidence(application.personalInfo.countryOfResidence);
      setAddress(application.personalInfo.address || {});
    } else {
      const parts = extractNameParts(application.fullName);
      setFirstName(parts.firstName);
      setMiddleName(parts.middleName);
      setLastName(parts.lastName);
      setCountryOfResidence(application.countryOfResidence);
      const country = getCountryByName(application.countryOfResidence);
      if (country) {
        setNationality(country.nationality);
      }
    }
  }, [application]);

  const addressFields = useMemo(
    () => getAddressFieldsForCountry(countryOfResidence),
    [countryOfResidence]
  );

  const errors = useMemo(() => {
    const map: Record<string, string> = {};
    if (!firstName.trim()) map.firstName = 'First name is required.';
    if (!lastName.trim()) map.lastName = 'Last name is required.';
    if (!dateOfBirth) {
      map.dateOfBirth = 'Date of birth is required.';
    } else {
      const iso = parseUsDateToIso(dateOfBirth);
      if (!iso) {
        map.dateOfBirth = 'Enter a valid date of birth in MM/DD/YYYY format.';
      } else {
        const dob = Date.parse(iso);
        const ageYears = (Date.now() - dob) / (1000 * 60 * 60 * 24 * 365.25);
        if (ageYears < 18) {
          map.dateOfBirth = 'Applicants must be at least 18 years old.';
        }
      }
    }
    if (!nationality) map.nationality = 'Select your nationality.';
    if (!countryOfResidence) map.countryOfResidence = 'Select your country of residence.';
    for (const field of addressFields) {
      if (field.required && !(address[field.key] || '').trim()) {
        map[`addr_${field.key}`] = `${field.label} is required.`;
      }
    }
    return map;
  }, [firstName, lastName, dateOfBirth, nationality, countryOfResidence, addressFields, address]);

  const isFormValid = Object.keys(errors).length === 0;

  if (!application) {
    return (
      <OnboardingLayout
        currentStage="personal_information"
        completedStages={[]}
        title="Personal Information"
        subtitle="Please start with Account Registration or sign in to resume a saved application."
        onReturnHome={onReturnHome}
      >
        <div className="py-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/register')}
            className="px-6 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold hover:bg-[#2457A7]"
          >
            Go to Account Registration
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/dashboard')}
            className="px-6 py-3 rounded-md bg-white border border-[#D0D7DE] text-[#102B50] text-sm font-semibold hover:bg-[#F4F6F8]"
          >
            Customer Sign In
          </button>
        </div>
      </OnboardingLayout>
    );
  }

  function handleCountryChange(nextCountry: string) {
    setCountryOfResidence(nextCountry);
    setAddress({});
    setTouched((prev) => ({ ...prev, countryOfResidence: true }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nextTouched: Record<string, boolean> = {
      firstName: true,
      lastName: true,
      dateOfBirth: true,
      nationality: true,
      countryOfResidence: true,
    };
    for (const f of addressFields) {
      nextTouched[`addr_${f.key}`] = true;
    }
    setTouched(nextTouched);
    if (!isFormValid || submitting) return;

    setServerError(null);
    setSubmitting(true);
    try {
      const payloadAddress: Record<string, string> = {};
      for (const f of addressFields) {
        if ((address[f.key] || '').trim()) {
          payloadAddress[f.key] = address[f.key].trim();
        }
      }
      const isoDob = parseUsDateToIso(dateOfBirth);
      if (!isoDob) {
        setServerError('Enter a valid date of birth in MM/DD/YYYY format.');
        setSubmitting(false);
        return;
      }
      const res = await savePersonalInformation({
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        dateOfBirth: isoDob,
        nationality,
        countryOfResidence,
        address: payloadAddress,
      });
      setApplication(res.application);
      onNavigate(res.nextRoute);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Unable to save personal information.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OnboardingLayout
      currentStage="personal_information"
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

        {/* Section 1: Legal Name & Personal Details */}
        <div className="space-y-4">
          <div className="border-b border-[#E2E7ED] pb-2">
            <h2 className="text-sm font-semibold text-[#102B50]">
              Legal Name &amp; Background
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Automatically extracted from &ldquo;{application.fullName}&rdquo;. You may edit any name field if needed.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="pi-first-name"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                First Name <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="pi-first-name"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                onBlur={() => setTouched((p) => ({ ...p, firstName: true }))}
                className={`w-full h-11 px-3.5 rounded-md border text-sm focus:outline-none ${
                  touched.firstName && errors.firstName
                    ? 'border-[#DC2626]'
                    : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                }`}
              />
              {touched.firstName && errors.firstName && (
                <p className="text-xs text-[#DC2626]">{errors.firstName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pi-middle-name"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Middle Name
              </label>
              <input
                id="pi-middle-name"
                type="text"
                value={middleName}
                onChange={(e) => setMiddleName(e.target.value)}
                placeholder="Optional"
                className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pi-last-name"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Last Name <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="pi-last-name"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                onBlur={() => setTouched((p) => ({ ...p, lastName: true }))}
                className={`w-full h-11 px-3.5 rounded-md border text-sm focus:outline-none ${
                  touched.lastName && errors.lastName
                    ? 'border-[#DC2626]'
                    : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                }`}
              />
              {touched.lastName && errors.lastName && (
                <p className="text-xs text-[#DC2626]">{errors.lastName}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="pi-dob"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Date of Birth (MM/DD/YYYY) <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="pi-dob"
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="MM/DD/YYYY"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(formatUsDateInput(e.target.value))}
                onBlur={() => setTouched((p) => ({ ...p, dateOfBirth: true }))}
                className={`w-full h-11 px-3.5 rounded-md border font-mono text-sm placeholder:text-[#667085] focus:outline-none ${
                  touched.dateOfBirth && errors.dateOfBirth
                    ? 'border-[#DC2626]'
                    : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                }`}
              />
              {touched.dateOfBirth && errors.dateOfBirth && (
                <p className="text-xs text-[#DC2626]">{errors.dateOfBirth}</p>
              )}
            </div>

            <SearchableSelect
              id="pi-nationality"
              label="Nationality"
              placeholder="Search nationality"
              value={nationality}
              options={NATIONALITY_OPTIONS}
              onChange={(val) => {
                setNationality(val);
                setTouched((p) => ({ ...p, nationality: true }));
              }}
              required
              error={touched.nationality ? errors.nationality : undefined}
            />
          </div>
        </div>

        {/* Section 2: Dynamic International Address Form */}
        <div className="space-y-4">
          <div className="max-w-md">
            <SearchableSelect
              id="pi-country"
              label="Country of Residence"
              placeholder="Select country"
              value={countryOfResidence}
              options={COUNTRY_OPTIONS}
              onChange={handleCountryChange}
              required
              error={touched.countryOfResidence ? errors.countryOfResidence : undefined}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {addressFields.map((field) => {
              const errorKey = `addr_${field.key}`;
              return (
                <div
                  key={`${countryOfResidence}-${field.key}`}
                  className={`space-y-1.5 ${field.halfWidth ? '' : 'sm:col-span-2'}`}
                >
                  <label
                    htmlFor={`pi-addr-${field.key}`}
                    className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
                  >
                    {field.label}
                    {field.required && <span className="text-[#DC2626] ml-1">*</span>}
                  </label>
                  <input
                    id={`pi-addr-${field.key}`}
                    type="text"
                    value={address[field.key] || ''}
                    placeholder={field.placeholder}
                    onChange={(e) =>
                      setAddress((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    onBlur={() => setTouched((p) => ({ ...p, [errorKey]: true }))}
                    className={`w-full h-11 px-3.5 rounded-md border text-sm text-[#202A35] placeholder:text-[#667085] focus:outline-none ${
                      touched[errorKey] && errors[errorKey]
                        ? 'border-[#DC2626]'
                        : 'border-[#D0D7DE] focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15'
                    }`}
                  />
                  {touched[errorKey] && errors[errorKey] && (
                    <p className="text-xs text-[#DC2626]">{errors[errorKey]}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-[#E2E7ED] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/register')}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-[#D0D7DE] bg-white text-sm font-semibold text-[#102B50] hover:bg-[#F4F6F8] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>BACK</span>
          </button>

          <button
            type="submit"
            disabled={!isFormValid || submitting}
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
