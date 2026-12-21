import type { ModalKind } from './InfoModal';

interface CallToActionSectionProps {
  onOpenModal: (kind: ModalKind) => void;
  onNavigate?: (path: string) => void;
}

export function CallToActionSection({ onOpenModal, onNavigate }: CallToActionSectionProps) {
  return (
    <section
      className="bg-white border-b border-[#E2E7ED]"
      aria-labelledby="cta-heading"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="bg-[#F4F6F8] border border-[#E2E7ED] rounded-lg px-6 py-12 sm:px-12 sm:py-14 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <div className="w-10 h-0.5 bg-[#C5A46D] mb-5" aria-hidden="true" />
            <h2
              id="cta-heading"
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#102B50] leading-snug mb-3"
              style={{ textWrap: 'balance' }}
            >
              Experience a more considered approach to banking.
            </h2>
            <p className="text-sm sm:text-base text-[#667085] leading-relaxed">
              Explore the banking services and account options available through Cytitrustfund Bank Plc.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3.5 shrink-0">
            <button
              type="button"
              onClick={() => (onNavigate ? onNavigate('/register') : onOpenModal('open-account'))}
              className="inline-flex items-center px-6 py-3.5 text-sm font-semibold tracking-wide text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102B50]"
            >
              ACCOUNT REGISTRATION
            </button>
            <button
              type="button"
              onClick={() => onOpenModal('signin')}
              className="inline-flex items-center px-6 py-3.5 text-sm font-semibold text-[#102B50] bg-white border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
            >
              Sign In
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
