import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Socket } from 'socket.io-client';
import {
  Bot,
  Check,
  Copy,
  Crown,
  LogOut,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WandSparkles,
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
  getPreferredRoomCode,
  getPreferredSeat,
  savePreferredRoomCode,
  savePreferredSeat,
  saveRoomSession,
} from './lib/socket.ts';
import { soundEngine } from './lib/sound.ts';
import { copyText } from './lib/clipboard.ts';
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

function generateGroupCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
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
  const creatingRoomRef = useRef(false);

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
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const autoRollKeyRef = useRef('');
  const autoMoveKeyRef = useRef('');

  // Title Screen form state
  const urlRoom = getInitialRoomCodeFromUrl();
  const [modeTab, setModeTab] = useState<'create' | 'join'>(urlRoom ? 'join' : 'create');
  const [playerName, setPlayerName] = useState(() => getSavedSession().playerName || '');
  const [maxPlayers, setMaxPlayers] = useState<2 | 3 | 4>(4);
  const [joinCode, setJoinCode] = useState(urlRoom);
  const [isBusy, setIsBusy] = useState(false);
  const [preferredRoomCode, setPreferredRoomCode] = useState(() => getPreferredRoomCode() ?? generateGroupCode());
  const [preferredSeat, setPreferredSeat] = useState<SeatIndex>(() => getPreferredSeat() ?? 0);

  useEffect(() => {
    savePreferredRoomCode(preferredRoomCode);
  }, [preferredRoomCode]);

  useEffect(() => {
    savePreferredSeat(preferredSeat);
  }, [preferredSeat]);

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
      if (creatingRoomRef.current) {
        setPreferredRoomCode(payload.roomId);
        savePreferredRoomCode(payload.roomId);
        creatingRoomRef.current = false;
      }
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
      creatingRoomRef.current = false;
      const message = payload?.message || 'Action could not be completed.';
      if (message.includes('already being used')) {
        const savedCode = getPreferredRoomCode() ?? '';
        setModeTab('join');
        setJoinCode(savedCode);
        setErrorMsg('Your group already has a room. Join it with the same code.');
        return;
      }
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
    autoRollKeyRef.current = `${roomState.roomId}:${roomState.eventSeq}:${mySeat}`;
    socketRef.current?.emit('roll_dice', { roomId: roomState.roomId });
  }, [roomState, canIRoll, mySeat]);

  useEffect(() => {
    if (!roomState || !canIRoll) return;
    const key = `${roomState.roomId}:${roomState.eventSeq}:${mySeat}`;
    if (autoRollKeyRef.current === key) return;
    const timer = window.setTimeout(handleRollDice, 1000);
    return () => window.clearTimeout(timer);
  }, [roomState, canIRoll, mySeat, handleRollDice]);

  const handleMoveToken = useCallback(
    (tokenIndex: number) => {
      if (!roomState || !canISelectToken) return;
      if (!roomState.validTokens.includes(tokenIndex)) return;
      socketRef.current?.emit('move_token', { roomId: roomState.roomId, tokenIndex });
    },
    [roomState, canISelectToken]
  );

  useEffect(() => {
    if (!autoPlay || !roomState || !canISelectToken || roomState.validTokens.length === 0) return;
    const key = `${roomState.roomId}:${roomState.eventSeq}:${mySeat}:${roomState.validTokens.join(',')}`;
    if (autoMoveKeyRef.current === key) return;
    const timer = window.setTimeout(() => {
      autoMoveKeyRef.current = key;
      handleMoveToken(roomState.validTokens[0]);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [autoPlay, roomState, canISelectToken, mySeat, handleMoveToken]);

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
    creatingRoomRef.current = true;
    socketRef.current?.emit('create_room', {
      playerName: cleanName,
      maxPlayers,
      fillWithBots,
      autoStart,
      roomCode: preferredRoomCode,
      preferredSeat,
    });
  };

  const handleChangeGroupCode = () => {
    let nextCode = generateGroupCode();
    while (nextCode === preferredRoomCode) nextCode = generateGroupCode();
    setPreferredRoomCode(nextCode);
  };

  const handleChoosePreferredColor = (seat: SeatIndex) => {
    setPreferredSeat(seat);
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

  const handleChooseSeat = (seat: SeatIndex) => {
    if (roomState) socketRef.current?.emit('choose_seat', { roomId: roomState.roomId, seat });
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

  const copyRoomCode = async () => {
    if (!roomState) return;
    if (await copyText(roomState.roomId)) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } else setErrorMsg('Could not copy. Please select and copy the room code.');
  };

  const getRoomLink = () => {
    if (!roomState || typeof window === 'undefined') return '';
    const link = new URL(window.location.href);
    link.searchParams.set('room', roomState.roomId);
    return link.toString();
  };

  const copyRoomLink = async () => {
    if (!roomState || typeof window === 'undefined') return;
    if (await copyText(getRoomLink())) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1500);
    } else setErrorMsg('Could not copy the link. Please try again.');
  };

  const shareRoomInvite = async () => {
    if (!roomState) return;
    const link = getRoomLink();
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Join my Ludo game', text: `Join my game with code ${roomState.roomId}`, url: link });
      } else if (!(await copyText(link))) {
        setErrorMsg('Could not copy the invite link. Please try again.');
        return;
      }
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (await copyText(link)) {
        setCopiedInvite(true);
        window.setTimeout(() => setCopiedInvite(false), 1800);
      } else setErrorMsg('Could not share the invite link. Please try again.');
    }
  };

  const activeTurnPlayer =
    roomState?.players.find((p) => p.seat === roomState.turnIndex) ?? null;
  const disconnectedTwoPlayerOpponent = roomState?.status === 'PLAYING' &&
    roomState.players.length === 2 &&
    me?.connected &&
    roomState.players.find((player) => player.seat !== mySeat && !player.connected && !player.isBot);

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
        <main className="home-screen relative flex flex-1 flex-col items-center justify-center px-4 py-4 lg:px-8">
          <div className="home-background-board" aria-hidden="true">
            <LudoBoard
              players={[]}
              mySeat={null}
              turnIndex={0}
              validTokens={[]}
              canSelectToken={false}
              onSelectToken={() => {}}
              ambientDemo
            />
          </div>
          <div className="home-background-shade" aria-hidden="true" />
          <div className="grid h-full max-h-[860px] w-full max-w-[500px] items-start gap-5">
            {/* Huge Live Board Showcase */}
            <div ref={boardSlotRef} className="home-board-stage hidden h-full w-full min-h-0 min-w-0 items-center justify-center">
              <div className="home-board-caption"><Sparkles size={15} /> Your next game starts here</div>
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
              <div className="flex items-center justify-between gap-4">
                <BrandMark size="lg" />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNetworkOpen(true)}
                    aria-label="Invite someone nearby"
                    title="Invite someone nearby"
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

              <div className="home-intro">
                <div className="home-eyebrow"><span /> CLASSIC GAME. FRESH TABLE.</div>
                <h1>Bring everyone<br /><em>to the table.</em></h1>
                <p>Start a room, invite your people, and let the race home begin.</p>
              </div>

              {/* Main Parchment Lobby Card */}
              <div className="parchment-panel home-lobby-card rounded-2xl p-5 sm:p-6">
                <div className="home-card-heading">
                  <div><span className="home-card-kicker">YOUR TABLE IS READY</span><h2>Let’s play</h2></div>
                  <div className="home-online-pill"><span />{socketConnected ? 'Online' : 'Connecting'}</div>
                </div>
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
                      <div className="mb-1.5 text-xs font-semibold text-[#564331]">Choose your color</div>
                      <div className={`grid gap-2 ${maxPlayers === 2 ? 'grid-cols-2' : maxPlayers === 3 ? 'grid-cols-3' : 'grid-cols-4'}`}>
                        {getSeatOrderForMaxPlayers(maxPlayers).map((seat) => {
                          const color = SEAT_COLORS[seat];
                          const palette = PLAYER_PALETTES[color];
                          const selected = preferredSeat === seat;
                          return (
                            <button
                              key={seat}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => handleChoosePreferredColor(seat)}
                              className={`flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1.5 py-2 text-[11px] font-semibold transition ${selected ? 'border-[#16372a] bg-[#edf5ef] text-[#16372a] ring-1 ring-[#16372a]/20' : 'border-[#241913]/12 bg-white text-[#665544] hover:bg-[#f5f1e9]'}`}
                            >
                              <span className="h-5 w-5 rounded-full border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,.28)]" style={{ backgroundColor: palette.primary }} />
                              {palette.name}
                              {selected && <span className="text-[9px] uppercase tracking-wide text-[#527260]">You</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div>
                      <div className="mb-1.5 text-xs font-semibold text-[#564331]">
                        Table Size
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {([2, 3, 4] as const).map((count) => (
                          <button
                            key={count}
                            type="button"
                            onClick={() => {
                              setMaxPlayers(count);
                              if (!getSeatOrderForMaxPlayers(count).includes(preferredSeat)) {
                                setPreferredSeat(getSeatOrderForMaxPlayers(count)[0]);
                              }
                            }}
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

                    <div className="rounded-xl border border-[#d9e3da] bg-[#f5f8f4] px-3.5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-[#637267]">Your group code</div>
                          <div className="mt-0.5 font-mono text-lg font-bold tracking-[.18em] text-[#173c2b]">{preferredRoomCode}</div>
                        </div>
                        <button
                          type="button"
                          onClick={handleChangeGroupCode}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#cdd9cf] bg-white px-2.5 py-2 text-xs font-semibold text-[#315b43] transition hover:bg-[#edf4ee]"
                          title="Choose a different code for another group"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Change code
                        </button>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[#728076]">Saved on this device. Use it again with your group; change it to make a new group code.</p>
                    </div>

                    <button
                      type="button"
                      disabled={!socketConnected || isBusy}
                      onClick={() => handleCreateRoom(false, false)}
                      className="w-full rounded-xl bg-[#16372a] py-3 text-sm font-semibold text-[#f6f1e6] shadow-sm hover:bg-[#1e4a38] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {socketConnected ? 'Create room' : 'Connecting...'}
                    </button>

                    <button
                      type="button"
                      disabled={!socketConnected || isBusy}
                      onClick={() => handleCreateRoom(true, true)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#241913]/20 bg-white py-2.5 text-xs font-semibold text-[#241913] hover:bg-[#efe9dc] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Bot className="h-4 w-4 text-[#1f7a4c]" />
                      Play now with computer players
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
                      {socketConnected ? 'Join game' : 'Connecting...'}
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
                Invite someone nearby
              </button>
            </div>
          </div>

          <footer className="absolute bottom-3 left-0 right-0 text-center text-[11px] text-[#9eb9ab]">
            Invite friends with a room link or code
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
                  <p className="mt-1 text-[11px] text-[#6c5844]">Friends can join with this code or your invite link.</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={shareRoomInvite}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#16372a] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1e4a38] cursor-pointer"
                  >
                    {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                    {copiedInvite ? 'Invite ready' : 'Share invite'}
                  </button>
                  <button
                    type="button"
                    onClick={copyRoomCode}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#241913]/18 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#241913] hover:bg-[#efe9dc] cursor-pointer"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCode ? 'Copied!' : 'Copy code'}
                  </button>
                  <button
                    type="button"
                    onClick={copyRoomLink}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#241913]/18 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#241913] hover:bg-[#efe9dc] cursor-pointer"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedLink ? 'Copied!' : 'Copy link'}
                  </button>
                </div>
              </div>

              {/* Seat Roster */}
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#695542]">
                  <span className="font-semibold">Choose your color before the game starts</span>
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
                      {!p && mySeat !== null && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleChooseSeat(seat)}
                            className="rounded-lg border border-[#1f7a4c]/20 bg-[#eff8f1] px-2 py-1 text-xs font-semibold text-[#17613a] hover:bg-[#dff0e3] cursor-pointer"
                          >
                            Choose
                          </button>
                          {isHost && (
                            <button
                              type="button"
                              onClick={handleAddBot}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#241913]/15 px-2 py-1 text-xs font-medium text-[#241913] hover:bg-[#efe9dc] cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Bot
                            </button>
                          )}
                        </div>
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
        <main className="ludo-play-screen flex h-full w-full flex-col overflow-hidden px-2 py-2 sm:px-4 sm:py-2.5">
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
                onClick={() => setAutoPlay((value) => !value)}
                aria-pressed={autoPlay}
                title="Auto Play: automatically choose a valid token after rolling"
                className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all cursor-pointer ${autoPlay ? 'bg-emerald-300 text-[#10271e] shadow-[0_0_18px_rgba(110,231,183,.24)]' : 'wood-plaque text-[#e7d7b8] hover:bg-[#1d4a38]'}`}
              >
                <WandSparkles className="h-4 w-4" />
                <span className="hidden sm:inline">Auto Play {autoPlay ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={shareRoomInvite}
                aria-label="Share this game"
                title="Share this game"
                className="flex h-9 items-center gap-1.5 rounded-lg wood-plaque px-2.5 text-xs font-semibold text-[#fbbf24] hover:bg-[#1d4a38] cursor-pointer"
              >
                {copiedInvite ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                <span className="hidden sm:inline">{copiedInvite ? 'Invite ready' : 'Share'}</span>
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
      {disconnectedTwoPlayerOpponent && roomState && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#061711]/75 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="continue-with-bot-title"
            className="parchment-panel animate-modal-enter w-full max-w-md rounded-3xl p-6 text-[#17251e] sm:p-7"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e7f1e7] text-[#19723d]">
              <Bot className="h-7 w-7" />
            </div>
            <h2 id="continue-with-bot-title" className="mt-4 text-center text-2xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
              Your opponent left
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-relaxed text-[#536357]">
              Keep playing with a computer player? It will take over their seat and keep all their pieces where they are.
            </p>
            <div className="mt-6 grid gap-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setIsBusy(true);
                  handleFillDisconnectedWithBot(disconnectedTwoPlayerOpponent.seat);
                }}
                className="w-full rounded-xl bg-[#17663e] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#17663e]/20 transition hover:bg-[#0f5733] disabled:opacity-60"
              >
                {isBusy ? 'Starting computer player…' : 'Yes, keep playing'}
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="w-full rounded-xl border border-[#d7ded8] bg-white px-4 py-3 text-sm font-semibold text-[#45534a] transition hover:bg-[#f2f5f2]"
              >
                No, leave the game
              </button>
            </div>
          </section>
        </div>
      )}

      {roomState && roomState.status === 'FINISHED' && (
        <VictoryModal
          players={roomState.players}
          winnerOrder={roomState.winnerOrder}
          isHost={isHost}
          onPlayAgain={handlePlayAgain}
          onLeave={handleLeaveRoom}
        />
      )}

      {/* Nearby invite options */}
      <NetworkModal
        open={networkOpen}
        roomId={roomState?.roomId ?? null}
        onClose={() => setNetworkOpen(false)}
      />
    </div>
  );
}
