import type { ReactNode } from 'react';
import { ArrowLeft, Check, Lock } from 'lucide-react';
import type { OnboardingStage } from '../../lib/onboardingApi';
import cytitrustfundLogo from '../../assets/images/cytitrustfund-logo.png';

const STAGES: Array<{ id: OnboardingStage; step: string; label: string }> = [
  { id: 'registration', step: '01', label: 'Account Registration' },
  { id: 'personal_information', step: '02', label: 'Personal Information' },
  { id: 'identity_verification', step: '03', label: 'Identity Verification' },
  { id: 'account_configuration', step: '04', label: 'Account Configuration' },
  { id: 'security_setup', step: '05', label: 'Security Setup' },
  { id: 'account_verification', step: '06', label: 'Account Verification' },
];

interface OnboardingLayoutProps {
  currentStage: OnboardingStage;
  completedStages: OnboardingStage[];
  applicationId?: string | null;
  title?: string;
  subtitle?: string;
  onReturnHome: () => void;
  onNavigateDashboard?: () => void;
  children: ReactNode;
}

export function OnboardingLayout({
  currentStage,
  completedStages,
  applicationId,
  title,
  subtitle,
  onReturnHome,
  onNavigateDashboard,
  children,
}: OnboardingLayoutProps) {
  const currentIndex = Math.max(
    0,
    STAGES.findIndex((s) => s.id === currentStage)
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F8] text-[#202A35]">
      <header className="bg-white border-b border-[#E2E7ED] sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 h-18 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onReturnHome}
            className="flex items-center gap-3 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2457A7]"
          >
            <img
              src={cytitrustfundLogo}
              alt="Cytitrustfund Bank Plc"
              className="h-9 sm:h-10 w-auto object-contain"
            />
            <span className="hidden sm:inline-block text-xs font-bold tracking-[0.12em] uppercase text-[#102B50]">
              CYTITRUSTFUND BANK PLC
            </span>
          </button>

          <div className="flex items-center gap-3 shrink-0">
            {applicationId && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-[#667085] pr-2 border-r border-[#E2E7ED]">
                <span>Ref:</span>
                <strong className="text-[#102B50] font-semibold">{applicationId}</strong>
              </span>
            )}
            {onNavigateDashboard && (
              <button
                type="button"
                onClick={onNavigateDashboard}
                className="text-xs font-semibold text-[#2457A7] hover:text-[#102B50] transition-colors whitespace-nowrap shrink-0"
              >
                View Account
              </button>
            )}
            <button
              type="button"
              onClick={onReturnHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102B50] hover:text-[#2457A7] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 sm:px-6 py-8 sm:py-10 space-y-8">
        {/* Progress Stepper */}
        <section aria-label="Onboarding progress" className="bg-white border border-[#E2E7ED] rounded-lg p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3 md:hidden">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#2457A7]">
              Stage {STAGES[currentIndex]?.step ?? '01'} of 06
            </span>
            <span className="text-xs font-semibold text-[#102B50]">
              {STAGES[currentIndex]?.label}
            </span>
          </div>
          <div className="h-1.5 bg-[#E2E7ED] rounded-full overflow-hidden md:hidden">
            <div
              className="h-full bg-[#102B50] transition-all duration-300"
              style={{ width: `${Math.round(((currentIndex + 1) / STAGES.length) * 100)}%` }}
            />
          </div>

          <ol className="hidden md:grid grid-cols-6 gap-2">
            {STAGES.map((stage, idx) => {
              const isCompleted = completedStages.includes(stage.id) && stage.id !== currentStage;
              const isActive = stage.id === currentStage;
              return (
                <li key={stage.id} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-mono font-semibold flex items-center justify-center shrink-0 transition-colors ${
                        isCompleted
                          ? 'bg-[#0F766E] text-white'
                          : isActive
                            ? 'bg-[#102B50] text-white'
                            : 'bg-[#F4F6F8] border border-[#D0D7DE] text-[#667085]'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : stage.step}
                    </span>
                    {idx < STAGES.length - 1 && (
                      <div
                        className={`h-px flex-1 ${
                          isCompleted ? 'bg-[#0F766E]' : 'bg-[#E2E7ED]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p
                    className={`text-[11px] leading-snug ${
                      isActive
                        ? 'text-[#102B50] font-semibold'
                        : isCompleted
                          ? 'text-[#0F766E] font-medium'
                          : 'text-[#667085]'
                    }`}
                  >
                    {stage.label}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Stage Content Card */}
        <section className="bg-white border border-[#E2E7ED] rounded-lg overflow-hidden shadow-sm">
          {(title || subtitle) && (
            <div className="bg-[#102B50] px-6 sm:px-8 py-6 border-b-[3px] border-[#C5A46D]">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  {title && (
                    <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                      {title}
                    </h1>
                  )}
                  {subtitle && (
                    <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                      {subtitle}
                    </p>
                  )}
                </div>
                {applicationId && (
                  <div className="md:hidden shrink-0 text-right">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">App ID</p>
                    <p className="text-xs font-mono text-white font-semibold">{applicationId}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="p-6 sm:p-8">{children}</div>
        </section>
      </main>

      <footer className="border-t border-[#E2E7ED] bg-white py-4 px-5 sm:px-6">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#667085]">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#102B50]" aria-hidden="true" />
            <span>Cytitrustfund Bank Plc · Encrypted Onboarding Session</span>
          </span>
          <span>Save &amp; continue anytime using your application dashboard login.</span>
        </div>
      </footer>
    </div>
  );
}
