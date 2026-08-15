import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  QrCode,
  Copy,
  Check,
  ExternalLink,
  Wifi,
  Radio,
  X,
  Sparkles,
  Zap,
  Camera,
  CheckCircle2,
} from 'lucide-react';

interface RemoteShutterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTestTrigger: () => void;
  isRecording: boolean;
}

interface NetworkInfo {
  ip: string;
  port: string;
  remoteUrl: string;
  studioUrl: string;
  qrCode: string;
  connectedRemotes: number;
}

export const RemoteShutterModal: React.FC<RemoteShutterModalProps> = ({
  isOpen,
  onClose,
  onTestTrigger,
  isRecording,
}) => {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch local network info and QR code on modal open
  useEffect(() => {
    if (!isOpen) return;

    setIsLoading(true);
    fetch('/api/network-info')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setNetworkInfo(data);
        }
      })
      .catch((err) => console.warn('Failed to fetch network info:', err))
      .finally(() => setIsLoading(false));
  }, [isOpen]);

  const handleCopyLink = () => {
    if (networkInfo?.remoteUrl) {
      navigator.clipboard.writeText(networkInfo.remoteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
      <div
        className="relative w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-700 text-zinc-100 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-100 flex items-center gap-2">
                <span>PHONE REMOTE SHUTTER</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                  CAMO READY
                </span>
              </h2>
              <p className="text-[11px] text-zinc-400">Touch phone screen to start recording on PC</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 flex flex-col gap-4">
          {/* QR Code Section */}
          <div className="flex flex-col items-center justify-center p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-center gap-3">
            {isLoading ? (
              <div className="w-48 h-48 flex flex-col items-center justify-center gap-2 text-zinc-400 font-mono text-xs">
                <div className="w-6 h-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                <span>Generating QR Code…</span>
              </div>
            ) : networkInfo?.qrCode ? (
              <div className="flex flex-col items-center gap-2">
                <div className="p-2.5 rounded-xl bg-white shadow-lg">
                  <img
                    src={networkInfo.qrCode}
                    alt="Scan with phone"
                    className="w-44 h-44 rounded-lg object-contain"
                  />
                </div>
                <p className="text-[11px] font-mono font-semibold text-emerald-400 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Scan with Phone Camera to open Remote</span>
                </p>
              </div>
            ) : (
              <p className="text-xs text-zinc-400">Could not generate QR code</p>
            )}

            {/* Direct URL Input with Copy */}
            {networkInfo?.remoteUrl && (
              <div className="w-full flex items-center gap-1.5 p-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono">
                <input
                  type="text"
                  readOnly
                  value={networkInfo.remoteUrl}
                  className="flex-1 bg-transparent px-2 py-1 text-zinc-300 outline-none text-[11px] select-all truncate"
                />
                <button
                  onClick={handleCopyLink}
                  className="flex items-center gap-1 px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-sans font-semibold text-[11px] transition-colors flex-shrink-0"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Quick Setup Instructions */}
          <div className="p-3.5 rounded-xl bg-zinc-800/50 border border-zinc-800 flex flex-col gap-2 text-xs">
            <h3 className="font-bold text-[11px] uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-amber-400" />
              <span>How it works with Camo App</span>
            </h3>

            <ul className="flex flex-col gap-1 text-[11px] text-zinc-400 list-disc list-inside">
              <li>
                <strong className="text-zinc-200">1. Camo Camera:</strong> Keep Camo running as your camera source.
              </li>
              <li>
                <strong className="text-zinc-200">2. Open Remote on Phone:</strong> Scan the QR code above in your phone browser.
              </li>
              <li>
                <strong className="text-zinc-200">3. Tap Screen to Record:</strong> Touching the phone screen starts the 30s recording on this PC immediately!
              </li>
            </ul>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={() => {
                onTestTrigger();
              }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-1.5 transition-colors border border-zinc-700"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>{isRecording ? 'Stop Test' : 'Test Phone Trigger'}</span>
            </button>

            {networkInfo?.remoteUrl && (
              <a
                href={networkInfo.remoteUrl}
                target="_blank"
                rel="noreferrer"
                className="py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-1.5 transition-colors border border-zinc-700"
                title="Preview remote controller in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                <span className="hidden sm:inline">Preview</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
