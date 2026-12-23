import { ArrowRight } from 'lucide-react';
import { ResilientImage } from './ResilientImage';
import bankAtDuskImg from '../assets/images/cy_titrustfund_bank_at_dusk.png';

interface HeroSectionProps {
  onNavigate?: (path: string) => void;
}

export function HeroSection({ onNavigate }: HeroSectionProps) {
  return (
    <section
      id="top"
      className="bg-white border-b border-[#E2E7ED]"
      aria-labelledby="hero-heading"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 pt-8 pb-14 sm:pt-10 sm:pb-16 lg:pt-12 lg:pb-20">
        <div className="w-full overflow-hidden rounded-lg border border-[#E2E7ED] bg-[#F4F6F8] aspect-[16/9] max-h-[560px]">
          <ResilientImage
            src={bankAtDuskImg}
            alt="Cytitrustfund Bank Plc headquarters exterior at dusk"
            fallbackTitle="Cytitrustfund Bank Plc"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="mt-10 sm:mt-12 max-w-3xl">
          <div className="w-12 h-0.5 bg-[#C5A46D] mb-6" aria-hidden="true" />

          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#2457A7] mb-4">
            Cytitrustfund Bank Plc
          </p>

          <h1
            id="hero-heading"
            className="text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-[#102B50] leading-[1.12] mb-6"
            style={{ textWrap: 'balance' }}
          >
            Banking built around your ambitions.
          </h1>

          <p className="text-base sm:text-lg text-[#667085] leading-relaxed max-w-2xl mb-9">
            Discover banking services designed to support your financial needs, with convenient access and dependable account management.
          </p>

          <div className="flex flex-wrap items-center gap-3.5">
            <button
              type="button"
              onClick={() => onNavigate?.('/register')}
              className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold tracking-wide text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102B50]"
            >
              <span>ACCOUNT REGISTRATION</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('/dashboard')}
              className="inline-flex items-center px-6 py-3.5 text-sm font-semibold text-[#102B50] bg-[#F4F6F8] border border-[#E2E7ED] rounded-md hover:bg-[#E2E7ED]/60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
            >
              View Account
            </button>

            <a
              href="#services"
              className="inline-flex items-center px-4 py-3.5 text-sm font-semibold text-[#2457A7] hover:text-[#102B50] transition-colors whitespace-nowrap shrink-0"
            >
              Explore Our Services
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
