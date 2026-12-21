import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useFirebaseAuth } from './FirebaseAuthContext';
import {
  bankingApi,
  BankingApiError,
  isDjangoBackendConfigured,
  type AuthMeResponse,
  type BankRole,
} from '../lib/bankingApi';

interface BankingProfileContextValue {
  authMe: AuthMeResponse | null;
  loading: boolean;
  error: string | null;
  isBackendOffline: boolean;
  role: BankRole | null;
  isBankStaff: boolean;
  refreshProfile: () => Promise<void>;
}

const BankingProfileContext = createContext<BankingProfileContextValue>({
  authMe: null,
  loading: false,
  error: null,
  isBackendOffline: false,
  role: null,
  isBankStaff: false,
  refreshProfile: async () => {},
});

export function BankingProfileProvider({ children }: { children: ReactNode }) {
  const { authReady, user } = useFirebaseAuth();
  const [authMe, setAuthMe] = useState<AuthMeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBackendOffline, setIsBackendOffline] = useState(false);

  const uid = user?.uid ?? null;

  const refreshProfile = useCallback(async () => {
    if (!authReady || !uid) {
      setAuthMe(null);
      setError(null);
      setIsBackendOffline(false);
      setLoading(false);
      return;
    }

    if (!isDjangoBackendConfigured()) {
      setAuthMe(null);
      setError(null);
      setIsBackendOffline(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await bankingApi.getMe();
      setAuthMe(data);
      setIsBackendOffline(false);
    } catch (err) {
      setAuthMe(null);
      if (err instanceof BankingApiError) {
        setIsBackendOffline(err.isNetworkError);
        setError(err.message);
      } else {
        setIsBackendOffline(true);
        setError('Unable to reach the Django banking backend.');
      }
    } finally {
      setLoading(false);
    }
  }, [authReady, uid]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const role = authMe?.user.role ?? null;
  const isBankStaff = Boolean(authMe?.user.is_bank_staff);

  return (
    <BankingProfileContext.Provider
      value={{
        authMe,
        loading,
        error,
        isBackendOffline,
        role,
        isBankStaff,
        refreshProfile,
      }}
    >
      {children}
    </BankingProfileContext.Provider>
  );
}

export function useBankingProfile() {
  return useContext(BankingProfileContext);
}
