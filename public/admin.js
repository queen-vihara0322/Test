(() => {
  const $ = (id) => document.getElementById(id);

  const FIELDS = [
    ["botName", "Bot name", "text"],
    ["ownerName", "Owner name", "text"],
    ["ownerNumber", "Owner number (94...)", "tel"],
    ["prefix", "Command prefix", "text"],
    ["logoEmoji", "Logo emoji", "text"],
    ["logoUrl", "Logo image URL (https, optional)", "url"],
    ["accent", "Accent color 1", "color"],
    ["accent2", "Accent color 2", "color"],
    ["tagline", "Tagline", "textarea", true],
    ["announcement", "Top announcement (හිස් නම් hide)", "text", true],
    ["ownerNote", "Owner note", "textarea", true],
    ["channelUrl", "WhatsApp Channel URL (https://whatsapp.com/channel/...)", "url"],
    ["autoFollowChannel", "Auto follow channel (pair වෙන users ලා Channel එක follow කරනවා)", "checkbox", true],
    ["groupUrl", "WhatsApp Group invite URL (https://chat.whatsapp.com/...)", "url"],
    ["autoJoinGroup", "Auto join group (pair වෙන users ලා Group එකට join වෙනවා)", "checkbox", true],
    ["footer", "Footer text", "text", true],
    ["pairingEnabled", "Pairing ON (users ලට pair කරන්න දෙනවා)", "checkbox", true],
  ];

  let toastT;
  const toast = (m, bad) => {
    document.querySelectorAll(".toast").forEach((t) => t.remove());
    const t = document.createElement("div");
    t.className = "toast" + (bad ? " bad" : "");
    t.textContent = m;
    document.body.appendChild(t);
    clearTimeout(toastT);
    toastT = setTimeout(() => t.remove(), 3000);
  };

  async function api(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
    });
    const d = await r.json().catch(() => ({ ok: false, error: "Server error" }));
    if (r.status === 401 && !url.includes("login")) { show(false); }
    return d;
  }

  const show = (authed) => {
    $("loginView").hidden = authed;
    $("dash").hidden = !authed;
  };

  // ----- settings form -----
  function buildForm(site) {
    const f = $("siteForm");
    f.textContent = "";
    for (const [key, label, type, full] of FIELDS) {
      const wrap = document.createElement("div");
      if (full) wrap.className = "full";
      const l = document.createElement("label");
      l.htmlFor = "f_" + key;
      l.textContent = label;
      let el;
      if (type === "textarea") { el = document.createElement("textarea"); el.rows = 2; }
      else { el = document.createElement("input"); el.type = type; }
      el.id = "f_" + key;
      el.name = key;
      if (type === "checkbox") {
        el.checked = !!site[key];
        wrap.className = (full ? "full " : "") + "check";
        wrap.append(el, l);
      } else {
        el.value = site[key] ?? "";
        wrap.append(l, el);
      }
      f.appendChild(wrap);
    }
  }

  const collect = () => {
    const out = {};
    for (const [key, , type] of FIELDS) {
      const el = $("f_" + key);
      out[key] = type === "checkbox" ? el.checked : el.value;
    }
    return out;
  };

  async function loadSite() {
    const d = await api("GET", "/api/admin/site");
    if (d.ok) buildForm(d.site);
  }

  // ----- sessions -----
  async function loadSessions() {
    const d = await api("GET", "/api/admin/sessions");
    if (!d.ok) return;
    $("sessInfo").textContent = `Active: ${d.sessions.length} / ${d.max}`;
    const body = $("sessBody");
    body.textContent = "";
    $("sessEmpty").hidden = d.sessions.length > 0;
    for (const s of d.sessions) {
      const tr = document.createElement("tr");
      const td1 = document.createElement("td"); td1.textContent = "+" + s.number;
      const td2 = document.createElement("td");
      const dot = document.createElement("span"); dot.className = "dot" + (s.connected ? " on" : "");
      td2.append(dot, s.connected ? "Connected" : s.registered ? "Reconnecting" : "Waiting for pair");
      const td3 = document.createElement("td");
      const b = document.createElement("button");
      b.className = "btn danger small"; b.type = "button"; b.textContent = "Remove";
      b.onclick = async () => {
        if (!confirm(`+${s.number} remove කරන්නද? (logout වෙනවා)`)) return;
        const r = await api("DELETE", "/api/admin/sessions/" + s.number);
        toast(r.ok ? "Removed" : r.error, !r.ok);
        loadSessions();
      };
      td3.appendChild(b);
      tr.append(td1, td2, td3);
      body.appendChild(tr);
    }
  }

  // ----- events -----
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginErr").hidden = true;
    const d = await api("POST", "/api/admin/login", { username: $("u").value, password: $("p").value });
    if (!d.ok) { $("loginErr").textContent = "❌ " + d.error; $("loginErr").hidden = false; return; }
    $("p").value = "";
    start();
  });

  $("logout").onclick = async () => { await api("POST", "/api/admin/logout"); show(false); };

  $("save").onclick = async () => {
    const d = await api("PUT", "/api/admin/site", collect());
    if (d.ok) { buildForm(d.site); toast("✅ Saved"); } else toast(d.error, true);
  };

  $("export").onclick = async () => {
    const d = await api("GET", "/api/admin/site");
    if (!d.ok) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d.site, null, 2)], { type: "application/json" }));
    a.download = "site.defaults.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  document.querySelectorAll(".tabs button").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", x === b));
      $("tab-settings").hidden = b.dataset.tab !== "settings";
      $("tab-sessions").hidden = b.dataset.tab !== "sessions";
      if (b.dataset.tab === "sessions") loadSessions();
    };
  });

  async function start() {
    show(true);
    await loadSite();
  }

  api("GET", "/api/admin/me").then((d) => (d.ok ? start() : show(false)));
})();
