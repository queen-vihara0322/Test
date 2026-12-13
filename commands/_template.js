// ===== aluth command ekak hadana vidiha =====
// 1) me file eka copy karala `commands/mychecks.js` wage name ekakin save karanna (_ nathuwa).
// 2) Bot restart karama auto load wenawa, .menu ekatath auto enawa.
//
// ctx eke thiyena dewal:
//   sock, msg, jid, isGroup, sender, reply(text), args[], arg (full text), prefix,
//   site (bot name/owner/footer...), pushName, fromMe, groupMeta(), isGroupAdmin()
//
// Optional flags: ownerOnly, groupOnly, adminOnly, hidden, alias:[...], usage:"<text>"

module.exports = [
  {
    name: "hello",
    alias: ["hi"],
    category: "fun", // main | fun | group | owner | (any new name)
    desc: "Say hello",
    run: async ({ reply, pushName }) => {
      await reply(`Hello ${pushName || "there"} 👋`);
    },
  },
];
