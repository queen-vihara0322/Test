module.exports = [
  {
    name: "groupinfo",
    alias: ["ginfo"],
    category: "group",
    groupOnly: true,
    desc: "ගෘප් විස්තර",
    run: async ({ reply, groupMeta }) => {
      const m = await groupMeta();
      await reply(`👥 *${m.subject}*\n\n🆔 ${m.id}\n👤 Members : ${m.participants.length}\n📝 ${m.desc || "No description"}`);
    },
  },
  {
    name: "tagall",
    category: "group",
    groupOnly: true,
    adminOnly: true,
    usage: "[text]",
    desc: "සියල්ලන්ව tag",
    run: async ({ sock, jid, msg, arg, groupMeta }) => {
      const m = await groupMeta();
      const ids = m.participants.map((p) => p.id);
      const body = `📢 *Tag All*\n${arg ? arg + "\n" : ""}\n` + ids.map((id) => `• @${id.split("@")[0]}`).join("\n");
      await sock.sendMessage(jid, { text: body, mentions: ids }, { quoted: msg });
    },
  },
  { name: "jid", category: "group", desc: "Chat JID", run: ({ reply, jid }) => reply(`🆔 ${jid}`) },
];
