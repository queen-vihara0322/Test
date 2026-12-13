const express = require("express");
const compression = require("compression");
const path = require("path");
const fs = require("fs");

const config = require("./config");
const db = require("./lib/db");
const site = require("./lib/site");
const auth = require("./lib/auth");
const sessions = require("./lib/session");
const { list: commandList } = require("./lib/commands");

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(compression());

// ---------- security headers ----------
app.use((req, res, next) => {
  res.set({
    "Content-Security-Policy":
      "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  });
  if (req.secure) res.set("Strict-Transport-Security", "max-age=15552000");
  next();
});
app.use(express.json({ limit: "20kb" }));

// ---------- server-side rendered pair page (cached until settings change) ----------
const tpl = fs.readFileSync(path.join(__dirname, "views", "index.html"), "utf8");
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let cache = { v: -1, html: "" };

const CAT_TITLES = { main: "📌 MAIN", fun: "🎉 FUN", group: "👥 GROUP", owner: "🛡️ OWNER" };
function renderCommands(prefix) {
  const groups = {};
  for (const c of commandList) if (!c.hidden) (groups[c.category || "main"] ||= []).push(c);
  const order = Object.keys(CAT_TITLES).filter((k) => groups[k]).concat(Object.keys(groups).filter((k) => !CAT_TITLES[k]));
  return order
    .map((cat) => {
      const items = groups[cat]
        .map((c) => {
          const keys = [c.name, ...(c.alias || []), c.desc || ""].join(" ").toLowerCase();
          return `<div class="cmd" data-s="${esc(keys)}"><code>${esc(prefix + c.name)}${c.usage ? " " + esc(c.usage) : ""}</code><span>${esc(c.desc || "")}</span></div>`;
        })
        .join("");
      return `<div class="cgroup"><h4>${esc(CAT_TITLES[cat] || cat.toUpperCase())}</h4><div class="clist">${items}</div></div>`;
    })
    .join("");
}

function renderIndex() {
  const v = site.version();
  if (cache.v === v) return cache.html;
  const s = site.get();
  const btn = (url, label) =>
    url ? `<a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : "";
  const logoImg = () => `<img class="logo" src="${esc(s.logoUrl)}" alt="" width="96" height="96" decoding="async">`;
  const logoEm = `<span class="logo-emoji" aria-hidden="true">${esc(s.logoEmoji)}</span>`;
  const vars = {
    botName: esc(s.botName),
    tagline: esc(s.tagline),
    accent: s.accent,
    accent2: s.accent2,
    emoji: esc(s.logoEmoji),
    logoSm: s.logoUrl ? logoImg() : logoEm,
    logoLg: s.logoUrl ? logoImg() : logoEm,
    announcement: s.announcement ? `<div class="announce" role="status">${esc(s.announcement)}</div>` : "",
    pairNotice: s.pairingEnabled
      ? ""
      : `<p class="notice">දැනට අලුත් pairing නවත්වලා තියෙනවා. Owner ව contact කරන්න.</p>`,
    pairDisabled: s.pairingEnabled ? "" : "disabled",
    ownerName: esc(s.ownerName),
    ownerNumber: esc(s.ownerNumber),
    ownerNote: esc(s.ownerNote),
    channelBtn: btn(s.channelUrl, "📢 Channel"),
    groupBtn: btn(s.groupUrl, "👥 Group"),
    footer: esc(s.footer),
    cmdCount: String(commandList.filter((c) => !c.hidden).length),
    commandsHtml: renderCommands(s.prefix),
  };
  cache = { v, html: tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? "") };
  return cache.html;
}

app.get("/", (_req, res) => {
  res.set("Cache-Control", "no-cache");
  res.type("html").send(renderIndex());
});

app.use(express.static(path.join(__dirname, "public"), { index: false, maxAge: "1h" }));

app.get("/admin", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.sendFile(path.join(__dirname, "views", "admin.html"));
});

app.get("/api/stats", (_req, res) => {
  res.set("Cache-Control", "public, max-age=30");
  res.json({ ok: true, online: sessions.listSessions().filter((x) => x.connected).length });
});

app.get("/health", (_req, res) => res.type("text").send("OK"));

// ---------- public: pairing ----------
const hits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [ip, l] of hits) if (!l.some((t) => now - t < 60_000)) hits.delete(ip);
}, 60_000).unref();

function rateLimit(req, res, next) {
  const now = Date.now();
  const list = (hits.get(req.ip) || []).filter((t) => now - t < 60_000);
  if (list.length >= 4) return res.status(429).json({ ok: false, error: "ටිකක් ඉන්න, පස්සේ උත්සාහ කරන්න." });
  list.push(now);
  hits.set(req.ip, list);
  next();
}

app.post("/api/pair", rateLimit, async (req, res) => {
  if (!site.get().pairingEnabled) {
    return res.status(403).json({ ok: false, error: "Pairing දැනට වසා තියෙනවා." });
  }
  try {
    const { number, code } = await sessions.createPairing(req.body?.number);
    res.json({ ok: true, number, code });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message || "Error" });
  }
});

// ---------- owner-only admin API ----------
app.post("/api/admin/login", auth.login);
app.post("/api/admin/logout", auth.logout);
app.get("/api/admin/me", (req, res) => res.json({ ok: auth.isAuthed(req) }));

app.get("/api/admin/site", auth.require, (_req, res) => {
  res.json({ ok: true, site: site.get(), defaults: site.DEFAULTS });
});

app.put("/api/admin/site", auth.require, async (req, res) => {
  try {
    const updated = await site.update(req.body);
    sessions.joinAll().catch(() => {});
    res.json({ ok: true, site: updated });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

app.get("/api/admin/sessions", auth.require, (_req, res) => {
  res.json({ ok: true, max: config.MAX_SESSIONS, sessions: sessions.listSessions() });
});

app.delete("/api/admin/sessions/:number", auth.require, async (req, res) => {
  const n = String(req.params.number).replace(/\D/g, "");
  if (!n) return res.status(400).json({ ok: false, error: "Invalid number" });
  await sessions.removeBySession(n);
  res.json({ ok: true });
});

// JSON parse errors etc.
app.use((err, _req, res, _next) => {
  res.status(err.status || 500).json({ ok: false, error: err.status === 400 ? "Bad request" : "Server error" });
});

const PORT = process.env.PORT || 3000;
(async () => {
  await db.connect();
  await site.init();
  app.listen(PORT, () => {
    console.log(`👑 ${site.get().botName} web server on :${PORT}`);
    sessions.restoreAll().catch((e) => console.error(e));
  });
})().catch((e) => {
  console.error("❌ Startup failed:", e.message);
  process.exit(1);
});

process.on("uncaughtException", (e) => console.error("uncaught:", e.message));
process.on("unhandledRejection", (e) => console.error("unhandled:", e?.message || e));
