/* Views: weekly meal plan, recipe details and the grocery list (Grocery mode). Logic lives in js/planner.js. */
(function () {
  const WT = globalThis.WT;
  const I = WT.icon, esc = WT.esc, H = WT.h, A = WT.A, P = WT.planner;
  const ui = () => WT.ui.meals;
  const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
  const cal10 = (v) => (v < 100 ? Math.round(v / 5) * 5 : Math.round(v / 10) * 10);
  const short = (list, n) => (list.length <= n ? list.join(', ') : `${list.slice(0, n).join(', ')} +${list.length - n} more`);
  const lcName = (s) => (/^(Dijon|Worcestershire|Italian|Cajun|Greek|Parmesan)/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
  const TIMES = [[0, 'Any'], [30, '30'], [45, '45'], [60, '60 min']];
  const MODE_HELP = {
    none: 'A fresh dinner every night, cooked for everyone.',
    lunch: 'Dishes that keep are cooked as a double batch — tomorrow’s lunch is tonight’s leftovers.',
    dinner: 'Cook a double batch every other night and eat it again the next evening.',
  };

  /* ═════════════════════ PAGE ═════════════════════ */
  WT.planPage = function () {
    const plan = P.current();
    if (!plan) return setupHtml();
    const u = ui();
    const pv = u.pv || 'week';
    const L = P.shoppingList(plan);
    const sum = P.summary(plan);
    const s = plan.settings;
    const left = L.toBuy - L.checked;
    return `<section class="panel plan-sum mt24">
        <div class="row between" style="gap:12px;align-items:flex-start">
          <div><div class="strong">${plural(s.days, 'day')} · ${plural(s.people, 'person', 'people')}</div><div class="footnote t3">${esc(P.MODES[s.leftovers])} · from ${esc(new Date(P.schedule(plan)[0].date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</div></div>
          <button class="btn btn-plain btn-sm" data-act="plSettings">${I('sliders', 14)}Edit</button>
        </div>
        <div class="nutri sm mt12" aria-label="Plan summary">
          <div><div class="v">${sum.cooks}</div><div class="k">recipes</div></div>
          <div><div class="v">${sum.meals}</div><div class="k">meals</div></div>
          <div><div class="v">${sum.avg.p}<small>g</small></div><div class="k">protein / serving</div></div>
          <div><div class="v">${L.toBuy}</div><div class="k">to buy</div></div>
        </div>
        <p class="footnote t3 mt8">${sum.shared ? `${plural(sum.shared, 'ingredient')} on the list ${sum.shared === 1 ? 'is' : 'are'} used by more than one recipe. ` : ''}Average ≈${sum.avg.cal} cal per serving (estimate).</p>
      </section>
      <div class="mt16">${H.seg([['week', 'Meals'], ['list', `Grocery list${left ? ' · ' + left : ''}`]], pv, 'plView', '', 'full')}</div>
      ${pv === 'list' ? listHtml(plan, L) : weekHtml(plan)}`;
  };

  /* ───────── Setup ───────── */
  const draft = () => (ui().setup = ui().setup || P.DEFAULTS());
  function settingsForm(d) {
    return `<div class="pl-stack" style="gap:16px">
        <div class="row between"><span class="strong">Days</span>${H.stepper(d.days, 'plSet', 'days', 1, 7)}</div>
        <div class="row between"><span class="strong">People</span>${H.stepper(d.people, 'plSet', 'people', 1, 8)}</div>
        <div><span class="label" style="display:block;margin-bottom:8px">Leftovers</span>${H.seg(Object.entries(P.MODES).map(([k, v]) => [k, v.replace('Leftovers for lunch', 'For lunch').replace('Cook every other night', 'Every other night').replace('Cook every night', 'None')]), d.leftovers, 'plMode', '', 'full')}
          <p class="footnote t3 mt8">${esc(MODE_HELP[d.leftovers])}</p></div>
        <div class="row between wrap" style="gap:10px"><span class="strong">Cooking time</span>${H.seg(TIMES, d.maxTime, 'plTime')}</div>
        <label class="row between" style="gap:10px"><span class="strong">Starting</span><input class="input" type="date" style="max-width:180px" data-in="plStart" value="${esc(d.start)}" aria-label="First day of the plan"></label>
      </div>`;
  }
  function setupHtml() {
    const d = draft();
    return `<section class="section">
        <div class="panel plan-setup mt8">
          <h2 class="headline">Plan your week</h2>
          <p class="footnote t2 mt4" style="line-height:1.5">Forge picks real recipes that share ingredients — one pack of chicken thighs, one bag of potatoes, one bunch of herbs used across several meals — without repeating the same dish, then builds one consolidated grocery list.</p>
          <div class="mt16">${settingsForm(d)}</div>
          <button class="btn btn-primary btn-lg btn-block mt24" data-act="plCreate">${I('sparkles', 18)}Plan my meals</button>
        </div>
        <p class="footnote t3 mt12">${WT.PLAN_RECIPES.length} recipes, written for ordinary kitchens: air fryer and one-pan dishes where they suit, no flour or cornstarch. Your dietary needs and avoid list (Preferences, below) apply.</p>
      </section>`;
  }

  /* ───────── Week ───────── */
  function weekHtml(plan) {
    const days = P.schedule(plan);
    const card = (slot, label, dayLabel) => {
      const r = slot.recipe;
      if (!r) return '';
      if (slot.leftover)
        return `<button class="plan-left" data-act="plOpen" data-i="${slot.i}"><span class="over">${label}</span><span class="grow">Leftover ${esc(lcName(r.name))}</span><span class="chev">${I('chevR', 15)}</span></button>`;
      const n = P.nutrition(r);
      const sh = P.sharedWith(slot.i);
      const locked = slot.meal.locked;
      const extra = slot.servings > plan.settings.people ? ` · makes ${slot.servings} servings` : ` · ${plural(slot.servings, 'serving')}`;
      return `<div class="meal-card plan-meal">
          <button class="grow meal-main" data-act="plOpen" data-i="${slot.i}">
            <div class="over">${label}${extra}</div>
            <div class="ti">${esc(r.name)}</div>
            <div class="su tnum">${P.totalTime(r)} min · ≈${n.p} g protein · ≈${n.cal} cal</div>
            ${sh.length ? `<div class="su t3">Shares ${esc(short(sh.map((x) => lcName(x.name.replace(/\s*\(.*\)/, ''))), 3))}</div>` : ''}
          </button>
          <div class="plan-acts">
            <button class="icon-btn sm ${locked ? 'on' : ''}" data-act="plLock" data-i="${slot.i}" aria-pressed="${locked}" aria-label="${locked ? 'Unlock' : 'Keep'} ${esc(r.name)} ${locked ? '' : 'when re-planning'}">${I(locked ? 'lock' : 'unlock', 16)}</button>
            <button class="icon-btn sm" data-act="plRegen" data-i="${slot.i}" aria-label="Different recipe for ${esc(dayLabel)}">${I('refresh', 16)}</button>
          </div>
        </div>`;
    };
    return `<section class="section">
        ${days.map((d) => `<div class="plan-day">
          <div class="plan-day-h"><span class="strong">${esc(d.label)}</span><span class="t3 footnote">${esc(d.short)}</span></div>
          <div class="pl-stack" style="gap:8px">${d.lunch ? card(d.lunch, 'Lunch', d.label) : ''}${d.dinner ? card(d.dinner, 'Dinner', d.label) : `<p class="footnote t3">No dinner planned.</p>`}</div>
        </div>`).join('')}
        <div class="row wrap mt24" style="gap:10px">
          <button class="btn btn-secondary grow" data-act="plReplan">${I('refresh', 15)}New plan${P.current().meals.some((m) => m.locked) ? ' (keeps locked)' : ''}</button>
          <button class="btn btn-plain grow" data-act="plClear">Start over</button>
        </div>
        <p class="footnote t3 mt12">Tap ${I('refresh', 12)} to swap one meal — the rest of the plan stays and the grocery list updates. ${I('lock', 12)} keeps a meal when you make a new plan.</p>
      </section>`;
  }

  /* ───────── Grocery list ───────── */
  function rowSub(r) {
    const bits = [];
    if (r.short) bits.push('<span style="color:var(--danger)">The plan now needs more</span>');
    if (r.back) bits.push('<span style="color:var(--danger)">You marked this as on hand, but the plan now needs more</span>');
    if (r.need && !r.exact && !r.extraOnly) bits.push(`uses ${esc(r.need)}${r.leftover ? ` · ${esc(r.leftover)} spare` : ''}`);
    if (r.uses.length) bits.push(`for ${esc(short(r.uses, 2))}`);
    if (r.manual.length) bits.push(r.extraOnly ? 'added by you' : `+ ${esc(r.manual.join(', '))} (yours)`);
    return bits.join(' · ');
  }
  function glRow(r) {
    return `<div class="gl-row ${r.checked ? 'done' : ''}">
        <button class="gl-check" data-act="plCheck" data-id="${esc(r.id)}" role="checkbox" aria-checked="${r.checked}">
          <span class="box" aria-hidden="true">${r.checked ? I('check', 14) : ''}</span>
          <span class="grow"><span class="ti">${esc(r.name)}</span>${rowSub(r) ? `<span class="su">${rowSub(r)}</span>` : ''}</span>
          <span class="gl-qty tnum">${esc(r.buy)}</span>
        </button>
        <button class="icon-btn sm gl-x" data-act="plRemove" data-id="${esc(r.id)}" aria-label="Remove ${esc(r.name)} from the list">${I('x', 15)}</button>
      </div>`;
  }
  function listHtml(plan, L) {
    const pct = L.toBuy ? Math.round((L.checked / L.toBuy) * 100) : 0;
    return `<section class="gl-list">
        <div class="gl-top">
          <div class="row between"><span class="footnote t2 tnum">${L.checked} of ${L.toBuy} in the cart</span>
            <span class="row" style="gap:14px">${L.checked ? `<button class="btn-link footnote" data-act="plUncheck">Uncheck all</button>` : ''}<button class="btn-link footnote" data-act="plCopy"><span class="row" style="gap:5px">${I('copy', 13)}Copy list</span></button></span></div>
          <div class="gl-bar mt8" role="progressbar" aria-valuemin="0" aria-valuemax="${L.toBuy}" aria-valuenow="${L.checked}"><i style="width:${pct}%"></i></div>
          <div class="row mt12" style="gap:8px"><input class="input" id="plAddIn" placeholder="Add an item, e.g. 2 bananas" autocomplete="off" enterkeyhint="done" aria-label="Add an item to the list"><button class="btn btn-secondary" data-act="plAdd">Add</button></div>
        </div>
        ${L.sections.map((sec) => `<div class="gl-sec"><div class="list-head" style="padding-left:0">${esc(sec.name)}</div><div class="list inset">${sec.items.map(glRow).join('')}</div></div>`).join('')}
        ${L.staples.length ? `<details class="adv mt24" ${H.keepOpen('plStaples')}><summary>${I('chevR', 14)}Pantry staples · assumed on hand <span class="t3 footnote" style="margin-left:6px">${L.staples.length}</span></summary>
          <p class="footnote t3 mt8">Oils, spices and sauces the recipes use. Out of something? Tap “Need it” to put it on the list.</p>
          <div class="list inset mt8">${L.staples.map((r) => H.li({ title: esc(r.name), sub: `uses ${esc(r.need)} · for ${esc(short(r.uses, 2))}`, trail: `<button class="btn btn-plain btn-sm" data-act="plNeed" data-id="${esc(r.id)}">${I('plus', 13)}Need it</button>` })).join('')}</div></details>` : ''}
        ${L.removed.length ? `<details class="adv mt16" ${H.keepOpen('plRemoved')}><summary>${I('chevR', 14)}Removed <span class="t3 footnote" style="margin-left:6px">${L.removed.length}</span></summary>
          <div class="list inset mt8">${L.removed.map((r) => H.li({ title: esc(r.name), sub: r.buy ? esc(r.buy) : '', trail: `<button class="btn btn-plain btn-sm" data-act="plRestore" data-id="${esc(r.id)}">Restore</button>` })).join('')}</div></details>` : ''}
        <p class="footnote t3 mt16">Totals for every planned meal, rounded up to what stores sell — “spare” is what’s left of a package. Swapping a meal updates the list; items you’ve checked stay checked.</p>
      </section>`;
  }

  /* ═════════════════════ RECIPE SHEET ═════════════════════ */
  function openRecipe(i, recipeId) {
    const plan = P.current();
    const view = { i, id: recipeId || plan.meals[i].recipe, servings: null };
    WT.openSheet(() => {
      const r = P.recipe(view.id);
      const pl = P.current();
      const inPlan = view.i != null && pl && pl.meals[view.i] && pl.meals[view.i].recipe === r.id;
      const planned = inPlan ? P.servingsFor(pl.settings, view.i, r) : r.servings;
      const sv = view.servings || planned;
      const n = P.nutrition(r);
      const lines = P.lines(r, sv);
      const tags = { 'one-pan': 'One pan', 'one-pot': 'One pot', 'sheet-pan': 'Sheet pan', 'air-fryer': 'Air fryer', freezer: 'Freezes well', 'make-ahead': 'Make-ahead', quick: 'Quick' };
      const est = n.estimated ? `Estimated from typical values (USDA-style, rounded) for each ingredient at these amounts${n.yours ? `; ${n.yours} use your own values` : ''} — not a lab analysis.` : 'Calculated from your own ingredient values.';
      return {
        eyebrow: esc([r.cuisine].concat(r.tags.map((t) => tags[t]).filter(Boolean)).join(' · ')),
        title: esc(r.name),
        body: `<p class="t2" style="line-height:1.55">${esc(r.summary)}</p>
          <p class="tnum mt12"><span class="t3">Prep</span> ${r.prep} min · <span class="t3">Cook</span> ${r.cook} min · <span class="t3">Total</span> <span class="strong">${P.totalTime(r)} min</span></p>
          <div class="nutri mt16" aria-label="Nutrition per serving">
            <div><div class="v">≈${n.cal}</div><div class="k">Calories</div></div>
            <div><div class="v">${n.p}<small>g</small></div><div class="k">Protein</div></div>
            <div><div class="v">${n.c}<small>g</small></div><div class="k">Carbs</div></div>
            <div><div class="v">${n.f}<small>g</small></div><div class="k">Fat</div></div>
          </div>
          <p class="footnote t3 mt8">Per serving (recipe makes ${r.servings})${n.fiber != null ? ` · ${n.fiber} g fiber` : ''}. ${est}${n.approx.length ? ' ' + esc(n.approx.join(' ')) : ''}${n.missing.length ? ` Not counted (no data): ${esc(n.missing.join(', '))}.` : ''} Salt isn’t counted.</p>
          <details class="adv mt12" ${H.keepOpen('plBreak')}><summary>${I('chevR', 13)}How this is calculated</summary>
            <table class="table mt8 tnum"><thead><tr><th style="text-align:left">Per serving</th><th>g</th><th>Cal</th><th>Protein</th><th>Carbs</th><th>Fat</th></tr></thead><tbody>
            ${n.rows.filter((x) => x.gid !== 'salt-pepper').map((x) => `<tr><td>${esc(x.name)}</td><td>${Math.round(x.grams)}</td><td>${Math.round(x.cal)}</td><td>${Math.round(x.p)}</td><td>${Math.round(x.c)}</td><td>${Math.round(x.f)}</td></tr>`).join('')}</tbody></table>
            <p class="footnote t3 mt8">Grams of each ingredient per serving × its nutrition per 100 g from Forge’s ingredient database. Correct an ingredient under What I have → Edit kitchen and every recipe uses your values.</p></details>
          <div class="row between mt16"><span class="strong">Servings</span>${H.stepper(sv, 'plServ', 'servings', 1, 12)}</div>
          ${inPlan && sv === planned && planned > pl.settings.people ? `<p class="footnote t3 mt4">Cooking ${planned} servings: ${pl.settings.people} now and ${planned - pl.settings.people} for leftovers.</p>` : ''}
          <div class="list-head mt24" style="padding-left:0">Ingredients</div>
          <ul class="ing-lines">${lines.map((l) => `<li><span>${esc(P.lineText(l))}</span>${l.item.staple ? '<span class="t3 footnote">pantry</span>' : ''}</li>`).join('')}</ul>
          <div class="list-head mt24" style="padding-left:0">Steps</div>
          <ol class="steps">${r.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
          ${sv !== r.servings ? `<p class="footnote t3 mt8">Quantities above are scaled to ${sv} servings; the steps describe the original ${r.servings}. Use a larger pan for a bigger batch.</p>` : ''}
          <div class="callout mt16">${I('info', 15)}<span><span class="strong">Storage & leftovers.</span> ${esc(r.storage)}</span></div>
          <p class="footnote t3 mt16">Cook poultry to 165°F / 74°C, ground meat to 160°F / 71°C, pork to 145°F / 63°C, and fish until it flakes.</p>`,
        foot: `<button class="btn btn-primary grow" data-act="plLog">${I('plus', 15)}Log 1 serving</button>${inPlan ? `<button class="btn btn-secondary grow" data-act="plSwap">${I('swap', 15)}Swap meal</button>` : view.pick ? `<button class="btn btn-secondary grow" data-act="plPickThis">${I('check', 15)}Use this</button>` : ''}`,
      };
    }, { wide: true });
    A.plServ = (d) => {
      const r = P.recipe(view.id);
      const pl = P.current();
      const base = view.servings || (view.i != null && pl && pl.meals[view.i] && pl.meals[view.i].recipe === r.id ? P.servingsFor(pl.settings, view.i, r) : r.servings);
      view.servings = WT.clamp(base + +d.d, 1, 12);
      WT.refreshSheet();
    };
    A.plLog = () => {
      const e = P.logServing(view.id);
      if (e) WT.toast(`Logged 1 serving · ≈${Math.round(e.per.p)} g protein`, 'good');
    };
    A.plSwap = () => openSwap(view.i);
    return view;
  }

  /** Swap a meal: a different recipe picked for you, or choose from the best-fitting alternatives. */
  function openSwap(i) {
    WT.openSheet(() => {
      const alts = P.alternatives(i, 8);
      const cur = P.recipe(P.current().meals[i].recipe);
      return {
        eyebrow: 'Swap meal', title: esc(cur.name),
        body: `<button class="btn btn-secondary btn-block" data-act="plRegenSheet" data-i="${i}">${I('refresh', 15)}Pick another for me</button>
          <div class="list-head mt24" style="padding-left:0">Or choose · best fit first</div>
          <div class="list inset">${alts.map((a) => {
            const n = P.nutrition(a.recipe);
            return H.li({ act: 'plChoose', attrs: `data-i="${i}" data-id="${esc(a.recipe.id)}"`, title: esc(a.recipe.name),
              sub: `${P.totalTime(a.recipe)} min · ≈${n.p} g protein · ${a.shares.length ? `uses ${a.shares.length} item${a.shares.length > 1 ? 's' : ''} already on your list` : 'no shared ingredients'}${a.adds ? ` · ${a.adds} new` : ''}`, chev: true });
          }).join('') || '<p class="footnote t3" style="padding:12px">No other recipe fits your preferences for this day.</p>'}</div>
          <p class="footnote t3 mt12">Alternatives are ranked by how well they fit the rest of the week: shared ingredients, less waste, protein and variety.</p>`,
      };
    }, { wide: true });
  }

  /* ═════════════════════ ACTIONS ═════════════════════ */
  A.plView = (d) => {
    ui().pv = d.v;
    WT.rerender();
  };
  const setOf = () => (ui().editing ? ui().editing : draft());
  const refresh = () => (ui().editing ? WT.refreshSheet() : WT.rerender());
  A.plSet = (d) => {
    const s = setOf();
    s[d.k] = WT.clamp((+s[d.k] || 0) + +d.d, +d.min, +d.max);
    refresh();
  };
  A.plMode = (d) => {
    setOf().leftovers = d.v;
    refresh();
  };
  A.plTime = (d) => {
    setOf().maxTime = +d.v;
    refresh();
  };
  WT.I.plStart = (el) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) setOf().start = el.value;
  };
  function create(settings, keep) {
    const res = P.create({ settings, keep });
    if (res.error) return WT.toast(res.error, 'error'), false;
    ui().pv = 'week';
    return true;
  }
  A.plCreate = () => {
    if (create(draft())) {
      WT.rerender();
      WT.toast('Your plan is ready — the grocery list is built', 'good');
    }
  };
  A.plReplan = () => {
    const plan = P.current();
    if (create(plan.settings, plan)) {
      WT.rerender();
      WT.toast('New plan · grocery list updated');
    }
  };
  A.plClear = () =>
    WT.confirm('Start over?', 'This plan and its grocery list (including what you’ve checked off) will be cleared.', 'Start over', () => {
      ui().setup = Object.assign({}, P.current().settings, { start: P.today() });
      P.clear();
      WT.rerender();
    }, true);
  A.plSettings = () => {
    const plan = P.current();
    ui().editing = Object.assign({}, plan.settings);
    WT.openSheet(() => ({
      title: 'Plan settings',
      body: `${settingsForm(ui().editing)}<p class="footnote t3 mt16">Changing only the number of people keeps your recipes and rescales the grocery list. Other changes make a new plan; locked meals are kept.</p>`,
      foot: `<button class="btn btn-secondary grow" data-act="closeSheet">Cancel</button><button class="btn btn-primary grow" data-act="plApply">Update plan</button>`,
    }), { onClose: () => (ui().editing = null) });
  };
  A.plApply = () => {
    const plan = P.current();
    const e = P.cleanSettings(ui().editing);
    const old = plan.settings;
    const onlyPeople = ['days', 'leftovers', 'maxTime', 'start'].every((k) => e[k] === old[k]);
    if (onlyPeople) P.setPeople(e.people);
    else if (['days', 'leftovers', 'maxTime'].every((k) => e[k] === old[k])) {
      plan.settings = e; // just a new start date
      WT.save();
    } else if (!create(e, plan)) return;
    WT.closeSheet();
    WT.rerender();
    WT.toast(onlyPeople ? 'Quantities rescaled' : 'Plan updated');
  };
  A.plOpen = (d) => openRecipe(+d.i);
  A.plLock = (d) => {
    const on = P.toggleLock(+d.i);
    WT.rerender();
    WT.toast(on ? 'Locked — kept when you make a new plan' : 'Unlocked');
  };
  function regen(i) {
    const before = P.current().meals[i].recipe;
    const id = P.regenerate(i);
    if (!id) return WT.toast('No other recipe fits this day with your preferences');
    WT.rerender();
    WT.toast(`${P.recipe(before).name} → ${P.recipe(id).name}`);
  }
  A.plRegen = (d) => regen(+d.i);
  A.plRegenSheet = (d) => {
    WT.closeSheet(true);
    regen(+d.i);
  };
  A.plChoose = (d) => {
    const v = openRecipe(+d.i, d.id);
    v.pick = true;
    WT.refreshSheet();
    A.plPickThis = () => {
      P.setMeal(+d.i, d.id);
      WT.closeSheet(true);
      WT.rerender();
      WT.toast(`Swapped in ${P.recipe(d.id).name}`, 'good');
    };
  };
  // Grocery list
  A.plCheck = (d) => {
    P.check(d.id);
    WT.rerender();
  };
  A.plRemove = (d) => {
    P.remove(d.id);
    WT.rerender();
  };
  A.plRestore = (d) => {
    P.restore(d.id);
    WT.rerender();
  };
  A.plNeed = (d) => {
    P.toggleNeed(d.id);
    WT.rerender();
    WT.toast('Added to the list');
  };
  A.plUncheck = () => {
    P.clearChecked();
    WT.rerender();
  };
  A.plAdd = () => {
    const el = document.getElementById('plAddIn');
    const v = String((el && el.value) || '').trim();
    if (!v) return;
    const id = P.addExtra(v);
    WT.rerender();
    const item = id && P.item(id);
    WT.toast(item ? `Added to ${item.name}` : `Added ${v}`, 'good');
    const again = document.getElementById('plAddIn');
    if (again) again.focus();
  };
  A.plCopy = async () => {
    const t = 'Grocery list\n\n' + P.shoppingList().text;
    try {
      await navigator.clipboard.writeText(t);
      WT.toast('List copied', 'good');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (er) {}
      ta.remove();
      WT.toast(ok ? 'List copied' : 'Couldn’t copy on this browser', ok ? 'good' : 'error');
    }
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.id === 'plAddIn') {
      e.preventDefault();
      A.plAdd();
    }
  });
})();
