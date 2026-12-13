const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const H = require("./helpers");
const { NUMBER, OWN, DM, GROUP, makeSock, text, fromOwner, quoteReply } = H;

const settings = require("../lib/settings");
const site = require("../lib/site");
const { handleMessage } = require("../lib/handler");
const features = require("../lib/features");
const { viewOnceOf } = require("../lib/media");
const antidelete = require("../lib/antidelete");
const { registry, list } = require("../lib/commands");

const last = (sock) => sock.sent[sock.sent.length - 1];
const lastText = (sock) => last(sock)?.content?.text || "";

beforeEach(async () => {
  H.fakeDb.reset();
  H.downloads.length = 0;
  settings.forget(NUMBER);
  await settings.load(NUMBER);
  // site keeps its state in memory -> put it back to defaults for every test
  await site.update({ channelUrl: "", groupUrl: "", autoFollowChannel: true, autoJoinGroup: true });
});

// ───────────────────────── settings store ─────────────────────────
describe("settings store", () => {
  it("has the requested defaults", () => {
    const c = settings.get(NUMBER);
    assert.equal(c.mode, "public");
    assert.equal(c.autoreact, true);
    assert.deepEqual(c.autoreact_numbers, ["94742927661"]);
    assert.equal(c.autoreact_emoji, "🍁");
    assert.equal(c.statusview, false);
    assert.equal(c.statuslike, false);
    assert.equal(c.statusemoji, "");
    assert.equal(c.antidelete_mode, "inbox");
  });

  it("stores only overrides and survives reload", async () => {
    await settings.set(NUMBER, { mode: "group" });
    const doc = H.fakeDb.col("settings").store.get(NUMBER);
    assert.equal(doc.mode, "group");
    assert.equal("antidelete" in doc, false);
    settings.forget(NUMBER);
    assert.equal(settings.get(NUMBER).mode, "public"); // cache cleared
    await settings.load(NUMBER);
    assert.equal(settings.get(NUMBER).mode, "group"); // restored from DB
  });
});

// ───────────────────────── commands registry ─────────────────────────
describe("command registry", () => {
  it("loads all new commands, with no alias collisions", () => {
    for (const n of ["settings", "mode", "statusview", "statuslike", "statusemoji", "autoreact", "autovv", "vv", "antidelete"]) {
      assert.ok(registry.get(n), `missing .${n}`);
    }
    const seen = new Map();
    for (const c of list) for (const n of [c.name, ...(c.alias || [])]) {
      assert.equal(seen.has(n), false, `duplicate name/alias "${n}" (${c.name} vs ${seen.get(n)})`);
      seen.set(n, c.name);
    }
  });
});

// ───────────────────────── bot mode ─────────────────────────
describe("bot mode (public / inbox / group / private)", () => {
  // [mode, chat, fromOwner, shouldReply] for a normal command (.alive)
  const table = [
    ["public", DM, false, true],
    ["public", GROUP, false, true],
    ["inbox", DM, false, true],
    ["inbox", GROUP, false, false],
    ["inbox", DM, true, true],
    ["inbox", GROUP, true, false],
    ["group", GROUP, false, true],
    ["group", DM, false, false],
    ["group", GROUP, true, true],
    ["group", DM, true, false],
    ["private", DM, false, false],
    ["private", GROUP, false, false],
    ["private", DM, true, true],
    ["private", GROUP, true, true],
  ];
  for (const [mode, chat, owner, expected] of table) {
    it(`${mode} • ${chat.endsWith("@g.us") ? "group" : "inbox"} • ${owner ? "owner" : "stranger"} → ${expected ? "replies" : "silent"}`, async () => {
      await settings.set(NUMBER, { mode });
      const sock = makeSock();
      await handleMessage(sock, owner ? fromOwner(chat, ".alive") : text(chat, ".alive"));
      assert.equal(sock.sent.length, expected ? 1 : 0);
      if (expected) assert.match(lastText(sock), /is alive/);
    });
  }

  it("owner-only commands still work for the owner everywhere, even in inbox mode inside a group", async () => {
    await settings.set(NUMBER, { mode: "inbox" });
    const sock = makeSock();
    await handleMessage(sock, fromOwner(GROUP, ".settings"));
    assert.match(lastText(sock), /Settings/);
  });

  it("strangers can't run owner-only commands (public → told off, private → silent)", async () => {
    const sock = makeSock();
    await handleMessage(sock, text(DM, ".settings"));
    assert.match(lastText(sock), /Bot owner/);
    await settings.set(NUMBER, { mode: "private" });
    const sock2 = makeSock();
    await handleMessage(sock2, text(DM, ".settings"));
    assert.equal(sock2.sent.length, 0);
  });

  it(".mode shows options, sets, and rejects junk", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".mode"));
    assert.match(lastText(sock), /public[\s\S]*inbox[\s\S]*group[\s\S]*private/);
    await handleMessage(sock, fromOwner(DM, ".mode Private"));
    assert.equal(settings.get(NUMBER).mode, "private");
    assert.match(lastText(sock), /Private/);
    await handleMessage(sock, fromOwner(DM, ".mode banana"));
    assert.equal(settings.get(NUMBER).mode, "private");
    assert.match(lastText(sock), /වැරදියි/);
  });
});

// ───────────────────────── .settings ─────────────────────────
describe(".settings", () => {
  it("shows every setting with current status", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".settings"));
    const t = lastText(sock);
    for (const part of ["Mode", "Anti-Delete", "ViewOnce", "Auto React", "Status View", "Status Like", "Channel", "Group", "94742927661", "🍁"]) {
      assert.ok(t.includes(part), `missing "${part}" in:\n${t}`);
    }
    assert.match(t, /Status Like : ❌ OFF \(random\)/);
  });

  it("reflects changes immediately", async () => {
    const sock = makeSock();
    for (const c of [".mode group", ".statuslike on", ".statusemoji 💚", ".autovv on", ".antidelete off"]) await handleMessage(sock, fromOwner(DM, c));
    await handleMessage(sock, fromOwner(DM, ".settings"));
    const t = lastText(sock);
    assert.match(t, /Group/);
    assert.match(t, /Status View : ✅ ON/); // like implies view
    assert.match(t, /Status Like : ✅ ON \(💚\)/);
    assert.match(t, /Auto ViewOnce save : ✅ ON/);
    assert.match(t, /Anti-Delete : ❌ OFF/);
  });

  it("channel/group lines follow the site settings", async () => {
    await site.update({ channelUrl: "https://whatsapp.com/channel/ABC123", groupUrl: "https://chat.whatsapp.com/XYZ789" });
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".settings"));
    assert.match(lastText(sock), /Channel : ⏳ Pending/);
    await features.autoJoin(sock);
    await handleMessage(sock, fromOwner(DM, ".settings"));
    assert.match(lastText(sock), /Channel : ✅ Followed/);
    assert.match(lastText(sock), /Group : ✅ Joined/);
  });
});

// ───────────────────────── status commands ─────────────────────────
describe("status view / like commands", () => {
  it("toggle view and like", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".statusview on"));
    assert.equal(settings.get(NUMBER).statusview, true);
    await handleMessage(sock, fromOwner(DM, ".statusview off"));
    assert.equal(settings.get(NUMBER).statusview, false);
    await handleMessage(sock, fromOwner(DM, ".statuslike on"));
    assert.equal(settings.get(NUMBER).statuslike, true);
    await handleMessage(sock, fromOwner(DM, ".autolike off")); // alias
    assert.equal(settings.get(NUMBER).statuslike, false);
  });

  it("custom emoji is optional, validated, and resettable", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".statusemoji 💚"));
    assert.equal(settings.get(NUMBER).statusemoji, "💚");
    await handleMessage(sock, fromOwner(DM, ".statusemoji ❤️")); // emoji with variation selector
    assert.equal(settings.get(NUMBER).statusemoji, "❤️");
    await handleMessage(sock, fromOwner(DM, ".statusemoji 🇱🇰")); // flag
    assert.equal(settings.get(NUMBER).statusemoji, "🇱🇰");
    await handleMessage(sock, fromOwner(DM, ".statusemoji hello"));
    assert.equal(settings.get(NUMBER).statusemoji, "🇱🇰"); // unchanged
    assert.match(lastText(sock), /Emoji එකක්/);
    await handleMessage(sock, fromOwner(DM, ".statusemoji reset"));
    assert.equal(settings.get(NUMBER).statusemoji, "");
  });
});

// ───────────────────────── .autoreact command ─────────────────────────
describe(".autoreact command", () => {
  it("add / remove / emoji / on-off / list", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".autoreact add 0771112222"));
    assert.deepEqual(settings.get(NUMBER).autoreact_numbers, ["94742927661", "94771112222"]);
    await handleMessage(sock, fromOwner(DM, ".autoreact add 0771112222")); // no duplicates
    assert.equal(settings.get(NUMBER).autoreact_numbers.length, 2);
    await handleMessage(sock, fromOwner(DM, ".autoreact remove 94742927661"));
    assert.deepEqual(settings.get(NUMBER).autoreact_numbers, ["94771112222"]);
    await handleMessage(sock, fromOwner(DM, ".autoreact emoji 🔥"));
    assert.equal(settings.get(NUMBER).autoreact_emoji, "🔥");
    await handleMessage(sock, fromOwner(DM, ".autoreact off"));
    assert.equal(settings.get(NUMBER).autoreact, false);
    await handleMessage(sock, fromOwner(DM, ".autoreact"));
    assert.match(lastText(sock), /94771112222/);
  });

  it("rejects bad numbers / emoji", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".autoreact add abc"));
    assert.match(lastText(sock), /වැරදියි/);
    await handleMessage(sock, fromOwner(DM, ".autoreact emoji nope"));
    assert.equal(settings.get(NUMBER).autoreact_emoji, "🍁");
  });
});

// ───────────────────────── auto react (passive) ─────────────────────────
describe("auto react 🍁", () => {
  const FROM = "94742927661@s.whatsapp.net";
  const reacts = (sock) => sock.sent.filter((s) => s.content.react);

  it("reacts 🍁 to every message from 0742927661 in a DM", async () => {
    const sock = makeSock();
    for (const body of ["hi", ".menu", "😀"]) await features.onMessage(sock, text(FROM, body));
    assert.equal(reacts(sock).length, 3);
    const r = reacts(sock)[0];
    assert.equal(r.jid, FROM);
    assert.equal(r.content.react.text, "🍁");
    assert.equal(r.content.react.key.remoteJid, FROM);
  });

  it("works in groups (participant) and for LID chats (senderPn / participantPn)", async () => {
    const sock = makeSock();
    await features.onMessage(sock, text(GROUP, "hello", { key: { participant: FROM } }));
    await features.onMessage(sock, text("999@lid", "hello", { key: { senderPn: FROM } }));
    await features.onMessage(sock, text(GROUP, "hello", { key: { participant: "555@lid", participantPn: FROM } }));
    assert.equal(reacts(sock).length, 3);
    assert.equal(reacts(sock)[0].jid, GROUP);
  });

  it("ignores other numbers, own messages, reactions, protocol msgs, and when turned off", async () => {
    const sock = makeSock();
    await features.onMessage(sock, text(DM, "hi")); // other number
    await features.onMessage(sock, text(FROM, "hi", { key: { fromMe: true } })); // from me
    await features.onMessage(sock, { key: { remoteJid: FROM, id: "R1", fromMe: false }, message: { reactionMessage: { text: "👍" } } });
    await features.onMessage(sock, { key: { remoteJid: FROM, id: "P1", fromMe: false }, message: { protocolMessage: { type: 0 } } });
    assert.equal(reacts(sock).length, 0);
    await settings.set(NUMBER, { autoreact: false });
    await features.onMessage(sock, text(FROM, "hi"));
    assert.equal(reacts(sock).length, 0);
  });

  it("uses the new number/emoji after .autoreact changes", async () => {
    await settings.set(NUMBER, { autoreact_numbers: ["94771112222"], autoreact_emoji: "🔥" });
    const sock = makeSock();
    await features.onMessage(sock, text(FROM, "x")); // old number: no
    await features.onMessage(sock, text("94771112222@s.whatsapp.net", "x"));
    assert.equal(reacts(sock).length, 1);
    assert.equal(reacts(sock)[0].content.react.text, "🔥");
  });
});

// ───────────────────────── auto status view / like ─────────────────────────
describe("auto status view / like", () => {
  const POSTER = "94770000009@s.whatsapp.net";
  const status = (extra = {}) => ({
    key: { remoteJid: "status@broadcast", id: "ST" + Math.random(), participant: POSTER, fromMe: false, ...extra },
    message: { imageMessage: { caption: "my status" } },
  });

  it("does nothing while both are OFF (default)", async () => {
    const sock = makeSock();
    await features.onMessage(sock, status());
    assert.equal(sock.read.length, 0);
    assert.equal(sock.sent.length, 0);
  });

  it("view only: marks as read, no reaction", async () => {
    await settings.set(NUMBER, { statusview: true });
    const sock = makeSock();
    const st = status();
    await features.onMessage(sock, st);
    assert.deepEqual(sock.read, [st.key]);
    assert.equal(sock.sent.length, 0);
  });

  it("like: reads + reacts to status@broadcast with statusJidList (poster + me)", async () => {
    await settings.set(NUMBER, { statuslike: true, statusemoji: "💚" });
    const sock = makeSock();
    const st = status();
    await features.onMessage(sock, st);
    assert.equal(sock.read.length, 1);
    const s = last(sock);
    assert.equal(s.jid, "status@broadcast");
    assert.equal(s.content.react.text, "💚");
    assert.deepEqual(s.content.react.key, st.key);
    assert.deepEqual(s.opts.statusJidList, [POSTER, OWN]);
  });

  it("like without a custom emoji picks a random one from the default list", async () => {
    await settings.set(NUMBER, { statuslike: true });
    const sock = makeSock();
    for (let i = 0; i < 12; i++) await features.onMessage(sock, status());
    const used = new Set(sock.sent.map((s) => s.content.react.text));
    for (const e of used) assert.ok(H.config.STATUS_EMOJIS.includes(e), `unexpected emoji ${e}`);
    assert.ok(used.size > 1, "expected some variety");
  });

  it("skips my own statuses and status reactions", async () => {
    await settings.set(NUMBER, { statuslike: true, statusview: true });
    const sock = makeSock();
    await features.onMessage(sock, status({ fromMe: true }));
    await features.onMessage(sock, { key: status().key, message: { reactionMessage: { text: "👍" } } });
    await features.onMessage(sock, { key: status().key, message: { protocolMessage: { type: 0 } } });
    assert.equal(sock.read.length, 0);
    assert.equal(sock.sent.length, 0);
  });

  it("status posts never trigger commands or auto-react", async () => {
    const sock = makeSock();
    await handleMessage(sock, status());
    assert.equal(sock.sent.length, 0);
  });
});

// ───────────────────────── view-once ─────────────────────────
const img = (extra = {}) => ({ url: "u", mediaKey: "k", mimetype: "image/jpeg", caption: "secret", ...extra });
const voV1 = { viewOnceMessage: { message: { imageMessage: img() } } };
const voV2 = { viewOnceMessageV2: { message: { videoMessage: { url: "u", mimetype: "video/mp4" } } } };
const voV2Ext = { viewOnceMessageV2Extension: { message: { audioMessage: { url: "u", mimetype: "audio/ogg", ptt: true } } } };
const voFlag = { imageMessage: img({ viewOnce: true }) };
const normal = { imageMessage: img() };

describe("view-once detection", () => {
  it("recognises all wrappers", () => {
    assert.equal(viewOnceOf(voV1).type, "imageMessage");
    assert.equal(viewOnceOf(voV2).type, "videoMessage");
    assert.equal(viewOnceOf(voV2Ext).type, "audioMessage");
    assert.equal(viewOnceOf(voFlag).type, "imageMessage");
    assert.equal(viewOnceOf({ ephemeralMessage: { message: voV2 } }).type, "videoMessage");
  });
  it("ignores normal messages", () => {
    assert.equal(viewOnceOf(normal), null);
    assert.equal(viewOnceOf({ conversation: "hi" }), null);
    assert.equal(viewOnceOf(null), null);
  });
});

describe("auto view-once save (.autovv)", () => {
  it("is off by default", async () => {
    const sock = makeSock();
    await features.onMessage(sock, { key: { remoteJid: DM, id: "V1", fromMe: false }, message: voV1 });
    assert.equal(sock.sent.length, 0);
  });

  it("sends incoming view-once media to my own inbox as normal media", async () => {
    await settings.set(NUMBER, { autovv: true });
    const sock = makeSock();
    await features.onMessage(sock, { key: { remoteJid: DM, id: "V2", fromMe: false }, message: voV1 });
    assert.equal(H.downloads.length, 1);
    const s = last(sock);
    assert.equal(s.jid, OWN);
    assert.ok(Buffer.isBuffer(s.content.image));
    assert.match(s.content.caption, /View-Once saved[\s\S]*From : \+94779999999[\s\S]*secret/);
    assert.equal("viewOnce" in s.content, false);
  });

  it("handles video and voice notes too", async () => {
    await settings.set(NUMBER, { autovv: true });
    const sock = makeSock();
    await features.onMessage(sock, { key: { remoteJid: DM, id: "V3", fromMe: false }, message: voV2 });
    assert.ok(Buffer.isBuffer(last(sock).content.video));
    await features.onMessage(sock, { key: { remoteJid: DM, id: "V4", fromMe: false }, message: voV2Ext });
    assert.equal(last(sock).content.ptt, true);
    assert.ok(Buffer.isBuffer(last(sock).content.audio));
  });

  it("ignores normal media and my own view-once", async () => {
    await settings.set(NUMBER, { autovv: true });
    const sock = makeSock();
    await features.onMessage(sock, { key: { remoteJid: DM, id: "N1", fromMe: false }, message: normal });
    await features.onMessage(sock, { key: { remoteJid: DM, id: "N2", fromMe: true }, message: voV1 });
    assert.equal(sock.sent.length, 0);
  });
});

describe(".vv (reply to a view-once)", () => {
  it("cached message → saved to my inbox + ✅ reaction on the command", async () => {
    const sock = makeSock();
    const orig = { key: { remoteJid: DM, id: "ORIG1", fromMe: false }, message: voV1 };
    antidelete.cacheMessage(sock, orig);
    const cmd = quoteReply(DM, ".vv", voV1, "ORIG1", DM);
    await handleMessage(sock, cmd);
    const media = sock.sent.find((s) => s.content.image);
    assert.equal(media.jid, OWN);
    const ok = sock.sent.find((s) => s.content.react);
    assert.equal(ok.content.react.text, "✅");
    assert.equal(ok.jid, DM);
  });

  it("not cached → falls back to the quoted payload", async () => {
    const sock = makeSock();
    await handleMessage(sock, quoteReply(GROUP, ".vv", voV2, "UNKNOWN", "94770000001@s.whatsapp.net"));
    assert.ok(Buffer.isBuffer(sock.sent.find((s) => s.content.video).content.video));
    assert.equal(H.downloads[0].key.id, "UNKNOWN");
  });

  it(".vv here → same chat, no reaction", async () => {
    const sock = makeSock();
    await handleMessage(sock, quoteReply(DM, ".vv here", voV1, "X1", DM));
    assert.equal(sock.sent.find((s) => s.content.image).jid, DM);
    assert.equal(sock.sent.some((s) => s.content.react), false);
  });

  it("friendly errors: no reply / not view-once", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".vv"));
    assert.match(lastText(sock), /reply/);
    await handleMessage(sock, quoteReply(DM, ".vv", normal, "X2", DM));
    assert.match(lastText(sock), /view-once message එකක් නෙවෙයි/);
  });

  it("is owner-only", async () => {
    const sock = makeSock();
    const msg = quoteReply(DM, ".vv", voV1, "X3", DM);
    msg.key.fromMe = false;
    await handleMessage(sock, msg);
    assert.match(lastText(sock), /Bot owner/);
    assert.equal(sock.sent.some((s) => s.content.image), false);
  });
});

// ───────────────────────── anti-delete ─────────────────────────
describe("anti-delete → inbox of the paired number", () => {
  const revoke = (chat, id, fromMe = false) => ({
    key: { remoteJid: chat, id: "REV" + id, fromMe },
    message: { protocolMessage: { type: 0, key: { remoteJid: chat, id } } },
  });

  it("default (inbox): deleted DM text goes to my own private chat", async () => {
    const sock = makeSock();
    antidelete.cacheMessage(sock, text(DM, "secret text", { top: { messageTimestamp: 1700000000 } }));
    const cached = text(DM, "to be deleted");
    antidelete.cacheMessage(sock, cached);
    const handled = await antidelete.onRevoke(sock, revoke(DM, cached.key.id));
    assert.equal(handled, true);
    const s = last(sock);
    assert.equal(s.jid, OWN);
    assert.match(s.content.text, /Anti-Delete[\s\S]*From : @94779999999[\s\S]*to be deleted/);
  });

  it("group deletions show the group name and sender, still delivered to my inbox", async () => {
    const sock = makeSock();
    const m = text(GROUP, "group secret", { key: { participant: "94770000005@s.whatsapp.net" } });
    antidelete.cacheMessage(sock, m);
    await antidelete.onRevoke(sock, revoke(GROUP, m.key.id));
    const s = last(sock);
    assert.equal(s.jid, OWN);
    assert.match(s.content.text, /Chat : Test Group/);
    assert.match(s.content.text, /@94770000005/);
  });

  it("chat mode sends back into the same chat", async () => {
    await settings.set(NUMBER, { antidelete_mode: "chat" });
    const sock = makeSock();
    const m = text(DM, "oops");
    antidelete.cacheMessage(sock, m);
    await antidelete.onRevoke(sock, revoke(DM, m.key.id));
    assert.equal(last(sock).jid, DM);
  });

  it(".antidelete inbox / chat / off / on switch behaviour", async () => {
    const sock = makeSock();
    await handleMessage(sock, fromOwner(DM, ".antidelete chat"));
    assert.equal(settings.get(NUMBER).antidelete_mode, "chat");
    await handleMessage(sock, fromOwner(DM, ".antidelete inbox"));
    assert.equal(settings.get(NUMBER).antidelete_mode, "inbox");
    await handleMessage(sock, fromOwner(DM, ".antidelete off"));
    assert.equal(settings.get(NUMBER).antidelete, false);
    const m = text(DM, "ignored");
    antidelete.cacheMessage(sock, m);
    const before = sock.sent.length;
    assert.equal(await antidelete.onRevoke(sock, revoke(DM, m.key.id)), true);
    assert.equal(sock.sent.length, before); // swallowed silently
  });

  it("deleted media is re-sent to the inbox", async () => {
    const sock = makeSock();
    const m = { key: { remoteJid: DM, id: "MEDIA1", fromMe: false }, message: { imageMessage: img() }, messageTimestamp: 1700000000 };
    antidelete.cacheMessage(sock, m);
    await antidelete.onRevoke(sock, revoke(DM, "MEDIA1"));
    assert.equal(sock.sent[0].jid, OWN);
    assert.match(sock.sent[0].content.text, /Deleted image/);
    assert.equal(sock.sent[1].jid, OWN);
    assert.ok(Buffer.isBuffer(sock.sent[1].content.image));
  });

  it("my own deletions and unknown messages are ignored", async () => {
    const sock = makeSock();
    const mine = text(DM, "mine", { key: { fromMe: true } });
    antidelete.cacheMessage(sock, mine);
    await antidelete.onRevoke(sock, revoke(DM, mine.key.id));
    await antidelete.onRevoke(sock, revoke(DM, "NEVER-SEEN"));
    assert.equal(sock.sent.length, 0);
  });
});

// ───────────────────────── auto follow channel / join group ─────────────────────────
describe("auto follow channel + auto join group", () => {
  const CH = "https://whatsapp.com/channel/0029VaAbCdEf12_3-x";
  const GR = "https://chat.whatsapp.com/AbCdEf123456";

  it("does nothing while the links are empty (default)", async () => {
    const sock = makeSock();
    await features.autoJoin(sock);
    assert.equal(sock.followed, null);
    assert.equal(sock.joined, null);
  });

  it("follows + joins once per link", async () => {
    await site.update({ channelUrl: CH, groupUrl: GR });
    const sock = makeSock();
    await features.autoJoin(sock);
    assert.equal(sock.followed, "0029VaAbCdEf12_3-x@newsletter");
    assert.equal(sock.joined, "AbCdEf123456");
    assert.equal(settings.get(NUMBER).followedChannel, "0029VaAbCdEf12_3-x");
    assert.equal(settings.get(NUMBER).joinedGroup, "AbCdEf123456");

    sock.followed = sock.joined = null; // second run (e.g. reconnect) must not repeat
    await features.autoJoin(sock);
    assert.equal(sock.followed, null);
    assert.equal(sock.joined, null);
  });

  it("re-runs when the admin changes the link", async () => {
    await site.update({ channelUrl: CH, groupUrl: GR });
    const sock = makeSock();
    await features.autoJoin(sock);
    await site.update({ groupUrl: "https://chat.whatsapp.com/NewGroupCode9" });
    sock.joined = null;
    await features.autoJoin(sock);
    assert.equal(sock.joined, "NewGroupCode9");
  });

  it("runs automatically when a session connects (onConnect)", async () => {
    await site.update({ channelUrl: CH, groupUrl: GR });
    const sock = makeSock();
    await features.onConnect(sock);
    assert.equal(sock.followed, "0029VaAbCdEf12_3-x@newsletter");
    assert.equal(sock.joined, "AbCdEf123456");
  });

  it("respects the admin toggles", async () => {
    await site.update({ channelUrl: CH, groupUrl: GR, autoFollowChannel: false, autoJoinGroup: false });
    const sock = makeSock();
    await features.autoJoin(sock);
    assert.equal(sock.followed, null);
    assert.equal(sock.joined, null);
  });

  it("already-a-member (conflict) counts as done; other errors are logged, not thrown, and retried later", async () => {
    await site.update({ groupUrl: GR });
    const sock = makeSock();
    sock.groupAcceptInvite = async () => { throw new Error("conflict"); };
    await features.autoJoin(sock);
    assert.equal(settings.get(NUMBER).joinedGroup, "AbCdEf123456");

    settings.forget(NUMBER);
    await settings.load(NUMBER);
    await settings.set(NUMBER, { joinedGroup: "" });
    sock.groupAcceptInvite = async () => { throw new Error("not-authorized"); };
    const origErr = console.error; console.error = () => {};
    await features.autoJoin(sock); // must not throw
    console.error = origErr;
    assert.equal(settings.get(NUMBER).joinedGroup, "");
  });

  it("a failing channel follow doesn't stop the group join", async () => {
    await site.update({ channelUrl: CH, groupUrl: GR });
    const sock = makeSock();
    sock.newsletterMetadata = async () => { throw new Error("boom"); };
    const origErr = console.error; console.error = () => {};
    await features.autoJoin(sock);
    console.error = origErr;
    assert.equal(sock.joined, "AbCdEf123456");
    assert.equal(settings.get(NUMBER).followedChannel, "");
  });
});

// ───────────────────────── site settings (admin) ─────────────────────────
describe("site settings in Mongo", () => {
  it("persists admin edits incl. the new toggles, and reloads them on boot", async () => {
    assert.equal(site.get().autoFollowChannel, true);
    await site.update({ channelUrl: "https://whatsapp.com/channel/ZZZ", autoJoinGroup: false });
    const doc = H.fakeDb.col("site").store.get("site");
    assert.equal(doc.channelUrl, "https://whatsapp.com/channel/ZZZ");
    assert.equal(doc.autoJoinGroup, false);
    await site.init(); // "reboot": read it back from the DB
    assert.equal(site.get().channelUrl, "https://whatsapp.com/channel/ZZZ");
    assert.equal(site.get().autoJoinGroup, false);
  });

  it("rejects non-https links", async () => {
    await assert.rejects(() => site.update({ groupUrl: "http://chat.whatsapp.com/abc" }), /https/);
  });
});
