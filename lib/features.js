// Passive features: auto react, auto status view/like, auto view-once save, auto follow/join.
const { jidNormalizedUser } = require("@whiskeysockets/baileys");
const config = require("../config");
const site = require("./site");
const settings = require("./settings");
const { viewOnceOf, sendViewOnce } = require("./media");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const digits = (j) => String(j || "").split("@")[0].split(":")[0].replace(/\D/g, "");

const ownNumber = (sock) => digits(sock.user.id);
const selfJid = (sock) => `${ownNumber(sock)}@s.whatsapp.net`;

function senderIds(msg) {
  const k = msg.key;
  return [k.participant, k.participantPn, k.senderPn, k.remoteJid].filter(Boolean).map(digits);
}

async function onMessage(sock, msg) {
  if (!msg?.message || !msg.key) return;
  const number = ownNumber(sock);
  const conf = settings.get(number);
  const jid = msg.key.remoteJid;
  const fromMe = !!msg.key.fromMe;
  const m = msg.message;

  // ---------- status ----------
  if (jid === "status@broadcast") {
    if (fromMe || m.protocolMessage || m.reactionMessage) return;
    if (!conf.statusview && !conf.statuslike) return;
    const poster = msg.key.participantPn || msg.key.participant;
    if (!poster) return;
    const [lo, hi] = config.STATUS_DELAY;
    await sleep(lo + Math.random() * (hi - lo));
    await sock.readMessages([msg.key]); // like කරනවා නම් view එකත් වෙනවා
    if (conf.statuslike) {
      const emoji = conf.statusemoji || pick(config.STATUS_EMOJIS);
      await sock.sendMessage(
        "status@broadcast",
        { react: { text: emoji, key: msg.key } },
        { statusJidList: [jidNormalizedUser(poster), selfJid(sock)] }
      );
    }
    return;
  }

  if (fromMe || m.protocolMessage || m.reactionMessage) return;

  // ---------- auto react (specific numbers) ----------
  if (conf.autoreact && conf.autoreact_numbers?.length) {
    const ids = senderIds(msg);
    if (conf.autoreact_numbers.some((n) => ids.includes(n))) {
      await sock.sendMessage(jid, { react: { text: conf.autoreact_emoji || "🍁", key: msg.key } });
    }
  }

  // ---------- auto view-once save ----------
  if (conf.autovv && viewOnceOf(m)) {
    const sender = msg.key.participant || jid;
    const header = `👀 *View-Once saved*\n👤 From : +${digits(sender)}`;
    try {
      await sendViewOnce(sock, selfJid(sock), msg, header);
    } catch (e) {
      console.error("[autovv]", e.message);
    }
  }
}

const channelCode = (u) => (String(u || "").match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/) || [])[1];
const groupCode = (u) => (String(u || "").match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/) || [])[1];

/** auto follow channel + auto join group (once per link, per number) */
async function autoJoin(sock) {
  const number = ownNumber(sock);
  const S = site.get();
  let conf = settings.get(number);

  const ch = S.autoFollowChannel ? channelCode(S.channelUrl) : null;
  if (ch && conf.followedChannel !== ch) {
    try {
      const meta = await sock.newsletterMetadata("invite", ch);
      await sock.newsletterFollow(meta.id);
      await settings.set(number, { followedChannel: ch });
      console.log(`📢 [${number}] followed channel`);
    } catch (e) {
      console.error(`[${number}] channel follow failed:`, e.message);
    }
    await sleep(config.JOIN_GAP);
  }

  const gr = S.autoJoinGroup ? groupCode(S.groupUrl) : null;
  conf = settings.get(number);
  if (gr && conf.joinedGroup !== gr) {
    try {
      await sock.groupAcceptInvite(gr);
      await settings.set(number, { joinedGroup: gr });
      console.log(`👥 [${number}] joined group`);
    } catch (e) {
      // already in the group -> mark done so we don't retry forever
      if (/conflict|already|409/i.test(e.message || "")) await settings.set(number, { joinedGroup: gr });
      else console.error(`[${number}] group join failed:`, e.message);
    }
  }
}

async function onConnect(sock) {
  await sleep(config.JOIN_START_DELAY); // connection settle වෙනකම්
  await autoJoin(sock);
}

module.exports = { onMessage, onConnect, autoJoin };
