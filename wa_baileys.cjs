const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-terminal');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  delay,
} = require('@whiskeysockets/baileys');

const SESSION_DIR = path.resolve(__dirname, 'txt', 'wa-baileys-session');
const MODE = process.argv[2];
const PHONE = process.argv[3];
const VIDEO = process.argv[4];
const CAPTION = process.argv[5] || '';

let sock = null;

function toJid(phone) {
  let p = String(phone).replace(/\D/g, '');
  if (p.length === 10 && !p.startsWith('91')) p = '91' + p;
  return p + '@s.whatsapp.net';
}

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    browser: ['video-frame-studio', 'Chrome', '120.0.0.0'],
    printFullHistory: false,
    markOnlineOnConnect: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('SCAN THIS QR WITH THE ADMIN PHONE (WhatsApp > Linked Devices > Link a device):');
      qrcode.generate(qr, { small: true }, (out) => console.log(out));
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log('Logged out on the phone. Delete ' + SESSION_DIR + ' and re-run to pair again.');
        process.exit(1);
      }
      console.log('Disconnected (code ' + code + '), reconnecting in 3s...');
      delay(3000).then(connect);
    } else if (connection === 'open') {
      console.log('CONNECTED — admin number linked. Session saved in ' + SESSION_DIR);
      if (MODE === 'send') runSend().catch((e) => {
        console.log('SEND FAILED:', e.message);
        process.exit(1);
      });
    }
  });

  return sock;
}

function runSend() {
  return new Promise((resolve, reject) => {
    if (!PHONE || !VIDEO) {
      reject(new Error('usage: node wa_baileys.cjs send <phone> <video-file> [caption]'));
      return;
    }
    const jid = toJid(PHONE);
    const abs = path.resolve(VIDEO);
    if (!fs.existsSync(abs)) {
      reject(new Error('video file not found: ' + abs));
      return;
    }
    console.log('Sending ' + abs + ' to ' + jid.split('@')[0] + '...');
    sock.sendMessage(jid, {
      video: { url: abs, mimetype: 'video/mp4' },
      caption: CAPTION,
    }).then((msg) => {
      console.log('SENT — message id:', msg.key.id);
      setTimeout(() => process.exit(0), 1500);
      resolve();
    }).catch(reject);
  });
}

connect().catch((e) => {
  console.log('START FAILED:', e.message);
  process.exit(1);
});