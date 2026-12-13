// View-once helpers
const pino = require("pino");
const { normalizeMessageContent, getContentType, downloadMediaMessage } = require("@whiskeysockets/baileys");

const logger = pino({ level: "silent" });
const KINDS = ["imageMessage", "videoMessage", "audioMessage"];

/** returns { content, type } if the message is a view-once image/video/audio, else null */
function viewOnceOf(message) {
  if (!message) return null;
  const inner = message.ephemeralMessage?.message || message;
  const wrapped = !!(inner.viewOnceMessage || inner.viewOnceMessageV2 || inner.viewOnceMessageV2Extension);
  const content = normalizeMessageContent(message);
  const type = getContentType(content);
  if (!KINDS.includes(type)) return null;
  if (!wrapped && !content[type]?.viewOnce) return null;
  return { content, type };
}

/** download a view-once message and send it as normal (re-viewable) media */
async function sendViewOnce(sock, target, fullMsg, header = "") {
  const v = viewOnceOf(fullMsg.message);
  if (!v) return false;
  const buffer = await downloadMediaMessage(
    { key: fullMsg.key, message: v.content },
    "buffer",
    {},
    { logger, reuploadRequest: sock.updateMediaMessage }
  );
  const m = v.content[v.type];
  const kind = v.type.replace("Message", ""); // image | video | audio
  const caption = [header, m.caption].filter(Boolean).join("\n\n");

  if (kind === "audio") {
    if (header) await sock.sendMessage(target, { text: header });
    await sock.sendMessage(target, { audio: buffer, mimetype: m.mimetype || "audio/ogg; codecs=opus", ptt: !!m.ptt });
  } else {
    await sock.sendMessage(target, { [kind]: buffer, ...(caption ? { caption } : {}) });
  }
  return true;
}

module.exports = { viewOnceOf, sendViewOnce };
