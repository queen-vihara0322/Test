// keep test output clean (the bot logs emojis on connect/join etc.)
if (!process.env.TEST_VERBOSE) console.log = () => {};
const fakeDb = require("./fakeDb");
fakeDb.install();
const config = require("../config");
config.STATUS_DELAY = [0, 0]; // no waiting in tests
config.JOIN_GAP = 0;
config.JOIN_START_DELAY = 0;

// no real downloads in tests: fake Baileys' downloadMediaMessage
const bpath = require.resolve("@whiskeysockets/baileys");
const downloads = [];
const realBaileys = require(bpath); // load first so it is in require.cache
require.cache[bpath].exports = {
  ...realBaileys,
  downloadMediaMessage: async (m) => {
    downloads.push(m);
    return Buffer.from("MEDIA");
  },
};

const NUMBER = "94771234567";
const OWN = `${NUMBER}@s.whatsapp.net`;

function makeSock(number = NUMBER) {
  const sock = {
    user: { id: `${number}:12@s.whatsapp.net` },
    sent: [],
    read: [],
    followed: null,
    joined: null,
    groupMetadata: async () => ({ subject: "Test Group", participants: [{ id: "94770000001@s.whatsapp.net", admin: "admin" }] }),
    updateMediaMessage: async () => {},
    readMessages: async (keys) => { sock.read.push(...keys); },
    newsletterMetadata: async (_t, code) => ({ id: `${code}@newsletter` }),
    newsletterFollow: async (id) => { sock.followed = id; },
    groupAcceptInvite: async (code) => { sock.joined = code; return "120363@g.us"; },
  };
  let n = 0;
  sock.sendMessage = async (jid, content, opts) => {
    sock.sent.push({ jid, content, opts });
    return { key: { id: `SENT${++n}`, remoteJid: jid, fromMe: true } };
  };
  return sock;
}

let id = 0;
const text = (jid, body, extra = {}) => ({
  key: { remoteJid: jid, id: `M${++id}`, fromMe: false, ...extra.key },
  pushName: "Tester",
  message: { conversation: body },
  ...(extra.top || {}),
});
const fromOwner = (jid, body) => text(jid, body, { key: { fromMe: true } });
const quoteReply = (jid, body, quoted, stanzaId, participant) => ({
  key: { remoteJid: jid, id: `M${++id}`, fromMe: true },
  message: { extendedTextMessage: { text: body, contextInfo: { stanzaId, participant, quotedMessage: quoted } } },
});

const DM = "94779999999@s.whatsapp.net";
const GROUP = "120363000000000001@g.us";

module.exports = { downloads, fakeDb, config, NUMBER, OWN, makeSock, text, fromOwner, quoteReply, DM, GROUP };
config.RECONNECT_DELAY = 0;
config.PAIR_DELAY = 0;
config.RESTORE_GAP = 0;
