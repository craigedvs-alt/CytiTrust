import {
  ArrowLeftRight,
  Globe2,
  Headphones,
  Landmark,
  Monitor,
  ShieldCheck,
} from 'lucide-react';
import { ResilientImage } from './ResilientImage';
import personalBankingImg from '../assets/images/service_personal_banking.jpeg';
import multiCurrencyImg from '../assets/images/service_multi_currency.jpeg';
import fundsTransferImg from '../assets/images/service_funds_transfer.jpeg';
import digitalBankingImg from '../assets/images/service_digital_banking.jpeg';
import acctSecurityImg from '../assets/images/service_acct_security.jpeg';
import customerSupportImg from '../assets/images/service_customer_support.jpeg';

const FEATURED_SERVICES = [
  {
    id: 'personal-banking',
    title: 'Personal Banking',
    icon: Landmark,
    image: personalBankingImg,
    imageAlt:
      'Personal banking advisor meeting with a client inside a private Cytitrustfund lounge',
    imagePosition: 'object-center',
    summary:
      'Structured everyday banking built around clarity, reliability, and straightforward oversight of your personal finances.',
    capabilities: [
      'Account management',
      'Everyday banking',
      'Personal financial services',
    ],
  },
  {
    id: 'multi-currency',
    title: 'Multi-Currency Banking',
    icon: Globe2,
    image: multiCurrencyImg,
    imageAlt:
      'Cytitrustfund Bank Plc treasury desk monitoring international currency markets',
    imagePosition: 'object-center',
    summary:
      'Dedicated accounts across three major international currencies with clear presentation and unified account visibility.',
    capabilities: [
      'Accounts denominated in USD, EUR and GBP',
      'Clear presentation of supported currencies',
      'Convenient management of multiple accounts',
    ],
  },
];

const CORE_SERVICES = [
  {
    id: 'funds-transfers',
    title: 'Funds Transfers',
    icon: ArrowLeftRight,
    image: fundsTransferImg,
    imageAlt:
      'Client reviewing mobile account transfers and transaction history',
    imagePosition: 'object-center',
    summary:
      'Move balances between your own accounts or maintain trusted payees with transparent transfer tracking.',
    capabilities: [
      'Internal transfers',
      'Beneficiary management',
      'Transfer history',
    ],
  },
  {
    id: 'digital-banking',
    title: 'Digital Banking',
    icon: Monitor,
    image: digitalBankingImg,
    imageAlt:
      'Online account management dashboard displayed alongside printed banking statements',
    imagePosition: 'object-center',
    summary:
      'Direct visibility into your balances, recent activity, and structured account records from desktop or mobile.',
    capabilities: [
      'Online account access',
      'Transaction monitoring',
      'Account statements',
    ],
  },
  {
    id: 'account-security',
    title: 'Account Security',
    icon: ShieldCheck,
    image: acctSecurityImg,
    imageAlt:
      'Secure payment card and authentication terminal handling',
    imagePosition: 'object-center',
    summary:
      'Access controls and activity oversight designed to support careful, responsible account stewardship.',
    capabilities: [
      'Secure authentication',
      'Account monitoring',
      'Responsible account management',
    ],
  },
  {
    id: 'customer-support',
    title: 'Customer Support',
    icon: Headphones,
    image: customerSupportImg,
    imageAlt:
      'Cytitrustfund Bank Plc customer support specialist assisting a client',
    imagePosition: 'object-top',
    summary:
      'Accessible help documentation and responsive enquiry channels whenever guidance is needed.',
    capabilities: [
      'Help resources',
      'Customer assistance',
      'Support enquiries',
    ],
  },
];

export function ServicesSection() {
  return (
    <section
      id="services"
      className="bg-[#F4F6F8] border-b border-[#E2E7ED]"
      aria-labelledby="services-heading"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#2457A7] mb-3">
            Banking Services
          </p>
          <h2
            id="services-heading"
            className="text-2xl sm:text-3xl lg:text-[2.1rem] font-semibold tracking-tight text-[#102B50] leading-snug"
            style={{ textWrap: 'balance' }}
          >
            Banking services for every stage of your financial journey.
          </h2>
        </div>

        {/* Featured 2-Column Editorial Lead Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {FEATURED_SERVICES.map((service) => {
            const Icon = service.icon;
            return (
              <article
                key={service.id}
                className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden grid grid-cols-1 sm:grid-cols-12 transition-colors hover:border-[#2457A7]/40"
              >
                <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto sm:h-full bg-[#E2E7ED]/40 overflow-hidden">
                  <ResilientImage
                    src={service.image}
                    alt={service.imageAlt}
                    fallbackTitle={service.title}
                    className={`w-full h-full object-cover ${service.imagePosition}`}
                  />
                </div>

                <div className="sm:col-span-7 p-6 sm:p-7 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-md bg-[#102B50]/6 flex items-center justify-center text-[#102B50] shrink-0">
                        <Icon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <h3 className="text-xl font-semibold text-[#102B50]">
                        {service.title}
                      </h3>
                    </div>

                    <p className="text-sm text-[#667085] leading-relaxed mb-5">
                      {service.summary}
                    </p>
                  </div>

                  <ul className="space-y-2 pt-4 border-t border-[#E2E7ED]">
                    {service.capabilities.map((cap) => (
                      <li
                        key={cap}
                        className="flex items-center gap-2.5 text-sm text-[#202A35]"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#C5A46D] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>

        {/* Supporting 4-Column Row with 4:3 Service Photography */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {CORE_SERVICES.map((service) => {
            const Icon = service.icon;
            return (
              <article
                key={service.id}
                className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden flex flex-col justify-between transition-colors hover:border-[#2457A7]/40"
              >
                <div>
                  <div className="aspect-[4/3] w-full bg-[#E2E7ED]/40 border-b border-[#E2E7ED] overflow-hidden">
                    <ResilientImage
                      src={service.image}
                      alt={service.imageAlt}
                      fallbackTitle={service.title}
                      className={`w-full h-full object-cover ${service.imagePosition}`}
                    />
                  </div>

                  <div className="p-6 pb-5">
                    <div className="flex items-center gap-2.5 mb-3">
                      <div className="w-8 h-8 rounded-md bg-[#F4F6F8] border border-[#E2E7ED] flex items-center justify-center text-[#102B50] shrink-0">
                        <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <h3 className="text-lg font-semibold text-[#102B50]">
                        {service.title}
                      </h3>
                    </div>
                    <p className="text-sm text-[#667085] leading-relaxed">
                      {service.summary}
                    </p>
                  </div>
                </div>

                <ul className="px-6 pb-6 pt-4 border-t border-[#E2E7ED] space-y-2">
                  {service.capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="flex items-center gap-2 text-xs sm:text-sm text-[#202A35]"
                    >
                      <span
                        className="w-1 h-1 rounded-full bg-[#2457A7] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
