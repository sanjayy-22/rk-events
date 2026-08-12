import React, { useState } from 'react';
import { X, QrCode, Copy, Check, ExternalLink, Download, RefreshCw, FileVideo, ShieldCheck } from 'lucide-react';

interface FFSendModalProps {
  isOpen: boolean;
  onClose: () => void;
  clipFileName?: string;
  qrCodeUrl?: string | null;
  downloadUrl?: string | null;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const FFSendModal: React.FC<FFSendModalProps> = ({
  isOpen,
  onClose,
  clipFileName,
  qrCodeUrl,
  downloadUrl,
  isLoading,
  error,
  onRetry,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopy = () => {
    if (downloadUrl) {
      navigator.clipboard.writeText(downloadUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/80 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        
        {/* Header */}
        <div className="p-4 md:p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/90">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-wider uppercase text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                <span>FFSEND DOWNLOAD QR</span>
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {clipFileName || 'Processed Studio Clip'}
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
        <div className="p-6 flex flex-col items-center justify-center gap-5 text-center">
          
          {isLoading ? (
            <div className="py-10 flex flex-col items-center gap-3">
              <RefreshCw className="w-10 h-10 text-emerald-500 animate-spin" />
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                Uploading clip via <code className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 font-mono text-xs">ffsend.exe</code>…
              </p>
              <p className="text-xs text-zinc-400">Generating secure share link & QR code</p>
            </div>
          ) : error ? (
            <div className="py-6 flex flex-col items-center gap-3">
              <div className="p-3 rounded-full bg-rose-500/10 text-rose-500 border border-rose-500/20">
                <X className="w-8 h-8" />
              </div>
              <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>
              {onRetry && (
                <button
                  onClick={onRetry}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-100 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-2"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Upload</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* QR Code Canvas/Image */}
              {qrCodeUrl ? (
                <div className="p-4 bg-white rounded-2xl shadow-inner border border-zinc-200 dark:border-zinc-700 flex flex-col items-center group relative">
                  <img
                    src={qrCodeUrl}
                    alt="Download QR Code"
                    className="w-52 h-52 object-contain"
                  />
                  <span className="text-[10px] font-mono text-zinc-500 mt-2 font-bold tracking-wider uppercase">
                    Scan with Phone Camera to Download
                  </span>
                </div>
              ) : null}

              {/* Shareable Link Input */}
              {downloadUrl && (
                <div className="w-full flex flex-col gap-1.5 text-left">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Direct Download URL
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={downloadUrl}
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-xl bg-zinc-200/80 dark:bg-zinc-800/80 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none truncate"
                    />
                    <button
                      onClick={handleCopy}
                      className="px-3.5 py-2 rounded-xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-opacity"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>COPIED</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>COPY</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 flex items-center justify-between">
          {downloadUrl && !isLoading ? (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-md transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>DOWNLOAD</span>
              <ExternalLink className="w-3 h-3 ml-0.5" />
            </a>
          ) : (
            <div />
          )}

          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-semibold text-xs uppercase tracking-wider hover:bg-zinc-300 dark:hover:bg-zinc-700 transition-colors"
          >
            CLOSE
          </button>
        </div>

      </div>
    </div>
  );
};
