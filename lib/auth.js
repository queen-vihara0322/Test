// Owner-only admin login (no extra deps). Credentials come from env vars.
const crypto = require("crypto");

const USER = process.env.ADMIN_USER || "owner";
let PASS = process.env.ADMIN_PASSWORD;
if (!PASS) {
  PASS = crypto.randomBytes(9).toString("base64url");
  console.log(`🔐 ADMIN_PASSWORD env එක set කරලා නෑ. තාවකාලික admin login -> user: ${USER}  password: ${PASS}`);
}

const COOKIE = "qv_admin";
const TTL = 12 * 3600 * 1000;
const tokens = new Map(); // token -> expiry
const fails = new Map(); // ip -> { n, until }

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

function parseCookies(h = "") {
  const out = {};
  for (const part of h.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const ipOf = (req) => req.ip || "unknown";

function isAuthed(req) {
  const t = parseCookies(req.headers.cookie)[COOKIE];
  const exp = t && tokens.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { tokens.delete(t); return false; }
  return true;
}

function login(req, res) {
  const ip = ipOf(req);
  const f = fails.get(ip);
  if (f && f.until > Date.now()) {
    return res.status(429).json({ ok: false, error: "උත්සාහ වැඩියි. විනාඩි 15කින් පස්සේ බලන්න." });
  }
  const { username, password } = req.body || {};
  // evaluate both to keep timing constant
  const okUser = safeEqual(username ?? "", USER);
  const okPass = safeEqual(password ?? "", PASS);
  if (!(okUser && okPass)) {
    const n = (f?.n || 0) + 1;
    fails.set(ip, { n, until: n >= 5 ? Date.now() + 15 * 60_000 : 0 });
    return res.status(401).json({ ok: false, error: "Username හෝ password වැරදියි." });
  }
  fails.delete(ip);
  const token = crypto.randomBytes(32).toString("hex");
  tokens.set(token, Date.now() + TTL);
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TTL / 1000}${req.secure ? "; Secure" : ""}`
  );
  res.json({ ok: true });
}

function logout(req, res) {
  const t = parseCookies(req.headers.cookie)[COOKIE];
  if (t) tokens.delete(t);
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ ok: true });
}

function require_(req, res, next) {
  if (!isAuthed(req)) return res.status(401).json({ ok: false, error: "Login වෙන්න." });
  // CSRF guard for state-changing calls
  if (req.method !== "GET" && req.headers["x-requested-with"] !== "fetch") {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }
  next();
}

setInterval(() => {
  const now = Date.now();
  for (const [t, e] of tokens) if (e < now) tokens.delete(t);
  for (const [ip, f] of fails) if (f.until < now && f.n < 5) fails.delete(ip);
}, 10 * 60_000).unref();

module.exports = { login, logout, isAuthed, require: require_ };
