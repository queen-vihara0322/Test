const startedAt = Date.now();

function runtime() {
  let s = Math.floor((Date.now() - startedAt) / 1000);
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  return `${d}d ${h}h ${m}m ${s}s`;
}

const TITLES = { main: "📌 MAIN", fun: "🎉 FUN", group: "👥 GROUP", owner: "🛡️ OWNER" };

module.exports = [
  {
    name: "menu",
    alias: ["help", "list"],
    category: "main",
    desc: "මෙම මෙනුව",
    run: async ({ reply, site, prefix, pushName }) => {
      const { list } = require("../lib/commands"); // lazy: avoids circular load
      const groups = {};
      for (const c of list) if (!c.hidden) (groups[c.category || "main"] ||= []).push(c);
      const order = Object.keys(TITLES).filter((k) => groups[k]).concat(Object.keys(groups).filter((k) => !TITLES[k]));

      let out =
        `╭━━━〔 ${site.logoEmoji} *${site.botName}* ${site.logoEmoji} 〕━━━╮\n` +
        `┃ 👋 Hi ${pushName || "there"}!\n` +
        `┃ 👤 Owner : ${site.ownerName}\n` +
        `┃ ⚙️ Prefix : ${prefix}\n` +
        `┃ ⏱️ Runtime : ${runtime()}\n` +
        `╰━━━━━━━━━━━━━━━━━━━━━━╯\n`;

      for (const cat of order) {
        out += `\n╭─「 *${TITLES[cat] || cat.toUpperCase()}* 」\n`;
        for (const c of groups[cat]) {
          out += `│ ${prefix}${c.name}${c.usage ? " " + c.usage : ""}${c.desc ? " - " + c.desc : ""}\n`;
        }
        out += "╰───────────────\n";
      }
      await reply(out + `\n${site.footer}`);
    },
  },
  {
    name: "alive",
    category: "main",
    desc: "බොට් ඇක්ටිව් ද?",
    run: ({ reply, site, prefix }) =>
      reply(
        `${site.logoEmoji} *${site.botName}* is alive!\n\n⏱️ Runtime : ${runtime()}\n👤 Owner : ${site.ownerName}\n\n${prefix}menu ගහලා commands බලන්න.\n\n${site.footer}`
      ),
  },
  {
    name: "ping",
    category: "main",
    desc: "වේගය බලන්න",
    run: async ({ sock, jid, msg }) => {
      const t = Date.now();
      const sent = await sock.sendMessage(jid, { text: "🏓 Pinging..." }, { quoted: msg });
      await sock.sendMessage(jid, { text: `🏓 Pong! ${Date.now() - t}ms`, edit: sent.key });
    },
  },
  {
    name: "runtime",
    alias: ["uptime"],
    category: "main",
    desc: "ධාවන කාලය",
    run: ({ reply }) => reply(`⏱️ Runtime : ${runtime()}`),
  },
  {
    name: "owner",
    alias: ["creator", "dev"],
    category: "main",
    desc: "Owner contact",
    run: async ({ sock, jid, msg, site }) => {
      const vcard =
        "BEGIN:VCARD\nVERSION:3.0\n" +
        `FN:${site.ownerName}\n` +
        `ORG:${site.botName} Owner;\n` +
        `TEL;type=CELL;type=VOICE;waid=${site.ownerNumber}:+${site.ownerNumber}\n` +
        "END:VCARD";
      await sock.sendMessage(jid, { contacts: { displayName: site.ownerName, contacts: [{ vcard }] } }, { quoted: msg });
      await sock.sendMessage(
        jid,
        {
          text: `${site.logoEmoji} *${site.botName} Owner*\n\n👤 Name : ${site.ownerName}\n📞 Number : +${site.ownerNumber}\n🔗 wa.me/${site.ownerNumber}\n\n${site.ownerNote}\n\n${site.footer}`,
        },
        { quoted: msg }
      );
    },
  },
  {
    name: "pair",
    alias: ["getbot", "script"],
    category: "main",
    desc: "ඔයාගේම බොට් හදාගන්න",
    run: ({ reply, site }) =>
      reply(
        `🤖 *${site.botName}* ඔයාගේම WhatsApp number එකට හදාගන්න:\n\n📞 Owner ව contact කරන්න\n👤 ${site.ownerName}\n🔗 wa.me/${site.ownerNumber}\n\n${site.footer}`
      ),
  },
];
