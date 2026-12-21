import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Home, LayoutDashboard, Loader2 } from 'lucide-react';
import { OnboardingLayout } from './OnboardingLayout';
import { completeVerificationScreen } from '../../lib/onboardingApi';
import { formatDurationLabel } from '../../data/internationalData';
import { useOnboarding } from '../../context/OnboardingContext';

interface AccountVerificationPageProps {
  onNavigate: (path: string) => void;
  onReturnHome: () => void;
}

const PROCESSING_DURATION_MS = 6000; // Exactly 6 seconds

export function AccountVerificationPage({
  onNavigate,
  onReturnHome,
}: AccountVerificationPageProps) {
  const { application, setApplication } = useOnboarding();
  const [phase, setPhase] = useState<'processing' | 'summary'>('processing');
  const [elapsedMs, setElapsedMs] = useState(0);

  const appId = application?.appId ?? null;
  const alreadyCompleted =
    application?.completedStages.includes('account_verification') ?? false;

  useEffect(() => {
    if (!appId) return;
    if (alreadyCompleted) {
      setPhase('summary');
      return;
    }

    const startTime = Date.now();
    const tickInterval = window.setInterval(() => {
      setElapsedMs(Math.min(PROCESSING_DURATION_MS, Date.now() - startTime));
    }, 100);

    const completeTimer = window.setTimeout(() => {
      setElapsedMs(PROCESSING_DURATION_MS);
      setPhase('summary');
      void completeVerificationScreen()
        .then((res) => setApplication(res.application))
        .catch(() => {
          // keep summary visible even if mark call retries later
        });
    }, PROCESSING_DURATION_MS);

    return () => {
      window.clearInterval(tickInterval);
      window.clearTimeout(completeTimer);
    };
  }, [appId, alreadyCompleted, setApplication]);

  if (!application) {
    return (
      <OnboardingLayout
        currentStage="account_verification"
        completedStages={[]}
        title="Account Verification"
        subtitle="Sign in to review your submitted application status."
        onReturnHome={onReturnHome}
      >
        <div className="py-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/dashboard')}
            className="px-6 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold hover:bg-[#2457A7]"
          >
            Customer Dashboard &amp; Sign In
          </button>
          <button
            type="button"
            onClick={onReturnHome}
            className="px-6 py-3 rounded-md border border-[#D0D7DE] bg-white text-[#102B50] text-sm font-semibold"
          >
            RETURN TO HOME
          </button>
        </div>
      </OnboardingLayout>
    );
  }

  const progressPct = Math.min(100, Math.round((elapsedMs / PROCESSING_DURATION_MS) * 100));
  const secondsLeft = Math.max(0, Math.ceil((PROCESSING_DURATION_MS - elapsedMs) / 1000));

  return (
    <OnboardingLayout
      currentStage="account_verification"
      completedStages={
        phase === 'summary'
          ? [...new Set([...application.completedStages, 'account_verification' as const])]
          : application.completedStages
      }
      applicationId={application.appId}
      onReturnHome={onReturnHome}
    >
      {phase === 'processing' ? (
        <div className="py-12 flex flex-col items-center justify-center text-center space-y-6">
          <div className="w-16 h-16 rounded-full bg-[#102B50]/5 border border-[#E2E7ED] flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-[#2457A7] animate-spin" aria-hidden="true" />
          </div>

          <div className="space-y-2 max-w-md">
            <h2 className="text-xl font-semibold text-[#102B50]">
              Processing your account application
            </h2>
            <p className="text-sm text-[#667085] leading-relaxed">
              We are registering your encrypted profile, queuing your onboarding records, and preparing your verification reference.
            </p>
          </div>

          <div className="w-full max-w-sm space-y-2">
            <div className="h-2 bg-[#E2E7ED] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#102B50] transition-all duration-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-xs font-mono tabular-nums text-[#667085]">
              {progressPct}% · Finalizing in {secondsLeft}s
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-7">
          <div className="rounded-lg border border-[#D97706]/30 bg-[#FEF3C7]/40 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-[#D97706]/15 text-[#B45309] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#B45309]">
                  {application.status}
                </p>
                <h2 className="text-lg font-semibold text-[#102B50]">
                  Application Submitted Successfully
                </h2>
                <p className="text-sm text-[#202A35] leading-relaxed">
                  Thank you, <strong>{application.fullName}</strong>. Your onboarding submission is now queued for verification
                  {application.verificationDurationSeconds
                    ? ` (configured review window: ${formatDurationLabel(application.verificationDurationSeconds)})`
                    : ''}
                  .
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-md bg-white border border-[#E2E7ED] px-4 py-3 flex items-start gap-2.5 text-xs text-[#667085] leading-relaxed">
            <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              You can return anytime and sign in on the Customer Dashboard with your registered email and password to monitor verification progress and access your approved account details.
            </span>
          </div>

          <div className="pt-4 border-t border-[#E2E7ED] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-[#D0D7DE] bg-white text-sm font-semibold text-[#102B50] hover:bg-[#F4F6F8] transition-colors whitespace-nowrap shrink-0"
            >
              <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
              <span>View Account</span>
            </button>

            <button
              type="button"
              onClick={onReturnHome}
              className="inline-flex items-center gap-2 px-8 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold tracking-wide hover:bg-[#2457A7] transition-colors whitespace-nowrap shrink-0"
            >
              <Home className="w-4 h-4" aria-hidden="true" />
              <span>RETURN TO HOME</span>
            </button>
          </div>
        </div>
      )}
    </OnboardingLayout>
  );
}
