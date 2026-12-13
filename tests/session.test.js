// Exercises lib/session.js with a fake Baileys socket (no network).
const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { Boom } = require("@hapi/boom");
const H = require("./helpers");
const { NUMBER, OWN, DM, GROUP, fakeDb } = H;

// ---- patch Baileys: fake socket factory + version lookup ----
const bpath = require.resolve("@whiskeysockets/baileys");
const made = []; // every fake socket created
function fakeSocket(opts) {
  const sock = H.makeSock();
  sock.user = undefined; // set on "open"
  sock.ev = new EventEmitter();
  sock.ev.on = sock.ev.addListener.bind(sock.ev);
  sock.opts = opts;
  sock.requested = [];
  sock.requestPairingCode = async (n) => { sock.requested.push(n); return "ABCDEFGH"; };
  sock.logout = async () => { sock.loggedOut = true; };
  sock.end = () => { sock.ended = true; };
  sock.authState = { creds: opts.auth.creds };
  made.push(sock);
  return sock;
}
require.cache[bpath].exports = {
  ...require.cache[bpath].exports,
  default: fakeSocket,
  fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 1] }),
};

const settings = require("../lib/settings");
const site = require("../lib/site");
const sessions = require("../lib/session");

const open = (sock) => {
  sock.user = { id: `${NUMBER}:5@s.whatsapp.net` };
  sock.ev.emit("connection.update", { connection: "open" });
};
const upsert = (sock, msgs, type = "notify") => sock.ev.emit("messages.upsert", { messages: msgs, type });
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const lastText = (sock) => sock.sent[sock.sent.length - 1]?.content?.text || "";

beforeEach(async () => {
  fakeDb.reset();
  made.length = 0;
  for (const n of [...sessions.sockets.keys()]) sessions.sockets.delete(n);
  settings.forget(NUMBER);
  await site.update({ channelUrl: "", groupUrl: "", autoFollowChannel: true, autoJoinGroup: true });
});

describe("pairing", () => {
  it("gives an 8-char code formatted XXXX-XXXX and normalises 07… numbers", async () => {
    const { number, code } = await sessions.createPairing("0771234567");
    assert.equal(number, "94771234567");
    assert.equal(code, "ABCD-EFGH");
    assert.deepEqual(made[0].requested, ["94771234567"]);
    assert.ok(sessions.sockets.has("94771234567"));
  });

  it("rejects invalid numbers, already-paired numbers and a full server", async () => {
    await assert.rejects(() => sessions.createPairing("abc"), /number/);
    await fakeDb.col("auth").replaceOne({ _id: `${NUMBER}:creds` }, { _id: `${NUMBER}:creds`, number: NUMBER, k: "creds", data: JSON.stringify({ registered: true }) });
    await assert.rejects(() => sessions.createPairing(NUMBER), /දැනටමත්/);

    fakeDb.reset();
    H.config.MAX_SESSIONS = 1;
    await sessions.createPairing("0771111111");
    await assert.rejects(() => sessions.createPairing("0772222222"), /පිරිලා/);
    H.config.MAX_SESSIONS = 10;
  });
});

describe("connected session wiring", () => {
  it("on open: welcome message to my own inbox + auto follow/join", async () => {
    await site.update({ channelUrl: "https://whatsapp.com/channel/CHAN1", groupUrl: "https://chat.whatsapp.com/GRP1" });
    await sessions.createPairing(NUMBER);
    const sock = made[0];
    open(sock);
    await tick(50);
    assert.equal(sock.sent[0].jid, OWN);
    assert.match(sock.sent[0].content.text, /connected successfully/);
    assert.equal(sock.followed, "CHAN1@newsletter");
    assert.equal(sock.joined, "GRP1");
  });

  it("incoming commands are handled, honouring the bot mode", async () => {
    await sessions.createPairing(NUMBER);
    const sock = made[0];
    open(sock);
    await tick(20);
    sock.sent.length = 0;
    upsert(sock, [H.text(DM, ".alive")]);
    await tick();
    assert.match(lastText(sock), /is alive/);

    await settings.set(NUMBER, { mode: "private" });
    sock.sent.length = 0;
    upsert(sock, [H.text(DM, ".alive")]);
    await tick();
    assert.equal(sock.sent.length, 0);
  });

  it("history/append batches are ignored", async () => {
    await sessions.createPairing(NUMBER);
    const sock = made[0];
    open(sock);
    await tick(20);
    sock.sent.length = 0;
    upsert(sock, [H.text(DM, ".alive")], "append");
    await tick();
    assert.equal(sock.sent.length, 0);
  });

  it("auto react, status like and anti-delete all work through the real event pipeline", async () => {
    await sessions.createPairing(NUMBER);
    const sock = made[0];
    open(sock);
    await tick(20);
    sock.sent.length = 0;

    // auto react 🍁
    upsert(sock, [H.text("94742927661@s.whatsapp.net", "hi")]);
    await tick();
    assert.equal(sock.sent.find((s) => s.content.react).content.react.text, "🍁");

    // status like
    await settings.set(NUMBER, { statuslike: true, statusemoji: "💚" });
    sock.sent.length = 0;
    upsert(sock, [{ key: { remoteJid: "status@broadcast", id: "ST1", participant: DM, fromMe: false }, message: { imageMessage: {} } }]);
    await tick(50);
    assert.equal(sock.sent[0].content.react.text, "💚");

    // anti-delete → my inbox
    sock.sent.length = 0;
    const m = H.text(DM, "this will be deleted");
    upsert(sock, [m]);
    await tick();
    upsert(sock, [{ key: { remoteJid: DM, id: "R1", fromMe: false }, message: { protocolMessage: { type: 0, key: { remoteJid: DM, id: m.key.id } } } }]);
    await tick(50);
    const del = sock.sent.find((s) => /Anti-Delete/.test(s.content.text || ""));
    assert.equal(del.jid, OWN);
    assert.match(del.content.text, /this will be deleted/);
  });

  it("settings survive in Mongo across a simulated restart (restoreAll)", async () => {
    await sessions.createPairing(NUMBER);
    const first = made[0];
    open(first);
    await settings.set(NUMBER, { mode: "group", statusview: true });
    // mark as registered like a finished pairing would
    first.authState.creds.registered = true;
    await fakeDb.col("auth").replaceOne({ _id: `${NUMBER}:creds` }, { _id: `${NUMBER}:creds`, number: NUMBER, k: "creds", data: JSON.stringify({ registered: true }) });

    // "reboot"
    for (const n of [...sessions.sockets.keys()]) sessions.sockets.delete(n);
    settings.forget(NUMBER);
    made.length = 0;
    await sessions.restoreAll();
    assert.equal(made.length, 1);
    assert.equal(settings.get(NUMBER).mode, "group");
    assert.equal(settings.get(NUMBER).statusview, true);
  });
});

describe("disconnect handling", () => {
  it("logged out (401) → session + settings removed from Mongo", async () => {
    await sessions.createPairing(NUMBER);
    const sock = made[0];
    open(sock);
    await settings.set(NUMBER, { mode: "group" });
    sock.ev.emit("connection.update", { connection: "close", lastDisconnect: { error: new Boom("logged out", { statusCode: 401 }) } });
    await tick(50);
    assert.equal(sessions.sockets.has(NUMBER), false);
    assert.equal(fakeDb.col("auth").store.size, 0);
    assert.equal(fakeDb.col("settings").store.size, 0);
  });

  it("other disconnects → reconnect with the saved auth", async () => {
    await sessions.createPairing(NUMBER);
    const sock = made[0];
    open(sock);
    sock.authState.creds.registered = true;
    sock.ev.emit("connection.update", { connection: "close", lastDisconnect: { error: new Boom("connection closed", { statusCode: 428 }) } });
    await tick(100);
    assert.equal(made.length, 2, "a new socket should have been created");
  });

  it("admin removal logs out and wipes the data", async () => {
    await sessions.createPairing(NUMBER);
    const sock = made[0];
    open(sock);
    assert.equal(await sessions.removeBySession(NUMBER), true);
    assert.equal(sock.loggedOut, true);
    assert.equal(fakeDb.col("auth").store.size, 0);
    assert.deepEqual(sessions.listSessions(), []);
  });
});
