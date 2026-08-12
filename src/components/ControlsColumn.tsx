import React, { useRef, useState, useEffect } from 'react';
import { CameraDevice, OverlayFrame, StudioStage } from '../types';
import {
  Video,
  Upload,
  ChevronRight,
  RefreshCw,
  Power,
  Mic,
  MicOff,
  Sliders,
  Layers,
  Music,
  X,
  Save,
  Clapperboard,
} from 'lucide-react';

interface ControlsColumnProps {
  isRecording: boolean;
  onToggleRecord: () => void;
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
  textContent: string;
  onTextContentChange: (content: string) => void;
  currentStage: StudioStage;
  onNextStage: () => void;
  musicTrack: { name: string; url: string } | null;
  onUploadMusic: (file: File) => void;
  onRemoveMusic: () => void;
  musicAudioRef: React.RefObject<HTMLAudioElement | null>;
}

export const ControlsColumn: React.FC<ControlsColumnProps> = ({
  isRecording,
  onToggleRecord,
  onOpenFrameUpload,
  cameraDevices,
  selectedDeviceId,
  onSelectDevice,
  onRefreshDevices,
  cameraOn,
  onToggleCamera,
  micOn,
  onToggleMic,
  frameOverlayOn,
  onToggleFrameOverlay,
  selectedFrame,
  textContent,
  onTextContentChange,
  currentStage,
  onNextStage,
  musicTrack,
  onUploadMusic,
  onRemoveMusic,
  musicAudioRef,
}) => {
  const musicInputRef = useRef<HTMLInputElement>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(true);
  // Auto-fetch the text file from local API or preloaded asset on mount
  useEffect(() => {
    fetch('/api/get-txt')
      .then((res) => {
        if (!res.ok) return fetch('/preloaded.txt').then((r) => r.text());
        return res.text();
      })
      .then((content) => {
        onTextContentChange(content);
      })
      .catch(() => {})
      .finally(() => setIsLoadingFile(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveTxt = async () => {
    setSaveError(null);
    try {
      // Primary: Save directly to disk via Vite server endpoint (no pickers/popups needed!)
      const res = await fetch('/api/save-txt', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: textContent,
      });

      if (res.ok) {
        setSavedFlash(true);
        setTimeout(() => setSavedFlash(false), 2000);
        return;
      }
      throw new Error(`Server returned status ${res.status}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save';
      setSaveError(`Save failed: ${msg}`);
      console.warn('File save error:', err);
    }
  };



  const handleMusicFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadMusic(file);
    }
    // reset input so same file can be re-selected
    e.target.value = '';
  };

  const handleRemove = () => {
    onRemoveMusic();
  };
  return (
    <div className="w-full h-full flex flex-col gap-4 p-5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm transition-colors overflow-y-auto">
      
      <div className="flex items-center justify-between pb-2 border-b border-zinc-200 dark:border-zinc-800">
        <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5" />
          <span>STUDIO CONTROLS</span>
        </h2>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
          NON-VIBGYOR
        </span>
      </div>



      {/* 1. WIREFRAME CONTROL: "record" */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          1. RECORD CONTROL
        </label>
        <button
          onClick={onToggleRecord}
          disabled={!cameraOn}
          className={`w-full py-3.5 px-4 rounded-xl font-bold tracking-wider uppercase text-sm flex items-center justify-center gap-2.5 transition-all shadow-md active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed ${
            isRecording
              ? 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700 dark:bg-zinc-200 dark:text-zinc-900 dark:hover:bg-zinc-100 ring-2 ring-zinc-500/30'
              : 'bg-zinc-900 text-zinc-100 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white'
          }`}
        >
          <span className={`w-3 h-3 rounded-full ${
            isRecording ? 'bg-zinc-300 dark:bg-zinc-800 animate-ping' : 'bg-zinc-100 dark:bg-zinc-900'
          }`} />
          <span>{isRecording ? 'STOP RECORDING' : 'RECORD VIDEO'}</span>
        </button>
      </div>



        {/* Text Editor */}
        <div className="mt-1 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Text Editor
            </label>
            <span className="text-[10px] font-mono text-zinc-400">
              txt/test.txt
            </span>
          </div>

          {isLoadingFile ? (
            <div className="flex items-center justify-center py-6 text-zinc-400 text-[11px] font-mono gap-2">
              <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
              </svg>
              Loading file...
            </div>
          ) : (
            <>
              <textarea
                value={textContent}
                onChange={(e) => onTextContentChange(e.target.value)}
                placeholder="Edit your content here..."
                spellCheck={false}
                className="w-full min-h-[140px] max-h-[260px] resize-y py-2.5 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono leading-relaxed focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 placeholder:text-zinc-400 transition-all"
              />
              {saveError && (
                <p className="text-[10px] text-red-500 font-mono px-1">{saveError}</p>
              )}
              <button
                onClick={handleSaveTxt}
                disabled={!textContent.trim()}
                className={`w-full py-2.5 px-4 rounded-xl font-bold tracking-widest uppercase text-xs flex items-center justify-center gap-2 transition-all shadow-sm disabled:opacity-40 disabled:cursor-not-allowed ${
                  savedFlash
                    ? 'bg-zinc-500 dark:bg-zinc-400 text-zinc-100 dark:text-zinc-900'
                    : 'bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-zinc-100 dark:text-zinc-900'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savedFlash ? '✓ SAVED!' : 'SAVE TEXT'}</span>
              </button>
            </>
          )}
        </div>

      {/* 3. WIREFRAME CONTROL: "camera drop down" */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            3. CAMERA SOURCE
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

      {/* 4. MUSIC UPLOAD */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          4. BACKGROUND MUSIC
        </label>

        {/* Hidden file input */}
        <input
          ref={musicInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleMusicFileChange}
        />

        {/* Upload button */}
        <button
          onClick={() => musicInputRef.current?.click()}
          className="w-full py-3 px-4 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 font-semibold tracking-wider uppercase text-xs border border-zinc-300 dark:border-zinc-700 flex items-center justify-center gap-2 transition-all"
        >
          <Music className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
          <span>{musicTrack ? 'CHANGE MUSIC' : 'UPLOAD MUSIC'}</span>
        </button>

        {/* Mini player when a track is loaded */}
        {musicTrack && (
          <div className="mt-1 px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 flex items-center gap-2.5">
            {/* Auto-play badge (no manual play — music starts with recording) */}
            <div
              className="flex-shrink-0 w-8 h-8 rounded-full bg-zinc-800 dark:bg-zinc-200 text-zinc-100 dark:text-zinc-900 flex items-center justify-center"
              title="Plays automatically when recording starts"
            >
              <Music className="w-3.5 h-3.5" />
            </div>

            {/* Track name */}
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                {musicTrack.name}
              </p>
              <p className="text-[10px] text-zinc-400 font-mono">
                {isRecording ? '▶ PLAYING · WILL MERGE ON STOP' : '⏸ AUTO-PLAYS ON RECORD'}
              </p>
            </div>

            {/* Remove */}
            <button
              onClick={handleRemove}
              className="flex-shrink-0 p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-all"
              title="Remove track"
            >
              <X className="w-3.5 h-3.5" />
            </button>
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

      {/* 5. WIREFRAME CONTROL: "next stage" */}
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
