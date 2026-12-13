// In-memory stand-in for lib/db.js so tests need no MongoDB.
const path = require("path");

const colls = {};
function makeCollection() {
  const store = new Map();
  const match = (doc, f = {}) =>
    Object.entries(f).every(([k, v]) => (v && v.$in ? v.$in.includes(doc[k]) : doc[k] === v));
  return {
    store,
    createIndex: async () => {},
    findOne: async (f) => [...store.values()].find((d) => match(d, f)) || null,
    find: (f) => ({ toArray: async () => [...store.values()].filter((d) => match(d, f)) }),
    replaceOne: async (f, doc) => {
      store.set(doc._id ?? f._id, JSON.parse(JSON.stringify(doc)));
    },
    deleteOne: async (f) => {
      for (const [k, d] of store) if (match(d, f)) store.delete(k);
    },
    deleteMany: async (f) => {
      for (const [k, d] of store) if (match(d, f)) store.delete(k);
    },
    distinct: async (field, f) => [...new Set([...store.values()].filter((d) => match(d, f)).map((d) => d[field]))],
    bulkWrite: async (ops) => {
      for (const o of ops) {
        if (o.replaceOne) store.set(o.replaceOne.filter._id, o.replaceOne.replacement);
        else if (o.deleteOne) store.delete(o.deleteOne.filter._id);
      }
    },
  };
}

const col = (n) => (colls[n] ||= makeCollection());
const reset = () => Object.keys(colls).forEach((k) => delete colls[k]);

function install() {
  const dbPath = require.resolve(path.join(__dirname, "..", "lib", "db.js"));
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: { connect: async () => console.log("🍃 (fake) MongoDB connected"), col },
  };
}

module.exports = { install, col, reset };
