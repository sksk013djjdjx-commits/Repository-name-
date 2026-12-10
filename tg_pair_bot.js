const { Telegraf } = require("telegraf");
const fs = require("fs");
const path = require("path");
const {
  DEV_HANDLE,
  createPairingCode,
  restoreSavedSessions,
  generateNaturalReply
} = require("./bridge_core");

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

const BOT_TOKEN = process.env.BOT_TOKEN || "";
if (!BOT_TOKEN || BOT_TOKEN.includes("এখানে-তোমার")) {
  console.error("❌ BOT_TOKEN পাওয়া যায়নি। Environment Variable বা .env ফাইলে BOT_TOKEN বসাও।");
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

const MENU = `✦━━━ 〔 ${DEV_HANDLE} 〕 ━━━✦
▸ /start — বট শুরু ও পরিচিতি
▸ /menu — কমান্ড লিস্ট
▸ /ping — সার্ভার স্পিড চেক
▸ /pair 8801XXXXXXXXX — WhatsApp পেয়ারিং কোড
✦━━━━━━━━━━━━━━━━━━━━━━━━━━✦`;

bot.start((ctx) => {
  ctx.reply(
    `✦━━━ 〔 ${DEV_HANDLE} 〕 ━━━✦\n` +
    `▸ পেয়ারিং করতে লেখো: /pair 8801XXXXXXXXX\n` +
    `▸ কমান্ড দেখতে লেখো: /menu\n` +
    `✦━━━━━━━━━━━━━━━━━━━━━━━━━━✦`
  );
});

bot.command("menu", (ctx) => {
  ctx.reply(MENU);
});

bot.command("ping", (ctx) => {
  ctx.reply(`⚡ Pong! ${DEV_HANDLE} সক্রিয় আছে।`);
});

bot.command("pair", async (ctx) => {
  const parts = String(ctx.message.text || "").trim().split(/\s+/);
  const rawPhone = parts.slice(1).join("");
  if (!rawPhone) {
    return ctx.reply("নম্বর দাও। উদাহরণ:\n/pair 8801828988772");
  }

  const waitMsg = await ctx.reply("⏳ পেয়ারিং কোড তৈরি হচ্ছে, একটু অপেক্ষা করো...");
  const res = await createPairingCode(rawPhone);

  if (res.ok && res.code) {
    await ctx.telegram
      .editMessageText(
        ctx.chat.id,
        waitMsg.message_id,
        undefined,
        `✦━━━ 〔 ${DEV_HANDLE} 〕 ━━━✦\n` +
        `▸ নম্বর: +${res.phone}\n` +
        `▸ পেয়ারিং কোড: ${res.code}\n` +
        `▸ WhatsApp > Linked Devices > Link with phone number-এ কোডটি বসাও।\n` +
        `✦━━━━━━━━━━━━━━━━━━━━━━━━━━✦`
      )
      .catch(() => {});
  } else if (res.ok && res.alreadyRegistered) {
    await ctx.telegram
      .editMessageText(
        ctx.chat.id,
        waitMsg.message_id,
        undefined,
        `✅ +${res.phone} নম্বরের WhatsApp সেশন ইতিমধ্যে সংযুক্ত আছে।`
      )
      .catch(() => {});
  } else {
    await ctx.telegram
      .editMessageText(
        ctx.chat.id,
        waitMsg.message_id,
        undefined,
        `❌ পেয়ারিং ব্যর্থ হয়েছে: ${res.error || "আবার চেষ্টা করো"}`
      )
      .catch(() => {});
  }
});

bot.on("text", async (ctx) => {
  const txt = String(ctx.message.text || "").trim();
  if (!txt || txt.startsWith("/")) return;
  const reply = await generateNaturalReply(txt, ctx.from?.first_name || "বন্ধু");
  await ctx.reply(reply);
});

bot.launch().then(() => {
  console.log(`✅ ${DEV_HANDLE} Telegram Bot চালু হয়েছে।`);
  restoreSavedSessions().catch(() => {});
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
