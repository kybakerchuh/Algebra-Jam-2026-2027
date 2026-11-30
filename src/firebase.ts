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
  setDoc,
  updateDoc,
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

// =========================================================================
// HEAD-TO-HEAD (2P) CLOUD FIRESTORE RELAY HELPERS
// =========================================================================

export type H2hPhase = 'LOBBY' | 'PLAYING' | 'MATH_TIMEOUT' | 'PERIOD_BREAK' | 'GAME_OVER' | 'CLOSED';

export interface H2hSlotCounters {
  dunks: number;
  blocks: number;
  mathCorrect: number;
  mathTotal: number;
}

export interface H2hPlayerSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  facing: number;
  runPhase: number;
  dunkType: string;
  dunkTimer: number;
  blockingTimer: number;
  swatSwing: number;
  knockdownTimer: number;
  fouls: number;
  fouledOut: boolean;
}

export interface H2hBallSnapshot {
  x: number;
  y: number;
  z: number;
  owner: number;
  inFlight: boolean;
  flightType: string;
  flightTime: number;
  flightDuration: number;
  shooterIdx: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  points: number;
  willMake: boolean;
}

export interface H2hMathState {
  seq: number;
  active: boolean;
  problemId: string;
  choiceOrder: number[];
  hostAnswered: boolean;
  hostContinued: boolean;
  guestAnswered: boolean;
  guestContinued: boolean;
  guestProcessedSeq: number;
  guestChoiceIdx: number;
  guestIsCorrect: boolean;
  guestFoulMsg: string;
}

export interface H2hEventNotice {
  seq: number;
  announcer: string;
  announcerDur: number;
  tone: string;
  px: number;
  py: number;
  pCount: number;
  pColor: string;
}

export interface H2hRoomDoc {
  roomCode: string;
  hostUid: string;
  guestUid: string;
  phase: H2hPhase;
  ostTopic: string;
  hostName: string;
  hostTeamId: string;
  guestName: string;
  guestTeamId: string;
  matchSeq: number;
  stateSeq: number;
  quarter: number;
  clock: number;
  mathTimer: number;
  playerScore: number;
  cpuScore: number;
  playerTurbo: number;
  cpuTurbo: number;
  playerStreak: number;
  cpuStreak: number;
  controlledIdxHost: number;
  controlledIdxGuest: number;
  rimFlexLeft: number;
  rimFlexRight: number;
  shakeTimer: number;
  hostStats: H2hSlotCounters;
  guestStats: H2hSlotCounters;
  periodHostContinued: boolean;
  periodGuestContinued: boolean;
  rematchHostReady: boolean;
  rematchGuestReady: boolean;
  isForfeit: boolean;
  winner: '' | 'host' | 'guest' | 'tie';
  players: H2hPlayerSnapshot[];
  ball: H2hBallSnapshot;
  mathState: H2hMathState;
  lastEvent: H2hEventNotice;
}

export interface H2hGuestSlotDoc {
  uid: string;
  name: string;
  teamId: string;
  ix: number;
  iy: number;
  turbo: boolean;
  actionSeq: number;
  action: '' | 'shoot' | 'pass' | 'alleyoop' | 'switch';
  mathSeq: number;
  mathAnswered: boolean;
  mathChoiceIdx: number;
  mathContinued: boolean;
  periodQuarter: number;
  periodContinued: boolean;
  rematchMatchSeq: number;
  rematchReady: boolean;
  leftRoom: boolean;
}

const H2H_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampFloat(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  const clamped = Math.max(min, Math.min(max, val));
  return Math.round(clamped * 100) / 100;
}

function sanitizeH2hName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeH2hTeam(raw: unknown, fallback = 'LAL'): string {
  if (typeof raw !== 'string') return fallback;
  const upper = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return upper.length >= 2 ? upper : fallback;
}

function sanitizeH2hTopic(raw: unknown): string {
  if (typeof raw !== 'string') return 'ALL';
  const upper = raw.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 32);
  return upper.length >= 1 ? upper : 'ALL';
}

function sanitizeCounters(raw: unknown): H2hSlotCounters {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    dunks: clampInt(r.dunks, 0, 999, 0),
    blocks: clampInt(r.blocks, 0, 999, 0),
    mathCorrect: clampInt(r.mathCorrect, 0, 999, 0),
    mathTotal: clampInt(r.mathTotal, 0, 999, 0),
  };
}

function defaultPlayerSnap(x: number, y: number, facing: number): H2hPlayerSnapshot {
  return {
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    facing,
    runPhase: 0,
    dunkType: '',
    dunkTimer: 0,
    blockingTimer: 0,
    swatSwing: 0,
    knockdownTimer: 0,
    fouls: 0,
    fouledOut: false,
  };
}

function sanitizePlayerSnap(raw: unknown, fallbackX: number, fallbackY: number, fallbackFacing: number): H2hPlayerSnapshot {
  if (!raw || typeof raw !== 'object') return defaultPlayerSnap(fallbackX, fallbackY, fallbackFacing);
  const p = raw as Record<string, unknown>;
  const rawPhase = typeof p.runPhase === 'number' && Number.isFinite(p.runPhase) ? p.runPhase : 0;
  const wrappedPhase = ((rawPhase % 10000) + 10000) % 10000;
  return {
    x: clampFloat(p.x, -200, 1500, fallbackX),
    y: clampFloat(p.y, -200, 900, fallbackY),
    z: clampFloat(p.z, 0, 400, 0),
    vx: clampFloat(p.vx, -2000, 2000, 0),
    vy: clampFloat(p.vy, -2000, 2000, 0),
    facing: p.facing === -1 ? -1 : 1,
    runPhase: clampFloat(wrappedPhase, 0, 99999, 0),
    dunkType: typeof p.dunkType === 'string' ? p.dunkType.slice(0, 24) : '',
    dunkTimer: clampFloat(p.dunkTimer, 0, 10, 0),
    blockingTimer: clampFloat(p.blockingTimer, 0, 10, 0),
    swatSwing: clampFloat(p.swatSwing, 0, 10, 0),
    knockdownTimer: clampFloat(p.knockdownTimer, 0, 10, 0),
    fouls: clampInt(p.fouls, 0, 4, 0),
    fouledOut: Boolean(p.fouledOut),
  };
}

function sanitizeBallSnap(raw: unknown): H2hBallSnapshot {
  const b = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    x: clampFloat(b.x, -200, 1500, 456),
    y: clampFloat(b.y, -200, 900, 315),
    z: clampFloat(b.z, 0, 500, 36),
    owner: clampInt(b.owner, -1, 3, 0),
    inFlight: Boolean(b.inFlight),
    flightType: typeof b.flightType === 'string' ? b.flightType.slice(0, 24) : '',
    flightTime: clampFloat(b.flightTime, 0, 30, 0),
    flightDuration: clampFloat(b.flightDuration, 0, 30, 0.5),
    shooterIdx: clampInt(b.shooterIdx, -1, 3, -1),
    startX: clampFloat(b.startX, -200, 1500, 456),
    startY: clampFloat(b.startY, -200, 900, 315),
    startZ: clampFloat(b.startZ, 0, 500, 36),
    targetX: clampFloat(b.targetX, -200, 1500, 456),
    targetY: clampFloat(b.targetY, -200, 900, 315),
    targetZ: clampFloat(b.targetZ, 0, 500, 36),
    points: b.points === 3 ? 3 : 2,
    willMake: Boolean(b.willMake),
  };
}

function sanitizeMathState(raw: unknown): H2hMathState {
  const m = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawOrder = Array.isArray(m.choiceOrder) && m.choiceOrder.length === 4 ? m.choiceOrder : [0, 1, 2, 3];
  return {
    seq: clampInt(m.seq, 0, 100000, 0),
    active: Boolean(m.active),
    problemId: typeof m.problemId === 'string' ? m.problemId.slice(0, 32) : '',
    choiceOrder: [
      clampInt(rawOrder[0], 0, 3, 0),
      clampInt(rawOrder[1], 0, 3, 1),
      clampInt(rawOrder[2], 0, 3, 2),
      clampInt(rawOrder[3], 0, 3, 3),
    ],
    hostAnswered: Boolean(m.hostAnswered),
    hostContinued: Boolean(m.hostContinued),
    guestAnswered: Boolean(m.guestAnswered),
    guestContinued: Boolean(m.guestContinued),
    guestProcessedSeq: clampInt(m.guestProcessedSeq, 0, 100000, 0),
    guestChoiceIdx: clampInt(m.guestChoiceIdx, -1, 3, -1),
    guestIsCorrect: Boolean(m.guestIsCorrect),
    guestFoulMsg: typeof m.guestFoulMsg === 'string' ? m.guestFoulMsg.slice(0, 160) : '',
  };
}

function sanitizeEventNotice(raw: unknown): H2hEventNotice {
  const e = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    seq: clampInt(e.seq, 0, 10000000, 0),
    announcer: typeof e.announcer === 'string' ? e.announcer.slice(0, 80) : '',
    announcerDur: clampFloat(e.announcerDur, 0, 10, 1.2),
    tone: typeof e.tone === 'string' ? e.tone.slice(0, 32) : '',
    px: clampFloat(e.px, -200, 1500, 640),
    py: clampFloat(e.py, -200, 900, 365),
    pCount: clampInt(e.pCount, 0, 64, 0),
    pColor: typeof e.pColor === 'string' ? e.pColor.slice(0, 16) : '',
  };
}

export function sanitizeHostSyncPayload(
  raw: Record<string, unknown>,
  fallbackRoomCode: string,
  hostUid: string
): Omit<H2hRoomDoc, 'createdAt' | 'updatedAt'> {
  const phaseRaw = typeof raw.phase === 'string' ? raw.phase : 'LOBBY';
  const validPhases: H2hPhase[] = ['LOBBY', 'PLAYING', 'MATH_TIMEOUT', 'PERIOD_BREAK', 'GAME_OVER', 'CLOSED'];
  const phase: H2hPhase = validPhases.includes(phaseRaw as H2hPhase) ? (phaseRaw as H2hPhase) : 'LOBBY';
  const winnerRaw = typeof raw.winner === 'string' ? raw.winner : '';
  const winner: '' | 'host' | 'guest' | 'tie' =
    winnerRaw === 'host' || winnerRaw === 'guest' || winnerRaw === 'tie' ? winnerRaw : '';
  const rawPlayers = Array.isArray(raw.players) ? raw.players : [];
  const guestUid = typeof raw.guestUid === 'string' ? raw.guestUid.trim().slice(0, 128) : '';

  return {
    roomCode: fallbackRoomCode,
    hostUid,
    guestUid,
    phase,
    ostTopic: sanitizeH2hTopic(raw.ostTopic),
    hostName: sanitizeH2hName(raw.hostName, 'Player 1'),
    hostTeamId: sanitizeH2hTeam(raw.hostTeamId, 'LAL'),
    guestName: typeof raw.guestName === 'string' ? raw.guestName.trim().slice(0, 24) : '',
    guestTeamId: typeof raw.guestTeamId === 'string' && raw.guestTeamId.trim() ? sanitizeH2hTeam(raw.guestTeamId, 'BOS') : '',
    matchSeq: clampInt(raw.matchSeq, 0, 100000, 0),
    stateSeq: clampInt(raw.stateSeq, 0, 10000000, 0),
    quarter: clampInt(raw.quarter, 1, 20, 1),
    clock: clampFloat(raw.clock, 0, 600, 120),
    mathTimer: clampFloat(raw.mathTimer, 0, 120, 30),
    playerScore: clampInt(raw.playerScore, 0, 999, 0),
    cpuScore: clampInt(raw.cpuScore, 0, 999, 0),
    playerTurbo: clampFloat(raw.playerTurbo, 0, 100, 100),
    cpuTurbo: clampFloat(raw.cpuTurbo, 0, 100, 100),
    playerStreak: clampInt(raw.playerStreak, 0, 999, 0),
    cpuStreak: clampInt(raw.cpuStreak, 0, 999, 0),
    controlledIdxHost: raw.controlledIdxHost === 1 ? 1 : 0,
    controlledIdxGuest: raw.controlledIdxGuest === 3 ? 3 : 2,
    rimFlexLeft: clampFloat(raw.rimFlexLeft, 0, 5, 0),
    rimFlexRight: clampFloat(raw.rimFlexRight, 0, 5, 0),
    shakeTimer: clampFloat(raw.shakeTimer, 0, 5, 0),
    hostStats: sanitizeCounters(raw.hostStats),
    guestStats: sanitizeCounters(raw.guestStats),
    periodHostContinued: Boolean(raw.periodHostContinued),
    periodGuestContinued: Boolean(raw.periodGuestContinued),
    rematchHostReady: Boolean(raw.rematchHostReady),
    rematchGuestReady: Boolean(raw.rematchGuestReady),
    isForfeit: Boolean(raw.isForfeit),
    winner,
    players: [
      sanitizePlayerSnap(rawPlayers[0], 440, 315, 1),
      sanitizePlayerSnap(rawPlayers[1], 390, 445, 1),
      sanitizePlayerSnap(rawPlayers[2], 840, 315, -1),
      sanitizePlayerSnap(rawPlayers[3], 890, 445, -1),
    ],
    ball: sanitizeBallSnap(raw.ball),
    mathState: sanitizeMathState(raw.mathState),
    lastEvent: sanitizeEventNotice(raw.lastEvent),
  };
}

function generateCandidateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += H2H_CODE_CHARS[Math.floor(Math.random() * H2H_CODE_CHARS.length)];
  }
  return code;
}

export async function createH2hRoomInFirestore(
  user: User,
  hostName: string,
  hostTeamId: string,
  ostTopic: string
): Promise<H2hRoomDoc> {
  const safeHostName = sanitizeH2hName(hostName, extractFirstName(user));
  const safeHostTeam = sanitizeH2hTeam(hostTeamId, 'LAL');
  const safeTopic = sanitizeH2hTopic(ostTopic);

  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateCandidateRoomCode();
    const roomRef = doc(db, 'h2hRooms', code);
    const path = `h2hRooms/${code}`;
    try {
      const created = await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (snap.exists()) return null;
        const baseDoc = sanitizeHostSyncPayload(
          {
            phase: 'LOBBY',
            ostTopic: safeTopic,
            hostName: safeHostName,
            hostTeamId: safeHostTeam,
            guestUid: '',
            guestName: '',
            guestTeamId: '',
          },
          code,
          user.uid
        );
        tx.set(roomRef, {
          ...baseDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return baseDoc;
      });
      if (created) return created;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
  throw new Error('Could not allocate an open room code. Please try again.');
}

export async function joinH2hRoomInFirestore(
  user: User,
  rawRoomCode: string,
  guestName: string,
  guestTeamId: string
): Promise<H2hRoomDoc> {
  const code = rawRoomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (code.length < 4) {
    throw new Error('Enter a valid 6-character room code first.');
  }
  const safeName = sanitizeH2hName(guestName, extractFirstName(user));
  const safeTeam = sanitizeH2hTeam(guestTeamId, 'BOS');
  const roomRef = doc(db, 'h2hRooms', code);
  const slotRef = doc(db, 'h2hRooms', code, 'slots', 'guest');
  const path = `h2hRooms/${code}`;

  let joinedRoom: H2hRoomDoc;
  try {
    joinedRoom = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error(`Room "${code}" was not found. Check the code with Player 1.`);
      }
      const data = snap.data() as Record<string, unknown>;
      if (data.hostUid === user.uid) {
        throw new Error('You cannot join your own room as Player 2.');
      }
      if (data.phase !== 'LOBBY') {
        throw new Error('That Head-to-Head match has already started.');
      }
      if (typeof data.guestUid === 'string' && data.guestUid.length > 0 && data.guestUid !== user.uid) {
        throw new Error('Room is already full (2 players connected).');
      }
      tx.update(roomRef, {
        guestUid: user.uid,
        guestName: safeName,
        guestTeamId: safeTeam,
        updatedAt: serverTimestamp(),
      });
      return {
        ...sanitizeHostSyncPayload(data, code, String(data.hostUid || '')),
        guestUid: user.uid,
        guestName: safeName,
        guestTeamId: safeTeam,
      };
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (
      msg.includes('was not found') ||
      msg.includes('already full') ||
      msg.includes('already started') ||
      msg.includes('own room')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  // Write initial guest slot after transaction commits so parent get() sees guestUid == user.uid
  const slotPath = `h2hRooms/${code}/slots/guest`;
  try {
    await setDoc(slotRef, {
      uid: user.uid,
      name: safeName,
      teamId: safeTeam,
      ix: 0,
      iy: 0,
      turbo: false,
      actionSeq: 0,
      action: '',
      mathSeq: 0,
      mathAnswered: false,
      mathChoiceIdx: -1,
      mathContinued: false,
      periodQuarter: 0,
      periodContinued: false,
      rematchMatchSeq: 0,
      rematchReady: false,
      leftRoom: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, slotPath);
  }

  return joinedRoom;
}

export async function updateH2hHostRoomInFirestore(
  user: User,
  roomCode: string,
  payload: Record<string, unknown>
): Promise<void> {
  const code = roomCode.trim().toUpperCase();
  const path = `h2hRooms/${code}`;
  const roomRef = doc(db, 'h2hRooms', code);
  const sanitized = sanitizeHostSyncPayload(payload, code, user.uid);
  // Strip immutable/server-controlled keys for update payload cleanly
  const { roomCode: _rc, hostUid: _hu, ...mutableFields } = sanitized;
  try {
    await updateDoc(roomRef, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateH2hGuestSlotInFirestore(
  user: User,
  roomCode: string,
  payload: Record<string, unknown>
): Promise<void> {
  const code = roomCode.trim().toUpperCase();
  const path = `h2hRooms/${code}/slots/guest`;
  const slotRef = doc(db, 'h2hRooms', code, 'slots', 'guest');
  const rawAction = typeof payload.action === 'string' ? payload.action : '';
  const action: H2hGuestSlotDoc['action'] =
    rawAction === 'shoot' || rawAction === 'pass' || rawAction === 'alleyoop' || rawAction === 'switch'
      ? rawAction
      : '';
  const clean: H2hGuestSlotDoc = {
    uid: user.uid,
    name: sanitizeH2hName(payload.name, extractFirstName(user)),
    teamId: sanitizeH2hTeam(payload.teamId, 'BOS'),
    ix: clampFloat(payload.ix, -1.5, 1.5, 0),
    iy: clampFloat(payload.iy, -1.5, 1.5, 0),
    turbo: Boolean(payload.turbo),
    actionSeq: clampInt(payload.actionSeq, 0, 10000000, 0),
    action,
    mathSeq: clampInt(payload.mathSeq, 0, 100000, 0),
    mathAnswered: Boolean(payload.mathAnswered),
    mathChoiceIdx: clampInt(payload.mathChoiceIdx, -1, 3, -1),
    mathContinued: Boolean(payload.mathContinued),
    periodQuarter: clampInt(payload.periodQuarter, 0, 20, 0),
    periodContinued: Boolean(payload.periodContinued),
    rematchMatchSeq: clampInt(payload.rematchMatchSeq, 0, 100000, 0),
    rematchReady: Boolean(payload.rematchReady),
    leftRoom: Boolean(payload.leftRoom),
  };
  try {
    await setDoc(slotRef, {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function leaveH2hRoomInFirestore(
  user: User,
  roomCode: string,
  isHost: boolean
): Promise<void> {
  const code = roomCode.trim().toUpperCase();
  if (!code) return;
  const roomRef = doc(db, 'h2hRooms', code);
  if (isHost) {
    try {
      await updateDoc(roomRef, {
        phase: 'CLOSED',
        guestUid: '',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Room may already be deleted/closed
    }
    try {
      await deleteDoc(doc(db, 'h2hRooms', code, 'slots', 'guest'));
    } catch {
      // Ignore if slot already gone
    }
    try {
      await deleteDoc(roomRef);
    } catch {
      // Ignore cleanup failures
    }
  } else {
    try {
      await updateDoc(doc(db, 'h2hRooms', code, 'slots', 'guest'), {
        leftRoom: true,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if room was already closed by host
    }
  }
}

export function subscribeH2hRoom(
  roomCode: string,
  isHost: boolean,
  onRoom: (room: H2hRoomDoc | null) => void,
  onGuestSlot: (slot: H2hGuestSlotDoc | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const code = roomCode.trim().toUpperCase();
  const roomPath = `h2hRooms/${code}`;
  const roomRef = doc(db, 'h2hRooms', code);

  const unsubRoom = onSnapshot(
    roomRef,
    (snap) => {
      if (!snap.exists()) {
        onRoom(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onRoom(sanitizeHostSyncPayload(data, code, String(data.hostUid || '')));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, roomPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  let unsubGuest: Unsubscribe | null = null;
  if (isHost) {
    const slotPath = `h2hRooms/${code}/slots/guest`;
    const slotRef = doc(db, 'h2hRooms', code, 'slots', 'guest');
    unsubGuest = onSnapshot(
      slotRef,
      (snap) => {
        if (!snap.exists()) {
          onGuestSlot(null);
          return;
        }
        const g = snap.data() as Record<string, unknown>;
        const rawAction = typeof g.action === 'string' ? g.action : '';
        const action: H2hGuestSlotDoc['action'] =
          rawAction === 'shoot' || rawAction === 'pass' || rawAction === 'alleyoop' || rawAction === 'switch'
            ? rawAction
            : '';
        onGuestSlot({
          uid: String(g.uid || ''),
          name: sanitizeH2hName(g.name, 'Player 2'),
          teamId: sanitizeH2hTeam(g.teamId, 'BOS'),
          ix: clampFloat(g.ix, -1.5, 1.5, 0),
          iy: clampFloat(g.iy, -1.5, 1.5, 0),
          turbo: Boolean(g.turbo),
          actionSeq: clampInt(g.actionSeq, 0, 10000000, 0),
          action,
          mathSeq: clampInt(g.mathSeq, 0, 100000, 0),
          mathAnswered: Boolean(g.mathAnswered),
          mathChoiceIdx: clampInt(g.mathChoiceIdx, -1, 3, -1),
          mathContinued: Boolean(g.mathContinued),
          periodQuarter: clampInt(g.periodQuarter, 0, 20, 0),
          periodContinued: Boolean(g.periodContinued),
          rematchMatchSeq: clampInt(g.rematchMatchSeq, 0, 100000, 0),
          rematchReady: Boolean(g.rematchReady),
          leftRoom: Boolean(g.leftRoom),
        });
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, slotPath);
        } catch (wrapped) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
  }

  return () => {
    unsubRoom();
    if (unsubGuest) unsubGuest();
  };
}


