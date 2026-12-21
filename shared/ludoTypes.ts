export type PlayerColor = 'RED' | 'GREEN' | 'YELLOW' | 'BLUE';

export type RoomStatus = 'LOBBY' | 'PLAYING' | 'FINISHED';

export type SeatIndex = 0 | 1 | 2 | 3;

export interface PlayerSnapshot {
  seat: SeatIndex;
  color: PlayerColor;
  name: string;
  connected: boolean;
  isBot: boolean;
  isHost: boolean;
  disconnectDeadline: number | null;
  tokens: [number, number, number, number];
  captures: number;
  finishPlace: number | null;
}

export interface RoomLogEntry {
  id: number;
  text: string;
  color: PlayerColor | 'SYSTEM';
  at: number;
}

export interface RoomState {
  roomId: string;
  status: RoomStatus;
  maxPlayers: 2 | 3 | 4;
  turnIndex: SeatIndex;
  lastDice: number | null;
  consecutiveSixes: number;
  canRoll: boolean;
  validTokens: number[];
  awaitingAutoPass: boolean;
  players: PlayerSnapshot[];
  winnerOrder: SeatIndex[];
  eventSeq: number;
  lastMove: {
    seat: SeatIndex;
    tokenIndex: number;
    from: number;
    to: number;
    capturedSeats: Array<{ seat: SeatIndex; tokenIndex: number; globalIndex: number }>;
    finished: boolean;
    extraTurnReason: 'SIX' | 'CAPTURE' | 'HOME' | null;
  } | null;
  recentLogs: RoomLogEntry[];
}

export interface RoomJoinedPayload {
  roomId: string;
  seat: SeatIndex;
  reconnectToken: string;
}

export interface DiceRolledPayload {
  seat: SeatIndex;
  value: number;
  validTokens: number[];
  forfeitedTripleSix: boolean;
}

export interface ActionErrorPayload {
  message: string;
}

export interface NetworkInfoResponse {
  port: number;
  addresses: Array<{
    interfaceName: string;
    ip: string;
    url: string;
  }>;
}

export const SEAT_COLORS: Record<SeatIndex, PlayerColor> = {
  0: 'RED',
  1: 'GREEN',
  2: 'YELLOW',
  3: 'BLUE',
};

export const COLOR_LABELS: Record<PlayerColor, string> = {
  RED: 'Red',
  GREEN: 'Green',
  YELLOW: 'Yellow',
  BLUE: 'Blue',
};

export const COLOR_SHAPES: Record<PlayerColor, 'diamond' | 'club' | 'sun' | 'wave'> = {
  RED: 'diamond',
  GREEN: 'club',
  YELLOW: 'sun',
  BLUE: 'wave',
};

export const HOME_STEP = 56;
export const MAIN_TRACK_LAST_STEP = 50;
export const MAIN_TRACK_LENGTH = 52;
