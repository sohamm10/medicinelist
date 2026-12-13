// Themes for the admin panel (Sveltia CMS) — the same 20 looks as the website.
// The choice is shared with the website (same saved setting), so picking a theme
// on either one applies to both. "Sveltia default" keeps the editor's own look.
(function () {
  const T = {
    apothecary: { label: "Victorian Apothecary", h: 38, s: 45, accent: "#7a1f1f", font: "IM Fell English" },
    parchment:  { label: "Old Parchment", h: 42, s: 55, accent: "#8b4513", font: "Lora" },
    typewriter: { label: "Typewriter", h: 45, s: 12, accent: "#b22222", font: "Courier Prime" },
    terminal:   { label: "Green Terminal", dark: true, h: 135, s: 55, fgS: 80, accent: "#33ff66", text: "#031a03", font: "VT323", size: "17px" },
    artdeco:    { label: "Art Deco", dark: true, h: 212, s: 35, fgH: 45, fgS: 55, accent: "#d4af37", text: "#0f1a24", font: "Old Standard TT" },
    library:    { label: "Mahogany Library", h: 30, s: 35, accent: "#1f4a2e", font: "Lora" },
    gothic:     { label: "Gothic Manuscript", h: 20, s: 35, accent: "#8e1010", font: "IM Fell English" },
    newspaper:  { label: "Old Newspaper", h: 40, s: 8, accent: "#111111", font: "Old Standard TT" },
    sepia:      { label: "Sepia Photograph", h: 30, s: 35, accent: "#6b4426", font: "Lora" },
    arcade:     { label: "8‑bit Arcade", dark: true, h: 262, s: 55, fgH: 300, fgS: 60, accent: "#ffd400", text: "#1b0b3a", font: "VT323", size: "17px" },
    botanical:  { label: "Botanical Herbarium", h: 75, s: 30, accent: "#2f5d34", font: "Lora" },
    delft:      { label: "Delft Blue Porcelain", h: 215, s: 45, accent: "#1d4597", font: "Old Standard TT" },
    blueprint:  { label: "Engineer's Blueprint", dark: true, h: 212, s: 70, fgS: 60, accent: "#ffd866", text: "#0b3260", font: "Courier Prime" },
    ledger:     { label: "Green Ledger Book", h: 100, s: 30, accent: "#9b1c1c", font: "Courier Prime" },
    wanted:     { label: "Wild West Poster", h: 35, s: 50, accent: "#7a1e12", font: "Old Standard TT" },
    nautical:   { label: "Nautical Chart", h: 170, s: 20, accent: "#12355b", font: "Lora" },
    amber:      { label: "Amber Monitor", dark: true, h: 38, s: 80, fgS: 100, accent: "#ffcc4d", text: "#140c02", font: "VT323", size: "17px" },
    chalkboard: { label: "Schoolroom Chalkboard", dark: true, h: 145, s: 20, fgS: 15, accent: "#ffe08a", text: "#1d2b22", font: "Architects Daughter" },
    woodblock:  { label: "Japanese Woodblock", h: 40, s: 50, accent: "#a8281b", font: "Lora" },
    seventies:  { label: "1970s Retro", h: 38, s: 65, accent: "#a3401a", font: "Lora" },
  };
  const KEY = "medTheme";
  const root = document.documentElement;

  // Build the CSS variables Sveltia reads, for one theme
  function css(k, t) {
    const L = t.dark
      ? { bg: [7, 10, 13, 17, 30], fg: [95, 86, 76, 64, 46], bd: [45, 30, 22] }
      : { bg: [97, 94, 90, 86, 74], fg: [8, 16, 26, 38, 55], bd: [45, 62, 78] };
    const fh = t.fgH ?? t.h, fs = t.fgS ?? Math.min(t.s, 30);
    const v = [`--sui-base-hue:${t.h}`];
    L.bg.forEach((l, i) => v.push(`--sui-background-color-${i + 1}-hsl:${t.h} ${t.s}% ${l}%`));
    L.fg.forEach((l, i) => v.push(`--sui-foreground-color-${i + 1}-hsl:${fh} ${fs}% ${l}%`));
    L.bd.forEach((l, i) => v.push(`--sui-border-color-${i + 1}-hsl:${t.h} ${t.s}% ${l}%`));
    v.push(`--sui-primary-accent-color:${t.accent}`, `--sui-primary-accent-color-light:${t.accent}`,
      `--sui-primary-accent-color-dark:${t.accent}`, `--sui-primary-accent-color-inverted:${t.accent}`,
      `--sui-primary-accent-color-text:${t.text || "#ffffff"}`,
      `--sui-font-family-default:"${t.font}", system-ui, serif`, `--sui-control-font-family:"${t.font}", system-ui, serif`,
      `--sui-textbox-font-family:"${t.font}", system-ui, serif`, `color-scheme:${t.dark ? "dark" : "light"}`);
    if (t.size) v.push(`--sui-font-size-default:${t.size}`, `--sui-control-font-size:${t.size}`);
    return `html:root[data-mtheme=${k}]{${v.join(";")}}`;
  }

  const style = document.createElement("style");
  style.textContent = Object.entries(T).map(([k, t]) => css(k, t)).join("\n") + `
    #mtheme-pick{position:fixed;left:12px;bottom:12px;z-index:2147483000;display:flex;align-items:center;gap:6px;
      padding:6px 8px 6px 12px;border-radius:999px;background:hsl(var(--sui-background-color-2-hsl,0 0% 98%));
      border:1px solid hsl(var(--sui-border-color-2-hsl,0 0% 70%));box-shadow:0 4px 16px rgba(0,0,0,.25);
      font:14px system-ui,sans-serif;color:hsl(var(--sui-foreground-color-1-hsl,0 0% 10%))}
    #mtheme-pick select{font:inherit;color:inherit;background:transparent;border:none;outline:none;cursor:pointer}
    #mtheme-pick option{color:#111;background:#fff}`;
  document.head.appendChild(style);

  const fonts = document.createElement("link");
  fonts.rel = "stylesheet";
  fonts.href = "https://fonts.googleapis.com/css2?family=IM+Fell+English&family=Lora&family=Courier+Prime&family=VT323&family=Old+Standard+TT&family=Architects+Daughter&display=swap";
  document.head.appendChild(fonts);

  function apply(k) {
    if (T[k]) { root.dataset.mtheme = k; localStorage.setItem(KEY, k); }
    else { delete root.dataset.mtheme; localStorage.setItem(KEY + ".admin", "default"); }
    if (k !== "default") localStorage.removeItem(KEY + ".admin");
  }
  const start = localStorage.getItem(KEY + ".admin") === "default" ? "default" : (localStorage.getItem(KEY) || "apothecary");
  apply(start);

  function addPicker() {
    if (document.getElementById("mtheme-pick")) return;
    const box = document.createElement("label");
    box.id = "mtheme-pick"; box.title = "Theme";
    box.innerHTML = `🎨 <select aria-label="Theme"><option value="default">Sveltia default</option>${
      Object.entries(T).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join("")}</select>`;
    const sel = box.querySelector("select");
    sel.value = start; sel.onchange = () => apply(sel.value);
    document.body.appendChild(box);
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", addPicker) : addPicker();
})();
