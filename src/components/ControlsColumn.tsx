import React, { useState, useEffect, useRef } from 'react';
import { CameraDevice, OverlayFrame, StudioStage, MusicTrack } from '../types';
import {
  Video,
  Upload,
  ChevronRight,
  RefreshCw,
  Sliders,
  Music,
  X,
  Play,
  Pause,
  RotateCcw,
  Scissors,
  Check,
} from 'lucide-react';

interface ControlsColumnProps {
  isRecording: boolean;
  onToggleRecord: () => void;
  onUploadVideo: (file: File) => void;
  onOpenFrameUpload: () => void;
  cameraDevices: CameraDevice[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onRefreshDevices: () => void;
  cameraOn: boolean;
  onToggleCamera: () => void;
  micOn: boolean;
  onToggleMic: () => void;
  frameOverlayOn: boolean;
  onToggleFrameOverlay: () => void;
  selectedFrame: OverlayFrame;
  currentStage: StudioStage;
  onNextStage: () => void;
  musicTrack: MusicTrack | null;
  onUploadMusic: (file: File) => void;
  onUpdateMusicRange: (startTime: number, endTime: number) => void;
  onRemoveMusic: () => void;
  musicAudioRef: React.RefObject<HTMLAudioElement | null>;
}

export const ControlsColumn: React.FC<ControlsColumnProps> = ({
  isRecording,
  onToggleRecord,
  onUploadVideo,
  onOpenFrameUpload,
  cameraDevices,
  selectedDeviceId,
  onSelectDevice,
  onRefreshDevices,
  cameraOn,
  micOn,
  onToggleMic,
  frameOverlayOn,
  onToggleFrameOverlay,
  selectedFrame,
  currentStage,
  onNextStage,
  musicTrack,
  onUploadMusic,
  onUpdateMusicRange,
  onRemoveMusic,
  musicAudioRef,
}) => {
  const musicInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Audio preview playback state
  const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);
  const [previewCurrentTime, setPreviewCurrentTime] = useState<number>(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const totalDuration = musicTrack?.duration && musicTrack.duration > 0 ? musicTrack.duration : 180;
  const startTime = musicTrack?.startTime ?? 0;
  const endTime = musicTrack?.endTime !== undefined ? musicTrack.endTime : Math.min(totalDuration, 30);
  const cropDuration = Math.max(0.1, endTime - startTime);

  // Keep latest values in refs to avoid stale closures in audio event handlers
  const startTimeRef = useRef(startTime);
  const endTimeRef = useRef(endTime);
  const isPlayingRef = useRef(isPreviewPlaying);

  useEffect(() => {
    startTimeRef.current = startTime;
    endTimeRef.current = endTime;
  }, [startTime, endTime]);

  useEffect(() => {
    isPlayingRef.current = isPreviewPlaying;
  }, [isPreviewPlaying]);

  // Helper format seconds to mm:ss.s or mm:ss
  const formatTime = (sec: number, includeTenths = false) => {
    const sClamped = Math.max(0, sec);
    const m = Math.floor(sClamped / 60);
    const s = Math.floor(sClamped % 60);
    if (includeTenths) {
      const tenths = Math.floor((sClamped % 1) * 10);
      return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${tenths}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Initialize and sync audio object
  useEffect(() => {
    if (!musicTrack?.url) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
      }
      setIsPreviewPlaying(false);
      setPreviewCurrentTime(0);
      return;
    }

    let audio = previewAudioRef.current;
    if (!audio) {
      audio = new Audio();
      previewAudioRef.current = audio;
    }

    audio.src = musicTrack.url;
    audio.preload = 'auto';
    audio.currentTime = startTimeRef.current;
    setPreviewCurrentTime(startTimeRef.current);
    setIsPreviewPlaying(false);

    const onTimeUpdate = () => {
      if (!audio) return;
      const cur = audio.currentTime;
      setPreviewCurrentTime(cur);

      const targetEnd = endTimeRef.current;
      if (cur >= targetEnd) {
        audio.pause();
        audio.currentTime = startTimeRef.current;
        setPreviewCurrentTime(startTimeRef.current);
        setIsPreviewPlaying(false);
      }
    };

    const onPlay = () => setIsPreviewPlaying(true);
    const onPause = () => setIsPreviewPlaying(false);
    const onEnded = () => {
      if (audio) audio.currentTime = startTimeRef.current;
      setIsPreviewPlaying(false);
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.pause();
    };
  }, [musicTrack?.url]);

  // Stop preview if recording starts
  useEffect(() => {
    if (isRecording && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPreviewPlaying(false);
    }
  }, [isRecording]);

  const handleTogglePreview = () => {
    const audio = previewAudioRef.current;
    if (!audio || !musicTrack?.url) return;

    if (!audio.paused) {
      audio.pause();
      setIsPreviewPlaying(false);
    } else {
      // If current position is outside crop window or at end, jump back to start
      if (audio.currentTime < startTime || audio.currentTime >= endTime - 0.2) {
        audio.currentTime = startTime;
      }
      setPreviewCurrentTime(audio.currentTime);

      audio.play().then(() => {
        setIsPreviewPlaying(true);
      }).catch((err) => {
        console.warn('Audio play error:', err);
        setIsPreviewPlaying(false);
      });
    }
  };

  const handleStartChange = (val: number) => {
    const newStart = Math.max(0, Math.min(val, endTime - 0.5));
    onUpdateMusicRange(newStart, endTime);
    if (previewAudioRef.current) {
      previewAudioRef.current.currentTime = newStart;
      setPreviewCurrentTime(newStart);
    }
  };

  const handleEndChange = (val: number) => {
    const newEnd = Math.min(totalDuration, Math.max(val, startTime + 0.5));
    onUpdateMusicRange(startTime, newEnd);
  };

  const handleSetQuickPreset = (presetStart: number, presetEnd: number) => {
    const clampedStart = Math.max(0, Math.min(presetStart, totalDuration - 0.5));
    const clampedEnd = Math.min(totalDuration, Math.max(presetEnd, clampedStart + 0.5));
    onUpdateMusicRange(clampedStart, clampedEnd);
    if (previewAudioRef.current) {
      previewAudioRef.current.currentTime = clampedStart;
      setPreviewCurrentTime(clampedStart);
      if (isPreviewPlaying) {
        previewAudioRef.current.play().catch(() => {});
      }
    }
  };

  const handleReplay = () => {
    const audio = previewAudioRef.current;
    if (!audio || !musicTrack?.url) return;
    audio.currentTime = startTime;
    setPreviewCurrentTime(startTime);
    audio.play().then(() => {
      setIsPreviewPlaying(true);
    }).catch((err) => {
      console.warn('Audio replay error:', err);
    });
  };

  const handleMusicFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadMusic(file);
    }
    e.target.value = '';
  };

  const handleRemove = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setIsPreviewPlaying(false);
    onRemoveMusic();
  };

  // Compute percentages for visual timeline bar
  const startPercent = Math.max(0, Math.min(100, (startTime / totalDuration) * 100));
  const endPercent = Math.max(0, Math.min(100, (endTime / totalDuration) * 100));
  const cropWidthPercent = Math.max(0, endPercent - startPercent);
  const playheadPercent = Math.max(0, Math.min(100, (previewCurrentTime / totalDuration) * 100));
  const cropPlayProgress = cropDuration > 0
    ? Math.max(0, Math.min(100, ((previewCurrentTime - startTime) / cropDuration) * 100))
    : 0;

  return (
    <div className="w-full h-full flex flex-col gap-4 p-5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm transition-colors overflow-y-auto">
      
      <div className="flex items-center justify-between pb-2 border-b border-zinc-200 dark:border-zinc-800">
        <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5" />
          Studio Controls
        </h2>
        <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
          PANEL
        </span>
      </div>

      {/* 1. RECORD & UPLOAD VIDEO CONTROLS */}
      <div className="flex flex-col gap-2">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          1. RECORD OR IMPORT VIDEO
        </label>

        {/* Hidden video file input */}
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadVideo(file);
            }
            e.target.value = '';
          }}
        />

        <div className="flex flex-col sm:flex-row gap-2">
          {/* Record Live Button */}
          <button
            onClick={onToggleRecord}
            disabled={!cameraOn}
            className={`flex-1 py-3.5 px-3 rounded-xl font-bold tracking-wider uppercase text-xs flex items-center justify-center gap-2 transition-all shadow-md active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed ${
              isRecording
                ? 'bg-red-600 text-white hover:bg-red-700 ring-2 ring-red-400/30'
                : 'bg-zinc-900 text-zinc-100 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white'
            }`}
          >
            <span className={`w-2.5 h-2.5 rounded-full ${
              isRecording ? 'bg-white animate-ping' : 'bg-red-500'
            }`} />
            <span className="truncate">{isRecording ? 'STOP RECORDING' : 'RECORD LIVE'}</span>
          </button>

          {/* Upload Video Button */}
          <button
            onClick={() => videoInputRef.current?.click()}
            disabled={isRecording}
            className="flex-1 py-3.5 px-3 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 font-bold tracking-wider uppercase text-xs border border-zinc-300 dark:border-zinc-700 flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.99] disabled:opacity-50"
            title="Import an existing video from your device to apply template, music, and velocity effects"
          >
            <Upload className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400" />
            <span className="truncate">UPLOAD VIDEO</span>
          </button>
        </div>
      </div>

      {/* 2. CAMERA SOURCE */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            2. CAMERA SOURCE
          </label>
          <button
            onClick={onRefreshDevices}
            className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
            title="Scan camera devices"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="relative w-full">
          <select
            value={selectedDeviceId}
            onChange={(e) => onSelectDevice(e.target.value)}
            disabled={!cameraOn}
            className="w-full py-2.5 px-3 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-mono text-xs border border-zinc-300 dark:border-zinc-700 focus:outline-none focus:ring-1 focus:ring-zinc-400 transition-colors disabled:opacity-50 appearance-none cursor-pointer pr-8"
          >
            {cameraDevices.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `Camera ${device.deviceId.slice(0, 5)}`}
              </option>
            ))}
          </select>
          <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-500">
            <Video className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>

      <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />

      {/* 4. BACKGROUND MUSIC & AUDIO CROPPER */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-emerald-500" />
            <span>4. AUDIO CROPPER & MUSIC</span>
          </label>
          {musicTrack && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20 flex items-center gap-1">
              <Check className="w-3 h-3" />
              <span>{cropDuration.toFixed(1)}s CROPPED</span>
            </span>
          )}
        </div>

        {/* Hidden file input */}
        <input
          ref={musicInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleMusicFileChange}
        />

        {/* Upload / Change button */}
        <button
          onClick={() => musicInputRef.current?.click()}
          className="w-full py-2.5 px-4 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 font-semibold tracking-wider uppercase text-xs border border-zinc-300 dark:border-zinc-700 flex items-center justify-center gap-2 transition-all shadow-sm"
        >
          <Music className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
          <span>{musicTrack ? 'CHANGE AUDIO FILE' : 'UPLOAD MUSIC (MP3/WAV)'}</span>
        </button>

        {/* Interactive Audio Cropper & Live Preview Studio */}
        {musicTrack && (
          <div className="mt-1 p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-800 flex flex-col gap-3 shadow-inner">
            
            {/* Track Name, Total Duration, Remove */}
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
                  isPreviewPlaying || isRecording
                    ? 'bg-emerald-500 text-white animate-pulse'
                    : 'bg-zinc-800 text-zinc-200 dark:bg-zinc-200 dark:text-zinc-900'
                }`}>
                  <Scissors className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200 truncate" title={musicTrack.name}>
                    {musicTrack.name}
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">
                    FULL TRACK: {formatTime(totalDuration)}
                  </p>
                </div>
              </div>

              <button
                onClick={handleRemove}
                className="p-1 rounded-lg text-zinc-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-all flex-shrink-0"
                title="Remove Track"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Visual Waveform Timeline Track with Highlighted Cropped Range */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
                <span>00:00</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  CROPPED ZONE: {formatTime(startTime, true)} ➔ {formatTime(endTime, true)} ({cropDuration.toFixed(1)}s)
                </span>
                <span>{formatTime(totalDuration)}</span>
              </div>

              {/* Visual Track Bar */}
              <div className="relative h-6 w-full rounded-lg bg-zinc-200 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 overflow-hidden cursor-pointer">
                {/* Simulated Audio Waveform Bars */}
                <div className="absolute inset-0 flex items-center justify-between px-1 opacity-20 pointer-events-none">
                  {Array.from({ length: 36 }).map((_, i) => (
                    <div
                      key={i}
                      className="w-1 bg-zinc-800 dark:bg-zinc-200 rounded-full"
                      style={{ height: `${20 + (i % 7) * 11}%` }}
                    />
                  ))}
                </div>

                {/* Highlighted Crop Range */}
                <div
                  className="absolute top-0 bottom-0 bg-emerald-500/30 border-x-2 border-emerald-500 backdrop-blur-[1px] transition-all"
                  style={{
                    left: `${startPercent}%`,
                    width: `${cropWidthPercent}%`,
                  }}
                />

                {/* Live Playhead Indicator */}
                {isPreviewPlaying && (
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-white shadow-md z-10"
                    style={{ left: `${playheadPercent}%` }}
                  />
                )}
              </div>
            </div>

            {/* Dual Precision Sliders: Start Time & End Time */}
            <div className="grid grid-cols-1 gap-2.5 pt-1">
              
              {/* Start Time Slider & Controls */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-zinc-200/60 dark:bg-zinc-900/60 border border-zinc-300/80 dark:border-zinc-800">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-zinc-600 dark:text-zinc-400 font-semibold">1. START CROP:</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100 bg-zinc-300 dark:bg-zinc-800 px-2 py-0.5 rounded">
                    {formatTime(startTime, true)} ({startTime.toFixed(1)}s)
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={Math.max(0, endTime - 0.5)}
                  step={0.1}
                  value={startTime}
                  onChange={(e) => handleStartChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-zinc-300 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />

                <div className="flex items-center justify-between gap-1 text-[10px] font-mono pt-0.5">
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleStartChange(startTime - 5)}
                      disabled={startTime <= 0}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      -5s
                    </button>
                    <button
                      onClick={() => handleStartChange(startTime - 1)}
                      disabled={startTime <= 0}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      -1s
                    </button>
                  </div>
                  <button
                    onClick={() => handleStartChange(0)}
                    className="px-2 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold"
                  >
                    RESET (00:00)
                  </button>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleStartChange(startTime + 1)}
                      disabled={startTime >= endTime - 0.5}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      +1s
                    </button>
                    <button
                      onClick={() => handleStartChange(startTime + 5)}
                      disabled={startTime >= endTime - 0.5}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      +5s
                    </button>
                  </div>
                </div>
              </div>

              {/* End Time Slider & Controls */}
              <div className="flex flex-col gap-1 p-2 rounded-xl bg-zinc-200/60 dark:bg-zinc-900/60 border border-zinc-300/80 dark:border-zinc-800">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-zinc-600 dark:text-zinc-400 font-semibold">2. END CROP:</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100 bg-zinc-300 dark:bg-zinc-800 px-2 py-0.5 rounded">
                    {formatTime(endTime, true)} ({endTime.toFixed(1)}s)
                  </span>
                </div>

                <input
                  type="range"
                  min={startTime + 0.5}
                  max={totalDuration}
                  step={0.1}
                  value={endTime}
                  onChange={(e) => handleEndChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-zinc-300 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />

                <div className="flex items-center justify-between gap-1 text-[10px] font-mono pt-0.5">
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleEndChange(endTime - 5)}
                      disabled={endTime <= startTime + 0.5}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      -5s
                    </button>
                    <button
                      onClick={() => handleEndChange(endTime - 1)}
                      disabled={endTime <= startTime + 0.5}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      -1s
                    </button>
                  </div>
                  <button
                    onClick={() => handleEndChange(Math.min(totalDuration, startTime + 30))}
                    className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 font-bold"
                    title="Set end exactly 30 seconds after start point"
                  >
                    +30s CROP
                  </button>
                  <div className="flex gap-1">
                    <button
                      onClick={() => handleEndChange(endTime + 1)}
                      disabled={endTime >= totalDuration}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      +1s
                    </button>
                    <button
                      onClick={() => handleEndChange(endTime + 5)}
                      disabled={endTime >= totalDuration}
                      className="px-1.5 py-0.5 rounded bg-zinc-300 dark:bg-zinc-800 hover:bg-zinc-400 dark:hover:bg-zinc-700 font-bold disabled:opacity-30"
                    >
                      +5s
                    </button>
                  </div>
                </div>
              </div>

            </div>

            {/* Quick Presets Bar */}
            <div className="flex flex-wrap gap-1 text-[10px] font-mono">
              <span className="text-zinc-500 self-center mr-1">PRESETS:</span>
              <button
                onClick={() => handleSetQuickPreset(0, Math.min(totalDuration, 30))}
                className="px-2 py-1 rounded bg-zinc-200 dark:bg-zinc-900 hover:bg-zinc-300 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold"
              >
                0-30s
              </button>
              <button
                onClick={() => handleSetQuickPreset(30, Math.min(totalDuration, 60))}
                disabled={totalDuration < 30}
                className="px-2 py-1 rounded bg-zinc-200 dark:bg-zinc-900 hover:bg-zinc-300 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold disabled:opacity-40"
              >
                30-60s
              </button>
              <button
                onClick={() => handleSetQuickPreset(60, Math.min(totalDuration, 90))}
                disabled={totalDuration < 60}
                className="px-2 py-1 rounded bg-zinc-200 dark:bg-zinc-900 hover:bg-zinc-300 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold disabled:opacity-40"
              >
                60-90s
              </button>
              <button
                onClick={() => handleSetQuickPreset(0, totalDuration)}
                className="px-2 py-1 rounded bg-zinc-200 dark:bg-zinc-900 hover:bg-zinc-300 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold"
              >
                Full Track
              </button>
            </div>

            {/* Interactive Cropped Live Audio Preview Player */}
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={handleTogglePreview}
                  className={`flex-1 py-2.5 px-3 rounded-xl font-bold tracking-wider uppercase text-xs flex items-center justify-center gap-2 transition-all shadow-md active:scale-[0.99] ${
                    isPreviewPlaying
                      ? 'bg-emerald-500 hover:bg-emerald-600 text-white ring-2 ring-emerald-400/30'
                      : 'bg-zinc-800 hover:bg-zinc-900 dark:bg-zinc-200 dark:hover:bg-zinc-100 text-zinc-100 dark:text-zinc-900'
                  }`}
                >
                  {isPreviewPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      <span>PAUSE CROPPED AUDIO</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>PLAY CROPPED AUDIO ({cropDuration.toFixed(1)}s)</span>
                    </>
                  )}
                </button>

                <button
                  onClick={handleReplay}
                  className="p-2.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-all flex-shrink-0"
                  title="Replay from crop start"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              {/* Live Playback Scrubber & Time Tracker within Crop Window */}
              <div className="flex items-center gap-2 px-1 text-[10px] font-mono text-zinc-500">
                <span>{Math.max(0, previewCurrentTime - startTime).toFixed(1)}s</span>
                <div className="flex-1 h-2 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-100 rounded-full"
                    style={{ width: `${cropPlayProgress}%` }}
                  />
                </div>
                <span>{cropDuration.toFixed(1)}s</span>
              </div>
            </div>

          </div>
        )}
      </div>

      <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />

      {/* 2. FRAME OVERLAY / OBS TEMPLATE */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          2. FRAME OVERLAY / OBS TEMPLATE
        </label>
        <button
          onClick={onOpenFrameUpload}
          className="w-full py-3 px-4 rounded-xl bg-amber-500/10 dark:bg-amber-400/10 hover:bg-amber-500/20 dark:hover:bg-amber-400/20 text-amber-600 dark:text-amber-300 font-bold tracking-wider uppercase text-xs border border-amber-500/30 flex items-center justify-center gap-2 transition-all shadow-sm"
        >
          <Upload className="w-4 h-4 text-amber-500" />
          <span>OPEN TEMPLATE STUDIO & UPLOAD</span>
        </button>
      </div>

      <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />

      {/* 5. STAGE WORKFLOW */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          5. STAGE WORKFLOW
        </label>
        
        <button
          onClick={onNextStage}
          className="w-full py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-900 dark:bg-zinc-200 dark:hover:bg-white text-zinc-100 dark:text-zinc-900 font-bold tracking-widest uppercase text-xs flex items-center justify-between shadow-sm transition-all group"
        >
          <span className="truncate">
            {currentStage === 'capture' ? 'NEXT STAGE: REVIEW' : currentStage === 'review' ? 'NEXT STAGE: EXPORT' : 'RETURN TO CAPTURE'}
          </span>
          <ChevronRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
        </button>
      </div>

    </div>
  );
};
