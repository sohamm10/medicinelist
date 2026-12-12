// Shared storage (browser localStorage — no database needed)
const THEMES = {
  apothecary: "Victorian Apothecary", parchment: "Old Parchment", typewriter: "Typewriter",
  terminal: "Green Terminal", artdeco: "Art Deco", library: "Mahogany Library",
  gothic: "Gothic Manuscript", newspaper: "Old Newspaper", sepia: "Sepia Photograph", arcade: "8‑bit Arcade",
};
const LISTS = { med: "Medicines", rare: "Rare Medicines" };
const DEFAULT_POTS = ["6C", "30C", "200C", "1M"];

function cleanText(s) {
  return String(s ?? "").replace(/[ �​]/g, " ").replace(/\s+/g, " ").trim();
}
function normPot(v) {
  let s = cleanText(v).toUpperCase().replace(/\s+/g, "");
  if (!s) return "";
  if (/^\d+$/.test(s)) { const n = +s; return n >= 1000 && n % 1000 === 0 ? n / 1000 + "M" : n + "C"; }
  s = s.replace(/^(\d+)CH$/, "$1C");
  return s;
}
function potRank(p) {
  if (!p) return 1e12;
  if (p === "Q" || p === "MT") return 0;
  if (p === "CM") return 100000;
  const m = /^(\d+(?:\.\d+)?)(C|X|M|LM)?$/.exec(p);
  if (!m) return 1e11;
  const n = +m[1];
  return { X: n / 2, M: n * 1000, LM: 1e7 + n }[m[2]] ?? n;
}
function potClass(p) {
  const r = potRank(p);
  return r < 30 ? "lo" : r < 200 ? "mid" : r < 1000 ? "hi" : "max";
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------- Data lives in the GitHub repo as JSON ----------
   data/medicines.json  { medicines: [{name, potency, company}], rare: [...] }
   data/potencies.json  { potencies: ["6C", "30C", ...] }
   Everyone reads these files. Only someone with write access to the repo
   (the owner) can change them — via the Manage page or the CMS at /admin/. */
const REPO = { owner: "sohamm10", name: "medicinelist", branch: "main",
  medPath: "data/medicines.json", potPath: "data/potencies.json",
  addPath: "data/additions.json" };   // "➕ Add New Medicine" section of /admin/

const Store = {
  itemsList: [], potList: [...DEFAULT_POTS],
  fromJson(med, pots, adds) {
    const mk = (list) => (r) => ({ id: uid(), name: cleanText(r.name), potency: normPot(r.potency), list,
      company: cleanText(r.company), details: String(r.details ?? "").trim() });
    const added = ((adds && adds.additions) || []).map(r => mk(/rare/i.test(r.list || "") ? "rare" : "med")(r));
    this.itemsList = [...added, ...(med.medicines || []).map(mk("med")), ...(med.rare || []).map(mk("rare"))].filter(r => r.name);
    this.potList = (pots && pots.potencies && pots.potencies.length ? pots.potencies : DEFAULT_POTS).map(normPot).filter(Boolean);
  },
  // Saving from the Manage page folds new medicines into the main lists
  toJson() {
    const out = (list) => this.itemsList.filter(r => r.list === list).map(r => {
      const o = { name: r.name, potency: r.potency, company: r.company || "" };
      if (r.details) o.details = r.details;
      return o;
    });
    return { med: { medicines: out("med"), rare: out("rare") }, pots: { potencies: this.pots() }, adds: { additions: [] } };
  },
  // Public site: read the JSON files published with the site
  async load() {
    const get = (p) => fetch(`${p}?v=${Date.now()}`, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
    const [med, pots, adds] = await Promise.all([get(REPO.medPath), get(REPO.potPath).catch(() => null), get(REPO.addPath).catch(() => null)]);
    this.fromJson(med, pots, adds);
  },
  items() { return this.itemsList; },
  save(items) { this.itemsList = items; },
  pots() { return [...new Set(this.potList)].sort((a, b) => potRank(a) - potRank(b)); },
  savePots(p) { this.potList = [...new Set(p)]; },
  addPot(p) { p = normPot(p); if (p && !this.potList.includes(p)) this.potList.push(p); return p; },
};

/* ---------- GitHub API (owner editing, no server needed) ---------- */
const GH = {
  TKEY: "medInv.ghToken",
  get token() { return localStorage.getItem(this.TKEY) || ""; },
  set token(t) { t ? localStorage.setItem(this.TKEY, t) : localStorage.removeItem(this.TKEY); },
  async api(path, opts = {}) {
    const r = await fetch(`https://api.github.com${path}`, { ...opts, cache: "no-store", headers: {
      Accept: "application/vnd.github+json", Authorization: `Bearer ${this.token}`, ...(opts.headers || {}) } });
    if (!r.ok) { const e = new Error((await r.json().catch(() => ({}))).message || r.statusText); e.status = r.status; throw e; }
    return r.json();
  },
  // Returns the GitHub login if this token can write to the repo
  async verify() {
    const repo = await this.api(`/repos/${REPO.owner}/${REPO.name}`);
    if (!repo.permissions || !repo.permissions.push) throw new Error("This token cannot edit the repository.");
    return (await this.api("/user")).login;
  },
  async getFile(path) {
    const f = await this.api(`/repos/${REPO.owner}/${REPO.name}/contents/${path}?ref=${REPO.branch}&t=${Date.now()}`);
    const text = new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g, "")), c => c.charCodeAt(0)));
    return { json: JSON.parse(text), sha: f.sha };
  },
  async putFile(path, obj, sha, message) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj, null, 2) + "\n");
    let bin = ""; bytes.forEach(b => bin += String.fromCharCode(b));
    const r = await this.api(`/repos/${REPO.owner}/${REPO.name}/contents/${path}`, {
      method: "PUT", body: JSON.stringify({ message, content: btoa(bin), sha, branch: REPO.branch }) });
    return r.content.sha;
  },
};

function setTheme(k) {
  if (!THEMES[k]) k = "apothecary";
  document.body.dataset.theme = k;
  localStorage.setItem("medTheme", k);
  const sel = document.getElementById("theme");
  if (sel) sel.value = k;
}
function initThemes() {
  const sel = document.getElementById("theme");
  sel.innerHTML = Object.entries(THEMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  sel.onchange = () => setTheme(sel.value);
  setTheme(localStorage.getItem("medTheme") || "apothecary");
  document.addEventListener("keydown", e => {
    const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName);
    if ((e.key === "t" || e.key === "T") && !typing && !e.ctrlKey && !e.metaKey) {
      const keys = Object.keys(THEMES);
      setTheme(keys[(keys.indexOf(document.body.dataset.theme) + 1) % keys.length]);
    }
  });
}
