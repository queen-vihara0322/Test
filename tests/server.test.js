// Boots the REAL index.js (with the fake DB preloaded) and pokes the HTTP API.
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const PORT = 38000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const root = path.join(__dirname, "..");
let child;
let cookie = "";
let logs = "";

const call = (method, url, body, extra = {}) =>
  fetch(BASE + url, {
    method,
    headers: { "Content-Type": "application/json", "X-Requested-With": "fetch", ...(cookie ? { Cookie: cookie } : {}), ...extra },
    body: body ? JSON.stringify(body) : undefined,
  });

before(async () => {
  child = spawn(process.execPath, ["-r", "./tests/preload.js", "index.js"], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), ADMIN_USER: "owner", ADMIN_PASSWORD: "testpass", MONGODB_URI: "" },
  });
  child.stdout.on("data", (d) => (logs += d));
  child.stderr.on("data", (d) => (logs += d));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + logs)), 15000);
    const iv = setInterval(() => {
      if (/web server on/.test(logs)) { clearTimeout(t); clearInterval(iv); resolve(); }
    }, 100);
    child.on("exit", (c) => reject(new Error(`server exited (${c}):\n${logs}`)));
  });
});

after(() => child && child.kill());

describe("web server (real index.js + fake DB)", () => {
  it("boots: connects DB, loads commands, restores 0 sessions", async () => {
    await new Promise((r) => setTimeout(r, 300));
    assert.match(logs, /MongoDB connected/);
    assert.match(logs, /Loaded 18 commands/);
    assert.match(logs, /Restored 0 session/);
  });

  it("/health and /api/stats", async () => {
    assert.equal(await (await call("GET", "/health")).text(), "OK");
    assert.deepEqual(await (await call("GET", "/api/stats")).json(), { ok: true, online: 0 });
  });

  it("home page lists the new commands", async () => {
    const html = await (await call("GET", "/")).text();
    for (const c of [".settings", ".mode", ".vv", ".autovv", ".autoreact", ".statusview", ".statuslike", ".statusemoji"]) {
      assert.ok(html.includes(c), `home page is missing ${c}`);
    }
  });

  it("admin API needs login", async () => {
    assert.equal((await call("GET", "/api/admin/site")).status, 401);
    const bad = await call("POST", "/api/admin/login", { username: "owner", password: "nope" });
    assert.equal(bad.status, 401);
  });

  it("login → read site → save channel/group + toggles → page updates", async () => {
    const ok = await call("POST", "/api/admin/login", { username: "owner", password: "testpass" });
    assert.equal(ok.status, 200);
    cookie = ok.headers.get("set-cookie").split(";")[0];

    const before = await (await call("GET", "/api/admin/site")).json();
    assert.equal(before.site.autoFollowChannel, true);
    assert.equal(before.site.autoJoinGroup, true);
    assert.equal(before.site.channelUrl, "");

    const save = await call("PUT", "/api/admin/site", {
      channelUrl: "https://whatsapp.com/channel/TESTCHAN123",
      groupUrl: "https://chat.whatsapp.com/TESTGROUP456",
      autoFollowChannel: true,
      autoJoinGroup: false,
    });
    const saved = await save.json();
    assert.equal(saved.ok, true);
    assert.equal(saved.site.autoJoinGroup, false);

    const again = await (await call("GET", "/api/admin/site")).json();
    assert.equal(again.site.channelUrl, "https://whatsapp.com/channel/TESTCHAN123");
    const html = await (await call("GET", "/")).text();
    assert.ok(html.includes("https://whatsapp.com/channel/TESTCHAN123"));
  });

  it("rejects bad admin input and CSRF-less writes", async () => {
    const bad = await call("PUT", "/api/admin/site", { groupUrl: "http://insecure.example" });
    assert.equal(bad.status, 400);
    const csrf = await call("PUT", "/api/admin/site", { footer: "x" }, { "X-Requested-With": "" });
    assert.equal(csrf.status, 403);
  });

  it("sessions list is empty; invalid pairing number is rejected before touching WhatsApp", async () => {
    const s = await (await call("GET", "/api/admin/sessions")).json();
    assert.deepEqual(s.sessions, []);
    const p = await call("POST", "/api/pair", { number: "abc" });
    assert.equal(p.status, 400);
    assert.match((await p.json()).error, /number/);
  });
});
