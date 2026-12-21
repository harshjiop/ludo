import { io, type Socket } from 'socket.io-client';
import type { SeatIndex } from '../../shared/ludoTypes.ts';

const SESSION_KEY_ROOM = 'ludo_table_room_id';
const SESSION_KEY_TOKEN = 'ludo_table_reconnect_token';
const SESSION_KEY_NAME = 'ludo_table_player_name';
const PREFERRED_ROOM_CODE_KEY = 'ludo_table_preferred_room_code';
const PREFERRED_SEAT_KEY = 'ludo_table_preferred_seat';

export function getSavedSession(): {
  roomId: string | null;
  reconnectToken: string | null;
  playerName: string;
} {
  try {
    return {
      roomId: sessionStorage.getItem(SESSION_KEY_ROOM),
      reconnectToken: sessionStorage.getItem(SESSION_KEY_TOKEN),
      playerName: localStorage.getItem(SESSION_KEY_NAME) ?? sessionStorage.getItem(SESSION_KEY_NAME) ?? '',
    };
  } catch {
    return { roomId: null, reconnectToken: null, playerName: '' };
  }
}

export function saveRoomSession(roomId: string, reconnectToken: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY_ROOM, roomId);
    sessionStorage.setItem(SESSION_KEY_TOKEN, reconnectToken);
  } catch {
    // ignore storage errors in private browsing
  }
}

export function clearRoomSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY_ROOM);
    sessionStorage.removeItem(SESSION_KEY_TOKEN);
  } catch {
    // ignore
  }
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(SESSION_KEY_NAME, name);
  } catch {
    // ignore
  }
}

export function getPreferredRoomCode(): string | null {
  try {
    const value = localStorage.getItem(PREFERRED_ROOM_CODE_KEY)?.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return value && value.length === 6 ? value : null;
  } catch {
    return null;
  }
}

export function savePreferredRoomCode(code: string): void {
  try {
    localStorage.setItem(PREFERRED_ROOM_CODE_KEY, code);
  } catch {
    // ignore storage errors in private browsing
  }
}

export function getPreferredSeat(): SeatIndex | null {
  try {
    const seat = Number(localStorage.getItem(PREFERRED_SEAT_KEY));
    return Number.isInteger(seat) && seat >= 0 && seat <= 3 ? seat as SeatIndex : null;
  } catch {
    return null;
  }
}

export function savePreferredSeat(seat: SeatIndex): void {
  try {
    localStorage.setItem(PREFERRED_SEAT_KEY, String(seat));
  } catch {
    // ignore storage errors in private browsing
  }
}

export function createLudoSocket(): Socket {
  const configuredUrl = import.meta.env.VITE_SOCKET_URL as string | undefined;
  const endpoint = configuredUrl && configuredUrl.trim().length > 0 ? configuredUrl.trim() : undefined;

  return io(endpoint, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
  });
}
