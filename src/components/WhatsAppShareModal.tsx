import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Wifi, WifiOff, Send, CheckCircle, AlertCircle, Loader2, RefreshCw, Smartphone, LogOut, Copy } from 'lucide-react';
import { RecordedClip } from '../types';

// Inline WhatsApp SVG icon (lucide-react doesn't include brand icons)
const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

type ModalState = 'disconnected' | 'connecting' | 'qr_scanning' | 'connected' | 'queuing' | 'queued' | 'success' | 'error';

interface WhatsAppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  clip: RecordedClip | null;
  autoQueue?: boolean;
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  isOpen,
  onClose,
  clip,
  autoQueue = false,
}) => {
  const [modalState, setModalState] = useState<ModalState>('disconnected');
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [queuedFilename, setQueuedFilename] = useState<string>('');
  const [sendQr, setSendQr] = useState<string | null>(null);
  const [sendLink, setSendLink] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [sendProgress, setSendProgress] = useState<string>('');
  const [copiedFilename, setCopiedFilename] = useState(false);
  const [pairSuccess, setPairSuccess] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const modalStateRef = useRef<ModalState>('disconnected');
  const hasAutoQueuedRef = useRef<boolean>(false);

  // Reset auto-queue flag when modal opens
  useEffect(() => {
    if (isOpen && clip) {
      hasAutoQueuedRef.current = false;
    }
  }, [isOpen, clip]);

  useEffect(() => {
    modalStateRef.current = modalState;
  }, [modalState]);

  // Check initial WA status when modal opens
  useEffect(() => {
    if (!isOpen) return;

    fetch('/api/wa/status')
      .then((r) => r.json())
      .then((data) => {
        if (data.status === 'ready') {
          setModalState('connected');
        } else if (data.status === 'qr_pending') {
          setModalState('qr_scanning');
        } else {
          setModalState('disconnected');
        }
      })
      .catch(() => setModalState('disconnected'));
  }, [isOpen]);

  // Cleanup SSE on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, []);

  const startSession = useCallback(() => {
    setModalState('connecting');
    setErrorMessage('');
    setQrImage(null);

    // Close any existing SSE connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    // Use POST via fetch first to trigger the SSE endpoint, then connect with EventSource
    // Since EventSource only supports GET, we'll use a workaround:
    // Start with a POST fetch to initiate, then check status polling
    fetch('/api/wa/start-session', { method: 'POST' }).catch(() => { });

    // Poll for QR + status using a repeating fetch
    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch('/api/wa/status');
        const data = await res.json();

        if (data.status === 'ready') {
          if (modalStateRef.current === 'qr_scanning') {
            // Keep the QR visible — mark it as scanned, let the user close it with X
            setPairSuccess(true);
          } else {
            setModalState('connected');
            clearInterval(pollInterval);
          }
        } else if (data.status === 'qr_pending' && data.hasQr) {
          // Fetch the latest QR
          setModalState('qr_scanning');
          // The QR image is in the SSE stream, but we also need to grab it
          // Let's also check the start-session SSE for QR updates
        } else if (data.status === 'error') {
          setModalState('error');
          setErrorMessage(data.error || 'Connection failed');
          clearInterval(pollInterval);
        }
      } catch {
        // ignore polling errors
      }
    }, 2000);

    // Also open a real SSE-like connection using fetch + ReadableStream for QR events
    const abortController = new AbortController();
    fetch('/api/wa/start-session', {
      method: 'POST',
      signal: abortController.signal,
    })
      .then(async (response) => {
        if (!response.body) return;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('event: ')) {
              currentEvent = line.slice(7).trim();
            } else if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                if (currentEvent === 'sent') {
                  setQueuedFilename(data.filename || queuedFilename);
                  setSendProgress('');
                  setModalState('success');
                  clearInterval(pollInterval);
                } else if (currentEvent === 'failed') {
                  clearInterval(pollInterval);
                  setErrorMessage((data.error || 'Send failed') + ' — send the filename again to retry.');
                  setModalState('error');
                } else if (data.qr) {
                  setPairSuccess(false);
                  setQrImage(data.qr);
                  setModalState('qr_scanning');
                } else if (data.status === 'ready' || data.status === 'authenticated') {
                  if (modalStateRef.current === 'qr_scanning') {
                    setPairSuccess(true);
                  } else {
                    setModalState('connected');
                    clearInterval(pollInterval);
                  }
                }
              } catch {
                // ignore parse errors
              }
            }
          }
        }
      })
      .catch(() => {
        // Connection closed or aborted
      });

    // Cleanup on close
    return () => {
      clearInterval(pollInterval);
      abortController.abort();
    };
  }, []);

  const queueClip = useCallback(async () => {
    if (!clip) return;

    setModalState('queuing');
    setSendProgress('Uploading video…');
    setErrorMessage('');
    setCopiedFilename(false);

    try {
      // Get the video blob from the clip URL
      let videoBlob: Blob;

      if (clip.url.startsWith('data:')) {
        // Data URL — convert to blob
        const res = await fetch(clip.url);
        videoBlob = await res.blob();
      } else if (clip.url.startsWith('blob:')) {
        // Object URL — use the original blob from the clip
        videoBlob = clip.blob;
      } else {
        throw new Error('Unsupported video format');
      }

      const ext = videoBlob.type.includes('webm') ? 'webm' : 'mp4';
      const filename = `studio-clip-${Date.now()}.${ext}`;

      setSendProgress('Queueing clip…');

      const response = await fetch(`/api/wa/queue-clip?filename=${encodeURIComponent(filename)}`, {
        method: 'POST',
        headers: {
          'Content-Type': videoBlob.type || 'video/mp4',
        },
        body: videoBlob,
      });

      const result = await response.json();

      if (!result.success) {
        throw new Error(result.error || 'Failed to queue clip');
      }

      setQueuedFilename(result.filename);
      setSendQr(result.sendQr || null);
      setSendLink(result.sendLink || '');
      setSendProgress('');
      setModalState('queued');
    } catch (err: any) {
      setModalState('error');
      setErrorMessage(err?.message || 'Failed to queue video');
    }
  }, [clip]);

  // Handle auto-queuing when we become connected
  useEffect(() => {
    if (autoQueue && modalState === 'connected' && clip && !hasAutoQueuedRef.current) {
      hasAutoQueuedRef.current = true;
      queueClip();
    }
  }, [autoQueue, modalState, clip, queueClip]);

  const copyFilename = useCallback(() => {
    if (!queuedFilename) return;
    navigator.clipboard.writeText(queuedFilename)
      .then(() => setCopiedFilename(true))
      .catch(() => setCopiedFilename(false));
  }, [queuedFilename]);

  const disconnect = useCallback(async () => {
    try {
      await fetch('/api/wa/disconnect', { method: 'POST' });
    } catch {
      // ignore
    }
    setModalState('disconnected');
    setQrImage(null);
  }, []);

  // Dismiss the pairing QR — session stays running in the background, so the
  // modal will flip to "Connected" automatically once the phone scans it.
  const dismissPairQr = useCallback(() => {
    setQrImage(null);
    setPairSuccess(false);
    setModalState(pairSuccess ? 'connected' : 'disconnected');
  }, [pairSuccess]);

  // Dismiss the send QR — the clip stays queued, just return to the send panel.
  const dismissSendQr = useCallback(() => {
    setSendQr(null);
    setModalState('connected');
  }, []);

  const resetAndClose = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setModalState('disconnected');
    setErrorMessage('');
    setSendProgress('');
    onClose();
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) resetAndClose(); }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]" />

      {/* Modal Card */}
      <div
        className="relative w-full max-w-md rounded-2xl overflow-hidden shadow-2xl animate-[scaleIn_0.25s_ease-out]"
        style={{
          background: 'linear-gradient(145deg, rgba(39,39,42,0.97), rgba(24,24,27,0.99))',
          border: '1px solid rgba(63,63,70,0.5)',
        }}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: '#25D366' }}>
              <WhatsAppIcon className="w-4.5 h-4.5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100 uppercase tracking-wider">WhatsApp Share</h3>
              <p className="text-[10px] text-zinc-500 font-mono">
                {modalState === 'connected' ? 'CONNECTED' : modalState === 'qr_scanning' ? 'SCAN QR CODE' : modalState === 'queuing' ? 'UPLOADING…' : modalState === 'queued' ? 'SEND FILENAME IN WHATSAPP' : modalState === 'success' ? 'SENT!' : 'NOT CONNECTED'}
              </p>
            </div>
          </div>
          <button
            onClick={resetAndClose}
            className="w-8 h-8 rounded-lg bg-zinc-800/80 flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-zinc-700 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 min-h-[280px] flex flex-col items-center justify-center gap-4">

          {/* ─── DISCONNECTED STATE ─── */}
          {modalState === 'disconnected' && (
            <div className="flex flex-col items-center gap-5 text-center w-full animate-[fadeIn_0.3s_ease-out]">
              <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 flex items-center justify-center">
                <WifiOff className="w-7 h-7 text-zinc-500" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-200">Connect your WhatsApp</p>
                <p className="text-xs text-zinc-500 mt-1 max-w-xs">
                  Scan a QR code with your phone to send video clips directly via WhatsApp
                </p>
              </div>
              <button
                onClick={startSession}
                className="w-full max-w-xs py-3 px-5 rounded-xl font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 text-white transition-all hover:brightness-110 active:scale-[0.98]"
                style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)' }}
              >
                <WhatsAppIcon className="w-4.5 h-4.5" />
                <span>Connect WhatsApp</span>
              </button>
            </div>
          )}

          {/* ─── CONNECTING STATE ─── */}
          {modalState === 'connecting' && (
            <div className="flex flex-col items-center gap-4 text-center animate-[fadeIn_0.3s_ease-out]">
              <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 flex items-center justify-center relative">
                <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-200">Initializing…</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Starting WhatsApp session. This may take a moment on first run.
                </p>
              </div>
            </div>
          )}

          {/* ─── QR SCANNING STATE ─── */}
          {modalState === 'qr_scanning' && (
            <div className="flex flex-col items-center gap-4 text-center w-full animate-[fadeIn_0.3s_ease-out]">
              {/* QR Code Display */}
              <div
                className="relative p-3 rounded-2xl"
                style={{
                  background: 'linear-gradient(135deg, rgba(37,211,102,0.15), rgba(18,140,126,0.08))',
                  border: '1px solid rgba(37,211,102,0.25)',
                  boxShadow: '0 0 40px rgba(37,211,102,0.08)',
                }}
              >
                {/* Animated corner accents */}
                <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 rounded-tl-2xl" style={{ borderColor: '#25D366' }} />
                <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 rounded-tr-2xl" style={{ borderColor: '#25D366' }} />
                <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 rounded-bl-2xl" style={{ borderColor: '#25D366' }} />
                <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 rounded-br-2xl" style={{ borderColor: '#25D366' }} />

                {/* X — close the QR. Scan links stay valid; reconnect anytime. */}
                <button
                  onClick={dismissPairQr}
                  aria-label="Close QR"
                  className="absolute -top-2.5 -right-2.5 w-8 h-8 rounded-full bg-zinc-800 border border-zinc-600 text-zinc-300 hover:text-white hover:bg-zinc-700 flex items-center justify-center transition-colors shadow-lg z-10"
                >
                  <X className="w-4 h-4" />
                </button>

                {qrImage ? (
                  <img
                    src={qrImage}
                    alt="WhatsApp QR Code"
                    className={'w-52 h-52 rounded-xl' + (pairSuccess ? ' opacity-20 blur-[2px]' : '')}
                    style={{ imageRendering: 'pixelated' }}
                  />
                ) : (
                  <div className="w-52 h-52 rounded-xl bg-zinc-800/50 flex items-center justify-center">
                    <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
                  </div>
                )}

                {/* Pairing succeeded — QR stays visible until the user closes it */}
                {pairSuccess && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none">
                    <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center animate-[bounceIn_0.4s_ease-out]">
                      <CheckCircle className="w-8 h-8 text-emerald-400" />
                    </div>
                  </div>
                )}
              </div>

              <div>
                {pairSuccess ? (
                  <>
                    <p className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-emerald-400" />
                      Linked — WhatsApp is connected
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-1 max-w-xs">
                      Tap the X to close this QR and continue.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-emerald-400" />
                      Scan with WhatsApp
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-1 max-w-xs">
                      Open WhatsApp on your phone → Settings → Linked Devices → Link a Device
                    </p>
                  </>
                )}
              </div>

              <button
                onClick={startSession}
                className="text-xs text-zinc-500 hover:text-zinc-300 flex items-center gap-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                Refresh QR Code
              </button>
            </div>
          )}

          {/* ─── CONNECTED STATE ─── */}
          {modalState === 'connected' && (
            <div className="flex flex-col items-center gap-4 text-center w-full animate-[fadeIn_0.3s_ease-out]">
              {/* Connected badge */}
              <div className="flex items-center gap-2 px-4 py-2 rounded-full" style={{ background: 'rgba(37,211,102,0.12)', border: '1px solid rgba(37,211,102,0.25)' }}>
                <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">WhatsApp Connected</span>
              </div>

              {/* Clip preview */}
              {clip && (
                <div className="w-full max-w-xs rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900/50">
                  <video
                    src={clip.url}
                    className="w-full aspect-video object-contain bg-black"
                    muted
                    playsInline
                  />
                  <div className="px-3 py-2 text-[10px] text-zinc-500 font-mono">
                    {clip.frameName} — {clip.timestamp}
                  </div>
                </div>
              )}

              {/* How it works */}
              <div className="w-full max-w-xs rounded-xl p-3" style={{ background: 'rgba(37,211,102,0.06)', border: '1px dashed rgba(37,211,102,0.25)' }}>
                <p className="text-[10px] text-zinc-400 leading-relaxed">
                  We'll queue the clip with a unique file name. Open WhatsApp on your phone
                  and in any chat, type that file name — the video will be delivered
                  to that chat automatically.
                </p>
              </div>

              {/* Queue button */}
              <button
                onClick={queueClip}
                disabled={!clip}
                className="w-full max-w-xs py-3 px-5 rounded-xl font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 text-white transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100"
                style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)' }}
              >
                <Send className="w-4 h-4" />
                <span>Queue Clip for Send</span>
              </button>

              {/* Disconnect link */}
              <button
                onClick={disconnect}
                className="text-[10px] text-zinc-600 hover:text-red-400 flex items-center gap-1 transition-colors"
              >
                <LogOut className="w-3 h-3" />
                Disconnect WhatsApp
              </button>
            </div>
          )}

          {/* ─── QUEUED STATE — scan to send ─── */}
          {modalState === 'queued' && (
            <div className="flex flex-col items-center gap-4 text-center w-full animate-[fadeIn_0.3s_ease-out]">
              <div>
                <p className="text-sm font-semibold text-zinc-200">Scan to send this clip</p>
                <p className="text-xs text-zinc-500 mt-1 max-w-xs">
                  Scan with any phone — it opens the admin's WhatsApp chat with the
                  file name pre-typed. Hit send, and the video is delivered to that chat automatically.
                </p>
              </div>

              {/* Send QR code */}
              <div
                className="relative p-3 rounded-2xl"
                style={{
                  background: 'linear-gradient(135deg, rgba(37,211,102,0.15), rgba(18,140,126,0.08))',
                  border: '1px solid rgba(37,211,102,0.25)',
                  boxShadow: '0 0 40px rgba(37,211,102,0.08)',
                }}
              >
                <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 rounded-tl-2xl" style={{ borderColor: '#25D366' }} />
                <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 rounded-tr-2xl" style={{ borderColor: '#25D366' }} />
                <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 rounded-bl-2xl" style={{ borderColor: '#25D366' }} />
                <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 rounded-br-2xl" style={{ borderColor: '#25D366' }} />

                {/* X — close the send QR. The clip stays queued under this filename. */}
                <button
                  onClick={dismissSendQr}
                  aria-label="Close send QR"
                  className="absolute -top-2.5 -right-2.5 w-8 h-8 rounded-full bg-zinc-800 border border-zinc-600 text-zinc-300 hover:text-white hover:bg-zinc-700 flex items-center justify-center transition-colors shadow-lg z-10"
                >
                  <X className="w-4 h-4" />
                </button>

                {sendQr ? (
                  <img src={sendQr} alt="Send QR" className="w-52 h-52 rounded-xl" style={{ imageRendering: 'pixelated' }} />
                ) : (
                  <div className="w-52 h-52 rounded-xl bg-zinc-800/50 flex items-center justify-center">
                    <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
                  </div>
                )}
              </div>

              {/* Filename to be auto-typed */}
              <div className="w-full max-w-xs">
                <div className="flex items-center gap-2 rounded-xl px-3 py-2.5" style={{ background: 'rgba(37,211,102,0.08)', border: '1px solid rgba(37,211,102,0.25)' }}>
                  <span className="flex-1 text-left font-mono text-xs text-emerald-300 truncate">{queuedFilename}</span>
                  <button
                    onClick={copyFilename}
                    className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    {copiedFilename ? 'COPIED ✓' : 'COPY'}
                  </button>
                </div>
                {sendLink && (
                  <a
                    href={sendLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <Smartphone className="w-3 h-3" />
                    Open chat (auto-types file name)
                  </a>
                )}
                <p className="text-[10px] text-zinc-500 mt-2">
                  Waiting for "{queuedFilename}" to be sent…
                </p>
              </div>

              <button
                onClick={() => setModalState('connected')}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold uppercase tracking-wider hover:bg-zinc-700 transition-colors"
              >
                Queue Another Clip
              </button>
            </div>
          )}

          {/* ─── SENDING STATE ─── */}
          {modalState === 'queuing' && (
            <div className="flex flex-col items-center gap-4 text-center animate-[fadeIn_0.3s_ease-out]">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center relative" style={{ background: 'rgba(37,211,102,0.1)' }}>
                <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-200">Queueing video…</p>
                <p className="text-xs text-zinc-500 mt-1">{sendProgress || 'Please wait while the clip is being queued'}</p>
              </div>

              {/* Animated progress bar */}
              <div className="w-full max-w-xs h-1 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full animate-[shimmer_1.5s_infinite]"
                  style={{
                    background: 'linear-gradient(90deg, #25D366, #128C7E, #25D366)',
                    backgroundSize: '200% 100%',
                    width: '60%',
                  }}
                />
              </div>
            </div>
          )}

          {/* ─── SUCCESS STATE ─── */}
          {modalState === 'success' && (
            <div className="flex flex-col items-center gap-4 text-center animate-[fadeIn_0.3s_ease-out]">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center animate-[bounceIn_0.4s_ease-out]"
                style={{ background: 'rgba(37,211,102,0.15)' }}
              >
                <CheckCircle className="w-8 h-8 text-emerald-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-200">Video Sent Successfully!</p>
                <p className="text-xs text-zinc-500 mt-1">
                  <span className="text-zinc-300 font-mono">{queuedFilename}</span> was delivered to the chat you sent it from
                </p>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <button
                  onClick={() => setModalState('connected')}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold uppercase tracking-wider hover:bg-zinc-700 transition-colors"
                >
                  Send Another
                </button>
                <button
                  onClick={resetAndClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-white transition-all hover:brightness-110"
                  style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)' }}
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* ─── ERROR STATE ─── */}
          {modalState === 'error' && (
            <div className="flex flex-col items-center gap-4 text-center w-full animate-[fadeIn_0.3s_ease-out]">
              <div className="w-16 h-16 rounded-2xl bg-red-500/10 flex items-center justify-center">
                <AlertCircle className="w-8 h-8 text-red-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-200">Something went wrong</p>
                <p className="text-xs text-red-400/80 mt-1 max-w-xs font-mono">
                  {errorMessage || 'An unexpected error occurred'}
                </p>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <button
                  onClick={() => {
                    setErrorMessage('');
                    setModalState('connected');
                  }}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold uppercase tracking-wider hover:bg-zinc-700 transition-colors flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3 h-3" />
                  Try Again
                </button>
                <button
                  onClick={resetAndClose}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-400 text-xs font-bold uppercase tracking-wider hover:bg-zinc-700 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-800/60 flex items-center justify-between">
          <span className="text-[9px] text-zinc-600 font-mono">
            POWERED BY BAILEYS • END-TO-END ENCRYPTED
          </span>
          <div className="flex items-center gap-1">
            {modalState === 'connected' || modalState === 'queued' || modalState === 'success' ? (
              <Wifi className="w-3 h-3 text-emerald-400" />
            ) : (
              <WifiOff className="w-3 h-3 text-zinc-600" />
            )}
          </div>
        </div>
      </div>

      {/* Global Keyframe Animations */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes scaleIn {
          from { opacity: 0; transform: scale(0.92); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes bounceIn {
          0% { transform: scale(0.3); opacity: 0; }
          50% { transform: scale(1.08); }
          70% { transform: scale(0.96); }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes shimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>
    </div>
  );
};
