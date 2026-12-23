const CURRENCIES = [
  {
    code: 'USD',
    name: 'United States Dollar',
    focus: 'Dollar-Denominated Account Management',
    description:
      'Maintain a dedicated United States Dollar account for personal balances, beneficiary transfers, and clear USD statement tracking within one unified ledger.',
    capabilities: [
      'Separate USD account number and balance view',
      'Direct monitoring of dollar-denominated activity',
      'Structured USD transaction records',
    ],
  },
  {
    code: 'EUR',
    name: 'Euro',
    focus: 'Euro-Denominated Account Management',
    description:
      'Hold and oversee Euro funds in a distinct EUR account designed for straightforward European payment administration and predictable record-keeping.',
    capabilities: [
      'Dedicated EUR account overview and activity log',
      'Organised beneficiary directory for Euro transfers',
      'Clear Euro statement history',
    ],
  },
  {
    code: 'GBP',
    name: 'British Pound',
    focus: 'Sterling-Denominated Account Management',
    description:
      'Manage British Pound balances alongside your international accounts with transparent Sterling reporting and consistent everyday account controls.',
    capabilities: [
      'Segregated GBP balance and account detail',
      'Consistent Sterling payment and transfer tracking',
      'Consolidated view across all three currencies',
    ],
  },
];

export function MultiCurrencySection() {
  return (
    <section
      id="multi-currency"
      className="bg-white border-b border-[#E2E7ED]"
      aria-labelledby="multicurrency-heading"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#2457A7] mb-3">
              Multi-Currency Offering
            </p>
            <h2
              id="multicurrency-heading"
              className="text-2xl sm:text-3xl lg:text-[2.1rem] font-semibold tracking-tight text-[#102B50] leading-snug"
            >
              Banking across three major currencies.
            </h2>
          </div>
          <p className="text-sm sm:text-base text-[#667085] max-w-md leading-relaxed">
            Cytitrustfund Bank Plc maintains segregated account support strictly across USD, EUR, and GBP, allowing clear separation of funds by currency.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {CURRENCIES.map((currency) => (
            <article
              key={currency.code}
              className="bg-[#F4F6F8] border border-[#E2E7ED] rounded-lg p-7 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-baseline justify-between gap-4 pb-5 mb-5 border-b border-[#E2E7ED]">
                  <span className="text-2xl font-bold tracking-tight text-[#102B50] font-mono">
                    {currency.code}
                  </span>
                  <span className="text-sm font-medium text-[#667085]">
                    {currency.name}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-[#202A35] mb-3">
                  {currency.focus}
                </h3>
                <p className="text-sm text-[#667085] leading-relaxed mb-6">
                  {currency.description}
                </p>
              </div>

              <ul className="space-y-2.5 pt-5 border-t border-[#E2E7ED]">
                {currency.capabilities.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-sm text-[#202A35]"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#C5A46D] mt-2 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
