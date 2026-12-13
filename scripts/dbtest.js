// npm run dbtest  -> MongoDB connection එක විතරක් test කරලා error එක තේරුම් කරලා පෙන්නනවා
const { MongoClient } = require("mongodb");
const { explain } = require("../lib/db");

(async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log('❌ MONGODB_URI set කරලා නෑ.\n   PowerShell: $env:MONGODB_URI="mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/"');
    process.exit(1);
  }
  const shown = uri.replace(/:\/\/([^:]+):[^@]*@/, "://$1:*****@");
  console.log("Testing:", shown);
  if (/[<>]/.test(uri)) console.log("⚠️  String එකේ < > තියෙනවා. <db_password> ඉවත් කරලා real password එක දාන්න.");

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 12000 });
  try {
    await client.connect();
    await client.db("admin").command({ ping: 1 });
    console.log("✅ MongoDB connect වුනා! Bot එක run කරන්න පුලුවන් (npm start).");
  } catch (e) {
    console.log("❌ Error:", e.message.split("\n")[0]);
    console.log("   " + explain(e));
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => {});
  }
})();
