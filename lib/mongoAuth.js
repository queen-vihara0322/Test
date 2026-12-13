// Baileys auth state stored in MongoDB (replacement for useMultiFileAuthState).
// One document per key -> collection "auth":  { _id: "<number>:<key>", number, k, data }
const { initAuthCreds, BufferJSON, proto } = require("@whiskeysockets/baileys");
const { col } = require("./db");

const enc = (v) => JSON.stringify(v, BufferJSON.replacer);
const dec = (s) => JSON.parse(s, BufferJSON.reviver);

async function useMongoAuthState(number) {
  const coll = col("auth");
  const id = (k) => `${number}:${k}`;

  const saved = await coll.findOne({ _id: id("creds") });
  const creds = saved ? dec(saved.data) : initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const wanted = ids.map((i) => id(`${type}-${i}`));
          const docs = await coll.find({ _id: { $in: wanted } }).toArray();
          const byId = new Map(docs.map((d) => [d._id, d.data]));
          const out = {};
          for (const i of ids) {
            const raw = byId.get(id(`${type}-${i}`));
            let v = raw ? dec(raw) : null;
            if (type === "app-state-sync-key" && v) v = proto.Message.AppStateSyncKeyData.fromObject(v);
            out[i] = v;
          }
          return out;
        },
        set: async (data) => {
          const ops = [];
          for (const type of Object.keys(data)) {
            for (const i of Object.keys(data[type])) {
              const k = `${type}-${i}`;
              const v = data[type][i];
              ops.push(
                v
                  ? { replaceOne: { filter: { _id: id(k) }, replacement: { _id: id(k), number, k, data: enc(v) }, upsert: true } }
                  : { deleteOne: { filter: { _id: id(k) } } }
              );
            }
          }
          if (ops.length) await coll.bulkWrite(ops, { ordered: false });
        },
      },
    },
    saveCreds: () =>
      coll.replaceOne({ _id: id("creds") }, { _id: id("creds"), number, k: "creds", data: enc(creds) }, { upsert: true }),
  };
}

/** true if this number finished pairing */
async function isRegistered(number) {
  const d = await col("auth").findOne({ _id: `${number}:creds` });
  return !!(d && dec(d.data).registered);
}

/** all numbers that have saved creds */
const listNumbers = () => col("auth").distinct("number", { k: "creds" });

/** delete a number's auth + settings */
async function removeAuth(number) {
  await col("auth").deleteMany({ number });
  await col("settings").deleteOne({ _id: number });
}

module.exports = { useMongoAuthState, isRegistered, listNumbers, removeAuth };
