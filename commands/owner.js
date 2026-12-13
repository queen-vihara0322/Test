const settings = require("../lib/settings");

module.exports = [
  {
    name: "antidelete",
    alias: ["antidel"],
    category: "owner",
    ownerOnly: true,
    usage: "on/off/inbox/chat/status",
    desc: "Delete කරපු messages පෙන්වන්න (inbox = ඔයාගේම private chat එකට)",
    run: async ({ sock, reply, args, prefix, site }) => {
      const num = sock.user.id.split(":")[0].split("@")[0];
      const a = (args[0] || "status").toLowerCase();
      if (a === "on") settings.set(num, { antidelete: true });
      else if (a === "off") settings.set(num, { antidelete: false });
      else if (a === "inbox" || a === "chat") settings.set(num, { antidelete: true, antidelete_mode: a });
      else if (a !== "status")
        return reply(`උදාහරණය:\n${prefix}antidelete on\n${prefix}antidelete off\n${prefix}antidelete inbox\n${prefix}antidelete chat`);
      const c = settings.get(num);
      await reply(
        `🗑️ *Anti-Delete*\n\nStatus : ${c.antidelete ? "✅ ON" : "❌ OFF"}\nSend to : ${c.antidelete_mode === "chat" ? "Same chat" : "Your inbox"}\n\n${site.footer}`
      );
    },
  },
];
