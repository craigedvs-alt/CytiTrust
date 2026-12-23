import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchCurrentUser,
  getAppSessionToken,
  loginAdminAccount,
  loginCustomerAccount,
  logoutAppSession,
  registerCustomerAccount,
  setupInitialAdmin,
  subscribeAppSession,
  type AppUser,
} from '../lib/cloudflareClient';

interface AuthContextValue {
  authReady: boolean;
  user: AppUser | null;
  isAdmin: boolean;
  adminCheckPending: boolean;
  signIn: (email: string, password: string, turnstileToken?: string) => Promise<AppUser>;
  signUp: (fullName: string, email: string, password: string, turnstileToken?: string) => Promise<AppUser>;
  adminSignIn: (email: string, password: string) => Promise<AppUser>;
  claimInitialAdmin: (email: string, fullName: string, password: string) => Promise<AppUser>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  authReady: true,
  user: null,
  isAdmin: false,
  adminCheckPending: false,
  signIn: async () => {
    throw new Error('AuthProvider missing');
  },
  signUp: async () => {
    throw new Error('AuthProvider missing');
  },
  adminSignIn: async () => {
    throw new Error('AuthProvider missing');
  },
  claimInitialAdmin: async () => {
    throw new Error('AuthProvider missing');
  },
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);

  const normalizeUser = useCallback((raw: AppUser): AppUser => {
    return {
      ...raw,
      displayName: raw.fullName,
    };
  }, []);

  useEffect(() => {
    let active = true;
    const syncSession = async () => {
      const token = getAppSessionToken();
      if (!token) {
        if (active) {
          setUser(null);
          setAuthReady(true);
        }
        return;
      }
      try {
        const res = await fetchCurrentUser();
        if (active) {
          setUser(normalizeUser(res.user));
          setAuthReady(true);
        }
      } catch {
        if (active) {
          setUser(null);
          setAuthReady(true);
        }
      }
    };

    void syncSession();
    const unsub = subscribeAppSession(() => {
      if (!getAppSessionToken()) {
        setUser(null);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [normalizeUser]);

  const signIn = useCallback(
    async (email: string, password: string, turnstileToken?: string) => {
      const res = await loginCustomerAccount({ email, password, turnstileToken });
      const normalized = normalizeUser(res.user);
      setUser(normalized);
      return normalized;
    },
    [normalizeUser]
  );

  const signUp = useCallback(
    async (fullName: string, email: string, password: string, turnstileToken?: string) => {
      const res = await registerCustomerAccount({ fullName, email, password, turnstileToken });
      const normalized = normalizeUser(res.user);
      setUser(normalized);
      return normalized;
    },
    [normalizeUser]
  );

  const adminSignIn = useCallback(
    async (email: string, password: string) => {
      const res = await loginAdminAccount({ email, password });
      const normalized = normalizeUser(res.user);
      setUser(normalized);
      return normalized;
    },
    [normalizeUser]
  );

  const claimInitialAdmin = useCallback(
    async (email: string, fullName: string, password: string) => {
      const res = await setupInitialAdmin({ email, fullName, password });
      const normalized = normalizeUser(res.user);
      setUser(normalized);
      return normalized;
    },
    [normalizeUser]
  );

  const signOut = useCallback(async () => {
    await logoutAppSession();
    setUser(null);
  }, []);

  const isAdmin = user?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        isAdmin,
        adminCheckPending: false,
        signIn,
        signUp,
        adminSignIn,
        claimInitialAdmin,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
