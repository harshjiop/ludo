import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { Server as SocketIOServer } from 'socket.io';
import type { NetworkInfoResponse } from './shared/ludoTypes.ts';
import { RoomManager } from './server/roomManager.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const allowedOriginsEnv = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (allowedOriginsEnv.length > 0 && allowedOriginsEnv.includes(origin)) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
    // Allow private LAN origins for same-Wi-Fi play
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
    // Allow Cloud Run / AI Studio preview hosts
    if (host.endsWith('.run.app')) return true;
  } catch {
    return false;
  }
  return allowedOriginsEnv.length === 0;
}

function getLocalNetworkAddresses(port: number): NetworkInfoResponse['addresses'] {
  const results: NetworkInfoResponse['addresses'] = [];
  const interfaces = os.networkInterfaces();
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) {
        results.push({
          interfaceName: name,
          ip: entry.address,
          url: `http://${entry.address}:${port}`,
        });
      }
    }
  }
  results.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
    return score(a.ip) - score(b.ip);
  });
  return results;
}

async function bootstrap(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/network-info', (_req, res) => {
    const payload: NetworkInfoResponse = {
      port: PORT,
      addresses: getLocalNetworkAddresses(PORT),
    };
    res.json(payload);
  });

  const httpServer = http.createServer(app);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed'));
        }
      },
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
  });

  const roomManager = new RoomManager({
    emitRoomState: (roomId, state) => {
      io.to(roomId).emit('room_state', state);
    },
    emitDiceRolled: (roomId, payload) => {
      io.to(roomId).emit('dice_rolled', payload);
    },
    emitRoomClosed: (roomId) => {
      io.to(roomId).emit('room_closed');
      io.in(roomId).socketsLeave(roomId);
    },
  });

  io.on('connection', (socket) => {
    socket.on(
      'create_room',
      (payload: {
        playerName?: string;
        maxPlayers?: number;
        fillWithBots?: boolean;
        autoStart?: boolean;
        roomCode?: string;
        preferredSeat?: number;
      }) => {
        const result = roomManager.createRoom(
          socket.id,
          payload?.playerName,
          payload?.maxPlayers,
          Boolean(payload?.fillWithBots),
          Boolean(payload?.autoStart),
          payload?.roomCode,
          payload?.preferredSeat
        );
        if (!result.ok) {
          socket.emit('action_error', { message: result.error });
          return;
        }
        socket.join(result.data.roomId);
        socket.emit('room_joined', {
          roomId: result.data.roomId,
          seat: result.data.seat,
          reconnectToken: result.data.reconnectToken,
        });
        socket.emit('room_state', result.data.state);
      }
    );

    socket.on(
      'join_room',
      (payload: {
        roomId?: string;
        playerName?: string;
        reconnectToken?: string;
      }) => {
        const result = roomManager.joinRoom(
          socket.id,
          payload?.roomId,
          payload?.playerName,
          payload?.reconnectToken
        );
        if (!result.ok) {
          socket.emit('action_error', { message: result.error });
          return;
        }
        socket.join(result.data.roomId);
        socket.emit('room_joined', {
          roomId: result.data.roomId,
          seat: result.data.seat,
          reconnectToken: result.data.reconnectToken,
        });
        socket.emit('room_state', result.data.state);
      }
    );

    socket.on('add_bot', (payload: { roomId?: string }) => {
      const result = roomManager.addBot(socket.id, payload?.roomId);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('choose_seat', (payload: { roomId?: string; seat?: number }) => {
      const result = roomManager.chooseSeat(socket.id, payload?.roomId, payload?.seat);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('remove_bot', (payload: { roomId?: string; seat?: number }) => {
      const result = roomManager.removeBot(socket.id, payload?.roomId, payload?.seat);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('fill_disconnected_bot', (payload: { roomId?: string; seat?: number }) => {
      const result = roomManager.fillDisconnectedWithBot(socket.id, payload?.roomId, payload?.seat);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('start_game', (payload: { roomId?: string }) => {
      const result = roomManager.startGame(socket.id, payload?.roomId);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('reset_game', (payload: { roomId?: string }) => {
      const result = roomManager.resetGame(socket.id, payload?.roomId);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('roll_dice', (payload: { roomId?: string }) => {
      const result = roomManager.rollDice(socket.id, payload?.roomId);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('move_token', (payload: { roomId?: string; tokenIndex?: number }) => {
      const result = roomManager.moveToken(socket.id, payload?.roomId, payload?.tokenIndex);
      if (!result.ok) socket.emit('action_error', { message: result.error });
    });

    socket.on('leave_room', (payload: { roomId?: string }) => {
      const membership = roomManager.getSocketMembership(socket.id);
      const roomId = payload?.roomId ?? membership?.roomId;
      if (roomId) {
        socket.leave(roomId);
        roomManager.leaveRoom(socket.id, roomId);
      }
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, () => {
    const addrs = getLocalNetworkAddresses(PORT);
    console.log(`Ludo Table server listening on http://localhost:${PORT}`);
    if (addrs.length > 0) {
      console.log(`LAN play: ${addrs.map((a) => a.url).join('  |  ')}`);
    }
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Ludo Table server:', err);
  process.exit(1);
});
