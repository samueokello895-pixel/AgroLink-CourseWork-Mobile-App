// lib/store.tsx
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  INQUIRIES,
  LISTINGS,
  PRODUCTS,
  TRANSACTIONS,
  USERS,
} from './mock';
import { newId } from './utils';
import { clearSession, loadSession, saveSession } from './session';
import type {
  AgroInquiry,
  AgroListing,
  AgroProduct,
  AgroTransaction,
  AgroUser,
  InquiryStatus,
} from './types';

type NewListingInput = Omit<
  AgroListing,
  'id' | 'createdAt' | 'views' | 'inquiries' | 'favorites'
>;

type NewInquiryInput = Omit<AgroInquiry, 'id' | 'createdAt' | 'status'>;

type StoreValue = {
  users: AgroUser[];
  products: AgroProduct[];
  listings: AgroListing[];
  inquiries: AgroInquiry[];
  transactions: AgroTransaction[];
  addListing: (input: NewListingInput) => AgroListing;
  addInquiry: (input: NewInquiryInput) => AgroInquiry;
  setInquiryStatus: (id: string, status: InquiryStatus) => void;
  registerListingView: (id: string) => void;
  addTransaction: (
    input: Omit<AgroTransaction, 'id' | 'createdAt'>,
  ) => AgroTransaction;
};

type AuthValue = {
  user: AgroUser | null;
  isSignedIn: boolean;
  /** true while we are rehydrating the persisted session on app boot */
  bootLoading: boolean;
  setUser: (user: AgroUser | null) => void;
  signOut: () => void;
};

const StoreContext = createContext<StoreValue | null>(null);
const AuthContext = createContext<AuthValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [users] = useState<AgroUser[]>(USERS);
  const [products] = useState<AgroProduct[]>(PRODUCTS);
  const [listings, setListings] = useState<AgroListing[]>(LISTINGS);
  const [inquiries, setInquiries] = useState<AgroInquiry[]>(INQUIRIES);
  const [transactions, setTransactions] =
    useState<AgroTransaction[]>(TRANSACTIONS);

  const [user, setUserState] = useState<AgroUser | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  /* ---------------------------------------------------------
     REHYDRATE PERSISTED SESSION ON APP BOOT
     Runs exactly once. Keeps `bootLoading` true until the
     AsyncStorage read resolves so we never flash the login
     screen for an already-signed-in user.
  --------------------------------------------------------- */
  useEffect(() => {
    let alive = true;

    (async () => {
      const saved = await loadSession();
      if (!alive) return;
      if (saved) setUserState(saved);
      setBootLoading(false);
    })();

    return () => {
      alive = false;
    };
  }, []);

  /* ---------------------------------------------------------
     LISTINGS
  --------------------------------------------------------- */
  const addListing = useCallback((input: NewListingInput) => {
    const listing: AgroListing = {
      ...input,
      id: newId('l'),
      views: 0,
      inquiries: 0,
      favorites: 0,
      createdAt: new Date().toISOString(),
    };
    setListings((prev) => [listing, ...prev]);
    return listing;
  }, []);

  const registerListingView = useCallback((id: string) => {
    setListings((prev) =>
      prev.map((l) => (l.id === id ? { ...l, views: l.views + 1 } : l)),
    );
  }, []);

  /* ---------------------------------------------------------
     INQUIRIES
  --------------------------------------------------------- */
  const addInquiry = useCallback((input: NewInquiryInput) => {
    const inquiry: AgroInquiry = {
      ...input,
      id: newId('i'),
      status: 'new',
      createdAt: new Date().toISOString(),
    };
    setInquiries((prev) => [inquiry, ...prev]);
    return inquiry;
  }, []);

  const setInquiryStatus = useCallback((id: string, status: InquiryStatus) => {
    setInquiries((prev) =>
      prev.map((i) => (i.id === id ? { ...i, status } : i)),
    );
  }, []);

  /* ---------------------------------------------------------
     TRANSACTIONS
  --------------------------------------------------------- */
  const addTransaction = useCallback(
    (input: Omit<AgroTransaction, 'id' | 'createdAt'>) => {
      const tx: AgroTransaction = {
        ...input,
        id: newId('t'),
        createdAt: new Date().toISOString(),
      };
      setTransactions((prev) => [tx, ...prev]);
      return tx;
    },
    [],
  );

  /* ---------------------------------------------------------
     AUTH
     setUser(u)  -> update state AND persist (or clear if null)
     signOut()   -> update state AND clear persisted session
  --------------------------------------------------------- */
  const setUser = useCallback((u: AgroUser | null) => {
    setUserState(u);
    if (u) {
      void saveSession(u);
    } else {
      void clearSession();
    }
  }, []);

  const signOut = useCallback(() => {
    setUserState(null);
    void clearSession();
  }, []);

  /* ---------------------------------------------------------
     CONTEXT VALUES
  --------------------------------------------------------- */
  const storeValue = useMemo<StoreValue>(
    () => ({
      users,
      products,
      listings,
      inquiries,
      transactions,
      addListing,
      addInquiry,
      setInquiryStatus,
      registerListingView,
      addTransaction,
    }),
    [
      users,
      products,
      listings,
      inquiries,
      transactions,
      addListing,
      addInquiry,
      setInquiryStatus,
      registerListingView,
      addTransaction,
    ],
  );

  const authValue = useMemo<AuthValue>(
    () => ({
      user,
      isSignedIn: !!user,
      bootLoading,
      setUser,
      signOut,
    }),
    [user, bootLoading, setUser, signOut],
  );

  return (
    <StoreContext.Provider value={storeValue}>
      <AuthContext.Provider value={authValue}>{children}</AuthContext.Provider>
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside AppProvider');
  return ctx;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AppProvider');
  return ctx;
}