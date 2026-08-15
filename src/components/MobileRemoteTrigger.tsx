import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Smartphone,
  Video,
  Play,
  Square,
  Zap,
  Wifi,
  WifiOff,
  Radio,
  Layers,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Monitor,
} from 'lucide-react';

interface RemoteState {
  isRecording: boolean;
  recordingTimeSeconds: number;
  isProcessing: boolean;
  processingProgress: number;
  processingPhase: string;
  activeScene: number;
  clientCount: number;
}

export const MobileRemoteTrigger: React.FC = () => {
  const [state, setState] = useState<RemoteState>({
    isRecording: false,
    recordingTimeSeconds: 0,
    isProcessing: false,
    processingProgress: 0,
    processingPhase: 'uploading',
    activeScene: 1,
    clientCount: 1,
  });

  const [connected, setConnected] = useState<boolean>(false);
  const [touchFeedback, setTouchFeedback] = useState<boolean>(false);
  const [lastActionTime, setLastActionTime] = useState<number>(0);
  const [lastActionText, setLastActionText] = useState<string>('');
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Play synthesized audio shutter sound on phone touch
  const playBeep = useCallback((freq = 880, duration = 0.08) => {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // AudioContext might be blocked until user gesture
    }
  }, []);

  // Haptic feedback
  const triggerHaptics = useCallback((pattern: number | number[] = [60]) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore
      }
    }
  }, []);

  // Connect to SSE stream for live two-way synchronization with PC Studio
  useEffect(() => {
    let evtSource: EventSource | null = null;
    let pollTimer: number | null = null;

    const connectSSE = () => {
      evtSource = new EventSource('/api/remote/events');

      evtSource.onopen = () => {
        setConnected(true);
      };

      evtSource.addEventListener('state', (e: MessageEvent) => {
        try {
          const newState = JSON.parse(e.data);
          setState((prev) => ({ ...prev, ...newState }));
          setConnected(true);
        } catch {
          // ignore
        }
      });

      evtSource.addEventListener('clients', (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          setState((prev) => ({ ...prev, clientCount: data.count }));
        } catch {
          // ignore
        }
      });

      evtSource.onerror = () => {
        setConnected(false);
        evtSource?.close();
        // Retry connection after 2.5s
        setTimeout(connectSSE, 2500);
      };
    };

    connectSSE();

    // Fallback periodic poll to ensure state stays in sync even on flaky Wi-Fi
    pollTimer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/remote/status');
        if (res.ok) {
          const data = await res.json();
          if (data.state) {
            setState((prev) => ({ ...prev, ...data.state }));
            setConnected(true);
          }
        }
      } catch {
        // network blip
      }
    }, 2000);

    return () => {
      if (evtSource) evtSource.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, []);

  // Handle Touch Screen to Trigger Record on PC
  const handleTouchTrigger = async (e?: React.SyntheticEvent) => {
    if (e) {
      e.stopPropagation();
    }

    const now = Date.now();
    // Debounce fast multi-touches
    if (now - lastActionTime < 400) return;
    setLastActionTime(now);

    triggerHaptics(state.isRecording ? [80, 40, 80] : [100]);
    playBeep(state.isRecording ? 440 : 880, 0.1);

    setTouchFeedback(true);
    setTimeout(() => setTouchFeedback(false), 300);

    const action = state.isRecording ? 'stop' : 'start';
    setLastActionText(state.isRecording ? 'Stopping Recording…' : 'Starting Recording…');

    try {
      await fetch('/api/remote/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle' }),
      });
    } catch (err) {
      console.warn('Remote trigger error:', err);
    }
  };

  // Switch scene on PC
  const handleSwitchScene = async (sceneNum: number, e: React.SyntheticEvent) => {
    e.stopPropagation();
    triggerHaptics(50);
    playBeep(660, 0.05);

    try {
      await fetch('/api/remote/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'scene', scene: sceneNum }),
      });
      setState((prev) => ({ ...prev, activeScene: sceneNum }));
    } catch (err) {
      console.warn('Scene trigger error:', err);
    }
  };

  const formatTime = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    const ms = Math.floor((totalSeconds % 1) * 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${ms}`;
  };

  return (
    <div
      onClick={handleTouchTrigger}
      className={`fixed inset-0 select-none overflow-hidden flex flex-col justify-between p-5 transition-all duration-300 cursor-pointer ${
        state.isRecording
          ? 'bg-red-950 text-white'
          : state.isProcessing
          ? 'bg-zinc-950 text-zinc-100'
          : 'bg-zinc-950 text-zinc-100'
      } ${touchFeedback ? 'scale-[0.98]' : 'scale-100'}`}
    >
      {/* Background Animated Gradient / Pulse */}
      {state.isRecording && (
        <div className="absolute inset-0 bg-red-600/20 animate-pulse pointer-events-none" />
      )}

      {/* Top Header Bar */}
      <header className="relative z-10 flex items-center justify-between w-full pt-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-white font-bold text-xs shadow-md">
            FS
          </div>
          <div>
            <h1 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
              CAMO TOUCH REMOTE
            </h1>
            <p className="text-[10px] text-zinc-400 font-mono flex items-center gap-1">
              <Smartphone className="w-3 h-3 text-emerald-400" />
              <span>WIRELESS SHUTTER</span>
            </p>
          </div>
        </div>

        {/* Live Link Connection Badge */}
        <div
          className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-bold tracking-wide border shadow-sm ${
            connected
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              connected ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'
            }`}
          />
          <span>{connected ? 'LIVE SYNC' : 'RECONNECTING…'}</span>
        </div>
      </header>

      {/* Central Immersive Touch Shutter Area */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center text-center my-auto py-6">
        {state.isRecording ? (
          /* RECORDING IN PROGRESS STATE */
          <div className="flex flex-col items-center gap-5">
            {/* Giant Glowing Stop/Recording Ring */}
            <div className="relative flex items-center justify-center">
              <div className="absolute w-56 h-56 rounded-full bg-red-500/25 animate-ping pointer-events-none" />
              <div className="w-48 h-48 rounded-full bg-red-600/30 border-4 border-red-500 flex flex-col items-center justify-center shadow-2xl shadow-red-900/50 backdrop-blur-md">
                <div className="w-16 h-16 rounded-2xl bg-red-500 flex items-center justify-center text-white shadow-lg animate-pulse">
                  <Square className="w-8 h-8 fill-current" />
                </div>
                <span className="mt-2 text-[10px] font-bold uppercase tracking-widest text-red-200">
                  TAP TO STOP
                </span>
              </div>
            </div>

            {/* Big Digital Timer Display */}
            <div className="flex flex-col items-center gap-1">
              <div className="font-mono text-4xl sm:text-5xl font-black tracking-wider text-white drop-shadow-md">
                {formatTime(state.recordingTimeSeconds)}
              </div>
              <div className="text-xs font-mono font-bold text-red-300 flex items-center gap-1.5 uppercase tracking-widest">
                <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                <span>30.0s MAX CLIP LIMIT</span>
              </div>
            </div>

            <p className="text-xs font-semibold text-red-200/80 max-w-xs">
              Recording live from Camo camera. Tap anywhere to finish and process!
            </p>
          </div>
        ) : state.isProcessing ? (
          /* PROCESSING / SPEED RAMP STATE */
          <div className="flex flex-col items-center gap-4 max-w-xs">
            <div className="w-36 h-36 rounded-full bg-zinc-900/80 border-2 border-amber-500/50 flex flex-col items-center justify-center shadow-xl">
              <Zap className="w-10 h-10 text-amber-400 animate-bounce" />
              <span className="text-xl font-mono font-bold text-amber-300 mt-1">
                {state.processingProgress}%
              </span>
            </div>

            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-100">
                PROCESSING ON PC
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Applying speed ramp & audio merge…
              </p>
            </div>

            {/* Mini Progress Bar */}
            <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-300"
                style={{ width: `${Math.max(5, state.processingProgress)}%` }}
              />
            </div>
          </div>
        ) : (
          /* READY TO RECORD (DEFAULT STANDBY) */
          <div className="flex flex-col items-center gap-5">
            {/* Giant Touch Button */}
            <div className="relative flex items-center justify-center group">
              <div className="absolute w-56 h-56 rounded-full bg-red-600/10 border border-red-500/20 animate-pulse pointer-events-none" />
              <div className="w-44 h-44 rounded-full bg-gradient-to-b from-zinc-800 to-zinc-900 border-4 border-zinc-700/80 group-active:border-red-500 flex flex-col items-center justify-center shadow-2xl shadow-black/80 transition-all">
                <div className="w-20 h-20 rounded-full bg-red-600 group-active:bg-red-500 flex items-center justify-center text-white shadow-lg shadow-red-900/50 transition-transform group-active:scale-95">
                  <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                    <div className="w-5 h-5 rounded-full bg-white" />
                  </div>
                </div>
                <span className="mt-2 text-[11px] font-bold uppercase tracking-widest text-zinc-300">
                  RECORD
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <h2 className="text-base sm:text-lg font-black tracking-wider uppercase text-white drop-shadow">
                👆 TOUCH ANYWHERE TO RECORD
              </h2>
              <p className="text-xs text-zinc-400 font-medium">
                30s Speed Ramp · Camo Camera · Instant PC Trigger
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Scene Switcher & Utilities */}
      <footer className="relative z-10 flex flex-col gap-3 w-full pb-2">
        {/* Quick Scene Switcher Buttons (1, 2, 3, 4) */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400 px-1">
            <span className="flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-zinc-400" />
              <span>STUDIO / OBS SCENE:</span>
            </span>
            <span className="font-mono text-zinc-300">
              SCENE {state.activeScene} ACTIVE
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((num) => (
              <button
                key={num}
                type="button"
                onClick={(e) => handleSwitchScene(num, e)}
                className={`py-2.5 rounded-xl font-mono text-xs font-bold tracking-wider transition-all shadow-sm flex items-center justify-center gap-1 ${
                  state.activeScene === num
                    ? 'bg-zinc-100 text-zinc-950 ring-2 ring-zinc-400 shadow-md scale-[1.02]'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800'
                }`}
              >
                <span>SCENE {num}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Switch to Full Desktop View Link */}
        <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-400">
          <span className="font-mono text-zinc-500">
            {state.clientCount > 1 ? `👥 ${state.clientCount} Devices Synced` : '⚡ Camo Touch Active'}
          </span>

          <a
            href="/"
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1 text-zinc-400 hover:text-zinc-200 underline font-medium"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Open Studio Workspace</span>
          </a>
        </div>
      </footer>
    </div>
  );
};
