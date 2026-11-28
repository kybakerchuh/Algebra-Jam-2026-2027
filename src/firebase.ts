import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  createEmptyTopicMap,
  type LadderSaveData,
  type LeaderboardEntry,
  type LifetimeProgressView,
  OST_TOPIC_IDS,
  type OstTopicId,
  sanitizeLadderSave,
  sanitizeTopicMap,
} from './topics';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function sanitizeDisplayName(user: Pick<User, 'displayName' | 'email'>): string {
  const raw = user.displayName || user.email?.split('@')[0] || 'Student';
  const trimmed = raw.trim().slice(0, 120);
  return trimmed.length > 0 ? trimmed : 'Student';
}

export function extractFirstName(user: Pick<User, 'displayName' | 'email'>): string {
  const display = (user.displayName || '').trim();
  if (display) {
    const firstToken = display.split(/\s+/)[0]?.replace(/[^a-zA-Z0-9'_-]/g, '') || '';
    if (firstToken) {
      return firstToken.slice(0, 40);
    }
  }
  const emailPrefix = (user.email || '').split('@')[0] || '';
  const emailToken = emailPrefix.split(/[._-]+/)[0]?.replace(/[^a-zA-Z0-9'_-]/g, '') || '';
  if (emailToken) {
    const capped = emailToken.charAt(0).toUpperCase() + emailToken.slice(1);
    return capped.slice(0, 40);
  }
  return 'Student';
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutStudent() {
  return signOut(auth);
}

export function parseLifetimeDoc(data: unknown): LifetimeProgressView {
  if (!data || typeof data !== 'object') {
    return {
      lifetimeCorrect: 0,
      lifetimeWrong: 0,
      lifetimeWins: 0,
      topics: createEmptyTopicMap(),
      legendUnlocked: false,
    };
  }
  const rec = data as Record<string, unknown>;
  const topics = sanitizeTopicMap(rec.topics);
  const lifetimeCorrect =
    typeof rec.lifetimeCorrect === 'number' && Number.isFinite(rec.lifetimeCorrect)
      ? Math.max(0, Math.min(10_000_000, Math.floor(rec.lifetimeCorrect)))
      : OST_TOPIC_IDS.reduce((acc, id) => acc + topics[id].correct, 0);
  const lifetimeWrong =
    typeof rec.lifetimeWrong === 'number' && Number.isFinite(rec.lifetimeWrong)
      ? Math.max(0, Math.min(10_000_000, Math.floor(rec.lifetimeWrong)))
      : OST_TOPIC_IDS.reduce((acc, id) => acc + topics[id].wrong, 0);
  const lifetimeWins =
    typeof rec.lifetimeWins === 'number' && Number.isFinite(rec.lifetimeWins)
      ? Math.max(0, Math.min(1_000_000, Math.floor(rec.lifetimeWins)))
      : 0;

  return {
    lifetimeCorrect,
    lifetimeWrong,
    lifetimeWins,
    topics,
    legendUnlocked: Boolean(rec.legendUnlocked),
  };
}

function parseLeaderboardEntry(docId: string, data: unknown): LeaderboardEntry | null {
  if (!data || typeof data !== 'object') return null;
  const r = data as Record<string, unknown>;
  const firstName =
    typeof r.firstName === 'string' && r.firstName.trim().length > 0
      ? r.firstName.trim().slice(0, 40)
      : 'Student';
  const totalWins =
    typeof r.totalWins === 'number' && Number.isFinite(r.totalWins)
      ? Math.max(0, Math.min(1_000_000, Math.floor(r.totalWins)))
      : 0;
  const lifetimeCorrect =
    typeof r.lifetimeCorrect === 'number' && Number.isFinite(r.lifetimeCorrect)
      ? Math.max(0, Math.min(10_000_000, Math.floor(r.lifetimeCorrect)))
      : 0;
  return {
    uid: typeof r.uid === 'string' && r.uid.length > 0 ? r.uid : docId,
    firstName,
    totalWins,
    lifetimeCorrect,
  };
}

export async function ensureStudentProgressDoc(user: User): Promise<void> {
  const path = `studentProgress/${user.uid}`;
  const docRef = doc(db, 'studentProgress', user.uid);
  const lbRef = doc(db, 'leaderboard', user.uid);
  const safeName = sanitizeDisplayName(user);
  const firstName = extractFirstName(user);

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(docRef);
      const lbSnap = await tx.get(lbRef);

      let lifetimeCorrect = 0;
      let lifetimeWins = 0;

      if (!existingSnap.exists()) {
        tx.set(docRef, {
          uid: user.uid,
          displayName: safeName,
          lifetimeCorrect: 0,
          lifetimeWrong: 0,
          lifetimeWins: 0,
          topics: createEmptyTopicMap(),
          legendUnlocked: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const parsed = parseLifetimeDoc(existingSnap.data());
        lifetimeCorrect = parsed.lifetimeCorrect;
        lifetimeWins = parsed.lifetimeWins;
      }

      if (!lbSnap.exists()) {
        tx.set(lbRef, {
          uid: user.uid,
          firstName,
          totalWins: lifetimeWins,
          lifetimeCorrect,
          updatedAt: serverTimestamp(),
        });
      } else {
        const lbParsed = parseLeaderboardEntry(user.uid, lbSnap.data());
        const lbWins = lbParsed ? lbParsed.totalWins : 0;
        const lbCorrect = lbParsed ? lbParsed.lifetimeCorrect : 0;
        const nextLbWins = Math.max(lbWins, lifetimeWins);
        const nextLbCorrect = Math.max(lbCorrect, lifetimeCorrect);
        if (
          !lbParsed ||
          lbParsed.firstName !== firstName ||
          nextLbWins > lbWins ||
          nextLbCorrect > lbCorrect
        ) {
          tx.update(lbRef, {
            firstName,
            totalWins: nextLbWins,
            lifetimeCorrect: nextLbCorrect,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordAnswerInFirestore(
  user: User,
  topicId: OstTopicId,
  isCorrect: boolean
): Promise<void> {
  const path = `studentProgress/${user.uid}`;
  const docRef = doc(db, 'studentProgress', user.uid);
  const lbRef = doc(db, 'leaderboard', user.uid);
  const safeName = sanitizeDisplayName(user);
  const firstName = extractFirstName(user);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const lbSnap = await tx.get(lbRef);
      const lbExisting = lbSnap.exists() ? parseLeaderboardEntry(user.uid, lbSnap.data()) : null;
      const lbWins = lbExisting ? lbExisting.totalWins : 0;
      const lbCorrect = lbExisting ? lbExisting.lifetimeCorrect : 0;

      if (!snap.exists()) {
        const topics = createEmptyTopicMap();
        if (isCorrect) {
          topics[topicId].correct = 1;
        } else {
          topics[topicId].wrong = 1;
        }
        const nextCorrect = Math.max(lbCorrect, isCorrect ? 1 : 0);
        tx.set(docRef, {
          uid: user.uid,
          displayName: safeName,
          lifetimeCorrect: nextCorrect,
          lifetimeWrong: isCorrect ? 0 : 1,
          lifetimeWins: lbWins,
          topics,
          legendUnlocked: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (!lbSnap.exists()) {
          tx.set(lbRef, {
            uid: user.uid,
            firstName,
            totalWins: lbWins,
            lifetimeCorrect: nextCorrect,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(lbRef, {
            firstName,
            totalWins: lbWins,
            lifetimeCorrect: nextCorrect,
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      const current = parseLifetimeDoc(snap.data());
      const nextTopics = sanitizeTopicMap(current.topics);
      if (isCorrect) {
        nextTopics[topicId].correct = Math.min(1_000_000, nextTopics[topicId].correct + 1);
      } else {
        nextTopics[topicId].wrong = Math.min(1_000_000, nextTopics[topicId].wrong + 1);
      }

      const nextCorrect = Math.max(
        lbCorrect,
        Math.min(10_000_000, current.lifetimeCorrect + (isCorrect ? 1 : 0))
      );
      const nextWrong = Math.min(10_000_000, current.lifetimeWrong + (isCorrect ? 0 : 1));
      const nextWins = Math.max(lbWins, current.lifetimeWins);

      tx.update(docRef, {
        displayName: safeName,
        lifetimeCorrect: nextCorrect,
        lifetimeWrong: nextWrong,
        lifetimeWins: nextWins,
        topics: nextTopics,
        legendUnlocked: current.legendUnlocked,
        updatedAt: serverTimestamp(),
      });

      if (!lbSnap.exists()) {
        tx.set(lbRef, {
          uid: user.uid,
          firstName,
          totalWins: nextWins,
          lifetimeCorrect: nextCorrect,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(lbRef, {
          firstName,
          totalWins: nextWins,
          lifetimeCorrect: nextCorrect,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordMatchWinInFirestore(user: User): Promise<void> {
  const path = `studentProgress/${user.uid}`;
  const docRef = doc(db, 'studentProgress', user.uid);
  const lbRef = doc(db, 'leaderboard', user.uid);
  const safeName = sanitizeDisplayName(user);
  const firstName = extractFirstName(user);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const lbSnap = await tx.get(lbRef);
      const lbExisting = lbSnap.exists() ? parseLeaderboardEntry(user.uid, lbSnap.data()) : null;
      const lbWins = lbExisting ? lbExisting.totalWins : 0;
      const lbCorrect = lbExisting ? lbExisting.lifetimeCorrect : 0;

      if (!snap.exists()) {
        const nextWins = Math.min(1_000_000, lbWins + 1);
        tx.set(docRef, {
          uid: user.uid,
          displayName: safeName,
          lifetimeCorrect: lbCorrect,
          lifetimeWrong: 0,
          lifetimeWins: nextWins,
          topics: createEmptyTopicMap(),
          legendUnlocked: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (!lbSnap.exists()) {
          tx.set(lbRef, {
            uid: user.uid,
            firstName,
            totalWins: nextWins,
            lifetimeCorrect: lbCorrect,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(lbRef, {
            firstName,
            totalWins: nextWins,
            lifetimeCorrect: lbCorrect,
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      const current = parseLifetimeDoc(snap.data());
      const nextWins = Math.min(1_000_000, Math.max(current.lifetimeWins, lbWins) + 1);
      const nextCorrect = Math.max(current.lifetimeCorrect, lbCorrect);

      tx.update(docRef, {
        displayName: safeName,
        lifetimeCorrect: nextCorrect,
        lifetimeWrong: current.lifetimeWrong,
        lifetimeWins: nextWins,
        topics: sanitizeTopicMap(current.topics),
        legendUnlocked: current.legendUnlocked,
        updatedAt: serverTimestamp(),
      });

      if (!lbSnap.exists()) {
        tx.set(lbRef, {
          uid: user.uid,
          firstName,
          totalWins: nextWins,
          lifetimeCorrect: nextCorrect,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(lbRef, {
          firstName,
          totalWins: nextWins,
          lifetimeCorrect: nextCorrect,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unlockLegendTeamsInFirestore(user: User): Promise<void> {
  const path = `studentProgress/${user.uid}`;
  const docRef = doc(db, 'studentProgress', user.uid);
  const safeName = sanitizeDisplayName(user);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        tx.set(docRef, {
          uid: user.uid,
          displayName: safeName,
          lifetimeCorrect: 0,
          lifetimeWrong: 0,
          lifetimeWins: 0,
          topics: createEmptyTopicMap(),
          legendUnlocked: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }
      const current = parseLifetimeDoc(snap.data());
      if (current.legendUnlocked) return;
      tx.update(docRef, {
        displayName: safeName,
        lifetimeWins: current.lifetimeWins,
        topics: sanitizeTopicMap(current.topics),
        legendUnlocked: true,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAllTimeLeaderboards(): Promise<{
  topWins: LeaderboardEntry[];
  topCorrect: LeaderboardEntry[];
}> {
  const colRef = collection(db, 'leaderboard');
  const winsQ = query(colRef, orderBy('totalWins', 'desc'), limit(10));
  const correctQ = query(colRef, orderBy('lifetimeCorrect', 'desc'), limit(10));

  try {
    const [winsSnap, correctSnap] = await Promise.all([getDocs(winsQ), getDocs(correctQ)]);
    const topWins: LeaderboardEntry[] = [];
    winsSnap.forEach((d) => {
      const parsed = parseLeaderboardEntry(d.id, d.data());
      if (parsed) topWins.push(parsed);
    });
    const topCorrect: LeaderboardEntry[] = [];
    correctSnap.forEach((d) => {
      const parsed = parseLeaderboardEntry(d.id, d.data());
      if (parsed) topCorrect.push(parsed);
    });
    return { topWins, topCorrect };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leaderboard');
  }
}

export function subscribeAllTimeLeaderboards(
  onUpdate: (kind: 'wins' | 'correct', entries: LeaderboardEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const colRef = collection(db, 'leaderboard');
  const winsQ = query(colRef, orderBy('totalWins', 'desc'), limit(10));
  const correctQ = query(colRef, orderBy('lifetimeCorrect', 'desc'), limit(10));

  const unsubWins = onSnapshot(
    winsQ,
    (snap) => {
      const rows: LeaderboardEntry[] = [];
      snap.forEach((d) => {
        const parsed = parseLeaderboardEntry(d.id, d.data());
        if (parsed) rows.push(parsed);
      });
      onUpdate('wins', rows);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'leaderboard');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubCorrect = onSnapshot(
    correctQ,
    (snap) => {
      const rows: LeaderboardEntry[] = [];
      snap.forEach((d) => {
        const parsed = parseLeaderboardEntry(d.id, d.data());
        if (parsed) rows.push(parsed);
      });
      onUpdate('correct', rows);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'leaderboard');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubWins();
    unsubCorrect();
  };
}

export function parseLadderSaveDoc(data: unknown): LadderSaveData | null {
  return sanitizeLadderSave(data);
}

export async function saveLadderInFirestore(
  user: User,
  rawLadder: LadderSaveData
): Promise<void> {
  const clean = sanitizeLadderSave(rawLadder);
  if (!clean) return;
  const path = `ladderSaves/${user.uid}`;
  const docRef = doc(db, 'ladderSaves', user.uid);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        tx.set(docRef, {
          uid: user.uid,
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }
      tx.update(docRef, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchLadderFromFirestore(user: User): Promise<LadderSaveData | null> {
  const path = `ladderSaves/${user.uid}`;
  const docRef = doc(db, 'ladderSaves', user.uid);
  try {
    const snap = await getDocFromServer(docRef);
    if (!snap.exists()) return null;
    return parseLadderSaveDoc(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function clearLadderInFirestore(user: User): Promise<void> {
  const path = `ladderSaves/${user.uid}`;
  const docRef = doc(db, 'ladderSaves', user.uid);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

