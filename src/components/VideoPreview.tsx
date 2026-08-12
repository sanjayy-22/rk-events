import React, { useEffect, useRef, useState, useCallback } from 'react';
import { OverlayFrame } from '../types';
import { Camera, VideoOff, Mic, MicOff, Volume2, ShieldAlert, Disc, FlipHorizontal, Smartphone, Monitor, Maximize2 } from 'lucide-react';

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
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simCanvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [useSimulatedFeed, setUseSimulatedFeed] = useState<boolean>(true);

  // Video orientation & mirror controls
  const [isMirrored, setIsMirrored] = useState<boolean>(false); // default false so text is NOT reversed!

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

    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw video feed or sim canvas
    if (!useSimulatedFeed && videoRef.current) {
      ctx.drawImage(videoRef.current, 0, 0, 1280, 720);
    } else if (simCanvasRef.current) {
      ctx.drawImage(simCanvasRef.current, 0, 0, 1280, 720);
    }

    // Draw frame overlay if active
    if (frameOverlayOn && selectedFrame.id !== 'none') {
      ctx.globalAlpha = frameOpacity;
      if (selectedFrame.type === 'preset' && selectedFrame.svgContent) {
        const img = new Image();
        const svgBlob = new Blob([selectedFrame.svgContent], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        img.onload = () => {
          ctx.drawImage(img, 0, 0, 1280, 720);
          URL.revokeObjectURL(url);
          onTakeSnapshot(canvas.toDataURL('image/png'));
        };
        img.src = url;
        return;
      } else if (selectedFrame.url) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.drawImage(img, 0, 0, 1280, 720);
          onTakeSnapshot(canvas.toDataURL('image/png'));
        };
        img.src = selectedFrame.url;
        return;
      }
    }

    onTakeSnapshot(canvas.toDataURL('image/png'));
  }, [useSimulatedFeed, frameOverlayOn, selectedFrame, frameOpacity, onTakeSnapshot]);

  const fitClass = aspectMode === 'fit' ? 'object-contain' : 'object-cover';
  const mirrorClass = isMirrored ? '-scale-x-100' : 'scale-x-100';
  const isRealCamVisible = cameraOn && !useSimulatedFeed;
  const isSimCamVisible = cameraOn && useSimulatedFeed;

  return (
    <div className="w-full flex-1 flex flex-col gap-3 min-h-0 items-center justify-center">
      {/* Hidden Offscreen Canvas for composite snapshot exports */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Main Video Viewport container */}
      <div
        className={`relative w-full flex-1 min-h-0 rounded-2xl bg-slate-950 border border-slate-800 shadow-xl overflow-hidden flex items-center justify-center group transition-all duration-300 ${
          aspectMode === 'portrait' ? 'max-w-[420px] aspect-[9/16] my-auto' : 'w-full h-full'
        }`}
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
          width={1280}
          height={720}
          className={`w-full h-full ${fitClass} ${
            isSimCamVisible ? 'block' : 'hidden'
          }`}
        />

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

        {/* Overlay Frame Layer (SVG Preset or Uploaded Image) */}
        {cameraOn && frameOverlayOn && selectedFrame.id !== 'none' && (
          <div
            key={selectedFrame.id}
            className="absolute inset-0 pointer-events-none z-10 transition-opacity duration-300 flex items-center justify-center overflow-hidden"
            style={{ opacity: frameOpacity }}
          >
            {selectedFrame.type === 'preset' && selectedFrame.svgContent && (
              <div
                key={`preset-${selectedFrame.id}`}
                className="w-full h-full"
                dangerouslySetInnerHTML={{ __html: selectedFrame.svgContent }}
              />
            )}

            {selectedFrame.type === 'custom' && selectedFrame.url && (
              <img
                key={`custom-${selectedFrame.id}`}
                src={selectedFrame.url}
                alt="Frame Overlay"
                className="w-full h-full object-contain pointer-events-none"
              />
            )}
          </div>
        )}

        {/* Audio VU Level Meter Overlay (Top Right) */}
        {cameraOn && micOn && (
          <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/60 backdrop-blur-sm text-slate-300 text-xs">
            <Volume2 className="w-3.5 h-3.5 text-slate-400" />
            <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-slate-300 transition-all duration-100 rounded-full"
                style={{ width: `${audioLevel}%` }}
              />
            </div>
          </div>
        )}

        {/* Muted Mic Indicator (Top Right) */}
        {cameraOn && !micOn && (
          <div className="absolute top-3 right-3 z-20 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/60 backdrop-blur-sm text-slate-400 text-xs">
            <MicOff className="w-3.5 h-3.5" />
            <span className="text-[10px] uppercase font-mono">MUTED</span>
          </div>
        )}

        {/* Quick Toolbar: Snapshot, Mirror/Un-reverse, Aspect Modes */}
        {cameraOn && (
          <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 backdrop-blur-sm p-1 rounded-xl bg-slate-900/80 border border-slate-700/60 shadow-lg">
            <button
              onClick={handleCaptureSnapshot}
              className="px-2.5 py-1 rounded-lg hover:bg-slate-800 text-slate-200 text-xs font-semibold tracking-wide flex items-center gap-1 transition-all"
              title="Take Frame Snapshot"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">SNAPSHOT</span>
            </button>

            <div className="w-px h-4 bg-slate-700 mx-0.5" />

            {/* Un-reverse / Mirror Toggle */}
            <button
              onClick={() => setIsMirrored(!isMirrored)}
              className={`px-2 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all ${
                isMirrored
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'hover:bg-slate-800 text-slate-300'
              }`}
              title={isMirrored ? 'Text is Mirrored (Click to Un-reverse)' : 'Text is Normal (Un-reversed)'}
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>{isMirrored ? 'MIRRORED' : 'NORMAL'}</span>
            </button>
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
