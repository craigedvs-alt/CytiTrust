import type { ModalKind } from './InfoModal';
import cytitrustfundLogo from '../assets/images/cytitrustfund-logo.png';

interface FooterProps {
  onOpenModal: (kind: ModalKind) => void;
  onOpenAdmin?: () => void;
}

export function Footer({ onOpenModal, onOpenAdmin }: FooterProps) {
  return (
    <footer className="bg-[#102B50] text-slate-200">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-14 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-white/15">
          {/* Institutional Identity Column */}
          <div className="md:col-span-4 space-y-4">
            <a
              href="#top"
              className="inline-block bg-white rounded-md px-3.5 py-2 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C5A46D]"
            >
              <img
                src={cytitrustfundLogo}
                alt="Cytitrustfund Bank Plc"
                className="h-12 w-auto object-contain"
              />
            </a>
            <p className="text-sm text-slate-300 leading-relaxed max-w-xs">
              Personal banking, USD, EUR, and GBP multi-currency accounts, and structured digital account management.
            </p>
          </div>

          {/* 4 Balanced Link Columns */}
          <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-8">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#C5A46D] mb-4">
                About
              </h3>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <a
                    href="#why-cytitrustfund"
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    About Cytitrustfund
                  </a>
                </li>
                <li>
                  <a
                    href="#why-cytitrustfund"
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    Our Approach
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenModal('contact')}
                    className="text-left text-slate-300 hover:text-white transition-colors"
                  >
                    Contact
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#C5A46D] mb-4">
                Banking
              </h3>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <a
                    href="#services"
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    Personal Banking
                  </a>
                </li>
                <li>
                  <a
                    href="#multi-currency"
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    Multi-Currency Banking
                  </a>
                </li>
                <li>
                  <a
                    href="#digital-banking"
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    Digital Banking
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#C5A46D] mb-4">
                Support
              </h3>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenModal('faq')}
                    className="text-left text-slate-300 hover:text-white transition-colors"
                  >
                    Help Centre
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenModal('faq')}
                    className="text-left text-slate-300 hover:text-white transition-colors"
                  >
                    Frequently Asked Questions
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenModal('contact')}
                    className="text-left text-slate-300 hover:text-white transition-colors"
                  >
                    Customer Support
                  </button>
                </li>
                {onOpenAdmin && (
                  <li>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="text-left text-[#C5A46D] hover:text-white transition-colors"
                    >
                      Administrator Panel
                    </button>
                  </li>
                )}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#C5A46D] mb-4">
                Legal
              </h3>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenModal('privacy')}
                    className="text-left text-slate-300 hover:text-white transition-colors"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenModal('terms')}
                    className="text-left text-slate-300 hover:text-white transition-colors"
                  >
                    Terms and Conditions
                  </button>
                </li>
                <li>
                  <a
                    href="#security"
                    className="text-slate-300 hover:text-white transition-colors"
                  >
                    Security Information
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Legal & Academic Simulation Notice */}
        <div className="pt-8 space-y-3 text-xs text-slate-300 leading-relaxed">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="font-semibold text-white">
              CYTITRUSTFUND BANK PLC
            </p>
            <p>© 2026 Cytitrustfund Bank Plc. All rights reserved.</p>
          </div>
          <p className="text-slate-400">
            Academic Simulation Notice: Cytitrustfund Bank Plc is a fictional financial institution created strictly for an academic software engineering project. This public website is a frontend interface demonstration and does not offer real banking services, accept deposits, process financial transactions, or carry regulatory authorisation.
          </p>
        </div>
      </div>
    </footer>
  );
}
