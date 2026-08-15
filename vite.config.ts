import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { defineConfig, Plugin } from 'vite';

import os from 'os';
import { spawn, exec, execFile } from 'child_process';

/**
 * Upload a file to a Send server (send.vis.ee) using the Send v2 protocol.
 *
 * This replaces the standalone `ffsend.exe` binary, which Windows Defender
 * flags and deletes on download (the reason uploads kept failing). The full
 * client-side encryption and upload is implemented here natively so that the
 * resulting share URL opens correctly in the send.vis.ee web frontend.
 */

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function hkdfSha256(ikm: Buffer, info: string, length: number, salt: Buffer = Buffer.alloc(0)): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from(info, 'utf8'), length));
}

function aes128GcmSeal(key: Buffer, iv: Buffer, data: Buffer): Buffer {
  const cipher = crypto.createCipheriv('aes-128-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([encrypted, cipher.getAuthTag()]);
}

// ─── ECE (RFC 8188 aes128gcm) — what the send.vis.ee web frontend decrypts ───
const ECE_RECORD_SIZE = 1024 * 64;
const ECE_TAG_LENGTH = 16;

// ECE record nonce: nonceBase with the last 4 bytes XOR'd by the record seq.
function eceRecordNonce(nonceBase: Buffer, seq: number): Buffer {
  const nonce = Buffer.from(nonceBase);
  const m = nonce.readUIntBE(nonce.length - 4, 4);
  const xor = (m ^ seq) >>> 0;
  nonce.writeUIntBE(xor, nonce.length - 4, 4);
  return nonce;
}

// Encrypt `data` with ECE aes128gcm keyed on the raw 16-byte secret, matching
// the send.vis.ee web frontend's app/ece.js encryptStream().
function eceEncrypt(data: Buffer, secret: Buffer): Buffer {
  const salt = crypto.randomBytes(16);
  const fileKey = hkdfSha256(secret, 'Content-Encoding: aes128gcm\0', 16, salt);
  const nonceBase = hkdfSha256(secret, 'Content-Encoding: nonce\0', 16, salt).slice(0, 12);

  // 21-byte header: 16-byte salt | 4-byte record size (BE) | 1-byte keyid len
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUIntBE(ECE_RECORD_SIZE, 16, 4);
  header.writeUInt8(0, 20);

  const chunkSize = ECE_RECORD_SIZE - ECE_TAG_LENGTH - 1; // 65519
  const chunks: Buffer[] = [];
  for (let i = 0; i < data.length; i += chunkSize) {
    chunks.push(data.slice(i, i + chunkSize));
  }
  if (chunks.length === 0) {
    chunks.push(Buffer.alloc(0));
  }

  const parts: Buffer[] = [header];
  for (let i = 0; i < chunks.length; i++) {
    const isLast = i === chunks.length - 1;
    const chunk = chunks[i];
    let padded: Buffer;
    if (isLast) {
      padded = Buffer.concat([chunk, Buffer.from([2])]);
    } else {
      const padding = Buffer.alloc(ECE_RECORD_SIZE - chunk.length - ECE_TAG_LENGTH);
      padding.fill(0);
      padding[0] = 1;
      padded = Buffer.concat([chunk, padding]);
    }
    parts.push(aes128GcmSeal(fileKey, eceRecordNonce(nonceBase, i), padded));
  }

  return Buffer.concat(parts);
}

function inferSendMime(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const mimeByExt: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.txt': 'text/plain',
  };
  return mimeByExt[ext] || 'application/octet-stream';
}

async function uploadToSendV2(targetPath: string, host = 'https://send.vis.ee', downloadLimit = 20): Promise<string> {
  const filename = path.basename(targetPath);
  const data = fs.readFileSync(targetPath);

  // Key set matching the send.vis.ee web frontend's Keychain: metadata +
  // authentication keys from the raw secret; the file itself is ECE-encrypted.
  const secret = crypto.randomBytes(16);
  const metaKey = hkdfSha256(secret, 'metadata', 16);
  const authKey = hkdfSha256(secret, 'authentication', 64);

  // Encrypt metadata JSON {name, size, type, manifest} with a zero nonce. The
  // browser reads `size` for the download/progress and requires `manifest.files`
  // to render the download tile (archiveTile.preview reads manifest.files.length).
  const metaJson = JSON.stringify({
    name: filename,
    size: data.length,
    type: inferSendMime(filename),
    manifest: { files: [{ name: filename, size: data.length, type: inferSendMime(filename) }] },
  });
  const encryptedMeta = aes128GcmSeal(metaKey, Buffer.alloc(12), Buffer.from(metaJson, 'utf8'));

  // Encrypt the file bytes with ECE aes128gcm (what the web frontend decrypts)
  const encryptedFile = eceEncrypt(data, secret);

  const controller = new AbortController();
  // Allow up to 120 seconds for large HD video uploads
  const timeoutId = setTimeout(() => controller.abort(), 600000);

  let res: Response;
  try {
    res = await fetch(`${host}/api/upload`, {
      method: 'POST',
      headers: {
        Authorization: `send-v1 ${base64UrlEncode(authKey)}`,
        'X-File-Metadata': base64UrlEncode(encryptedMeta),
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(encryptedFile.length),
      },
      body: encryptedFile,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    const errText = (await res.text()).slice(0, 300);
    throw new Error(`upload failed (HTTP ${res.status}): ${errText}`);
  }

  const json = await res.json();
  const shareUrl = `${json.url}#${base64UrlEncode(secret)}`;

  // Apply the download limit (previously `ffsend upload --downloads 20`)
  try {
    await fetch(`${host}/api/params/${json.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner_token: json.owner, dlimit: downloadLimit }),
    });
  } catch { /* best effort — the share link still works without it */ }

  return shareUrl;
}

// ─── WhatsApp (Baileys) Session Singleton ───────────────────────────────────
import { createRequire } from 'node:module';
const nodeRequire = createRequire(import.meta.url);
const {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  delay,
} = nodeRequire('@whiskeysockets/baileys');
const qrcode = nodeRequire('qrcode');

const WA_SESSION_DIR = path.resolve(__dirname, 'txt', 'wa-baileys-session');

// Baileys version cache — fetching from GitHub on every connect is what makes
// connection slow. Fetch once with a 3s timeout, fall back to the bundled version.
const DEFAULT_WA_VERSION = [2, 3000, 1043857760];
let waVersionCache: number[] | null = null;

async function getWaVersion(): Promise<number[]> {
  if (waVersionCache) return waVersionCache;
  try {
    const { version } = await Promise.race([
      fetchLatestBaileysVersion(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('version fetch timed out')), 3000)),
    ]);
    if (Array.isArray(version) && version.length === 3) {
      waVersionCache = version;
      return version;
    }
    throw new Error('bad version payload');
  } catch (e) {
    console.log('[WA] Using bundled version (fetch failed: ' + (e as Error).message + ')');
    waVersionCache = DEFAULT_WA_VERSION;
    return waVersionCache;
  }
}

type WaStatus = 'disconnected' | 'initializing' | 'qr_pending' | 'authenticated' | 'ready' | 'error';

interface WaSessionState {
  status: WaStatus;
  client: any | null;
  latestQr: string | null;
  error: string | null;
  sseClients: Set<any>;
  manualClose: boolean;
}

const waSession: WaSessionState = {
  status: 'disconnected',
  client: null,
  latestQr: null,
  error: null,
  sseClients: new Set(),
  manualClose: false,
};

function broadcastWaSSE(event: string, data: string) {
  for (const res of waSession.sseClients) {
    try {
      res.write(`event: ${event}\ndata: ${data}\n\n`);
    } catch {
      // client disconnected
    }
  }
}

async function initializeWaClient() {
  if (waSession.status === 'initializing' || waSession.status === 'ready') {
    return; // Already starting or connected
  }

  waSession.status = 'initializing';
  waSession.latestQr = null;
  waSession.error = null;

  try {
    const sessionDataPath = WA_SESSION_DIR;
    fs.mkdirSync(sessionDataPath, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(sessionDataPath);
    const version = await getWaVersion();

    const sock = makeWASocket({
      version,
      auth: state,
      browser: ['video-frame-studio', 'Chrome', '120.0.0.0'],
      printFullHistory: false,
      syncFullHistory: false,
      markOnlineOnConnect: true,
      qrTimeout: 300000, // keep QR valid for 5 minutes
      generateHighQualityLinkPreview: false,
    });

    sock.ev.on('creds.update', saveCreds);

    // Listen for incoming and outgoing messages: automatically detect filename match and send video immediately!
    sock.ev.on('messages.upsert', async ({ messages, type }: { messages: any[]; type: string }) => {
      if (pendingClips.size === 0) return;

      for (const msg of messages) {
        if (msg.message?.protocolMessage) continue;

        // Extract message text from any format (conversation, extended text, caption)
        const bodyText =
          msg.message?.conversation ||
          msg.message?.extendedTextMessage?.text ||
          msg.message?.videoMessage?.caption ||
          msg.message?.imageMessage?.caption ||
          '';

        const text = (bodyText || '').trim();
        const jid = msg.key.remoteJid;
        if (!text || !jid) continue;

        console.log('[WA] Detected message in chat ' + jid + ' (fromMe=' + !!msg.key.fromMe + '): "' + text + '"');

        const lowerMsg = text.toLowerCase().trim();
        const digitsInMsg = lowerMsg.replace(/\D/g, '');

        for (const [filename, clip] of pendingClips) {
          const fname = filename.toLowerCase();
          const baseName = fname.replace(/\.[^/.]+$/, ''); // e.g. studio-clip-1786194432517
          const digitsInFname = baseName.replace(/\D/g, '');

          // Instant Match Criteria:
          // 1. Message equals/contains full filename or base filename
          // 2. Message contains the timestamp numbers
          // 3. Message is a keyword like "send", "clip", "video", "get", "1"
          const isFilenameMatch = lowerMsg === fname || lowerMsg.includes(fname) || lowerMsg === baseName || lowerMsg.includes(baseName);
          const isDigitMatch = digitsInMsg.length >= 6 && digitsInFname.length >= 6 && (digitsInMsg.includes(digitsInFname) || digitsInFname.includes(digitsInMsg));
          const isKeywordMatch = ['send', 'clip', 'video', 'get', '1'].includes(lowerMsg);

          if (isFilenameMatch || isDigitMatch || isKeywordMatch) {
            console.log('[WA] ⚡ INSTANT MATCH: "' + filename + '" for message "' + text + '" -> Sending immediately to ' + jid);

            // Send a read receipt (blue ticks) ONLY because they requested a valid queued video
            if (!msg.key.fromMe) {
              try {
                await sock.readMessages([msg.key]);
              } catch (err) {
                // ignore
              }
            }

            let sentSuccess = false;

            // Attempt 1: Direct Video Message
            try {
              await sock.sendMessage(jid, {
                video: clip.buffer,
                mimetype: clip.mimetype || 'video/mp4',
                caption: '🎬 Video from Frame Studio — ' + filename,
                fileName: filename,
              });
              sentSuccess = true;
              console.log('[WA] ✅ Sent video message "' + filename + '" to ' + jid);
            } catch (vErr: any) {
              console.warn('[WA] Direct video send warning (' + (vErr?.message || vErr) + '), retrying via document fallback...');
            }

            // Attempt 2: Document File Fallback
            if (!sentSuccess) {
              try {
                await sock.sendMessage(jid, {
                  document: clip.buffer,
                  mimetype: clip.mimetype || 'video/mp4',
                  fileName: filename,
                  caption: '🎬 Video from Frame Studio — ' + filename,
                });
                sentSuccess = true;
                console.log('[WA] ✅ Sent document fallback "' + filename + '" to ' + jid);
              } catch (dErr: any) {
                console.error('[WA] ❌ Send failed for "' + filename + '":', dErr?.message || dErr);
              }
            }

            if (sentSuccess) {
              pendingClips.delete(filename);
              broadcastWaSSE('sent', JSON.stringify({ filename }));
              break; // Done with this clip
            } else {
              // Keep the clip queued (sending the filename again retries),
              // but tell the UI it didn't go through.
              broadcastWaSSE('failed', JSON.stringify({ filename, error: 'Send failed — video and document upload both rejected' }));
            }
          }
        }
      }
    });

    sock.ev.on('connection.update', async (update: any) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        waSession.latestQr = qr;
        waSession.status = 'qr_pending';
        const qrDataUrl = await qrcode.toDataURL(qr, { margin: 1 });
        broadcastWaSSE('qr', JSON.stringify({ qr: qrDataUrl }));
      }

      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        // 401 logged out / 403 forbidden / 405 client rejected / 419 session timeout —
        // the saved session is unusable, so wipe it and force a fresh QR scan.
        const badSessionCodes = [401, 403, 405, 419];
        if (code === DisconnectReason.loggedOut || badSessionCodes.includes(code) || waSession.manualClose) {
          const wipe = !waSession.manualClose && (code === DisconnectReason.loggedOut || badSessionCodes.includes(code));
          waSession.manualClose = false;
          waSession.status = 'disconnected';
          waSession.client = null;
          waSession.latestQr = null;
          if (wipe) {
            try {
              fs.rmSync(sessionDataPath, { recursive: true, force: true });
              console.log('[WA] Cleared invalid session (code ' + code + ') — rescan QR to pair fresh');
            } catch { /* ignore */ }
          }
          broadcastWaSSE('disconnected', JSON.stringify({ status: 'disconnected', reason: code || 'logged_out' }));
          return;
        }
        console.log('[WA] Disconnected (code ' + code + '), reconnecting in 3s...');
        waSession.status = 'disconnected';
        delay(3000).then(() => initializeWaClient());
      } else if (connection === 'open') {
        waSession.client = sock;
        waSession.status = 'ready';
        waSession.latestQr = null;
        broadcastWaSSE('authenticated', JSON.stringify({ status: 'authenticated' }));
        broadcastWaSSE('ready', JSON.stringify({ status: 'ready' }));
        console.log('[WA] WhatsApp (Baileys) client ready');
      }
    });
  } catch (err: any) {
    console.error('[WA] Failed to initialize:', err);
    waSession.status = 'error';
    waSession.error = err?.message || 'Failed to initialize WhatsApp';
    waSession.client = null;
    broadcastWaSSE('error', JSON.stringify({ error: waSession.error }));
  }
}


// In-memory store for pending video processing jobs
const videoJobs = new Map<string, { inputPath: string; outputPath: string; audioInputPath: string | null }>();

// Queued clips awaiting a filename trigger from WhatsApp
const pendingClips = new Map<string, { buffer: Buffer; mimetype: string }>();

// Chrome MediaRecorder produces WebM, which WhatsApp does not accept as a video
// upload — remux to MP4 (H.264 + AAC) so the send succeeds. Falls back to the
// original payload if remuxing fails (document fallback still delivers it).
async function prepareClipForSend(
  filename: string,
  buffer: Buffer,
  mimetype: string,
): Promise<{ filename: string; buffer: Buffer; mimetype: string }> {
  if (mimetype !== 'video/webm') {
    return { filename, buffer, mimetype };
  }
  try {
    console.log('[WA] Remuxing webm → mp4 for WhatsApp (' + buffer.length + ' bytes)…');
    const mp4 = await remuxWebmToMp4(buffer);
    console.log('[WA] Remuxed OK (' + mp4.length + ' bytes)');
    return { filename: filename.replace(/\.webm$/i, '.mp4'), buffer: mp4, mimetype: 'video/mp4' };
  } catch (re: any) {
    console.warn('[WA] Webm remux failed, will rely on document fallback: ' + (re?.message || re));
    return { filename, buffer, mimetype };
  }
}

// Temp files are used (not pipes) so the MP4 can be written with +faststart,
// which requires a seekable output.
function remuxWebmToMp4(buffer: Buffer): Promise<Buffer> {
  const inputPath = path.join(WA_SESSION_DIR, `remux_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.webm`);
  const outputPath = inputPath.replace(/\.webm$/, '.mp4');

  return new Promise((resolve, reject) => {
    fs.writeFileSync(inputPath, buffer);

    const cleanup = () => {
      try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch { /* ignore */ }
      try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch { /* ignore */ }
    };

    const ffmpeg = spawn('ffmpeg', [
      '-y',
      '-i', inputPath,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-crf', '28',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-movflags', '+faststart',
      outputPath,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });

    let stderrLog = '';
    ffmpeg.stderr.on('data', (d: Buffer) => { stderrLog += d.toString(); });

    ffmpeg.on('error', (e) => { cleanup(); reject(e); });

    ffmpeg.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        const out = fs.readFileSync(outputPath);
        cleanup();
        resolve(out);
      } else {
        cleanup();
        reject(new Error('ffmpeg remux failed (code ' + code + '): ' + stderrLog.split('\n').slice(-3).join(' | ')));
      }
    });
  });
}

// ─── OBS WebSocket v5 Singleton Manager ──────────────────────────────────────
interface ObsState {
  wsUrl: string;
  password?: string;
  sourceName: string;
  sceneNames: string[];
  connected: boolean;
  ws: any | null;
  lastError: string | null;
  lastSyncedAt?: string;
  lastSyncedFrame?: string;
  activeScene?: string;
}

const obsState: ObsState = {
  wsUrl: 'ws://localhost:4455',
  password: '',
  sourceName: 'Template Source',
  sceneNames: ['Scene 1', 'Scene 2', 'Scene 3', 'Scene 4'],
  connected: false,
  ws: null,
  lastError: null,
};

function connectObsWebSocket() {
  if (obsState.ws) {
    try { obsState.ws.close(); } catch {}
    obsState.ws = null;
  }

  // Use global WebSocket if available (Node 18+)
  const WSClass = typeof WebSocket !== 'undefined' ? WebSocket : null;
  if (!WSClass) {
    console.log('[OBS] Global WebSocket unavailable, using file sync fallback');
    return;
  }

  try {
    const ws = new WSClass(obsState.wsUrl);
    obsState.ws = ws;

    ws.onopen = () => {
      console.log('[OBS] WebSocket connection opened at ' + obsState.wsUrl);
    };

    ws.onmessage = (event: any) => {
      try {
        const msg = JSON.parse(event.data.toString());
        // OBS v5 Protocol: Hello (op: 0)
        if (msg.op === 0) {
          const authReq = msg.d?.authentication;
          let authString: string | undefined = undefined;

          if (authReq && obsState.password) {
            const secret = crypto.createHash('sha256').update(obsState.password + authReq.salt).digest('base64');
            authString = crypto.createHash('sha256').update(secret + authReq.challenge).digest('base64');
          }

          const identifyMsg = {
            op: 1,
            d: {
              rpcVersion: 1,
              authentication: authString,
            },
          };
          ws.send(JSON.stringify(identifyMsg));
        } else if (msg.op === 2) {
          // Identified (op: 2) -> Connection is fully authenticated & ready!
          obsState.connected = true;
          obsState.lastError = null;
          console.log('[OBS] ✅ Identified & authenticated with OBS Studio!');
        }
      } catch (err: any) {
        console.error('[OBS] Message parse error:', err);
      }
    };

    ws.onerror = (err: any) => {
      obsState.connected = false;
      obsState.lastError = err?.message || 'OBS WebSocket connection failed';
    };

    ws.onclose = () => {
      obsState.connected = false;
      obsState.ws = null;
    };
  } catch (err: any) {
    obsState.connected = false;
    obsState.lastError = err?.message || 'Failed to initialize OBS WebSocket';
  }
}

function sendObsRequest(requestType: string, requestData: any): boolean {
  const WSClass = typeof WebSocket !== 'undefined' ? WebSocket : null;
  if (!obsState.ws || !obsState.connected) {
    if (WSClass) connectObsWebSocket();
  }

  if (obsState.ws && obsState.ws.readyState === 1 /* OPEN */) {
    const payload = {
      op: 6,
      d: {
        requestType,
        requestId: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        requestData,
      },
    };
    try {
      obsState.ws.send(JSON.stringify(payload));
      return true;
    } catch (e: any) {
      console.warn('[OBS] Send request failed:', e);
    }
  }
  return false;
}

// Initial connection check
setTimeout(() => connectObsWebSocket(), 3000);

// ─── Remote Shutter / Phone Touch Controller Singleton ──────────────────────
const remoteSseClients = new Set<any>();
let remoteStudioState = {
  isRecording: false,
  recordingTimeSeconds: 0,
  isProcessing: false,
  processingProgress: 0,
  processingPhase: 'uploading',
  activeScene: 1,
  clientCount: 0,
};

function getLocalIpAddress(): string {
  try {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      const ifaceList = interfaces[name];
      if (ifaceList) {
        for (const iface of ifaceList) {
          if (iface.family === 'IPv4' && !iface.internal) {
            return iface.address;
          }
        }
      }
    }
  } catch (e) {
    // fallback
  }
  return '127.0.0.1';
}

function broadcastRemoteSSE(event: string, data: string) {
  for (const res of remoteSseClients) {
    try {
      res.write(`event: ${event}\ndata: ${data}\n\n`);
    } catch {
      // client disconnected
    }
  }
}

function localFileApiPlugin(): Plugin {
  return {
    name: 'local-file-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url === '/api/get-txt' && req.method === 'GET') {
          const filePath = path.resolve(__dirname, 'txt', 'test.txt');
          try {
            const content = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.end(content);
          } catch (e) {
            res.statusCode = 500;
            res.end(String(e));
          }
          return;
        }

        if (req.url === '/api/save-txt' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
          });
          req.on('end', () => {
            try {
              const txtDir = path.resolve(__dirname, 'txt');
              if (!fs.existsSync(txtDir)) fs.mkdirSync(txtDir, { recursive: true });
              const txtPath = path.join(txtDir, 'test.txt');

              // Only write to txt/test.txt — NEVER write to public/ which causes Vite HMR full page reloads
              fs.writeFileSync(txtPath, body, 'utf-8');

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, path: txtPath }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // --- OBS Studio Sync: Save Active Template to Disk & Send to OBS WebSocket ---
        if (req.url === '/api/save-obs-template' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const data = JSON.parse(body);
              const txtDir = path.resolve(__dirname, 'txt');
              if (!fs.existsSync(txtDir)) fs.mkdirSync(txtDir, { recursive: true });

              const sceneIndex = data.sceneIndex !== undefined ? Number(data.sceneIndex) : 0;
              
              let filePath = path.join(txtDir, 'obs_current_template.png');
              if (sceneIndex >= 1 && sceneIndex <= 4) {
                filePath = path.join(txtDir, `obs_scene_${sceneIndex}.png`);
              }

              const currentFilePath = path.join(txtDir, 'obs_current_template.png');
              let activeTargetFile = currentFilePath;

              if (data.dataUrl && data.dataUrl.startsWith('data:')) {
                const base64Data = data.dataUrl.replace(/^data:image\/\w+;base64,/, '');
                const buffer = Buffer.from(base64Data, 'base64');
                fs.writeFileSync(filePath, buffer);
                fs.writeFileSync(currentFilePath, buffer);
                activeTargetFile = currentFilePath;
                // Delete stale svg file if present to prevent OBS stacking
                const staleSvg = currentFilePath.replace(/\.png$/, '.svg');
                if (fs.existsSync(staleSvg)) {
                  try { fs.unlinkSync(staleSvg); } catch {}
                }
              } else if (data.svgContent) {
                const svgPath = filePath.replace(/\.png$/, '.svg');
                const currentSvgPath = currentFilePath.replace(/\.png$/, '.svg');
                fs.writeFileSync(svgPath, data.svgContent, 'utf-8');
                fs.writeFileSync(currentSvgPath, data.svgContent, 'utf-8');
                activeTargetFile = currentSvgPath;
                filePath = svgPath;
                // Delete stale png file if present to prevent OBS stacking
                if (fs.existsSync(currentFilePath)) {
                  try { fs.unlinkSync(currentFilePath); } catch {}
                }
              }

              const absPath = path.resolve(filePath);
              const absCurrentPath = path.resolve(activeTargetFile);

              // Update OBS input settings for target image source
              const sourceName = data.sourceName || obsState.sourceName || 'Template Source';
              sendObsRequest('SetInputSettings', {
                inputName: sourceName,
                inputSettings: { file: absCurrentPath },
              });
              sendObsRequest('SetInputSettings', {
                inputName: 'Frame Overlay',
                inputSettings: { file: absCurrentPath },
              });

              // Also switch scene if sceneIndex is 1-4
              if (sceneIndex >= 1 && sceneIndex <= 4) {
                const targetScene = obsState.sceneNames[sceneIndex - 1] || `Scene ${sceneIndex}`;
                sendObsRequest('SetCurrentProgramScene', { sceneName: targetScene });
                obsState.activeScene = targetScene;
              }

              obsState.lastSyncedAt = new Date().toLocaleTimeString();
              obsState.lastSyncedFrame = data.frameName || 'Custom Template';

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                success: true,
                localFilePath: absCurrentPath,
                sceneFilePath: absPath,
                obsConnected: obsState.connected,
                lastSyncedAt: obsState.lastSyncedAt,
                activeScene: obsState.activeScene,
              }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // --- OBS Studio Sync: Get OBS Connection Status ---
        if (req.url === '/api/obs-status' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            connected: obsState.connected,
            wsUrl: obsState.wsUrl,
            sourceName: obsState.sourceName,
            sceneNames: obsState.sceneNames,
            activeScene: obsState.activeScene,
            lastSyncedAt: obsState.lastSyncedAt,
            lastSyncedFrame: obsState.lastSyncedFrame,
            error: obsState.lastError,
            localFilePath: path.resolve(__dirname, 'txt', 'obs_current_template.png'),
          }));
          return;
        }

        // --- OBS Studio Sync: Update OBS Settings & Trigger Connection ---
        if (req.url === '/api/obs-config' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const config = JSON.parse(body);
              if (config.wsUrl) obsState.wsUrl = config.wsUrl;
              if (config.password !== undefined) obsState.password = config.password;
              if (config.sourceName) obsState.sourceName = config.sourceName;
              if (Array.isArray(config.sceneNames)) obsState.sceneNames = config.sceneNames;

              connectObsWebSocket();

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, connected: obsState.connected }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // --- OBS Studio Sync: Switch Active Program Scene ---
        if (req.url === '/api/obs-switch-scene' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const data = JSON.parse(body);
              const sceneName = data.sceneName || (data.sceneIndex ? obsState.sceneNames[data.sceneIndex - 1] : undefined);
              if (!sceneName) throw new Error('Missing sceneName or sceneIndex');

              const sent = sendObsRequest('SetCurrentProgramScene', { sceneName });
              if (sent) obsState.activeScene = sceneName;

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: sent, sceneName, obsConnected: obsState.connected }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // Clean txt and baileys session
        if (req.url === '/api/clean-txt' && req.method === 'POST') {
          try {
            const txtFolder = path.resolve(__dirname, 'txt');
            if (fs.existsSync(txtFolder)) {
              fs.rmSync(txtFolder, { recursive: true, force: true });
              fs.mkdirSync(txtFolder, { recursive: true });
            }
            console.log('[Clean] txt folder and Baileys session wiped clean successfully!');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ success: true, message: 'txt directory and Baileys session cleared' }));
          } catch (e: any) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: String(e?.message || e) }));
          }
          return;
        }

        // GET /api/download-video — Direct download fallback
        if (req.url?.startsWith('/api/download-video') && req.method === 'GET') {
          const url = new URL(req.url, `http://${req.headers.host}`);
          const filename = path.basename(url.searchParams.get('file') || '');
          const filePath = path.resolve(__dirname, 'txt', filename);
          if (filename && fs.existsSync(filePath)) {
            const stat = fs.statSync(filePath);
            res.writeHead(200, {
              'Content-Type': 'video/mp4',
              'Content-Length': stat.size,
              'Content-Disposition': `attachment; filename="${filename}"`,
            });
            fs.createReadStream(filePath).pipe(res);
          } else {
            res.statusCode = 404;
            res.end('File not found');
          }
          return;
        }

        // --- Video Processing: Step 1 — Upload blob, get jobId ---
        if (req.url === '/api/process-video' && req.method === 'POST') {
          const chunks: Buffer[] = [];
          req.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });
          req.on('end', () => {
            try {
              const buffer = Buffer.concat(chunks);
              const txtDir = path.resolve(__dirname, 'txt');
              if (!fs.existsSync(txtDir)) fs.mkdirSync(txtDir, { recursive: true });

              const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
              const inputPath = path.join(txtDir, `input_${jobId}.webm`);
              const outputPath = path.join(txtDir, `output_${jobId}.mp4`);

              fs.writeFileSync(inputPath, buffer);
              videoJobs.set(jobId, { inputPath, outputPath, audioInputPath: null, frameOverlayPath: null, frameOpacity: null });

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, jobId }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // --- Video Processing: Step 1b — Upload the original audio file to merge ---
        if (req.url?.startsWith('/api/process-video-audio') && req.method === 'POST') {
          const url = new URL(req.url, `http://${req.headers.host}`);
          const jobId = url.searchParams.get('jobId') || '';
          const startTimeStr = url.searchParams.get('startTime');
          const endTimeStr = url.searchParams.get('endTime');
          const startTime = startTimeStr ? parseFloat(startTimeStr) : 0;
          const endTime = endTimeStr ? parseFloat(endTimeStr) : null;
          const job = videoJobs.get(jobId);
          if (!job) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Job not found' }));
            return;
          }

          const chunks: Buffer[] = [];
          req.on('data', (chunk: Buffer) => chunks.push(chunk));
          req.on('end', () => {
            try {
              const buffer = Buffer.concat(chunks);
              if (buffer.length === 0) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Empty audio body' }));
                return;
              }

              const audioType = (req.headers['content-type'] || 'audio/mpeg').split(';')[0].trim().toLowerCase();
              const extMap: Record<string, string> = {
                'audio/mpeg': '.mp3',
                'audio/mp3': '.mp3',
                'audio/wav': '.wav',
                'audio/x-wav': '.wav',
                'audio/mp4': '.m4a',
                'audio/aac': '.aac',
                'audio/ogg': '.ogg',
                'audio/webm': '.webm',
                'audio/flac': '.flac',
              };
              const audioPath = path.join(path.resolve(__dirname, 'txt'), `audio_${jobId}${extMap[audioType] || '.mp3'}`);
              fs.writeFileSync(audioPath, buffer);
              job.audioInputPath = audioPath;
              job.audioStartTime = startTime;
              job.audioEndTime = endTime;

              console.log(`[FFmpeg] Saved music audio (${buffer.length} bytes, range: ${startTime}s - ${endTime}s) -> ${audioPath}`);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, audioPath, startTime, endTime }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // --- Video Processing: Step 1c — Upload the active frame overlay image to merge ---
        if (req.url?.startsWith('/api/process-video-frame') && req.method === 'POST') {
          const url = new URL(req.url, `http://${req.headers.host}`);
          const jobId = url.searchParams.get('jobId') || '';
          const opacityStr = url.searchParams.get('opacity');
          const opacity = opacityStr ? parseFloat(opacityStr) : 1.0;
          const job = videoJobs.get(jobId);
          if (!job) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Job not found' }));
            return;
          }

          const chunks: Buffer[] = [];
          req.on('data', (chunk: Buffer) => chunks.push(chunk));
          req.on('end', () => {
            try {
              const buffer = Buffer.concat(chunks);
              if (buffer.length === 0) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Empty frame overlay body' }));
                return;
              }

              const framePath = path.join(path.resolve(__dirname, 'txt'), `frame_${jobId}.png`);
              fs.writeFileSync(framePath, buffer);
              job.frameOverlayPath = framePath;
              job.frameOpacity = opacity;

              console.log(`[FFmpeg] Saved frame overlay to merge (${buffer.length} bytes, opacity=${opacity}) -> ${framePath}`);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, framePath }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // --- Video Processing: Step 2 — SSE progress stream ---
        if (req.url?.startsWith('/api/process-video-progress') && req.method === 'GET') {
          const url = new URL(req.url, `http://${req.headers.host}`);
          const jobId = url.searchParams.get('jobId');

          if (!jobId || !videoJobs.has(jobId)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Job not found' }));
            return;
          }

          const job = videoJobs.get(jobId)!;

          // SSE headers
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.flushHeaders?.();

          const sendSSE = (event: string, data: string) => {
            res.write(`event: ${event}\ndata: ${data}\n\n`);
          };

          sendSSE('progress', JSON.stringify({ progress: 0, phase: 'processing', status: 'Starting FFmpeg processing…' }));

          const enableReverse = url.searchParams.get('enableReverse') === 'true';
          const reverseStart = url.searchParams.get('reverseStart');
          const reverseEnd = url.searchParams.get('reverseEnd');
          const aspect = url.searchParams.get('aspect') || url.searchParams.get('aspectMode') || 'portrait';

          const scriptPath = path.resolve(__dirname, 'process_video.py');
          const pyArgs = [
            scriptPath,
            '--input', job.inputPath,
            '--output', job.outputPath,
            '--mode', 'output',
            '--slow-factor', '0.5',
            '--fast-factor', '2.0',
            '--aspect', aspect,
          ];
          if (aspect === 'portrait') {
            pyArgs.push('--target-width', '1080', '--target-height', '1920');
          } else if (aspect === 'landscape') {
            pyArgs.push('--target-width', '1920', '--target-height', '1080');
          }
          if (job.audioInputPath) {
            pyArgs.push('--audio', job.audioInputPath);
            if (job.audioStartTime && job.audioStartTime > 0.01) {
              pyArgs.push('--audio-start', String(job.audioStartTime));
            }
            if (job.audioEndTime && job.audioEndTime > (job.audioStartTime || 0)) {
              pyArgs.push('--audio-end', String(job.audioEndTime));
            }
          }
          if (job.frameOverlayPath && fs.existsSync(job.frameOverlayPath)) {
            pyArgs.push('--overlay', job.frameOverlayPath);
            if (job.frameOpacity !== null && job.frameOpacity !== undefined) {
              pyArgs.push('--overlay-opacity', String(job.frameOpacity));
            }
          }
          if (enableReverse) {
            pyArgs.push('--enable-reverse');
            if (reverseStart) pyArgs.push('--reverse-start', reverseStart);
            if (reverseEnd) pyArgs.push('--reverse-end', reverseEnd);
          }

          const pythonProcess = spawn('python', pyArgs, {
            stdio: ['pipe', 'pipe', 'pipe'],
          });

          let stdoutBuffer = '';
          let lastProgress = 0;

          pythonProcess.stdout.on('data', (data: Buffer) => {
            stdoutBuffer += data.toString();
            const lines = stdoutBuffer.split('\n');
            stdoutBuffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith('PROGRESS:')) {
                const pct = parseInt(trimmed.replace('PROGRESS:', ''), 10);
                if (!isNaN(pct) && pct > lastProgress) {
                  lastProgress = pct;
                  const phase = pct >= 95 ? 'encoding' : 'processing';
                  const status = pct >= 95
                    ? 'Finalizing encoding…'
                    : `Applying speed ramp effects… ${pct}%`;
                  sendSSE('progress', JSON.stringify({ progress: pct, phase, status }));
                }
              } else if (trimmed.startsWith('SUCCESS:')) {
                // Will handle in close event
              }
            }
          });

          let stderrLog = '';
          pythonProcess.stderr.on('data', (data: Buffer) => {
            stderrLog += data.toString();
          });

          pythonProcess.on('close', (code) => {
            if (code === 0 && fs.existsSync(job.outputPath)) {
              try {
                const processedBuffer = fs.readFileSync(job.outputPath);
                const base64Data = processedBuffer.toString('base64');
                const dataUrl = `data:video/mp4;base64,${base64Data}`;

                sendSSE('progress', JSON.stringify({ progress: 100, phase: 'complete', status: 'Processing complete!' }));
                sendSSE('complete', JSON.stringify({ success: true, processedVideo: dataUrl }));
              } catch (e) {
                sendSSE('error', JSON.stringify({ error: `Failed to read output: ${e}` }));
              }
            } else {
              console.warn('FFmpeg processing failed:', stderrLog);
              sendSSE('error', JSON.stringify({ error: stderrLog || `Process exited with code ${code}` }));
            }

            // Cleanup temp files
            try {
              if (fs.existsSync(job.inputPath)) fs.unlinkSync(job.inputPath);
              if (fs.existsSync(job.outputPath)) fs.unlinkSync(job.outputPath);
              if (job.audioInputPath && fs.existsSync(job.audioInputPath)) fs.unlinkSync(job.audioInputPath);
            } catch {
              // ignore
            }

            videoJobs.delete(jobId);
            res.end();
          });

          pythonProcess.on('error', (err) => {
            sendSSE('error', JSON.stringify({ error: `Failed to start Python: ${err.message}` }));
            videoJobs.delete(jobId);
            res.end();
          });

          // Handle client disconnect
          req.on('close', () => {
            try {
              pythonProcess.kill();
            } catch {
              // ignore
            }
          });

          return;
        }

        // ─── WhatsApp API Routes ─────────────────────────────────────────

        // POST /api/wa/start-session — SSE stream for QR code + auth events
        if (req.url === '/api/wa/start-session' && req.method === 'POST') {
          // Set up SSE response
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.flushHeaders?.();

          // Register this SSE client
          waSession.sseClients.add(res);

          // Send current status immediately
          const sendSSE = (event: string, data: string) => {
            try { res.write(`event: ${event}\ndata: ${data}\n\n`); } catch { /* */ }
          };

          if (waSession.status === 'ready') {
            sendSSE('ready', JSON.stringify({ status: 'ready' }));
          } else if (waSession.status === 'qr_pending' && waSession.latestQr) {
            sendSSE('qr', JSON.stringify({ qr: waSession.latestQr }));
          } else if (waSession.status === 'error') {
            sendSSE('error', JSON.stringify({ error: waSession.error }));
          }

          // Start initialization if not already running
          initializeWaClient();

          // Cleanup on disconnect
          req.on('close', () => {
            waSession.sseClients.delete(res);
          });

          return;
        }

        // GET /api/wa/status — Check current WhatsApp connection status
        if (req.url === '/api/wa/status' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            status: waSession.status,
            hasQr: !!waSession.latestQr,
            error: waSession.error,
          }));
          return;
        }

        // POST /api/wa/queue-clip — Queue a video clip under a filename.
        // Once connected, the user types the filename in any WhatsApp chat of
        // the linked number and the clip is delivered to that chat.
        if (req.url?.startsWith('/api/wa/queue-clip') && req.method === 'POST') {
          const url = new URL(req.url, `http://${req.headers.host}`);
          let filename = url.searchParams.get('filename') || `studio-clip-${Date.now()}.mp4`;
          filename = filename.replace(/[^\w.-]/g, '_');
          if (!filename) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'A valid clip filename was not provided' }));
            return;
          }

          const chunks: Buffer[] = [];
          req.on('data', (chunk: Buffer) => chunks.push(chunk));
          req.on('end', async () => {
            try {
              const buffer = Buffer.concat(chunks);
              if (buffer.length === 0) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Empty video body' }));
                return;
              }
              const mimetype = (req.headers['content-type'] || 'video/mp4').split(';')[0].trim();

              // Rename to .mp4 before storing so the filename shown on the QR
              // matches the final media and WhatsApp can play it back inline.
              const prepared = await prepareClipForSend(filename, buffer, mimetype);
              filename = prepared.filename;
              pendingClips.set(filename, { buffer: prepared.buffer, mimetype: prepared.mimetype });
              // Cap queue size to keep memory bounded (drop oldest)
              if (pendingClips.size > 10) {
                const oldest = pendingClips.keys().next().value;
                if (oldest) pendingClips.delete(oldest);
              }

              // Build the "send" QR: scans to wa.me/<connected number>?text=<filename>,
              // opening the chat with the admin number and pre-typing the filename.
              let sendLink = '';
              try {
                const credsPath = path.join(WA_SESSION_DIR, 'creds.json');
                if (fs.existsSync(credsPath)) {
                  const creds = JSON.parse(fs.readFileSync(credsPath, 'utf-8'));
                  const meId: string = creds?.me?.id || '';
                  const phone = meId.split(':')[0].replace(/\D/g, '');
                  if (phone) {
                    sendLink = `https://wa.me/${phone}?text=${encodeURIComponent(filename)}`;
                  }
                }
              } catch { /* ignore — manual send fallback still works */ }

              let sendQr = '';
              if (sendLink) {
                try {
                  sendQr = await qrcode.toDataURL(sendLink, { margin: 1 });
                } catch { /* ignore */ }
              }

              broadcastWaSSE('queued', JSON.stringify({ filename }));

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                success: true,
                filename,
                sendLink,
                sendQr,
                sendAsMessage: filename,
                pending: pendingClips.size,
              }));
              console.log('[WA] Queued clip "' + filename + '" (' + buffer.length + ' bytes)');
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });

          return;
        }

        // GET /api/wa/pending — List queued clips waiting for a filename trigger
        if (req.url === '/api/wa/pending' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ clips: [...pendingClips.keys()] }));
          return;
        }

        // POST /api/wa/disconnect — Disconnect WhatsApp session
        if (req.url === '/api/wa/disconnect' && req.method === 'POST') {
          try {
            if (waSession.client) {
              waSession.manualClose = true;
              await waSession.client.end('Disconnected by user');
            }
          } catch {
            // ignore kill errors
          }

          waSession.client = null;
          waSession.status = 'disconnected';
          waSession.latestQr = null;
          waSession.error = null;

          broadcastWaSSE('disconnected', JSON.stringify({ status: 'disconnected' }));

          // Clear all SSE clients
          for (const sseRes of waSession.sseClients) {
            try { sseRes.end(); } catch { /* */ }
          }
          waSession.sseClients.clear();

          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: true }));
          return;
        }

        // POST /api/ffsend-upload — Upload the selected video to the Send service
        // and build a QR code for the download URL.
        if (req.url === '/api/ffsend-upload' && req.method === 'POST') {
          const chunks: Buffer[] = [];
          req.on('data', (c) => chunks.push(c));
          req.on('end', async () => {
            try {
              let targetPath = '';
              const bodyStr = Buffer.concat(chunks).toString('utf-8');
              
              if (bodyStr.trim().startsWith('{')) {
                try {
                  const data = JSON.parse(bodyStr);
                  if (data.videoData) {
                    const txtDir = path.resolve(__dirname, 'txt');
                    if (!fs.existsSync(txtDir)) fs.mkdirSync(txtDir, { recursive: true });
                    const fname = path.basename(String(data.filename || `studio-clip-${Date.now()}.mp4`));
                    const outPath = path.join(txtDir, fname);
                    fs.writeFileSync(outPath, Buffer.from(data.videoData, 'base64'));
                    targetPath = outPath;
                    console.log('[FFSend] Saved incoming new clip video bytes to:', outPath);
                  } else if (data.filePath && fs.existsSync(data.filePath)) {
                    targetPath = path.resolve(data.filePath);
                  }
                } catch { /* ignore JSON parse error */ }
              }

              if (!targetPath || !fs.existsSync(targetPath)) {
                res.statusCode = 404;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'The selected video was not received for upload' }));
                return;
              }

              const filename = path.basename(targetPath);
              const fileSize = fs.statSync(targetPath).size;
              console.log(`[FFSend] Uploading exact recorded video file (${(fileSize / 1024 / 1024).toFixed(2)} MB):`, targetPath);

              // Prioritize Send servers that support large HD files (skip send.vis.ee if > 8MB due to nginx 413)
              const sendHosts = [
                'https://send.cyberjake.xyz',
                'https://send.nordgedanken.de',
                'https://send.clarketm.com',
                ...(fileSize < 8 * 1024 * 1024 ? ['https://send.vis.ee'] : []),
              ];

              let shareUrl: string | null = null;
              let lastError = '';

              for (const host of sendHosts) {
                try {
                  console.log(`[FFSend] Attempting upload to host: ${host}`);
                  shareUrl = await uploadToSendV2(targetPath, host);
                  if (shareUrl) {
                    console.log(`[FFSend] Successfully uploaded to ${host}!`);
                    break; // success
                  }
                } catch (upErr: any) {
                  lastError = String(upErr?.message || upErr).slice(0, 500);
                  console.warn(`[FFSend] Host ${host} failed (${lastError}), trying next host...`);
                }
              }

              // If public cloud send servers fail, fallback to direct local network download link
              if (!shareUrl) {
                console.warn('[FFSend] Cloud hosts timed out/failed. Using direct local download link.');
                const localIp = getLocalIpAddress();
                const port = (server?.config?.server?.port || 3000);
                shareUrl = `http://${localIp}:${port}/api/download-video?file=${encodeURIComponent(filename)}`;
              }

              try {
                const qrDataUrl = await qrcode.toDataURL(shareUrl, { margin: 1, width: 300 });
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({
                  success: true,
                  url: shareUrl,
                  qrCode: qrDataUrl,
                  filename,
                }));
                console.log('[FFSend] Upload successful! URL:', shareUrl);
              } catch (qrErr: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Failed to generate QR Code for ffsend URL: ' + (qrErr?.message || qrErr) }));
              }

            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // POST /api/keypress — Simulate OS-level keypress
        if (req.url?.startsWith('/api/keypress') && req.method === 'POST') {
          const url = new URL(req.url, `http://${req.headers.host}`);
          const key = url.searchParams.get('key');
          if (key && /^[1-4]$/.test(key)) {
            try {
              // Use PowerShell to send the keystroke to the OS
              exec(`powershell -c "$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys('${key}')"`, (error: any) => {
                if (error) console.error('[API] Keypress Error:', error);
              });
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, key }));
            } catch (e) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          } else {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid key' }));
          }
          return;
        }

        // ─── Remote Shutter / Phone Controller API ──────────────────────────

        // GET /api/network-info — Return local LAN IP, phone remote URL & QR code
        if (req.url === '/api/network-info' && req.method === 'GET') {
          try {
            const hostHeader = req.headers.host || '';
            const portMatch = hostHeader.match(/:(\d+)$/);
            const port = portMatch ? portMatch[1] : '3000';
            const localIp = getLocalIpAddress();
            const remoteUrl = `http://${localIp}:${port}?mode=remote`;
            const studioUrl = `http://${localIp}:${port}`;
            const qrDataUrl = await qrcode.toDataURL(remoteUrl, { margin: 1, width: 320 });

            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({
              success: true,
              ip: localIp,
              port,
              remoteUrl,
              studioUrl,
              qrCode: qrDataUrl,
              connectedRemotes: remoteSseClients.size,
            }));
          } catch (e: any) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: String(e) }));
          }
          return;
        }

        // GET /api/remote/events — Real-time SSE stream for PC Studio & Remote Phones
        if (req.url === '/api/remote/events' && req.method === 'GET') {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.flushHeaders?.();

          remoteSseClients.add(res);

          // Send current state and client count immediately
          res.write(`event: state\ndata: ${JSON.stringify(remoteStudioState)}\n\n`);
          broadcastRemoteSSE('clients', JSON.stringify({ count: remoteSseClients.size }));

          req.on('close', () => {
            remoteSseClients.delete(res);
            broadcastRemoteSSE('clients', JSON.stringify({ count: remoteSseClients.size }));
          });
          return;
        }

        // POST /api/remote/trigger — Phone touches screen to start/stop record or switch scene
        if (req.url?.startsWith('/api/remote/trigger') && req.method === 'POST') {
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(c));
          req.on('end', () => {
            try {
              let action = 'toggle';
              let scene: number | undefined = undefined;
              const bodyStr = Buffer.concat(chunks).toString('utf-8');

              if (bodyStr.trim().startsWith('{')) {
                try {
                  const parsed = JSON.parse(bodyStr);
                  if (parsed.action) action = parsed.action;
                  if (parsed.scene !== undefined) scene = Number(parsed.scene);
                } catch { /* */ }
              } else if (req.url) {
                const url = new URL(req.url, `http://${req.headers.host}`);
                action = url.searchParams.get('action') || 'toggle';
                const sc = url.searchParams.get('scene');
                if (sc) scene = Number(sc);
              }

              console.log(`[Remote] 📱 Phone Remote Action: "${action}" (scene: ${scene ?? 'none'})`);
              broadcastRemoteSSE('trigger', JSON.stringify({ action, scene, timestamp: Date.now() }));

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, action, scene, timestamp: Date.now() }));
            } catch (e: any) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // POST /api/remote/sync-state — Studio syncs live record/processing state to phones
        if (req.url === '/api/remote/sync-state' && req.method === 'POST') {
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(c));
          req.on('end', () => {
            try {
              const bodyStr = Buffer.concat(chunks).toString('utf-8');
              const data = JSON.parse(bodyStr);
              remoteStudioState = {
                ...remoteStudioState,
                ...data,
                clientCount: remoteSseClients.size,
              };
              broadcastRemoteSSE('state', JSON.stringify(remoteStudioState));
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true }));
            } catch (e: any) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: String(e) }));
            }
          });
          return;
        }

        // GET /api/remote/status — Get current studio state snapshot
        if (req.url === '/api/remote/status' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            success: true,
            state: remoteStudioState,
            connectedRemotes: remoteSseClients.size,
          }));
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), localFileApiPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching for txt and public directories to prevent page reloads when saving text files
      watch: process.env.DISABLE_HMR === 'true' ? null : {
        ignored: ['**/txt/**', '**/public/**'],
      },
    },
  };
});
