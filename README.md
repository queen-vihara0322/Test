# 👑 Queen VIHA - WhatsApp Bot

Owner: **Dhanka Shenal** — wa.me/94742967661

Multi-user WhatsApp bot (pairing code) • Baileys • Express • **MongoDB** (sessions + settings persist across Render redeploys)

## Setup

| Env var | |
|---|---|
| `MONGODB_URI` | **required** – Atlas connection string (Network Access: `0.0.0.0/0`) |
| `MONGODB_DB` | optional (default `queenviha`) |
| `ADMIN_USER` / `ADMIN_PASSWORD` | owner panel login at `/admin` |

```bash
npm install
export MONGODB_URI="mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/"
npm start
npm run dbtest  # MongoDB connection test (error එක තේරුම් කරලා කියනවා)
npm test        # 80 tests, no MongoDB / WhatsApp needed
```

## Owner commands (paired number only)

| Command | |
|---|---|
| `.settings` | දැනට තියෙන settings ඔක්කොම |
| `.mode public/inbox/group/private` | Bot mode (public = හැමෝටම, inbox = DM වල විතරයි, group = groups වල විතරයි, private = ඔයාට විතරයි). Owner ගේ commands හැමතැනම වැඩ. |
| `.antidelete on/off/inbox/chat` | Delete කරපු messages → inbox = pair කරපු number එකේම private chat එකට |
| `.vv` (view-once එකකට reply) / `.vv here` | View-once save (inbox එකට / same chat එකට) |
| `.autovv on/off` | එන හැම view-once එකක්ම auto save |
| `.autoreact on/off/add/remove/emoji/list` | Specific numbers වල messages වලට auto react (default: 0742927661 → 🍁) |
| `.statusview on/off` | Auto status view |
| `.statuslike on/off` | Auto status like (view එකත් වෙනවා) |
| `.statusemoji 💚` / `.statusemoji reset` | Like emoji එක (දාන්නේ නැත්නම් random) |

## Channel auto follow / Group auto join

`/admin` panel → **WhatsApp Channel URL** / **WhatsApp Group invite URL** දාලා Save කරන්න (නැත්නම් `config.js` එකේ `CHANNEL_URL` / `GROUP_URL`).
Pair වෙන හැමෝම auto follow / join වෙනවා (admin panel එකේ toggle දෙකකින් on/off කරන්න පුලුවන්). Save කලාම දැනට online ඉන්න අයටත් apply වෙනවා.

## අලුත් command එකක් add කරන්න (download commands වගේ)

`commands/_template.js` copy කරලා `commands/download.js` වගේ නමකින් save කරන්න. Restart කලාම auto load වෙනවා, `.menu` එකටත් එනවා.
`ownerOnly / groupOnly / adminOnly` flags සහ **bot mode** (public/inbox/group/private) ඒ command එකටත් auto apply වෙනවා.
