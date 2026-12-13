// Per-number bot settings, stored in MongoDB (collection "settings").
// get() stays synchronous: values are cached in memory and loaded once per session start.
// Only the user's own changes (overrides) are stored, so new defaults apply automatically.
const config = require("../config");
const { col } = require("./db");

const DEFAULTS = {
  mode: "public", // public | inbox | group | private
  antidelete: true,
  antidelete_mode: "inbox", // inbox = pair කරපු number එකේ private chat එකට, chat = delete කරපු chat එකේම
  autovv: false, // incoming view-once auto save (inbox එකට)
  autoreact: true,
  autoreact_numbers: [...config.AUTO_REACT_NUMBERS],
  autoreact_emoji: config.AUTO_REACT_EMOJI,
  statusview: false, // auto status view
  statuslike: false, // auto status like (react)
  statusemoji: "", // හිස් නම් random
  followedChannel: "", // internal: last auto-followed channel code
  joinedGroup: "", // internal: last auto-joined group code
};

const cache = new Map(); // number -> stored overrides

/** call once before a session starts */
async function load(number) {
  const doc = await col("settings").findOne({ _id: number });
  const { _id, ...rest } = doc || {};
  cache.set(number, rest);
}

function get(number) {
  return { ...DEFAULTS, ...(cache.get(number) || {}) };
}

async function set(number, patch) {
  const next = { ...(cache.get(number) || {}), ...patch };
  cache.set(number, next); // sync update first, so get() is instantly current
  await col("settings").replaceOne({ _id: number }, { _id: number, ...next }, { upsert: true });
  return get(number);
}

function forget(number) {
  cache.delete(number);
}

module.exports = { get, set, load, forget, DEFAULTS };
