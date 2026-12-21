import { Eye, KeyRound, LockKeyhole, Shield, UserCheck } from 'lucide-react';

const SECURITY_PRACTICES = [
  {
    icon: LockKeyhole,
    title: 'Secure Account Access',
    description:
      'Access controls structured to protect customer sessions and prevent unauthorised entry into online banking interfaces.',
  },
  {
    icon: KeyRound,
    title: 'User Authentication',
    description:
      'Credential verification workflows designed to confirm account holder identity prior to exposing sensitive account records.',
  },
  {
    icon: UserCheck,
    title: 'Responsible Account Management',
    description:
      'Clear account permissions, beneficiary verification prompts, and structured review steps before confirming transfers.',
  },
  {
    icon: Eye,
    title: 'Transaction Visibility',
    description:
      'Prompt, chronological records of account activity so customers can review debits, credits, and statement histories clearly.',
  },
  {
    icon: Shield,
    title: 'Customer Awareness',
    description:
      'Practical guidance encouraging strong personal credentials, careful payee checks, and vigilance against phishing attempts.',
  },
];

export function SecuritySection() {
  return (
    <section
      id="security"
      className="bg-[#F4F6F8] border-b border-[#E2E7ED]"
      aria-labelledby="security-heading"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#2457A7] mb-3">
              Security &amp; Confidence
            </p>
            <h2
              id="security-heading"
              className="text-2xl sm:text-3xl lg:text-[2.1rem] font-semibold tracking-tight text-[#102B50] leading-snug mb-5"
              style={{ textWrap: 'balance' }}
            >
              Protection-oriented design for everyday confidence.
            </h2>
            <p className="text-sm sm:text-base text-[#667085] leading-relaxed mb-6">
              Sound banking depends on disciplined account governance as well as informed account holders. Every interface is designed to make access, authentication, and activity review straightforward.
            </p>
            <div className="bg-white border border-[#E2E7ED] rounded-lg p-5">
              <p className="text-xs font-semibold text-[#102B50] mb-1.5">
                Safe Banking Reminder
              </p>
              <p className="text-xs sm:text-sm text-[#667085] leading-relaxed">
                Cytitrustfund Bank Plc will never ask for your sign-in password or full verification details by unsolicited email or telephone.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
            {SECURITY_PRACTICES.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="bg-white border border-[#E2E7ED] rounded-lg p-6"
                >
                  <div className="w-9 h-9 rounded-md bg-[#102B50]/6 flex items-center justify-center text-[#102B50] mb-4">
                    <Icon className="w-4.5 h-4.5" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-semibold text-[#102B50] mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#667085] leading-relaxed">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
