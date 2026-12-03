/* Mock: four Stock OUT helpers on a saved copy of the real page (demo data). Nothing is ever saved.
   1. the item search shows each item's stock and where it is; items with none anywhere are greyed
   2. before a location is chosen, Available shows the total and where it is
   3. a tip offers the location that has the chosen items, one click to use it (nothing is preselected)
   4. an "All" button beside each quantity fills in what the chosen location has
   ?today on the URL shows the page as it is now, for comparison. */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = new URLSearchParams(location.search).has("today");

  const bar = document.createElement("div");
  bar.className = "mock-bar";
  bar.innerHTML = `<b>Mock</b><span>${today ? "Stock OUT as it is today." : "Stock OUT with stock in the item search, a useful Available column, a location tip and an All button. Nothing is saved."}</span>
    <a href="out.html${today ? "" : "?today"}">${today ? "Show the proposal" : "Compare with today"}</a>`;
  document.body.prepend(bar);
  document.addEventListener("submit", e => { e.preventDefault(); e.stopImmediatePropagation(); note("Mock only: nothing was saved."); }, true);
  function note(text) {
    let n = document.querySelector(".mock-note");
    if (!n) { n = document.createElement("div"); n.className = "mock-note"; document.body.append(n); }
    n.textContent = text; n.classList.add("show"); setTimeout(() => n.classList.remove("show"), 2500);
  }
  if (today) return;

  const items = new Map(JSON.parse($("items-data").textContent).map(i => [String(i.id), i]));
  const bal = JSON.parse($("balances-data").textContent);
  const locSel = $("id_location");
  const locs = [...locSel.options].filter(o => o.value).map(o => ({ id: o.value, name: o.text }));
  const qtyAt = (item, loc) => bal[`${item}-${loc}`] || 0;
  // where an item is, most first
  const spread = id => locs.map(l => ({ ...l, n: qtyAt(id, l.id) })).filter(l => l.n > 0).sort((a, b) => b.n - a.n);
  const total = id => spread(id).reduce((t, l) => t + l.n, 0);
  const whereText = (id, max = 3) => {
    const s = spread(id), shown = s.slice(0, max).map(l => `<span>${esc(l.name)} ${l.n}</span>`);
    return shown.join(" · ") + (s.length > max ? ` · +${s.length - max} more` : "");
  };

  // ---- 1. stock in the item search -------------------------------------------------------------------
  function patchPicker(select) {
    const ts = select.tomselect;
    if (!ts || ts._mockPatched) return;
    ts._mockPatched = true;
    ts.settings.render.option = d => {
      const t = total(d.value);
      const stock = t
        ? `<span class="opt-stock"><b>${t} ${esc(d.unit)}</b> in stock · ${whereText(d.value)}</span>`
        : `<span class="opt-stock none">None in stock anywhere</span>`;
      return `<div><span class="opt-code">${esc(d.code)}</span><span class="opt-meta">${esc(d.type)} · ${esc(d.desc)}${d.cat && d.cat !== d.code ? ` · for ${esc(d.cat)}` : ""} · ${esc(d.company)}</span>${stock}</div>`;
    };
    Object.keys(ts.options).forEach(v => { if (!total(v)) ts.updateOption(v, { ...ts.options[v], disabled: true }); });
    ts.clearCache();
    ts.on("change", later);
  }
  const lines = $("lines");
  const patchAll = () => lines.querySelectorAll('select[name="line_item"]').forEach(patchPicker);
  new MutationObserver(() => { patchAll(); later(); }).observe(lines, { childList: true });
  patchAll();

  // ---- 2, 3 and 4 are redrawn after the page's own script has updated a line ------------------------------
  let queued = false;
  function later() { if (!queued) { queued = true; setTimeout(() => { queued = false; paint(); }); } }
  document.addEventListener("change", later);
  document.addEventListener("input", e => { if (!e.target.classList.contains("qty")) later(); });
  locSel.addEventListener("change", later);

  const fld = locSel.closest(".fld");
  const tip = document.createElement("div");
  tip.className = "loc-tip"; tip.hidden = true;
  fld.append(tip);

  function paint() {
    const loc = locSel.value;
    const rows = [...lines.querySelectorAll("tr")];
    const chosen = [...new Set(rows.map(tr => tr.querySelector('select[name="line_item"]').value).filter(v => items.has(v)))];
    for (const tr of rows) {
      const id = tr.querySelector('select[name="line_item"]').value, it = items.get(id);
      const avail = tr.querySelector(".avail"), qty = tr.querySelector(".qty"), cell = qty.closest("td");
      let all = cell.querySelector(".qty-all");
      // 2. before a location is chosen: the total and where it is
      if (it && !loc) {
        const t = total(id);
        avail.innerHTML = t ? `<span class="av-total">${t} ${esc(it.unit)}</span><span class="av-where">${whereText(id, 2)}</span>`
                            : `<span class="av-total text-secondary">0 ${esc(it.unit)}</span><span class="av-where">none in stock</span>`;
      }
      // 4. "All" fills in what the chosen location has
      const n = it && loc ? qtyAt(id, loc) : 0;
      if (n > 0) {
        if (!all) {
          all = document.createElement("button");
          all.type = "button"; all.className = "qty-all";
          all.onclick = () => { qty.value = all.dataset.n; qty.dispatchEvent(new Event("input", { bubbles: true })); };
          cell.querySelector(".input-group").after(all);
        }
        all.dataset.n = n; all.textContent = `All ${n}`;
      } else if (all) all.remove();
    }
    // 3. the tip: which location has the chosen items (one click to use it; nothing is chosen for you)
    if (loc || !chosen.length) { tip.hidden = true; return; }
    const ranked = locs.map(l => {
      const per = chosen.map(id => qtyAt(id, l.id));
      return { ...l, have: per.filter(q => q > 0).length, sum: per.reduce((a, b) => a + b, 0) };
    }).filter(l => l.have).sort((a, b) => b.have - a.have || b.sum - a.sum);
    const full = ranked.filter(l => l.have === chosen.length);
    const one = chosen.length === 1 ? items.get(chosen[0]) : null;
    let text, offer = [];
    if (one && full.length) {
      text = full.length === 1 ? `Only <b>${esc(full[0].name)}</b> has ${esc(one.code)} (${full[0].sum} ${esc(one.unit)}).`
                               : `<b>${esc(full[0].name)}</b> has the most ${esc(one.code)} (${full[0].sum} ${esc(one.unit)}).`;
      offer = full.slice(0, 1);
    } else if (full.length) {
      text = full.length === 1 ? `Only <b>${esc(full[0].name)}</b> has all ${chosen.length} items.`
                               : `${full.length} locations have all ${chosen.length} items; <b>${esc(full[0].name)}</b> has the most.`;
      offer = full.slice(0, 1);
    } else if (ranked.length) {
      text = `No single location has all ${chosen.length} items. <b>${esc(ranked[0].name)}</b> has ${ranked[0].have} of them; issue the rest in another Stock OUT.`;
      offer = ranked.slice(0, 1);
    } else {
      text = "None of these items is in stock anywhere.";
    }
    tip.innerHTML = `<i class="ti ti-bulb" aria-hidden="true"></i><span>${text}</span>` +
      offer.map(l => `<button type="button" data-loc="${l.id}">Use ${esc(l.name)}</button>`).join("");
    tip.querySelectorAll("button").forEach(b => b.onclick = () => locSel.tomselect.setValue(b.dataset.loc));
    tip.hidden = false;
  }
  paint();
})();
