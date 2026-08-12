import React, { useState } from 'react';
import { RecordedClip, StudioStage } from '../types';
import { Play, Pause, RotateCcw, ArrowRight, Download, Sliders, CheckCircle2 } from 'lucide-react';

// Inline WhatsApp SVG icon
const WhatsAppIconTiny: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

interface StageReviewProps {
  clips: RecordedClip[];
  onSelectStage: (stage: StudioStage) => void;
  onDeleteClip: (id: string) => void;
  onWhatsAppShare: (clip: RecordedClip) => void;
}

export const StageReview: React.FC<StageReviewProps> = ({
  clips,
  onSelectStage,
  onDeleteClip,
  onWhatsAppShare,
}) => {
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    clips.length > 0 ? clips[0].id : null
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeFilter, setActiveFilter] = useState<string>('none');

  const selectedClip = clips.find((c) => c.id === selectedClipId) || clips[0];

  const filterStyles: Record<string, string> = {
    none: '',
    grayscale: 'grayscale(100%)',
    highContrast: 'contrast(140%) grayscale(80%)',
    charcoal: 'contrast(160%) brightness(85%) grayscale(100%)',
    warmMuted: 'sepia(30%) contrast(110%) brightness(95%)',
  };

  if (clips.length === 0) {
    return (
      <div className="w-full min-h-[420px] rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 flex flex-col items-center justify-center text-center gap-4">
        <div className="w-16 h-16 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-500">
          <Sliders className="w-8 h-8" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
            NO RECORDINGS TO REVIEW
          </h3>
          <p className="text-xs text-zinc-500 max-w-sm mt-1">
            Return to Stage 1 Capture, press Record or Snapshot to capture video clips with your custom frame overlay.
          </p>
        </div>
        <button
          onClick={() => onSelectStage('capture')}
          className="mt-2 px-5 py-2.5 rounded-xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 font-bold text-xs uppercase tracking-wider flex items-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          <span>RETURN TO CAPTURE</span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col lg:flex-row gap-6">
      
      {/* Video / Snapshot Preview Player */}
      <div className="flex-1 flex flex-col gap-4">
        <div className="relative w-full aspect-video rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden flex items-center justify-center shadow-xl">
          {selectedClip && (
            <video
              src={selectedClip.url}
              controls
              autoPlay={false}
              className="w-full h-full object-contain"
              style={{ filter: filterStyles[activeFilter] }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
            />
          )}

          {/* Filter Badge */}
          {activeFilter !== 'none' && (
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-zinc-900/90 border border-zinc-700 text-[10px] font-mono text-zinc-200 uppercase tracking-wider backdrop-blur-sm">
              FILTER: {activeFilter}
            </div>
          )}
        </div>

        {/* Filter Controls Bar */}
        <div className="p-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase text-zinc-600 dark:text-zinc-400">
            <Sliders className="w-3.5 h-3.5" />
            <span>NEUTRAL VIDEO FILTERS:</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'none', label: 'NORMAL' },
              { id: 'grayscale', label: 'MONO' },
              { id: 'highContrast', label: 'CONTRAST' },
              { id: 'charcoal', label: 'CHARCOAL' },
              { id: 'warmMuted', label: 'SEPIA' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setActiveFilter(f.id)}
                className={`px-3 py-1 rounded-lg text-xs font-mono font-medium transition-all ${
                  activeFilter === f.id
                    ? 'bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Clip Selector Sidebar & Stage Navigator */}
      <div className="w-full lg:w-80 flex flex-col gap-4">
        <div className="p-4 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col gap-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-200 flex items-center justify-between">
            <span>RECORDED CLIPS ({clips.length})</span>
            <span className="font-mono text-[10px] text-zinc-400">STAGE 2</span>
          </h3>

          <div className="flex flex-col gap-2 max-h-[280px] overflow-y-auto pr-1">
            {clips.map((clip, index) => {
              const isSelected = selectedClip?.id === clip.id;
              return (
                <div
                  key={clip.id}
                  onClick={() => setSelectedClipId(clip.id)}
                  className={`p-2.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 border-zinc-900 dark:border-zinc-100 shadow-md'
                      : 'bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                  }`}
                >
                  <div className="w-12 h-10 rounded-lg bg-zinc-800 overflow-hidden shrink-0 flex items-center justify-center text-zinc-400 font-mono text-xs">
                    {clip.thumbnailUrl ? (
                      <img src={clip.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      `#${index + 1}`
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold truncate">
                      Clip #{index + 1} - {clip.frameName}
                    </p>
                    <p className="text-[10px] font-mono text-zinc-400 truncate">
                      {clip.timestamp}
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onWhatsAppShare(clip);
                      }}
                      className="p-1 rounded-md hover:bg-emerald-500/20 transition-colors"
                      title="Send via WhatsApp"
                      style={{ color: '#25D366' }}
                    >
                      <WhatsAppIconTiny className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteClip(clip.id);
                      }}
                      className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 p-1"
                      title="Delete clip"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-2">
            <button
              onClick={() => onSelectStage('export')}
              className="w-full py-3 px-4 rounded-xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 font-bold uppercase text-xs tracking-wider flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
            >
              <span>PROCEED TO STAGE 3 EXPORT</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => onSelectStage('capture')}
              className="w-full py-2 px-3 rounded-xl bg-transparent text-zinc-600 dark:text-zinc-400 font-semibold uppercase text-xs tracking-wider hover:text-zinc-900 dark:hover:text-zinc-100 text-center"
            >
              RECORD MORE CLIPS
            </button>
          </div>
        </div>
      </div>

    </div>
  );
};
