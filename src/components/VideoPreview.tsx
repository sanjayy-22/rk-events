import React, { useEffect, useRef, useState, useCallback } from 'react';
import { OverlayFrame } from '../types';
import {
  Camera,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  ShieldAlert,
  Disc,
  FlipHorizontal,
  Smartphone,
  Monitor,
  Maximize2,
  Activity,
  Hand,
  Sparkles,
  X,
} from 'lucide-react';

interface VideoPreviewProps {
  stream: MediaStream | null;
  cameraOn: boolean;
  micOn: boolean;
  frameOverlayOn: boolean;
  selectedFrame: OverlayFrame;
  frameOpacity: number;
  isRecording: boolean;
  recordingTimeSeconds: number;
  onTakeSnapshot: (dataUrl: string) => void;
  cameraError: string | null;
  selectedDeviceId: string;
  aspectMode: 'landscape' | 'portrait' | 'fit';
  onSelectAspectMode: (mode: 'landscape' | 'portrait' | 'fit') => void;
  onToggleRecord?: () => void;
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  stream,
  cameraOn,
  micOn,
  frameOverlayOn,
  selectedFrame,
  frameOpacity,
  isRecording,
  recordingTimeSeconds,
  onTakeSnapshot,
  cameraError,
  selectedDeviceId,
  aspectMode,
  onSelectAspectMode,
  onToggleRecord,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simCanvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [useSimulatedFeed, setUseSimulatedFeed] = useState<boolean>(true);

  // Video orientation & mirror controls
  const [isMirrored, setIsMirrored] = useState<boolean>(false); // default false so text is NOT reversed!

  // ─── Camera Lens Cover / Tap Trigger State ─────────────────────────────
  const [lensTapEnabled, setLensTapEnabled] = useState<boolean>(() => {
    return localStorage.getItem('lens_tap_trigger') !== 'false';
  });
  const [isLensCovered, setIsLensCovered] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [cooldown, setCooldown] = useState<boolean>(false);

  const lensCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lensStateRef = useRef<'idle' | 'covering' | 'covered'>('idle');
  const coveredStartRef = useRef<number>(0);
  const normalLightStartRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Synthesized audio countdown beeper
  const playBeep = useCallback((freq = 800, duration = 0.12) => {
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
      // AudioContext blocked before gesture
    }
  }, []);

  // Cooldown effect after recording finishes
  useEffect(() => {
    if (isRecording) {
      setCountdown(null);
      lensStateRef.current = 'idle';
    } else {
      setCooldown(true);
      const timer = window.setTimeout(() => {
        setCooldown(false);
        lensStateRef.current = 'idle';
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [isRecording]);

  // 3-2-1 Countdown runner
  useEffect(() => {
    if (countdown === null) return;

    if (countdown > 0) {
      playBeep(countdown === 1 ? 950 : 650, 0.15);
      const timer = window.setTimeout(() => {
        setCountdown((prev) => (prev !== null ? prev - 1 : null));
      }, 1000);
      return () => clearTimeout(timer);
    } else if (countdown === 0) {
      playBeep(1300, 0.25);
      setCountdown(null);
      if (onToggleRecord && !isRecording) {
        onToggleRecord();
      }
    }
  }, [countdown, isRecording, onToggleRecord, playBeep]);

  // Camera Lens Cover / Tap Detection Loop (Handles both START and STOP)
  useEffect(() => {
    if (!lensTapEnabled || !cameraOn || useSimulatedFeed || countdown !== null || cooldown) {
      setIsLensCovered(false);
      return;
    }

    // When recording, require at least 1.2s of recording before allowing stop trigger
    if (isRecording && recordingTimeSeconds < 1.2) {
      setIsLensCovered(false);
      return;
    }

    const canvas = lensCanvasRef.current || document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 24;
    lensCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let animId: number;
    let lastCheck = 0;

    const checkBrightness = (timestamp: number) => {
      if (timestamp - lastCheck >= 80) { // ~12 fps check for zero CPU load
        lastCheck = timestamp;

        if (videoRef.current && videoRef.current.readyState >= 2) {
          try {
            ctx.drawImage(videoRef.current, 0, 0, 32, 24);
            const imgData = ctx.getImageData(0, 0, 32, 24);
            const data = imgData.data;
            const pixelCount = 32 * 24;
            let sumLuma = 0;

            for (let i = 0; i < pixelCount; i++) {
              const r = data[i * 4];
              const g = data[i * 4 + 1];
              const b = data[i * 4 + 2];
              sumLuma += 0.299 * r + 0.587 * g + 0.114 * b;
            }

            const avgBrightness = sumLuma / pixelCount; // 0 (pitch black) to 255 (white)
            const now = Date.now();

            // When finger covers lens: brightness drops < 18 (out of 255)
            const isDark = avgBrightness < 18;
            const isNormalLight = avgBrightness > 32;

            if (isNormalLight) {
              if (normalLightStartRef.current === 0) {
                normalLightStartRef.current = now;
              }

              // If it was covered by a finger tap and released back to normal light -> TRIGGER!
              if (lensStateRef.current === 'covered') {
                const coveredDuration = now - coveredStartRef.current;
                // Deliberate finger tap/cover between 100ms and 2500ms
                if (coveredDuration >= 100 && coveredDuration <= 2500) {
                  if (isRecording) {
                    console.log(`[Lens Tap] 🖐️ Camera lens covered & released during recording -> STOPPING RECORDING!`);
                    playBeep(440, 0.25);
                    lensStateRef.current = 'idle';
                    setIsLensCovered(false);
                    if (onToggleRecord) {
                      onToggleRecord();
                    }
                    return;
                  } else {
                    console.log(`[Lens Tap] 🖐️ Camera lens covered for ${coveredDuration}ms & released! Starting 3-2-1 recording!`);
                    playBeep(880, 0.2);
                    setCountdown(3);
                    lensStateRef.current = 'idle';
                    setIsLensCovered(false);
                    return;
                  }
                }
              }

              lensStateRef.current = 'idle';
              setIsLensCovered(false);
            } else if (isDark) {
              // Ensure camera has been in normal light for >= 500ms before allowing a trigger
              const hasBeenInLight = normalLightStartRef.current > 0 && (now - normalLightStartRef.current >= 500);

              if (hasBeenInLight) {
                if (lensStateRef.current === 'idle') {
                  lensStateRef.current = 'covering';
                  coveredStartRef.current = now;
                  setIsLensCovered(true);
                } else if (lensStateRef.current === 'covering') {
                  if (now - coveredStartRef.current >= 100) {
                    lensStateRef.current = 'covered';
                  }
                }
              }
            }
          } catch {
            // ignore canvas read error
          }
        }
      }

      animId = requestAnimationFrame(checkBrightness);
    };

    animId = requestAnimationFrame(checkBrightness);

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [lensTapEnabled, cameraOn, useSimulatedFeed, isRecording, recordingTimeSeconds, countdown, cooldown, onToggleRecord, playBeep]);

  // Format recording time HH:MM:SS or MM:SS
  const formatTime = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    const ms = Math.floor((totalSeconds % 1) * 10);
    const formattedMins = String(mins).padStart(2, '0');
    const formattedSecs = String(secs).padStart(2, '0');
    return `${formattedMins}:${formattedSecs}.${ms}`;
  };

  // Decide whether to show simulated feed or real camera
  useEffect(() => {
    const shouldSimulate = selectedDeviceId.startsWith('virtual-') || !stream || !cameraOn || !!cameraError;
    setUseSimulatedFeed(shouldSimulate);

    if (!shouldSimulate) {
      // Attach stream — video element is always mounted so ref is always valid
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } else {
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    }
  }, [stream, cameraOn, cameraError, selectedDeviceId]);

  // Audio level analyzer
  useEffect(() => {
    if (!stream || !micOn || !cameraOn) {
      setAudioLevel(0);
      return;
    }

    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const updateAudioMeter = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
        animationFrameRef.current = requestAnimationFrame(updateAudioMeter);
      };

      updateAudioMeter();

      return () => {
        if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
        audioCtx.close().catch(() => {});
      };
    } catch {
      setAudioLevel(0);
    }
  }, [stream, micOn, cameraOn]);

  // Simulated animated video feed generator when real camera is off or virtual selected
  useEffect(() => {
    if (!useSimulatedFeed || !cameraOn) return;

    const canvas = simCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let step = 0;
    let animId: number;

    const drawSimulatedFeed = () => {
      step += 0.03;
      const width = canvas.width;
      const height = canvas.height;

      // Dark slate metallic background
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.5, '#1e293b');
      grad.addColorStop(1, '#09090b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle geometric grid
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      const gridSize = 40;
      for (let x = 0; x < width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Animated target radar circle
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = 90 + Math.sin(step) * 15;

      ctx.save();
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.stroke();
      ctx.restore();

      // Sine wave simulation representing video signal
      ctx.beginPath();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      for (let x = 0; x < width; x += 5) {
        const y = centerY + Math.sin(x * 0.015 + step * 2) * 25;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Center Text watermark
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SIMULATED CAMERA FEED', centerX, centerY - 10);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px monospace';
      ctx.fillText('1920x1080 @ 60 FPS // STUDIO MATRIX', centerX, centerY + 15);

      animId = requestAnimationFrame(drawSimulatedFeed);
    };

    drawSimulatedFeed();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [useSimulatedFeed, cameraOn]);

  // Capture snapshot callback
  const handleCaptureSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const isPortrait = aspectMode === 'portrait';
    const targetW = isPortrait ? 1080 : 1920;
    const targetH = isPortrait ? 1920 : 1080;

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw video feed or sim canvas
    if (!useSimulatedFeed && videoRef.current) {
      ctx.drawImage(videoRef.current, 0, 0, targetW, targetH);
    } else if (simCanvasRef.current) {
      ctx.drawImage(simCanvasRef.current, 0, 0, targetW, targetH);
    }

    // Draw frame overlay if active
    if (frameOverlayOn && selectedFrame.id !== 'none') {
      ctx.globalAlpha = frameOpacity;
      if (selectedFrame.type === 'preset' && selectedFrame.svgContent) {
        const img = new Image();
        const svgBlob = new Blob([selectedFrame.svgContent], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        img.onload = () => {
          ctx.drawImage(img, 0, 0, targetW, targetH);
          URL.revokeObjectURL(url);
          onTakeSnapshot(canvas.toDataURL('image/png'));
        };
        img.src = url;
        return;
      } else if (selectedFrame.url) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.drawImage(img, 0, 0, targetW, targetH);
          onTakeSnapshot(canvas.toDataURL('image/png'));
        };
        img.src = selectedFrame.url;
        return;
      }
    }

    onTakeSnapshot(canvas.toDataURL('image/png'));
  }, [aspectMode, useSimulatedFeed, frameOverlayOn, selectedFrame, frameOpacity, onTakeSnapshot]);

  const fitClass = aspectMode === 'fit' ? 'object-contain' : 'object-cover';
  const mirrorClass = isMirrored ? '-scale-x-100' : 'scale-x-100';
  const isRealCamVisible = cameraOn && !useSimulatedFeed;
  const isSimCamVisible = cameraOn && useSimulatedFeed;

  return (
    <div className="w-full flex-1 flex flex-col gap-2 min-h-0 items-center justify-center overflow-hidden">
      {/* Hidden Offscreen Canvas for composite snapshot exports */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Top Header Bar: Quick Actions (Snapshot, Mirror, Lens Tap) & Audio Status */}
      <div className="w-full flex-shrink-0 flex items-center justify-between px-1 text-xs gap-2">
        {/* Left: Quick Actions */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {cameraOn && (
            <>
              <button
                onClick={handleCaptureSnapshot}
                className="px-2.5 py-1 rounded-lg bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold tracking-wide flex items-center gap-1.5 transition-all shadow-sm"
                title="Take Frame Snapshot"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>SNAPSHOT</span>
              </button>

              <button
                onClick={() => setIsMirrored(!isMirrored)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm ${
                  isMirrored
                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40'
                    : 'bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                }`}
                title={isMirrored ? 'Text is Mirrored (Click to Un-reverse)' : 'Text is Normal (Un-reversed)'}
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
                <span>{isMirrored ? 'MIRRORED' : 'NORMAL'}</span>
              </button>

              <button
                onClick={() => {
                  const next = !lensTapEnabled;
                  setLensTapEnabled(next);
                  localStorage.setItem('lens_tap_trigger', String(next));
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm ${
                  lensTapEnabled
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                    : 'bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-500 dark:text-zinc-400'
                }`}
                title={
                  lensTapEnabled
                    ? 'Lens Tap Trigger ON: Tap/cover phone camera lens for 0.3s to start/stop record!'
                    : 'Enable Lens Tap Trigger'
                }
              >
                <Hand className="w-3.5 h-3.5 text-emerald-500" />
                <span>LENS TAP: {lensTapEnabled ? 'ON' : 'OFF'}</span>
                {lensTapEnabled && (
                  <span
                    className={`w-2 h-2 rounded-full transition-all ${
                      isLensCovered ? 'bg-emerald-500 animate-ping' : 'bg-emerald-500'
                    }`}
                  />
                )}
              </button>
            </>
          )}
        </div>

        {/* Right: Audio / Mic status */}
        <div className="flex items-center gap-2">
          {cameraOn && micOn && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs shadow-sm">
              <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
              <div className="w-16 h-1.5 bg-zinc-300 dark:bg-zinc-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-100 rounded-full"
                  style={{ width: `${audioLevel}%` }}
                />
              </div>
            </div>
          )}

          {cameraOn && !micOn && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 text-xs shadow-sm">
              <MicOff className="w-3.5 h-3.5 text-amber-500" />
              <span className="text-[10px] uppercase font-mono font-semibold">MUTED</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Video Viewport centering area */}
      <div className="flex-1 w-full min-h-0 flex items-center justify-center overflow-hidden py-1">
        <div
          className={`relative rounded-2xl bg-slate-950 border border-slate-800 shadow-2xl overflow-hidden flex items-center justify-center group transition-all duration-300 ${
            aspectMode === 'portrait'
              ? 'h-full max-h-full aspect-[9/16] w-auto max-w-full'
              : aspectMode === 'landscape'
              ? 'w-full max-w-full aspect-[16/9] h-auto max-h-full'
              : 'w-full h-full'
          }`}
          style={
            aspectMode === 'portrait'
              ? { aspectRatio: '9 / 16', height: '100%', maxHeight: '100%', width: 'auto', maxWidth: '100%' }
              : aspectMode === 'landscape'
              ? { aspectRatio: '16 / 9', width: '100%', maxWidth: '100%', height: 'auto', maxHeight: '100%' }
              : undefined
          }
        >
          {/* Active Camera Feed — always in DOM so ref is always available */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full transform transition-transform duration-200 ${mirrorClass} ${fitClass} ${
              isRealCamVisible ? 'block' : 'hidden'
            }`}
          />

          {/* Simulated Camera Feed Canvas */}
          <canvas
            ref={simCanvasRef}
            width={aspectMode === 'portrait' ? 1080 : 1920}
            height={aspectMode === 'portrait' ? 1920 : 1080}
            className={`w-full h-full ${fitClass} ${
              isSimCamVisible ? 'block' : 'hidden'
            }`}
          />

        {/* Lens Covered Indicator */}
        {isLensCovered && countdown === null && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-xs font-mono tracking-wider shadow-2xl flex items-center gap-2 animate-bounce border-2 border-emerald-300">
            <Hand className="w-4 h-4 fill-current" />
            <span>
              {isRecording
                ? 'LENS COVERED — RELEASE TO STOP RECORDING!'
                : 'LENS COVERED — RELEASE TO START 3-2-1!'}
            </span>
          </div>
        )}

        {/* 3-2-1 Audio Countdown Overlay triggered by Lens Cover Tap */}
        {countdown !== null && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setCountdown(null);
            }}
            className="absolute inset-0 z-40 bg-black/80 backdrop-blur-md flex flex-col items-center justify-center text-white cursor-pointer select-none"
          >
            <div className="flex flex-col items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-mono font-bold tracking-wider animate-pulse">
                <Hand className="w-4 h-4" />
                <span>LENS TAP DETECTED</span>
              </div>

              <div className="text-8xl sm:text-9xl font-black font-mono tracking-tighter text-white drop-shadow-[0_0_40px_rgba(52,211,153,0.9)]">
                {countdown === 0 ? 'START!' : countdown}
              </div>

              <p className="text-xs font-bold text-zinc-300 uppercase tracking-widest">
                Click anywhere to cancel countdown
              </p>
            </div>
          </div>
        )}

        {/* Camera Off / Standby Screen */}
        {!cameraOn && (
          <div className="flex flex-col items-center justify-center p-6 text-center text-slate-400 gap-3">
            <div className="w-16 h-16 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500 shadow-inner">
              <VideoOff className="w-8 h-8" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-wider text-slate-300 uppercase">Camera Off</p>
              <p className="text-xs text-slate-500 mt-1">Enable camera using the controls panel to view live stream</p>
            </div>
          </div>
        )}

        {/* Camera Error / Permission Notice */}
        {cameraError && cameraOn && !useSimulatedFeed && (
          <div className="absolute top-4 left-4 right-4 p-3 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-200 text-xs flex items-center gap-2 backdrop-blur-md z-30">
            <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">{cameraError} (Switched to simulated feed)</span>
          </div>
        )}

        {/* Overlay Frame Graphic (Center Video Overlay) */}
        {frameOverlayOn && selectedFrame.id !== 'none' && (
          <div
            className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center transition-opacity duration-150"
            style={{ opacity: frameOpacity }}
          >
            {selectedFrame.type === 'preset' && selectedFrame.svgContent ? (
              <div
                className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain"
                dangerouslySetInnerHTML={{ __html: selectedFrame.svgContent }}
              />
            ) : (
              <img
                key={`custom-${selectedFrame.id}`}
                src={selectedFrame.url}
                alt="Frame Overlay"
                className="w-full h-full object-contain pointer-events-none"
              />
            )}
          </div>
        )}

        {/* Wireframe "recording time" Badge (Anchored Bottom Center) */}
        <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 z-20">
          <div className={`px-4 py-1.5 rounded-xl border backdrop-blur-md shadow-2xl flex items-center gap-2.5 transition-all ${
            isRecording
              ? 'bg-slate-900/90 border-slate-600 text-slate-100 ring-2 ring-slate-400/20'
              : 'bg-slate-900/75 border-slate-800 text-slate-400'
          }`}>
            <span className={`w-2.5 h-2.5 rounded-full ${
              isRecording ? 'bg-slate-100 animate-pulse' : 'bg-slate-600'
            }`} />
            <span className="font-mono font-bold tracking-wider text-xs md:text-sm select-none">
              {isRecording ? formatTime(recordingTimeSeconds) : 'RECORDING TIME'}
            </span>
          </div>
        </div>
        </div>
      </div>

      {/* Frame Details & Aspect Ratio Controls Bar underneath video */}
      <div className="w-full flex-shrink-0 flex flex-wrap items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 px-1 gap-2">
        <div className="flex items-center gap-2">
          <span className="font-medium text-zinc-700 dark:text-zinc-300">ACTIVE FRAME:</span>
          <span className="px-2 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 font-mono text-[11px] text-zinc-800 dark:text-zinc-200">
            {frameOverlayOn ? selectedFrame.name : 'OFF'}
          </span>
        </div>

        {/* Orientation Aspect Mode Selector */}
        <div className="flex items-center gap-1.5 bg-zinc-200/80 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-300 dark:border-zinc-800">
          <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 px-1 uppercase tracking-wider">VIEW:</span>
          <button
            onClick={() => onSelectAspectMode('landscape')}
            className={`px-2 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 transition-all ${
              aspectMode === 'landscape'
                ? 'bg-zinc-800 text-zinc-100 dark:bg-zinc-200 dark:text-zinc-900 font-bold shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
            title="16:9 Widescreen Landscape"
          >
            <Monitor className="w-3 h-3" />
            <span>16:9 LANDSCAPE</span>
          </button>

          <button
            onClick={() => onSelectAspectMode('portrait')}
            className={`px-2 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 transition-all ${
              aspectMode === 'portrait'
                ? 'bg-zinc-800 text-zinc-100 dark:bg-zinc-200 dark:text-zinc-900 font-bold shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
            title="9:16 Vertical Portrait (Reels / Shorts)"
          >
            <Smartphone className="w-3 h-3" />
            <span>9:16 PORTRAIT</span>
          </button>

          <button
            onClick={() => onSelectAspectMode('fit')}
            className={`px-2 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 transition-all ${
              aspectMode === 'fit'
                ? 'bg-zinc-800 text-zinc-100 dark:bg-zinc-200 dark:text-zinc-900 font-bold shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
            title="Fit Full Video without cropping"
          >
            <Maximize2 className="w-3 h-3" />
            <span>FIT CONTAIN</span>
          </button>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className="flex items-center gap-1">
            <Disc className="w-3 h-3" />
            {useSimulatedFeed ? 'SIMULATED FEED' : 'LIVE WEBCAM'}
          </span>
          <span>1080P // 60 FPS</span>
        </div>
      </div>
    </div>
  );
};
