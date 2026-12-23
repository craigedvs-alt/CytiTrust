import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ModalKind } from './InfoModal';

export interface NavItem {
  id: string;
  label: string;
  href?: string;
  children?: Array<{
    label: string;
    description: string;
    href?: string;
    modal?: ModalKind;
  }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'personal',
    label: 'Personal Banking',
    children: [
      {
        label: 'Everyday Account Management',
        description: 'Clear account access, balances, and structured statements.',
        href: '#services',
      },
      {
        label: 'Multi-Currency Accounts',
        description: 'Dedicated accounts denominated in USD, EUR, and GBP.',
        href: '#multi-currency',
      },
      {
        label: 'Digital Banking Overview',
        description: 'Preview the online banking dashboard and activity view.',
        href: '#digital-banking',
      },
    ],
  },
  {
    id: 'services',
    label: 'Banking Services',
    children: [
      {
        label: 'All Banking Services',
        description: 'Explore personal banking, transfers, and account support.',
        href: '#services',
      },
      {
        label: 'Account Security',
        description: 'Responsible access controls and transaction visibility.',
        href: '#security',
      },
      {
        label: 'Digital Banking Experience',
        description: 'Inspect the online account overview interface.',
        href: '#digital-banking',
      },
    ],
  },
  {
    id: 'about',
    label: 'About Us',
    href: '#why-cytitrustfund',
  },
  {
    id: 'support',
    label: 'Help & Support',
    children: [
      {
        label: 'Help Centre & FAQs',
        description: 'Guidance on accounts, supported currencies, and access.',
        modal: 'faq',
      },
      {
        label: 'Customer Support',
        description: 'Enquiry channels and general institutional assistance.',
        modal: 'contact',
      },
      {
        label: 'Security Information',
        description: 'Practices for safe online banking and account monitoring.',
        href: '#security',
      },
    ],
  },
];

interface NavigationProps {
  onOpenModal: (kind: ModalKind) => void;
}

export function DesktopNavigation({ onOpenModal }: NavigationProps) {
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenDropdown(null);
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  return (
    <nav
      ref={navRef}
      aria-label="Primary navigation"
      className="hidden lg:flex items-center gap-7"
    >
      {NAV_ITEMS.map((item) => {
        if (!item.children) {
          return (
            <a
              key={item.id}
              href={item.href}
              onClick={() => setOpenDropdown(null)}
              className="text-sm font-medium text-[#202A35] hover:text-[#2457A7] transition-colors py-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2457A7]"
            >
              {item.label}
            </a>
          );
        }

        const isOpen = openDropdown === item.id;

        return (
          <div
            key={item.id}
            className="relative"
            onMouseEnter={() => setOpenDropdown(item.id)}
            onMouseLeave={() => setOpenDropdown(null)}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              aria-haspopup="true"
              onClick={() => setOpenDropdown(isOpen ? null : item.id)}
              className={`inline-flex items-center gap-1.5 text-sm font-medium py-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2457A7] ${
                isOpen
                  ? 'text-[#2457A7]'
                  : 'text-[#202A35] hover:text-[#2457A7]'
              }`}
            >
              <span>{item.label}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  isOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {isOpen && (
              <div className="absolute left-0 top-full pt-2 w-80 z-50">
                <div className="bg-white border border-[#E2E7ED] rounded-lg shadow-lg p-2">
                  {item.children.map((child) =>
                    child.modal ? (
                      <button
                        key={child.label}
                        type="button"
                        onClick={() => {
                          setOpenDropdown(null);
                          onOpenModal(child.modal!);
                        }}
                        className="w-full text-left block px-3.5 py-2.5 rounded-md hover:bg-[#F4F6F8] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
                      >
                        <span className="block text-sm font-semibold text-[#102B50]">
                          {child.label}
                        </span>
                        <span className="block text-xs text-[#667085] mt-0.5 leading-relaxed">
                          {child.description}
                        </span>
                      </button>
                    ) : (
                      <a
                        key={child.label}
                        href={child.href}
                        onClick={() => setOpenDropdown(null)}
                        className="block px-3.5 py-2.5 rounded-md hover:bg-[#F4F6F8] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
                      >
                        <span className="block text-sm font-semibold text-[#102B50]">
                          {child.label}
                        </span>
                        <span className="block text-xs text-[#667085] mt-0.5 leading-relaxed">
                          {child.description}
                        </span>
                      </a>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

interface MobileNavigationProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenModal: (kind: ModalKind) => void;
  isSignedIn?: boolean;
  isAdmin?: boolean;
  onOpenCustomerPortal?: () => void;
  onOpenAdmin?: () => void;
  onNavigate?: (path: string) => void;
}

export function MobileNavigation({
  isOpen,
  onClose,
  onOpenModal,
  isSignedIn,
  isAdmin,
  onOpenCustomerPortal,
  onOpenAdmin,
  onNavigate,
}: MobileNavigationProps) {
  if (!isOpen) return null;

  return (
    <div
      id="mobile-navigation-drawer"
      className="lg:hidden border-t border-[#E2E7ED] bg-white max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain touch-pan-y shadow-lg"
    >
      <div className="max-w-7xl mx-auto px-5 py-5 pb-8 space-y-5">
        <nav aria-label="Mobile navigation" className="space-y-4">
          {NAV_ITEMS.map((item) => (
            <div key={item.id} className="border-b border-[#E2E7ED] pb-3.5 last:border-b-0 last:pb-0">
              {item.children ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-[#102B50]">
                    {item.label}
                  </p>
                  <div className="pl-3 space-y-2">
                    {item.children.map((child) =>
                      child.modal ? (
                        <button
                          key={child.label}
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenModal(child.modal!);
                          }}
                          className="block w-full text-left py-1 text-sm text-[#667085] hover:text-[#102B50]"
                        >
                          {child.label}
                        </button>
                      ) : (
                        <a
                          key={child.label}
                          href={child.href}
                          onClick={onClose}
                          className="block py-1 text-sm text-[#667085] hover:text-[#102B50]"
                        >
                          {child.label}
                        </a>
                      )
                    )}
                  </div>
                </div>
              ) : (
                <a
                  href={item.href}
                  onClick={onClose}
                  className="block text-sm font-semibold text-[#102B50] py-1"
                >
                  {item.label}
                </a>
              )}
            </div>
          ))}
        </nav>

        <div className="pt-2 flex flex-col sm:flex-row gap-3">
          {isSignedIn && onOpenCustomerPortal ? (
            <>
              {isAdmin && onOpenAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdmin();
                  }}
                  className="w-full sm:w-auto flex-1 px-4 py-3 text-sm font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/70 transition-colors"
                >
                  Admin Panel
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCustomerPortal();
                }}
                className="w-full sm:w-auto flex-1 px-4 py-3 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors"
              >
                Online Banking
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenModal('signin');
                }}
                className="w-full sm:w-auto flex-1 px-4 py-3 text-sm font-semibold text-[#102B50] bg-white border border-[#E2E7ED] rounded-md hover:bg-[#F4F6F8] transition-colors"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onNavigate) onNavigate('/register');
                  else onOpenModal('open-account');
                }}
                className="w-full sm:w-auto flex-1 px-4 py-3 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors"
              >
                Open an Account
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
