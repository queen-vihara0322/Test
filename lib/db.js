// MongoDB connection (shared by session / settings / site)
const { MongoClient } = require("mongodb");

let client = null;
let db = null;

/** MongoDB error එකක් තේරුම් ගන්න පුලුවන් හින්ට් එකක් බවට හරවනවා */
function explain(err) {
  const m = String((err && err.message) || err);
  if (/bad auth|authentication failed|auth failed/i.test(m))
    return "🔑 Username/Password වැරදියි. Atlas → Database Access වල user එකේ password එක Edit කරලා reset කරලා අලුත් එක දාන්න. (Password එකේ @ : / ? # % තියෙනවා නම් URL-encode කරන්න, උදා @ → %40)";
  if (/invalid scheme|invalid connection string|must begin with|URI|<db_password>|<password>/i.test(m) && !/querySrv/i.test(m))
    return "🧾 Connection string එක වැරදියි. mongodb+srv://USER:PASSWORD@cluster... විදියට තියෙන්න ඕන, <  > brackets ඉවත් කරලා real password එක දාන්න.";
  if (/querySrv|ENOTFOUND|EAI_AGAIN|ECONNREFUSED.*:53|DNS/i.test(m))
    return "🌐 DNS/Network ප්‍රශ්නයක් (cluster address එක හොයාගන්න බෑ). Internet check කරන්න; Windows නම් DNS 8.8.8.8 / 1.1.1.1 දාලා බලන්න, නැත්නම් වෙන network එකකින් (mobile hotspot) try කරන්න. URI එකේ cluster නමත් check කරන්න.";
  if (/ssl|tls|alert|ECONNRESET|server selection|ReplicaSetNoPrimary|timed out|timeout/i.test(m))
    return "🚧 Atlas එක ඔයාගේ IP එක block කරනවා. Atlas → Network Access → Add IP Address → ALLOW ACCESS FROM ANYWHERE (0.0.0.0/0) → Confirm, ටිකක් ඉඳලා (Active වෙනකම්) ආයේ try කරන්න. Cluster එක Paused නම් Resume කරන්න.";
  return "ℹ️ Atlas dashboard එකේ Connect → Drivers වලින් string එක ආයේ copy කරලා බලන්න.";
}

async function connect() {
  if (db) return db;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI env එක set කරලා නෑ.");

  client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
  try {
    await client.connect();
    db = client.db(process.env.MONGODB_DB || "queenviha");
    await db.collection("auth").createIndex({ number: 1 });
  } catch (e) {
    client = null;
    db = null;
    e.message = `${e.message}\n   ${explain(e)}`;
    throw e;
  }
  console.log("🍃 MongoDB connected");
  return db;
}

function col(name) {
  if (!db) throw new Error("MongoDB connect වෙලා නෑ.");
  return db.collection(name);
}

module.exports = { connect, col, explain };
