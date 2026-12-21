import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Socket } from 'socket.io-client';
import {
  Bot,
  Check,
  Copy,
  Crown,
  LogOut,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type {
  ActionErrorPayload,
  DiceRolledPayload,
  RoomJoinedPayload,
  RoomState,
  SeatIndex,
} from '../shared/ludoTypes.ts';
import { COLOR_LABELS, SEAT_COLORS } from '../shared/ludoTypes.ts';
import { getSeatOrderForMaxPlayers } from '../shared/boardMap.ts';
import {
  clearRoomSession,
  createLudoSocket,
  getSavedSession,
  savePlayerName,
  saveRoomSession,
} from './lib/socket.ts';
import { soundEngine } from './lib/sound.ts';
import { PLAYER_PALETTES } from './lib/theme.ts';
import { BrandMark, ShapeGlyph } from './components/BrandMark.tsx';
import { LudoBoard } from './components/LudoBoard.tsx';
import { PlayerDicePod } from './components/PlayerDicePod.tsx';
import { NetworkModal } from './components/NetworkModal.tsx';
import { VictoryModal } from './components/VictoryModal.tsx';

function getInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room') ?? '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function useSquareBoardSize(activeKey: string): [RefObject<HTMLDivElement | null>, number] {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [sizePx, setSizePx] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const next = Math.floor(Math.min(rect.width, rect.height));
      if (next > 0) {
        setSizePx((prev) => (Math.abs(prev - next) >= 1 ? next : prev));
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [activeKey]);

  return [containerRef, sizePx];
}

export default function App() {
  const socketRef = useRef<Socket | null>(null);
  const prevTurnRef = useRef<SeatIndex | null>(null);
  const prevEventSeqRef = useRef<number>(-1);
  const mySeatRef = useRef<SeatIndex | null>(null);
  const hasRoomRef = useRef(false);

  const [socketConnected, setSocketConnected] = useState(false);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [mySeat, setMySeat] = useState<SeatIndex | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [diceBySeat, setDiceBySeat] = useState<Record<SeatIndex, number | null>>({
    0: null,
    1: null,
    2: null,
    3: null,
  });
  const [rollSeqBySeat, setRollSeqBySeat] = useState<Record<SeatIndex, number>>({
    0: 0,
    1: 0,
    2: 0,
    3: 0,
  });
  const [networkOpen, setNetworkOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Title Screen form state
  const urlRoom = getInitialRoomCodeFromUrl();
  const [modeTab, setModeTab] = useState<'create' | 'join'>(urlRoom ? 'join' : 'create');
  const [playerName, setPlayerName] = useState(() => getSavedSession().playerName || '');
  const [maxPlayers, setMaxPlayers] = useState<2 | 3 | 4>(4);
  const [joinCode, setJoinCode] = useState(urlRoom);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    mySeatRef.current = mySeat;
  }, [mySeat]);

  useEffect(() => {
    hasRoomRef.current = Boolean(roomState);
  }, [roomState]);

  // Clear transient error toast after 4s
  useEffect(() => {
    if (!errorMsg) return;
    const t = window.setTimeout(() => setErrorMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [errorMsg]);

  // Establish persistent Socket.IO connection
  useEffect(() => {
    const socket = createLudoSocket();
    socketRef.current = socket;

    const handleConnect = () => {
      setSocketConnected(true);
      // Automatic reconnect token recovery after Wi-Fi drop or refresh
      const saved = getSavedSession();
      if (saved.roomId && saved.reconnectToken) {
        socket.emit('join_room', {
          roomId: saved.roomId,
          playerName: saved.playerName || 'Player',
          reconnectToken: saved.reconnectToken,
        });
      }
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
    };

    const handleRoomJoined = (payload: RoomJoinedPayload) => {
      setIsBusy(false);
      setMySeat(payload.seat);
      mySeatRef.current = payload.seat;
      saveRoomSession(payload.roomId, payload.reconnectToken);
      setErrorMsg(null);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('room', payload.roomId);
        window.history.replaceState({}, '', url.toString());
      }
    };

    const handleRoomState = (next: RoomState) => {
      setIsBusy(false);
      setRoomState(next);

      // Reset per-seat dice display cleanly when a new match starts
      if (next.status === 'PLAYING' && next.lastDice === null && next.lastMove === null) {
        setDiceBySeat({ 0: null, 1: null, 2: null, 3: null });
        setRollSeqBySeat({ 0: 0, 1: 0, 2: 0, 3: 0 });
      }

      if (next.eventSeq !== prevEventSeqRef.current) {
        prevEventSeqRef.current = next.eventSeq;
        if (next.lastMove) {
          if (next.lastMove.capturedSeats.length > 0) {
            soundEngine.capture();
          } else if (next.lastMove.finished) {
            soundEngine.reachHome();
          } else if (next.lastMove.from === -1) {
            soundEngine.unlock();
          } else {
            soundEngine.step();
          }
        }
        if (next.status === 'FINISHED') {
          soundEngine.victory();
        } else if (
          next.status === 'PLAYING' &&
          next.canRoll &&
          next.turnIndex === mySeatRef.current &&
          prevTurnRef.current !== null &&
          prevTurnRef.current !== next.turnIndex
        ) {
          soundEngine.yourTurn();
        }
        prevTurnRef.current = next.turnIndex;
      }
    };

    const handleDiceRolled = (payload: DiceRolledPayload) => {
      setDiceBySeat((prev) => ({
        ...prev,
        [payload.seat]: payload.value,
      }));
      setRollSeqBySeat((prev) => ({
        ...prev,
        [payload.seat]: prev[payload.seat] + 1,
      }));
      soundEngine.diceRoll();
    };

    const handleActionError = (payload: ActionErrorPayload) => {
      setIsBusy(false);
      const message = payload?.message || 'Action could not be completed.';
      // Clear stale reconnect token when a saved room no longer exists
      if (message.includes('was not found')) {
        const saved = getSavedSession();
        if (saved.roomId && !hasRoomRef.current) {
          clearRoomSession();
          return;
        }
      }
      setErrorMsg(message);
      soundEngine.error();
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room_joined', handleRoomJoined);
    socket.on('room_state', handleRoomState);
    socket.on('dice_rolled', handleDiceRolled);
    socket.on('action_error', handleActionError);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room_joined', handleRoomJoined);
      socket.off('room_state', handleRoomState);
      socket.off('dice_rolled', handleDiceRolled);
      socket.off('action_error', handleActionError);
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const me = roomState?.players.find((p) => p.seat === mySeat) ?? null;
  const isHost = Boolean(me?.isHost);
  const isMyTurn = Boolean(
    roomState &&
      roomState.status === 'PLAYING' &&
      mySeat !== null &&
      roomState.turnIndex === mySeat
  );
  const canIRoll = Boolean(isMyTurn && roomState?.canRoll && !roomState?.awaitingAutoPass);
  const canISelectToken = Boolean(
    isMyTurn &&
      roomState &&
      !roomState.canRoll &&
      !roomState.awaitingAutoPass &&
      roomState.validTokens.length > 0
  );

  const handleToggleMute = useCallback(() => {
    const next = soundEngine.toggleMute();
    setMuted(next);
  }, []);

  const handleRollDice = useCallback(() => {
    if (!roomState || !canIRoll) return;
    socketRef.current?.emit('roll_dice', { roomId: roomState.roomId });
  }, [roomState, canIRoll]);

  const handleMoveToken = useCallback(
    (tokenIndex: number) => {
      if (!roomState || !canISelectToken) return;
      if (!roomState.validTokens.includes(tokenIndex)) return;
      socketRef.current?.emit('move_token', { roomId: roomState.roomId, tokenIndex });
    },
    [roomState, canISelectToken]
  );

  // Keyboard shortcuts during play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inInput) return;

      if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        setNetworkOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        setNetworkOpen(false);
        return;
      }

      if (!roomState || roomState.status !== 'PLAYING') return;

      if ((e.key === ' ' || e.key === 'Enter') && canIRoll) {
        e.preventDefault();
        handleRollDice();
        return;
      }
      if (canISelectToken && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (roomState.validTokens.includes(idx)) {
          e.preventDefault();
          handleMoveToken(idx);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [roomState, canIRoll, canISelectToken, handleRollDice, handleMoveToken, handleToggleMute]);

  const handleCreateRoom = (fillWithBots = false, autoStart = false) => {
    const cleanName = playerName.trim() || 'Player 1';
    savePlayerName(cleanName);
    setIsBusy(true);
    socketRef.current?.emit('create_room', {
      playerName: cleanName,
      maxPlayers,
      fillWithBots,
      autoStart,
    });
  };

  const handleJoinRoom = () => {
    const code = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) {
      setErrorMsg('Enter a room code to join.');
      return;
    }
    const cleanName = playerName.trim() || 'Guest';
    savePlayerName(cleanName);
    setIsBusy(true);
    socketRef.current?.emit('join_room', {
      roomId: code,
      playerName: cleanName,
    });
  };

  const handleLeaveRoom = () => {
    if (roomState) {
      socketRef.current?.emit('leave_room', { roomId: roomState.roomId });
    }
    clearRoomSession();
    setRoomState(null);
    setMySeat(null);
    setDiceBySeat({ 0: null, 1: null, 2: null, 3: null });
    setRollSeqBySeat({ 0: 0, 1: 0, 2: 0, 3: 0 });
    prevTurnRef.current = null;
    prevEventSeqRef.current = -1;
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handleAddBot = () => {
    if (roomState) socketRef.current?.emit('add_bot', { roomId: roomState.roomId });
  };

  const handleRemoveBot = (seat: SeatIndex) => {
    if (roomState) socketRef.current?.emit('remove_bot', { roomId: roomState.roomId, seat });
  };

  const handleFillDisconnectedWithBot = (seat: number) => {
    if (roomState) {
      socketRef.current?.emit('fill_disconnected_bot', { roomId: roomState.roomId, seat });
    }
  };

  const handleStartGame = () => {
    if (roomState) socketRef.current?.emit('start_game', { roomId: roomState.roomId });
  };

  const handlePlayAgain = () => {
    if (roomState) socketRef.current?.emit('reset_game', { roomId: roomState.roomId });
  };

  const copyRoomCode = () => {
    if (!roomState) return;
    void navigator.clipboard?.writeText(roomState.roomId).then(() => {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    });
  };

  const copyRoomLink = () => {
    if (!roomState || typeof window === 'undefined') return;
    const link = `${window.location.origin}?room=${roomState.roomId}`;
    void navigator.clipboard?.writeText(link).then(() => {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1500);
    });
  };

  const activeTurnPlayer =
    roomState?.players.find((p) => p.seat === roomState.turnIndex) ?? null;

  // Quadrant placement helper for desktop rails
  const redPlayer = roomState?.players.find((p) => p.seat === 0);
  const greenPlayer = roomState?.players.find((p) => p.seat === 1);
  const yellowPlayer = roomState?.players.find((p) => p.seat === 2);
  const bluePlayer = roomState?.players.find((p) => p.seat === 3);

  const seatSlots = roomState ? getSeatOrderForMaxPlayers(roomState.maxPlayers) : [];
  const screenKey = !roomState ? 'title' : roomState.status === 'LOBBY' ? 'lobby' : 'play';
  const [boardSlotRef, boardPx] = useSquareBoardSize(screenKey);
  const activePalette = activeTurnPlayer ? PLAYER_PALETTES[activeTurnPlayer.color] : null;

  return (
    <div className="table-felt relative flex h-dvh w-screen flex-col overflow-hidden text-[#f6f1e6]">
      {/* Transient non-intrusive error toast */}
      {errorMsg && (
        <div
          role="alert"
          className="fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#f1998e]/45 bg-[#3f1512]/95 px-4 py-2 text-xs font-medium text-[#ffe3df] shadow-lg"
        >
          {errorMsg}
        </div>
      )}

      {/* ==================== TITLE SCREEN ==================== */}
      {!roomState && (
        <main className="relative flex flex-1 flex-col items-center justify-center px-4 py-4 lg:px-8">
          <div className="grid h-full max-h-[820px] w-full max-w-[1320px] items-center gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
            {/* Huge Live Board Showcase */}
            <div ref={boardSlotRef} className="hidden lg:flex h-full w-full min-h-0 min-w-0 items-center justify-center">
              <LudoBoard
                players={[]}
                mySeat={null}
                turnIndex={0}
                validTokens={[]}
                canSelectToken={false}
                onSelectToken={() => {}}
                ambientDemo
                sizePx={boardPx > 0 ? Math.min(boardPx, 760) : undefined}
              />
            </div>

            {/* Brand Lockup + Create/Join Form */}
            <div className="flex flex-col items-stretch gap-5">
              <div className="flex items-start justify-between gap-4">
                <BrandMark size="lg" />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNetworkOpen(true)}
                    aria-label="Local Wi-Fi and invite link info"
                    title="Online & Same Wi-Fi Play (R)"
                    className="flex h-10 w-10 items-center justify-center rounded-xl wood-plaque text-[#ebba56] hover:bg-[#1e4a38] transition-colors cursor-pointer"
                  >
                    <Wifi className="h-4.5 w-4.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                    title="Mute (M)"
                    className="flex h-10 w-10 items-center justify-center rounded-xl wood-plaque text-[#d7c6a3] hover:bg-[#1e4a38] transition-colors cursor-pointer"
                  >
                    {muted ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#cfe0d7]">
                Play classic 2–4 player Ludo with server-verified dice, reconnect protection, and automatic bot fill over online rooms or your local Wi-Fi.
              </p>

              {/* Main Parchment Lobby Card */}
              <div className="parchment-panel rounded-2xl p-5">
                {/* Segmented Tabs */}
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#e6decb] p-1">
                  <button
                    type="button"
                    onClick={() => setModeTab('create')}
                    className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      modeTab === 'create'
                        ? 'bg-white text-[#241913] shadow-sm'
                        : 'text-[#65523f] hover:text-[#241913]'
                    }`}
                  >
                    Create Room
                  </button>
                  <button
                    type="button"
                    onClick={() => setModeTab('join')}
                    className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      modeTab === 'join'
                        ? 'bg-white text-[#241913] shadow-sm'
                        : 'text-[#65523f] hover:text-[#241913]'
                    }`}
                  >
                    Join Room
                  </button>
                </div>

                {/* Shared Name Input */}
                <div className="mt-4">
                  <label
                    htmlFor="player-name"
                    className="mb-1.5 block text-xs font-semibold text-[#564331]"
                  >
                    Your Name
                  </label>
                  <input
                    id="player-name"
                    type="text"
                    maxLength={20}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full rounded-xl border border-[#241913]/18 bg-white px-3.5 py-2.5 text-sm text-[#241913] placeholder:text-[#9c8a75] focus:border-[#1f7a4c] focus:outline-none focus:ring-2 focus:ring-[#1f7a4c]/20"
                  />
                </div>

                {modeTab === 'create' ? (
                  <div className="mt-4 space-y-4">
                    <div>
                      <div className="mb-1.5 text-xs font-semibold text-[#564331]">
                        Table Size
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {([2, 3, 4] as const).map((count) => (
                          <button
                            key={count}
                            type="button"
                            onClick={() => setMaxPlayers(count)}
                            className={`rounded-xl border py-2 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                              maxPlayers === count
                                ? 'border-[#16372a] bg-[#16372a] text-[#f6f1e6]'
                                : 'border-[#241913]/15 bg-white text-[#3f3024] hover:bg-[#efe9dc]'
                            }`}
                          >
                            {count} Players
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!socketConnected || isBusy}
                      onClick={() => handleCreateRoom(false, false)}
                      className="w-full rounded-xl bg-[#16372a] py-3 text-sm font-semibold text-[#f6f1e6] shadow-sm hover:bg-[#1e4a38] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {socketConnected ? 'Create Online Room' : 'Connecting...'}
                    </button>

                    <button
                      type="button"
                      disabled={!socketConnected || isBusy}
                      onClick={() => handleCreateRoom(true, true)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#241913]/20 bg-white py-2.5 text-xs font-semibold text-[#241913] hover:bg-[#efe9dc] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Bot className="h-4 w-4 text-[#1f7a4c]" />
                      Play Instantly vs Bots
                    </button>
                  </div>
                ) : (
                  <form
                    className="mt-4 space-y-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleJoinRoom();
                    }}
                  >
                    <div>
                      <label
                        htmlFor="join-code"
                        className="mb-1.5 block text-xs font-semibold text-[#564331]"
                      >
                        Room Code
                      </label>
                      <input
                        id="join-code"
                        type="text"
                        maxLength={8}
                        value={joinCode}
                        onChange={(e) =>
                          setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                        }
                        placeholder="e.g. LUDO42"
                        className="w-full rounded-xl border border-[#241913]/18 bg-white px-3.5 py-2.5 font-mono text-base font-semibold tracking-widest uppercase text-[#241913] placeholder:font-sans placeholder:tracking-normal placeholder:normal-case placeholder:font-normal placeholder:text-[#9c8a75] focus:border-[#1f7a4c] focus:outline-none focus:ring-2 focus:ring-[#1f7a4c]/20"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!socketConnected || isBusy}
                      className="w-full rounded-xl bg-[#16372a] py-3 text-sm font-semibold text-[#f6f1e6] shadow-sm hover:bg-[#1e4a38] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {socketConnected ? 'Join Table' : 'Connecting...'}
                    </button>
                  </form>
                )}
              </div>

              <button
                type="button"
                onClick={() => setNetworkOpen(true)}
                className="inline-flex items-center justify-center gap-2 text-xs font-medium text-[#d8c8a8] hover:text-[#f6f1e6] cursor-pointer"
              >
                <Wifi className="h-3.5 w-3.5" />
                Playing on the same Wi-Fi? View LAN address
              </button>
            </div>
          </div>

          <footer className="absolute bottom-3 left-0 right-0 text-center text-[11px] text-[#9eb9ab]">
            Space Roll · 1–4 Move Token · M Mute · R Local Network
          </footer>
        </main>
      )}

      {/* ==================== WAITING LOBBY ==================== */}
      {roomState && roomState.status === 'LOBBY' && (
        <main className="flex flex-1 flex-col items-center justify-center px-4 py-4 lg:px-8">
          <div className="grid h-full max-h-[860px] w-full max-w-[1360px] items-center gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div ref={boardSlotRef} className="hidden lg:flex h-full w-full min-h-0 min-w-0 items-center justify-center">
              <LudoBoard
                players={roomState.players}
                mySeat={mySeat}
                turnIndex={roomState.turnIndex}
                validTokens={[]}
                canSelectToken={false}
                onSelectToken={() => {}}
                sizePx={boardPx > 0 ? Math.min(boardPx, 780) : undefined}
              />
            </div>

            <div className="parchment-panel mx-auto w-full max-w-md rounded-2xl p-6 text-[#241913]">
              <div className="flex items-start justify-between gap-3 border-b border-[#241913]/12 pb-4">
                <div>
                  <div className="text-xs font-semibold text-[#6c5844]">Room Code</div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <span className="font-mono text-3xl font-bold tracking-widest text-[#16372a] tabular-nums">
                      {roomState.roomId}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={copyRoomCode}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#241913]/18 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#241913] hover:bg-[#efe9dc] cursor-pointer"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCode ? 'Copied' : 'Code'}
                  </button>
                  <button
                    type="button"
                    onClick={copyRoomLink}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#241913]/18 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#241913] hover:bg-[#efe9dc] cursor-pointer"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedLink ? 'Copied' : 'Link'}
                  </button>
                </div>
              </div>

              {/* Seat Roster */}
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#695542]">
                  <span className="font-semibold">Seated Players</span>
                  <span className="font-mono tabular-nums">
                    {roomState.players.length}/{roomState.maxPlayers}
                  </span>
                </div>
                {seatSlots.map((seat) => {
                  const p = roomState.players.find((pl) => pl.seat === seat);
                  const color = SEAT_COLORS[seat];
                  const palette = PLAYER_PALETTES[color];

                  return (
                    <div
                      key={seat}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#241913]/12 bg-white px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: p ? palette.primary : palette.yardBg,
                            color: p ? palette.textOnPrimary : palette.deep,
                            border: `1.5px solid ${palette.primary}`,
                          }}
                        >
                          <ShapeGlyph color={color} size={13} fill="currentColor" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={`truncate text-sm font-semibold ${p ? 'text-[#241913]' : 'text-[#8e7a65]'}`}>
                              {p ? p.name : `Open ${COLOR_LABELS[color]} Seat`}
                            </span>
                            {p?.isHost && <Crown className="h-3.5 w-3.5 text-[#b88416]" />}
                            {p?.isBot && <Bot className="h-3.5 w-3.5 text-[#1f7a4c]" />}
                          </div>
                          <div className="text-[11px] text-[#6e5a44]">
                            {p
                              ? p.seat === mySeat
                                ? `${palette.name} · You`
                                : p.isBot
                                ? `${palette.name} · Bot`
                                : p.connected
                                ? `${palette.name} · Ready`
                                : `${palette.name} · Reconnecting`
                              : 'Waiting for player or bot'}
                          </div>
                        </div>
                      </div>

                      {isHost && p?.isBot && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBot(seat)}
                          aria-label={`Remove ${p.name}`}
                          className="rounded-lg p-1.5 text-[#7c4d49] hover:bg-[#f6dedc] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                      {isHost && !p && (
                        <button
                          type="button"
                          onClick={handleAddBot}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#241913]/15 px-2 py-1 text-xs font-medium text-[#241913] hover:bg-[#efe9dc] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Bot
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-col gap-2.5">
                {isHost ? (
                  <button
                    type="button"
                    disabled={roomState.players.length < 2}
                    onClick={handleStartGame}
                    className="w-full rounded-xl bg-[#16372a] py-3 text-sm font-semibold text-[#f6f1e6] hover:bg-[#1e4a38] disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    {roomState.players.length < 2
                      ? 'Add 1 More Player or Bot to Start'
                      : 'Start Match'}
                  </button>
                ) : (
                  <div className="rounded-xl bg-[#ebe4d4] py-3 text-center text-xs font-medium text-[#5c4835]">
                    Waiting for host to start the match...
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNetworkOpen(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#241913]/18 bg-white py-2 text-xs font-semibold text-[#241913] hover:bg-[#efe9dc] cursor-pointer"
                  >
                    <Wifi className="h-3.5 w-3.5" />
                    Same Wi-Fi Link
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveRoom}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#241913]/18 bg-white px-3.5 py-2 text-xs font-semibold text-[#7a2a24] hover:bg-[#f6dedc] cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Leave
                  </button>
                </div>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ==================== ACTIVE GAME (PLAYING / FINISHED) ==================== */}
      {roomState && roomState.status !== 'LOBBY' && (
        <main className="flex h-full w-full flex-col overflow-hidden px-2 py-2 sm:px-4 sm:py-2.5">
          {/* Ultra-slim top bar: Brand + Room Code + Utility */}
          <header className="mx-auto flex w-full max-w-[1180px] shrink-0 items-center justify-between gap-2 pb-1.5">
            <div className="flex items-center gap-2.5">
              <BrandMark size="sm" />
              <button
                type="button"
                onClick={copyRoomCode}
                className="inline-flex items-center gap-1.5 rounded-lg wood-plaque px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-[#fbbf24] hover:text-[#fde68a] cursor-pointer tabular-nums"
                title="Copy room code"
              >
                {roomState.roomId}
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>

            <div className="hidden md:flex min-w-0 items-center gap-2 text-xs font-medium text-[#d8e8df]">
              <span className="truncate max-w-[340px]">
                {roomState.recentLogs.length > 0
                  ? roomState.recentLogs[roomState.recentLogs.length - 1].text
                  : 'Click your die to roll'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNetworkOpen(true)}
                aria-label="Online and LAN link"
                title="LAN / Invite (R)"
                className="flex h-9 items-center gap-1.5 rounded-lg wood-plaque px-2.5 text-xs font-semibold text-[#fbbf24] hover:bg-[#1d4a38] cursor-pointer"
              >
                <Wifi className="h-4 w-4" />
                <span className="hidden sm:inline">Invite</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                title="Mute (M)"
                className="flex h-9 w-9 items-center justify-center rounded-lg wood-plaque text-[#e7d7b8] hover:bg-[#1d4a38] cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                aria-label="Leave room"
                title="Leave room"
                className="flex h-9 w-9 items-center justify-center rounded-lg wood-plaque text-[#fca5a5] hover:bg-[#3f1c18] cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Centered Classic 4-Corner Dice Pod Tabletop */}
          <div className="mx-auto flex min-h-0 flex-1 w-full flex-col items-center justify-center gap-2">
            {/* TOP DICE POD ROW — aligned directly above Red (left) & Green (right) yards */}
            <div
              className="flex shrink-0 items-center justify-between gap-2"
              style={{ width: boardPx > 0 ? boardPx : '100%', maxWidth: '100%' }}
            >
              <PlayerDicePod
                seat={0}
                player={redPlayer}
                side="left"
                diceValue={diceBySeat[0]}
                rollSeq={rollSeqBySeat[0]}
                isCurrentTurn={roomState.turnIndex === 0}
                isMe={mySeat === 0}
                canRollHere={canIRoll && mySeat === 0}
                canSelectTokenHere={canISelectToken && mySeat === 0}
                awaitingAutoPass={roomState.awaitingAutoPass}
                isHostViewer={isHost}
                diceSizePx={boardPx >= 540 ? 54 : 44}
                onRoll={handleRollDice}
                onFillWithBot={handleFillDisconnectedWithBot}
              />

              <PlayerDicePod
                seat={1}
                player={greenPlayer}
                side="right"
                diceValue={diceBySeat[1]}
                rollSeq={rollSeqBySeat[1]}
                isCurrentTurn={roomState.turnIndex === 1}
                isMe={mySeat === 1}
                canRollHere={canIRoll && mySeat === 1}
                canSelectTokenHere={canISelectToken && mySeat === 1}
                awaitingAutoPass={roomState.awaitingAutoPass}
                isHostViewer={isHost}
                diceSizePx={boardPx >= 540 ? 54 : 44}
                onRoll={handleRollDice}
                onFillWithBot={handleFillDisconnectedWithBot}
              />
            </div>

            {/* HUGE CENTER LUDO BOARD */}
            <div
              ref={boardSlotRef}
              className="flex min-h-0 min-w-0 flex-1 w-full items-center justify-center"
            >
              <LudoBoard
                players={roomState.players}
                mySeat={mySeat}
                turnIndex={roomState.turnIndex}
                validTokens={roomState.validTokens}
                canSelectToken={canISelectToken}
                onSelectToken={handleMoveToken}
                sizePx={boardPx}
              />
            </div>

            {/* BOTTOM DICE POD ROW — aligned directly below Blue (left) & Yellow (right) yards */}
            <div
              className="flex shrink-0 items-center justify-between gap-2"
              style={{ width: boardPx > 0 ? boardPx : '100%', maxWidth: '100%' }}
            >
              <PlayerDicePod
                seat={3}
                player={bluePlayer}
                side="left"
                diceValue={diceBySeat[3]}
                rollSeq={rollSeqBySeat[3]}
                isCurrentTurn={roomState.turnIndex === 3}
                isMe={mySeat === 3}
                canRollHere={canIRoll && mySeat === 3}
                canSelectTokenHere={canISelectToken && mySeat === 3}
                awaitingAutoPass={roomState.awaitingAutoPass}
                isHostViewer={isHost}
                diceSizePx={boardPx >= 540 ? 54 : 44}
                onRoll={handleRollDice}
                onFillWithBot={handleFillDisconnectedWithBot}
              />

              {/* Optional inline quick-pick 1-4 buttons tucked neatly in center when choosing a token */}
              {canISelectToken && (
                <div className="hidden sm:flex items-center gap-1.5 rounded-xl bg-[#0f2a20]/90 px-2.5 py-1.5 border border-[#fbbf24]/60 shadow-md">
                  <span className="text-[11px] font-semibold text-[#fef3c7]">Move:</span>
                  {roomState.validTokens.map((tIdx) => (
                    <button
                      key={tIdx}
                      type="button"
                      onClick={() => handleMoveToken(tIdx)}
                      className="h-7 w-7 rounded-lg bg-[#fbbf24] font-mono text-xs font-bold text-[#1f1712] hover:bg-[#f59e0b] cursor-pointer"
                    >
                      {tIdx + 1}
                    </button>
                  ))}
                </div>
              )}

              <PlayerDicePod
                seat={2}
                player={yellowPlayer}
                side="right"
                diceValue={diceBySeat[2]}
                rollSeq={rollSeqBySeat[2]}
                isCurrentTurn={roomState.turnIndex === 2}
                isMe={mySeat === 2}
                canRollHere={canIRoll && mySeat === 2}
                canSelectTokenHere={canISelectToken && mySeat === 2}
                awaitingAutoPass={roomState.awaitingAutoPass}
                isHostViewer={isHost}
                diceSizePx={boardPx >= 540 ? 54 : 44}
                onRoll={handleRollDice}
                onFillWithBot={handleFillDisconnectedWithBot}
              />
            </div>

            {/* Compact mobile-only quick token select & turn caption */}
            {canISelectToken && (
              <div className="flex sm:hidden shrink-0 items-center gap-2 rounded-xl bg-[#0f2a20] px-3 py-1.5 border border-[#fbbf24]/70">
                <span className="text-xs font-semibold text-[#fef3c7]">Move token:</span>
                {roomState.validTokens.map((tIdx) => (
                  <button
                    key={tIdx}
                    type="button"
                    onClick={() => handleMoveToken(tIdx)}
                    className="h-8 w-8 rounded-lg bg-[#fbbf24] font-mono text-xs font-bold text-[#1f1712] cursor-pointer"
                  >
                    {tIdx + 1}
                  </button>
                ))}
              </div>
            )}
          </div>
        </main>
      )}

      {/* Finished Podium Modal */}
      {roomState && roomState.status === 'FINISHED' && (
        <VictoryModal
          players={roomState.players}
          winnerOrder={roomState.winnerOrder}
          isHost={isHost}
          onPlayAgain={handlePlayAgain}
          onLeave={handleLeaveRoom}
        />
      )}

      {/* LAN & Invite Info Modal */}
      <NetworkModal
        open={networkOpen}
        roomId={roomState?.roomId ?? null}
        onClose={() => setNetworkOpen(false)}
      />
    </div>
  );
}
