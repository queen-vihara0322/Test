// Site + bot settings. Order: DEFAULTS -> site.defaults.json (in repo) -> MongoDB "site" doc (admin edits)
const fs = require("fs");
const path = require("path");
const config = require("../config");
const { col } = require("./db");

const REPO_DEFAULTS = path.join(__dirname, "..", "site.defaults.json");

const DEFAULTS = {
  botName: config.BOT_NAME,
  ownerName: config.OWNER_NAME,
  ownerNumber: config.OWNER_NUMBER,
  prefix: config.PREFIX,
  tagline: "ඔයාගේ WhatsApp number එක pair කරලා තත්පර කිහිපයකින් ඔයාගේම bot එක ගන්න.",
  logoEmoji: "👑",
  logoUrl: "",
  accent: "#3b82f6",
  accent2: "#8b5cf6",
  announcement: "",
  ownerNote: "Bot එක ගැන ප්‍රශ්න තියෙනවා නම් Owner ව contact කරන්න.",
  channelUrl: config.CHANNEL_URL || "",
  groupUrl: config.GROUP_URL || "",
  footer: "© Queen VIHA",
  pairingEnabled: true,
  autoFollowChannel: true, // paired users auto follow channelUrl
  autoJoinGroup: true, // paired users auto join groupUrl
};

const SCHEMA = {
  botName: { t: "str", max: 40, req: true },
  ownerName: { t: "str", max: 60, req: true },
  ownerNumber: { t: "num" },
  prefix: { t: "prefix" },
  tagline: { t: "str", max: 160 },
  logoEmoji: { t: "str", max: 8 },
  logoUrl: { t: "url" },
  accent: { t: "color" },
  accent2: { t: "color" },
  announcement: { t: "str", max: 200 },
  ownerNote: { t: "str", max: 200 },
  channelUrl: { t: "url" },
  groupUrl: { t: "url" },
  footer: { t: "str", max: 120 },
  pairingEnabled: { t: "bool" },
  autoFollowChannel: { t: "bool" },
  autoJoinGroup: { t: "bool" },
};

function clean(key, v) {
  const s = SCHEMA[key];
  switch (s.t) {
    case "str": {
      const out = String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
      if (s.req && !out) throw new Error(`${key} හිස් විය නොහැක`);
      if (out.length > s.max) throw new Error(`${key} දිග වැඩියි (max ${s.max})`);
      return out;
    }
    case "num": {
      let n = String(v ?? "").replace(/\D/g, "");
      if (n.startsWith("0")) n = config.DEFAULT_COUNTRY_CODE + n.slice(1);
      if (!/^\d{9,15}$/.test(n)) throw new Error("ownerNumber වැරදියි (උදා: 94742967661)");
      return n;
    }
    case "prefix": {
      const p = String(v ?? "").trim();
      if (!/^[^\s\w]{1,3}$/u.test(p)) throw new Error("prefix එක 1-3 symbol characters විය යුතුයි (උදා: .)");
      return p;
    }
    case "url": {
      const u = String(v ?? "").trim();
      if (!u) return "";
      if (u.length > 300 || !/^https:\/\//i.test(u)) throw new Error(`${key} එක https:// වලින් පටන් ගන්න ඕනේ`);
      try { new URL(u); } catch (_) { throw new Error(`${key} URL එක වැරදියි`); }
      return u;
    }
    case "color": {
      const c = String(v ?? "").trim();
      if (!/^#[0-9a-fA-F]{6}$/.test(c)) throw new Error(`${key} color එක #rrggbb විය යුතුයි`);
      return c.toLowerCase();
    }
    case "bool":
      return v === true || v === "true" || v === "on" || v === 1;
  }
}

function sanitize(patch, strict) {
  const out = {};
  for (const k of Object.keys(SCHEMA)) {
    if (!(k in patch)) continue;
    try {
      out[k] = clean(k, patch[k]);
    } catch (e) {
      if (strict) throw e;
    }
  }
  return out;
}

const readJson = (f) => {
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return {}; }
};

const repoDefaults = { ...DEFAULTS, ...sanitize(readJson(REPO_DEFAULTS)) };
let current = repoDefaults;
let version = 1;

/** call once after db.connect(): loads admin edits from MongoDB */
async function init() {
  const doc = await col("site").findOne({ _id: "site" });
  if (doc) {
    const { _id, ...saved } = doc;
    current = { ...repoDefaults, ...sanitize(saved) };
    version++;
  }
}

const get = () => current;
const getVersion = () => version;

async function update(patch) {
  const next = { ...current, ...sanitize(patch || {}, true) };
  await col("site").replaceOne({ _id: "site" }, { _id: "site", ...next }, { upsert: true });
  current = next;
  version++;
  return current;
}

module.exports = { get, update, init, version: getVersion, DEFAULTS };
