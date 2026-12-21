import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, checkIsAdminUser } from '../lib/firebase';

interface FirebaseAuthContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  adminCheckPending: boolean;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue>({
  authReady: false,
  user: null,
  isAdmin: false,
  adminCheckPending: true,
});

export function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCheckPending, setAdminCheckPending] = useState(true);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setIsAdmin(false);
        setAdminCheckPending(false);
        return;
      }

      setAdminCheckPending(true);
      try {
        const adminResult = await checkIsAdminUser(nextUser);
        if (active) {
          setIsAdmin(adminResult);
        }
      } catch (err) {
        console.error('Admin verification failed:', err);
        if (active) {
          setIsAdmin(false);
        }
      } finally {
        if (active) {
          setAdminCheckPending(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <FirebaseAuthContext.Provider
      value={{ authReady, user, isAdmin, adminCheckPending }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
}

export function useFirebaseAuth() {
  return useContext(FirebaseAuthContext);
}
