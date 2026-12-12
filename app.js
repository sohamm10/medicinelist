const state = {
  tab: "med", q: "", mode: "contains", pots: new Set(), letter: null,
  sort: "name-asc", view: "table", both: false,
};
const $ = (id) => document.getElementById(id);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
let items = [];

function loadItems() { items = Store.items().map((r, i) => ({ ...r, i })); }

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return d[a.length][b.length];
}

// Query: "quoted phrase", potency tokens (200, 1m, 30c), -exclude
function parseQuery(q) {
  const known = new Set(items.map(r => r.potency));
  const terms = [], excl = [], pots = [];
  const re = /(-?)"([^"]+)"|(-?)(\S+)/g; let m;
  while ((m = re.exec(q))) {
    const neg = m[1] || m[3]; const raw = m[2] || m[4]; const t = norm(raw);
    if (!t) continue;
    const p = normPot(raw);
    if (!neg && /\d/.test(raw) && known.has(p)) { pots.push(p); continue; }
    (neg ? excl : terms).push(t);
  }
  return { terms, excl, pots };
}

function matchTerm(name, t) {
  const n = norm(name);
  switch (state.mode) {
    case "starts": return n.startsWith(t) || n.split(" ").some(w => w.startsWith(t));
    case "exact": return n === t;
    case "fuzzy": {
      if (n.includes(t)) return true;
      const tol = Math.max(1, Math.floor(t.length / 4));
      return n.split(" ").some(w => lev(w.slice(0, t.length + 1), t) <= tol) || lev(n, t) <= tol;
    }
    default: return n.includes(t);
  }
}

function filtered() {
  let rows = allLists() ? items : items.filter(r => r.list === state.tab);
  const { terms, excl, pots } = parseQuery(state.q);
  const potSet = new Set([...state.pots, ...pots]);
  rows = rows.filter(r =>
    terms.every(t => matchTerm(r.name, t)) &&
    !excl.some(t => norm(r.name).includes(t)) &&
    (!potSet.size || potSet.has(r.potency)) &&
    (!state.letter || r.name[0]?.toUpperCase() === state.letter));
  const s = state.sort, pr = r => potRank(r.potency);
  rows = [...rows].sort((a, b) =>
    s === "name-asc" ? a.name.localeCompare(b.name) || pr(a) - pr(b) :
    s === "name-desc" ? b.name.localeCompare(a.name) :
    s === "pot-asc" ? pr(a) - pr(b) || a.name.localeCompare(b.name) :
    s === "pot-desc" ? pr(b) - pr(a) || a.name.localeCompare(b.name) : a.i - b.i);
  return { rows, terms };
}

function hl(name, terms) {
  let out = esc(name);
  if (state.mode === "fuzzy" || state.mode === "exact") return out;
  terms.forEach(t => {
    const re = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + ")", "ig");
    out = out.replace(re, "<mark>$1</mark>");
  });
  return out;
}
const badge = (p, extra = "") => `<span class="badge ${potClass(p)}">${esc(p || "—")}${extra}</span>`;
const listName = l => l === "rare" ? "Rare" : "Medicine";
const listTag = l => `<span class="list-tag ${l}">${l === "rare" ? "★ Rare Medicine" : "Medicine"}</span>`;
// Typing a search looks through BOTH lists at once; tabs are for browsing
const allLists = () => state.both || state.q.trim() !== "";

function render() {
  const { rows, terms } = filtered();
  const searching = allLists();
  const total = searching ? items.length : items.filter(r => r.list === state.tab).length;
  const nm = rows.filter(r => r.list === "med").length, nr = rows.length - nm;
  $("status").textContent = searching
    ? `Found ${rows.length} across both lists — ${nm} in Medicines, ${nr} in Rare Medicines`
    : `Showing ${rows.length} of ${total} entries`;
  document.querySelector(".tabs").classList.toggle("muted-tabs", searching);
  renderSuggest(rows, terms);
  const res = $("results");
  if (!rows.length) { res.innerHTML = `<div class="empty">No remedy found in either list.</div>`; return; }
  const listCol = searching, coCol = rows.some(r => r.company), dtCol = rows.some(r => r.details);
  if (state.view === "cards") {
    res.innerHTML = `<div class="cards">${rows.map(r => `
      <div class="card"><div class="card-name">${hl(r.name, terms)}</div>${badge(r.potency)}${r.details ? `<div class="details">${esc(r.details)}</div>` : ""}
      ${r.company ? `<div class="tag">${esc(r.company)}</div>` : ""}
      ${listCol ? `${listTag(r.list)}` : ""}</div>`).join("")}</div>`;
  } else if (state.view === "grouped") {
    const g = new Map();
    rows.forEach(r => { const k = r.name.toLowerCase(); if (!g.has(k)) g.set(k, { name: r.name, items: [] }); g.get(k).items.push(r); });
    res.innerHTML = `<table><thead><tr><th>#</th><th>Medicine</th><th>Available potencies</th></tr></thead><tbody>${
      [...g.values()].map((x, i) => `<tr><td>${i + 1}</td><td>${hl(x.name, terms)}</td><td>${
        x.items.map(r => badge(r.potency, listCol ? " · " + listName(r.list) : "")).join(" ")}</td></tr>`).join("")}</tbody></table>`;
  } else {
    res.innerHTML = `<table><thead><tr><th>#</th><th>Medicine</th><th>Potency</th>${coCol ? "<th>Company</th>" : ""}${dtCol ? "<th>Details</th>" : ""}${listCol ? "<th>List</th>" : ""}</tr></thead><tbody>${
      rows.map((r, i) => `<tr><td>${i + 1}</td><td>${hl(r.name, terms)}</td><td>${badge(r.potency)}</td>${
        coCol ? `<td>${esc(r.company)}</td>` : ""}${dtCol ? `<td class="details">${esc(r.details)}</td>` : ""}${listCol ? `<td>${listTag(r.list)}</td>` : ""}</tr>`).join("")}</tbody></table>`;
  }
}

/* ---------- Suggestions dropdown (both lists) ---------- */
let sugIdx = -1, sugRows = [];
function renderSuggest(rows, terms) {
  const box = $("suggest");
  if (!state.q.trim() || document.activeElement !== $("q")) { box.classList.add("hidden"); return; }
  sugRows = rows.slice(0, 10); sugIdx = -1;
  if (!sugRows.length) { box.innerHTML = `<div class="sug-empty">Not in Medicines or Rare Medicines</div>`; box.classList.remove("hidden"); return; }
  box.innerHTML = sugRows.map((r, i) => `
    <div class="sug" data-i="${i}">
      <span class="sug-name">${hl(r.name, terms)}</span>
      ${badge(r.potency)} ${listTag(r.list)}
    </div>`).join("") + (rows.length > 10 ? `<div class="sug-more">+ ${rows.length - 10} more below</div>` : "");
  box.classList.remove("hidden");
}
function pickSuggest(i) {
  const r = sugRows[i]; if (!r) return;
  state.q = `"${r.name}"`; $("q").value = state.q; $("qClear").classList.remove("hidden");
  $("suggest").classList.add("hidden"); $("q").blur(); render();
}
function moveSuggest(d) {
  const els = document.querySelectorAll(".sug"); if (!els.length) return;
  sugIdx = (sugIdx + d + els.length) % els.length;
  els.forEach((e, i) => e.classList.toggle("active", i === sugIdx));
  els[sugIdx].scrollIntoView({ block: "nearest" });
}

function buildChips() {
  const all = [...new Set(items.map(r => r.potency).filter(Boolean))].sort((a, b) => potRank(a) - potRank(b));
  [...state.pots].forEach(p => { if (!all.includes(p)) state.pots.delete(p); });
  $("potencies").innerHTML = all.map(p => `<button class="chip ${state.pots.has(p) ? "on" : ""}" data-p="${esc(p)}">${esc(p)}</button>`).join("");
  $("countMed").textContent = `(${items.filter(r => r.list === "med").length})`;
  $("countRare").textContent = `(${items.filter(r => r.list === "rare").length})`;
}

function buildControls() {
  initThemes();
  $("potencies").onclick = e => {
    const b = e.target.closest(".chip"); if (!b) return;
    const p = b.dataset.p; state.pots.has(p) ? state.pots.delete(p) : state.pots.add(p);
    b.classList.toggle("on"); render();
  };
  $("letters").innerHTML = `<button class="letter on" data-l="">All</button>` +
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(l => `<button class="letter" data-l="${l}">${l}</button>`).join("");
  $("letters").onclick = e => {
    const b = e.target.closest(".letter"); if (!b) return;
    state.letter = b.dataset.l || null;
    document.querySelectorAll(".letter").forEach(x => x.classList.toggle("on", x === b)); render();
  };
  document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === t));
    state.tab = t.dataset.tab; render();
  });
  // Phones: keep the search box at the top of the screen so suggestions are visible above the keyboard
  const isPhone = () => window.matchMedia("(max-width: 640px)").matches;
  const pinSearch = () => {
    if (!isPhone()) return;
    const y = $("q").getBoundingClientRect().top + window.scrollY - 10;
    if (Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y, behavior: "smooth" });
  };
  const pinSoon = () => { pinSearch(); setTimeout(pinSearch, 350); setTimeout(pinSearch, 700); }; // again after the keyboard opens
  const syncClear = () => $("qClear").classList.toggle("hidden", !$("q").value);
  $("q").oninput = e => { state.q = e.target.value; syncClear(); render(); pinSearch(); };
  $("q").onfocus = () => { render(); pinSoon(); };
  window.visualViewport && window.visualViewport.addEventListener("resize", () => { if (document.activeElement === $("q")) pinSearch(); });
  $("qClear").onmousedown = e => e.preventDefault();   // keep keyboard open
  $("qClear").onclick = () => { $("q").value = ""; state.q = ""; syncClear(); render(); $("q").focus(); };
  $("q").onblur = () => setTimeout(() => $("suggest").classList.add("hidden"), 150);
  // Phones: when the search box is tapped, bring the search bar to the top of the screen
  // so suggestions, results and options show below it instead of under the keyboard.
  const isPhone = () => window.matchMedia("(max-width: 600px), (max-width: 900px) and (pointer: coarse)").matches;
  const pinSearch = () => {
    const panel = document.querySelector(".search-panel");
    const y = panel.getBoundingClientRect().top + window.scrollY - 8;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: Math.max(0, y), behavior: smooth ? "smooth" : "auto" });
  };
  $("q").addEventListener("focus", () => {
    if (!isPhone()) return;
    document.body.classList.add("search-pinned");
    pinSearch();
    setTimeout(pinSearch, 350);               // again once the on-screen keyboard has opened
    if (window.visualViewport) {
      const once = () => { visualViewport.removeEventListener("resize", once); pinSearch(); };
      visualViewport.addEventListener("resize", once);
    }
  });
  $("q").addEventListener("blur", () => document.body.classList.remove("search-pinned"));
  $("q").onkeydown = e => {
    if ($("suggest").classList.contains("hidden")) return;
    if (e.key === "ArrowDown") { e.preventDefault(); moveSuggest(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSuggest(-1); }
    else if (e.key === "Enter") { e.preventDefault(); sugIdx >= 0 ? pickSuggest(sugIdx) : ($("suggest").classList.add("hidden"), $("q").blur()); }
  };
  $("suggest").onmousedown = e => { const s = e.target.closest(".sug"); if (s) { e.preventDefault(); pickSuggest(+s.dataset.i); } };
  $("mode").onchange = e => { state.mode = e.target.value; render(); };
  $("sort").onchange = e => { state.sort = e.target.value; render(); };
  $("view").onchange = e => { state.view = e.target.value; render(); };
  $("both").onchange = e => { state.both = e.target.checked; render(); };
  // Two Advanced buttons: beside the search box (desktop) and beside the tabs (phones)
  document.querySelectorAll("[data-adv]").forEach(b => b.onclick = () => {
    const h = $("adv").classList.toggle("hidden");
    document.querySelectorAll("[data-adv]").forEach(x => x.textContent = h ? "Advanced ▾" : "Advanced ▴");
  });
  $("reset").onclick = () => {
    Object.assign(state, { q: "", mode: "contains", letter: null, sort: "name-asc", view: "table", both: false });
    state.pots.clear();
    $("q").value = ""; $("mode").value = "contains"; $("sort").value = "name-asc"; $("view").value = "table"; $("both").checked = false;
    document.querySelectorAll(".chip").forEach(c => c.classList.remove("on"));
    document.querySelectorAll(".letter").forEach((x, i) => x.classList.toggle("on", i === 0));
    render();
  };
  document.addEventListener("keydown", e => {
    const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName);
    if (e.key === "/" && !typing) { e.preventDefault(); $("q").focus(); }
    else if (e.key === "Escape") { $("q").value = ""; state.q = ""; $("qClear").classList.add("hidden"); render(); $("q").blur(); }
  });
}


buildControls();
// The Manage link is shown only in the owner's browser (signed in with a GitHub token)
if (GH.token) $("manageLink").classList.remove("hidden");
$("status").textContent = "Opening the ledger…";
Store.load()
  .then(() => { loadItems(); buildChips(); render(); })
  .catch(() => {
    $("status").textContent = "";
    $("results").innerHTML = `<div class="empty">Could not load the medicine list. If you opened this file directly, open the website address instead.</div>`;
  });
