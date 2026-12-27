'use client';
import {chapters,completedChapters} from '../lib/story';
import {Portrait} from './story';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Coins,
  Compass,
  Expand,
  Flag,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Moon,
  Swords,
  Trophy,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
  ChevronRight,
} from 'lucide-react';
import { resolveBossMusic, resolveLevelMusic } from '@/lib/music';
import { GameEngine } from '@/game/engine';
import { audioEngine } from '@/lib/audio';
import {
  DEFAULT_PREFERENCES,
  type CameraView,
  type Character,
  type Hud,
  type RunResult,
  type Scenario,
  type ScenarioAsset,
  type Track,
  type MusicTrack,
} from '@/lib/types';
import {
  POWERS,
  EFFECTIVENESS_LABELS,
  getPowerEffectiveness,
  type PowerId,
  type Power,
} from '@/lib/combat';
import {
  TIME_PERIODS,
  getCurrentDeviceTimeOfDay,
  type TimeOfDay,
} from '@/lib/environment';
import {
  DEFAULT_POWER_CHARGES, DEFAULT_LEVEL_PROGRESS,
  POWER_STORE_CATALOG,
  POWER_UNLOCK_COSTS,
  buyPowerCharges,
  unlockPowerWithCoins,
} from '@/lib/progression';
import type { LevelProgress } from '@/lib/types';
import { PowerStoreModal } from './power-store-modal';

const EMPTY_SCENARIO_ASSETS: ScenarioAsset[] = [];
const EMPTY_MUSIC: MusicTrack[] = [];
const EMPTY_POWERS: PowerId[] = [];

const BOSS_ELEMENT_META: Record<string, { label: string; icon: string }> = {
  nature: { label: 'Naturaleza', icon: '🌿' },
  earth: { label: 'Solar / Tierra', icon: '☀️' },
  cosmic: { label: 'Vacío Cósmico', icon: '🌌' },
  tech: { label: 'Cibernético', icon: '⚡' },
  ice: { label: 'Glacial', icon: '❄️' },
  fire: { label: 'Magma', icon: '🔥' },
};

const BOSS_ARCHETYPE_ICONS: Record<string, string> = {
  treant: '🌲',
  sphinx: '🦁',
  void_dragon: '🐉',
  cyber_titan: '🤖',
  frost_behemoth: '❄️',
  magma_dragon: '🌋',
  custom: '👾',
};

export function GameView({
  track,
  scenario,
  scenarioAssets = EMPTY_SCENARIO_ASSETS,
  character,
  actors,
  reduced,
  initialCameraView = 'side',
  initialPowerId = 'flame_burst',
  timeOfDayPref = 'realtime',
  musicLibrary = EMPTY_MUSIC,
  cumulativePowers = EMPTY_POWERS,
  preferences,
  onClose,
  onResult,
  onNextLevel,
  sessionId = track.id,
  sequenceIndex = 0,
  autoStart = false,
  hasNextLevel = false,
  campaign = false,
  progress=DEFAULT_LEVEL_PROGRESS,
  onProgressChange=()=>{},
}: {
  track: Track;
  scenario?: Scenario;
  scenarioAssets?: ScenarioAsset[];
  character: Character;
  actors?:Character[];
  reduced: boolean;
  initialCameraView?: CameraView;
  initialPowerId?: PowerId;
  timeOfDayPref?: 'realtime' | TimeOfDay;
  musicLibrary?: MusicTrack[];
  cumulativePowers?: PowerId[];
  preferences?: import('@/lib/types').Preferences;
  onClose: () => void;
  onResult: (r: RunResult) => Promise<void>;
  sessionId?: string;
  sequenceIndex?: number;
  autoStart?: boolean;
  hasNextLevel?: boolean;
  campaign?: boolean;
  onNextLevel?: (selectedPower: PowerId, cumulative: PowerId[]) => void;
  progress?: LevelProgress;
  onProgressChange?: (next: LevelProgress) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    engine = useRef<GameEngine | null>(null),
    containerRef = useRef<HTMLDivElement>(null),
    touch = useRef({
      x: 0,
      y: 0,
      time: 0,
      pointerId: -1,
      swipingHorizontal: false,
      chargeStarted: false,
      chargeTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    });

  const movementInputs = useRef(new Map<string, -1 | 1>());
  const moveInput = (id: string, direction?: -1 | 1) => {
    if (direction === undefined) movementInputs.current.delete(id);
    else movementInputs.current.set(id, direction);
    const sum = [...movementInputs.current.values()].reduce<number>((total, value) => total + value, 0);
    engine.current?.setMoveAxis(Math.sign(sum) as -1 | 0 | 1);
  };
  const clearMovement = () => { activeJoystickPointerId.current=null;activeFirePointerId.current=null;gestureUsed.current=false;movementInputs.current.clear(); engine.current?.setMoveAxis(0); };

  // Pre-World Power Selection state
  const [selectedPower, setSelectedPower] = useState<PowerId>(initialPowerId);
  const [hasConfirmedPower, setHasConfirmedPower] = useState(autoStart);
  const [currentZoom, setCurrentZoom] = useState<number>(preferences?.cameraZoom ?? 1);
  const [currentScale, setCurrentScale] = useState<number>(character.scale ?? 1.0);
  const [powerToast, setPowerToast] = useState<string>('');
  const [audioMessage, setAudioMessage] = useState('');
  const lastCollectedCount = useRef(0);
  const powerToastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Tablet dynamic touch indicators:
  // Left half: Virtual joystick appears wherever touch begins
  // Right half: Fire button appears wherever touch begins
  const gestureUsed=useRef(false);
  const activeJoystickPointerId = useRef<number | null>(null);
  const activeFirePointerId = useRef<number | null>(null);
  const joystickStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  // Same as joystickStart but in viewport coords, for absolutely-positioned overlays.
  const joystickStartView = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchDownTime = useRef<number>(0);

  const [joystickTouch, setJoystickTouch] = useState<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const [fireTouch, setFireTouch] = useState<{
    active: boolean;
    pointerId: number;
    x: number;
    y: number;
  } | null>(null);

  // Auto-progression modal state (shown only on victory)
  const [showAutoNextModal, setShowAutoNextModal] = useState<boolean>(false);
  const [showStore, setShowStore] = useState<boolean>(false);
  const [completedResult, setCompletedResult] = useState<RunResult | null>(null);
  const [countdown, setCountdown] = useState(3);
  const transitioned = useRef(false);

  // Bazar de Poderes: keep mutable handles so callbacks always see latest progress.
  const progressRef = useRef<LevelProgress>(progress);
  progressRef.current = progress;
  const handleProgressChange = (next: LevelProgress) => {
    progressRef.current = next;
    onProgressChange(next);
  };
  const handleBuyCharges = (powerId: PowerId, amount: number, cost: number) => {
    const res = buyPowerCharges(progressRef.current, powerId, amount, cost);
    if (res.success) {
      // Push the new charges into the live simulation immediately so the
      // player can fire without restarting the run.
      const fresh = res.progress.powerCharges?.[powerId] ?? 0;
      const sim = engine.current?.simulation as any | undefined;
      sim?.powerCharges?.set?.(powerId as any, fresh);
      handleProgressChange(res.progress);
      setPowerToast(`¡+${amount} cargas de ${POWERS[powerId]?.icon ?? powerId}!`);
      clearTimeout(powerToastTimer.current);
      powerToastTimer.current = setTimeout(() => setPowerToast(''), 2400);
    } else {
      setPowerToast(res.reason ?? 'Monedas insuficientes');
      clearTimeout(powerToastTimer.current);
      powerToastTimer.current = setTimeout(() => setPowerToast(''), 2400);
    }
  };
  const handleUnlockPower = (powerId: PowerId, cost: number) => {
    const res = unlockPowerWithCoins(progressRef.current, powerId, cost);
    if (res.success) {
      const sim = engine.current?.simulation as any | undefined;
      sim?.collectedPowers?.add?.(powerId as any);
      handleProgressChange(res.progress);
      setPowerToast(`¡${POWERS[powerId]?.icon ?? ''} ${POWERS[powerId]?.name ?? powerId} desbloqueado!`);
      clearTimeout(powerToastTimer.current);
      powerToastTimer.current = setTimeout(() => setPowerToast(''), 2400);
    } else {
      setPowerToast(res.reason ?? 'Monedas insuficientes');
      clearTimeout(powerToastTimer.current);
      powerToastTimer.current = setTimeout(() => setPowerToast(''), 2400);
    }
  };
  const [result, setResult] = useState<RunResult | null>(null),
    [round, setRound] = useState(0),
    [saved, setSaved] = useState(''),
    [isFullscreen, setIsFullscreen] = useState(false);
  const chapterIndex=Math.floor(sequenceIndex/3);
  const story=campaign?chapters[chapterIndex]:undefined;
  const memory=story && sequenceIndex%3===2;
  const scene=story && actors ? <section className="pili-scene">
    <div className="story-party">{[character,actors[1],actors[sequenceIndex%3===1?2:3+chapterIndex]].map((actor,i)=><Portrait actor={actor} key={i}/>)}</div>
    <strong>{story[0]} · {story[1]}</strong>
    <p><b>{actors[1].name}</b> · {sequenceIndex%3===2 && result?.won ? (completedChapters(progress)>chapterIndex?story[4]:'Completa las pistas anteriores para reunir este recuerdo.') : sequenceIndex%3===2?'Vence al guardián y cruza la meta para recuperar el recuerdo.':story[2+sequenceIndex%3]}</p>
    {track.hint && <div className="mission-copy">{result ? (result.crystals===3?'◆ ◆ ◆  ¡Las tres luces!': 'Cristales · '+(result.crystals??0)+'/3') : '◆ Reúne 3 cristales para activar el escudo'}</div>}
  </section>:null;
  const continueLevel = () => {
    if (transitioned.current || !hasNextLevel || !completedResult) return;
    transitioned.current = true;
    setShowAutoNextModal(false);
    const collected = Array.from(new Set([...cumulativePowers, ...(completedResult.collectedPowers ?? [])])) as PowerId[];
    nextLevelHandler.current?.(selectedPower, collected);
  };
  useEffect(() => {
    if (!showAutoNextModal || !hasNextLevel || memory || (!!actors&&saved!=='Carrera guardada') || saved==='Error al guardar') return;
    const deadline = performance.now() + 3000;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      setCountdown(remaining);
      if (remaining === 0) continueLevel();
    }, 100);
    return () => clearInterval(timer);
  }, [showAutoNextModal, hasNextLevel, completedResult,memory,saved]);

  // Compute active TimeOfDay (Real-Time vs Predefined)
  const resolvedTimeOfDay: TimeOfDay = useMemo(() => {
    if (timeOfDayPref === 'realtime') {
      return getCurrentDeviceTimeOfDay().timeOfDay;
    }
    return timeOfDayPref || 'morning';
  }, [timeOfDayPref]);

  const [hud, setHud] = useState<Hud>({
    distance: 0,
    coins: 0,
    time: 0,
    progress: 0,
    shield: 0,
    boost: 0,
    lives: 3,
    energy: 100,
    maxEnergy: 100,
    height: 0,
    velocity: 0,
    speed: 290,
    hurt: 0,
    shake: 0,
    cameraView: initialCameraView,
    phase: 'PLAYING',
  });

  const completedSession = useRef<{ track: Track; round: number } | null>(null);
  const nextLevelHandler = useRef(onNextLevel);
  nextLevelHandler.current = onNextLevel;
  const resultHandler = useRef(onResult);
  resultHandler.current = onResult;

  // Toggle true browser fullscreen for standalone arcade feeling
  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (containerRef.current?.requestFullscreen) {
          await containerRef.current.requestFullscreen();
        } else if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        setIsFullscreen(true);
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        }
        setIsFullscreen(false);
      }
    } catch {
      // Fallback for browsers with strict permissions
      setIsFullscreen((prev) => !prev);
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  useEffect(() => {
    if (!hasConfirmedPower) return; // Wait until player selects power on pre-world screen
    if (completedSession.current?.track === track && completedSession.current.round === round) return;

    let isDisposed = false;
    let gameInstance: GameEngine | null = null;
    lastCollectedCount.current = 0;

    const setupEngine = async () => {
      const levelMusicBuffer = resolveLevelMusic(track, musicLibrary, preferences, sequenceIndex);
      const bossMusicBuffer = resolveBossMusic(track, musicLibrary);
      if (track.levelMusicId && !levelMusicBuffer) setAudioMessage('La música asignada al nivel ya no está disponible. Se usará la música de respaldo.');
      if (track.bossMusicId && bossMusicBuffer?.id !== track.bossMusicId) setAudioMessage('La música asignada al jefe ya no está disponible. Se usará The Last Harpsichord.');

      if (isDisposed) return;

      // Snapshot the starting charges so the run is repeatable.
      const startingCharges: Record<string, number> = {
        ...(progressRef.current.powerCharges ?? DEFAULT_POWER_CHARGES),
      };

      const game = new GameEngine(
        canvas.current!,
        track,
        character,
        reduced,
        (h) => {
          setHud(h);
          if (h.phase !== 'PLAYING') clearMovement();
          // Check for new power collections
          if (h.collectedPowers && h.collectedPowers.length > lastCollectedCount.current) {
            lastCollectedCount.current = h.collectedPowers.length;
            const latest = h.collectedPowers[h.collectedPowers.length - 1] as PowerId;
            const pObj = POWERS[latest];
            if (pObj) {
              setPowerToast(`¡Poder recogido: ${pObj.name}! ${pObj.icon}`);
              clearTimeout(powerToastTimer.current);
              powerToastTimer.current = setTimeout(() => setPowerToast(''), 3200);
            }
          }
        },
        (r) => {
          completedSession.current = { track, round };
          setResult(r);
          if(!campaign){
            void resultHandler.current(r).then(()=>setSaved(actors?'Partida libre · sin cambios en la campaña':'Carrera guardada')).catch(()=>setSaved('Error al guardar'));
            return;
          }
          setSaved('Guardando carrera…');
          // Persist live power charges to progress so the next run picks them up.
          try {
            const liveCharges = Object.fromEntries(
              (game.simulation as any).powerCharges as Map<string, number>,
            ) as Record<string, number>;
            const liveUnlocked = Array.from(
              (game.simulation as any).collectedPowers as Set<string>,
            ) as PowerId[];
            handleProgressChange({
              ...progressRef.current,
              powerCharges: { ...progressRef.current.powerCharges, ...liveCharges },
              unlockedPowers: Array.from(
                new Set([...(progressRef.current.unlockedPowers ?? []), ...liveUnlocked]),
              ) as PowerId[],
            });
          } catch {
            /* non-fatal */
          }
          void resultHandler
            .current(r)
            .then(() => { if (!isDisposed) setSaved('Carrera guardada'); })
            .catch(() => { if (!isDisposed) setSaved('Error al guardar'); });

          if (r.won && hasNextLevel && nextLevelHandler.current) {
            setCompletedResult(r);
            setCountdown(3);
            transitioned.current = false;
            setSelectedPower(game.simulation.activePowerId);
            setShowAutoNextModal(true);
          }
        },
        initialCameraView,
        scenario,
        scenarioAssets,
        selectedPower,
        resolvedTimeOfDay,
        currentScale,
        currentZoom,
        cumulativePowers,
        levelMusicBuffer,
        bossMusicBuffer,
        setAudioMessage,
        startingCharges,
        preferences?.assist,
        campaign?actors?.[1]:undefined,
      );

      gameInstance = game;
      engine.current = game;
      game.start();
    };

    void setupEngine();

    const key = (event: KeyboardEvent) => {
      // Don't intercept typing in input fields
      if (
        event.target instanceof HTMLElement &&
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)
      ) {
        return;
      }

      if (['KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight'].includes(event.code)) {
        event.preventDefault();
        moveInput(event.code, ['KeyA', 'ArrowLeft'].includes(event.code) ? -1 : 1);
        return;
      }
      const isSpace = event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar';

      // Always blur any button or activeElement if Space is pressed so it NEVER activates a button's onClick
      if (isSpace) {
        if (
          document.activeElement instanceof HTMLElement &&
          document.activeElement !== canvas.current
        ) {
          document.activeElement.blur();
        }
        if (canvas.current && document.activeElement !== canvas.current) {
          canvas.current.focus();
        }
      }

      if (event.repeat && !isSpace) return;

      // Jump / Vertical Spring leap (Space, ArrowUp, W)
      if (isSpace || ['ArrowUp', 'w', 'W'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        if (event.stopImmediatePropagation) event.stopImmediatePropagation();
        engine.current?.jump();
      }
      // Slide / Fast Air Drop (ArrowDown, S)
      else if (
        ['ArrowDown', 's', 'S'].includes(event.key) ||
        event.code === 'ArrowDown' ||
        event.code === 'KeyS'
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (event.stopImmediatePropagation) event.stopImmediatePropagation();
        engine.current?.slide();
      }
      // Power Attack (E, J, X, or KeyQ) - Instant Tap Fire + Mega Man Buster Charging
      else if (
        ['e', 'E', 'j', 'J', 'x', 'X', 'q', 'Q'].includes(event.key) ||
        event.code === 'KeyE' ||
        event.code === 'KeyJ' ||
        event.code === 'KeyX' ||
        event.code === 'KeyQ'
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          engine.current?.startChargePower();
        }
      }
      // Camera perspective switch: First-person vs 3D side view
      else if (
        ['c', 'C', 'v', 'V'].includes(event.key) ||
        event.code === 'KeyC' ||
        event.code === 'KeyV'
      ) {
        event.preventDefault();
        event.stopPropagation();
        engine.current?.toggleCameraView();
      }
      // Camera Zoom Shortcuts: '+' or '=' to zoom in, '-' or '_' to zoom out
      else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        event.stopPropagation();
        setCurrentZoom((z) => {
          const next = Math.min(2.0, Number((z + 0.1).toFixed(1)));
          engine.current?.setCameraZoom(next);
          return next;
        });
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        event.stopPropagation();
        setCurrentZoom((z) => {
          const next = Math.max(0.6, Number((z - 0.1).toFixed(1)));
          engine.current?.setCameraZoom(next);
          return next;
        });
      }
      // Fullscreen quick shortcut (ONLY on F)
      else if (['f', 'F'].includes(event.key) || event.code === 'KeyF') {
        event.preventDefault();
        event.stopPropagation();
        void toggleFullscreen();
      }
      // Pause
      else if (['Escape', 'p', 'P'].includes(event.key) || event.code === 'KeyP') {
        event.preventDefault();
        event.stopPropagation();
        clearMovement();
        engine.current?.pause();
      }
    };

    const keyup = (event: KeyboardEvent) => {
      if (movementInputs.current.has(event.code)) moveInput(event.code);
      if (
        ['e', 'E', 'j', 'J', 'x', 'X', 'q', 'Q'].includes(event.key) ||
        ['KeyE', 'KeyJ', 'KeyX', 'KeyQ'].includes(event.code)
      ) {
        engine.current?.releaseChargePower();
      }
    };
    const hidden = () => {
      if (document.hidden) clearMovement();
      if (document.hidden && engine.current?.simulation.phase === 'PLAYING') engine.current.pause();
    };

    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', keyup, true);
    window.addEventListener('blur', clearMovement);
    document.addEventListener('visibilitychange', hidden);

    return () => {
      isDisposed = true;
      clearTimeout(powerToastTimer.current);
      if (gameInstance) gameInstance.destroy();
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', keyup, true);
      window.removeEventListener('blur', clearMovement);
      movementInputs.current.clear();
      document.removeEventListener('visibilitychange', hidden);
    };
  // A run owns a snapshot of its inputs. Only an explicit session/retry starts an engine.
  }, [sessionId, round, hasConfirmedPower]);
  const retry = () => {
    transitioned.current = false;
    setShowAutoNextModal(false);
    setCompletedResult(null);
    setResult(null);
    setSaved('');
    // Clear any leftover dynamic touch indicators so the fire/joystick circles
    // don't persist into the next run when the player releases mid-game.
    setJoystickTouch(null);
    setFireTouch(null);
    activeJoystickPointerId.current = null;
    activeFirePointerId.current = null;
    setRound((n) => n + 1);
  };

  const isLowHealth = hud.lives <= 1;

  return (
    <div
      ref={containerRef}
      className={`standalone-arcade-wrapper ${isFullscreen ? 'arcade-fullscreen-active' : ''}`}
    >
      <section className="game-page" aria-label="Carrera en curso">
        {/* Game Title Bar (hidden or integrated in fullscreen) */}
        <div className="section-heading game-title-heading">
          <div>
            <p className="eyebrow">
              MODO SPEEDRUN ·{' '}
              {hud.cameraView === 'first_person' ? '1ª PERSONA (3D)' : 'VISTA LATERAL 3D'}
            </p>
            <h1>{track.name}</h1>
          </div>
          <div className="game-top-controls">
            <button
              className="arcade-control-btn"
              tabIndex={-1}
              onPointerDown={(e) => e.currentTarget.blur()}
              onClick={(e) => {
                e.currentTarget.blur();
                canvas.current?.focus();
                engine.current?.toggleCameraView();
              }}
              aria-label="Alternar cámara 1ª persona / lateral"
              title="Cambiar perspectiva (Tecla C o V)"
            >
              <Camera size={18} />
              <span>{hud.cameraView === 'first_person' ? '3D 1ª Persona' : '3D Lateral'}</span>
            </button>
            <button
              className="arcade-control-btn"
              tabIndex={-1}
              onPointerDown={(e) => e.currentTarget.blur()}
              onClick={(e) => {
                e.currentTarget.blur();
                canvas.current?.focus();
                void toggleFullscreen();
              }}
              aria-label={
                isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa (Modo Videojuego)'
              }
              title="Pantalla Completa (Tecla F)"
            >
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              <span>{isFullscreen ? 'Ventana' : 'Pantalla Completa'}</span>
            </button>
            <button
              className="icon-button"
              tabIndex={-1}
              onPointerDown={(e) => e.currentTarget.blur()}
              onClick={(e) => {
                e.currentTarget.blur();
                onClose();
              }}
              aria-label="Salir de la carrera"
            >
              <X />
            </button>
          </div>
        </div>

        <div className={`game-stage ${hud.hurt > 0 ? 'screen-hit' : ''}`}>
          <canvas
            ref={canvas}
            className="game-canvas"
            style={{ touchAction: 'none', userSelect: 'none' }}
            tabIndex={0}
            aria-label="Juego: espacio o flecha arriba para saltar; flecha abajo para deslizar; C para cámara; P para pausar"
            onPointerDown={(e) => {
              void audioEngine.unlock();
              if (e.pointerType === 'mouse') return;
              try {
                (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
              } catch {}
              const rect = e.currentTarget.getBoundingClientRect();
              // Viewport coords (for fixed-positioned overlays).
              const viewX = e.clientX;
              const viewY = e.clientY;
              // Canvas-local coords (for input split-half detection and delta math).
              const localX = viewX - rect.left;
              const localY = viewY - rect.top;
              const isLeftHalf = localX <= rect.width / 2;

              if (isLeftHalf) {
                // Left half: start tracking virtual joystick gesture
                if(activeJoystickPointerId.current!==null)return;
                gestureUsed.current=false;
                activeJoystickPointerId.current = e.pointerId;
                joystickStart.current = { x: localX, y: localY };
                joystickStartView.current = { x: viewX, y: viewY };
                // Keep visual hidden until player actually drags beyond deadzone
              } else {
                // Right half: Dynamic Fire Button appears on touch & starts charging
                activeFirePointerId.current = e.pointerId;
                touchDownTime.current = performance.now();
                setFireTouch({
                  active: true,
                  pointerId: e.pointerId,
                  x: viewX,
                  y: viewY,
                });
                // Begin accumulating charge for holding (buster charge)
                engine.current?.startChargePower();
              }
            }}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse') return;
              const rect = e.currentTarget.getBoundingClientRect();
              const viewX = e.clientX;
              const viewY = e.clientY;
              const localX = viewX - rect.left;
              const localY = viewY - rect.top;

              // Handle left half virtual joystick drag
              if (activeJoystickPointerId.current === e.pointerId) {
                const dx = localX - joystickStart.current.x;
                const dy = localY - joystickStart.current.y;
                const dist = Math.hypot(dx, dy);

                // Only show the joystick visual once the player drags past an 8px deadzone
                if (dist > 8) {
                  setJoystickTouch({
                    active: true,
                    pointerId: e.pointerId,
                    startX: joystickStartView.current.x,
                    startY: joystickStartView.current.y,
                    curX: viewX,
                    curY: viewY,
                  });
                }

                // Horizontal movement (moveAxis)
                if (Math.abs(dx) > 18) {
                  moveInput(`joystick:${e.pointerId}`, dx < 0 ? -1 : 1);
                } else {
                  moveInput(`joystick:${e.pointerId}`);
                }

                // Vertical swipe gesture on joystick: Up = Jump, Down = Slide
                if(gestureUsed.current)return;
                if (dy < -35 && Math.abs(dy) > Math.abs(dx) * 1.1) {
                  gestureUsed.current=true;
                  engine.current?.jump();
                } else if (dy > 35 && Math.abs(dy) > Math.abs(dx) * 1.1) {
                  gestureUsed.current=true;
                  engine.current?.slide();
                }
              }

              // Handle right half fire indicator drag/position
              if (activeFirePointerId.current === e.pointerId) {
                setFireTouch((prev) =>
                  prev ? { ...prev, x: viewX, y: viewY } : null
                );
              }
            }}
            onPointerUp={(e) => {
              void audioEngine.unlock();
              if (e.pointerType === 'mouse') return;
              try {
                (e.target as HTMLElement)?.releasePointerCapture?.(e.pointerId);
              } catch {}

              // Clear Left Joystick if this pointer released
              if (activeJoystickPointerId.current === e.pointerId) {
                const rect = e.currentTarget.getBoundingClientRect();
                const localX = e.clientX - rect.left;
                const localY = e.clientY - rect.top;
                const dist = Math.hypot(localX - joystickStart.current.x, localY - joystickStart.current.y);
                // If it was a quick tap without drag, interpret as jump
                if (!gestureUsed.current && dist < 8) {
                  engine.current?.jump();
                }
                activeJoystickPointerId.current = null;
                moveInput(`joystick:${e.pointerId}`);
                setJoystickTouch(null);
              }

              // Clear Right Fire Button if this pointer released
              if (activeFirePointerId.current === e.pointerId) {
                activeFirePointerId.current = null;
                setFireTouch(null);
                const holdDuration = performance.now() - touchDownTime.current;
                const ratio = engine.current?.simulation.powerChargeRatio ?? 0;
                if (holdDuration >= 180 || ratio >= 0.15) {
                  // Release the charged buster projectile
                  engine.current?.releaseChargePower();
                } else {
                  // Quick tap: release immediately or cast single power
                  if (engine.current?.simulation.isChargingPower) {
                    engine.current?.releaseChargePower();
                  } else {
                    engine.current?.castPower();
                  }
                }
              }
            }}
            onPointerCancel={(e) => {
              try {
                (e.target as HTMLElement)?.releasePointerCapture?.(e.pointerId);
              } catch {}
              if (activeJoystickPointerId.current === e.pointerId) {
                activeJoystickPointerId.current = null;
                moveInput(`joystick:${e.pointerId}`);
                setJoystickTouch(null);
              }
              if (activeFirePointerId.current === e.pointerId) {
                activeFirePointerId.current = null;
                setFireTouch(null);
                engine.current?.simulation.cancelChargingPower();
              }
            }}
          />

          {/* Dynamic Tablet Virtual Joystick (Appears on touch from left side to center) */}
          {joystickTouch && joystickTouch.active && hud.phase === 'PLAYING' && (
            <div
              className="dynamic-virtual-joystick-base"
              style={{
                left: `${joystickTouch.startX}px`,
                top: `${joystickTouch.startY}px`,
              }}
              aria-hidden="true"
            >
              <div
                className="dynamic-virtual-joystick-knob"
                style={{
                  transform: `translate(${Math.max(-45, Math.min(45, joystickTouch.curX - joystickTouch.startX))}px, ${Math.max(-45, Math.min(45, joystickTouch.curY - joystickTouch.startY))}px)`,
                }}
              />
            </div>
          )}

          {/* Dynamic Tablet Fire Button (Appears on touch on right side) */}
          {fireTouch && fireTouch.active && hud.phase === 'PLAYING' && (
            <div
              className={`dynamic-fire-touch-indicator ${hud.isChargingPower ? 'charging' : ''}`}
              style={{
                left: `${fireTouch.x}px`,
                top: `${fireTouch.y}px`,
                borderColor: hud.isChargingPower && (hud.powerChargeRatio ?? 0) >= 3.0
                  ? '#a855f7'
                  : hud.isChargingPower && (hud.powerChargeRatio ?? 0) >= 2.0
                    ? '#ef4444'
                    : hud.isChargingPower && (hud.powerChargeRatio ?? 0) >= 1.0
                      ? '#f59e0b'
                      : POWERS[selectedPower].color,
              }}
              aria-hidden="true"
            >
              <span className="dynamic-fire-icon">{POWERS[selectedPower].icon}</span>
              {hud.isChargingPower && (
                <div
                  className="dynamic-fire-charge-ring"
                  style={{
                    transform: `scale(${1 + Math.min(3, (hud.powerChargeRatio ?? 0)) * 0.4})`,
                  }}
                />
              )}
              {hud.isChargingPower && (
                <span className="dynamic-fire-charge-label">
                  {Math.round((hud.powerChargeRatio ?? 0) * 100)}%
                </span>
              )}
            </div>
          )}

          {hud.cue && hud.phase === 'PLAYING' && <div className={hud.isBossFight ? "route-cue duel-cue":"route-cue"} role="status">
            {hud.cue === 'double' ? <><ArrowUp/> Doble salto</> : hud.cue === 'jump' ? <><ArrowUp/> Salta</> : <><ArrowDown/> Deslízate</>}
          </div>}
          {track.hint && hud.phase==='PLAYING' && !hud.isBossFight && <div className="light-meter" aria-label={`${hud.crystals??0} de 3 cristales`}>
            {[1,2,3].map(n=><span key={n} className={(hud.crystals??0)>=n?'lit':''}>{(hud.crystals??0)>=n?'◆':'◇'}</span>)}
            {(hud.lightPulse??0)>0 && <strong role="status">{hud.crystals===3?'¡Escudo!':'+200'}</strong>}
          </div>}
          {track.hint && !hud.cue && hud.phase==='PLAYING' && hud.distance<39 && <div className="route-intro">{track.hint}</div>}
          {/* Checkpoint Milestone Banner */}
          {(hud.checkpoint ?? 0) > 0 && !hud.isBossFight && hud.phase==='PLAYING' && hud.distance-(hud.checkpointDistance??0)<50 && (
            <div className="in-game-checkpoint-pill">
              <Flag size={14} className="text-emerald-400" />
              <span>Punto de control · {hud.checkpointDistance ?? ((hud.checkpoint ?? 0) * 300)} m</span>
            </div>
          )}

          {/* Top Video Game Arcade HUD */}
          <div className="game-hud">
            <div className="hud-hearts" aria-label={`Salud: ${hud.lives} corazones`}>
              {(preferences?.assist?[1,2,3,4,5]:[1,2,3]).map((i) => (
                <span
                  key={i}
                  className={`heart-icon ${i <= hud.lives ? 'alive' : 'lost'} ${
                    i === hud.lives && hud.hurt > 0 ? 'damaged' : ''
                  }`}
                >
                  <Heart size={20} fill={i <= hud.lives ? 'currentColor' : 'none'} />
                </span>
              ))}
            </div>

            {/* Energy / Stamina Bar */}
            <div className="hud-energy-bar" title="Energía del corredor">
              <Zap size={15} className="energy-icon" />
              <div className="energy-track">
                <div
                  className="energy-fill"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.energy / hud.maxEnergy) * 100))}%`,
                  }}
                />
              </div>
              <span className="energy-label">{hud.energy}%</span>
            </div>

            <span className="hud-metric">
              <Coins size={17} /> {hud.coins}
            </span>
            <span className="hud-metric">{hud.distance} m</span>
            <span className="hud-metric">{hud.time} s</span>

            {/* Speedometer for Speedrunners */}
            <span className="hud-speed" title="Velocidad actual">
              <Sparkles size={14} /> {Math.round(hud.speed / 10)} m/s
            </span>

            <button
              className="hud-pause-btn"
              tabIndex={-1}
              onPointerDown={(e) => e.currentTarget.blur()}
              aria-label={hud.phase === 'PAUSED' ? 'Reanudar' : 'Pausar'}
              onClick={(e) => {
                e.currentTarget.blur();
                canvas.current?.focus();
                engine.current?.pause();
              }}
            >
              {hud.phase === 'PAUSED' ? <Play size={18} /> : <Pause size={18} />}
            </button>
            {hud.phase === 'PLAYING' && <button className="hud-exit" aria-label="Salir de la carrera" onClick={onClose}><X size={18}/></button>}
          </div>

          {/* Race Progress Bar */}
          <div
            className="race-progress"
            role="progressbar"
            aria-label="Progreso de la carrera"
            aria-valuenow={Math.round(hud.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <i style={{ width: `${hud.progress * 100}%` }} />
          </div>

          {/* Top-Screen Boss Health Bar during Boss Fights */}
          {hud.isBossFight && hud.bossHealth !== undefined && !hud.bossDefeated && (
            <div
              className={`boss-health-banner ${hud.bossAttackTell ? 'boss-telegraphing' : ''} ${
                (hud.bossHealth / (hud.bossMaxHealth || 1)) <= 0.35 ? 'boss-enraged' : ''
              }`}
              aria-label={`Jefe ${hud.bossName ?? 'Jefe de Zona'}, salud ${hud.bossHealth} de ${hud.bossMaxHealth}`}
            >
              <div className="boss-banner-header">
                <div className="boss-identity">
                  <span className="boss-archetype-icon">
                    {hud.bossArchetype ? BOSS_ARCHETYPE_ICONS[hud.bossArchetype] ?? '👾' : '👾'}
                  </span>
                  <span className="boss-name">{hud.bossName ?? 'Jefe de Zona'}</span>
                  {hud.bossElement && (
                    <span className={`boss-element-badge element-${hud.bossElement}`}>
                      {BOSS_ELEMENT_META[hud.bossElement]?.icon ?? '⚡'}{' '}
                      {BOSS_ELEMENT_META[hud.bossElement]?.label ?? hud.bossElement}
                    </span>
                  )}
                </div>
                {(hud.bossHealth / (hud.bossMaxHealth || 1)) <= 0.35 && (
                  <span className="boss-rage-pill">
                    ⚡ ¡ENRABIA!
                  </span>
                )}
              </div>
              <div
                className="boss-health-track"
                role="progressbar"
                aria-valuenow={Math.round((hud.bossHealth / (hud.bossMaxHealth || 1)) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`boss-health-fill element-fill-${hud.bossElement ?? 'fire'}`}
                  style={{
                    width: `${Math.max(0, Math.min(100, Math.round((hud.bossHealth / (hud.bossMaxHealth || 1)) * 100)))}%`,
                  }}
                />
                <span className="boss-health-text">
                  {hud.bossHealth} / {hud.bossMaxHealth} (
                  {Math.round((hud.bossHealth / (hud.bossMaxHealth || 1)) * 100)}%)
                </span>
              </div>
              {track.hint && !hud.bossAttackTell && <small className="boss-instruction">{hud.isChargingPower ? ((hud.powerChargeRatio??0)>=1?'¡Suelta ahora!':'Cargando…') : 'Mantén Atacar para cargar'}</small>}
              {hud.bossAttackTell && hud.bossAttackName && (
                <div className="boss-tell-banner">
                  {track.hint ? hud.bossAttackName==='Ataque Aéreo'?'Se acerca un disparo alto':'Se acerca un barrido' : '¡Ataque inminente! '+hud.bossAttackName}
                </div>
              )}
            </div>
          )}

          {/* Active Buffs (Shield, Boost) */}
          {(hud.shield > 0 || hud.boost > 0) && (
            <div className="buffs">
              {hud.shield > 0 && (
                <span>
                  <Shield size={16} /> Escudo {Math.ceil(hud.shield)} s
                </span>
              )}
              {hud.boost > 0 && (
                <span>
                  <Zap size={16} /> Impulso {Math.ceil(hud.boost)} s
                </span>
              )}
            </div>
          )}

          {/* Low health alert vignette */}
          {isLowHealth && hud.phase === 'PLAYING' && (
            <div className="low-health-warning" aria-hidden="true" />
          )}

          {/* Pause Screen Overlay */}
          {hud.phase === 'PAUSED' && (
            <div className="game-overlay">
              <div className="result-card pause-modal-card">
                <span className="round-icon">
                  <Pause />
                </span>
                <h2>Juego en Pausa</h2>
                <p>Configura tu partida y ajustes sin salir del juego.</p>

                <div className="pause-actions-grid">
                  <button
                    className="primary"
                    tabIndex={-1}
                    onPointerDown={(e) => e.currentTarget.blur()}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      canvas.current?.focus();
                      engine.current?.pause();
                    }}
                  >
                    <Play size={18} fill="currentColor" /> Reanudar [P]
                  </button>
                  <button
                    className="secondary power-store-cta" hidden={!campaign} disabled={!campaign}
                    tabIndex={-1}
                    onPointerDown={(e) => e.currentTarget.blur()}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      // Open the PowerStoreModal (mounted outside the pause overlay).
                      setShowStore(true);
                    }}
                  >
                    <Sparkles size={18} /> Bazar de Poderes
                  </button>
                  <button
                    className="secondary"
                    tabIndex={-1}
                    onPointerDown={(e) => e.currentTarget.blur()}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      canvas.current?.focus();
                      engine.current?.toggleCameraView();
                    }}
                  >
                    <Camera size={18} /> Perspectiva:{' '}
                    {hud.cameraView === 'first_person' ? '1ª Persona (3D)' : 'Lateral (3D)'} [C]
                  </button>
                  <button
                    className="secondary"
                    tabIndex={-1}
                    onPointerDown={(e) => e.currentTarget.blur()}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      canvas.current?.focus();
                      void toggleFullscreen();
                    }}
                  >
                    {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                    {isFullscreen ? 'Salir de Pantalla Completa' : 'Modo Pantalla Completa [F]'}
                  </button>
                  <button
                    className="secondary"
                    tabIndex={-1}
                    onPointerDown={(e) => e.currentTarget.blur()}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      retry();
                    }}
                  >
                    <RotateCcw size={18} /> Reiniciar Carrera [R]
                  </button>
                </div>

                <div className="pause-zoom"><button
              aria-label="Acercar cámara"
              title="Acercar cámara (Tecla +)"
              onClick={() => {
                setCurrentZoom((z) => {
                  const next = Math.min(2.0, Number((z + 0.1).toFixed(1)));
                  engine.current?.setCameraZoom(next);
                  return next;
                });
              }}
            >
              <ZoomIn size={18} />
              <span>{Math.round(currentZoom * 100)}%</span>
            </button>
            <button
              aria-label="Alejar cámara"
              title="Alejar cámara (Tecla -)"
              onClick={() => {
                setCurrentZoom((z) => {
                  const next = Math.max(0.6, Number((z - 0.1).toFixed(1)));
                  engine.current?.setCameraZoom(next);
                  return next;
                });
              }}
            >
              <ZoomOut size={18} />
            </button>
            </div>
                <div className="pause-settings-box">
                  <div className="pause-setting-row">
                    <span>Sonido y Efectos</span>
                    <button
                      className="arcade-chip-btn"
                      onClick={() => {
                        const next = !audioEngine.muted;
                        audioEngine.configure({ ...DEFAULT_PREFERENCES, muted: next });
                      }}
                    >
                      {audioEngine.muted ? 'Silenciado' : 'Activo'}
                    </button>
                  </div>
                </div>

                <button className="text-button" onClick={onClose}>
                  Salir al Menú Principal [ESC]
                </button>
              </div>
            </div>
          )}

          {audioMessage && <p role="status" className="game-audio-message">{audioMessage}</p>}
          {/* In-game power collection toast */}
          {powerToast && (
            <div className="power-collected-toast" role="alert">
              <Sparkles size={20} className="text-amber-300 animate-spin" />
              <span>{powerToast}</span>
            </div>
          )}

          {showAutoNextModal && completedResult && (
            <div className="game-overlay auto-progression-overlay">
              <div className="result-card power-select-modal auto-next-card" role="dialog" aria-modal="true" aria-labelledby="next-level-heading">
                <h2 id="next-level-heading">¡Nivel completado!</h2>
                {scene}{!memory&&<p role="status">Siguiente nivel en {countdown}…</p>}
                <p>Sigues con {POWERS[selectedPower].name} · {completedResult?.score ?? 0} puntos</p>
                <button className="primary" disabled={saved==='Error al guardar'|| (!!actors&&saved!=='Carrera guardada')} onClick={continueLevel}>Continuar ahora</button>
                <button className="secondary" onClick={() => { transitioned.current = true; setShowAutoNextModal(false); }}>Cancelar</button>
                <small>{saved}</small>
              </div>
            </div>
          )}

          {/* Game Over / Victory Overlay (only shown if not auto-progressing) */}
          {result && !showAutoNextModal && (
            <div className="game-overlay">
              <div className="result-card" role="status">{result.won && scene}
                <span className="round-icon">
                  <Flag />
                </span>
                <p className="eyebrow">{result.won ? '¡META ALCANZADA!' : 'CADA SALTO CUENTA'}</p>
                <h2>{result.won ? campaign && !hasNextLevel && (!actors||completedChapters(progress)===6) ? '¡Aventura completada!' : 'Una aventura legendaria.' : 'El camino sigue ahí.'}</h2>
                {!result.won && track.hint && <p>{track.hint}</p>}
                <div className="result-stats">
                  <div>
                    <strong>{result.score.toLocaleString('es')}</strong>
                    <small>puntos</small>
                  </div>
                  <div>
                    <strong>{result.coins}</strong>
                    <small>monedas</small>
                  </div>
                  <div>
                    <strong>{result.distance}</strong>
                    <small>metros</small>
                  </div>
                </div>
                <div className="game-over-actions-grid">
                  {result.won && campaign && hasNextLevel && nextLevelHandler.current && (
                    <button
                      className="primary continue-next-level-btn" disabled={!!actors&&saved!=='Carrera guardada'}
                      onClick={() => {
                        transitioned.current = true;
                        const collected = Array.from(
                          new Set([
                            ...cumulativePowers,
                            ...((result.collectedPowers ?? []) as PowerId[]),
                          ]),
                        ) as PowerId[];
                        nextLevelHandler.current?.(selectedPower, collected);
                      }}
                    >
                      <Trophy size={18} /> Continuar al siguiente nivel
                    </button>
                  )}
                  {(hud.checkpoint ?? 0) > 0 && (
                    <button
                      className="primary checkpoint-respawn-btn"
                      onClick={() => {
                        const ok = engine.current?.respawnAtCheckpoint();
                        if (ok) {
                          setResult(null);
                          setCompletedResult(null);
                        } else {
                          retry();
                        }
                      }}
                    >
                      <Flag size={18} /> Reaparecer en Checkpoint ({hud.checkpointDistance ?? ((hud.checkpoint ?? 0) * 300)}m)
                    </button>
                  )}
                  <button className={hud.checkpoint ? 'secondary' : 'primary'} onClick={retry}>
                    <RotateCcw size={18} /> {hud.checkpoint ? 'Reiniciar desde el inicio' : 'Otra aventura'}
                  </button>
                </div>
                <button className="text-button" onClick={onClose}>
                  {campaign?'Volver al campamento':'Volver'}
                </button>
                <small>{campaign&&saved==='Carrera guardada'?'Carrera guardada en este dispositivo':saved}</small>
              </div>
            </div>
          )}

          {/* Pre-World Power Selector Modal (Kid-Friendly 6+) */}
          {!hasConfirmedPower && (
            <div className="game-overlay pre-world-power-overlay">
              <div className="result-card power-select-modal">{scene}
                <div className="power-modal-header">
                  <span className="round-icon">
                    <Swords size={28} />
                  </span>
                  <h2 aria-label="¡Elige tu Poder Mágico!">Elige tu poder</h2>
                  <p>
                    <strong>{track.name}</strong>
                    {track.boss && (
                      <span className="boss-intel-badge">
                        Jefe · <strong>{track.boss.name}</strong>
                      </span>
                    )}
                  </p>
                </div>

                <div className="power-cards-grid" aria-label="Poderes disponibles">
                  {(Object.values(POWERS) as Power[]).map((power) => {
                    const eff = track.boss ? getPowerEffectiveness(power.element, track.boss) : 'normal';
                    const effLabel = EFFECTIVENESS_LABELS[eff];
                    const isSelected = selectedPower === power.id;

                    return (
                      <button
                        key={power.id}
                        type="button"
                        className={`power-select-card ${isSelected ? 'selected' : ''}`}
                        aria-pressed={isSelected} aria-label={power.name} onClick={() => setSelectedPower(power.id)}
                      >
                        <div className="power-icon-circle" style={{ backgroundColor: power.color }}>
                          <span>{power.icon}</span>
                        </div>
                        <div className="power-card-info">
                          <strong>{power.name}</strong>
                          <small>{power.description}</small>
                        </div>
                        <div
                          className="power-eff-badge"
                          style={{ color: effLabel.color, borderColor: effLabel.color }}
                        >
                          {effLabel.badge}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="power-preview" aria-live="polite"><strong>{POWERS[selectedPower].name}</strong> · {POWERS[selectedPower].description} {track.boss && <strong> · {EFFECTIVENESS_LABELS[getPowerEffectiveness(POWERS[selectedPower].element,track.boss)].label}</strong>}</div>
                <div className="power-modal-footer">
                  <div className="time-of-day-info">
                    {TIME_PERIODS[resolvedTimeOfDay].sunMoonType === 'sun' ? (
                      <Sun size={18} className="text-amber-400" />
                    ) : (
                      <Moon size={18} className="text-indigo-300" />
                    )}
                    <span>{TIME_PERIODS[resolvedTimeOfDay].name} · {TIME_PERIODS[resolvedTimeOfDay].bonusDescription}</span>
                  </div>

                  <button
                    className="primary power-start-btn"
                    onClick={() => setHasConfirmedPower(true)}
                  >
                    <Play size={20} fill="currentColor" /> ¡Comenzar Carrera!
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="touch-controls" data-cue={hud.cue} data-active={hasConfirmedPower && hud.phase === "PLAYING"}>
            {hud.isBossFight && ([-1, 1] as const).map((direction) => <button key={direction}
              aria-label={direction < 0 ? 'Retroceder' : 'Avanzar'} disabled={hud.phase !== 'PLAYING'}
              onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); moveInput(`touch:${event.pointerId}`, direction); }}
              onPointerUp={(event) => moveInput(`touch:${event.pointerId}`)}
              onPointerCancel={(event) => moveInput(`touch:${event.pointerId}`)}
              onLostPointerCapture={(event) => moveInput(`touch:${event.pointerId}`)}>{direction < 0 ? '← Retroceder' : 'Avanzar →'}</button>)}
            <button onPointerDown={() => engine.current?.slide()}>
              <ArrowDown /> Deslizar
            </button>
            <button
              className={`attack-touch-btn ${hud.isChargingPower ? 'charging-active' : ''}`}
              style={{
                backgroundColor: hud.isChargingPower && (hud.powerChargeRatio ?? 0) > 0.6
                  ? '#ef4444'
                  : hud.isChargingPower && (hud.powerChargeRatio ?? 0) > 0.25
                    ? '#f97316'
                    : POWERS[selectedPower].color
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                engine.current?.startChargePower();
              }}
              onPointerUp={() => engine.current?.releaseChargePower()}
              onPointerCancel={() => engine.current?.simulation.cancelChargingPower()}
              onLostPointerCapture={() => {
                if (engine.current?.simulation.isChargingPower) engine.current.simulation.cancelChargingPower();
              }}
              title="Toca para lanzar o mantén pulsado para cargar"
            >
              <span>{POWERS[selectedPower].icon}</span> {hud.isChargingPower ? `¡Cargando ${Math.round((hud.powerChargeRatio ?? 0) * 100)}%!` : 'Atacar'}
            </button>
            <button
              className="secondary-touch-btn"
              onClick={() => engine.current?.toggleCameraView()}
            >
              <Camera size={18} /> Cámara
            </button>
            <button onPointerDown={() => engine.current?.jump()}>
              <ArrowUp /> Saltar
            </button>
          </div>
        </div>

        {/* Video Game Controls & Hotkeys HUD */}
        <div className="game-instructions">
          <p>
            <kbd>A / D · ← / →</kbd> Moverse contra el jefe (o desliza la pantalla en tablets) · <kbd>Espacio</kbd> Saltar · <kbd>↓</kbd> Deslizarse · <kbd>E</kbd> / <kbd>J</kbd> (mantener para Cargar Poder Buster) ·{' '}
            <kbd>C</kbd> / <kbd>V</kbd> Cámara 1ª Persona · <kbd>F</kbd> Pantalla Completa · <kbd>P</kbd> Pausa
          </p>
          <span>
            <Flag size={15} /> {TIME_PERIODS[resolvedTimeOfDay].name}: {TIME_PERIODS[resolvedTimeOfDay].bonusDescription}
          </span>
        </div>

        {/* Speedrun Tip Card */}
        <div className="hint-card">
          <Shield size={20} />
          <p>
            <strong>Físicas y verticalidad:</strong> Usa los resortes dorados en la pista para
            alcanzar los aros celestes de velocidad en el aire. Si colisionas con un obstáculo
            perderás vida y energía, pero los obstáculos superados seguirán existiendo en el mundo.
          </p>
        </div>

        {/* Power ammo indicator — also doubles as a "open shop" hint */}
        {hasConfirmedPower && campaign && hud.phase === 'PLAYING' && (
          <button
            type="button"
            className="power-ammo-pill"
            onClick={() => {engine.current?.pause();setShowStore(true)}}
            aria-label="Abrir Bazar de Poderes — ver cargas de poderes"
            title="Abrir Bazar de Poderes Mágicos"
          >
            <span className="power-ammo-icon">{POWERS[selectedPower]?.icon ?? '⚡'}</span>
            <span className="power-ammo-label">Cargas</span>
            <strong className={`power-ammo-count ${
              (progress.powerCharges?.[selectedPower] ?? 0) <= 2 ? 'is-low' : ''
            }`}>
              {progress.powerCharges?.[selectedPower] ?? 0}
            </strong>
            <span className="power-ammo-shop-cta" aria-hidden="true">+</span>
          </button>
        )}

        {/* Bazar de Poderes Mágicos — overlay */}
        {showStore && (
          <PowerStoreModal
            progress={progress}
            onUpdateProgress={handleProgressChange}
            onClose={() => {
              setShowStore(false);
              canvas.current?.focus();
            }}
            onPlaySfx={(kind) => {
              if (kind === 'coin') audioEngine.effect('coin');
              else if (kind === 'power') audioEngine.effect('power');
              else audioEngine.effect('hit');
            }}
          />
        )}
      </section>
    </div>
  );
}
