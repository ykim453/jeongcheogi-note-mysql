// No account session, notebook, URL, or referrer is sent to these RPCs.
function startVisitMetrics(site, getSettings) {
  const reportMode = new URLSearchParams(location.search).get("insights") === "1";
  async function rpc(name, payload) {
    const cfg = await getSettings();
    if (!cfg?.enabled || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.url)) throw new Error("config");
    const response = await fetch(cfg.url + "/rest/v1/rpc/" + name, {
      method:"POST", credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer",
      headers:{apikey:cfg.publishableKey, "Content-Type":"application/json"},
      body:JSON.stringify(payload), signal:AbortSignal.timeout(12000), keepalive:true
    });
    if (!response.ok) {
      if ((await response.json().catch(()=>null))?.code === "42501") throw new Error("denied");
      throw new Error("unavailable");
    }
    if (name === "study_visit_report") return response.json();
  }
  if (reportMode) {
    showVisitInsights(code => rpc("study_visit_report", {p_code:code}));
    return true;
  }
  if (!site || window.self !== window.top || /^#migration-/.test(location.hash)) return false;

  const key = "study-visit-v1";
  const toggle = document.getElementById("visit-toggle");
  const blocked = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
  let pending = false;
  function updateToggle() {
    toggle.disabled = blocked;
    toggle.checked = !blocked && localStorage.getItem(key) !== "off";
  }
  async function record() {
    if (pending || blocked || document.visibilityState !== "visible" || !navigator.onLine) return;
    pending = true;
    try {
      const send = async () => {
        const raw = localStorage.getItem(key);
        if (raw === "off") return;
        const day = Math.floor((Date.now() + 9*3600000) / 86400000);
        let saved;
        try { saved = JSON.parse(raw); } catch {}
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(saved?.id) ||
            !Number.isInteger(saved.day) || day - saved.day >= 90 || saved.day > day) {
          saved = {id:crypto.randomUUID(), day, sent:false};
          localStorage.setItem(key, JSON.stringify(saved));
        }
        if (saved.sent && saved.day === day) return;
        await rpc("record_study_visit", {p_site:site, p_visitor:saved.id});
        if (JSON.parse(localStorage.getItem(key))?.id === saved.id)
          localStorage.setItem(key, JSON.stringify({id:saved.id, day, sent:true}));
      };
      if (navigator.locks) await navigator.locks.request(key, send);
      else await send();
    } catch {
      // Blocked storage, offline requests and unavailable metrics never block study.
    } finally { pending = false; }
  }
  try {
    updateToggle();
    toggle.addEventListener("change", () => {
      try {
        if (toggle.checked) { localStorage.removeItem(key); void record(); }
        else localStorage.setItem(key, "off");
      } catch { toggle.disabled = true; toggle.checked = false; }
    });
    window.addEventListener("storage", e => { if (e.key === key) updateToggle(); });
    document.addEventListener("visibilitychange", record);
    window.addEventListener("online", record);
    window.addEventListener("pageshow", record);
    // A foreground tab used again on a later day counts even without a reload.
    let lastInteractionDay;
    const onUse = () => {
      const today = Math.floor((Date.now() + 9*3600000) / 86400000);
      if (today !== lastInteractionDay) { lastInteractionDay = today; void record(); }
    };
    document.addEventListener("pointerdown", onUse, {passive:true});
    document.addEventListener("keydown", onUse);
    void record();
  } catch { if (toggle) { toggle.disabled = true; toggle.checked = false; } }
  return false;
}
