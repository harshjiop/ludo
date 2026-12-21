import { io, type Socket } from 'socket.io-client';

const SESSION_KEY_ROOM = 'ludo_table_room_id';
const SESSION_KEY_TOKEN = 'ludo_table_reconnect_token';
const SESSION_KEY_NAME = 'ludo_table_player_name';

export function getSavedSession(): {
  roomId: string | null;
  reconnectToken: string | null;
  playerName: string;
} {
  try {
    return {
      roomId: sessionStorage.getItem(SESSION_KEY_ROOM),
      reconnectToken: sessionStorage.getItem(SESSION_KEY_TOKEN),
      playerName: sessionStorage.getItem(SESSION_KEY_NAME) ?? '',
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
    sessionStorage.setItem(SESSION_KEY_NAME, name);
  } catch {
    // ignore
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
