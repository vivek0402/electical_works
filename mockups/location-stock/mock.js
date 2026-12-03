/* Mock: the location list shows how much of the chosen item(s) each location holds.
   Runs on a saved copy of the real Stock OUT / Transfer / Adjust page with the demo data.
   ?today on the URL shows today's plain dropdown for comparison. Nothing is ever saved. */
(function () {
  const mode = document.body.dataset.mock; // out | trf | adj
  const today = new URLSearchParams(location.search).has("today");
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---- banner: what this is, switch screens, compare with today ---------------------------------
  const pages = [["out.html", "Stock OUT"], ["transfer.html", "Transfer"], ["adjust.html", "Adjust"]];
  const here = location.pathname.split("/").pop();
  const bar = document.createElement("div");
  bar.className = "mock-bar";
  bar.innerHTML = `<b>Mock</b><span>Location list shows the stock of the items you pick. Nothing is saved.</span>
    <nav>${pages.map(([f, l]) => `<a href="${f}${today ? "?today" : ""}" class="${f === here ? "on" : ""}">${l}</a>`).join("")}</nav>
    <a class="cmp" href="${here}${today ? "" : "?today"}">${today ? "Show the proposal" : "Compare with today"}</a>`;
  document.body.prepend(bar);

  // Never post: this is a static copy.
  document.addEventListener("submit", e => {
    e.preventDefault(); e.stopImmediatePropagation();
    note("Mock only: nothing was saved.");
  }, true);
  function note(text) {
    let n = document.querySelector(".mock-note");
    if (!n) { n = document.createElement("div"); n.className = "mock-note"; document.body.append(n); }
    n.textContent = text; n.classList.add("show"); setTimeout(() => n.classList.remove("show"), 2500);
  }
  if (today) return;

  // ---- the proposal --------------------------------------------------------------------------------
  const items = new Map(JSON.parse($("items-data").textContent).map(i => [String(i.id), i]));
  const bal = JSON.parse($("balances-data").textContent);
  const sel = $("id_location");
  const hint = sel.closest(".fld").querySelector(".hint");
  const chosen = () => [...new Set([...document.querySelectorAll('select[name="line_item"]')].map(s => s.value).filter(Boolean))];
  const qty = (item, loc) => bal[`${item}-${loc}`] || 0;

  function info(loc) {
    const ids = chosen();
    if (!ids.length || !loc) return null;
    const per = ids.map(id => ({ code: items.get(id).code, unit: items.get(id).unit, n: qty(id, loc) }));
    return { per, have: per.filter(p => p.n > 0).length, total: per.length };
  }
  const blocked = loc => { const i = info(loc); return mode !== "adj" && !!i && i.have === 0; };

  function right(i) {
    if (!i) return "";
    if (i.total === 1) {
      const p = i.per[0];
      if (mode === "adj") return `<span class="ls-n">${p.n} ${esc(p.unit)}</span><span class="ls-cap">on the system</span>`;
      return p.n ? `<span class="ls-n">${p.n} ${esc(p.unit)}</span>` : `<span class="ls-n zero">0 ${esc(p.unit)}</span><span class="ls-cap">none here</span>`;
    }
    const head = i.have === i.total ? `has all ${i.total}` : i.have ? `${i.have} of ${i.total} items` : "none of them";
    return `<span class="ls-n${i.have ? "" : " zero"}">${head}</span>`;
  }
  function sub(i) {
    if (!i || i.total === 1) return "";
    return `<span class="ls-sub">${i.per.map(p => `<span class="${p.n ? "" : "zero"}">${esc(p.code)} <b>${p.n}</b></span>`).join(" · ")}</span>`;
  }
  const render = {
    option: d => { const i = info(d.value); return `<div class="ls-opt"><div><span>${esc(d.text)}</span>${sub(i)}</div><div class="ls-r">${right(i)}</div></div>`; },
    item: d => { const i = info(d.value); return `<div class="ls-item">${esc(d.text)}${i ? `<span class="ls-tag">${right(i)}</span>` : ""}</div>`; },
  };
  const ts = new TomSelect(sel, { create: false, maxOptions: null, allowEmptyOption: false, render, placeholder: "Choose…" });

  let last = null; // only redraw when the chosen items or the location change (redrawing fires events too)
  function refresh() {
    const sig = chosen().join(",") + "|" + sel.value;
    if (sig === last) return;
    last = sig;
    Object.keys(ts.options).forEach(v => ts.updateOption(v, { ...ts.options[v], disabled: blocked(v) }));
    ts.clearCache(); ts.refreshItems(); if (ts.isOpen) ts.refreshOptions(false);
    const ids = chosen(), loc = sel.value;
    const what = ids.length === 1 ? items.get(ids[0]).code : `the ${ids.length} items below`;
    if (!ids.length) hint.innerHTML = "Required. Pick the item below to see how much each location has.";
    else if (loc && blocked(loc)) hint.innerHTML = `<span class="text-danger">${esc(ts.options[loc].text)} has none of ${esc(what)}. Choose another location.</span>`;
    else hint.innerHTML = `Required. Numbers are for ${esc(what)}.${mode === "adj" ? " Every location stays open: you may find stock the system doesn't know about." : " Greyed locations have none."}`;
  }
  document.addEventListener("change", e => { if (e.target.name === "line_item") refresh(); });
  const lines = document.querySelector('select[name="line_item"]').closest("tbody");
  new MutationObserver(() => setTimeout(refresh)).observe(lines, { childList: true }); // a line added or removed
  sel.addEventListener("change", refresh);
  refresh();
})();
