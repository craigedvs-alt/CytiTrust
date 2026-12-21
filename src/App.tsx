import { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { ServicesSection } from './components/ServicesSection';
import { MultiCurrencySection } from './components/MultiCurrencySection';
import { WhyCytitrustfundSection } from './components/WhyCytitrustfundSection';
import { DigitalBankingSection } from './components/DigitalBankingSection';
import { SecuritySection } from './components/SecuritySection';
import { CallToActionSection } from './components/CallToActionSection';
import { Footer } from './components/Footer';
import { InfoModal, type ModalKind } from './components/InfoModal';
import { LiveChatWidget } from './components/LiveChatWidget';
import { AdminPanel } from './components/AdminPanel';
import { CustomerPortal } from './components/customer/CustomerPortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseAuthProvider } from './context/FirebaseAuthContext';
import { BankingProfileProvider } from './context/BankingProfileContext';
import { OnboardingProvider } from './context/OnboardingContext';
import { RegistrationPage } from './components/onboarding/RegistrationPage';
import { PersonalInfoPage } from './components/onboarding/PersonalInfoPage';
import { IdentityVerificationPage } from './components/onboarding/IdentityVerificationPage';
import { AccountConfigPage } from './components/onboarding/AccountConfigPage';
import { SecuritySetupPage } from './components/onboarding/SecuritySetupPage';
import { AccountVerificationPage } from './components/onboarding/AccountVerificationPage';
import { CustomerDashboardPage } from './components/onboarding/CustomerDashboardPage';

type AppRoute =
  | 'public'
  | 'banking'
  | 'admin'
  | 'register'
  | 'personal-information'
  | 'identity-verification'
  | 'account-configuration'
  | 'security-setup'
  | 'account-verification'
  | 'dashboard';

const ONBOARDING_PATHS: Record<string, AppRoute> = {
  '/register': 'register',
  '/personal-information': 'personal-information',
  '/identity-verification': 'identity-verification',
  '/account-configuration': 'account-configuration',
  '/security-setup': 'security-setup',
  '/account-verification': 'account-verification',
  '/dashboard': 'dashboard',
};

function resolveRoute(): AppRoute {
  if (typeof window === 'undefined') return 'public';
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  if (window.location.hash.startsWith('#/admin') || pathname === '/admin') {
    return 'admin';
  }
  if (window.location.hash.startsWith('#/banking') || pathname === '/banking') {
    return 'banking';
  }
  if (ONBOARDING_PATHS[pathname]) {
    return ONBOARDING_PATHS[pathname];
  }
  return 'public';
}

export function App() {
  const [activeModal, setActiveModal] = useState<ModalKind | null>(null);
  const [route, setRoute] = useState<AppRoute>(resolveRoute);

  useEffect(() => {
    const syncRoute = () => setRoute(resolveRoute());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  function navigateTo(path: string) {
    setActiveModal(null);
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    setRoute(resolveRoute());
  }

  function openAdminView() {
    setActiveModal(null);
    window.history.pushState(null, '', '/#/admin');
    setRoute('admin');
  }

  function openCustomerPortal() {
    setActiveModal(null);
    window.history.pushState(null, '', '/#/banking');
    setRoute('banking');
  }

  function exitToPublic() {
    window.history.pushState(null, '', '/');
    window.scrollTo({ top: 0, behavior: 'auto' });
    setRoute('public');
  }

  function renderContent() {
    switch (route) {
      case 'admin':
        return (
          <AdminPanel
            onExitAdmin={exitToPublic}
            onOpenCustomerPortal={openCustomerPortal}
          />
        );
      case 'banking':
        return (
          <>
            <CustomerPortal
              onExitPortal={exitToPublic}
              onOpenAdmin={openAdminView}
            />
            <LiveChatWidget />
          </>
        );
      case 'register':
        return (
          <>
            <RegistrationPage onNavigate={navigateTo} onReturnHome={exitToPublic} />
            <LiveChatWidget />
          </>
        );
      case 'personal-information':
        return (
          <>
            <PersonalInfoPage onNavigate={navigateTo} onReturnHome={exitToPublic} />
            <LiveChatWidget />
          </>
        );
      case 'identity-verification':
        return (
          <>
            <IdentityVerificationPage onNavigate={navigateTo} onReturnHome={exitToPublic} />
            <LiveChatWidget />
          </>
        );
      case 'account-configuration':
        return (
          <>
            <AccountConfigPage onNavigate={navigateTo} onReturnHome={exitToPublic} />
            <LiveChatWidget />
          </>
        );
      case 'security-setup':
        return (
          <>
            <SecuritySetupPage onNavigate={navigateTo} onReturnHome={exitToPublic} />
            <LiveChatWidget />
          </>
        );
      case 'account-verification':
        return (
          <>
            <AccountVerificationPage onNavigate={navigateTo} onReturnHome={exitToPublic} />
            <LiveChatWidget />
          </>
        );
      case 'dashboard':
        return (
          <>
            <CustomerDashboardPage onNavigate={navigateTo} onReturnHome={exitToPublic} />
            <LiveChatWidget />
          </>
        );
      default:
        return (
          <div id="top" className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#202A35]">
            <Header
              onOpenModal={setActiveModal}
              onOpenCustomerPortal={openCustomerPortal}
              onOpenAdmin={openAdminView}
              onNavigate={navigateTo}
            />

            <main className="flex-1">
              <HeroSection onNavigate={navigateTo} />
              <ServicesSection />
              <MultiCurrencySection />
              <WhyCytitrustfundSection />
              <DigitalBankingSection
                onOpenModal={setActiveModal}
                onOpenCustomerPortal={openCustomerPortal}
              />
              <SecuritySection />
              <CallToActionSection
                onOpenModal={setActiveModal}
                onNavigate={navigateTo}
              />
            </main>

            <Footer
              onOpenModal={setActiveModal}
              onOpenAdmin={openAdminView}
            />

            <InfoModal
              kind={activeModal}
              onClose={() => setActiveModal(null)}
              onOpenAdmin={openAdminView}
              onOpenCustomerPortal={openCustomerPortal}
              onNavigate={navigateTo}
            />

            <LiveChatWidget />
          </div>
        );
    }
  }

  return (
    <ErrorBoundary>
      <FirebaseAuthProvider>
        <BankingProfileProvider>
          <OnboardingProvider>{renderContent()}</OnboardingProvider>
        </BankingProfileProvider>
      </FirebaseAuthProvider>
    </ErrorBoundary>
  );
}

export default App;
