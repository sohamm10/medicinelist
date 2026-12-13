// Shared storage (browser localStorage — no database needed)
const THEMES = {
  apothecary: "Victorian Apothecary", parchment: "Old Parchment", typewriter: "Typewriter",
  terminal: "Green Terminal", artdeco: "Art Deco", library: "Mahogany Library",
  gothic: "Gothic Manuscript", newspaper: "Old Newspaper", sepia: "Sepia Photograph", arcade: "8‑bit Arcade",
  botanical: "Botanical Herbarium", delft: "Delft Blue Porcelain", blueprint: "Engineer's Blueprint",
  ledger: "Green Ledger Book", wanted: "Wild West Poster", nautical: "Nautical Chart", amber: "Amber Monitor",
  chalkboard: "Schoolroom Chalkboard", woodblock: "Japanese Woodblock", seventies: "1970s Retro",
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
  medPath: "data/medicines.json",          // built by GitHub Pages from the folders below
  potPath: "data/potencies.json",
  dirs: { med: "_data/med", rare: "_data/rare" } };  // one JSON file per remedy

const Store = {
  itemsList: [], potList: [...DEFAULT_POTS],
  mk(r, list, path) {
    return { id: uid(), name: cleanText(r.name), potency: normPot(r.potency), list,
      company: cleanText(r.company), details: String(r.details ?? "").trim(), path };
  },
  setPots(pots) {
    this.potList = (pots && pots.potencies && pots.potencies.length ? pots.potencies : DEFAULT_POTS).map(normPot).filter(Boolean);
  },
  fromJson(med, pots) {
    this.itemsList = [...(med.medicines || []).map(r => this.mk(r, "med")), ...(med.rare || []).map(r => this.mk(r, "rare"))].filter(r => r.name);
    this.setPots(pots);
  },
  // Public site: read the combined list published with the site
  async load() {
    const get = (p) => fetch(`${p}?v=${Date.now()}`, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
    const [med, pots] = await Promise.all([get(REPO.medPath), get(REPO.potPath).catch(() => null)]);
    this.fromJson(med, pots);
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
  // Read every remedy file (both folders) + potency options + current commit, in one request
  async loadAll() {
    const tree = (dir) => `${dir.replace(/\W/g, "")}: object(expression: "${REPO.branch}:${REPO.dirs[dir]}") {
      ... on Tree { entries { name object { ... on Blob { text } } } } }`;
    const q = `{ repository(owner: "${REPO.owner}", name: "${REPO.name}") {
      head: object(expression: "${REPO.branch}") { oid }
      pots: object(expression: "${REPO.branch}:${REPO.potPath}") { ... on Blob { text } }
      ${tree("med")} ${tree("rare")} } }`;
    const r = await this.api("/graphql", { method: "POST", body: JSON.stringify({ query: q }) });
    if (r.errors) throw new Error(r.errors[0].message);
    const repo = r.data.repository, files = [];
    for (const list of ["med", "rare"])
      for (const e of (repo[list] && repo[list].entries) || [])
        if (e.name.endsWith(".json") && e.object && e.object.text != null)
          try { files.push({ list, path: `${REPO.dirs[list]}/${e.name}`, json: JSON.parse(e.object.text) }); } catch {}
    return { head: repo.head.oid, pots: repo.pots ? JSON.parse(repo.pots.text) : null, files };
  },
  // Save many files (add / change / delete) as ONE commit. Fails if the repo moved on since `base`.
  async commitFiles(base, changes, message) {
    const R = `/repos/${REPO.owner}/${REPO.name}/git`;
    const ref = await this.api(`${R}/ref/heads/${REPO.branch}`);
    if (ref.object.sha !== base) { const e = new Error("changed elsewhere"); e.status = 409; throw e; }
    const baseCommit = await this.api(`${R}/commits/${base}`);
    const tree = await this.api(`${R}/trees`, { method: "POST", body: JSON.stringify({ base_tree: baseCommit.tree.sha,
      tree: changes.map(c => c.content == null
        ? { path: c.path, mode: "100644", type: "blob", sha: null }
        : { path: c.path, mode: "100644", type: "blob", content: c.content }) }) });
    const commit = await this.api(`${R}/commits`, { method: "POST", body: JSON.stringify({ message, tree: tree.sha, parents: [base] }) });
    await this.api(`${R}/refs/heads/${REPO.branch}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
    return commit.sha;
  },
};

// File name for a remedy, e.g. "nux-vom-200c.json" (same style the CMS uses)
function slugFor(r) {
  return (`${r.name} ${r.potency}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "medicine";
}
const fileText = (r) => JSON.stringify({ name: r.name, potency: r.potency, company: r.company || "", details: r.details || "" }, null, 2) + "\n";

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

// Back-to-top button (both pages): appears after scrolling down
document.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("toTop"); if (!b) return;
  const show = () => b.classList.toggle("show", window.scrollY > 400);
  window.addEventListener("scroll", show, { passive: true }); show();
  b.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
});
