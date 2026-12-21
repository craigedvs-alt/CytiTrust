import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchCurrentApplication,
  getCustomerSessionToken,
  logoutCustomer,
  setCustomerSessionToken,
  type OnboardingApplication,
} from '../lib/onboardingApi';

interface OnboardingContextValue {
  token: string | null;
  application: OnboardingApplication | null;
  setSession: (token: string, application: OnboardingApplication) => void;
  setApplication: (application: OnboardingApplication | null) => void;
  refreshApplication: () => Promise<OnboardingApplication | null>;
  clearSession: () => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getCustomerSessionToken());
  const [application, setApplicationState] = useState<OnboardingApplication | null>(null);

  const setSession = useCallback((nextToken: string, nextApp: OnboardingApplication) => {
    setCustomerSessionToken(nextToken);
    setToken(nextToken);
    setApplicationState(nextApp);
  }, []);

  const setApplication = useCallback((nextApp: OnboardingApplication | null) => {
    setApplicationState(nextApp);
  }, []);

  const refreshApplication = useCallback(async () => {
    const activeToken = getCustomerSessionToken();
    if (!activeToken) return null;
    const res = await fetchCurrentApplication(activeToken);
    setApplicationState(res.application);
    return res.application;
  }, []);

  const clearSession = useCallback(async () => {
    await logoutCustomer();
    setToken(null);
    setApplicationState(null);
  }, []);

  return (
    <OnboardingContext.Provider
      value={{
        token,
        application,
        setSession,
        setApplication,
        refreshApplication,
        clearSession,
      }}
    >
      {children}
    </OnboardingContext.Provider>
  );
}

export function useOnboarding(): OnboardingContextValue {
  const ctx = useContext(OnboardingContext);
  if (!ctx) {
    throw new Error('useOnboarding must be used inside OnboardingProvider.');
  }
  return ctx;
}
