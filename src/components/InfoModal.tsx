import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import { signInWithGoogle } from '../lib/firebase';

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
      'Sign in with your Google account to open the Customer Banking Portal, review your segregated USD, EUR, and GBP balances, initiate transfers, and track ledger statements.',
    ],
    bullets: [
      'Supported account currencies: USD, EUR, and GBP',
      'Maker-checker approval workflow backed by double-entry ledger records',
    ],
  },
  'open-account': {
    subtitle: 'Account Onboarding',
    title: 'Open an Account with Cytitrustfund Bank Plc',
    body: [
      'Cytitrustfund Bank Plc offers Personal Banking and Multi-Currency accounts denominated exclusively in United States Dollars (USD), Euros (EUR), and British Pounds (GBP).',
      'Sign in with Google below to register your customer profile and open your first multi-currency account.',
    ],
    bullets: [
      'Dedicated customer profile with unique CTF-YYYY-XXXX reference',
      'Segregated USD, EUR, and GBP accounts starting at 0.00 balance',
      'Customer-to-customer transfers and full statement history tracking',
    ],
  },
  faq: {
    subtitle: 'Help Centre',
    title: 'Frequently Asked Questions',
    body: [
      'Which currencies does Cytitrustfund Bank Plc support? Accounts are offered exclusively in United States Dollars (USD), Euros (EUR), and British Pounds (GBP).',
      'How are transactions processed? Customer transfers and administrative credit or debit entries enter Pending Approval status until independently authorized by a Transaction Approver.',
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
      'Authenticated sessions store your verified account profile, multi-currency ledger records, audit trail, and live support messages under strict role-based access controls.',
    ],
  },
  terms: {
    subtitle: 'Legal Information',
    title: 'Terms and Conditions',
    body: [
      'Cytitrustfund Bank Plc is an academic software engineering simulation. Account balances and transactions demonstrate multi-currency banking administration and double-entry accounting.',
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
  const { user } = useFirebaseAuth();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    if (!kind) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [kind, onClose]);

  if (!kind) return null;

  const content = MODAL_CONTENT[kind];
  const isAuthModal = kind === 'signin' || kind === 'open-account';

  async function handleClientAccess() {
    setErrorMsg(null);
    setLoading(true);
    try {
      if (!user) {
        await signInWithGoogle();
      }
      onClose();
      onOpenCustomerPortal?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg('Unable to complete sign-in. Please allow popups and try again.');
      }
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
            <h2
              id="info-modal-title"
              className="text-lg font-semibold text-white"
            >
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
            <p
              key={paragraph}
              className="text-sm text-[#202A35] leading-relaxed"
            >
              {paragraph}
            </p>
          ))}

          {content.bullets && (
            <ul className="space-y-2 pt-2 border-t border-[#E2E7ED]">
              {content.bullets.map((bullet) => (
                <li
                  key={bullet}
                  className="flex items-start gap-2.5 text-sm text-[#667085]"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#C5A46D] mt-2 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          )}

          {errorMsg && (
            <p className="text-xs text-[#DC2626] bg-[#DC2626]/10 border border-[#DC2626]/20 rounded-md px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="pt-4 flex flex-wrap items-center justify-end gap-3">
            {kind === 'signin' && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="px-4 py-2.5 text-sm font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/70 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
              >
                Staff Operations Console
              </button>
            )}

            {isAuthModal && onNavigate && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate(kind === 'signin' ? '/dashboard' : '/register');
                }}
                className="px-4 py-2.5 text-sm font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/70 transition-colors"
              >
                {kind === 'signin' ? 'Email & Password Sign In' : 'Start Account Registration'}
              </button>
            )}

            {isAuthModal && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleClientAccess()}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#2457A7] rounded-md hover:bg-[#102B50] disabled:opacity-60 transition-colors"
              >
                {loading
                  ? 'Connecting...'
                  : user
                    ? 'Open Customer Portal'
                    : 'Sign In with Google'}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102B50]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
