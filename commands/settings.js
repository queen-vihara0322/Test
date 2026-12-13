// Owner-only setting commands: settings, mode, statusview, statuslike, statusemoji, autoreact, autovv, vv
const { normalizeMessageContent } = require("@whiskeysockets/baileys");
const config = require("../config");
const settings = require("../lib/settings");
const { viewOnceOf, sendViewOnce } = require("../lib/media");
const { getCached } = require("../lib/antidelete");

const numOf = (sock) => sock.user.id.split(":")[0].split("@")[0];
const onOff = (v) => (v ? "✅ ON" : "❌ OFF");
const isEmoji = (e) =>
  !!e && e.length <= 16 && /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d|\ufe0f|\u20e3)+$/u.test(e);
const clean = (n) => {
  let x = String(n || "").replace(/\D/g, "");
  if (x.startsWith("0")) x = config.DEFAULT_COUNTRY_CODE + x.slice(1);
  return /^\d{9,15}$/.test(x) ? x : null;
};
const parseSwitch = (a) => (a === "on" ? true : a === "off" ? false : null);

const MODES = {
  public: "Public (හැමෝටම)",
  inbox: "Inbox (private chat වල විතරයි)",
  group: "Group (groups වල විතරයි)",
  private: "Private (ඔයාට විතරයි)",
};

module.exports = [
  // ---------------- .settings ----------------
  {
    name: "settings",
    alias: ["setting", "botsettings"],
    category: "owner",
    ownerOnly: true,
    desc: "දැනට තියෙන settings ඔක්කොම",
    run: async ({ sock, reply, site, prefix }) => {
      const c = settings.get(numOf(sock));
      const ch = !site.channelUrl ? "➖ Not set" : !site.autoFollowChannel ? "➖ Auto-follow OFF" : c.followedChannel ? "✅ Followed" : "⏳ Pending";
      const gr = !site.groupUrl ? "➖ Not set" : !site.autoJoinGroup ? "➖ Auto-join OFF" : c.joinedGroup ? "✅ Joined" : "⏳ Pending";
      const nums = c.autoreact_numbers.length ? c.autoreact_numbers.map((n) => "+" + n).join(", ") : "none";
      await reply(
        `⚙️ *${site.botName} Settings*\n\n` +
          `🤖 Mode : *${MODES[c.mode] || c.mode}*\n` +
          `🗑️ Anti-Delete : ${onOff(c.antidelete)} (${c.antidelete_mode === "chat" ? "same chat" : "your inbox"})\n` +
          `👀 Auto ViewOnce save : ${onOff(c.autovv)}\n` +
          `🍁 Auto React : ${onOff(c.autoreact)} → ${c.autoreact_emoji} → ${nums}\n` +
          `📺 Status View : ${onOff(c.statusview || c.statuslike)}\n` +
          `❤️ Status Like : ${onOff(c.statuslike)} (${c.statusemoji || "random"})\n` +
          `📢 Channel : ${ch}\n` +
          `👥 Group : ${gr}\n\n` +
          `_Change:_ ${prefix}mode • ${prefix}antidelete • ${prefix}autovv • ${prefix}autoreact • ${prefix}statusview • ${prefix}statuslike • ${prefix}statusemoji\n\n${site.footer}`
      );
    },
  },

  // ---------------- .mode ----------------
  {
    name: "mode",
    alias: ["botmode"],
    category: "owner",
    ownerOnly: true,
    usage: "public/inbox/group/private",
    desc: "Bot mode එක වෙනස් කරන්න",
    run: async ({ sock, reply, args, prefix, site }) => {
      const num = numOf(sock);
      const a = (args[0] || "").toLowerCase();
      if (!a) {
        const cur = settings.get(num).mode;
        return reply(
          `🤖 *Bot Mode* : ${MODES[cur]}\n\n` +
            Object.entries(MODES).map(([k, v]) => `• ${prefix}mode ${k} → ${v}`).join("\n") +
            `\n\n${site.footer}`
        );
      }
      if (!MODES[a]) return reply(`වැරදියි. ${Object.keys(MODES).join(" / ")} එකක් දාන්න.`);
      await settings.set(num, { mode: a });
      await reply(`✅ Mode → *${MODES[a]}*`);
    },
  },

  // ---------------- status view / like ----------------
  {
    name: "statusview",
    alias: ["autoview", "autostatus"],
    category: "owner",
    ownerOnly: true,
    usage: "on/off",
    desc: "Auto status view",
    run: async ({ sock, reply, args }) => {
      const num = numOf(sock);
      const v = parseSwitch((args[0] || "").toLowerCase());
      if (v === null) return reply(`📺 Status View : ${onOff(settings.get(num).statusview)}\n\n.statusview on / off`);
      await settings.set(num, { statusview: v });
      await reply(`📺 Auto Status View : ${onOff(v)}`);
    },
  },
  {
    name: "statuslike",
    alias: ["autolike"],
    category: "owner",
    ownerOnly: true,
    usage: "on/off",
    desc: "Auto status like (react)",
    run: async ({ sock, reply, args }) => {
      const num = numOf(sock);
      const v = parseSwitch((args[0] || "").toLowerCase());
      if (v === null) {
        const c = settings.get(num);
        return reply(`❤️ Status Like : ${onOff(c.statuslike)} (${c.statusemoji || "random"})\n\n.statuslike on / off\n.statusemoji 💚`);
      }
      await settings.set(num, { statuslike: v });
      await reply(`❤️ Auto Status Like : ${onOff(v)}${v ? "\n(like කරනකොට status එක view වෙනවා)" : ""}`);
    },
  },
  {
    name: "statusemoji",
    alias: ["likeemoji"],
    category: "owner",
    ownerOnly: true,
    usage: "<emoji>/reset",
    desc: "Status like emoji එක තෝරන්න",
    run: async ({ sock, reply, args }) => {
      const num = numOf(sock);
      const a = (args[0] || "").trim();
      if (a.toLowerCase() === "reset") {
        await settings.set(num, { statusemoji: "" });
        return reply("🔄 Status emoji → random");
      }
      if (!isEmoji(a)) return reply("Emoji එකක් දාන්න. උදා: .statusemoji 💚\nRandom වලට: .statusemoji reset");
      await settings.set(num, { statusemoji: a });
      await reply(`✅ Status like emoji → ${a}`);
    },
  },

  // ---------------- auto react ----------------
  {
    name: "autoreact",
    alias: ["areact"],
    category: "owner",
    ownerOnly: true,
    usage: "on/off/add/remove/emoji/list",
    desc: "Specific numbers වලට auto react",
    run: async ({ sock, reply, args, prefix }) => {
      const num = numOf(sock);
      const c = settings.get(num);
      const a = (args[0] || "list").toLowerCase();
      const show = () =>
        `🍁 *Auto React* : ${onOff(c.autoreact)}\nEmoji : ${c.autoreact_emoji}\nNumbers : ${
          c.autoreact_numbers.length ? c.autoreact_numbers.map((n) => "+" + n).join(", ") : "none"
        }`;

      if (a === "on" || a === "off") {
        await settings.set(num, { autoreact: a === "on" });
        return reply(`🍁 Auto React : ${onOff(a === "on")}`);
      }
      if (a === "add" || a === "remove") {
        const n = clean(args[1]);
        if (!n) return reply(`Number එක වැරදියි. උදා: ${prefix}autoreact ${a} 0742927661`);
        const list = a === "add" ? [...new Set([...c.autoreact_numbers, n])] : c.autoreact_numbers.filter((x) => x !== n);
        const next = await settings.set(num, { autoreact_numbers: list });
        Object.assign(c, next);
        return reply(`✅ ${a === "add" ? "Added" : "Removed"} +${n}\n\n${show()}`);
      }
      if (a === "emoji") {
        if (!isEmoji(args[1])) return reply(`Emoji එකක් දාන්න. උදා: ${prefix}autoreact emoji 🍁`);
        const next = await settings.set(num, { autoreact_emoji: args[1] });
        Object.assign(c, next);
        return reply(`✅ Emoji → ${args[1]}\n\n${show()}`);
      }
      await reply(
        `${show()}\n\n${prefix}autoreact on/off\n${prefix}autoreact add 07xxxxxxxx\n${prefix}autoreact remove 07xxxxxxxx\n${prefix}autoreact emoji 🍁`
      );
    },
  },

  // ---------------- view-once ----------------
  {
    name: "autovv",
    alias: ["autoviewonce"],
    category: "owner",
    ownerOnly: true,
    usage: "on/off",
    desc: "එන view-once auto save (inbox එකට)",
    run: async ({ sock, reply, args }) => {
      const num = numOf(sock);
      const v = parseSwitch((args[0] || "").toLowerCase());
      if (v === null) return reply(`👀 Auto ViewOnce save : ${onOff(settings.get(num).autovv)}\n\n.autovv on / off`);
      await settings.set(num, { autovv: v });
      await reply(`👀 Auto ViewOnce save : ${onOff(v)}`);
    },
  },
  {
    name: "vv",
    alias: ["viewonce", "readviewonce"],
    category: "owner",
    ownerOnly: true,
    usage: "[here]",
    desc: "View-once එකකට reply කරලා save කරන්න",
    run: async ({ sock, msg, jid, arg, reply }) => {
      const info = normalizeMessageContent(msg.message)?.extendedTextMessage?.contextInfo;
      if (!info?.quotedMessage) return reply("👀 View-once message එකකට *reply* කරලා .vv ගහන්න.\n(Same chat එකටම ඕන නම්: .vv here)");

      const cached = getCached(sock, info.stanzaId);
      const full = cached || {
        key: { remoteJid: jid, id: info.stanzaId, participant: info.participant, fromMe: false },
        message: info.quotedMessage,
      };
      if (!viewOnceOf(full.message)) return reply("❌ ඒක view-once message එකක් නෙවෙයි.");

      const here = /^here$/i.test(arg.trim());
      const target = here ? jid : `${numOf(sock)}@s.whatsapp.net`;
      try {
        await sendViewOnce(sock, target, full, `👀 *View-Once saved*`);
        if (!here) await sock.sendMessage(jid, { react: { text: "✅", key: msg.key } });
      } catch (e) {
        await reply("⚠️ Save කරන්න බැරි උනා (media expire වෙලා, නැත්නම් WhatsApp එකෙන් ඉවත් කරලා). ඊළඟ එකට .autovv on කරලා තියන්න.");
      }
    },
  },
];
