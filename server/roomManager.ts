import crypto from 'node:crypto';
import type {
  DiceRolledPayload,
  PlayerSnapshot,
  RoomLogEntry,
  RoomState,
  RoomStatus,
  SeatIndex,
} from '../shared/ludoTypes.ts';
import { COLOR_LABELS, SEAT_COLORS } from '../shared/ludoTypes.ts';
import { getSeatOrderForMaxPlayers } from '../shared/boardMap.ts';
import {
  getNextActiveTurnSeat,
  getValidTokensForRoll,
  rollServerDie,
  simulateMove,
} from './gameEngine.ts';
import { chooseBotToken } from './botPlayer.ts';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 200;
const DISCONNECT_BOT_TIMEOUT_MS = 30_000;
const AUTO_PASS_DELAY_MS = 1_100;
const BOT_ROLL_DELAY_MS = 720;
const BOT_MOVE_DELAY_MS = 680;
const TURN_ROLL_DELAY_MS = 1_000;
const EMPTY_ROOM_TTL_MS = 10 * 60_000;
const MAX_LOGS = 20;

const BOT_NAMES = ['Rowan (Bot)', 'Clara (Bot)', 'Niko (Bot)', 'Sora (Bot)'];

interface InternalPlayer extends PlayerSnapshot {
  socketId: string | null;
  reconnectToken: string | null;
}

interface InternalRoom {
  roomId: string;
  status: RoomStatus;
  maxPlayers: 2 | 3 | 4;
  turnIndex: SeatIndex;
  lastDice: number | null;
  consecutiveSixes: number;
  canRoll: boolean;
  validTokens: number[];
  awaitingAutoPass: boolean;
  players: InternalPlayer[];
  winnerOrder: SeatIndex[];
  eventSeq: number;
  logSeq: number;
  lastMove: RoomState['lastMove'];
  recentLogs: RoomLogEntry[];
  hostSeat: SeatIndex;
  lastActivityAt: number;
  autoPassTimer: NodeJS.Timeout | null;
  turnTimer: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  disconnectTimers: Map<SeatIndex, NodeJS.Timeout>;
}

export interface RoomBroadcaster {
  emitRoomState: (roomId: string, state: RoomState) => void;
  emitDiceRolled: (roomId: string, payload: DiceRolledPayload) => void;
}

export type ManagerResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Player';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 20);
  return cleaned.length > 0 ? cleaned : 'Player';
}

export function normalizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function normalizeMaxPlayers(raw: unknown): 2 | 3 | 4 {
  if (raw === 2 || raw === 3 || raw === 4) return raw;
  return 4;
}

function createReconnectToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

function generateRoomCode(existing: Map<string, InternalRoom>): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) {
      return code;
    }
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly socketToRoom = new Map<string, { roomId: string; seat: SeatIndex }>();
  private readonly broadcaster: RoomBroadcaster;
  private readonly cleanupInterval: NodeJS.Timeout;

  constructor(broadcaster: RoomBroadcaster) {
    this.broadcaster = broadcaster;
    this.cleanupInterval = setInterval(() => this.pruneStaleRooms(), 60_000);
    this.cleanupInterval.unref?.();
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
    this.socketToRoom.clear();
  }

  private clearRoomTimers(room: InternalRoom): void {
    if (room.autoPassTimer) {
      clearTimeout(room.autoPassTimer);
      room.autoPassTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    for (const timer of room.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    room.disconnectTimers.clear();
  }

  private pruneStaleRooms(): void {
    const now = Date.now();
    for (const [roomId, room] of this.rooms.entries()) {
      const anyConnectedHuman = room.players.some((p) => !p.isBot && p.connected);
      if (!anyConnectedHuman && now - room.lastActivityAt > EMPTY_ROOM_TTL_MS) {
        this.clearRoomTimers(room);
        this.rooms.delete(roomId);
      }
    }
  }

  private toPublicState(room: InternalRoom): RoomState {
    const players: PlayerSnapshot[] = [...room.players]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        seat: p.seat,
        color: p.color,
        name: p.name,
        connected: p.connected,
        isBot: p.isBot,
        isHost: p.seat === room.hostSeat,
        disconnectDeadline: p.disconnectDeadline,
        tokens: [p.tokens[0], p.tokens[1], p.tokens[2], p.tokens[3]],
        captures: p.captures,
        finishPlace: p.finishPlace,
      }));

    return {
      roomId: room.roomId,
      status: room.status,
      maxPlayers: room.maxPlayers,
      turnIndex: room.turnIndex,
      lastDice: room.lastDice,
      consecutiveSixes: room.consecutiveSixes,
      canRoll: room.canRoll,
      validTokens: [...room.validTokens],
      awaitingAutoPass: room.awaitingAutoPass,
      players,
      winnerOrder: [...room.winnerOrder],
      eventSeq: room.eventSeq,
      lastMove: room.lastMove,
      recentLogs: [...room.recentLogs],
    };
  }

  private pushLog(room: InternalRoom, text: string, color: RoomLogEntry['color']): void {
    room.logSeq += 1;
    room.recentLogs.push({
      id: room.logSeq,
      text,
      color,
      at: Date.now(),
    });
    if (room.recentLogs.length > MAX_LOGS) {
      room.recentLogs.splice(0, room.recentLogs.length - MAX_LOGS);
    }
  }

  private broadcast(room: InternalRoom): void {
    room.eventSeq += 1;
    room.lastActivityAt = Date.now();
    this.broadcaster.emitRoomState(room.roomId, this.toPublicState(room));
  }

  private detachSocket(socketId: string): void {
    const prev = this.socketToRoom.get(socketId);
    if (!prev) return;
    this.socketToRoom.delete(socketId);
    const room = this.rooms.get(prev.roomId);
    if (!room) return;
    const player = room.players.find((p) => p.seat === prev.seat);
    if (player && player.socketId === socketId) {
      player.socketId = null;
      player.connected = false;
    }
  }

  private nextOpenSeat(room: InternalRoom): SeatIndex | null {
    const seatOrder = getSeatOrderForMaxPlayers(room.maxPlayers);
    for (const seat of seatOrder) {
      if (!room.players.some((p) => p.seat === seat)) {
        return seat;
      }
    }
    return null;
  }

  private createPlayerRecord(
    seat: SeatIndex,
    name: string,
    socketId: string | null,
    isBot: boolean,
    isHost: boolean
  ): InternalPlayer {
    return {
      seat,
      color: SEAT_COLORS[seat],
      name,
      socketId,
      reconnectToken: isBot ? null : createReconnectToken(),
      connected: true,
      isBot,
      isHost,
      disconnectDeadline: null,
      tokens: [-1, -1, -1, -1],
      captures: 0,
      finishPlace: null,
    };
  }

  private fillRemainingSeatsWithBots(room: InternalRoom): void {
    let openSeat = this.nextOpenSeat(room);
    while (openSeat !== null) {
      const botName = BOT_NAMES[openSeat] ?? `Bot ${openSeat + 1}`;
      room.players.push(this.createPlayerRecord(openSeat, botName, null, true, false));
      openSeat = this.nextOpenSeat(room);
    }
  }

  private ensureHostValid(room: InternalRoom): void {
    const currentHost = room.players.find((p) => p.seat === room.hostSeat);
    if (currentHost && !currentHost.isBot && currentHost.connected) {
      return;
    }
    const nextHuman = room.players
      .filter((p) => !p.isBot && p.connected)
      .sort((a, b) => a.seat - b.seat)[0];
    if (nextHuman) {
      room.hostSeat = nextHuman.seat;
      for (const p of room.players) {
        p.isHost = p.seat === room.hostSeat;
      }
    }
  }

  public getSocketMembership(socketId: string): { roomId: string; seat: SeatIndex } | null {
    return this.socketToRoom.get(socketId) ?? null;
  }

  public getPublicRoomState(roomId: string): RoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    return this.toPublicState(room);
  }

  public createRoom(
    socketId: string,
    rawName: unknown,
    rawMaxPlayers: unknown,
    fillWithBots = false,
    autoStart = false,
    rawRequestedRoomId?: unknown,
    rawPreferredSeat?: unknown
  ): ManagerResult<{ roomId: string; seat: SeatIndex; reconnectToken: string; state: RoomState }> {
    if (this.rooms.size >= MAX_ROOMS) {
      this.pruneStaleRooms();
      if (this.rooms.size >= MAX_ROOMS) {
        return { ok: false, error: 'Server is at capacity. Please try again shortly.' };
      }
    }

    const requestedRoomId = typeof rawRequestedRoomId === 'string' ? normalizeRoomId(rawRequestedRoomId) : '';
    if (rawRequestedRoomId && requestedRoomId.length !== 6) {
      return { ok: false, error: 'Your saved group code is invalid. Please choose a new code.' };
    }
    if (requestedRoomId && this.rooms.has(requestedRoomId)) {
      return { ok: false, error: 'That group code is already being used. Join that game or choose a new code.' };
    }
    const roomId = requestedRoomId || generateRoomCode(this.rooms);
    const maxPlayers = normalizeMaxPlayers(rawMaxPlayers);
    const availableSeats = getSeatOrderForMaxPlayers(maxPlayers);
    const requestedSeat = Number(rawPreferredSeat) as SeatIndex;
    const hostSeat = availableSeats.includes(requestedSeat) ? requestedSeat : availableSeats[0];
    const playerName = sanitizePlayerName(rawName);

    this.detachSocket(socketId);

    const hostPlayer = this.createPlayerRecord(hostSeat, playerName, socketId, false, true);

    const room: InternalRoom = {
      roomId,
      status: 'LOBBY',
      maxPlayers,
      turnIndex: hostSeat,
      lastDice: null,
      consecutiveSixes: 0,
      canRoll: true,
      validTokens: [],
      awaitingAutoPass: false,
      players: [hostPlayer],
      winnerOrder: [],
      eventSeq: 0,
      logSeq: 0,
      lastMove: null,
      recentLogs: [],
      hostSeat,
      lastActivityAt: Date.now(),
      autoPassTimer: null,
      turnTimer: null,
      botTimer: null,
      disconnectTimers: new Map(),
    };

    this.pushLog(room, `${playerName} created room ${roomId}.`, 'SYSTEM');

    if (fillWithBots) {
      this.fillRemainingSeatsWithBots(room);
      this.pushLog(room, 'Empty seats filled with bots.', 'SYSTEM');
    }

    this.rooms.set(roomId, room);
    this.socketToRoom.set(socketId, { roomId, seat: hostSeat });

    if (autoStart && room.players.length >= 2) {
      room.status = 'PLAYING';
      room.turnIndex = room.players.sort((a, b) => a.seat - b.seat)[0].seat;
      room.canRoll = true;
      room.lastDice = null;
      room.validTokens = [];
      this.pushLog(room, `Match started. ${COLOR_LABELS[SEAT_COLORS[room.turnIndex]]} rolls first.`, SEAT_COLORS[room.turnIndex]);
    }

    this.broadcast(room);

    if (room.status === 'PLAYING') {
      this.scheduleBotTurnIfNeeded(room);
    }

    return {
      ok: true,
      data: {
        roomId,
        seat: hostSeat,
        reconnectToken: hostPlayer.reconnectToken ?? '',
        state: this.toPublicState(room),
      },
    };
  }

  public joinRoom(
    socketId: string,
    rawRoomId: unknown,
    rawName: unknown,
    rawReconnectToken: unknown
  ): ManagerResult<{ roomId: string; seat: SeatIndex; reconnectToken: string; reconnected: boolean; state: RoomState }> {
    const roomId = normalizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room) {
      return { ok: false, error: `Room "${roomId || rawRoomId}" was not found.` };
    }

    const token = typeof rawReconnectToken === 'string' && rawReconnectToken.length > 0 ? rawReconnectToken : null;

    // 1. Attempt seat reclaim with reconnectToken (constant-time comparison)
    if (token) {
      const tokenBuf = Buffer.from(token);
      const matched = room.players.find((p) => {
        if (!p.reconnectToken) return false;
        const storedBuf = Buffer.from(p.reconnectToken);
        if (storedBuf.length !== tokenBuf.length) return false;
        return crypto.timingSafeEqual(storedBuf, tokenBuf);
      });

      if (matched) {
        this.detachSocket(socketId);
        const timer = room.disconnectTimers.get(matched.seat);
        if (timer) {
          clearTimeout(timer);
          room.disconnectTimers.delete(matched.seat);
        }
        matched.socketId = socketId;
        matched.connected = true;
        matched.isBot = false;
        matched.disconnectDeadline = null;
        this.socketToRoom.set(socketId, { roomId, seat: matched.seat });
        this.ensureHostValid(room);
        this.pushLog(room, `${matched.name} reconnected.`, matched.color);
        this.broadcast(room);
        return {
          ok: true,
          data: {
            roomId,
            seat: matched.seat,
            reconnectToken: matched.reconnectToken ?? '',
            reconnected: true,
            state: this.toPublicState(room),
          },
        };
      }
    }

    // 2. Otherwise join a new seat in lobby
    if (room.status !== 'LOBBY') {
      return { ok: false, error: 'This match is already in progress.' };
    }

    const openSeat = this.nextOpenSeat(room);
    if (openSeat === null) {
      return { ok: false, error: 'This room is full.' };
    }

    this.detachSocket(socketId);
    const playerName = sanitizePlayerName(rawName);
    const newPlayer = this.createPlayerRecord(openSeat, playerName, socketId, false, false);
    room.players.push(newPlayer);
    this.socketToRoom.set(socketId, { roomId, seat: openSeat });

    this.pushLog(room, `${playerName} joined as ${COLOR_LABELS[newPlayer.color]}.`, newPlayer.color);
    this.broadcast(room);

    return {
      ok: true,
      data: {
        roomId,
        seat: openSeat,
        reconnectToken: newPlayer.reconnectToken ?? '',
        reconnected: false,
        state: this.toPublicState(room),
      },
    };
  }

  public addBot(socketId: string, rawRoomId: unknown): ManagerResult<undefined> {
    const room = this.requireHostRoom(socketId, rawRoomId);
    if (!room.ok) return room;
    if (room.data.status !== 'LOBBY') {
      return { ok: false, error: 'Cannot add bots after the game starts.' };
    }
    const openSeat = this.nextOpenSeat(room.data);
    if (openSeat === null) {
      return { ok: false, error: 'All seats are occupied.' };
    }
    const botName = BOT_NAMES[openSeat] ?? `Bot ${openSeat + 1}`;
    room.data.players.push(this.createPlayerRecord(openSeat, botName, null, true, false));
    this.pushLog(room.data, `${botName} took the ${COLOR_LABELS[SEAT_COLORS[openSeat]]} seat.`, SEAT_COLORS[openSeat]);
    this.broadcast(room.data);
    return { ok: true, data: undefined };
  }

  public chooseSeat(socketId: string, rawRoomId: unknown, rawSeat: unknown): ManagerResult<undefined> {
    const roomId = normalizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room || room.status !== 'LOBBY') {
      return { ok: false, error: 'Choose a color before the game starts.' };
    }
    const membership = this.socketToRoom.get(socketId);
    if (!membership || membership.roomId !== roomId) {
      return { ok: false, error: 'You are not in this room.' };
    }
    const seat = Number(rawSeat) as SeatIndex;
    if (!getSeatOrderForMaxPlayers(room.maxPlayers).includes(seat)) {
      return { ok: false, error: 'That color is not available for this game.' };
    }
    const player = room.players.find((candidate) => candidate.seat === membership.seat);
    if (!player) return { ok: false, error: 'Your player seat was not found.' };
    if (seat !== player.seat && room.players.some((candidate) => candidate.seat === seat)) {
      return { ok: false, error: 'That color has already been chosen.' };
    }
    if (seat === player.seat) return { ok: true, data: undefined };

    const oldSeat = player.seat;
    player.seat = seat;
    player.color = SEAT_COLORS[seat];
    if (room.hostSeat === oldSeat) room.hostSeat = seat;
    this.socketToRoom.set(socketId, { roomId, seat });
    this.pushLog(room, `${player.name} chose ${COLOR_LABELS[player.color]}.`, player.color);
    this.broadcast(room);
    return { ok: true, data: undefined };
  }

  public removeBot(socketId: string, rawRoomId: unknown, rawSeat: unknown): ManagerResult<undefined> {
    const room = this.requireHostRoom(socketId, rawRoomId);
    if (!room.ok) return room;
    if (room.data.status !== 'LOBBY') {
      return { ok: false, error: 'Cannot remove players after the game starts.' };
    }
    const seat = Number(rawSeat);
    const idx = room.data.players.findIndex((p) => p.seat === seat && p.isBot);
    if (idx === -1) {
      return { ok: false, error: 'Bot seat not found.' };
    }
    const [removed] = room.data.players.splice(idx, 1);
    this.pushLog(room.data, `${removed.name} left the lobby.`, 'SYSTEM');
    this.broadcast(room.data);
    return { ok: true, data: undefined };
  }

  public fillDisconnectedWithBot(socketId: string, rawRoomId: unknown, rawSeat: unknown): ManagerResult<undefined> {
    const roomRes = this.requireHostRoom(socketId, rawRoomId);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;
    if (room.status !== 'PLAYING') {
      return { ok: false, error: 'Available only during an active match.' };
    }
    const seat = Number(rawSeat) as SeatIndex;
    const target = room.players.find((p) => p.seat === seat && !p.connected && !p.isBot);
    if (!target) {
      return { ok: false, error: 'Player is not disconnected.' };
    }
    const timer = room.disconnectTimers.get(seat);
    if (timer) {
      clearTimeout(timer);
      room.disconnectTimers.delete(seat);
    }
    target.isBot = true;
    target.disconnectDeadline = null;
    this.pushLog(room, `A bot took over ${target.name}'s seat.`, target.color);
    this.broadcast(room);
    this.scheduleBotTurnIfNeeded(room);
    return { ok: true, data: undefined };
  }

  public startGame(socketId: string, rawRoomId: unknown): ManagerResult<undefined> {
    const roomRes = this.requireHostRoom(socketId, rawRoomId);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;
    if (room.status !== 'LOBBY') {
      return { ok: false, error: 'Game has already started.' };
    }
    if (room.players.length < 2) {
      return { ok: false, error: 'Add at least 2 players (or a bot) to start.' };
    }

    room.players.sort((a, b) => a.seat - b.seat);
    room.status = 'PLAYING';
    room.turnIndex = room.players[0].seat;
    room.lastDice = null;
    room.consecutiveSixes = 0;
    room.canRoll = true;
    room.validTokens = [];
    room.awaitingAutoPass = false;
    room.winnerOrder = [];
    room.lastMove = null;
    for (const p of room.players) {
      p.tokens = [-1, -1, -1, -1];
      p.captures = 0;
      p.finishPlace = null;
    }

    this.pushLog(room, `Match started. ${room.players[0].name} rolls first.`, room.players[0].color);
    this.broadcast(room);
    this.scheduleBotTurnIfNeeded(room);
    return { ok: true, data: undefined };
  }

  public resetGame(socketId: string, rawRoomId: unknown): ManagerResult<undefined> {
    const roomRes = this.requireHostRoom(socketId, rawRoomId);
    if (!roomRes.ok) return roomRes;
    const room = roomRes.data;

    if (room.autoPassTimer) {
      clearTimeout(room.autoPassTimer);
      room.autoPassTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }

    room.players.sort((a, b) => a.seat - b.seat);
    for (const p of room.players) {
      p.tokens = [-1, -1, -1, -1];
      p.captures = 0;
      p.finishPlace = null;
    }
    room.status = 'PLAYING';
    room.turnIndex = room.players[0].seat;
    room.lastDice = null;
    room.consecutiveSixes = 0;
    room.canRoll = true;
    room.validTokens = [];
    room.awaitingAutoPass = false;
    room.winnerOrder = [];
    room.lastMove = null;

    this.pushLog(room, `New match started! ${room.players[0].name} rolls first.`, room.players[0].color);
    this.broadcast(room);
    this.scheduleBotTurnIfNeeded(room);
    return { ok: true, data: undefined };
  }

  public rollDice(socketId: string, rawRoomId: unknown): ManagerResult<undefined> {
    const roomId = normalizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room || room.status !== 'PLAYING') {
      return { ok: false, error: 'Match is not active.' };
    }
    const actor = room.players.find((p) => p.seat === room.turnIndex);
    if (!actor || actor.isBot || actor.socketId !== socketId) {
      return { ok: false, error: 'It is not your turn to roll.' };
    }
    if (!room.canRoll || room.awaitingAutoPass) {
      return { ok: false, error: 'Move a highlighted token first.' };
    }

    this.executeRoll(room, actor);
    return { ok: true, data: undefined };
  }

  public moveToken(socketId: string, rawRoomId: unknown, rawTokenIndex: unknown): ManagerResult<undefined> {
    const roomId = normalizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room || room.status !== 'PLAYING') {
      return { ok: false, error: 'Match is not active.' };
    }
    const actor = room.players.find((p) => p.seat === room.turnIndex);
    if (!actor || actor.isBot || actor.socketId !== socketId) {
      return { ok: false, error: 'It is not your turn.' };
    }
    const tokenIndex = Number(rawTokenIndex);
    if (!Number.isInteger(tokenIndex) || tokenIndex < 0 || tokenIndex > 3) {
      return { ok: false, error: 'Invalid token selection.' };
    }
    if (room.canRoll || room.awaitingAutoPass || room.lastDice === null) {
      return { ok: false, error: 'Roll the die first.' };
    }
    if (!room.validTokens.includes(tokenIndex)) {
      return { ok: false, error: 'That token cannot move with the current roll.' };
    }

    this.executeMove(room, actor, tokenIndex);
    return { ok: true, data: undefined };
  }

  public leaveRoom(socketId: string, rawRoomId: unknown): void {
    const roomId = normalizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room) {
      this.socketToRoom.delete(socketId);
      return;
    }

    const membership = this.socketToRoom.get(socketId);
    this.socketToRoom.delete(socketId);
    if (!membership || membership.roomId !== roomId) return;

    const idx = room.players.findIndex((p) => p.seat === membership.seat);
    if (idx === -1) return;
    const player = room.players[idx];
    if (player.socketId !== socketId) return;

    const timer = room.disconnectTimers.get(player.seat);
    if (timer) {
      clearTimeout(timer);
      room.disconnectTimers.delete(player.seat);
    }

    if (room.status === 'LOBBY') {
      room.players.splice(idx, 1);
      this.pushLog(room, `${player.name} left the room.`, 'SYSTEM');
      this.ensureHostValid(room);
      if (room.players.every((p) => p.isBot)) {
        this.clearRoomTimers(room);
        this.rooms.delete(roomId);
        return;
      }
      this.broadcast(room);
      return;
    }

    // In a head-to-head match, let the remaining player choose whether to keep
    // playing with a bot or leave. The seat and all token progress stay intact.
    if (room.status === 'PLAYING' && room.players.length === 2) {
      player.socketId = null;
      player.connected = false;
      player.isBot = false;
      player.disconnectDeadline = null;
      this.ensureHostValid(room);
      this.pushLog(room, `${player.name} left the game.`, player.color);
      this.broadcast(room);
      return;
    }

    // In larger matches, a bot keeps the departed player's seat and progress.
    player.socketId = null;
    player.connected = false;
    player.isBot = true;
    player.disconnectDeadline = null;
    this.ensureHostValid(room);
    this.pushLog(room, `${player.name} left. Bot took over.`, player.color);

    const anyHumanLeft = room.players.some((p) => !p.isBot && p.connected);
    if (!anyHumanLeft) {
      this.clearRoomTimers(room);
      room.lastActivityAt = Date.now();
      return;
    }

    this.broadcast(room);
    this.scheduleBotTurnIfNeeded(room);
  }

  public handleDisconnect(socketId: string): void {
    const membership = this.socketToRoom.get(socketId);
    if (!membership) return;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(membership.roomId);
    if (!room) return;
    const player = room.players.find((p) => p.seat === membership.seat);
    if (!player || player.socketId !== socketId) return;

    player.socketId = null;
    player.connected = false;
    player.disconnectDeadline = Date.now() + DISCONNECT_BOT_TIMEOUT_MS;
    this.pushLog(room, `${player.name} disconnected. Holding seat for 30s.`, player.color);
    this.broadcast(room);

    const existingTimer = room.disconnectTimers.get(player.seat);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      room.disconnectTimers.delete(player.seat);
      if (player.connected || player.isBot) return;
      player.disconnectDeadline = null;
      if (room.status === 'PLAYING') {
        player.isBot = true;
        this.ensureHostValid(room);
        this.pushLog(room, `${player.name} timed out. Bot took over.`, player.color);
        this.broadcast(room);
        this.scheduleBotTurnIfNeeded(room);
      } else {
        this.ensureHostValid(room);
        this.broadcast(room);
      }
    }, DISCONNECT_BOT_TIMEOUT_MS);

    room.disconnectTimers.set(player.seat, timer);
  }

  private requireHostRoom(socketId: string, rawRoomId: unknown): ManagerResult<InternalRoom> {
    const roomId = normalizeRoomId(rawRoomId);
    const room = this.rooms.get(roomId);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    const host = room.players.find((p) => p.seat === room.hostSeat);
    if (!host || host.socketId !== socketId) {
      return { ok: false, error: 'Only the host can do that.' };
    }
    return { ok: true, data: room };
  }

  private executeRoll(room: InternalRoom, actor: InternalPlayer): void {
    const value = rollServerDie();
    room.lastDice = value;
    room.canRoll = false;
    room.lastMove = null;

    if (value === 6) {
      room.consecutiveSixes += 1;
    } else {
      room.consecutiveSixes = 0;
    }

    // Three consecutive 6s forfeit the turn immediately
    if (room.consecutiveSixes >= 3) {
      room.validTokens = [];
      room.awaitingAutoPass = true;
      room.consecutiveSixes = 0;
      this.pushLog(room, `${actor.name} rolled three 6s — turn forfeited!`, actor.color);
      this.broadcaster.emitDiceRolled(room.roomId, {
        seat: actor.seat,
        value,
        validTokens: [],
        forfeitedTripleSix: true,
      });
      this.broadcast(room);
      this.scheduleAutoPass(room);
      return;
    }

    const validTokens = getValidTokensForRoll(actor.tokens, value);
    room.validTokens = validTokens;

    this.broadcaster.emitDiceRolled(room.roomId, {
      seat: actor.seat,
      value,
      validTokens,
      forfeitedTripleSix: false,
    });

    if (validTokens.length === 0) {
      room.awaitingAutoPass = true;
      this.pushLog(room, `${actor.name} rolled a ${value} — no valid moves.`, actor.color);
      this.broadcast(room);
      this.scheduleAutoPass(room);
      return;
    }

    this.pushLog(room, `${actor.name} rolled a ${value}.`, actor.color);
    this.broadcast(room);

    if (actor.isBot) {
      this.scheduleBotMove(room, actor, value, validTokens);
    }
  }

  private executeMove(room: InternalRoom, actor: InternalPlayer, tokenIndex: number): void {
    const dice = room.lastDice;
    if (dice === null) return;

    const outcome = simulateMove(room.players, actor.seat, tokenIndex, dice);
    if (!outcome) return;

    room.validTokens = [];
    room.lastMove = {
      seat: actor.seat,
      tokenIndex,
      from: outcome.from,
      to: outcome.to,
      capturedSeats: outcome.captured,
      finished: outcome.finished,
      extraTurnReason: outcome.extraTurnReason,
    };

    if (outcome.captured.length > 0) {
      const capNames = outcome.captured
        .map((c) => room.players.find((p) => p.seat === c.seat)?.name ?? 'opponent')
        .join(', ');
      this.pushLog(room, `${actor.name} captured ${capNames}! Bonus roll.`, actor.color);
    } else if (outcome.finished) {
      this.pushLog(room, `${actor.name} brought a token home!`, actor.color);
    } else if (outcome.from === -1) {
      this.pushLog(room, `${actor.name} entered the board.`, actor.color);
    }

    if (outcome.playerWon && actor.finishPlace === null) {
      const place = room.winnerOrder.length + 1;
      actor.finishPlace = place;
      room.winnerOrder.push(actor.seat);
      const ordinal = place === 1 ? '1st' : place === 2 ? '2nd' : place === 3 ? '3rd' : `${place}th`;
      this.pushLog(room, `${actor.name} finished ${ordinal}!`, actor.color);

      const remaining = room.players.filter((p) => p.finishPlace === null);
      if (remaining.length <= 1) {
        if (remaining.length === 1) {
          remaining[0].finishPlace = room.winnerOrder.length + 1;
          room.winnerOrder.push(remaining[0].seat);
        }
        room.status = 'FINISHED';
        room.canRoll = false;
        room.awaitingAutoPass = false;
        this.broadcast(room);
        return;
      }
    }

    if (outcome.extraTurnReason !== null) {
      if (outcome.extraTurnReason !== 'SIX') {
        room.consecutiveSixes = 0;
      }
      room.canRoll = false;
      room.awaitingAutoPass = false;
    } else {
      room.consecutiveSixes = 0;
      room.turnIndex = getNextActiveTurnSeat(room.players, actor.seat);
      room.canRoll = false;
      room.awaitingAutoPass = false;
    }

    this.broadcast(room);
    this.scheduleTurnRoll(room);
  }

  private scheduleTurnRoll(room: InternalRoom): void {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    const expectedSeat = room.turnIndex;
    room.turnTimer = setTimeout(() => {
      room.turnTimer = null;
      if (room.status !== 'PLAYING' || room.turnIndex !== expectedSeat || room.awaitingAutoPass) {
        return;
      }
      room.canRoll = true;
      this.broadcast(room);
      this.scheduleBotTurnIfNeeded(room);
    }, TURN_ROLL_DELAY_MS);
  }

  private scheduleAutoPass(room: InternalRoom): void {
    if (room.autoPassTimer) {
      clearTimeout(room.autoPassTimer);
    }
    room.autoPassTimer = setTimeout(() => {
      room.autoPassTimer = null;
      if (room.status !== 'PLAYING') return;
      room.awaitingAutoPass = false;
      room.consecutiveSixes = 0;
      room.validTokens = [];
      room.turnIndex = getNextActiveTurnSeat(room.players, room.turnIndex);
      room.canRoll = true;
      this.broadcast(room);
      this.scheduleBotTurnIfNeeded(room);
    }, AUTO_PASS_DELAY_MS);
  }

  private scheduleBotTurnIfNeeded(room: InternalRoom): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.status !== 'PLAYING' || room.awaitingAutoPass) return;

    const current = room.players.find((p) => p.seat === room.turnIndex);
    if (!current || !current.isBot) return;

    if (!room.canRoll) {
      if (room.lastDice !== null && room.validTokens.length > 0) {
        this.scheduleBotMove(room, current, room.lastDice, [...room.validTokens]);
      }
      return;
    }

    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (room.status !== 'PLAYING' || room.turnIndex !== current.seat || !current.isBot || !room.canRoll) {
        return;
      }
      this.executeRoll(room, current);
    }, BOT_ROLL_DELAY_MS);
  }

  private scheduleBotMove(
    room: InternalRoom,
    actor: InternalPlayer,
    dice: number,
    validTokens: number[]
  ): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
    }
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (room.status !== 'PLAYING' || room.turnIndex !== actor.seat || !actor.isBot) {
        return;
      }
      const chosen = chooseBotToken(room.players, actor.seat, dice, validTokens);
      this.executeMove(room, actor, chosen);
    }, BOT_MOVE_DELAY_MS);
  }
}
