import React from 'react';
import { RecordedClip, StudioStage } from '../types';
import { Download, Film, CheckCircle, RotateCcw, Share2, Trash2 } from 'lucide-react';

// Inline WhatsApp SVG icon
const WhatsAppIconSmall: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

interface StageExportProps {
  clips: RecordedClip[];
  onSelectStage: (stage: StudioStage) => void;
  onClearAllClips: () => void;
  onDeleteClip: (id: string) => void;
  onWhatsAppShare: (clip: RecordedClip) => void;
  onFFSendShare?: (clip: RecordedClip) => void;
}

export const StageExport: React.FC<StageExportProps> = ({
  clips,
  onSelectStage,
  onClearAllClips,
  onDeleteClip,
  onWhatsAppShare,
  onFFSendShare,
}) => {
  const downloadClip = (clip: RecordedClip, index: number) => {
    const a = document.createElement('a');
    a.href = clip.url;
    a.download = `frame-studio-clip-${index + 1}-${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const copyClipLink = (clipUrl: string) => {
    navigator.clipboard.writeText(clipUrl).then(() => {
      alert('Clip data copied to clipboard!');
    }).catch(() => {});
  };

  if (clips.length === 0) {
    return (
      <div className="w-full min-h-[420px] rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 flex flex-col items-center justify-center text-center gap-4">
        <div className="w-16 h-16 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-500">
          <Download className="w-8 h-8" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
            NO RECORDINGS READY FOR EXPORT
          </h3>
          <p className="text-xs text-zinc-500 max-w-sm mt-1">
            Capture video recordings in Stage 1 to build your studio export gallery.
          </p>
        </div>
        <button
          onClick={() => onSelectStage('capture')}
          className="mt-2 px-5 py-2.5 rounded-xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 font-bold text-xs uppercase tracking-wider flex items-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          <span>START CAPTURING</span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-6">
      
      {/* Stage Header Info */}
      <div className="p-5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-widest text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Film className="w-4 h-4" />
            <span>STAGE 3: STUDIO MEDIA EXPORT GALLERY</span>
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            Download webm/mp4 recorded clips and snapshots with composited frame overlays
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onSelectStage('capture')}
            className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-semibold text-xs tracking-wider uppercase flex items-center gap-1.5 hover:bg-zinc-300 dark:hover:bg-zinc-700 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>RECORD MORE</span>
          </button>

          <button
            onClick={onClearAllClips}
            className="px-3 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-semibold text-xs tracking-wider uppercase hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            title="Clear all clips"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Grid of exportable clips */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {clips.map((clip, idx) => (
          <div
            key={clip.id}
            className="rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col shadow-sm group hover:border-zinc-400 dark:hover:border-zinc-600 transition-all"
          >
            {/* Video preview player */}
            <div className="relative aspect-video bg-zinc-950 overflow-hidden flex items-center justify-center">
              <video
                src={clip.url}
                controls
                className="w-full h-full object-contain"
              />
              <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-zinc-900/80 backdrop-blur-sm text-[10px] font-mono text-zinc-200 uppercase">
                CLIP #{idx + 1}
              </div>
            </div>

            {/* Metadata & Actions */}
            <div className="p-4 flex flex-col gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
                    {clip.frameName}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {clip.timestamp}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-1 font-mono">
                  FORMAT: WEBM / CANVAS PNG OVERLAY
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  onClick={() => downloadClip(clip, idx)}
                  className="py-2 px-2.5 rounded-xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1 hover:opacity-90 transition-opacity"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>DOWNLOAD</span>
                </button>

                <button
                  onClick={() => onWhatsAppShare(clip)}
                  className="py-2 px-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1 text-white hover:brightness-110 transition-all"
                  style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)' }}
                >
                  <WhatsAppIconSmall />
                  <span>WHATSAPP</span>
                </button>

                <button
                  onClick={() => onFFSendShare ? onFFSendShare(clip) : copyClipLink(clip.url)}
                  className="py-2 px-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1 hover:bg-emerald-500/20 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>FFSEND QR</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

    </div>
  );
};
