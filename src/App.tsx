import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Socket } from 'socket.io-client';
import {
  AlertCircle,
  ArrowRight,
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
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WandSparkles,
  X,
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

    const handleRoomClosed = () => {
      clearRoomSession();
      setRoomState(null);
      setMySeat(null);
      mySeatRef.current = null;
      setDiceBySeat({ 0: null, 1: null, 2: null, 3: null });
      setRollSeqBySeat({ 0: 0, 1: 0, 2: 0, 3: 0 });
      setIsBusy(false);
      prevTurnRef.current = null;
      prevEventSeqRef.current = -1;
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room_joined', handleRoomJoined);
    socket.on('room_state', handleRoomState);
    socket.on('dice_rolled', handleDiceRolled);
    socket.on('action_error', handleActionError);
    socket.on('room_closed', handleRoomClosed);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room_joined', handleRoomJoined);
      socket.off('room_state', handleRoomState);
      socket.off('dice_rolled', handleDiceRolled);
      socket.off('action_error', handleActionError);
      socket.off('room_closed', handleRoomClosed);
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
    soundEngine.activate();
    socketRef.current?.emit('roll_dice', { roomId: roomState.roomId });
  }, [roomState, canIRoll]);

  const handleMoveToken = useCallback(
    (tokenIndex: number) => {
      if (!roomState || !canISelectToken) return;
      if (!roomState.validTokens.includes(tokenIndex)) return;
      soundEngine.activate();
      socketRef.current?.emit('move_token', { roomId: roomState.roomId, tokenIndex });
    },
    [roomState, canISelectToken]
  );

  useEffect(() => {
    if (!roomState || !canISelectToken || roomState.validTokens.length === 0) return;
    const moveAutomatically = autoPlay || roomState.validTokens.length === 1;
    if (!moveAutomatically) return;
    const key = `${roomState.roomId}:${roomState.eventSeq}:${mySeat}:${roomState.validTokens.join(',')}`;
    if (autoMoveKeyRef.current === key) return;
    const timer = window.setTimeout(() => {
      autoMoveKeyRef.current = key;
      handleMoveToken(roomState.validTokens[0]);
    }, autoPlay ? 650 : 300);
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

      if (e.code === 'Space' && canIRoll) {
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

  // Rotate corner pods so the current user (mySeat) always sits at the bottom-left corner
  const rotationSteps = mySeat !== null ? (3 - mySeat + 4) % 4 : 0;
  const topLeftSeat = ((0 - rotationSteps + 4) % 4) as SeatIndex;
  const topRightSeat = ((1 - rotationSteps + 4) % 4) as SeatIndex;
  const bottomRightSeat = ((2 - rotationSteps + 4) % 4) as SeatIndex;
  const bottomLeftSeat = ((3 - rotationSteps + 4) % 4) as SeatIndex;

  const topLeftPlayer = roomState?.players.find((p) => p.seat === topLeftSeat);
  const topRightPlayer = roomState?.players.find((p) => p.seat === topRightSeat);
  const bottomRightPlayer = roomState?.players.find((p) => p.seat === bottomRightSeat);
  const bottomLeftPlayer = roomState?.players.find((p) => p.seat === bottomLeftSeat);

  const seatSlots = roomState ? getSeatOrderForMaxPlayers(roomState.maxPlayers) : [];
  const screenKey = !roomState ? 'title' : roomState.status === 'LOBBY' ? 'lobby' : 'play';
  const [boardSlotRef, boardPx] = useSquareBoardSize(screenKey);
  const activePalette = activeTurnPlayer ? PLAYER_PALETTES[activeTurnPlayer.color] : null;

  return (
    <div className="table-felt relative flex h-dvh w-full flex-col overflow-hidden text-[#f6f4ec]">
      {/* Subtle tabletop dot texture */}
      <div className="table-texture pointer-events-none absolute inset-0 z-0 opacity-60" aria-hidden="true" />

      {/* Transient glassmorphic error toast */}
      {errorMsg && (
        <div
          role="alert"
          aria-live="assertive"
          className="animate-modal-enter fixed top-4 left-1/2 z-[70] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-rose-300/35 bg-[#3b1214]/92 px-4 py-2.5 text-xs font-medium text-rose-100 shadow-2xl backdrop-blur-md"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
          <span className="leading-snug">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss alert"
            className="ml-1 rounded-lg p-1 text-rose-200/80 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ==================== TITLE SCREEN ==================== */}
      {!roomState && (
        <div className="screen-scroll relative z-10 flex min-h-0 flex-1 flex-col">
          {/* Ambient softly rotated board backdrop */}
          <div className="home-ambient-board" aria-hidden="true">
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

          {/* Slim top bar */}
          <header className="relative z-10 mx-auto flex w-full max-w-[1240px] shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-1 sm:px-6 lg:px-10 lg:pt-3.5">
            <BrandMark size="sm" />

            <div className="flex items-center gap-2">
              <div
                className={`hidden sm:inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold backdrop-blur-md ${
                  socketConnected
                    ? 'border-emerald-300/25 bg-emerald-950/55 text-emerald-200'
                    : 'border-amber-300/25 bg-amber-950/55 text-amber-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    socketConnected
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : 'bg-amber-400 animate-pulse'
                  }`}
                />
                {socketConnected ? 'Servers online' : 'Connecting…'}
              </div>
              <button
                type="button"
                onClick={() => setNetworkOpen(true)}
                aria-label="Invite someone nearby"
                title="Invite someone nearby"
                className="hud-pill flex h-10 items-center gap-2 rounded-xl px-3 text-xs font-semibold text-[#f3c85b] hover:bg-[#163f31] cursor-pointer"
              >
                <Wifi className="h-4 w-4" />
                <span className="hidden md:inline">Same Wi-Fi</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                title="Mute (M)"
                className="hud-pill flex h-10 w-10 items-center justify-center rounded-xl text-[#e2d6bc] hover:bg-[#163f31] cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </header>

          {/* Main responsive split hero */}
          <main className="relative z-10 mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-center px-4 py-3 sm:px-6 lg:px-10 lg:py-2">
            <div className="grid w-full items-center gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(390px,456px)] lg:gap-10">
              {/* Left Column: Editorial Hero + Live Board Preview (desktop) */}
              <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#f3c85b]/25 bg-[#0e3127]/70 px-3 py-1 text-[10px] font-bold tracking-[0.16em] text-[#a7d4c4] uppercase backdrop-blur-sm">
                  <Sparkles className="h-3.5 w-3.5 text-[#f3c85b]" />
                  Classic board · Modern table
                </div>

                <h1 className="hero-title mt-3 font-bold text-[#f8f6ef]">
                  Bring everyone{' '}
                  <span className="block text-[#f3c85b]">to the table.</span>
                </h1>

                <p className="mt-2.5 max-w-[46ch] text-sm leading-relaxed text-[#bdd2c9]">
                  Create a private room in seconds, share a link with friends online or on the same Wi-Fi, or play instantly against smart bots.
                </p>

                {/* Feature chips */}
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 lg:justify-start">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#d6e6de]">
                    <Users className="h-3.5 w-3.5 text-emerald-300" />
                    2–4 Players
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#d6e6de]">
                    <Wifi className="h-3.5 w-3.5 text-[#f3c85b]" />
                    Online & LAN
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#d6e6de]">
                    <Bot className="h-3.5 w-3.5 text-sky-300" />
                    Smart Bots
                  </span>
                </div>

                {/* Live Board Preview Showcase (lg+) */}
                <div className="mt-4 hidden w-full max-w-[350px] lg:block xl:max-w-[400px]">
                  <div className="board-showcase">
                    <div
                      ref={boardSlotRef}
                      className="flex aspect-square w-full items-center justify-center"
                    >
                      <LudoBoard
                        players={[]}
                        mySeat={null}
                        turnIndex={0}
                        validTokens={[]}
                        canSelectToken={false}
                        onSelectToken={() => {}}
                        ambientDemo
                        sizePx={boardPx > 0 ? Math.min(boardPx, 380) : undefined}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Modern Parchment Create/Join Card */}
              <section
                aria-label="Play Ludo"
                className="parchment-panel mx-auto w-full max-w-[456px] p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-extrabold tracking-[0.16em] text-[#5e7a6d] uppercase">
                      Your table is ready
                    </span>
                    <h2
                      className="mt-0.5 text-2xl font-bold tracking-tight text-[#12261f] sm:text-[26px]"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Let&apos;s play
                    </h2>
                  </div>
                  <div
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold sm:hidden ${
                      socketConnected
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        socketConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                      }`}
                    />
                    {socketConnected ? 'Online' : 'Connecting'}
                  </div>
                </div>

                {/* Segmented Tabs */}
                <div
                  role="tablist"
                  aria-label="Game mode"
                  className="mt-3.5 grid grid-cols-2 gap-1 rounded-2xl bg-[#e7e0d0] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={modeTab === 'create'}
                    onClick={() => setModeTab('create')}
                    className={`min-h-[38px] rounded-xl py-1.5 text-xs font-bold transition-all cursor-pointer ${
                      modeTab === 'create'
                        ? 'bg-white text-[#12261f] shadow-sm'
                        : 'text-[#5d4d3d] hover:text-[#12261f]'
                    }`}
                  >
                    Create Room
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={modeTab === 'join'}
                    onClick={() => setModeTab('join')}
                    className={`min-h-[38px] rounded-xl py-1.5 text-xs font-bold transition-all cursor-pointer ${
                      modeTab === 'join'
                        ? 'bg-white text-[#12261f] shadow-sm'
                        : 'text-[#5d4d3d] hover:text-[#12261f]'
                    }`}
                  >
                    Join Room
                  </button>
                </div>

                {/* Shared Name Input */}
                <div className="mt-3.5">
                  <label
                    htmlFor="player-name"
                    className="mb-1 block text-xs font-bold text-[#3f3429]"
                  >
                    Your Name
                  </label>
                  <input
                    id="player-name"
                    type="text"
                    maxLength={20}
                    autoComplete="nickname"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Enter your display name"
                    className="min-h-[42px] w-full rounded-xl border border-[#1d2e26]/16 bg-white px-3.5 py-2 text-sm font-medium text-[#16231d] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] placeholder:font-normal placeholder:text-[#8e8070] transition-colors focus:border-[#186a46] focus:outline-none focus:ring-2 focus:ring-[#186a46]/20"
                  />
                </div>

                {modeTab === 'create' ? (
                  <div className="mt-3.5 space-y-3">
                    {/* Table Size */}
                    <div>
                      <div className="mb-1 text-xs font-bold text-[#3f3429]">Table Size</div>
                      <div className="grid grid-cols-3 gap-2">
                        {([2, 3, 4] as const).map((count) => {
                          const active = maxPlayers === count;
                          return (
                            <button
                              key={count}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setMaxPlayers(count);
                                if (!getSeatOrderForMaxPlayers(count).includes(preferredSeat)) {
                                  setPreferredSeat(getSeatOrderForMaxPlayers(count)[0]);
                                }
                              }}
                              className={`min-h-[38px] rounded-xl border py-1.5 text-xs font-bold tabular-nums transition-all cursor-pointer ${
                                active
                                  ? 'border-[#123828] bg-[#123828] text-[#f8f5ec] shadow-sm'
                                  : 'border-[#1d2e26]/12 bg-white text-[#3f3429] hover:border-[#1d2e26]/25 hover:bg-[#f5f0e5]'
                              }`}
                            >
                              {count} Players
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Preferred Color Picker with ShapeGlyph for accessibility */}
                    <div>
                      <div className="mb-1 text-xs font-bold text-[#3f3429]">Choose your color</div>
                      <div
                        className={`grid gap-2 ${
                          maxPlayers === 2
                            ? 'grid-cols-2'
                            : maxPlayers === 3
                            ? 'grid-cols-3'
                            : 'grid-cols-4'
                        }`}
                      >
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
                              className={`relative flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                                selected
                                  ? 'border-[#123828] bg-[#eaf4ee] text-[#123828] ring-2 ring-[#123828]/15 shadow-sm'
                                  : 'border-[#1d2e26]/12 bg-white text-[#5a4e40] hover:border-[#1d2e26]/25 hover:bg-[#f7f3ea]'
                              }`}
                            >
                              {selected && (
                                <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#123828] text-white">
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </span>
                              )}
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white shadow-[0_2px_6px_rgba(0,0,0,0.22)]"
                                style={{ backgroundColor: palette.primary, color: palette.textOnPrimary }}
                              >
                                <ShapeGlyph color={color} size={11} fill="currentColor" />
                              </span>
                              <span className="truncate">{palette.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Group Code Ticket */}
                    <div className="rounded-2xl border border-dashed border-[#186a46]/30 bg-[#f2f7f3] px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold tracking-[0.12em] text-[#4e6c5c] uppercase">
                            Your group code
                          </div>
                          <div className="mt-0.5 font-mono text-base font-bold tracking-[0.2em] text-[#103324] tabular-nums">
                            {preferredRoomCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleChangeGroupCode}
                          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-[#b9cec0] bg-white px-2.5 py-1 text-xs font-bold text-[#1f5539] shadow-sm transition-colors hover:bg-[#e8f3ec] cursor-pointer"
                          title="Generate a new group code"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          New code
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-[#5c7065]">
                        Saved on this device so your group can reuse it anytime.
                      </p>
                    </div>

                    {/* Primary + Secondary CTAs */}
                    <div className="space-y-2 pt-0.5">
                      <button
                        type="button"
                        disabled={!socketConnected || isBusy}
                        onClick={() => handleCreateRoom(false, false)}
                        className="group flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#174a35] to-[#0f3425] px-4 py-2.5 text-sm font-bold text-[#f8f6ef] shadow-[0_8px_20px_rgba(15,52,37,0.3)] transition-all hover:from-[#1c5940] hover:to-[#133f2d] active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                      >
                        <span>{socketConnected ? 'Create room' : 'Connecting…'}</span>
                        {socketConnected && (
                          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={!socketConnected || isBusy}
                        onClick={() => handleCreateRoom(true, true)}
                        className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#1d2e26]/16 bg-white px-4 py-2 text-xs font-bold text-[#1e2e26] transition-colors hover:bg-[#f2ece0] active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                      >
                        <Bot className="h-4 w-4 text-[#187048]" />
                        Play instantly with computer players
                      </button>
                    </div>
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
                        className="mb-1.5 block text-xs font-bold text-[#3f3429]"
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
                        className="min-h-[52px] w-full rounded-xl border border-[#1d2e26]/16 bg-white px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.25em] uppercase text-[#12261f] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-[#8e8070] transition-colors focus:border-[#186a46] focus:outline-none focus:ring-2 focus:ring-[#186a46]/20"
                      />
                      <p className="mt-2 text-center text-[11px] text-[#6a5c4c]">
                        Ask your host for the 6-character code or tap their invite link.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={!socketConnected || isBusy}
                      className="group flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#174a35] to-[#0f3425] px-4 py-3 text-sm font-bold text-[#f8f6ef] shadow-[0_8px_20px_rgba(15,52,37,0.3)] transition-all hover:from-[#1c5940] hover:to-[#133f2d] active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                    >
                      <span>{socketConnected ? 'Join game' : 'Connecting…'}</span>
                      {socketConnected && (
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      )}
                    </button>
                  </form>
                )}
              </section>
            </div>
          </main>

          <footer className="relative z-10 shrink-0 px-4 pt-1 pb-2.5 text-center text-[11px] font-medium text-[#95b5a7]">
            Play together across phones, tablets, and desktops · No sign-in required
          </footer>
        </div>
      )}

      {/* ==================== WAITING LOBBY ==================== */}
      {roomState && roomState.status === 'LOBBY' && (
        <div className="screen-scroll relative z-10 flex min-h-0 flex-1 flex-col">
          {/* Lobby Header */}
          <header className="mx-auto flex w-full max-w-[1240px] shrink-0 items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-6 lg:px-10">
            <BrandMark size="sm" />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNetworkOpen(true)}
                className="hud-pill flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#f3c85b] hover:bg-[#163f31] cursor-pointer"
              >
                <Wifi className="h-4 w-4" />
                <span className="hidden sm:inline">Same Wi-Fi</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                title="Mute (M)"
                className="hud-pill flex h-9 w-9 items-center justify-center rounded-xl text-[#e2d6bc] hover:bg-[#163f31] cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="hud-pill flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-rose-200 hover:bg-rose-950/60 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Leave</span>
              </button>
            </div>
          </header>

          <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-center px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
            <div className="grid w-full items-center gap-6 lg:grid-cols-[minmax(0,1fr)_430px] lg:gap-10">
              {/* Desktop Live Board Preview */}
              <div className="hidden lg:flex w-full min-w-0 items-center justify-center">
                <div className="board-showcase w-full max-w-[540px]">
                  <div
                    ref={boardSlotRef}
                    className="flex aspect-square w-full items-center justify-center"
                  >
                    <LudoBoard
                      players={roomState.players}
                      mySeat={mySeat}
                      turnIndex={roomState.turnIndex}
                      validTokens={[]}
                      canSelectToken={false}
                      onSelectToken={() => {}}
                      sizePx={boardPx > 0 ? Math.min(boardPx, 520) : undefined}
                    />
                  </div>
                </div>
              </div>

              {/* Elevated Waiting Lobby Card */}
              <section
                aria-label="Room lobby"
                className="parchment-panel mx-auto w-full max-w-md p-5 text-[#18231e] sm:p-6"
              >
                {/* Room Code Ticket */}
                <div className="rounded-2xl border border-[#123828]/12 bg-gradient-to-br from-[#eff5f1] to-[#e6efe9] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-extrabold tracking-[0.16em] text-[#4e6c5c] uppercase">
                        Room Code
                      </div>
                      <div className="mt-0.5 font-mono text-3xl font-bold tracking-[0.18em] text-[#0f3425] tabular-nums">
                        {roomState.roomId}
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#123828] shadow-sm tabular-nums">
                      <Users className="h-3.5 w-3.5 text-[#187048]" />
                      {roomState.players.length}/{roomState.maxPlayers}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#4d6256]">
                    Share this code or invite link so friends can join your table.
                  </p>

                  {/* Action button bar that fits cleanly on mobile screens */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={shareRoomInvite}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#123828] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#1a4c37] cursor-pointer"
                    >
                      {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                      {copiedInvite ? 'Shared!' : 'Share'}
                    </button>
                    <button
                      type="button"
                      onClick={copyRoomCode}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#123828]/15 bg-white px-3 py-1.5 text-xs font-bold text-[#12261f] transition-colors hover:bg-[#f2ece0] cursor-pointer"
                    >
                      {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedCode ? 'Copied' : 'Code'}
                    </button>
                    <button
                      type="button"
                      onClick={copyRoomLink}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#123828]/15 bg-white px-3 py-1.5 text-xs font-bold text-[#12261f] transition-colors hover:bg-[#f2ece0] cursor-pointer"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedLink ? 'Copied' : 'Link'}
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-bold text-[#3f3429]">Choose your color</span>
                    <span className="text-[11px] font-semibold text-[#5d6e64]">
                      {roomState.players.length < 2
                        ? 'Need 1 more to start'
                        : 'Ready to play'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e4ddd0]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#187048] to-[#f3c85b] transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (roomState.players.length / roomState.maxPlayers) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Seat Roster */}
                <div className="mt-3 space-y-2">
                  {seatSlots.map((seat) => {
                    const p = roomState.players.find((pl) => pl.seat === seat);
                    const color = SEAT_COLORS[seat];
                    const palette = PLAYER_PALETTES[color];
                    const isMine = p?.seat === mySeat;

                    return (
                      <div
                        key={seat}
                        className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 transition-all ${
                          isMine
                            ? 'border-[#123828]/30 bg-[#eef6f1] shadow-sm'
                            : p
                            ? 'border-[#1d2e26]/12 bg-white'
                            : 'border-dashed border-[#1d2e26]/18 bg-[#faf7f0]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm"
                            style={{
                              backgroundColor: p ? palette.primary : palette.yardBg,
                              color: p ? palette.textOnPrimary : palette.deep,
                              border: `1.5px solid ${palette.primary}`,
                            }}
                          >
                            <ShapeGlyph color={color} size={14} fill="currentColor" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`truncate text-sm font-bold ${
                                  p ? 'text-[#18231e]' : 'text-[#7f6f5e]'
                                }`}
                              >
                                {p ? p.name : `Open ${COLOR_LABELS[color]}`}
                              </span>
                              {p?.isHost && (
                                <Crown className="h-3.5 w-3.5 shrink-0 text-[#b88416]" />
                              )}
                              {p?.isBot && (
                                <Bot className="h-3.5 w-3.5 shrink-0 text-[#187048]" />
                              )}
                            </div>
                            <div className="text-[11px] font-medium text-[#5f5244]">
                              {p
                                ? isMine
                                  ? `${palette.name} · You`
                                  : p.isBot
                                  ? `${palette.name} · Computer`
                                  : p.connected
                                  ? `${palette.name} · Ready`
                                  : `${palette.name} · Reconnecting`
                                : 'Open seat'}
                            </div>
                          </div>
                        </div>

                        {isHost && p?.isBot && (
                          <button
                            type="button"
                            onClick={() => handleRemoveBot(seat)}
                            aria-label={`Remove ${p.name}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-rose-700 transition-colors hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                        {!p && mySeat !== null && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleChooseSeat(seat)}
                              className="min-h-[34px] rounded-xl border border-[#187048]/25 bg-[#ecf7f0] px-2.5 py-1 text-xs font-bold text-[#145b39] transition-colors hover:bg-[#d8eee0] cursor-pointer"
                            >
                              Switch
                            </button>
                            {isHost && (
                              <button
                                type="button"
                                onClick={handleAddBot}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#1d2e26]/16 bg-white px-2.5 py-1 text-xs font-bold text-[#18231e] transition-colors hover:bg-[#f0eadc] cursor-pointer"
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

                {/* Start Game Footer */}
                <div className="mt-5 space-y-2.5">
                  {isHost ? (
                    <button
                      type="button"
                      disabled={roomState.players.length < 2}
                      onClick={handleStartGame}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#174a35] to-[#0f3425] px-4 py-3 text-sm font-bold text-[#f8f6ef] shadow-[0_8px_20px_rgba(15,52,37,0.3)] transition-all hover:from-[#1c5940] hover:to-[#133f2d] active:scale-[0.99] disabled:opacity-45 cursor-pointer"
                    >
                      <span>
                        {roomState.players.length < 2
                          ? 'Add 1 more player or bot'
                          : 'Start Match'}
                      </span>
                      {roomState.players.length >= 2 && <ArrowRight className="h-4 w-4" />}
                    </button>
                  ) : (
                    <div className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#ebe4d4] px-4 py-2.5 text-center text-xs font-semibold text-[#4e3e2f]">
                      <span className="h-2 w-2 rounded-full bg-[#187048] animate-pulse" />
                      Waiting for host to start the match…
                    </div>
                  )}
                </div>
              </section>
            </div>
          </main>
        </div>
      )}

      {/* ==================== ACTIVE GAME (PLAYING / FINISHED) ==================== */}
      {roomState && roomState.status !== 'LOBBY' && (
        <main className="ludo-play-screen safe-pad relative z-10 flex h-full w-full flex-col overflow-hidden">
          {/* Sleek glassmorphic top HUD bar */}
          <header className="mx-auto flex w-full max-w-[1180px] shrink-0 items-center justify-between gap-2 pb-1.5 sm:pb-2">
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden sm:block">
                <BrandMark size="sm" />
              </div>
              <button
                type="button"
                onClick={copyRoomCode}
                className="hud-pill inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 font-mono text-xs font-bold tracking-wider text-[#f3c85b] hover:text-[#fde68a] cursor-pointer tabular-nums"
                title="Copy room code"
              >
                {roomState.roomId}
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>

            {/* Live Turn & Activity Pill (desktop / tablet header) */}
            <div className="hud-pill hidden sm:flex min-w-0 max-w-[440px] items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold text-[#eef5f0]">
              {activeTurnPlayer && activePalette && (
                <span
                  className="flex h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/40"
                  style={{ backgroundColor: activePalette.primary }}
                />
              )}
              <span className="truncate">
                {canIRoll
                  ? 'Your turn — tap your die'
                  : canISelectToken
                  ? 'Pick a highlighted token'
                  : activeTurnPlayer
                  ? roomState.recentLogs.length > 0
                    ? roomState.recentLogs[roomState.recentLogs.length - 1].text
                    : `${activeTurnPlayer.name}'s turn`
                  : 'Waiting…'}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoPlay((value) => !value)}
                aria-pressed={autoPlay}
                title="Auto Play: automatically choose a valid token after rolling"
                className={`flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all cursor-pointer ${
                  autoPlay
                    ? 'bg-emerald-300 text-[#0c261c] shadow-[0_0_20px_rgba(110,231,183,0.3)]'
                    : 'hud-pill text-[#e7dcc5] hover:bg-[#163f31]'
                }`}
              >
                <WandSparkles className="h-4 w-4" />
                <span className="hidden md:inline">Auto {autoPlay ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={shareRoomInvite}
                aria-label="Share this game"
                title="Share this game"
                className="hud-pill flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-[#f3c85b] hover:bg-[#163f31] cursor-pointer"
              >
                {copiedInvite ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                <span className="hidden md:inline">{copiedInvite ? 'Ready' : 'Share'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                title="Mute (M)"
                className="hud-pill flex h-9 w-9 items-center justify-center rounded-xl text-[#e7dcc5] hover:bg-[#163f31] cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                aria-label="Leave room"
                title="Leave room"
                className="hud-pill flex h-9 w-9 items-center justify-center rounded-xl text-rose-300 hover:bg-rose-950/70 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Mobile-only full-width Live Turn & Activity Pill (never crowds header) */}
          <div className="mb-1.5 flex sm:hidden shrink-0 justify-center">
            <div className="hud-pill flex max-w-full items-center gap-2 rounded-full px-3.5 py-1 text-[11px] font-semibold text-[#eef5f0]">
              {activeTurnPlayer && activePalette && (
                <span
                  className="flex h-2 w-2 shrink-0 rounded-full ring-2 ring-white/40"
                  style={{ backgroundColor: activePalette.primary }}
                />
              )}
              <span className="truncate">
                {canIRoll
                  ? 'Your turn — tap your die'
                  : canISelectToken
                  ? 'Pick a highlighted token'
                  : activeTurnPlayer
                  ? roomState.recentLogs.length > 0
                    ? roomState.recentLogs[roomState.recentLogs.length - 1].text
                    : `${activeTurnPlayer.name}'s turn`
                  : 'Waiting…'}
              </span>
            </div>
          </div>

          {/* Centered Classic 4-Corner Dice Pod Tabletop — pods hug board border tightly */}
          <div className="mx-auto flex min-h-0 flex-1 w-full flex-col items-center justify-center px-0 sm:px-3">
            {/* Hidden measuring box so boardPx uses max available square without pushing pods apart */}
            <div
              ref={boardSlotRef}
              className="pointer-events-none fixed inset-x-0 top-14 bottom-14 -z-10 mx-auto max-w-[calc(100%-16px)] sm:top-16 sm:bottom-16 sm:max-w-[calc(100%-48px)]"
              style={{ maxHeight: 'calc(100dvh - 14.5rem)' }}
              aria-hidden="true"
            />

            <div className="flex flex-col items-center justify-center gap-1">
              {/* TOP DICE POD ROW — flush against board top border */}
              <div
                className="flex shrink-0 items-center justify-between gap-2"
                style={{ width: boardPx > 0 ? boardPx : '100%', maxWidth: '100%' }}
              >
                <PlayerDicePod
                  seat={topLeftSeat}
                  player={topLeftPlayer}
                  side="left"
                  diceValue={diceBySeat[topLeftSeat]}
                  rollSeq={rollSeqBySeat[topLeftSeat]}
                  isCurrentTurn={roomState.turnIndex === topLeftSeat}
                  isMe={mySeat === topLeftSeat}
                  canRollHere={canIRoll && mySeat === topLeftSeat}
                  canSelectTokenHere={canISelectToken && mySeat === topLeftSeat}
                  awaitingAutoPass={roomState.awaitingAutoPass}
                  isWaitingForRoll={roomState.canRoll}
                  isHostViewer={isHost}
                  diceSizePx={boardPx >= 540 ? 52 : boardPx >= 360 ? 44 : 38}
                  onRoll={handleRollDice}
                  onFillWithBot={handleFillDisconnectedWithBot}
                />

                <PlayerDicePod
                  seat={topRightSeat}
                  player={topRightPlayer}
                  side="right"
                  diceValue={diceBySeat[topRightSeat]}
                  rollSeq={rollSeqBySeat[topRightSeat]}
                  isCurrentTurn={roomState.turnIndex === topRightSeat}
                  isMe={mySeat === topRightSeat}
                  canRollHere={canIRoll && mySeat === topRightSeat}
                  canSelectTokenHere={canISelectToken && mySeat === topRightSeat}
                  awaitingAutoPass={roomState.awaitingAutoPass}
                  isWaitingForRoll={roomState.canRoll}
                  isHostViewer={isHost}
                  diceSizePx={boardPx >= 540 ? 52 : boardPx >= 360 ? 44 : 38}
                  onRoll={handleRollDice}
                  onFillWithBot={handleFillDisconnectedWithBot}
                />
              </div>

              {/* HUGE CENTER LUDO BOARD */}
              <div className="flex shrink-0 items-center justify-center">
                <LudoBoard
                  players={roomState.players}
                  mySeat={mySeat}
                  turnIndex={roomState.turnIndex}
                  validTokens={roomState.validTokens}
                  canSelectToken={canISelectToken}
                  onSelectToken={handleMoveToken}
                  lastMove={roomState.lastMove}
                  sizePx={boardPx > 0 ? boardPx : 340}
                />
              </div>

              {/* BOTTOM DICE POD ROW — flush against board bottom border, current user at bottom-left */}
              <div
                className="flex shrink-0 items-center justify-between gap-2"
                style={{ width: boardPx > 0 ? boardPx : '100%', maxWidth: '100%' }}
              >
                <PlayerDicePod
                  seat={bottomLeftSeat}
                  player={bottomLeftPlayer}
                  side="left"
                  diceValue={diceBySeat[bottomLeftSeat]}
                  rollSeq={rollSeqBySeat[bottomLeftSeat]}
                  isCurrentTurn={roomState.turnIndex === bottomLeftSeat}
                  isMe={mySeat === bottomLeftSeat}
                  canRollHere={canIRoll && mySeat === bottomLeftSeat}
                  canSelectTokenHere={canISelectToken && mySeat === bottomLeftSeat}
                  awaitingAutoPass={roomState.awaitingAutoPass}
                  isWaitingForRoll={roomState.canRoll}
                  isHostViewer={isHost}
                  diceSizePx={boardPx >= 540 ? 52 : boardPx >= 360 ? 44 : 38}
                  onRoll={handleRollDice}
                  onFillWithBot={handleFillDisconnectedWithBot}
                />

                <PlayerDicePod
                  seat={bottomRightSeat}
                  player={bottomRightPlayer}
                  side="right"
                  diceValue={diceBySeat[bottomRightSeat]}
                  rollSeq={rollSeqBySeat[bottomRightSeat]}
                  isCurrentTurn={roomState.turnIndex === bottomRightSeat}
                  isMe={mySeat === bottomRightSeat}
                  canRollHere={canIRoll && mySeat === bottomRightSeat}
                  canSelectTokenHere={canISelectToken && mySeat === bottomRightSeat}
                  awaitingAutoPass={roomState.awaitingAutoPass}
                  isWaitingForRoll={roomState.canRoll}
                  isHostViewer={isHost}
                  diceSizePx={boardPx >= 540 ? 52 : boardPx >= 360 ? 44 : 38}
                  onRoll={handleRollDice}
                  onFillWithBot={handleFillDisconnectedWithBot}
                />
              </div>
            </div>
          </div>
        </main>
      )}

      {/* Opponent Left Modal */}
      {disconnectedTwoPlayerOpponent && roomState && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#04120d]/78 p-4 backdrop-blur-md">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="continue-with-bot-title"
            className="parchment-panel animate-modal-enter w-full max-w-md p-6 text-[#17251e] sm:p-7"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e6f3ea] text-[#17663e] ring-1 ring-[#17663e]/15">
              <Bot className="h-7 w-7" />
            </div>
            <h2
              id="continue-with-bot-title"
              className="mt-4 text-center text-2xl font-bold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Your opponent left
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-relaxed text-[#4f5f55]">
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
                className="min-h-[46px] w-full rounded-xl bg-gradient-to-b from-[#174a35] to-[#0f3425] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#0f3425]/25 transition-all hover:from-[#1c5940] hover:to-[#133f2d] disabled:opacity-60 cursor-pointer"
              >
                {isBusy ? 'Starting computer player…' : 'Yes, keep playing'}
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="min-h-[44px] w-full rounded-xl border border-[#d4ddd6] bg-white px-4 py-2.5 text-sm font-semibold text-[#3f4d45] transition-colors hover:bg-[#f2f5f2] cursor-pointer"
              >
                No, leave the game
              </button>
            </div>
          </section>
        </div>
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

      {/* Nearby invite options */}
      <NetworkModal
        open={networkOpen}
        roomId={roomState?.roomId ?? null}
        onClose={() => setNetworkOpen(false)}
      />
    </div>
  );
}
