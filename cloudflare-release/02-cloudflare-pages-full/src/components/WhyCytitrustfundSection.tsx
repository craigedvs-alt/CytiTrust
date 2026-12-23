import { ResilientImage } from './ResilientImage';
import advisoryMeetingImg from '../assets/images/citi_advisory_meeting_1797297338839.jpg';

const PRINCIPLES = [
  {
    number: '01',
    title: 'Convenience',
    description:
      'Accessible banking services and clear account management structured for everyday oversight without unnecessary friction.',
  },
  {
    number: '02',
    title: 'Transparency',
    description:
      'Clear transaction records and understandable account information so every balance and movement is straightforward to verify.',
  },
  {
    number: '03',
    title: 'Security',
    description:
      'Responsible access controls and protection-oriented design embedded across authentication and account supervision.',
  },
  {
    number: '04',
    title: 'Customer Experience',
    description:
      'Intuitive services and straightforward navigation across desktop, tablet, and mobile banking interfaces.',
  },
];

export function WhyCytitrustfundSection() {
  return (
    <section
      id="why-cytitrustfund"
      className="bg-[#F4F6F8] border-b border-[#E2E7ED]"
      aria-labelledby="why-heading"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 py-16 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#2457A7] mb-3">
                Our Philosophy
              </p>
              <h2
                id="why-heading"
                className="text-2xl sm:text-3xl lg:text-[2.1rem] font-semibold tracking-tight text-[#102B50] leading-snug mb-5"
                style={{ textWrap: 'balance' }}
              >
                A considered approach to modern banking.
              </h2>
              <p className="text-sm sm:text-base text-[#667085] leading-relaxed mb-8">
                Cytitrustfund Bank Plc focuses on dependable fundamentals—calm presentation, clear records, and disciplined design that serves account holders reliably.
              </p>
            </div>

            <div className="h-64 sm:h-72 lg:h-80 rounded-lg overflow-hidden border border-[#E2E7ED] bg-white">
              <ResilientImage
                src={advisoryMeetingImg}
                alt="Banking specialists reviewing client account portfolios in a sunlit meeting room"
                fallbackTitle="Cytitrustfund Advisory"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="bg-white border border-[#E2E7ED] rounded-lg divide-y divide-[#E2E7ED]">
              {PRINCIPLES.map((principle) => (
                <div
                  key={principle.title}
                  className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-7"
                >
                  <span className="text-sm font-mono font-semibold text-[#C5A46D] shrink-0 pt-0.5">
                    {principle.number}
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold text-[#102B50] mb-1.5">
                      {principle.title}
                    </h3>
                    <p className="text-sm sm:text-base text-[#667085] leading-relaxed">
                      {principle.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
