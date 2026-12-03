/* Item lines for the Stock IN / OUT / Transfer / Adjust forms (mirrors mockups/stock/forms.js).
   Data comes from json_script blocks on the page; each line posts line_item / line_qty / line_batch / line_pkd. */
(function () {
  const $ = id => document.getElementById(id);
  const data = id => JSON.parse($(id).textContent);
  const form = $("entry-form");
  if (!form) return;
  const mode = form.dataset.mode, body = $("lines");
  const items = new Map(data("items-data").map(i => [String(i.id), i]));
  const balances = data("balances-data"), parties = data("parties-data");
  const BS = window.bootstrap || (window.tabler && window.tabler.bootstrap);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Same rules as apps/inventory/normalise.normalise_code and search_key.
  const norm = s => String(s || "").toUpperCase().replace(/[`'"]/g, "").replace(/\s+/g, " ").replace(/^[ .,;:]+|[ .,;:]+$/g, "");
  const lookKey = s => norm(s).replace(/O/g, "0").replace(/I/g, "1")
    .replace(/(^|[^A-Z0-9])0+([0-9]+)(?=[^A-Z0-9]|$)/g, "$1$2").replace(/[^A-Z0-9]/g, "");
  const locSelect = $("id_location");
  const qtyAt = (id, loc) => balances[`${id}-${loc}`] || 0;
  const have = id => qtyAt(id, locSelect.value);
  const locName = () => locSelect.value ? locSelect.options[locSelect.selectedIndex].text : "";
  // OUT and Transfer take stock from a location: the item search, the Available column, a location tip and an
  // "All" button show what is in stock where (display only; the server checks every quantity again).
  const issuing = mode === "out" || mode === "trf";
  const locs = [...locSelect.options].filter(o => o.value).map(o => ({ id: o.value, name: o.text }));
  const spread = id => locs.map(l => ({ ...l, n: qtyAt(id, l.id) })).filter(l => l.n > 0).sort((a, b) => b.n - a.n);
  const total = id => spread(id).reduce((t, l) => t + l.n, 0);
  const whereText = (id, max) => {
    const all = spread(id), shown = all.slice(0, max).map(l => `<span>${esc(l.name)} ${l.n}</span>`);
    return shown.join(" · ") + (all.length > max ? ` · +${all.length - max} more` : "");
  };
  const option = i => ({ ...i, value: String(i.id), hay: norm([i.code, ...i.aliases, i.desc, i.cat, i.type, i.company].join(" ")) });
  const rows = [];

  function picker(select, row) {
    return new TomSelect(select, {
      options: [...items.values()].map(i => ({ ...option(i), disabled: issuing && !total(i.id) })), valueField: "value", labelField: "code", maxOptions: 60,
      closeAfterSelect: true, openOnFocus: false, placeholder: "Type code, old spelling or description…",
      score(search) { // text anywhere, or a look-alike code (O/0, I/1, hyphens, leading zeros)
        const t = norm(search), k = lookKey(search);
        return it => !t ? 1 : it.hay.includes(t) ? 2 : (k.length > 2 && it.keys.includes(k)) ? 1.5 : 0;
      },
      create: mode === "in" ? (input, done) => openNewItem(norm(input), done) : false,
      render: {
        option: d => `<div><span class="opt-code">${esc(d.code)}</span><span class="opt-meta">${esc(d.type)} · ${esc(d.desc)}${d.cat && d.cat !== d.code ? ` · for ${esc(d.cat)}` : ""} · ${esc(d.company)}</span>${issuing ? stockLine(d) : ""}</div>`,
        item: d => `<div>${esc(d.code)}</div>`,
        option_create: d => `<div class="create">＋ Create new item <b>${esc(norm(d.input))}</b>…</div>`,
        no_results: () => `<div class="no-results">No matching item${mode === "in" ? " (type the full code to create it)" : ""}.</div>`,
      },
      onChange: () => refresh(row),
    });
  }

  function stockLine(d) {
    const t = total(d.value);
    return t ? `<span class="opt-stock"><b>${t} ${esc(d.unit)}</b> in stock · ${whereText(d.value, 3)}</span>`
             : `<span class="opt-stock none">None in stock anywhere</span>`;
  }

  function qtyCell(label, min) {
    return `<td data-label="${label}" style="min-width:9rem"><div class="input-group"><input type="number" name="line_qty" class="form-control qty" min="${min}" max="1000000" step="1"
      inputmode="numeric" placeholder="0" aria-label="${label}"><span class="input-group-text u">—</span></div>${issuing ? `<button type="button" class="qty-all" hidden></button>` : ""}<div class="invalid-feedback d-block err"></div></td>`;
  }

  function addRow(init = {}, focus = false) {
    const tr = document.createElement("tr"), row = { tr };
    const hidden = (mode === "in" ? "" : `<input type="hidden" name="line_batch" value=""><input type="hidden" name="line_pkd" value="">`)
      + (mode === "adj" ? `<input type="hidden" name="line_expected" class="expected" value="">` : "");
    tr.innerHTML = `<td class="c-n text-secondary"></td><td class="c-item"><select name="line_item" class="form-select" aria-label="Item"><option value=""></option></select>${hidden}<small class="form-hint line-meta"></small></td>` + {
      in: qtyCell("Quantity", 1) + `<td data-label="Batch code"><input name="line_batch" class="form-control" maxlength="40" placeholder="e.g. B2405" aria-label="Batch code"></td>
          <td data-label="PKD (packed)"><input name="line_pkd" class="form-control" type="month" aria-label="PKD (packed)"></td>`,
      out: `<td data-label="Available" class="avail"></td>` + qtyCell("Quantity", 1),
      trf: `<td data-label="Available" class="avail"></td>` + qtyCell("Quantity", 1),
      adj: `<td data-label="System qty" class="avail"></td>` + qtyCell("Counted qty", 0) + `<td data-label="Difference" class="avail diff"></td>`,
    }[mode] + `<td class="c-rm"><button type="button" class="btn btn-icon btn-ghost-danger remove" title="Remove line" aria-label="Remove line"><i class="ti ti-trash"></i></button></td>`;
    body.appendChild(tr);
    row.ts = picker(tr.querySelector("select"), row);
    row.qty = tr.querySelector(".qty");
    row.qty.addEventListener("input", () => refresh(row));
    row.all = tr.querySelector(".qty-all");
    if (row.all) row.all.onclick = () => { row.qty.value = row.all.dataset.n; refresh(row); row.qty.focus(); };
    tr.querySelector(".remove").onclick = () => removeRow(row);
    rows.push(row);
    if (init.item && items.has(String(init.item))) row.ts.setValue(String(init.item), true);
    row.qty.value = init.qty || "";
    if (mode === "in") { tr.querySelector("[name=line_batch]").value = init.batch || ""; tr.querySelector("[name=line_pkd]").value = init.pkd || ""; }
    number(); refresh(row);
    if (focus) setTimeout(() => row.ts.focus(), 0);
  }

  function removeRow(row) {
    if (rows.length === 1) { row.ts.clear(); row.tr.querySelectorAll("input:not([type=hidden])").forEach(i => i.value = ""); refresh(row); return; }
    row.ts.destroy(); row.tr.remove(); rows.splice(rows.indexOf(row), 1); number(); summary();
  }

  const number = () => rows.forEach((r, n) => r.tr.querySelector(".c-n").textContent = n + 1);

  function refresh(row) {
    const it = items.get(row.ts.getValue()), unit = it ? it.unit : "—";
    row.tr.querySelectorAll(".u").forEach(s => s.textContent = unit);
    row.tr.querySelector(".line-meta").textContent = it ? `${it.type} · ${it.desc}${it.cat && it.cat !== it.code ? ` · for ${it.cat}` : ""}` : "";
    const err = row.tr.querySelector(".err");
    err.textContent = ""; row.qty.classList.remove("is-invalid");
    const avail = row.tr.querySelector(".avail:not(.diff)");
    const n = it ? have(it.id) : 0;
    if (row.all) { // "All 36": fill in everything the chosen location has
      row.all.hidden = !(it && locSelect.value && n > 0);
      row.all.dataset.n = n; row.all.textContent = `All ${n}`;
    }
    if (avail) {
      if (!it) {
        avail.textContent = "";
        const diff = row.tr.querySelector(".diff");
        if (diff) diff.textContent = "";
        const expected = row.tr.querySelector(".expected");
        if (expected) expected.value = "";
      } else {
        if (mode === "adj") row.tr.querySelector(".expected").value = locSelect.value ? n : ""; // the server refuses the count if this changed
        if (!locSelect.value) { // nothing to compare against yet; the quantity is checked once a location is chosen
          const t = issuing ? total(it.id) : 0;
          avail.innerHTML = !issuing ? `<span class="text-secondary small">Choose the location below</span>`
            : t ? `<b>${t}</b> ${esc(unit)} <span class="av-where">${whereText(it.id, 2)}</span>`
            : `<b class="text-secondary">0</b> ${esc(unit)} <span class="av-where">none in stock</span>`;
          const diff = row.tr.querySelector(".diff");
          if (diff) diff.textContent = "";
          return summary();
        }
        avail.innerHTML = `<b>${n}</b> ${esc(unit)} <span class="text-secondary d-block small">at ${esc(locName())}</span>`;
        if (mode === "adj") {
          const counted = row.qty.value === "" ? null : Number(row.qty.value), d = counted === null ? null : counted - n;
          row.tr.querySelector(".diff").innerHTML = d === null ? "" :
            `<span class="badge ${d < 0 ? "bg-red-lt" : d > 0 ? "bg-green-lt" : "bg-secondary-lt"}">${d > 0 ? "+" : ""}${d} ${esc(unit)}</span>`;
        } else if (Number(row.qty.value) > n) {
          err.textContent = `Only ${n} ${unit} available`; row.qty.classList.add("is-invalid");
        }
      }
    }
    summary();
  }

  function summary() {
    const totals = {}, chosen = rows.filter(r => r.ts.getValue());
    if (mode !== "adj") for (const r of chosen) { const it = items.get(r.ts.getValue()), v = Number(r.qty.value); if (it && v > 0) totals[it.unit] = (totals[it.unit] || 0) + v; }
    const parts = Object.entries(totals).map(([u, q]) => `${q} ${u}`);
    if (locList) locList.refresh();
    $("lines-summary").textContent = chosen.length ? `${chosen.length} item${chosen.length > 1 ? "s" : ""}${parts.length ? " · " + parts.join(" · ") : ""}` : "";
    fillSummary(chosen.length, parts);
  }

  // The Summary card beside the form (display only): item count, quantity, who, where and the date, so the person
  // saving can see what they are about to save. Nothing here is posted or validated.
  function fillSummary(count, parts) {
    const put = (id, text) => { const el = $(id); if (!el) return; el.textContent = text || el.dataset.need || ""; el.classList.toggle("need", !text && !!el.dataset.need); };
    const val = id => { const el = $(id); return el ? el.value.trim() : ""; };
    const pick = id => { const el = $(id); return el && el.value ? el.options[el.selectedIndex].text.trim() : ""; };
    put("sum-items", String(count));
    put("sum-qty", parts.join(" · ") || "0");
    put("sum-where", pick("id_location"));
    const sub = form.querySelector("input[name=subtype]:checked"), kind = sub ? sub.value : "";
    let who = "";
    if (mode === "in") who = kind === "SUPPLIER" ? pick("id_company") : kind === "RETURN" ? val("id_party") : "Opening stock";
    else if (mode === "out") who = val("id_party");
    else if (mode === "trf") who = pick("id_to_location");
    else who = pick("id_reason");
    const whoEl = $("sum-who");
    if (whoEl && mode === "in") whoEl.dataset.need = kind === "RETURN" ? "Enter the site / customer" : "Choose a supplier";
    put("sum-who", who);
    const d = val("id_entry_date");
    put("sum-date", d ? d.split("-").reverse().join("-") : "");
    // a required "Choose…" field is marked until something is chosen (display only; the server still checks)
    ["id_company", "id_location", "id_to_location"].forEach(id => {
      const el = $(id), box = el && el.closest(".fld");
      if (box) box.classList.toggle("need", !el.value && !box.hidden);
    });
  }

  // Subtype radios: show the matching "who" field and fill name suggestions.
  function subtypeChanged() {
    const picked = form.querySelector("input[name=subtype]:checked");
    if (!picked) return;
    form.querySelectorAll("[data-show]").forEach(el => el.hidden = el.dataset.show !== picked.value);
    const label = $("party-label");
    if (label) label.textContent = { SITE: "Site / customer", TECH: "Technician", OTHER: "Name" }[picked.value];
    $("parties").innerHTML = (parties[picked.value] || []).map(p => `<option value="${esc(p)}">`).join("");
  }
  form.querySelectorAll("input[name=subtype]").forEach(r => r.addEventListener("change", subtypeChanged));
  subtypeChanged();

  // OUT / Transfer / Adjust: the location list shows how much of the chosen item(s) each location holds,
  // most stock first. OUT and Transfer grey out a location that has none (Adjust keeps every
  // location open: a count may find stock the system doesn't know about). Display only; the server checks.
  const locList = mode === "in" ? null : (() => {
    const hint = locSelect.closest(".fld").querySelector(".hint");
    const tip = document.createElement("div"); // OUT / Transfer: which location has the items, one click to use it
    tip.className = "loc-tip"; tip.hidden = true; tip.setAttribute("aria-live", "polite");
    if (issuing) locSelect.closest(".fld").append(tip);
    const chosenIds = () => [...new Set(rows.map(r => r.ts.getValue()).filter(v => items.has(v)))];
    function info(loc) {
      const ids = chosenIds();
      if (!ids.length || !loc) return null;
      const per = ids.map(id => ({ code: items.get(id).code, unit: items.get(id).unit, n: qtyAt(id, loc) }));
      return { per, have: per.filter(p => p.n > 0).length, total: per.length };
    }
    const blocked = loc => { const i = info(loc); return mode !== "adj" && !!i && i.have === 0; };
    // Sort keys: locations holding every chosen item first, then those holding more of them, then the most stock.
    const rank = loc => { const i = info(loc); return !i ? 0 : i.have === i.total ? 2 : i.have ? 1 : 0; };
    const held = loc => { const i = info(loc); return i ? i.have : 0; };
    const sumAt = loc => { const i = info(loc); return i ? i.per.reduce((t, p) => t + p.n, 0) : 0; };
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
    const ts = new TomSelect(locSelect, {
      create: false, maxOptions: null, allowEmptyOption: false, placeholder: "Choose…",
      sortField: [{ field: "rank", direction: "desc" }, { field: "held", direction: "desc" }, { field: "total", direction: "desc" }, { field: "$order" }],
      render: {
        option: d => { const i = info(d.value); return `<div class="ls-opt"><div><span>${esc(d.text)}</span>${sub(i)}</div><div class="ls-r">${right(i)}</div></div>`; },
        item: d => { const i = info(d.value); return `<div class="ls-item">${esc(d.text)}${i ? `<span class="ls-tag">${right(i)}</span>` : ""}</div>`; },
        no_results: () => `<div class="no-results">No matching location.</div>`,
      },
    });
    let last = null; // redraw only when the chosen items or the location change
    function refresh() {
      const ids = chosenIds(), loc = locSelect.value, sig = ids.join(",") + "|" + loc;
      if (sig === last) return;
      last = sig;
      Object.keys(ts.options).forEach(v => ts.updateOption(v, { ...ts.options[v], rank: rank(v), held: held(v), total: sumAt(v), disabled: blocked(v) }));
      ts.clearCache(); ts.refreshItems(); if (ts.isOpen) ts.refreshOptions(false);
      const what = ids.length === 1 ? items.get(ids[0]).code : `the ${ids.length} items above`;
      if (!ids.length) hint.textContent = "Required. Pick the item above to see how much each location has.";
      else if (loc && blocked(loc)) hint.innerHTML = `<span class="text-danger">${esc(locName())} has none of ${esc(what)}. Choose another location.</span>`;
      else hint.textContent = `Required. Numbers are for ${what}.${mode === "adj" ? " Every location stays open: a count may find stock the system doesn't know about." : " Greyed locations have none."}`;
      if (issuing) showTip(ids, loc);
    }
    // Nothing is chosen for the user (no preselected location): the tip only offers one, with a button.
    function showTip(ids, loc) {
      tip.hidden = !!loc || !ids.length;
      if (tip.hidden) return;
      const ranked = locs.map(l => ({ ...l, held: held(l.id), sum: sumAt(l.id) })).filter(l => l.held)
        .sort((a, b) => b.held - a.held || b.sum - a.sum);
      const full = ranked.filter(l => l.held === ids.length), one = ids.length === 1 ? items.get(ids[0]) : null;
      let text, offer = null;
      if (full.length) {
        offer = full[0];
        const name = `<b>${esc(offer.name)}</b>`;
        text = one ? (full.length === 1 ? `Only ${name} has ${esc(one.code)} (${offer.sum} ${esc(one.unit)}).` : `${name} has the most ${esc(one.code)} (${offer.sum} ${esc(one.unit)}).`)
          : full.length === 1 ? `Only ${name} has all ${ids.length} items.` : `${full.length} locations have all ${ids.length} items; ${name} has the most.`;
      } else if (ranked.length) {
        offer = ranked[0];
        text = `No single location has all ${ids.length} items. <b>${esc(offer.name)}</b> has ${offer.held} of them; ${mode === "trf" ? "move the rest in another transfer" : "issue the rest in another Stock OUT"}.`;
      } else {
        text = ids.length === 1 ? "This item is not in stock anywhere." : "None of these items is in stock anywhere.";
      }
      tip.innerHTML = `<i class="ti ti-bulb" aria-hidden="true"></i><span>${text}</span>`
        + (offer ? `<button type="button" data-loc="${esc(offer.id)}">Use ${esc(offer.name)}</button>` : "");
      const use = tip.querySelector("button");
      if (use) use.onclick = () => ts.setValue(use.dataset.loc);
    }
    return { refresh };
  })();
  locSelect.addEventListener("change", () => rows.forEach(refresh));
  $("add-line").onclick = () => addRow({}, true);
  const initial = data("initial-lines");
  (initial.length ? initial : [{}]).forEach(l => addRow(l));

  // A server error stays until the user changes something.
  form.addEventListener("input", () => { $("form-error").innerHTML = ""; });
  // Keep the Summary card in step with the header fields (supplier, location, date, who it goes to).
  const refreshSummary = () => summary();
  form.addEventListener("input", refreshSummary);
  form.addEventListener("change", refreshSummary);
  form.querySelectorAll("select").forEach(sel => { if (sel.tomselect) sel.tomselect.on("change", refreshSummary); });

  // Client-side check before posting; the server checks everything again.
  form.addEventListener("submit", e => {
    const bad = rows.find(r => r.qty.classList.contains("is-invalid"));
    if (bad) {
      e.preventDefault();
      $("form-error").innerHTML = `<div class="alert alert-danger" role="alert"><div class="d-flex gap-2"><i class="ti ti-alert-circle"></i><div>Fix the highlighted quantities first.</div></div></div>`;
      bad.qty.focus();
      return;
    }
    const save = form.querySelector("button[type=submit]");
    save.disabled = true; save.classList.add("btn-loading"); // one click, one entry
  });
  window.addEventListener("pageshow", e => { // coming Back to a cached page: allow saving again
    if (!e.persisted) return;
    const save = form.querySelector("button[type=submit]");
    save.disabled = false; save.classList.remove("btn-loading");
  });

  // A server error is shown under the form: bring it into view and move focus to it.
  const serverError = $("form-error");
  if (serverError.textContent.trim()) { serverError.scrollIntoView({ block: "center" }); serverError.focus({ preventScroll: true }); }

  // Quick "create item" (Stock IN only).
  const niForm = $("new-item-form");
  if (!niForm) return;
  const modalEl = $("new-item-modal");
  // No dropdownParent: Tom Select only positions a dropdown itself when it is moved to <body>. Left inside its
  // .ts-wrapper (within .modal-content) it opens right under its control, stacks above the modal and keeps focus.
  window.initItemFields(niForm);
  const selects = [...niForm.querySelectorAll("select")].filter(s => s.tomselect);
  const defaults = new Map(selects.map(s => [s, s.tomselect.getValue()]));
  let pending = null;

  function openNewItem(code, done) {
    pending = done;
    niForm.reset();
    selects.forEach(s => s.tomselect.setValue(defaults.get(s), true));
    niForm.querySelectorAll(".is-invalid").forEach(el => el.classList.remove("is-invalid"));
    $("id_qi-code").value = code;
    $("ni-err").textContent = "";
    niForm.checkCodeHint();
    BS.Modal.getOrCreateInstance(modalEl).show();
  }
  modalEl.addEventListener("shown.bs.modal", () => $("id_qi-code").focus());
  modalEl.addEventListener("hidden.bs.modal", () => { if (pending) { pending(false); pending = null; } });

  niForm.addEventListener("submit", async e => {
    e.preventDefault();
    const button = niForm.querySelector("[type=submit]");
    button.disabled = true;
    try {
      const r = await fetch(niForm.dataset.url, { method: "POST", body: new FormData(niForm), headers: { Accept: "application/json" } });
      const res = await r.json();
      if (!res.ok) { $("ni-err").textContent = res.error; return; }
      items.set(String(res.item.id), res.item);
      rows.forEach(row => row.ts.addOption(option(res.item)));
      const done = pending; pending = null;
      BS.Modal.getInstance(modalEl).hide();
      if (done) done(option(res.item));
    } catch (err) {
      $("ni-err").textContent = "Could not save the item. Check the connection and try again.";
    } finally {
      button.disabled = false;
    }
  });
})();
