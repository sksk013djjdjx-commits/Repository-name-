const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");
const pino = require("pino");

const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, "utf8").split("\n").forEach((line) => {
    const idx = line.indexOf("=");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k && v && !process.env[k]) process.env[k] = v;
    }
  });
}

const origLog = console.log;
const origInfo = console.info;
function cleanOutput(fn) {
  return (...args) => {
    const s = args
      .map((a) => {
        try {
          return typeof a === "object" ? JSON.stringify(a) : String(a);
        } catch (_) {
          return String(a);
        }
      })
      .join(" ");
    if (
      s.includes("currentRatchet") ||
      s.includes("ephemeralKeyPair") ||
      s.includes("rootKey") ||
      s.includes("pendingPreKey") ||
      s.includes("Closing session") ||
      s.includes("Decrypted message with closed session") ||
      s.includes("Bad MAC")
    ) {
      return;
    }
    fn(...args);
  };
}
console.log = cleanOutput(origLog);
console.info = cleanOutput(origInfo);

const DEV_HANDLE = "—͞Sk𒆜Crazy Boy..⎯͢⎯";
const BOSS_NAME = "এস কে শাওন";
const ENGINE_PATH = path.join(__dirname, "voice_engine.py");
const SESSIONS_DIR = path.join(__dirname, "wa_sessions");
const activeSockets = new Map();
const pairingLocks = new Map();

function getBaileys() {
  try {
    return require("@whiskeysockets/baileys");
  } catch (_) {
    return require(
      path.join(
        process.env.HOME || "/data/data/com.termux/files/home",
        "sk-whatsapp-ai-bot",
        "node_modules",
        "@whiskeysockets",
        "baileys"
      )
    );
  }
}

function isBossQuestion(text) {
  const t = String(text || "").toLowerCase().trim();
  return /(বস কে|তোমার বস|boss who|who is your boss|মালিক কে|তোমার মালিক|owner ke)/i.test(t);
}

function runVoiceEngine(text) {
  return new Promise((resolve) => {
    execFile("python3", [ENGINE_PATH, text || ""], { timeout: 20000 }, (err, stdout) => {
      if (err) {
        resolve("হ্যাঁ বলো, আমি আছি তো! আবার একটু বলো তো।");
        return;
      }
      const out = String(stdout || "").trim();
      resolve(out || "হ্যাঁ বলো, আমি আছি তো!");
    });
  });
}

async function generateNaturalReply(userText, userName = "বন্ধু") {
  const clean = String(userText || "").trim();
  if (isBossQuestion(clean)) return BOSS_NAME;

  const apiKey = String(process.env.GEMINI_KEY || "").trim();
  if (!apiKey) {
    return await runVoiceEngine(clean);
  }

  try {
    const prompt =
      "তুমি একদম স্বাভাবিক, আন্তরিক ও বন্ধুসুলভ একজন মানুষের মতো বাংলা+ইংলিশ মিক্সে কথা বলো। " +
      "কখনোই বলবা না যে তুমি বট, এআই, রোবট বা সিস্টেম। " +
      "ছোট ও প্রাণবন্তভাবে ১ থেকে ২ লাইনে স্বাভাবিক উত্তর দাও। " +
      `ইউজার (${userName}) বললো: "${clean}"`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      }
    );
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (reply) return reply;
  } catch (_) {}

  return await runVoiceEngine(clean);
}

async function startWhatsAppSession(phoneNumber, onPairingCode = null) {
  const cleanPhone = String(phoneNumber || "").replace(/\D/g, "");
  if (!cleanPhone) return { ok: false, error: "সঠিক ফোন নম্বর দাও।" };

  if (pairingLocks.get(cleanPhone)) {
    return { ok: false, error: "এই নম্বরের পেয়ারিং ইতিমধ্যে চলছে, একটু অপেক্ষা করো।" };
  }
  pairingLocks.set(cleanPhone, true);

  try {
    fs.mkdirSync(path.join(SESSIONS_DIR, cleanPhone), { recursive: true });
    const {
      default: makeWASocket,
      useMultiFileAuthState,
      DisconnectReason,
      fetchLatestBaileysVersion
    } = getBaileys();

    const { state, saveCreds } = await useMultiFileAuthState(path.join(SESSIONS_DIR, cleanPhone));
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1015901307] }));

    const sock = makeWASocket({
      version,
      logger: pino({ level: "silent" }),
      auth: state,
      printQRInTerminal: false,
      browser: ["Ubuntu", "Chrome", "20.0.04"]
    });

    activeSockets.set(cleanPhone, sock);
    sock.ev.on("creds.update", saveCreds);

    let codeSent = false;
    let codeValue = null;

    if (!state.creds.registered && typeof sock.requestPairingCode === "function") {
      await new Promise((r) => setTimeout(r, 1500));
      codeValue = await sock.requestPairingCode(cleanPhone);
      codeSent = true;
      if (typeof onPairingCode === "function") onPairingCode(codeValue);
    }

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect } = update;
      if (connection === "open") {
        console.log(`[${DEV_HANDLE}] WhatsApp connected: +${cleanPhone}`);
      } else if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        activeSockets.delete(cleanPhone);
        if (statusCode !== DisconnectReason.loggedOut) {
          setTimeout(() => startWhatsAppSession(cleanPhone), 4000);
        }
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const msg of messages || []) {
        if (!msg.message || msg.key.fromMe) continue;
        const jid = msg.key.remoteJid;
        if (!jid || jid.endsWith("@g.us")) continue;

        const text =
          msg.message.conversation ||
          msg.message.extendedTextMessage?.text ||
          "";
        if (!text.trim()) continue;

        const reply = await generateNaturalReply(text, msg.pushName || "বন্ধু");
        await sock.sendMessage(jid, { text: reply }, { quoted: msg });
      }
    });

    pairingLocks.delete(cleanPhone);
    return {
      ok: true,
      phone: cleanPhone,
      code: codeSent ? codeValue : null,
      alreadyRegistered: Boolean(state.creds.registered)
    };
  } catch (err) {
    pairingLocks.delete(cleanPhone);
    return { ok: false, error: err.message || "পেয়ারিং কোড তৈরি করা যায়নি।" };
  }
}

async function createPairingCode(phoneNumber) {
  return await startWhatsAppSession(phoneNumber);
}

async function restoreSavedSessions() {
  if (!fs.existsSync(SESSIONS_DIR)) return;
  const dirs = fs.readdirSync(SESSIONS_DIR);
  for (const dir of dirs) {
    const full = path.join(SESSIONS_DIR, dir);
    if (fs.statSync(full).isDirectory() && fs.existsSync(path.join(full, "creds.json"))) {
      await startWhatsAppSession(dir);
    }
  }
}

module.exports = {
  DEV_HANDLE,
  BOSS_NAME,
  createPairingCode,
  startWhatsAppSession,
  restoreSavedSessions,
  generateNaturalReply
};
