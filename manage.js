const $ = (id) => document.getElementById(id);
let items = [];
let editing = null;            // id of row being edited
const selected = new Set();
let workbook = null, parsed = [];
let changes = 0;

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2600);
}
function markDirty() {
  changes++;
  $("dirty").textContent = `${changes} unsaved change${changes > 1 ? "s" : ""}`;
  $("saveGh").disabled = false;
}
function commit() { Store.save(items); markDirty(); renderTable(); fillPotSelects(); fillNames(); }

/* ---------- Owner sign-in & saving to GitHub ---------- */
async function signIn() {
  $("loginStatus").textContent = "Checking…";
  try {
    const login = await GH.verify();
    await reloadFromGitHub();
    $("who").textContent = `Signed in as ${login}`;
    $("loginPanel").classList.add("hidden"); $("editor").classList.remove("hidden");
  } catch (e) {
    $("loginStatus").textContent = e.status === 401 ? "That token is not valid." :
      e.status === 404 ? "This token cannot see the medicinelist repository." : e.message;
    GH.token = "";
  }
}
// What is in the repo right now: path -> file text, plus the commit it came from
let saved = { head: null, files: new Map(), pots: "" };
const potsText = () => JSON.stringify({ potencies: Store.pots() }, null, 2) + "\n";

async function reloadFromGitHub() {
  const all = await GH.loadAll();
  Store.itemsList = all.files.map(f => Store.mk(f.json, f.list, f.path)).filter(r => r.name);
  Store.setPots(all.pots);
  saved = { head: all.head, files: new Map(Store.itemsList.map(r => [r.path, fileText(r)])), pots: potsText() };
  items = Store.items(); selected.clear(); editing = null; changes = 0;
  $("dirty").textContent = "All changes saved"; $("saveGh").disabled = true;
  renderTable(); fillPotSelects(); fillNames();
}
// Work out which remedy files to add, change or delete
function pendingChanges() {
  const out = [], keep = new Set();
  const used = new Set(items.map(r => r.path).filter(p => p && saved.files.has(p)));
  for (const r of items) {
    const dir = REPO.dirs[r.list];
    if (!r.path || !r.path.startsWith(dir + "/") || keep.has(r.path)) {   // new, moved list, or duplicated
      let base = `${dir}/${slugFor(r)}`, p = `${base}.json`, n = 2;
      while (used.has(p) || keep.has(p)) p = `${base}-${n++}.json`;
      r.path = p;
    }
    keep.add(r.path);
    const text = fileText(r);
    if (saved.files.get(r.path) !== text) out.push({ path: r.path, content: text });
  }
  for (const p of saved.files.keys()) if (!keep.has(p)) out.push({ path: p, content: null });
  if (potsText() !== saved.pots) out.push({ path: REPO.potPath, content: potsText() });
  return out;
}
async function saveToGitHub() {
  $("saveGh").disabled = true; $("dirty").textContent = "Saving…";
  try {
    const list = pendingChanges();
    if (list.length) {
      const adds = list.filter(c => c.content != null && !saved.files.has(c.path) && c.path !== REPO.potPath).length;
      const dels = list.filter(c => c.content == null).length;
      const msg = `Update medicine inventory: ${adds} added, ${list.length - adds - dels} changed, ${dels} deleted`;
      saved.head = await GH.commitFiles(saved.head, list, msg);
      for (const c of list) c.path === REPO.potPath ? (saved.pots = c.content) : c.content == null ? saved.files.delete(c.path) : saved.files.set(c.path, c.content);
    }
    changes = 0; $("dirty").textContent = "Saved ✓ — live in about a minute";
    toast("Saved to the website");
  } catch (e) {
    $("saveGh").disabled = false;
    $("dirty").textContent = e.status === 409 ? "The list was changed elsewhere. Reload, then redo your edits." : "Save failed: " + e.message;
  }
}
$("loginForm").onsubmit = e => {
  e.preventDefault();
  const t = $("token").value.trim(); if (!t) return;
  GH.token = t; $("token").value = ""; signIn();
};
$("saveGh").onclick = saveToGitHub;
$("logout").onclick = () => {
  if (changes && !confirm("You have unsaved changes. Sign out anyway?")) return;
  GH.token = ""; changes = 0; location.reload();
};
window.addEventListener("beforeunload", e => { if (changes) { e.preventDefault(); e.returnValue = ""; } });
const key = (r) => `${r.list}|${r.name.toLowerCase()}|${r.potency}`;
const potOptions = (cur) => {
  const pots = Store.pots(); if (cur && !pots.includes(cur)) pots.push(cur);
  return pots.map(p => `<option ${p === cur ? "selected" : ""}>${esc(p)}</option>`).join("");
};

/* ---------- Potency options ---------- */
function fillPotSelects() {
  const cur = $("fPot").value;
  $("fPot").innerHTML = potOptions(cur || "30C");
  const used = [...new Set(items.map(r => r.potency).filter(Boolean))].sort((a, b) => potRank(a) - potRank(b));
  const mp = $("mPot").value;
  $("mPot").innerHTML = `<option value="">All potencies</option>` + used.map(p => `<option ${p === mp ? "selected" : ""}>${esc(p)}</option>`).join("");
  $("potList").innerHTML = Store.pots().map(p =>
    `<span class="chip on">${esc(p)} <button class="x" data-p="${esc(p)}" title="Remove option">×</button></span>`).join("");
}
$("potForm").onsubmit = e => {
  e.preventDefault();
  const p = Store.addPot($("newPot").value);
  if (!p) return;
  markDirty();
  $("newPot").value = ""; fillPotSelects(); $("fPot").value = p; toast(`Potency “${p}” added`);
};
$("potList").onclick = e => {
  const b = e.target.closest(".x"); if (!b) return;
  const p = b.dataset.p;
  const n = items.filter(r => r.potency === p).length;
  if (!confirm(`Remove “${p}” from the potency options?` + (n ? `\n(${n} medicine(s) still use it — they will be kept.)` : ""))) return;
  Store.savePots(Store.pots().filter(x => x !== p)); markDirty(); fillPotSelects();
};

function fillNames() {
  $("nameList").innerHTML = [...new Set(items.map(r => r.name))].sort().map(n => `<option value="${esc(n)}">`).join("");
}

/* ---------- Add form ---------- */
const addDlg = $("addDlg");
document.querySelectorAll("[data-open-add]").forEach(b => b.onclick = () => {
  $("addMsg").textContent = ""; addDlg.showModal(); $("fName").focus();
});
document.querySelectorAll("[data-close-add]").forEach(b => b.onclick = () => addDlg.close());
addDlg.addEventListener("click", e => { if (e.target === addDlg) addDlg.close(); }); // click outside closes
$("addForm").onsubmit = async e => {
  e.preventDefault();
  const how = e.submitter && e.submitter.value;
  const r = { id: uid(), name: cleanText($("fName").value), potency: $("fPot").value, list: $("fList").value, company: cleanText($("fCo").value), details: $("fDet").value.trim() };
  if (!r.name) return;
  if (items.some(x => key(x) === key(r)) && !confirm(`${r.name} ${r.potency} is already in ${LISTS[r.list]}. Add anyway?`)) return;
  items.unshift(r); commit();
  $("fName").value = ""; $("fCo").value = ""; $("fDet").value = "";
  if (how === "save") { addDlg.close(); toast(`Added ${r.name} ${r.potency} — saving…`); await saveToGitHub(); }
  else { $("addMsg").textContent = `✓ Added ${r.name} ${r.potency} to ${LISTS[r.list]}. Remember to save to the website.`; $("fName").focus(); }
};

/* ---------- Excel import ---------- */
$("file").onchange = e => e.target.files[0] && readFile(e.target.files[0]);
const drop = $("drop");
["dragover", "dragenter"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove("over")));
drop.addEventListener("drop", e => { e.preventDefault(); e.dataTransfer.files[0] && readFile(e.dataTransfer.files[0]); });

async function readFile(file) {
  $("dropText").textContent = `📄 ${file.name}`;
  const buf = await file.arrayBuffer();
  try {
    if (window.XLSX) {
      workbook = XLSX.read(buf, { type: "array", codepage: 1252 });
    } else if (/\.csv$/i.test(file.name)) {
      // Offline fallback: plain CSV
      const text = new TextDecoder("windows-1252").decode(buf);
      const rows = text.split(/\r?\n/).map(l => l.split(","));
      workbook = { SheetNames: ["CSV"], Sheets: { CSV: rows }, raw: true };
    } else {
      toast("Excel reader needs internet to load. Try a .csv file offline."); return;
    }
  } catch (err) { toast("Could not read this file."); console.error(err); return; }
  $("sheet").innerHTML = workbook.SheetNames.map(n => `<option>${esc(n)}</option>`).join("");
  $("sheetField").style.display = workbook.SheetNames.length > 1 ? "" : "none";
  if (/rare/i.test(file.name)) $("impList").value = "rare"; else $("impList").value = "med";
  $("importOpts").classList.remove("hidden");
  parseSheet();
}
$("sheet").onchange = parseSheet;
$("impList").onchange = $("impMode").onchange = showPreview;

function parseSheet() {
  const name = $("sheet").value;
  const rows = workbook.raw ? workbook.Sheets[name]
    : XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: "", raw: false });
  let h = rows.findIndex(r => r.some(c => /name|medicine|remedy|drug/i.test(String(c))));
  let ni = 0, pi = 1, ci = -1, start = 0;
  if (h >= 0 && h < 10) {
    const hdr = rows[h].map(c => String(c).toLowerCase());
    ni = hdr.findIndex(c => /name|medicine|remedy|drug/.test(c));
    pi = hdr.findIndex(c => /poten|power|strength|dilution/.test(c));
    ci = hdr.findIndex(c => /company|brand|make|manufact|mfr/.test(c));
    start = h + 1;
  }
  parsed = rows.slice(start).map(r => ({
    name: cleanText(r[ni]), potency: pi >= 0 ? normPot(r[pi]) : "", company: ci >= 0 ? cleanText(r[ci]) : "",
  })).filter(r => r.name);
  showPreview();
}

function showPreview() {
  const list = $("impList").value, mode = $("impMode").value;
  const existing = new Set(items.filter(r => r.list === list).map(key));
  const newPots = [...new Set(parsed.map(r => r.potency).filter(p => p && !Store.pots().includes(p)))];
  const dups = parsed.filter(r => existing.has(key({ ...r, list }))).length;
  $("impStatus").innerHTML = `Found <b>${parsed.length}</b> medicines.` +
    (mode === "append" && dups ? ` ${dups} already exist and will be skipped.` : "") +
    (mode === "replace" ? ` <b>All ${items.filter(r => r.list === list).length} current entries in ${LISTS[list]} will be replaced.</b>` : "") +
    (newPots.length ? ` New potency options will be added: ${newPots.map(esc).join(", ")}.` : "");
  $("preview").innerHTML = `<table><thead><tr><th>#</th><th>Medicine</th><th>Potency</th><th>Company</th></tr></thead><tbody>${
    parsed.slice(0, 50).map((r, i) => `<tr class="${mode === "append" && existing.has(key({ ...r, list })) ? "dim" : ""}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.potency || "—")}</td><td>${esc(r.company)}</td></tr>`).join("")
  }</tbody></table>${parsed.length > 50 ? `<p class="hint">…and ${parsed.length - 50} more</p>` : ""}`;
}

$("doImport").onclick = () => {
  const list = $("impList").value, mode = $("impMode").value;
  if (!parsed.length) return toast("Nothing to import.");
  if (mode === "replace" && !confirm(`Replace every entry in ${LISTS[list]} with ${parsed.length} imported rows?`)) return;
  if (mode === "replace") items = items.filter(r => r.list !== list);
  const seen = new Set(items.map(key));
  let added = 0;
  parsed.forEach(r => {
    const row = { id: uid(), ...r, list };
    if (mode === "append" && seen.has(key(row))) return;
    seen.add(key(row)); items.push(row); added++;
    if (row.potency) Store.addPot(row.potency);
  });
  commit(); cancelImport();
  toast(`Imported ${added} medicines into ${LISTS[list]}`);
};
function cancelImport() {
  $("importOpts").classList.add("hidden"); $("file").value = ""; parsed = []; workbook = null;
  $("dropText").textContent = "Click or drop a file here";
}
$("cancelImport").onclick = cancelImport;

/* ---------- Table (edit / delete) ---------- */
function markName(name) {
  let out = esc(name);
  $("mq").value.trim().split(/\s+/).filter(w => w.length > 0).forEach(w => {
    out = out.replace(new RegExp(`(${esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"), "<mark>$1</mark>");
  });
  return out;
}
function visible() {
  const words = $("mq").value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const l = $("mList").value, p = $("mPot").value;
  // Every word must match the name, potency, company or notes ("kali 200", "sbl", "fever")
  return items.filter(r => {
    const hay = `${r.name} ${r.potency} ${r.potency.replace(/C$/, "")} ${r.company} ${r.details || ""}`.toLowerCase();
    return words.every(w => hay.includes(w)) && (!l || r.list === l) && (!p || r.potency === p);
  });
}
function renderTable() {
  const rows = visible();
  [...selected].forEach(id => { if (!items.some(r => r.id === id)) selected.delete(id); });
  $("mStatus").textContent = `${rows.length} of ${items.length} entries` + (selected.size ? ` · ${selected.size} selected` : "");
  // Tabs: counts and active state follow the list filter
  const cnt = { "": items.length, med: items.filter(r => r.list === "med").length, rare: items.filter(r => r.list === "rare").length };
  document.querySelectorAll("#ledgerTabs .lt").forEach(b => {
    b.classList.toggle("on", b.dataset.l === $("mList").value);
    b.querySelector("span").textContent = `(${cnt[b.dataset.l]})`;
  });
  const ph = { "": "all medicines", med: "Medicines", rare: "Rare Medicines" }[$("mList").value];
  $("mq").placeholder = `Search ${ph} by name, potency, company or notes…  (press / to jump here)`;
  $("bulkDel").disabled = $("bulkMove").disabled = !selected.size;
  const allOn = rows.length && rows.every(r => selected.has(r.id));
  $("table").innerHTML = `<table class="manage"><thead><tr>
    <th><input type="checkbox" id="selAll" ${allOn ? "checked" : ""}></th><th>Medicine</th><th>Potency</th><th>List</th><th>Company</th><th>Actions</th>
  </tr></thead><tbody>${rows.map(r => r.id === editing ? `
    <tr class="editing" data-id="${r.id}">
      <td></td>
      <td><input class="e-name" value="${esc(r.name)}"></td>
      <td><select class="e-pot">${potOptions(r.potency)}</select></td>
      <td><select class="e-list">${Object.entries(LISTS).map(([k, v]) => `<option value="${k}" ${k === r.list ? "selected" : ""}>${v}</option>`).join("")}</select></td>
      <td><input class="e-co" value="${esc(r.company)}"></td>
      <td class="acts"><button class="btn primary" data-a="save">Save</button><button class="btn" data-a="cancel">Cancel</button></td>
    </tr>` : `
    <tr data-id="${r.id}">
      <td><input type="checkbox" class="sel" ${selected.has(r.id) ? "checked" : ""}></td>
      <td>${markName(r.name)}${r.details ? `<div class="details">${esc(r.details)}</div>` : ""}</td><td><span class="badge ${potClass(r.potency)}">${esc(r.potency || "—")}</span></td>
      <td>${r.list === "rare" ? "Rare" : "Medicine"}</td><td>${esc(r.company)}</td>
      <td class="acts"><button class="btn" data-a="edit">Edit</button><button class="btn" data-a="dup" title="Duplicate">⧉</button><button class="btn danger" data-a="del">Delete</button></td>
    </tr>`).join("") || `<tr><td colspan="6" class="empty">No entries.</td></tr>`}</tbody></table>`;
  const ed = document.querySelector("tr.editing .e-name"); if (ed) ed.focus();
}

$("table").addEventListener("click", e => {
  if (e.target.id === "selAll") {
    visible().forEach(r => e.target.checked ? selected.add(r.id) : selected.delete(r.id)); return renderTable();
  }
  const tr = e.target.closest("tr[data-id]"); if (!tr) return;
  const id = tr.dataset.id, r = items.find(x => x.id === id);
  if (e.target.classList.contains("sel")) { e.target.checked ? selected.add(id) : selected.delete(id); return renderTable(); }
  const a = e.target.dataset.a; if (!a) return;
  if (a === "edit") { editing = id; renderTable(); }
  else if (a === "cancel") { editing = null; renderTable(); }
  else if (a === "save") saveRow(tr, r);
  else if (a === "dup") { const i = items.indexOf(r); items.splice(i + 1, 0, { ...r, id: uid(), path: undefined }); editing = items[i + 1].id; commit(); }
  else if (a === "del" && confirm(`Delete ${r.name} ${r.potency}?`)) { items = items.filter(x => x.id !== id); commit(); toast(`Deleted ${r.name}`); }
});
$("table").addEventListener("keydown", e => {
  const tr = e.target.closest("tr.editing"); if (!tr) return;
  if (e.key === "Enter") saveRow(tr, items.find(x => x.id === tr.dataset.id));
  if (e.key === "Escape") { editing = null; renderTable(); }
});
function saveRow(tr, r) {
  const name = cleanText(tr.querySelector(".e-name").value);
  if (!name) return toast("Name cannot be empty.");
  Object.assign(r, { name, potency: tr.querySelector(".e-pot").value, list: tr.querySelector(".e-list").value, company: cleanText(tr.querySelector(".e-co").value) });
  editing = null; commit(); toast(`Saved ${r.name}`);
}

$("mList").onchange = $("mPot").onchange = renderTable;
$("mq").oninput = () => { $("mClear").classList.toggle("hidden", !$("mq").value); renderTable(); };
$("mSearch").onsubmit = e => {
  e.preventDefault(); renderTable();
  const n = visible().length;
  toast($("mq").value.trim() ? `${n} medicine${n === 1 ? "" : "s"} found` : `Showing all ${n} medicines`);
  $("table").scrollIntoView({ behavior: "smooth", block: "start" });
};
$("mClear").onclick = () => { $("mq").value = ""; $("mClear").classList.add("hidden"); renderTable(); $("mq").focus(); };
document.addEventListener("keydown", e => {
  const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName);
  if (e.key === "/" && !typing && !$("addDlg").open) { e.preventDefault(); $("mq").focus(); $("mq").select(); }
});
$("bulkDel").onclick = () => {
  if (!confirm(`Delete ${selected.size} selected medicine(s)?`)) return;
  items = items.filter(r => !selected.has(r.id)); const n = selected.size; selected.clear(); commit(); toast(`Deleted ${n} entries`);
};
$("bulkMove").onclick = () => {
  items.forEach(r => { if (selected.has(r.id)) r.list = r.list === "med" ? "rare" : "med"; });
  const n = selected.size; selected.clear(); commit(); toast(`Moved ${n} entries to the other list`);
};
$("exportCsv").onclick = () => {
  const data = items.map(r => ({ "Medicine Name": r.name, Potency: r.potency, Company: r.company, List: LISTS[r.list] }));
  if (window.XLSX) {
    const wb = XLSX.utils.book_new();
    for (const [k, v] of Object.entries(LISTS))
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.filter(d => d.List === v)), v);
    XLSX.writeFile(wb, "medicine-inventory.xlsx");
  } else {
    const csv = "Medicine Name,Potency,Company,List\n" + data.map(d => Object.values(d).map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = "medicine-inventory.csv"; a.click();
  }
};
$("resetAll").onclick = async () => {
  if (changes && !confirm("Discard your unsaved changes and reload the list from the website?")) return;
  await reloadFromGitHub(); toast("Reloaded the latest list");
};

initThemes();
if (GH.token) signIn();

document.getElementById("ledgerTabs").onclick = e => {
  const b = e.target.closest(".lt"); if (!b) return;
  $("mList").value = b.dataset.l; renderTable(); $("mq").focus();
};
