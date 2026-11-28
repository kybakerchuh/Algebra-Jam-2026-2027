import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import type { WebSocket } from 'ws';
import { getTeamById, NBA_TEAMS, type PlayerBio } from './teams.ts';

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'MATH_TIMEOUT' | 'PERIOD_BREAK' | 'GAME_OVER';
export type PlayerSlot = 'host' | 'guest';

interface OstTopicDef {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  badgeColor: string;
}

interface OstProblemRaw {
  id: string;
  topic: string;
  prompt: string;
  visual?: unknown;
  choices: string[];
  correctIndex: number;
  explanation: string;
}

interface PlayerInputState {
  ix: number;
  iy: number;
  turbo: boolean;
}

interface PlayerEntity {
  name: string;
  num: number;
  role: string;
  speed: number;
  three: number;
  dunk: number;
  def: number;
  skin: string;
  dunkStyle: string;
  heightScale?: number;
  teamId: string;
  primary: string;
  secondary: string;
  side: 'player' | 'cpu';
  idx: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  runPhase: number;
  dunkType: string | null;
  dunkTimer: number;
  blockingTimer: number;
  swatSwing: number;
  knockdownTimer: number;
  knockdownDir: number;
  stunTimer: number;
  fouls: number;
  fouledOut: boolean;
}

interface BallEntity {
  x: number;
  y: number;
  z: number;
  owner: number;
  inFlight: boolean;
  flightType: string | null;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  flightTime: number;
  flightDuration: number;
  shooterIdx: number;
  points: number;
  willMake: boolean;
}

interface MathAnswerState {
  answered: boolean;
  isCorrect: boolean | null;
  continued: boolean;
}

interface ActiveMathSession {
  problemId: string;
  topic: string;
  prompt: string;
  visual: unknown;
  displayChoices: string[];
  displayCorrectIndex: number;
  explanation: string;
  host: MathAnswerState;
  guest: MathAnswerState;
}

interface SlotConnection {
  ws: WebSocket | null;
  name: string;
  teamId: string;
  ready: boolean;
  input: PlayerInputState;
}

interface H2HRoom {
  code: string;
  phase: RoomPhase;
  ostTopic: string;
  topicQueue: string[];
  host: SlotConnection;
  guest: SlotConnection | null;
  quarter: number;
  quarterLen: number;
  clock: number;
  mathTimer: number;
  playerScore: number;
  cpuScore: number;
  playerTurbo: number;
  cpuTurbo: number;
  playerStreak: number;
  cpuStreak: number;
  hostDunks: number;
  hostBlocks: number;
  hostMathCorrect: number;
  hostMathTotal: number;
  guestDunks: number;
  guestBlocks: number;
  guestMathCorrect: number;
  guestMathTotal: number;
  controlledIdxHost: number;
  controlledIdxGuest: number;
  graceTimer: number;
  rimFlexLeft: number;
  rimFlexRight: number;
  shakeTimer: number;
  pendingQuarterEnd: boolean;
  hostFouledOutBoth: boolean;
  guestFouledOutBoth: boolean;
  winner: PlayerSlot | 'tie' | null;
  players: PlayerEntity[];
  ball: BallEntity;
  mathSession: ActiveMathSession | null;
  periodContinue: { host: boolean; guest: boolean };
  rematchReady: { host: boolean; guest: boolean };
  tickHandle: ReturnType<typeof setInterval> | null;
  lastActivityAt: number;
}

const CONFIG = {
  QUARTER_DURATION: 120,
  MATH_INTERVAL: 30,
  BASE_SPEED: 255,
  TURBO_MULT: 1.44,
  TURBO_DRAIN_RATE: 34,
  TURBO_REGEN_RATE: 15,
  GRAVITY: 1350,
  SHOT_JUMP_VEL: 430,
  DUNK_JUMP_VEL: 515,
  DUNK_RANGE: 225,
  DUNK_MIN_RATING: 74,
  THREE_PT_RADIUS: 315,
  HEATING_UP_REQ: 2,
  ON_FIRE_REQ: 3,
  BLOCK_RANGE: 64,
  BLOCK_Z_TOLERANCE: 52,
  SHOT_TUNING: {
    dunkBase: 0.72,
    layupBase: 0.60,
    midBase: 0.34,
    threeBase: 0.25,
    onFireBoost: 0.16,
    contestPenaltyMax: 0.22,
  },
  COURT: {
    LEFT_HOOP_X: 100,
    RIGHT_HOOP_X: 1180,
    HOOP_Y: 365,
    TOP_Y: 102,
    BOTTOM_Y: 632,
    LEFT_X: 22,
    RIGHT_X: 1258,
  },
} as const;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function loadOstBank(): { topics: OstTopicDef[]; problems: OstProblemRaw[] } {
  const bankPath = path.resolve(process.cwd(), 'public', 'ost-problems.js');
  const raw = fs.readFileSync(bankPath, 'utf8');
  const sandbox: { window: { OST_TOPICS?: OstTopicDef[]; OST_PROBLEMS?: OstProblemRaw[] } } = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(raw, sandbox);
  return {
    topics: sandbox.window.OST_TOPICS || [],
    problems: sandbox.window.OST_PROBLEMS || [],
  };
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sanitizePlayerName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/[^\w\s.\-']/g, '').slice(0, 24);
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizeTeamId(raw: unknown, fallback = 'LAL'): string {
  if (typeof raw !== 'string') return fallback;
  const upper = raw.trim().toUpperCase();
  return NBA_TEAMS.some((t) => t.id === upper) ? upper : fallback;
}

function createEmptyBall(): BallEntity {
  return {
    x: 640,
    y: 365,
    z: 36,
    owner: 0,
    inFlight: false,
    flightType: null,
    startX: 640,
    startY: 365,
    startZ: 36,
    targetX: 640,
    targetY: 365,
    targetZ: 36,
    flightTime: 0,
    flightDuration: 0.5,
    shooterIdx: 0,
    points: 2,
    willMake: true,
  };
}

function createPlayerEntity(bio: PlayerBio, teamId: string, primary: string, secondary: string, side: 'player' | 'cpu', idx: number, x: number, y: number): PlayerEntity {
  return {
    ...bio,
    teamId,
    primary,
    secondary,
    side,
    idx,
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    facing: side === 'player' ? 1 : -1,
    runPhase: Math.random() * Math.PI * 2,
    dunkType: null,
    dunkTimer: 0,
    blockingTimer: 0,
    swatSwing: 0,
    knockdownTimer: 0,
    knockdownDir: 1,
    stunTimer: 0,
    fouls: 0,
    fouledOut: false,
  };
}

export class H2HRoomManager {
  private rooms = new Map<string, H2HRoom>();
  private socketToRoom = new Map<WebSocket, { code: string; slot: PlayerSlot }>();
  private ostBank = loadOstBank();
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const [code, room] of this.rooms.entries()) {
        const bothDisconnected = !room.host.ws && (!room.guest || !room.guest.ws);
        if (bothDisconnected && now - room.lastActivityAt > 120_000) {
          this.destroyRoom(code);
        } else if (now - room.lastActivityAt > 20 * 60_000) {
          this.destroyRoom(code);
        }
      }
    }, 30_000);
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    for (const code of Array.from(this.rooms.keys())) {
      this.destroyRoom(code);
    }
  }

  private destroyRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.tickHandle) {
      clearInterval(room.tickHandle);
      room.tickHandle = null;
    }
    if (room.host.ws) this.socketToRoom.delete(room.host.ws);
    if (room.guest?.ws) this.socketToRoom.delete(room.guest.ws);
    this.rooms.delete(code);
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return String(Date.now()).slice(-6);
  }

  private send(ws: WebSocket | null | undefined, payload: Record<string, unknown>): void {
    if (!ws || ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing sockets
    }
  }

  private broadcast(room: H2HRoom, payload: Record<string, unknown>): void {
    this.send(room.host.ws, payload);
    if (room.guest?.ws) {
      this.send(room.guest.ws, payload);
    }
  }

  private sendError(ws: WebSocket, message: string): void {
    this.send(ws, { type: 'h2h:error', message });
  }

  private sanitizeTopic(raw: unknown): string {
    if (typeof raw !== 'string') return 'ALL';
    const upper = raw.trim().toUpperCase();
    if (upper === 'ALL' || this.ostBank.topics.some((t) => t.id === upper)) return upper;
    return 'ALL';
  }

  private broadcastLobby(room: H2HRoom): void {
    this.broadcast(room, {
      type: 'h2h:lobby_state',
      roomCode: room.code,
      phase: room.phase,
      ostTopic: room.ostTopic,
      host: {
        connected: Boolean(room.host.ws),
        name: room.host.name,
        teamId: room.host.teamId,
        ready: room.host.ready,
      },
      guest: room.guest
        ? {
            connected: Boolean(room.guest.ws),
            name: room.guest.name,
            teamId: room.guest.teamId,
            ready: room.guest.ready,
          }
        : null,
    });
  }

  public handleConnection(ws: WebSocket): void {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
      this.handleMessage(ws, msg);
    });

    ws.on('close', () => {
      this.handleDisconnect(ws);
    });
  }

  private leaveCurrentRoom(ws: WebSocket): void {
    const meta = this.socketToRoom.get(ws);
    if (!meta) return;
    this.socketToRoom.delete(ws);
    const room = this.rooms.get(meta.code);
    if (!room) return;

    if (meta.slot === 'host') {
      room.host.ws = null;
      if (room.tickHandle) {
        clearInterval(room.tickHandle);
        room.tickHandle = null;
      }
      if (room.guest?.ws) {
        this.send(room.guest.ws, {
          type: 'h2h:opponent_left',
          reason: 'Host left the Head-to-Head room.',
        });
        this.socketToRoom.delete(room.guest.ws);
      }
      this.destroyRoom(room.code);
    } else if (room.guest) {
      room.guest.ws = null;
      if (room.tickHandle) {
        clearInterval(room.tickHandle);
        room.tickHandle = null;
      }
      if (room.phase === 'LOBBY') {
        room.guest = null;
        this.broadcastLobby(room);
      } else {
        this.send(room.host.ws, {
          type: 'h2h:opponent_left',
          reason: `${room.guest.name} disconnected from the match.`,
        });
        room.phase = 'LOBBY';
        room.guest = null;
        this.broadcastLobby(room);
      }
    }
  }

  private handleDisconnect(ws: WebSocket): void {
    this.leaveCurrentRoom(ws);
  }

  private handleMessage(ws: WebSocket, msg: Record<string, unknown>): void {
    const type = String(msg.type);

    if (type === 'h2h:create') {
      this.leaveCurrentRoom(ws);
      const code = this.generateRoomCode();
      const hostName = sanitizePlayerName(msg.playerName, 'Player 1');
      const hostTeamId = sanitizeTeamId(msg.teamId, 'LAL');
      const ostTopic = this.sanitizeTopic(msg.ostTopic);

      const room: H2HRoom = {
        code,
        phase: 'LOBBY',
        ostTopic,
        topicQueue: [],
        host: {
          ws,
          name: hostName,
          teamId: hostTeamId,
          ready: true,
          input: { ix: 0, iy: 0, turbo: false },
        },
        guest: null,
        quarter: 1,
        quarterLen: CONFIG.QUARTER_DURATION,
        clock: CONFIG.QUARTER_DURATION,
        mathTimer: CONFIG.MATH_INTERVAL,
        playerScore: 0,
        cpuScore: 0,
        playerTurbo: 100,
        cpuTurbo: 100,
        playerStreak: 0,
        cpuStreak: 0,
        hostDunks: 0,
        hostBlocks: 0,
        hostMathCorrect: 0,
        hostMathTotal: 0,
        guestDunks: 0,
        guestBlocks: 0,
        guestMathCorrect: 0,
        guestMathTotal: 0,
        controlledIdxHost: 0,
        controlledIdxGuest: 2,
        graceTimer: 1.1,
        rimFlexLeft: 0,
        rimFlexRight: 0,
        shakeTimer: 0,
        pendingQuarterEnd: false,
        hostFouledOutBoth: false,
        guestFouledOutBoth: false,
        winner: null,
        players: [],
        ball: createEmptyBall(),
        mathSession: null,
        periodContinue: { host: false, guest: false },
        rematchReady: { host: false, guest: false },
        tickHandle: null,
        lastActivityAt: Date.now(),
      };

      this.rooms.set(code, room);
      this.socketToRoom.set(ws, { code, slot: 'host' });
      this.send(ws, { type: 'h2h:joined', roomCode: code, slot: 'host' });
      this.broadcastLobby(room);
      return;
    }

    if (type === 'h2h:join') {
      const codeRaw = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
      const room = this.rooms.get(codeRaw);
      if (!room) {
        this.sendError(ws, `Room "${codeRaw || '—'}" was not found. Check the 6-character code and try again.`);
        return;
      }
      if (room.guest && room.guest.ws && room.guest.ws !== ws) {
        this.sendError(ws, `Room ${codeRaw} already has 2 players.`);
        return;
      }
      if (room.phase !== 'LOBBY') {
        this.sendError(ws, `Room ${codeRaw} already started a match.`);
        return;
      }

      this.leaveCurrentRoom(ws);
      room.lastActivityAt = Date.now();
      room.guest = {
        ws,
        name: sanitizePlayerName(msg.playerName, 'Player 2'),
        teamId: sanitizeTeamId(msg.teamId, 'BOS'),
        ready: true,
        input: { ix: 0, iy: 0, turbo: false },
      };
      this.socketToRoom.set(ws, { code: room.code, slot: 'guest' });
      this.send(ws, { type: 'h2h:joined', roomCode: room.code, slot: 'guest' });
      this.broadcastLobby(room);
      return;
    }

    if (type === 'h2h:leave') {
      this.leaveCurrentRoom(ws);
      return;
    }

    const meta = this.socketToRoom.get(ws);
    if (!meta) return;
    const room = this.rooms.get(meta.code);
    if (!room) return;
    room.lastActivityAt = Date.now();
    const slot = meta.slot;

    if (type === 'h2h:lobby_update') {
      if (room.phase !== 'LOBBY') return;
      const target = slot === 'host' ? room.host : room.guest;
      if (!target) return;
      if (typeof msg.teamId === 'string') target.teamId = sanitizeTeamId(msg.teamId, target.teamId);
      if (typeof msg.playerName === 'string') target.name = sanitizePlayerName(msg.playerName, target.name);
      if (typeof msg.ready === 'boolean') target.ready = msg.ready;
      if (slot === 'host' && typeof msg.ostTopic === 'string') {
        room.ostTopic = this.sanitizeTopic(msg.ostTopic);
        room.topicQueue = [];
      }
      this.broadcastLobby(room);
      return;
    }

    if (type === 'h2h:start') {
      if (slot !== 'host' || room.phase !== 'LOBBY') return;
      if (!room.guest || !room.guest.ws) {
        this.sendError(ws, 'Wait for Player 2 to enter your room code before tipping off.');
        return;
      }
      this.startMatch(room);
      return;
    }

    if (type === 'h2h:input') {
      const target = slot === 'host' ? room.host : room.guest;
      if (!target) return;
      const ix = Number(msg.ix);
      const iy = Number(msg.iy);
      target.input = {
        ix: Number.isFinite(ix) ? Math.max(-1, Math.min(1, ix)) : 0,
        iy: Number.isFinite(iy) ? Math.max(-1, Math.min(1, iy)) : 0,
        turbo: Boolean(msg.turbo),
      };
      return;
    }

    if (type === 'h2h:action') {
      if (room.phase !== 'PLAYING') return;
      const action = String(msg.action || '');
      if (action === 'shoot' || action === 'pass' || action === 'alleyoop' || action === 'switch') {
        this.handlePlayerAction(room, slot, action);
      }
      return;
    }

    if (type === 'h2h:math_answer') {
      this.handleMathAnswer(room, slot, Number(msg.choiceIndex));
      return;
    }

    if (type === 'h2h:math_continue') {
      this.handleMathContinue(room, slot);
      return;
    }

    if (type === 'h2h:period_continue') {
      this.handlePeriodContinue(room, slot);
      return;
    }

    if (type === 'h2h:rematch') {
      if (room.phase !== 'GAME_OVER') return;
      room.rematchReady[slot] = true;
      this.broadcast(room, {
        type: 'h2h:rematch_status',
        hostReady: room.rematchReady.host,
        guestReady: room.rematchReady.guest,
      });
      if (room.rematchReady.host && room.rematchReady.guest && room.guest?.ws) {
        this.startMatch(room);
      }
      return;
    }
  }

  private setupCourtPositions(room: H2HRoom, possessionSide: 'player' | 'cpu'): void {
    const pTeam = getTeamById(room.host.teamId);
    const cTeam = getTeamById(room.guest?.teamId || 'BOS');

    const prevFouls = [0, 1, 2, 3].map((i) => (room.players[i] ? room.players[i].fouls : 0));
    const prevOut = [0, 1, 2, 3].map((i) => (room.players[i] ? room.players[i].fouledOut : false));

    room.players = [
      createPlayerEntity(pTeam.players[0], pTeam.id, pTeam.primary, pTeam.secondary, 'player', 0, 440, 315),
      createPlayerEntity(pTeam.players[1], pTeam.id, pTeam.primary, pTeam.secondary, 'player', 1, 390, 445),
      createPlayerEntity(cTeam.players[0], cTeam.id, cTeam.primary, cTeam.secondary, 'cpu', 0, 840, 315),
      createPlayerEntity(cTeam.players[1], cTeam.id, cTeam.primary, cTeam.secondary, 'cpu', 1, 890, 445),
    ];

    for (let i = 0; i < 4; i++) {
      room.players[i].fouls = prevFouls[i];
      room.players[i].fouledOut = prevOut[i];
    }

    const activeHostIdx = !room.players[0].fouledOut ? 0 : 1;
    const activeGuestIdx = !room.players[2].fouledOut ? 2 : 3;
    room.controlledIdxHost = activeHostIdx;
    room.controlledIdxGuest = activeGuestIdx;
    room.graceTimer = 1.1;

    const ownerIdx = possessionSide === 'player' ? activeHostIdx : activeGuestIdx;
    room.ball = createEmptyBall();
    room.ball.owner = ownerIdx;
    room.ball.x = room.players[ownerIdx].x;
    room.ball.y = room.players[ownerIdx].y;
    room.ball.z = 36;
  }

  private startMatch(room: H2HRoom): void {
    if (!room.guest) return;
    if (room.tickHandle) {
      clearInterval(room.tickHandle);
      room.tickHandle = null;
    }

    room.quarter = 1;
    room.clock = CONFIG.QUARTER_DURATION;
    room.mathTimer = CONFIG.MATH_INTERVAL;
    room.playerScore = 0;
    room.cpuScore = 0;
    room.playerTurbo = 100;
    room.cpuTurbo = 100;
    room.playerStreak = 0;
    room.cpuStreak = 0;
    room.hostDunks = 0;
    room.hostBlocks = 0;
    room.hostMathCorrect = 0;
    room.hostMathTotal = 0;
    room.guestDunks = 0;
    room.guestBlocks = 0;
    room.guestMathCorrect = 0;
    room.guestMathTotal = 0;
    room.rimFlexLeft = 0;
    room.rimFlexRight = 0;
    room.shakeTimer = 0;
    room.pendingQuarterEnd = false;
    room.hostFouledOutBoth = false;
    room.guestFouledOutBoth = false;
    room.winner = null;
    room.players = [];
    room.mathSession = null;
    room.periodContinue = { host: false, guest: false };
    room.rematchReady = { host: false, guest: false };
    room.host.input = { ix: 0, iy: 0, turbo: false };
    room.guest.input = { ix: 0, iy: 0, turbo: false };

    this.setupCourtPositions(room, 'player');
    room.phase = 'PLAYING';

    this.broadcast(room, {
      type: 'h2h:match_started',
      roomCode: room.code,
      ostTopic: room.ostTopic,
      hostName: room.host.name,
      hostTeamId: room.host.teamId,
      guestName: room.guest.name,
      guestTeamId: room.guest.teamId,
    });
    this.emitEvent(room, { announcer: '2P HEAD-TO-HEAD TIP OFF!', announcerDur: 1.35, tone: 'tipoff' });
    this.broadcastState(room);

    room.tickHandle = setInterval(() => {
      this.tickRoom(room, 1 / 30);
    }, 33);
  }

  private emitEvent(
    room: H2HRoom,
    ev: {
      announcer?: string;
      announcerDur?: number;
      tone?: string;
      particles?: { x: number; y: number; count: number; color: string; spread: number; size: number };
    }
  ): void {
    this.broadcast(room, { type: 'h2h:event', ...ev });
  }

  private broadcastState(room: H2HRoom): void {
    this.broadcast(room, {
      type: 'h2h:state',
      phase: room.phase,
      quarter: room.quarter,
      clock: room.clock,
      mathTimer: room.mathTimer,
      playerScore: room.playerScore,
      cpuScore: room.cpuScore,
      playerTurbo: room.playerTurbo,
      cpuTurbo: room.cpuTurbo,
      playerStreak: room.playerStreak,
      cpuStreak: room.cpuStreak,
      controlledIdxHost: room.controlledIdxHost,
      controlledIdxGuest: room.controlledIdxGuest,
      rimFlexLeft: room.rimFlexLeft,
      rimFlexRight: room.rimFlexRight,
      shakeTimer: room.shakeTimer,
      players: room.players.map((p) => ({
        idx: p.idx,
        side: p.side,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        z: Math.round(p.z * 10) / 10,
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        facing: p.facing,
        runPhase: Math.round(p.runPhase * 100) / 100,
        dunkType: p.dunkType,
        dunkTimer: p.dunkTimer,
        blockingTimer: p.blockingTimer,
        swatSwing: p.swatSwing,
        knockdownTimer: p.knockdownTimer,
        fouls: p.fouls,
        fouledOut: p.fouledOut,
      })),
      ball: {
        x: Math.round(room.ball.x * 10) / 10,
        y: Math.round(room.ball.y * 10) / 10,
        z: Math.round(room.ball.z * 10) / 10,
        owner: room.ball.owner,
        inFlight: room.ball.inFlight,
        flightType: room.ball.flightType,
        flightTime: room.ball.flightTime,
        flightDuration: room.ball.flightDuration,
        shooterIdx: room.ball.shooterIdx,
        targetX: room.ball.targetX,
        targetY: room.ball.targetY,
      },
    });
  }

  private drawNextProblem(room: H2HRoom): OstProblemRaw | null {
    const pool =
      room.ostTopic === 'ALL'
        ? this.ostBank.problems
        : this.ostBank.problems.filter((p) => p.topic === room.ostTopic);
    if (!pool.length) return null;

    if (!room.topicQueue.length) {
      room.topicQueue = shuffleArray(pool.map((p) => p.id));
    }
    const nextId = room.topicQueue.shift();
    return pool.find((p) => p.id === nextId) || pool[0];
  }

  private triggerMathTimeout(room: H2HRoom): void {
    room.phase = 'MATH_TIMEOUT';
    if (room.host) room.host.input = { ix: 0, iy: 0, turbo: false };
    if (room.guest) room.guest.input = { ix: 0, iy: 0, turbo: false };

    const raw = this.drawNextProblem(room);
    if (!raw) {
      room.phase = 'PLAYING';
      room.mathTimer = CONFIG.MATH_INTERVAL;
      return;
    }

    const indexed = raw.choices.map((text, idx) => ({ text, isCorrect: idx === raw.correctIndex }));
    const shuffled = shuffleArray(indexed);
    const correctIdx = shuffled.findIndex((c) => c.isCorrect);

    room.mathSession = {
      problemId: raw.id,
      topic: raw.topic,
      prompt: raw.prompt,
      visual: raw.visual || null,
      displayChoices: shuffled.map((c) => c.text),
      displayCorrectIndex: correctIdx,
      explanation: raw.explanation,
      host: { answered: false, isCorrect: null, continued: false },
      guest: { answered: false, isCorrect: null, continued: false },
    };

    this.broadcast(room, {
      type: 'h2h:math_start',
      problem: {
        id: raw.id,
        topic: raw.topic,
        prompt: raw.prompt,
        visual: raw.visual || null,
        displayChoices: room.mathSession.displayChoices,
      },
      status: {
        hostAnswered: false,
        hostContinued: false,
        guestAnswered: false,
        guestContinued: false,
      },
      pendingQuarterEnd: room.pendingQuarterEnd,
    });
    this.broadcastState(room);
  }

  private handleMathAnswer(room: H2HRoom, slot: PlayerSlot, choiceIndex: number): void {
    if (room.phase !== 'MATH_TIMEOUT' || !room.mathSession) return;
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 3) return;

    const slotState = slot === 'host' ? room.mathSession.host : room.mathSession.guest;
    if (slotState.answered) return;

    const isCorrect = choiceIndex === room.mathSession.displayCorrectIndex;
    slotState.answered = true;
    slotState.isCorrect = isCorrect;

    if (slot === 'host') room.hostMathTotal++;
    else room.guestMathTotal++;

    let foulMsg = 'Squad stamina reduced by 50%.';
    let fouledOutBoth = false;

    if (isCorrect) {
      if (slot === 'host') {
        room.hostMathCorrect++;
        room.playerTurbo = 100;
        room.playerStreak = Math.min(CONFIG.ON_FIRE_REQ, room.playerStreak + 1);
      } else {
        room.guestMathCorrect++;
        room.cpuTurbo = 100;
        room.cpuStreak = Math.min(CONFIG.ON_FIRE_REQ, room.cpuStreak + 1);
      }
    } else {
      const indices = slot === 'host' ? [0, 1] : [2, 3];
      const activeIdx = slot === 'host' ? room.controlledIdxHost : room.controlledIdxGuest;
      if (slot === 'host') room.playerTurbo = Math.max(0, room.playerTurbo * 0.5);
      else room.cpuTurbo = Math.max(0, room.cpuTurbo * 0.5);

      const activePlayers = indices.map((i) => room.players[i]).filter((p) => p && !p.fouledOut);
      const target =
        room.players[activeIdx] && !room.players[activeIdx].fouledOut
          ? room.players[activeIdx]
          : activePlayers[0];

      if (target) {
        target.fouls = (target.fouls || 0) + 1;
        if (target.fouls >= 4) {
          target.fouledOut = true;
          foulMsg = `${target.name} picked up Foul #4 and FOULED OUT!`;
          const remainingIdx = indices.find((i) => room.players[i] && !room.players[i].fouledOut);
          if (remainingIdx !== undefined) {
            if (slot === 'host') room.controlledIdxHost = remainingIdx;
            else room.controlledIdxGuest = remainingIdx;
            const targetArrayIdx = slot === 'host' ? target.idx : target.idx + 2;
            if (room.ball.owner === targetArrayIdx) {
              room.ball.owner = remainingIdx;
            }
            foulMsg += ` Playing 1-on-2 with ${room.players[remainingIdx].name}!`;
          } else {
            fouledOutBoth = true;
            if (slot === 'host') room.hostFouledOutBoth = true;
            else room.guestFouledOutBoth = true;
            foulMsg += ' Both players fouled out — FORFEIT!';
          }
        } else {
          foulMsg = `FOUL on ${target.name} (${target.fouls}/4 fouls)!`;
        }
      }
    }

    const ws = slot === 'host' ? room.host.ws : room.guest?.ws;
    this.send(ws, {
      type: 'h2h:math_feedback',
      choiceIndex,
      isCorrect,
      displayCorrectIndex: room.mathSession.displayCorrectIndex,
      explanation: room.mathSession.explanation,
      foulMsg,
      fouledOutBoth,
      topic: room.mathSession.topic,
      questionId: room.mathSession.problemId,
    });

    this.broadcast(room, {
      type: 'h2h:math_status',
      hostAnswered: room.mathSession.host.answered,
      hostContinued: room.mathSession.host.continued,
      guestAnswered: room.mathSession.guest.answered,
      guestContinued: room.mathSession.guest.continued,
    });
    this.broadcastState(room);
  }

  private handleMathContinue(room: H2HRoom, slot: PlayerSlot): void {
    if (room.phase !== 'MATH_TIMEOUT' || !room.mathSession) return;
    const slotState = slot === 'host' ? room.mathSession.host : room.mathSession.guest;
    if (!slotState.answered) return;
    slotState.continued = true;

    this.broadcast(room, {
      type: 'h2h:math_status',
      hostAnswered: room.mathSession.host.answered,
      hostContinued: room.mathSession.host.continued,
      guestAnswered: room.mathSession.guest.answered,
      guestContinued: room.mathSession.guest.continued,
    });

    if (room.mathSession.host.continued && room.mathSession.guest.continued) {
      room.mathSession = null;

      if (room.hostFouledOutBoth || room.guestFouledOutBoth) {
        room.pendingQuarterEnd = false;
        room.phase = 'GAME_OVER';
        if (room.hostFouledOutBoth && room.guestFouledOutBoth) {
          room.winner = room.playerScore > room.cpuScore ? 'host' : room.cpuScore > room.playerScore ? 'guest' : 'tie';
        } else {
          room.winner = room.hostFouledOutBoth ? 'guest' : 'host';
        }
        this.broadcastPeriodOrGameOver(room, true);
        return;
      }

      room.mathTimer = CONFIG.MATH_INTERVAL;
      if (room.pendingQuarterEnd) {
        room.pendingQuarterEnd = false;
        this.finishQuarter(room);
        return;
      }

      room.phase = 'PLAYING';
      room.graceTimer = 1.1;
      this.broadcast(room, { type: 'h2h:math_resumed' });
      this.emitEvent(room, { announcer: 'BOTH READY — PLAY!', announcerDur: 1.0, tone: 'resume' });
      this.broadcastState(room);
    }
  }

  private finishQuarter(room: H2HRoom): void {
    if (room.quarter < 4 || room.playerScore === room.cpuScore) {
      room.phase = 'PERIOD_BREAK';
      room.periodContinue = { host: false, guest: false };
      this.broadcastPeriodOrGameOver(room, false);
    } else {
      room.phase = 'GAME_OVER';
      room.winner = room.playerScore > room.cpuScore ? 'host' : 'guest';
      this.broadcastPeriodOrGameOver(room, false);
    }
  }

  private broadcastPeriodOrGameOver(room: H2HRoom, isForfeit: boolean): void {
    this.broadcast(room, {
      type: 'h2h:period',
      phase: room.phase,
      isForfeit,
      quarter: room.quarter,
      playerScore: room.playerScore,
      cpuScore: room.cpuScore,
      winner: room.winner,
      hostStats: {
        dunks: room.hostDunks,
        blocks: room.hostBlocks,
        mathCorrect: room.hostMathCorrect,
        mathTotal: room.hostMathTotal,
      },
      guestStats: {
        dunks: room.guestDunks,
        blocks: room.guestBlocks,
        mathCorrect: room.guestMathCorrect,
        mathTotal: room.guestMathTotal,
      },
      hostContinued: room.periodContinue.host,
      guestContinued: room.periodContinue.guest,
    });
    this.broadcastState(room);
  }

  private handlePeriodContinue(room: H2HRoom, slot: PlayerSlot): void {
    if (room.phase !== 'PERIOD_BREAK') return;
    room.periodContinue[slot] = true;
    this.broadcast(room, {
      type: 'h2h:period_status',
      hostContinued: room.periodContinue.host,
      guestContinued: room.periodContinue.guest,
    });
    if (room.periodContinue.host && room.periodContinue.guest) {
      room.quarter++;
      room.clock = room.quarter <= 4 ? room.quarterLen : 60;
      room.mathTimer = CONFIG.MATH_INTERVAL;
      room.pendingQuarterEnd = false;
      this.setupCourtPositions(room, room.quarter % 2 === 1 ? 'player' : 'cpu');
      room.phase = 'PLAYING';
      this.broadcast(room, { type: 'h2h:period_resumed', quarter: room.quarter });
      this.emitEvent(room, {
        announcer: room.quarter <= 4 ? `QUARTER ${room.quarter}!` : 'OVERTIME!',
        announcerDur: 1.2,
      });
      this.broadcastState(room);
    }
  }

  private handlePlayerAction(room: H2HRoom, slot: PlayerSlot, action: string): void {
    const controlledIdx = slot === 'host' ? room.controlledIdxHost : room.controlledIdxGuest;
    const me = room.players[controlledIdx];
    if (!me || me.fouledOut || me.knockdownTimer > 0) return;

    const teamIndices: [number, number] = slot === 'host' ? [0, 1] : [2, 3];
    const hasBall = !room.ball.inFlight && room.ball.owner === controlledIdx;
    const teamHasBall = !room.ball.inFlight && teamIndices.includes(room.ball.owner);
    const mateIdx = controlledIdx === teamIndices[0] ? teamIndices[1] : teamIndices[0];
    const mateAvailable = Boolean(room.players[mateIdx] && !room.players[mateIdx].fouledOut);

    if (action === 'shoot') {
      if (hasBall && me.z === 0) {
        this.launchShot(room, controlledIdx);
      } else if (!teamHasBall && me.z === 0) {
        this.triggerBlockJump(room, controlledIdx);
      }
    } else if (action === 'alleyoop') {
      if (hasBall && me.z === 0) {
        if (!mateAvailable) {
          this.emitEvent(room, { announcer: 'NO TEAMMATE AVAILABLE!', announcerDur: 0.9 });
          return;
        }
        this.launchAlleyOop(room, controlledIdx, mateIdx);
      } else if (teamHasBall && !hasBall && mateAvailable && room.players[mateIdx].z === 0 && me.z === 0) {
        this.launchAlleyOop(room, mateIdx, controlledIdx);
      } else if (!teamHasBall && me.z === 0) {
        this.attemptSteal(room, controlledIdx);
      }
    } else if (action === 'pass') {
      const turboHeld = slot === 'host' ? room.host.input.turbo : Boolean(room.guest?.input.turbo);
      if (hasBall && me.z === 0) {
        if (!mateAvailable) {
          this.emitEvent(room, { announcer: 'NO TEAMMATE AVAILABLE!', announcerDur: 0.9 });
          return;
        }
        if (turboHeld) this.launchAlleyOop(room, controlledIdx, mateIdx);
        else this.launchPass(room, controlledIdx, mateIdx);
      } else if (teamHasBall && !hasBall) {
        if (mateAvailable && room.players[mateIdx].z === 0 && me.z === 0) {
          if (turboHeld) this.launchAlleyOop(room, mateIdx, controlledIdx);
          else this.launchPass(room, mateIdx, controlledIdx);
        }
      } else if (!teamHasBall && me.z === 0) {
        this.attemptSteal(room, controlledIdx);
      }
    } else if (action === 'switch') {
      if (!hasBall && mateAvailable) {
        if (slot === 'host') room.controlledIdxHost = mateIdx;
        else room.controlledIdxGuest = mateIdx;
        this.emitEvent(room, { tone: 'switch' });
      }
    }
  }

  private launchAlleyOop(room: H2HRoom, passerIdx: number, finisherIdx: number): void {
    const passer = room.players[passerIdx];
    const finisher = room.players[finisherIdx];
    if (!passer || !finisher) return;

    const isPlayerSide = passer.side === 'player';
    const hoopX = isPlayerSide ? CONFIG.COURT.RIGHT_HOOP_X : CONFIG.COURT.LEFT_HOOP_X;
    const hoopY = CONFIG.COURT.HOOP_Y;
    const finisherDistToHoop = Math.hypot(hoopX - finisher.x, hoopY - finisher.y);
    const maxAlleyDist = CONFIG.DUNK_RANGE + 55;

    if (finisherDistToHoop > maxAlleyDist || finisher.dunk < CONFIG.DUNK_MIN_RATING) {
      this.launchPass(room, passerIdx, finisherIdx);
      if (finisherDistToHoop > maxAlleyDist) {
        this.emitEvent(room, { announcer: 'TOO FAR FOR ALLEY-OOP!', announcerDur: 0.95 });
      }
      return;
    }

    const catchX = hoopX + (isPlayerSide ? -68 : 68);
    const catchY = hoopY + (finisher.y >= hoopY ? 10 : -10);
    const lobDur = Math.max(0.42, Math.min(0.65, Math.hypot(catchX - passer.x, catchY - passer.y) / 920));

    finisher.facing = hoopX >= finisher.x ? 1 : -1;
    finisher.vz = CONFIG.DUNK_JUMP_VEL * 0.96;
    finisher.vx = (catchX - finisher.x) / lobDur;
    finisher.vy = (catchY - finisher.y) / lobDur;
    finisher.dunkType = finisher.dunkStyle || 'windmill';
    finisher.dunkTimer = lobDur + 0.45;

    room.ball.owner = -1;
    room.ball.inFlight = true;
    room.ball.flightType = 'alley_lob';
    room.ball.shooterIdx = finisherIdx;
    room.ball.startX = passer.x;
    room.ball.startY = passer.y;
    room.ball.startZ = passer.z + 52;
    room.ball.targetX = catchX;
    room.ball.targetY = catchY;
    room.ball.targetZ = 104;
    room.ball.flightTime = 0;
    room.ball.flightDuration = lobDur;

    if (passer.side === 'player') room.controlledIdxHost = finisherIdx;
    else room.controlledIdxGuest = finisherIdx;

    this.emitEvent(room, {
      announcer: 'ALLEY-OOP LOB!',
      announcerDur: 1.0,
      tone: 'oop',
      particles: { x: passer.x, y: passer.y - 25, count: 10, color: '#38bdf8', spread: 12, size: 4 },
    });
  }

  private launchPass(room: H2HRoom, fromIdx: number, toIdx: number): void {
    const passer = room.players[fromIdx];
    const receiver = room.players[toIdx];
    if (!passer || !receiver) return;

    room.ball.owner = -1;
    room.ball.inFlight = true;
    room.ball.flightType = 'pass';
    room.ball.shooterIdx = toIdx;
    room.ball.startX = passer.x;
    room.ball.startY = passer.y;
    room.ball.startZ = passer.z + 45;
    room.ball.targetX = receiver.x;
    room.ball.targetY = receiver.y;
    room.ball.targetZ = 45;
    room.ball.flightTime = 0;
    room.ball.flightDuration = Math.max(0.18, Math.min(0.42, Math.hypot(receiver.x - passer.x, receiver.y - passer.y) / 1100));

    if (passer.side === 'player') room.controlledIdxHost = toIdx;
    else room.controlledIdxGuest = toIdx;
    this.emitEvent(room, { tone: 'pass' });
  }

  private attemptSteal(room: H2HRoom, defenderIdx: number): void {
    const defP = room.players[defenderIdx];
    if (!defP || defP.stunTimer > 0) return;

    defP.stunTimer = 0.32;
    defP.vx += defP.facing * 120;
    this.emitEvent(room, { tone: 'steal_swipe' });

    if (room.ball.inFlight || room.ball.owner < 0 || room.graceTimer > 0) return;
    const handler = room.players[room.ball.owner];
    if (!handler || handler.side === defP.side) return;

    const dist = Math.hypot(handler.x - defP.x, handler.y - defP.y);
    if (dist < 64) {
      const stealChance = 0.34 + (defP.def - 75) * 0.006;
      if (Math.random() < stealChance) {
        handler.knockdownTimer = 0.55;
        handler.knockdownDir = handler.x >= defP.x ? 1 : -1;
        handler.vx = handler.knockdownDir * 140;

        room.ball.owner = defenderIdx;
        if (defP.side === 'player') room.controlledIdxHost = defenderIdx;
        else room.controlledIdxGuest = defenderIdx;
        room.graceTimer = 0.75;

        this.emitEvent(room, {
          announcer: 'PICKPOCKET! STOLEN!',
          announcerDur: 1.15,
          tone: 'steal_hit',
          particles: { x: handler.x, y: handler.y, count: 14, color: '#facc15', spread: 14, size: 4 },
        });
      }
    }
  }

  private triggerBlockJump(room: H2HRoom, blockerIdx: number): void {
    const blocker = room.players[blockerIdx];
    if (!blocker || blocker.z > 0 || blocker.stunTimer > 0) return;

    const defScale = 0.94 + ((blocker.def || 78) / 100) * 0.22;
    blocker.vz = CONFIG.SHOT_JUMP_VEL * defScale;
    blocker.blockingTimer = 0.68;
    blocker.swatSwing = 0;

    const targetX = room.ball.inFlight
      ? room.ball.x
      : room.ball.owner >= 0
        ? room.players[room.ball.owner].x
        : blocker.x;
    const targetY = room.ball.inFlight
      ? room.ball.y
      : room.ball.owner >= 0
        ? room.players[room.ball.owner].y
        : blocker.y;

    const dx = targetX - blocker.x;
    const dy = targetY - blocker.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 4 && dist < 155) {
      blocker.vx += (dx / dist) * 155;
      blocker.vy += (dy / dist) * 155;
      blocker.facing = dx >= 0 ? 1 : -1;
    }
    this.emitEvent(room, { tone: 'jump' });
  }

  private launchShot(room: H2HRoom, shooterIdx: number): void {
    const shooter = room.players[shooterIdx];
    if (!shooter) return;

    const isPlayerSide = shooter.side === 'player';
    const hoopX = isPlayerSide ? CONFIG.COURT.RIGHT_HOOP_X : CONFIG.COURT.LEFT_HOOP_X;
    const hoopY = CONFIG.COURT.HOOP_Y;
    const distToHoop = Math.hypot(hoopX - shooter.x, hoopY - shooter.y);
    const isThree = distToHoop > CONFIG.THREE_PT_RADIUS;
    const isDunk = !isThree && distToHoop <= CONFIG.DUNK_RANGE && shooter.dunk >= CONFIG.DUNK_MIN_RATING;

    let minDefDist = 999;
    room.players.forEach((opp) => {
      if (!opp.fouledOut && opp.side !== shooter.side && opp.knockdownTimer <= 0) {
        const d = Math.hypot(opp.x - shooter.x, opp.y - shooter.y);
        if (d < minDefDist) minDefDist = d;
      }
    });

    const teamStreak = isPlayerSide ? room.playerStreak : room.cpuStreak;
    const isOnFire = teamStreak >= CONFIG.ON_FIRE_REQ;
    const isHeatingUp = teamStreak >= CONFIG.HEATING_UP_REQ;

    let makeProb = 0.45;
    if (isDunk) {
      makeProb = CONFIG.SHOT_TUNING.dunkBase + (shooter.dunk - 75) * 0.005;
    } else if (distToHoop < 155) {
      makeProb = CONFIG.SHOT_TUNING.layupBase + (shooter.dunk - 75) * 0.004;
    } else if (!isThree) {
      makeProb = CONFIG.SHOT_TUNING.midBase + (shooter.three - 70) * 0.006;
    } else {
      makeProb = CONFIG.SHOT_TUNING.threeBase + (shooter.three - 70) * 0.007;
    }

    if (isOnFire) makeProb += CONFIG.SHOT_TUNING.onFireBoost;
    else if (isHeatingUp) makeProb += 0.08;

    if (minDefDist < 95) {
      const contestFactor = (1 - minDefDist / 95) * CONFIG.SHOT_TUNING.contestPenaltyMax;
      makeProb -= contestFactor;
    }

    makeProb = Math.max(0.14, Math.min(0.95, makeProb));
    const willMake = Math.random() < makeProb;
    shooter.facing = hoopX >= shooter.x ? 1 : -1;

    if (isDunk) {
      shooter.vz = CONFIG.DUNK_JUMP_VEL;
      shooter.dunkType = shooter.dunkStyle || 'tomahawk';
      shooter.dunkTimer = 0.92;

      const flightDur = 0.86;
      const rimFrontX = hoopX + (isPlayerSide ? -18 : 18);
      shooter.vx = (rimFrontX - shooter.x) / flightDur;
      shooter.vy = (hoopY - shooter.y) / flightDur;

      room.ball.owner = -1;
      room.ball.inFlight = true;
      room.ball.flightType = 'dunk';
      room.ball.shooterIdx = shooterIdx;
      room.ball.points = 2;
      room.ball.willMake = willMake;
      room.ball.startX = shooter.x;
      room.ball.startY = shooter.y;
      room.ball.startZ = 54;
      room.ball.targetX = hoopX;
      room.ball.targetY = hoopY;
      room.ball.targetZ = 108;
      room.ball.flightTime = 0;
      room.ball.flightDuration = flightDur;

      const dunkCallouts = ['BOOMSHAKALAKA!', 'MONSTER JAM!', 'THROWN DOWN!', 'RIM ROCKER!'];
      this.emitEvent(room, {
        announcer: dunkCallouts[Math.floor(Math.random() * dunkCallouts.length)],
        announcerDur: 1.25,
        tone: 'dunk_launch',
      });
    } else {
      shooter.vz = CONFIG.SHOT_JUMP_VEL;
      const flightDur = Math.max(0.55, Math.min(0.95, 0.5 + distToHoop / 950));

      room.ball.owner = -1;
      room.ball.inFlight = true;
      room.ball.flightType = 'shot';
      room.ball.shooterIdx = shooterIdx;
      room.ball.points = isThree ? 3 : 2;
      room.ball.willMake = willMake;
      room.ball.startX = shooter.x;
      room.ball.startY = shooter.y;
      room.ball.startZ = 62;
      room.ball.targetX = hoopX + (willMake ? 0 : Math.random() < 0.5 ? -18 : 18);
      room.ball.targetY = hoopY + (willMake ? 0 : (Math.random() - 0.5) * 16);
      room.ball.targetZ = 108;
      room.ball.flightTime = 0;
      room.ball.flightDuration = flightDur;

      this.emitEvent(room, {
        announcer: isThree ? 'FROM DOWNTOWN!' : undefined,
        announcerDur: 1.05,
        tone: 'shoot',
      });
    }
  }

  private checkAerialBlockCollision(room: H2HRoom): void {
    const b = room.ball;
    if (!b.inFlight || (b.flightType !== 'shot' && b.flightType !== 'dunk')) return;
    const shooter = room.players[b.shooterIdx];
    if (!shooter) return;

    const t = b.flightDuration > 0 ? b.flightTime / b.flightDuration : 0;
    const isDescendingShot = b.flightType === 'shot' && t > 0.56 && t <= 0.96;
    if (!isDescendingShot && b.flightTime > b.flightDuration * 0.72) return;

    let goaltendTriggered = false;

    room.players.forEach((defP, defArrIdx) => {
      if (goaltendTriggered || defP.fouledOut || defP.side === shooter.side || defP.blockingTimer <= 0 || defP.z < 18) return;
      const distXY = Math.hypot(defP.x - b.x, defP.y - b.y);
      const distZ = Math.abs(defP.z + 55 - b.z);

      if (distXY < CONFIG.BLOCK_RANGE && distZ < CONFIG.BLOCK_Z_TOLERANCE) {
        if (isDescendingShot) {
          const goaltendChance = 0.28 + (defP.def - 75) * 0.004;
          if (Math.random() < goaltendChance) {
            goaltendTriggered = true;
            defP.blockingTimer = 0.15;
            defP.swatSwing = 1;
            b.inFlight = false;
            b.flightType = null;
            b.owner = defArrIdx;
            if (defP.side === 'player') room.controlledIdxHost = defArrIdx;
            else room.controlledIdxGuest = defArrIdx;
            room.graceTimer = 1.0;

            if (shooter.side === 'player') {
              room.playerScore += b.points;
              room.playerStreak++;
            } else {
              room.cpuScore += b.points;
              room.cpuStreak++;
            }

            this.emitEvent(room, {
              announcer: 'GOALTENDING! COUNT IT!',
              announcerDur: 1.35,
              tone: 'goaltend',
              particles: { x: b.x, y: b.y - b.z * 0.5, count: 16, color: '#facc15', spread: 14, size: 4 },
            });
          }
          return;
        }

        const posterChance =
          b.flightType === 'dunk' ? Math.max(0.18, Math.min(0.65, (shooter.dunk - defP.def + 20) * 0.015)) : 0;

        if (b.flightType === 'dunk' && Math.random() < posterChance) {
          defP.blockingTimer = 0;
          defP.knockdownTimer = 0.75;
          defP.knockdownDir = defP.x >= shooter.x ? 1 : -1;
          defP.vx = defP.knockdownDir * 170;
          this.emitEvent(room, {
            announcer: 'POSTERIZED! FACIAL SLAM!',
            announcerDur: 1.35,
            tone: 'poster',
            particles: { x: defP.x, y: defP.y - 30, count: 18, color: '#fb923c', spread: 18, size: 5 },
          });
        } else {
          defP.blockingTimer = 0.2;
          defP.swatSwing = 1;
          if (defP.side === 'player') room.hostBlocks++;
          else room.guestBlocks++;

          b.flightType = 'rebound';
          b.shooterIdx = -1;
          b.startX = b.x;
          b.startY = b.y;
          b.startZ = b.z;
          b.targetX = b.x + defP.facing * (140 + Math.random() * 90);
          b.targetY = Math.max(CONFIG.COURT.TOP_Y + 20, Math.min(CONFIG.COURT.BOTTOM_Y - 20, b.y + (Math.random() - 0.5) * 140));
          b.targetZ = 18;
          b.flightTime = 0;
          b.flightDuration = 0.55;
          room.shakeTimer = 0.18;

          this.emitEvent(room, {
            announcer: 'GET THAT OUTTA HERE!',
            announcerDur: 1.3,
            tone: 'block',
            particles: { x: b.x, y: b.y - b.z * 0.5, count: 20, color: '#38bdf8', spread: 18, size: 5 },
          });
        }
      }
    });
  }

  private resolveBasket(room: H2HRoom): void {
    const b = room.ball;
    const shooter = room.players[b.shooterIdx];
    const isPlayerSide = shooter ? shooter.side === 'player' : true;
    const wasDunk = b.flightType === 'dunk';

    if (b.willMake) {
      let announcer: string | undefined;
      if (isPlayerSide) {
        room.playerScore += b.points;
        if (wasDunk) room.hostDunks++;
        room.playerStreak++;
        if (room.playerStreak === CONFIG.ON_FIRE_REQ) announcer = `${room.host.name.toUpperCase()} IS ON FIRE!`;
        else if (room.playerStreak === CONFIG.HEATING_UP_REQ) announcer = `${room.host.name.toUpperCase()} HEATING UP!`;
      } else {
        room.cpuScore += b.points;
        if (wasDunk) room.guestDunks++;
        room.cpuStreak++;
        const gName = (room.guest?.name || 'PLAYER 2').toUpperCase();
        if (room.cpuStreak === CONFIG.ON_FIRE_REQ) announcer = `${gName} IS ON FIRE!`;
        else if (room.cpuStreak === CONFIG.HEATING_UP_REQ) announcer = `${gName} HEATING UP!`;
      }

      if (wasDunk) {
        room.shakeTimer = 0.26;
        if (isPlayerSide) room.rimFlexRight = 1.0;
        else room.rimFlexLeft = 1.0;
      }

      this.emitEvent(room, {
        announcer,
        announcerDur: 1.4,
        tone: wasDunk ? 'dunk_make' : 'swish',
        particles: {
          x: b.targetX,
          y: CONFIG.COURT.HOOP_Y - 50,
          count: wasDunk ? 28 : 16,
          color: wasDunk ? '#facc15' : '#fb923c',
          spread: wasDunk ? 24 : 16,
          size: wasDunk ? 5 : 4,
        },
      });

      const receivingIndices = isPlayerSide ? [2, 3] : [0, 1];
      const activeRecIndices = receivingIndices.filter((i) => room.players[i] && !room.players[i].fouledOut);

      if (activeRecIndices.length === 1) {
        const loneIdx = activeRecIndices[0];
        const lonePlayer = room.players[loneIdx];
        lonePlayer.x = isPlayerSide ? CONFIG.COURT.RIGHT_X - 36 : CONFIG.COURT.LEFT_X + 36;
        lonePlayer.y = CONFIG.COURT.HOOP_Y;
        lonePlayer.z = 0;
        lonePlayer.vx = 0;
        lonePlayer.vy = 0;
        lonePlayer.vz = 0;
        lonePlayer.facing = isPlayerSide ? -1 : 1;

        b.owner = loneIdx;
        b.inFlight = false;
        b.flightType = null;
        b.x = lonePlayer.x + lonePlayer.facing * 16;
        b.y = lonePlayer.y + 4;
        b.z = 36;
        if (isPlayerSide) room.controlledIdxGuest = loneIdx;
        else room.controlledIdxHost = loneIdx;
        room.graceTimer = 1.25;
        return;
      }

      const inbounderIdx = isPlayerSide ? 3 : 1;
      const receiverIdx = isPlayerSide ? 2 : 0;
      const inbounder = room.players[inbounderIdx];
      const receiver = room.players[receiverIdx];
      const baselineX = isPlayerSide ? CONFIG.COURT.RIGHT_X - 8 : CONFIG.COURT.LEFT_X + 8;
      const inboundCourtX = isPlayerSide ? CONFIG.COURT.RIGHT_X - 115 : CONFIG.COURT.LEFT_X + 115;

      inbounder.x = baselineX;
      inbounder.y = CONFIG.COURT.HOOP_Y + 42;
      inbounder.z = 0;
      inbounder.vx = 0;
      inbounder.vy = 0;
      inbounder.vz = 0;
      inbounder.facing = isPlayerSide ? -1 : 1;

      receiver.x = inboundCourtX;
      receiver.y = CONFIG.COURT.HOOP_Y - 28;
      receiver.z = 0;
      receiver.vx = 0;
      receiver.vy = 0;
      receiver.vz = 0;
      receiver.facing = isPlayerSide ? -1 : 1;

      b.owner = -1;
      b.inFlight = true;
      b.flightType = 'pass';
      b.shooterIdx = receiverIdx;
      b.startX = inbounder.x;
      b.startY = inbounder.y;
      b.startZ = 48;
      b.targetX = receiver.x;
      b.targetY = receiver.y;
      b.targetZ = 45;
      b.flightTime = 0;
      b.flightDuration = 0.36;

      if (isPlayerSide) room.controlledIdxGuest = receiverIdx;
      else room.controlledIdxHost = receiverIdx;
      room.graceTimer = 1.25;
    } else {
      if (isPlayerSide) room.playerStreak = 0;
      else room.cpuStreak = 0;

      b.flightType = 'rebound';
      b.shooterIdx = -1;
      b.startX = b.targetX;
      b.startY = b.targetY;
      b.startZ = 105;
      b.targetX = b.targetX + (isPlayerSide ? -110 - Math.random() * 90 : 110 + Math.random() * 90);
      b.targetY = Math.max(
        CONFIG.COURT.TOP_Y + 25,
        Math.min(CONFIG.COURT.BOTTOM_Y - 25, CONFIG.COURT.HOOP_Y + (Math.random() - 0.5) * 170)
      );
      b.targetZ = 16;
      b.flightTime = 0;
      b.flightDuration = 0.62;
      this.emitEvent(room, { tone: 'brick' });
    }
  }

  private applyHumanMovement(room: H2HRoom, slot: PlayerSlot, dt: number): void {
    const idx = slot === 'host' ? room.controlledIdxHost : room.controlledIdxGuest;
    const me = room.players[idx];
    const conn = slot === 'host' ? room.host : room.guest;
    if (!me || !conn || me.fouledOut || me.knockdownTimer > 0 || me.z > 0) return;

    let ix = conn.input.ix;
    let iy = conn.input.iy;
    const inputLen = Math.hypot(ix, iy);
    let turboVal = slot === 'host' ? room.playerTurbo : room.cpuTurbo;

    if (inputLen > 0.01) {
      if (inputLen > 1) {
        ix /= inputLen;
        iy /= inputLen;
      }
      const wantTurbo = conn.input.turbo && turboVal > 1;
      const speedStatMult = 0.86 + (me.speed / 100) * 0.26;
      const mult = wantTurbo ? CONFIG.TURBO_MULT : 1.0;
      const targetVx = ix * CONFIG.BASE_SPEED * speedStatMult * mult;
      const targetVy = iy * CONFIG.BASE_SPEED * speedStatMult * mult;

      const accel = wantTurbo ? 24 : 20;
      me.vx += (targetVx - me.vx) * Math.min(1, accel * dt);
      me.vy += (targetVy - me.vy) * Math.min(1, accel * dt);
      if (Math.abs(ix) > 0.08) me.facing = ix > 0 ? 1 : -1;

      if (wantTurbo) turboVal = Math.max(0, turboVal - CONFIG.TURBO_DRAIN_RATE * dt);
      else turboVal = Math.min(100, turboVal + CONFIG.TURBO_REGEN_RATE * dt);
    } else {
      me.vx *= Math.pow(0.0008, dt);
      me.vy *= Math.pow(0.0008, dt);
      turboVal = Math.min(100, turboVal + CONFIG.TURBO_REGEN_RATE * dt);
    }

    if (slot === 'host') room.playerTurbo = turboVal;
    else room.cpuTurbo = turboVal;
  }

  private updateTeammateAi(room: H2HRoom, dt: number): void {
    room.players.forEach((p, idx) => {
      if (p.fouledOut) return;
      if (idx === room.controlledIdxHost || idx === room.controlledIdxGuest) return;
      if (p.knockdownTimer > 0 || p.z > 0) return;

      let tx = p.x;
      let ty = p.y;
      const isPlayerSide = p.side === 'player';
      const attackHoopX = isPlayerSide ? CONFIG.COURT.RIGHT_HOOP_X : CONFIG.COURT.LEFT_HOOP_X;
      const defendHoopX = isPlayerSide ? CONFIG.COURT.LEFT_HOOP_X : CONFIG.COURT.RIGHT_HOOP_X;
      const hoopY = CONFIG.COURT.HOOP_Y;

      if (room.ball.inFlight && room.ball.flightType === 'rebound') {
        tx = room.ball.targetX;
        ty = room.ball.targetY;
      } else if (!room.ball.inFlight && room.ball.owner === idx) {
        // Teammate AI passes to human partner on their squad if available, or takes open drive
        const partnerIdx = isPlayerSide ? room.controlledIdxHost : room.controlledIdxGuest;
        const partner = room.players[partnerIdx];
        if (partner && !partner.fouledOut && partnerIdx !== idx && Math.random() < 0.08) {
          this.launchPass(room, idx, partnerIdx);
          return;
        }
        tx = attackHoopX + (isPlayerSide ? -160 : 160);
        ty = hoopY + (idx % 2 === 0 ? -65 : 65);
        const distToHoop = Math.hypot(attackHoopX - p.x, hoopY - p.y);
        if (distToHoop < (p.three >= 87 ? 355 : 220) && room.graceTimer <= 0 && Math.random() < 0.025) {
          this.launchShot(room, idx);
          return;
        }
      } else if (!room.ball.inFlight && room.ball.owner >= 0) {
        const holder = room.players[room.ball.owner];
        if (holder && holder.side === p.side) {
          tx = attackHoopX + (isPlayerSide ? -235 : 235);
          ty = idx % 2 === 0 ? 205 : 525;
        } else {
          const oppPlayers = room.players.filter((o) => o.side !== p.side && !o.fouledOut);
          const mark = oppPlayers[idx % Math.max(1, oppPlayers.length)] || holder;
          if (mark) {
            tx = mark.x * 0.72 + defendHoopX * 0.28;
            ty = mark.y * 0.78 + hoopY * 0.22;
          }
        }
      }

      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 8) {
        const spd = CONFIG.BASE_SPEED * 0.92;
        p.vx += ((dx / dist) * spd - p.vx) * Math.min(1, 10 * dt);
        p.vy += ((dy / dist) * spd - p.vy) * Math.min(1, 10 * dt);
        if (Math.abs(dx) > 4) p.facing = dx > 0 ? 1 : -1;
      } else {
        p.vx *= 0.85;
        p.vy *= 0.85;
      }
    });
  }

  private tickRoom(room: H2HRoom, dt: number): void {
    if (room.phase !== 'PLAYING') return;
    if (!room.host.ws || !room.guest?.ws) return;

    if (room.graceTimer > 0) room.graceTimer = Math.max(0, room.graceTimer - dt);
    if (room.rimFlexLeft > 0) room.rimFlexLeft = Math.max(0, room.rimFlexLeft - dt * 2.4);
    if (room.rimFlexRight > 0) room.rimFlexRight = Math.max(0, room.rimFlexRight - dt * 2.4);
    if (room.shakeTimer > 0) room.shakeTimer = Math.max(0, room.shakeTimer - dt);

    room.clock -= dt;
    room.mathTimer -= dt;

    if (room.clock <= 0) {
      room.clock = 0;
      room.mathTimer = 0;
      room.pendingQuarterEnd = true;
      this.triggerMathTimeout(room);
      return;
    }

    if (room.mathTimer <= 0) {
      this.triggerMathTimeout(room);
      return;
    }

    this.applyHumanMovement(room, 'host', dt);
    this.applyHumanMovement(room, 'guest', dt);
    this.updateTeammateAi(room, dt);

    room.players.forEach((p) => {
      if (p.fouledOut) return;
      if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
      if (p.knockdownTimer > 0) p.knockdownTimer = Math.max(0, p.knockdownTimer - dt);
      if (p.blockingTimer > 0) {
        p.blockingTimer = Math.max(0, p.blockingTimer - dt);
        p.swatSwing = Math.min(1, p.swatSwing + dt * 4.5);
      }
      if (p.dunkTimer > 0) p.dunkTimer = Math.max(0, p.dunkTimer - dt);

      const timeScale = p.dunkTimer > 0 && p.z > 25 ? 0.62 : 1.0;
      p.x += p.vx * dt * timeScale;
      p.y += p.vy * dt * timeScale;

      if (p.z > 0 || p.vz > 0) {
        p.z += p.vz * dt * timeScale;
        p.vz -= CONFIG.GRAVITY * dt * timeScale;
        if (p.z <= 0) {
          p.z = 0;
          p.vz = 0;
          p.dunkType = null;
          p.dunkTimer = 0;
        }
      }

      p.x = Math.max(CONFIG.COURT.LEFT_X + 22, Math.min(CONFIG.COURT.RIGHT_X - 22, p.x));
      p.y = Math.max(CONFIG.COURT.TOP_Y + 18, Math.min(CONFIG.COURT.BOTTOM_Y - 12, p.y));

      const moveSpd = Math.hypot(p.vx, p.vy);
      if (p.z === 0 && moveSpd > 15) {
        p.runPhase += moveSpd * dt * 0.055;
      }
    });

    const b = room.ball;
    if (b.inFlight) {
      b.flightTime += dt;
      const t = Math.min(1, b.flightTime / b.flightDuration);

      if (b.flightType === 'dunk') {
        const dunker = room.players[b.shooterIdx];
        if (dunker) {
          b.x = dunker.x + dunker.facing * 18;
          b.y = dunker.y;
          b.z = dunker.z + (t < 0.55 ? 74 : 46);
        }
      } else {
        b.x = b.startX + (b.targetX - b.startX) * t;
        b.y = b.startY + (b.targetY - b.startY) * t;
        const arcPeak =
          b.flightType === 'shot'
            ? 145
            : b.flightType === 'alley_lob'
              ? 115
              : b.flightType === 'rebound'
                ? 75
                : 35;
        b.z = b.startZ + (b.targetZ - b.startZ) * t + Math.sin(t * Math.PI) * arcPeak;
      }

      this.checkAerialBlockCollision(room);

      if (t >= 1 && b.inFlight) {
        if (b.flightType === 'pass') {
          b.inFlight = false;
          b.flightType = null;
          b.owner = b.shooterIdx;
        } else if (b.flightType === 'alley_lob') {
          const finisher = room.players[b.shooterIdx];
          const isPlayerSide = finisher ? finisher.side === 'player' : true;
          const hoopX = isPlayerSide ? CONFIG.COURT.RIGHT_HOOP_X : CONFIG.COURT.LEFT_HOOP_X;
          const hoopY = CONFIG.COURT.HOOP_Y;
          const distFromCatch = finisher ? Math.hypot(finisher.x - b.targetX, finisher.y - b.targetY) : 999;

          if (!finisher || finisher.knockdownTimer > 0 || distFromCatch > 75) {
            b.flightType = 'rebound';
            b.shooterIdx = -1;
            b.startX = b.x;
            b.startY = b.y;
            b.startZ = b.z;
            b.targetX = hoopX + (isPlayerSide ? -60 : 60);
            b.targetY = hoopY + (Math.random() - 0.5) * 90;
            b.targetZ = 16;
            b.flightTime = 0;
            b.flightDuration = 0.5;
            this.emitEvent(room, { announcer: 'ERRANT LOB!', announcerDur: 1.0, tone: 'brick' });
          } else {
            const teamStreak = isPlayerSide ? room.playerStreak : room.cpuStreak;
            let makeProb = CONFIG.SHOT_TUNING.dunkBase + 0.08 + (finisher.dunk - 75) * 0.004;
            if (teamStreak >= CONFIG.ON_FIRE_REQ) makeProb += CONFIG.SHOT_TUNING.onFireBoost;
            else if (teamStreak >= CONFIG.HEATING_UP_REQ) makeProb += 0.08;
            makeProb = Math.max(0.35, Math.min(0.96, makeProb));

            const slamDur = 0.28;
            const rimFrontX = hoopX + (isPlayerSide ? -16 : 16);
            finisher.vx = (rimFrontX - finisher.x) / slamDur;
            finisher.vy = (hoopY - finisher.y) / slamDur;
            finisher.vz = Math.max(finisher.vz, 120);
            finisher.dunkTimer = slamDur + 0.2;

            b.flightType = 'dunk';
            b.points = 2;
            b.willMake = Math.random() < makeProb;
            b.startX = b.x;
            b.startY = b.y;
            b.startZ = b.z;
            b.targetX = hoopX;
            b.targetY = hoopY;
            b.targetZ = 108;
            b.flightTime = 0;
            b.flightDuration = slamDur;

            this.emitEvent(room, {
              announcer: 'ALLEY-OOP SLAM!',
              announcerDur: 1.35,
              tone: 'oop_slam',
              particles: { x: b.x, y: b.y - b.z * 0.5, count: 16, color: '#facc15', spread: 16, size: 5 },
            });
          }
        } else if (b.flightType === 'shot' || b.flightType === 'dunk') {
          this.resolveBasket(room);
        } else if (b.flightType === 'rebound') {
          let bestIdx = 0;
          let bestDist = 9999;
          room.players.forEach((pl, i) => {
            if (!pl.fouledOut && pl.knockdownTimer <= 0) {
              const d = Math.hypot(pl.x - b.x, pl.y - b.y);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
              }
            }
          });
          b.inFlight = false;
          b.flightType = null;
          b.owner = bestIdx;
          if (room.players[bestIdx].side === 'player') room.controlledIdxHost = bestIdx;
          else room.controlledIdxGuest = bestIdx;
          this.emitEvent(room, { tone: 'rebound' });
        }
      }
    } else if (b.owner >= 0 && room.players[b.owner] && !room.players[b.owner].fouledOut) {
      const holder = room.players[b.owner];
      const dribbleBounce = holder.z === 0 ? Math.abs(Math.sin(holder.runPhase * 1.4)) * 22 : 0;
      b.x = holder.x + holder.facing * 16;
      b.y = holder.y + 4;
      b.z = holder.z + 36 - dribbleBounce;
    }

    this.broadcastState(room);
  }
}
