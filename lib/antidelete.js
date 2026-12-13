const pino = require("pino");
const {
  getContentType,
  downloadMediaMessage,
  normalizeMessageContent,
  jidNormalizedUser,
} = require("@whiskeysockets/baileys");

const site = require("./site");
const settings = require("./settings");

const logger = pino({ level: "silent" });
const MAX_CACHE = 1000;
const caches = new WeakMap(); // sock -> Map(messageId -> msg)

const cacheFor = (sock) => {
  let c = caches.get(sock);
  if (!c) caches.set(sock, (c = new Map()));
  return c;
};

const MEDIA_TYPES = {
  imageMessage: "image",
  videoMessage: "video",
  audioMessage: "audio",
  stickerMessage: "sticker",
  documentMessage: "document",
};

/** Remember every incoming message so we can show it if it gets deleted */
function cacheMessage(sock, msg) {
  if (!msg?.message || !msg.key?.id) return;
  if (msg.key.remoteJid === "status@broadcast") return;
  if (msg.message.protocolMessage) return;
  const c = cacheFor(sock);
  c.set(msg.key.id, msg);
  if (c.size > MAX_CACHE) c.delete(c.keys().next().value);
}

const isRevoke = (proto) => proto && (proto.type === 0 || proto.type === "REVOKE");

/**
 * Returns true if `msg` was a "delete for everyone" event (handled here).
 */
async function onRevoke(sock, msg) {
  const proto = msg?.message?.protocolMessage;
  if (!isRevoke(proto) || !proto.key?.id) return false;

  const me = jidNormalizedUser(sock.user.id);
  const number = me.split("@")[0];
  const conf = settings.get(number);
  if (!conf.antidelete) return true;

  const c = cacheFor(sock);
  const orig = c.get(proto.key.id);
  if (!orig || orig.key.fromMe) return true; // unknown or deleted by ourselves
  c.delete(proto.key.id);

  const chatJid = orig.key.remoteJid;
  const isGroup = chatJid.endsWith("@g.us");
  const sender = orig.key.participant || chatJid;
  // inbox = pair කරපු number එකේම private chat (Message yourself)
  const selfJid = `${number}@s.whatsapp.net`;
  const target = conf.antidelete_mode === "chat" ? chatJid : selfJid;

  let chatName = "Private chat";
  if (isGroup) {
    try { chatName = (await sock.groupMetadata(chatJid)).subject; } catch (_) { chatName = "Group"; }
  }

  const time = new Date((Number(orig.messageTimestamp) || Date.now() / 1000) * 1000).toLocaleString(
    "en-GB",
    { timeZone: "Asia/Colombo" }
  );

  const content = normalizeMessageContent(orig.message) || {};
  const type = getContentType(content);
  const header =
    `🗑️ *Anti-Delete | ${site.get().botName}*\n\n` +
    `👤 From : @${sender.split("@")[0]}\n` +
    `💬 Chat : ${chatName}\n` +
    `🕒 Sent : ${time}\n`;
  const mentions = [sender];

  // ---- text ----
  if (type === "conversation" || type === "extendedTextMessage") {
    const text = content.conversation || content.extendedTextMessage?.text || "";
    await sock.sendMessage(target, { text: `${header}\n📝 *Message:*\n${text}`, mentions });
    return true;
  }

  // ---- media ----
  const mediaKind = MEDIA_TYPES[type];
  if (mediaKind) {
    await sock.sendMessage(target, { text: `${header}\n📎 *Deleted ${mediaKind}* ⬇️`, mentions });
    try {
      const buffer = await downloadMediaMessage(
        orig,
        "buffer",
        {},
        { logger, reuploadRequest: sock.updateMediaMessage }
      );
      const m = content[type];
      const payload = { [mediaKind]: buffer };
      if (m.caption) payload.caption = m.caption;
      if (mediaKind === "audio") {
        payload.mimetype = m.mimetype || "audio/ogg; codecs=opus";
        payload.ptt = !!m.ptt;
      }
      if (mediaKind === "document") {
        payload.mimetype = m.mimetype;
        payload.fileName = m.fileName || "file";
      }
      await sock.sendMessage(target, payload);
    } catch (e) {
      await sock.sendMessage(target, { text: "⚠️ Media එක download කරගන්න බැරි උනා (expired)." });
    }
    return true;
  }

  // ---- anything else (contact, location, poll...) ----
  await sock.sendMessage(target, { text: `${header}\n📦 Type : ${type || "unknown"}`, mentions });
  try { await sock.sendMessage(target, { forward: orig }); } catch (_) {}
  return true;
}

const getCached = (sock, id) => cacheFor(sock).get(id);

module.exports = { cacheMessage, onRevoke, getCached };
