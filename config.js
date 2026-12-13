// ============ Queen VIHA - CONFIG ============
module.exports = {
  BOT_NAME: "Queen VIHA",
  OWNER_NAME: "Dhanka Shenal",
  OWNER_NUMBER: "94742967661", // 0742967661 -> country code 94 (Sri Lanka)
  PREFIX: ".",
  DEFAULT_COUNTRY_CODE: "94", // 0 න් පටන් ගත්ත නම්බර් වලට auto add වෙනවා
  FOOTER: "Queen VIHA OFC",
  // Auto react: මේ numbers වලින් එන හැම message එකකටම react කරනවා (.autoreact command එකෙන් වෙනස් කරන්න පුලුවන්)
  AUTO_REACT_NUMBERS: ["94742927661"], // 0742927661
  AUTO_REACT_EMOJI: "🍁",
  // Auto status like: emoji එකක් set කරලා නැත්නම් මේවායින් random එකක් යනවා
  STATUS_EMOJIS: ["💚", "❤️", "🔥", "😍", "👍", "🥰"],
  STATUS_DELAY: [1000, 3500], // status view/like කරන්න කලින් random delay (ms) - ban risk අඩු කරන්න
  JOIN_START_DELAY: 6000, // connect වෙලා auto follow/join කරන්න කලින් ඉන්න වෙලාව (ms)
  JOIN_GAP: 2000, // channel follow සහ group join අතර ගැප් එක (ms)
  // Channel / Group links (optional) - මෙතන දාන්න පුලුවන්, නැත්නම් /admin panel එකෙන්. Admin panel edit එක වැඩිපුර priority.
  //   CHANNEL_URL: "https://whatsapp.com/channel/XXXXXXXX"   GROUP_URL: "https://chat.whatsapp.com/XXXXXXXX"
  CHANNEL_URL: "https://whatsapp.com/channel/0029VbETyL8A2pL9NdcNzt02",
  GROUP_URL: "https://chat.whatsapp.com/E8OgYC1VjKD4E4QdewktK3?s=cl&p=i&iam=2",
  PAIR_DELAY: 2500, // socket ready වෙලා pairing code ඉල්ලන්න කලින් (ms)
  RECONNECT_DELAY: 3000, // ms
  RESTORE_GAP: 1500, // ms between restoring sessions on boot
  MAX_SESSIONS: 10, // එකවර pair කරන්න පුලුවන් උපරිම users ගාන
};
