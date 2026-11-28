export const OST_TOPIC_IDS = [
  'LAZY_WAY',
  'DATA_ANALYSIS',
  'POLYNOMIALS',
  'FUNCTIONS',
  'QUADRATICS',
  'EXPONENTIALS',
  'LINEAR_1',
  'LINEAR_2',
  'SYSTEMS',
  'EXPR_EQ_INEQ',
  'SIMPLIFYING_EXPR',
] as const;

export type OstTopicId = (typeof OST_TOPIC_IDS)[number];

export interface OstTopicInfo {
  id: OstTopicId;
  title: string;
  shortTitle: string;
  badgeColor: string;
}

export const OST_TOPICS: OstTopicInfo[] = [
  { id: 'LAZY_WAY', title: 'The Lazy Way Strategies', shortTitle: 'Lazy Way', badgeColor: '#f59e0b' },
  { id: 'DATA_ANALYSIS', title: 'Data Analysis', shortTitle: 'Data Analysis', badgeColor: '#06b6d4' },
  { id: 'POLYNOMIALS', title: 'All Things Polynomials', shortTitle: 'Polynomials', badgeColor: '#8b5cf6' },
  { id: 'FUNCTIONS', title: 'Functions and Function Notations', shortTitle: 'Functions', badgeColor: '#10b981' },
  { id: 'QUADRATICS', title: 'Factoring, Solving, Modeling, Analyzing Quadratics', shortTitle: 'Quadratics', badgeColor: '#f97316' },
  { id: 'EXPONENTIALS', title: 'Create, Analyze, Model Exponential Functions', shortTitle: 'Exponentials', badgeColor: '#ec4899' },
  { id: 'LINEAR_1', title: 'Creating, Graphing, Modeling Linear (Part 1)', shortTitle: 'Linear Pt. 1', badgeColor: '#3b82f6' },
  { id: 'LINEAR_2', title: 'Creating, Graphing, Modeling Linear (Part 2)', shortTitle: 'Linear Pt. 2', badgeColor: '#6366f1' },
  { id: 'SYSTEMS', title: 'Creating, Solving, Modeling Systems of Equations', shortTitle: 'Systems', badgeColor: '#ef4444' },
  { id: 'EXPR_EQ_INEQ', title: 'Equations and Inequalities', shortTitle: 'Equations', badgeColor: '#14b8a6' },
  { id: 'SIMPLIFYING_EXPR', title: 'Simplifying Expressions', shortTitle: 'Expressions', badgeColor: '#eab308' },
];

export interface TopicCount {
  correct: number;
  wrong: number;
}

export type TopicStatsMap = Record<OstTopicId, TopicCount>;

export interface SessionStatsState {
  totalCorrect: number;
  totalWrong: number;
  topics: TopicStatsMap;
}

export interface LifetimeProgressView {
  lifetimeCorrect: number;
  lifetimeWrong: number;
  lifetimeWins: number;
  topics: TopicStatsMap;
  legendUnlocked: boolean;
}

export interface LeaderboardEntry {
  uid: string;
  firstName: string;
  totalWins: number;
  lifetimeCorrect: number;
}

export function isValidOstTopicId(value: unknown): value is OstTopicId {
  return typeof value === 'string' && (OST_TOPIC_IDS as readonly string[]).includes(value);
}

export function createEmptyTopicMap(): TopicStatsMap {
  return {
    LAZY_WAY: { correct: 0, wrong: 0 },
    DATA_ANALYSIS: { correct: 0, wrong: 0 },
    POLYNOMIALS: { correct: 0, wrong: 0 },
    FUNCTIONS: { correct: 0, wrong: 0 },
    QUADRATICS: { correct: 0, wrong: 0 },
    EXPONENTIALS: { correct: 0, wrong: 0 },
    LINEAR_1: { correct: 0, wrong: 0 },
    LINEAR_2: { correct: 0, wrong: 0 },
    SYSTEMS: { correct: 0, wrong: 0 },
    EXPR_EQ_INEQ: { correct: 0, wrong: 0 },
    SIMPLIFYING_EXPR: { correct: 0, wrong: 0 },
  };
}

export function createEmptySessionStats(): SessionStatsState {
  return {
    totalCorrect: 0,
    totalWrong: 0,
    topics: createEmptyTopicMap(),
  };
}

function clampCount(val: unknown, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(max, Math.floor(val)));
}

export function sanitizeTopicMap(raw: unknown): TopicStatsMap {
  const clean = createEmptyTopicMap();
  if (!raw || typeof raw !== 'object') return clean;
  const obj = raw as Record<string, unknown>;
  for (const id of OST_TOPIC_IDS) {
    const entry = obj[id];
    if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>;
      clean[id] = {
        correct: clampCount(e.correct, 1_000_000),
        wrong: clampCount(e.wrong, 1_000_000),
      };
    }
  }
  return clean;
}

export function calcAccuracy(correct: number, wrong: number): number | null {
  const total = correct + wrong;
  if (total <= 0) return null;
  return Math.round((correct / total) * 100);
}

export const LADDER_DIFFICULTIES = ['rookie', 'allstar', 'legend'] as const;
export type LadderDifficulty = (typeof LADDER_DIFFICULTIES)[number];

export interface MidMatchSnapshot {
  active: boolean;
  quarter: number;
  clock: number;
  mathTimer: number;
  playerScore: number;
  cpuScore: number;
  playerTurbo: number;
  cpuTurbo: number;
  playerStreak: number;
  cpuStreak: number;
  dunksCount: number;
  blocksCount: number;
  mathCorrect: number;
  mathTotal: number;
  p0Foul: number;
  p1Foul: number;
  p2Foul: number;
  p3Foul: number;
}

export interface LadderSaveData {
  difficulty: LadderDifficulty;
  playerTeamId: string;
  ostTopic: string;
  teams: string[];
  currentIndex: number;
  wins: number;
  losses: number;
  completed: boolean;
  midMatch: MidMatchSnapshot;
}

export function createEmptyMidMatch(): MidMatchSnapshot {
  return {
    active: false,
    quarter: 1,
    clock: 120,
    mathTimer: 30,
    playerScore: 0,
    cpuScore: 0,
    playerTurbo: 100,
    cpuTurbo: 100,
    playerStreak: 0,
    cpuStreak: 0,
    dunksCount: 0,
    blocksCount: 0,
    mathCorrect: 0,
    mathTotal: 0,
    p0Foul: 0,
    p1Foul: 0,
    p2Foul: 0,
    p3Foul: 0,
  };
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val * 100) / 100));
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

function sanitizeTeamCode(val: unknown, fallback = 'ATL'): string {
  if (typeof val !== 'string') return fallback;
  const upper = val.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,8}$/.test(upper)) return fallback;
  return upper;
}

function normalizeLadderDifficulty(val: unknown): LadderDifficulty | null {
  if (typeof val !== 'string') return null;
  if ((LADDER_DIFFICULTIES as readonly string[]).includes(val)) {
    return val as LadderDifficulty;
  }
  if (val === 'easy') return 'rookie';
  if (val === 'medium') return 'allstar';
  if (val === 'hard' || val === 'expert') return 'legend';
  return null;
}

export function sanitizeLadderSave(raw: unknown): LadderSaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const diff = normalizeLadderDifficulty(r.difficulty);
  if (!diff) return null;
  if (!Array.isArray(r.teams) || r.teams.length !== 10) return null;

  const teams = r.teams.map((t) => sanitizeTeamCode(t));
  if (diff === 'legend') {
    teams[8] = 'HTL';
    teams[9] = 'ALG';
  }

  const rawTopic = typeof r.ostTopic === 'string' ? r.ostTopic.trim().toUpperCase() : 'ALL';
  const ostTopic =
    rawTopic === 'ALL' || isValidOstTopicId(rawTopic) ? rawTopic : 'ALL';

  const mmRaw =
    r.midMatch && typeof r.midMatch === 'object'
      ? (r.midMatch as Record<string, unknown>)
      : {};

  const midMatch: MidMatchSnapshot = {
    active: Boolean(mmRaw.active),
    quarter: clampInt(mmRaw.quarter, 1, 20, 1),
    clock: clampFloat(mmRaw.clock, 0, 600, 120),
    mathTimer: clampFloat(mmRaw.mathTimer, 0, 120, 30),
    playerScore: clampInt(mmRaw.playerScore, 0, 999, 0),
    cpuScore: clampInt(mmRaw.cpuScore, 0, 999, 0),
    playerTurbo: clampFloat(mmRaw.playerTurbo, 0, 100, 100),
    cpuTurbo: clampFloat(mmRaw.cpuTurbo, 0, 100, 100),
    playerStreak: clampInt(mmRaw.playerStreak, 0, 999, 0),
    cpuStreak: clampInt(mmRaw.cpuStreak, 0, 999, 0),
    dunksCount: clampInt(mmRaw.dunksCount, 0, 999, 0),
    blocksCount: clampInt(mmRaw.blocksCount, 0, 999, 0),
    mathCorrect: clampInt(mmRaw.mathCorrect, 0, 999, 0),
    mathTotal: clampInt(mmRaw.mathTotal, 0, 999, 0),
    p0Foul: clampInt(mmRaw.p0Foul, 0, 4, 0),
    p1Foul: clampInt(mmRaw.p1Foul, 0, 4, 0),
    p2Foul: clampInt(mmRaw.p2Foul, 0, 4, 0),
    p3Foul: clampInt(mmRaw.p3Foul, 0, 4, 0),
  };

  return {
    difficulty: diff,
    playerTeamId: sanitizeTeamCode(r.playerTeamId, 'LAL'),
    ostTopic,
    teams,
    currentIndex: clampInt(r.currentIndex, 0, 9, 0),
    wins: clampInt(r.wins, 0, 10, 0),
    losses: clampInt(r.losses, 0, 1000, 0),
    completed: Boolean(r.completed),
    midMatch,
  };
}

