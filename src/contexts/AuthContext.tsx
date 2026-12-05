import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import type { FilingSummary, PaymentRecord, UserProfile } from '../types';

export interface EntitlementState {
  status: 'guest' | 'trialing' | 'active' | 'expired';
  canUseTools: boolean;
  daysRemaining: number;
  endsAt: Date | null;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  authBusy: boolean;
  authError: string | null;
  entitlement: EntitlementState;
  filings: FilingSummary[];
  payments: PaymentRecord[];
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string>;
  activateSubscription: (params: {
    paymentId: string;
    orderId: string;
    amountInr: number;
    currency: string;
    planCode: string;
    periodStartIso: string;
    periodEndIso: string;
  }) => Promise<void>;
  recordFilingSummary: (summary: Omit<FilingSummary, 'id' | 'uid' | 'createdAt'>) => Promise<void>;
  deleteFilingSummary: (filingId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const TRIAL_DURATION_MS = 15 * 24 * 60 * 60 * 1000;

function computeEntitlement(user: User | null, profile: UserProfile | null): EntitlementState {
  if (!user || !profile) {
    return { status: 'guest', canUseTools: false, daysRemaining: 0, endsAt: null };
  }

  const nowMs = Date.now();
  const subEndsMs = profile.subscriptionEndsAt?.toMillis() ?? 0;
  if (profile.planStatus === 'active' && subEndsMs > nowMs) {
    const daysRemaining = Math.max(1, Math.ceil((subEndsMs - nowMs) / (24 * 60 * 60 * 1000)));
    return {
      status: 'active',
      canUseTools: true,
      daysRemaining,
      endsAt: new Date(subEndsMs),
    };
  }

  const trialEndsMs = profile.trialEndsAt?.toMillis() ?? 0;
  if (trialEndsMs > nowMs) {
    const daysRemaining = Math.max(1, Math.ceil((trialEndsMs - nowMs) / (24 * 60 * 60 * 1000)));
    return {
      status: 'trialing',
      canUseTools: true,
      daysRemaining,
      endsAt: new Date(trialEndsMs),
    };
  }

  return {
    status: 'expired',
    canUseTools: false,
    daysRemaining: 0,
    endsAt: subEndsMs > 0 ? new Date(subEndsMs) : trialEndsMs > 0 ? new Date(trialEndsMs) : null,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [filings, setFilings] = useState<FilingSummary[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const ensureUserProfile = useCallback(async (firebaseUser: User): Promise<void> => {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const path = `users/${firebaseUser.uid}`;
    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const trialEnd = Timestamp.fromDate(new Date(Date.now() + TRIAL_DURATION_MS));
        const safeName = (
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Seller'
        ).slice(0, 120);

        await setDoc(userRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email ?? 'seller@sellerstack.in',
          displayName: safeName,
          planStatus: 'trialing',
          trialStartedAt: serverTimestamp(),
          trialEndsAt: trialEnd,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubFilings: (() => void) | null = null;
    let unsubPayments: (() => void) | null = null;

    const cleanupListeners = () => {
      unsubProfile?.();
      unsubFilings?.();
      unsubPayments?.();
      unsubProfile = null;
      unsubFilings = null;
      unsubPayments = null;
    };

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      cleanupListeners();
      setUser(nextUser);
      setAuthError(null);

      if (!nextUser) {
        setProfile(null);
        setFilings([]);
        setPayments([]);
        setLoading(false);
        return;
      }

      try {
        await ensureUserProfile(nextUser);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load account profile.');
        setLoading(false);
        return;
      }

      const userRef = doc(db, 'users', nextUser.uid);
      unsubProfile = onSnapshot(
        userRef,
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserProfile);
          }
          setLoading(false);
        },
        (error) => {
          setLoading(false);
          handleFirestoreError(error, OperationType.GET, `users/${nextUser.uid}`);
        }
      );

      const filingsQ = query(
        collection(db, 'users', nextUser.uid, 'filings'),
        orderBy('createdAt', 'desc'),
        limit(20)
      );
      unsubFilings = onSnapshot(
        filingsQ,
        (snap) => {
          setFilings(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<FilingSummary, 'id'>),
            }))
          );
        },
        (error) => {
          console.error('Filings snapshot error:', error);
        }
      );

      const paymentsQ = query(
        collection(db, 'users', nextUser.uid, 'payments'),
        orderBy('createdAt', 'desc'),
        limit(20)
      );
      unsubPayments = onSnapshot(
        paymentsQ,
        (snap) => {
          setPayments(snap.docs.map((d) => d.data() as PaymentRecord));
        },
        (error) => {
          console.error('Payments snapshot error:', error);
        }
      );
    });

    return () => {
      cleanupListeners();
      unsubAuth();
    };
  }, [ensureUserProfile]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setAuthBusy(true);
    try {
      await firebaseSignOut(auth);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const getIdToken = useCallback(async (): Promise<string> => {
    if (!auth.currentUser) {
      throw new Error('Please sign in with Google first.');
    }
    return auth.currentUser.getIdToken();
  }, []);

  const activateSubscription = useCallback(
    async (params: {
      paymentId: string;
      orderId: string;
      amountInr: number;
      currency: string;
      planCode: string;
      periodStartIso: string;
      periodEndIso: string;
    }): Promise<void> => {
      if (!auth.currentUser) {
        throw new Error('Not signed in.');
      }
      const uid = auth.currentUser.uid;
      const batch = writeBatch(db);
      const paymentRef = doc(db, 'users', uid, 'payments', params.paymentId);
      const userRef = doc(db, 'users', uid);

      const periodStart = Timestamp.fromDate(new Date(params.periodStartIso));
      const periodEnd = Timestamp.fromDate(new Date(params.periodEndIso));

      batch.set(paymentRef, {
        uid,
        paymentId: params.paymentId,
        orderId: params.orderId,
        amountInr: params.amountInr,
        currency: params.currency,
        planCode: params.planCode,
        status: 'captured',
        periodStart,
        periodEnd,
        createdAt: serverTimestamp(),
      });

      batch.update(userRef, {
        planStatus: 'active',
        subscriptionEndsAt: periodEnd,
        lastPaymentId: params.paymentId,
        lastOrderId: params.orderId,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/payments/${params.paymentId}`);
      }
    },
    []
  );

  const recordFilingSummary = useCallback(
    async (summary: Omit<FilingSummary, 'id' | 'uid' | 'createdAt'>): Promise<void> => {
      if (!auth.currentUser) return;
      const uid = auth.currentUser.uid;
      const colRef = collection(db, 'users', uid, 'filings');
      try {
        await addDoc(colRef, {
          ...summary,
          uid,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${uid}/filings`);
      }
    },
    []
  );

  const deleteFilingSummary = useCallback(async (filingId: string): Promise<void> => {
    if (!auth.currentUser) return;
    const uid = auth.currentUser.uid;
    const ref = doc(db, 'users', uid, 'filings', filingId);
    try {
      await deleteDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}/filings/${filingId}`);
    }
  }, []);

  const entitlement = useMemo(() => computeEntitlement(user, profile), [user, profile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      authBusy,
      authError,
      entitlement,
      filings,
      payments,
      signInWithGoogle,
      signOut,
      getIdToken,
      activateSubscription,
      recordFilingSummary,
      deleteFilingSummary,
    }),
    [
      user,
      profile,
      loading,
      authBusy,
      authError,
      entitlement,
      filings,
      payments,
      signInWithGoogle,
      signOut,
      getIdToken,
      activateSubscription,
      recordFilingSummary,
      deleteFilingSummary,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
