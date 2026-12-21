import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { DesktopNavigation, MobileNavigation } from './Navigation';
import type { ModalKind } from './InfoModal';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import cytitrustfundLogo from '../assets/images/cytitrustfund-logo.png';

interface HeaderProps {
  onOpenModal: (kind: ModalKind) => void;
  onOpenCustomerPortal?: () => void;
  onOpenAdmin?: () => void;
  onNavigate?: (path: string) => void;
}

export function Header({
  onOpenModal,
  onOpenCustomerPortal,
  onOpenAdmin,
  onNavigate,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, isAdmin } = useFirebaseAuth();

  useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E2E7ED]">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-6">
        {/* Left: Official Cytitrustfund Bank Plc Logo & Wordmark */}
        <a
          href="#top"
          className="flex items-center gap-3 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2457A7]"
        >
          <img
            src={cytitrustfundLogo}
            alt="Cytitrustfund Bank Plc"
            className="h-10 sm:h-11 w-auto object-contain"
          />
          <span className="hidden xl:inline-block text-xs font-bold tracking-[0.12em] uppercase text-[#102B50]">
            CYTITRUSTFUND BANK PLC
          </span>
        </a>

        {/* Centre: Desktop Navigation */}
        <DesktopNavigation onOpenModal={onOpenModal} />

        {/* Right: Sign In / Portal + Open an Account + Mobile Menu Toggle */}
        <div className="flex items-center gap-3 shrink-0">
          {user && onOpenCustomerPortal ? (
            <>
              {isAdmin && onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="hidden sm:inline-flex items-center px-3.5 py-2 text-sm font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/70 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
                >
                  Admin Panel
                </button>
              )}
              <button
                type="button"
                onClick={onOpenCustomerPortal}
                className="hidden sm:inline-flex items-center px-4 py-2.5 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102B50]"
              >
                Online Banking
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenModal('signin')}
                className="hidden sm:inline-flex items-center px-3.5 py-2 text-sm font-semibold text-[#102B50] hover:text-[#2457A7] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
              >
                Sign In
              </button>

              <button
                type="button"
                onClick={() => (onNavigate ? onNavigate('/register') : onOpenModal('open-account'))}
                className="hidden sm:inline-flex items-center px-4 py-2.5 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102B50]"
              >
                Open an Account
              </button>
            </>
          )}

          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-md border border-[#E2E7ED] text-[#102B50] hover:bg-[#F4F6F8] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
          >
            {mobileOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <MobileNavigation
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onOpenModal={onOpenModal}
        isSignedIn={Boolean(user)}
        isAdmin={isAdmin}
        onOpenCustomerPortal={onOpenCustomerPortal}
        onOpenAdmin={onOpenAdmin}
        onNavigate={onNavigate}
      />
    </header>
  );
}
