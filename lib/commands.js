// Auto-loads every file in /commands (except ones starting with "_").
// A file can export one command object or an array of them.
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "commands");
const registry = new Map(); // name/alias -> command
const list = [];

for (const f of fs.readdirSync(dir).sort()) {
  if (!f.endsWith(".js") || f.startsWith("_")) continue;
  try {
    const mod = require(path.join(dir, f));
    for (const c of Array.isArray(mod) ? mod : [mod]) {
      if (!c || !c.name || typeof c.run !== "function") continue;
      list.push(c);
      for (const n of [c.name, ...(c.alias || [])]) registry.set(n.toLowerCase(), c);
    }
  } catch (e) {
    console.error(`❌ commands/${f} load වුනේ නෑ:`, e.message);
  }
}
console.log(`🧩 Loaded ${list.length} commands`);

module.exports = { registry, list };
