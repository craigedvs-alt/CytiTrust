import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isTurnstileEnabled, TurnstileWidget } from './TurnstileWidget';

export type ModalKind =
  | 'signin'
  | 'open-account'
  | 'faq'
  | 'contact'
  | 'privacy'
  | 'terms';

interface InfoModalProps {
  kind: ModalKind | null;
  onClose: () => void;
  onOpenAdmin?: () => void;
  onOpenCustomerPortal?: () => void;
  onNavigate?: (path: string) => void;
}

const MODAL_CONTENT: Record<
  ModalKind,
  {
    subtitle: string;
    title: string;
    body: string[];
    bullets?: string[];
  }
> = {
  signin: {
    subtitle: 'Digital Banking Access',
    title: 'Online Banking Sign In',
    body: [
      'Sign in with your email and password to open the Customer Banking Portal, review your segregated USD, EUR, and GBP balances, initiate transfers, and track statements.',
    ],
  },
  'open-account': {
    subtitle: 'Account Onboarding',
    title: 'Open an Account with Cytitrustfund Bank Plc',
    body: [
      'Cytitrustfund Bank Plc offers Personal Banking and Multi-Currency accounts denominated in United States Dollars (USD), Euros (EUR), and British Pounds (GBP).',
      'Create an instant portal login below or complete the full guided onboarding application.',
    ],
    bullets: [
      'Segregated USD, EUR, and GBP multi-currency accounts',
      'Stored securely on Cloudflare D1 with encrypted document storage in R2',
    ],
  },
  faq: {
    subtitle: 'Help Centre',
    title: 'Frequently Asked Questions',
    body: [
      'Which currencies does Cytitrustfund Bank Plc support? Accounts are offered in United States Dollars (USD), Euros (EUR), and British Pounds (GBP).',
      'How are transactions processed? Customer transfers and administrative credit or debit entries enter Pending Approval status until reviewed by an administrator.',
    ],
  },
  contact: {
    subtitle: 'Customer Support',
    title: 'Contact Cytitrustfund Bank Plc',
    body: [
      'For questions regarding account services, supported currencies, or pending transactions, use the floating Live Chat button in the bottom-right corner to reach a support officer directly.',
    ],
  },
  privacy: {
    subtitle: 'Legal Information',
    title: 'Privacy Policy',
    body: [
      'Authenticated sessions store your account profile, multi-currency ledger records, uploaded identity documents, and support messages securely inside Cloudflare D1 and R2 under strict access controls.',
    ],
  },
  terms: {
    subtitle: 'Legal Information',
    title: 'Terms and Conditions',
    body: [
      'Cytitrustfund Bank Plc demonstrates multi-currency banking administration, customer onboarding, and double-entry ledger workflows.',
    ],
  },
};

export function InfoModal({
  kind,
  onClose,
  onOpenAdmin,
  onOpenCustomerPortal,
  onNavigate,
}: InfoModalProps) {
  const { user, signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');

  useEffect(() => {
    setErrorMsg(null);
    setTurnstileToken('');
    if (kind === 'open-account') setMode('register');
    if (kind === 'signin') setMode('login');
    if (!kind) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [kind, onClose]);

  if (!kind) return null;

  const content = MODAL_CONTENT[kind];
  const isAuthModal = kind === 'signin' || kind === 'open-account';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      if (isTurnstileEnabled() && !turnstileToken) {
        setErrorMsg('Complete the security verification check first.');
        setLoading(false);
        return;
      }
      if (mode === 'login') {
        await signIn(email.trim().toLowerCase(), password, turnstileToken || undefined);
      } else {
        await signUp(fullName.trim(), email.trim().toLowerCase(), password, turnstileToken || undefined);
      }
      setPassword('');
      setTurnstileToken('');
      onClose();
      onOpenCustomerPortal?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete authentication.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#102B50]/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E2E7ED] rounded-lg max-w-lg w-full shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#102B50] px-6 py-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#C5A46D] mb-1">
              {content.subtitle}
            </p>
            <h2 id="info-modal-title" className="text-lg font-semibold text-white">
              {content.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-white"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {content.body.map((paragraph) => (
            <p key={paragraph} className="text-sm text-[#202A35] leading-relaxed">
              {paragraph}
            </p>
          ))}

          {content.bullets && (
            <ul className="space-y-2 pt-2 border-t border-[#E2E7ED]">
              {content.bullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-2.5 text-sm text-[#667085]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C5A46D] mt-2 shrink-0" aria-hidden="true" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          )}

          {isAuthModal && !user && (
            <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-[#E2E7ED]">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setErrorMsg(null); }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md border transition-colors ${
                    mode === 'login'
                      ? 'bg-[#102B50] text-white border-[#102B50]'
                      : 'bg-[#F4F6F8] text-[#102B50] border-[#E2E7ED]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('register'); setErrorMsg(null); }}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md border transition-colors ${
                    mode === 'register'
                      ? 'bg-[#102B50] text-white border-[#102B50]'
                      : 'bg-[#F4F6F8] text-[#102B50] border-[#E2E7ED]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="modal-full-name" className="block text-xs font-semibold text-[#102B50] mb-1">
                    Full Name
                  </label>
                  <input
                    id="modal-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. James Arthur Bennett"
                    className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="modal-email" className="block text-xs font-semibold text-[#102B50] mb-1">
                  Email Address
                </label>
                <input
                  id="modal-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
                />
              </div>

              <div>
                <label htmlFor="modal-password" className="block text-xs font-semibold text-[#102B50] mb-1">
                  Password
                </label>
                <input
                  id="modal-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
                />
              </div>

              <TurnstileWidget
                onToken={setTurnstileToken}
                onReset={() => setTurnstileToken('')}
              />

              {errorMsg && (
                <p className="text-xs text-[#DC2626] bg-[#DC2626]/10 border border-[#DC2626]/20 rounded-md px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors disabled:opacity-60"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In to Online Banking'
                    : 'Create Account & Open Portal'}
              </button>
            </form>
          )}

          {isAuthModal && user && (
            <div className="pt-2 border-t border-[#E2E7ED] flex items-center justify-between gap-3">
              <p className="text-xs text-[#667085]">
                Signed in as <strong className="text-[#102B50]">{user.email}</strong>
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCustomerPortal?.();
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7]"
              >
                Open Portal
              </button>
            </div>
          )}

          <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E7ED]">
            <div className="flex flex-wrap gap-2">
              {kind === 'signin' && onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="px-3.5 py-2 text-xs font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/70 transition-colors"
                >
                  Admin Console
                </button>
              )}
              {isAuthModal && onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate(kind === 'signin' ? '/dashboard' : '/register');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-[#2457A7] hover:text-[#102B50] transition-colors"
                >
                  {kind === 'signin' ? 'View Onboarding Application' : 'Full Onboarding Form →'}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#667085] hover:text-[#102B50]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
