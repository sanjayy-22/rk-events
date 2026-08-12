import React, { useState } from 'react';
import { OverlayFrame } from '../types';
import { PRESET_FRAMES } from '../data/frames';
import { X, Upload, Check, Image as ImageIcon, Sliders } from 'lucide-react';
import { syncFrameToOBS } from '../lib/obsSync';

interface FrameManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedFrame: OverlayFrame;
  onSelectFrame: (frame: OverlayFrame) => void;
  onUploadCustomFrame: (frame: OverlayFrame) => void;
  frameOpacity: number;
  onChangeFrameOpacity: (opacity: number) => void;
}

export const FrameManagerModal: React.FC<FrameManagerModalProps> = ({
  isOpen,
  onClose,
  selectedFrame,
  onSelectFrame,
  onUploadCustomFrame,
  frameOpacity,
  onChangeFrameOpacity,
}) => {
  const [customFrames, setCustomFrames] = useState<OverlayFrame[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFrameSelection = (frame: OverlayFrame) => {
    onSelectFrame(frame);
    // Sync to OBS automatically
    syncFrameToOBS(frame, 0).then((res) => {
      if (res?.success) {
        setSyncNotice(`Synced "${frame.name}" to OBS!`);
        setTimeout(() => setSyncNotice(null), 3000);
      }
    });
  };

  const handleFileUpload = (file: File) => {
    if (!file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      const newFrame: OverlayFrame = {
        id: `custom-${Date.now()}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        type: 'custom',
        url: dataUrl,
        opacity: 0.9,
      };

      setCustomFrames((prev) => [newFrame, ...prev]);
      onUploadCustomFrame(newFrame);
      handleFrameSelection(newFrame);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        
        {/* Header */}
        <div className="p-4 md:p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/90">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-wider uppercase text-zinc-900 dark:text-zinc-100">
                FRAME OVERLAY STUDIO
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Upload custom PNG frames or pick minimalist presets
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto flex flex-col gap-6">
          
          {/* Custom Upload Dropzone */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 mb-2">
              UPLOAD CUSTOM PNG OVERLAY
            </h4>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-6 text-center flex flex-col items-center justify-center transition-all cursor-pointer relative ${
                dragActive
                  ? 'border-zinc-800 bg-zinc-200 dark:border-zinc-300 dark:bg-zinc-800'
                  : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/50 hover:bg-zinc-100 dark:hover:bg-zinc-800/40'
              }`}
            >
              <input
                type="file"
                accept="image/png, image/svg+xml, image/webp"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleFileUpload(e.target.files[0]);
                }}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
              <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300 mb-2">
                <Upload className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Drag and drop your frame here or <span className="underline">browse files</span>
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                Transparent PNG / SVG recommended (16:9 ratio, 1920x1080)
              </p>
            </div>
          </div>

          {syncNotice && (
            <div className="text-[11px] font-mono font-bold bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 p-2.5 rounded-xl border border-emerald-500/30 animate-pulse flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>{syncNotice}</span>
            </div>
          )}

          {/* Opacity Control Slider */}
          <div className="p-3 rounded-xl bg-zinc-200/60 dark:bg-zinc-800/60 border border-zinc-300 dark:border-zinc-700 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <span className="flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                <span>OVERLAY OPACITY</span>
              </span>
              <span className="font-mono text-zinc-900 dark:text-zinc-100">
                {Math.round(frameOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={frameOpacity}
              onChange={(e) => onChangeFrameOpacity(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-zinc-300 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-zinc-900 dark:accent-zinc-100"
            />
          </div>

          {/* Preset Frame Gallery */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 mb-3">
              PRESET STUDIO FRAMES
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {/* Combine custom uploaded frames + preset frames */}
              {[...customFrames, ...PRESET_FRAMES].map((frame) => {
                const isSelected = selectedFrame.id === frame.id;
                return (
                  <button
                    key={frame.id}
                    onClick={() => handleFrameSelection(frame)}
                    className={`p-3 rounded-xl border text-left flex flex-col justify-between aspect-video relative transition-all group overflow-hidden ${
                      isSelected
                        ? 'bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 border-zinc-900 dark:border-zinc-100 shadow-md ring-2 ring-zinc-400/30'
                        : 'bg-zinc-50 dark:bg-zinc-950/80 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full z-10">
                      <span className="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300">
                        {frame.type}
                      </span>
                      {isSelected && (
                        <div className="w-4 h-4 rounded-full bg-zinc-100 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100 flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </div>

                    <p className="font-semibold text-xs truncate z-10 mt-auto">
                      {frame.name}
                    </p>

                    {/* SVG preview thumbnail background */}
                    {frame.svgContent && (
                      <div
                        className="absolute inset-0 opacity-20 pointer-events-none p-1"
                        dangerouslySetInnerHTML={{ __html: frame.svgContent }}
                      />
                    )}
                    {frame.url && (
                      <img
                        src={frame.url}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-xs tracking-wider uppercase hover:opacity-90 transition-opacity"
          >
            APPLY FRAME
          </button>
        </div>

      </div>
    </div>
  );
};
