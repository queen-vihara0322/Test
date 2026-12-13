(() => {
  const $ = (id) => document.getElementById(id);
  const form = $("pairForm"), num = $("num"), btn = $("btn"), err = $("err"), box = $("codeBox"), agree = $("agree");

  /* ---------- mobile menu ---------- */
  const nav = (open) => document.body.classList.toggle("nav-open", open);
  $("burger").addEventListener("click", () => nav(true));
  $("scrim").addEventListener("click", () => nav(false));
  document.querySelectorAll(".snav a").forEach((a) =>
    a.addEventListener("click", () => {
      nav(false);
      if (a.getAttribute("href")?.startsWith("#")) {
        document.querySelectorAll(".snav a").forEach((x) => x.classList.toggle("on", x === a));
      }
    })
  );

  /* ---------- themes (per visitor) ---------- */
  const root = document.documentElement.style;
  const ownerA = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  const ownerB = getComputedStyle(document.documentElement).getPropertyValue("--accent2").trim();
  const THEMES = [
    ["Default", ownerA, ownerB],
    ["Purple", "#a855f7", "#ec4899"],
    ["Green", "#10b981", "#06b6d4"],
    ["Amber", "#f59e0b", "#ef4444"],
  ];
  const wrap = $("themes");
  const store = {
    get() { try { return localStorage.getItem("qv_theme"); } catch (_) { return null; } },
    set(v) { try { localStorage.setItem("qv_theme", v); } catch (_) {} },
  };
  function applyTheme(i) {
    const t = THEMES[i] || THEMES[0];
    root.setProperty("--accent", t[1]);
    root.setProperty("--accent2", t[2]);
    wrap.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-pressed", j === i));
  }
  THEMES.forEach((t, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = t[0];
    b.setAttribute("aria-label", t[0] + " theme");
    b.style.background = `linear-gradient(135deg,${t[1]},${t[2]})`;
    b.onclick = () => { applyTheme(i); store.set(i); };
    wrap.appendChild(b);
  });
  applyTheme(Number(store.get()) || 0);

  /* ---------- live stats ---------- */
  fetch("/api/stats").then((r) => r.json()).then((d) => {
    if (d && d.ok && d.online > 0) {
      const p = $("statPill");
      p.textContent = `🤖 ${d.online} bot${d.online === 1 ? "" : "s"} online`;
      p.hidden = false;
    }
  }).catch(() => {});

  /* ---------- commands search ---------- */
  const search = $("cmdSearch");
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    let any = false;
    document.querySelectorAll(".cgroup").forEach((g) => {
      let n = 0;
      g.querySelectorAll(".cmd").forEach((c) => {
        const hit = !q || c.dataset.s.includes(q);
        c.hidden = !hit;
        if (hit) n++;
      });
      g.hidden = n === 0;
      if (n) any = true;
    });
    $("cmdEmpty").hidden = any;
  });

  /* ---------- pairing ---------- */
  num.addEventListener("input", () => { num.value = num.value.replace(/\D/g, ""); });
  document.querySelectorAll(".chip").forEach((c) =>
    c.addEventListener("click", () => { num.value = c.dataset.cc; num.focus(); })
  );

  const showErr = (m) => { err.textContent = "❌ " + m; err.hidden = false; };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.hidden = true; box.hidden = true;
    if (num.value.length < 9) return showErr("Number එක නිවැරදිව ඇතුල් කරන්න.");
    if (!agree.checked) return showErr("කරුණාකර checkbox එක tick කරන්න.");

    btn.disabled = true; btn.textContent = "Generating...";
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 45000);
    try {
      const r = await fetch("/api/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number: num.value }),
        signal: ctl.signal,
      });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || "Error");
      $("code").textContent = d.code;
      box.hidden = false;
      box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (x) {
      showErr(x.name === "AbortError" ? "ගොඩක් වෙලා ගියා. ආයෙ try කරන්න." : x.message);
    } finally {
      clearTimeout(timer);
      btn.disabled = false; btn.textContent = "🔑 Generate Pair Code";
    }
  });

  $("copy").addEventListener("click", async () => {
    const t = $("code").textContent.replace(/-/g, "");
    try { await navigator.clipboard.writeText(t); $("copy").textContent = "✅ Copied"; }
    catch (_) { $("copy").textContent = t; }
  });
})();
