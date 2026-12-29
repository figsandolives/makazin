/* ربط أصناف المنصة — which warehouse item each platform item is.
   platformLinks/{key} = { productId, options: [option ids], name, optionNames,
     items: [{itemType, itemId, qty}]  what one sold unit takes from the stock,
     or none: true (takes no stock), or skip: true / false (left out for now / put back), by, at }
   key = the platform product, plus the chosen option path (each option is its own warehouse item).
   A restaurant copy of a bakery item (twinOf) uses the bakery item's link.
   This page only saves the links: it changes no stock. */

LIVE_ROUTES.add('platform-links');
const PL_PATHS = ['platformLinks', 'products', 'stockMaterials', 'units', 'stockIssue', 'branches'];
const PL = { cat: null, vars: [], byId: new Map(), err: false };
// Fatayer and stuffed bread are left out for now (their fillings are chosen freely); a line can be put back
const PL_SKIP_CAT = /^(الفطا[يئ]ر|الخبز المحشي)/, PL_SKIP_NAME = /فطا[يئ]ر|خبز محشي/;

const plText = s => toLatin(s).toLowerCase().replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآا]/g, 'ا').replace(/ى|ئ/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و')
  .replace(/(\d)([^\d\s])/g, '$1 $2').replace(/([^\d\s])(\d)/g, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const PL_STOP = new Set('في مع من و او حبه حبات عدد خبزات قطع قطعه نظام الي على بدون free with and of pieces piece'.split(' '));
const plWords = s => new Set(plText(s).split(' ').filter(w => w && !PL_STOP.has(w)).map(w => (w.startsWith('ال') && w.length > 4 ? w.slice(2) : w)));
const plKey = parts => parts.map(x => String(x).replace(/[.#$/[\]\s]/g, '_')).join('~');

// The platform gives an option a new id when it is edited, so its name is kept as a second way to find it
const plNames = (id, names) => `${id}~=${names.map(plText).join('|')}`;

/* The catalog as a list of sellable variants, and order item → variant */
function plBuild(catalog) {
  const cats = new Map((catalog.categories || []).map(c => [String(c.id), c])), products = catalog.products || [], ids = new Set(products.map(p => String(p.id)));
  const paths = (list, at = []) => (list || []).flatMap(o => ((o.subOptions || []).length ? paths(o.subOptions, [...at, o]) : [[...at, o]]));
  const leaves = p => (p.options && p.options.enabled && (p.options.items || []).length ? paths(p.options.items) : [[]]);
  PL.vars = []; PL.byId = new Map();
  const base = new Map();
  products.filter(p => !(p.twinOf && ids.has(String(p.twinOf)))).forEach(p => {
    const c = cats.get(String(p.category)) || {}, steps = !!(p.options && p.options.enabled && p.options.selectionFlow);
    const list = (steps ? [[]] : leaves(p)).map(path => ({
      key: plKey([p.id, ...path.map(o => o.id)]), productId: String(p.id), options: path.map(o => String(o.id)), name: p.name, nameEn: p.nameEn || '',
      optionNames: path.map(o => o.nameAr || ''), optionNamesEn: path.map(o => o.nameEn || ''), cat: c.nameAr || '', catEn: c.nameEn || '', rest: p.catalogType === 'restaurant',
      price: [...path].reverse().map(o => Number(o.price)).find(n => n > 0) || Number(p.price) || 0, skip: steps || PL_SKIP_CAT.test(c.nameAr || '') || PL_SKIP_NAME.test(p.name), sold: 0 }));
    base.set(String(p.id), { list, steps });
    PL.vars.push(...list);
    list.forEach(v => { PL.byId.set([p.id, ...v.options].join('~'), v); if (v.options.length) PL.byId.set(plNames(p.id, v.optionNames), v); });
    if (steps) PL.byId.set(`${p.id}~*`, list[0]);
  });
  // A copy has its own option ids in the same order as the original's
  products.filter(p => p.twinOf && base.has(String(p.twinOf))).forEach(p => {
    const b = base.get(String(p.twinOf));
    if (b.steps) { PL.byId.set(`${p.id}~*`, b.list[0]); return; }
    leaves(p).forEach((path, i) => {
      const names = path.map(o => o.nameAr || '').join('|'), v = b.list[i] && b.list[i].optionNames.join('|') === names ? b.list[i] : b.list.find(x => x.optionNames.join('|') === names);
      if (v) { PL.byId.set([p.id, ...path.map(o => o.id)].join('~'), v); if (path.length) PL.byId.set(plNames(p.id, path.map(o => o.nameAr)), v); }
    });
  });
}
const plVariantOf = it => PL.byId.get([it.id, ...(it.options || []).map(o => o.id)].join('~')) || PL.byId.get(plNames(it.id, (it.options || []).map(o => o.nameAr))) || PL.byId.get(`${it.id}~*`)
  || (it.offer && it.offer.baseProductId ? PL.byId.get(String(it.offer.baseProductId)) : null) || null;

/* Suggestions: an exact name, what past order vouchers gave out for the same item, then name + price likeness.
   level 3 = strong, 2 = check it, 1 = nothing close (candidates still open the search list) */
function plSuggest() {
  const items = ivEntries().map(e => ({ ...e, k: `${e.type}:${e.id}`, w: plWords(arName(e.item)), price: Number(e.item.price) || 0 }));
  const byK = new Map(items.map(e => [e.k, e])), byWord = new Map(), exact = new Map();
  items.forEach(e => {
    e.w.forEach(w => { if (!byWord.has(w)) byWord.set(w, []); byWord.get(w).push(e); });
    new Set([e.item.nameAr, e.item.name, e.item.nameEn].filter(Boolean).map(plText)).forEach(n => { if (!exact.has(n)) exact.set(n, []); exact.get(n).push(e); });
  });
  const idf = w => Math.log(items.length / (1 + (byWord.get(w) || []).length)) + 0.3;
  const sim = (a, b) => { let u = 0, i = 0; new Set([...a, ...b]).forEach(w => { const x = idf(w); u += x; if (a.has(w) && b.has(w)) i += x; }); return u ? i / u : 0; };
  const score = (words, price, e) => sim(words, e.w) + (e.type === 'product' && e.price && Math.abs(e.price - price) < 0.011 ? 0.12 : 0);
  PL.vars.forEach(v => { v.words = plWords([v.name, ...v.optionNames].join(' ')); v.sold = 0; v.seen = new Map(); });
  Object.values(OO.rows).forEach(o => { if (!oCancelled(o)) items$(o.items).forEach(it => { const v = it && plVariantOf(it); if (v) v.sold += Number(it.quantity) || 0; }); });
  // What past order vouchers really gave out: every voucher line is shared between the items of its invoice by name, price
  // and quantity, then again by what the other vouchers say, until the pairs settle
  const online = onlineNoIdx(), docs = [];
  Object.values(LIVE.cache.stockIssue || {}).forEach(r => {
    if (!r || r.issueType !== 'order' || r.invoiceSource === 'cashier') return;
    const no = issueNo(r.invoiceNumber || ''), x = no && issuePick(r.invoiceNumber, Number(r.createdAt) || 0, [], online.get(no.num) || []);
    if (!x || !x.order || x.gap > ISSUE_NEAR) return;
    const vs = new Map(); let lost = 0;
    items$(x.order.items).forEach(it => { const v = plVariantOf(it); if (v) vs.set(v, (vs.get(v) || 0) + (Number(it.quantity) || 0)); else lost++; });
    const ls = ivItems(r).map(l => ({ k: `${l.itemType}:${l.itemId}`, qty: l.qty })).filter(l => byK.has(l.k));
    if (vs.size && ls.length) docs.push({ vs: [...vs], ls, lost });
  });
  const like = new Map(), likeOf = (v, k) => { const c = `${v.key}#${k}`; if (!like.has(c)) like.set(c, score(v.words, v.price, byK.get(k)) ** 2 + 0.002); return like.get(c); };
  for (let round = 0, share = null; round < 12; round++) {
    PL.vars.forEach(v => { v.seen = new Map(); });
    docs.forEach(d => d.ls.forEach(l => {
      const w = d.vs.map(([v, q]) => likeOf(v, l.k) * (share ? ((share.get(v) || new Map()).get(l.k) || 0) + 0.01 : 1) * (q === l.qty ? 1.3 : 1));
      const all = w.reduce((x, y) => x + y, d.lost ? 0.0115 : 0.0015);
      d.vs.forEach(([v], i) => v.seen.set(l.k, (v.seen.get(l.k) || 0) + w[i] / all));
    }));
    share = new Map(PL.vars.filter(v => v.seen.size).map(v => { const n = [...v.seen.values()].reduce((x, y) => x + y, 0.5); return [v, new Map([...v.seen].map(([k, c]) => [k, c / n]))]; }));
  }
  PL.vars.forEach(v => {
    const pool = new Set(); v.words.forEach(w => (byWord.get(w) || []).forEach(e => pool.add(e)));
    const near = [...pool].map(e => [score(v.words, v.price, e), e]).sort((a, b) => b[0] - a[0]).slice(0, 8);
    const same = v.options.length ? [] : [...new Set([...(exact.get(plText(v.name)) || []), ...(exact.get(plText(v.nameEn)) || [])])];
    const seen = [...v.seen].filter(x => x[1] > 0.5).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ e: byK.get(k), n: Math.round(n) || 1 })), total = seen.reduce((s, x) => s + x.n, 0);
    const top = near[0], gap = top ? top[0] - (near[1] ? near[1][0] : 0) : 0;
    const given = seen[0], close = given ? score(v.words, v.price, given.e) : 0, off = e => e.type === 'product' && Math.abs(e.price - v.price) > 0.011;
    // Given out again and again for this item; a different price needs more vouchers and a similar name
    const often = given && (off(given.e) ? given.n >= 4 && given.n / total >= 0.8 && close >= 0.25 : given.n >= 2 && given.n / total >= 0.7 && close >= 0.25);
    const named = same.length === 1 ? same[0] : top && top[0] >= 0.75 && gap >= 0.08 ? top[1] : null;
    let pick = null, level = 1, why = '';
    if (often) { pick = given.e; level = named && named !== pick ? 2 : 3; why = 'voucher'; }
    else if (named) { pick = named; level = (given && given.n >= 2 && given.e !== named) || (same.length !== 1 && off(named)) ? 2 : 3; why = given && given.e === named ? 'voucher' : same.length === 1 ? 'name' : 'close'; }
    else if (given && (given.n >= 2 || close >= 0.35)) { pick = given.e; level = 2; why = 'voucher'; }
    else if (top && top[0] >= 0.5) { pick = top[1]; level = 2; why = 'close'; }
    v.sug = pick ? { e: pick, level, why, n: why === 'voucher' ? given.n : 0, often: !!often } : null;
    v.near = [...new Set([...(pick ? [pick] : []), ...seen.map(x => x.e), ...near.map(n => n[1])])].filter(Boolean).slice(0, 8);
  });
  // One warehouse item suggested for two platform items: someone has to look at both
  const uses = new Map();
  PL.vars.forEach(v => { if (v.sug && !v.skip) uses.set(v.sug.e.k, (uses.get(v.sug.e.k) || 0) + 1); });
  PL.vars.forEach(v => { if (v.sug && v.sug.level === 3 && !(v.sug.often && v.sug.n >= 4) && uses.get(v.sug.e.k) > 1) v.sug.level = 2; });
}

PAGES['platform-links'] = view => {
  const st = (S.pl ||= { q: '', page: 1, per: 25, tab: 'todo' });
  st.sel = new Set();
  let first = true, ready = false, alive = true;
  const links = () => LIVE.cache.platformLinks || {};
  // An item that was linked and then deleted from the warehouse has to be linked again
  const lines = l => items$(l && l.items).filter(x => x && itemData(x.itemType, x.itemId));
  const stateOf = v => { const l = links()[v.key]; if (l && l.none) return 'none'; if (l && lines(l).length) return 'linked'; if (l && typeof l.skip === 'boolean' ? l.skip : v.skip) return 'skip'; return 'todo'; };
  const TABS = ['todo', 'linked', 'none', 'skip'];
  const act = (v, k, ic, label, cls = 'btn-ghost') => `<button type="button" class="btn ${cls}" data-pl="${k}" aria-label="${esc(`${t(label)} — ${vName(v)}`)}">${icon(ic)}<span>${t(label)}</span></button>`;
  const vName = v => (S.lang === 'en' && v.nameEn ? v.nameEn : v.name);
  const vOpts = v => (S.lang === 'en' ? v.optionNamesEn.map((n, i) => n || v.optionNames[i]) : v.optionNames).join(' · ');
  const itemCell = (type, id, extra = '') => { const it = itemData(type, id); return `<span class="cell-2"><b>${esc(nameOf(it) || '-')}</b><small class="muted">${[it && it.code ? esc(it.code) : '', type === 'material' ? typeLabel(type) : '', type === 'product' && it && it.price != null ? fmtMoney(Number(it.price) || 0) : '', extra].filter(Boolean).join(' · ')}</small></span>`; };

  view.innerHTML = `${pageHeader('platform-links', '', t('lk.sub'))}
    <section class="kpis" id="plK">${skeletonKpis()}</section>
    <div id="plErr"></div>
    <section class="card table-card" data-anim>
      <div class="toolbar"><label class="search-field">${icon('search')}<input type="search" id="plQ" placeholder="${t('lk.searchPh')}" value="${esc(st.q)}" autocomplete="off"></label>
        <div class="chips" id="plTabs"></div><span class="tb-spacer"></span><button type="button" class="btn btn-primary" id="plOkSel" style="display:none"></button></div>
      <div class="table-wrap"><table class="dt iv-table lk-table"><thead><tr><th><input type="checkbox" id="plAll" aria-label="${t('lk.selectPage')}"></th><th>${t('lk.item')}</th><th class="end">${t('lk.sold')}</th><th>${t('lk.stockItem')}</th><th class="act-col"></th></tr></thead><tbody id="plBody"></tbody></table></div>
      <footer class="pager" id="plPager"></footer>
    </section>`;

  const listed = () => {
    const q = plText(st.q);
    return PL.vars.filter(v => stateOf(v) === st.tab && (!q || plText([v.name, v.nameEn, ...v.optionNames, v.cat, ...lines(links()[v.key]).map(x => arName(itemData(x.itemType, x.itemId)))].join(' ')).includes(q)))
      .sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name));
  };
  let slice = [];
  function draw() {
    if (!alive) return;
    const body = $('#plBody', view); if (!body) return;
    if (PL.err && !PL.cat) { setHtml($('#plErr', view), `<p class="note-box warn-box">${icon('alert')}<span>${t('lk.offline')}</span></p>`); setHtml(body, ''); return; }
    if (!ready) { setHtml(body, skeletonRows(6, 5)); return; }
    setHtml($('#plErr', view), OO.error ? `<p class="note-box warn-box">${icon('alert')}<span>${t('iv.up.noOnline')}</span></p>` : '');
    const n = Object.fromEntries(TABS.map(k => [k, 0])), sold = { ...n };
    PL.vars.forEach(v => { const s = stateOf(v); n[s]++; sold[s] += v.sold; });
    const base = sold.todo + sold.linked + sold.none;
    setKpis($('#plK', view), [kpiCard({ label: t('lk.t.todo'), value: n.todo, ic: 'alert', tone: 'c4' }), kpiCard({ label: t('lk.t.linked'), value: n.linked, ic: 'check', tone: 'c2' }),
      kpiCard({ label: t('lk.covered'), value: base ? Math.floor((sold.linked + sold.none) / base * 100) : 0, ic: 'percent', tone: 'c1' }), kpiCard({ label: t('lk.t.skip'), value: n.skip, ic: 'clock', tone: 'c3' })].join(''), first);
    setHtml($('#plTabs', view), TABS.map(k => `<button type="button" class="chip${st.tab === k ? ' on' : ''}" data-tab="${k}">${t(`lk.t.${k}`)} <b>${fmtNum(n[k])}</b></button>`).join(''));
    const list = listed();
    setHtml($('#plPager', view), pagerHtml(st, list.length));
    slice = list.slice((st.page - 1) * st.per, st.page * st.per);
    const can = v => st.tab === 'todo' && v.sug;
    [...st.sel].forEach(k => { if (!slice.some(v => v.key === k && can(v))) st.sel.delete(k); });
    setHtml(body, slice.length ? slice.map(v => {
      const l = links()[v.key], g = v.sug;
      const right = st.tab === 'linked' ? lines(l).map(x => itemCell(x.itemType, x.itemId, Number(x.qty) !== 1 ? `${t('c.qty')} ${qtyFmt(x.qty)}` : '')).join('')
        : st.tab !== 'todo' ? '<span class="muted">—</span>'
        : g ? `${itemCell(g.e.type, g.e.id)}<span class="badge tone-${g.level === 3 ? 'success' : 'warning'}"><i></i>${t(g.level === 3 ? 'lk.strong' : 'lk.check')}${g.why === 'voucher' ? ` · ${t('lk.fromVouchers').replace('{n}', fmtNum(g.n))}` : ''}</span>` : `<span class="muted">${t('lk.noSug')}</span>`;
      return `<tr data-k="${esc(v.key)}"><td>${can(v) ? `<input type="checkbox" data-sel ${st.sel.has(v.key) ? 'checked' : ''} aria-label="${esc(vName(v))}">` : ''}</td>
        <td data-label="${t('lk.item')}"><span class="cell-2"><b>${esc(vName(v))}</b>${v.options.length ? `<span>${esc(vOpts(v))}</span>` : ''}<small class="muted">${esc((S.lang === 'en' && v.catEn) || v.cat)}${v.rest ? ` · ${t('lk.rest')}` : ''} · ${fmtMoney(v.price)}</small></span></td>
        <td data-label="${t('lk.sold')}" class="end num">${qtyFmt(v.sold)}</td><td data-label="${t('lk.stockItem')}">${right}</td>
        <td class="act-col"><div class="lk-acts">${can(v) ? act(v, 'ok', 'check', 'lk.okShort', g.level === 3 ? 'btn-primary' : 'btn-ghost') : ''}${st.tab === 'skip' ? act(v, 'back', 'undo', 'lk.back') : act(v, 'edit', 'pencil', st.tab === 'todo' && !g ? 'lk.pick' : 'edit')}${st.tab === 'linked' || st.tab === 'none' ? act(v, 'clear', 'trash', 'lk.clear') : ''}</div></td></tr>`;
    }).join('') : ivEmpty(5, !!st.q, 'check', t('lk.empty'), ''));
    drawSel(); first = false;
  }
  function drawSel() {
    const b = $('#plOkSel', view), can = slice.filter(v => st.tab === 'todo' && v.sug);
    b.style.display = st.sel.size ? '' : 'none'; b.innerHTML = `${icon('check')}<span>${t('lk.okSel')} (${fmtNum(st.sel.size)})</span>`;
    const all = $('#plAll', view); all.checked = !!can.length && can.every(v => st.sel.has(v.key)); all.disabled = !can.length;
  }

  const record = (v, x) => clean({ productId: v.productId, options: v.options, name: v.name, optionNames: v.optionNames, ...x, by: me().name || null, at: LIVE.now() });
  const one = e => [{ itemType: e.type, itemId: e.id, qty: 1 }];
  async function save(up) {
    try { await LIVE.update(Object.fromEntries(Object.entries(up).map(([k, r]) => [`platformLinks/${k}`, r]))); toast(t('saved')); return true; }
    catch (e) { toast(t('pm.saveFailed'), { tone: 'danger', ic: 'alert' }); return false; }
  }

  function edit(v) {
    const d = { q: '', items: lines(links()[v.key]).map(x => ({ itemType: x.itemType, itemId: x.itemId, qty: Number(x.qty) || 1 })) };
    const dr = freshDrawer(true);
    dr.innerHTML = `<header class="dr-head"><span class="ph-ic sm">${icon('swap')}</span><div><h2 id="drawerTitle">${esc(vName(v))}</h2><p>${esc([vOpts(v), v.cat].filter(Boolean).join(' · '))} · ${fmtMoney(v.price)}</p></div><button class="btn-icon" data-close aria-label="${t('close')}">${icon('x')}</button></header>
      <div class="dr-body pu-form"><section class="picker"><div class="picker-head"><b>${t('lk.stockItem')}</b><label class="search-field">${icon('search')}<input type="search" id="plF" placeholder="${t('pu.itemSearchPh')}" autocomplete="off"></label></div><div class="picker-list" id="plPick"></div></section>
        <section class="draft"><div class="draft-head"><b>${t('lk.takes')}</b></div><div id="plLines"></div><small class="err" id="plLErr"></small></section></div>
      <footer class="dr-foot iv-foot"><button class="btn btn-ghost" id="plNone">${t('lk.none')}</button><span class="tb-spacer"></span><button class="btn btn-ghost" data-close>${t('cancel')}</button><button class="btn btn-primary" id="plSave">${icon('check')}<span>${t('save')}</span></button></footer>`;
    openLayer('#drawer');
    const drawIn = () => {
      const q = plText(d.q), list = q ? ivEntries().filter(e => q.split(' ').every(w => plText(ivText(e)).includes(w))) : v.near || [];
      $('#plPick', dr).innerHTML = (q ? '' : `<p class="muted pick-hint">${icon('info')}${t('lk.nearest')}</p>`) + (list.slice(0, 40).map(e => { const on = d.items.some(x => x.itemType === e.type && x.itemId === e.id); return `<button type="button" class="pick${on ? ' added' : ''}" data-type="${e.type}" data-id="${esc(e.id)}"><span class="pick-ic">${icon(e.type === 'product' ? 'package' : 'box')}</span><span class="pick-txt"><b>${esc(nameOf(e.item))}</b><small>${e.item.code ? `<span class="mono">${esc(e.item.code)}</span> · ` : ''}${e.type === 'product' ? fmtMoney(Number(e.item.price) || 0) : typeLabel(e.type)}</small></span><span class="pick-add">${icon(on ? 'check' : 'plus')}</span></button>`; }).join('') || `<p class="muted pick-hint">${icon('info')}${t('noResults')}</p>`);
      $('#plLines', dr).innerHTML = d.items.map((x, i) => `<div class="line iv-line" data-i="${i}"><div class="line-name"><b>${esc(nameOf(itemData(x.itemType, x.itemId)))}</b><small class="muted">${typeLabel(x.itemType)}</small></div><label class="line-in"><small>${t('c.qty')}</small><input type="number" min="0" step="any" inputmode="decimal" value="${x.qty}"></label><button class="btn-icon sm danger" data-del aria-label="${t('delete')}">${icon('trash')}</button></div>`).join('') || `<p class="muted pick-hint">${icon('info')}${t('lk.pickOne')}</p>`;
    };
    drawIn();
    $('#plF', dr).addEventListener('input', e => { d.q = e.target.value; drawIn(); });
    $('#plPick', dr).addEventListener('click', e => { const b = e.target.closest('.pick'); if (!b) return; const i = d.items.findIndex(x => x.itemType === b.dataset.type && x.itemId === b.dataset.id); if (i >= 0) d.items.splice(i, 1); else d.items.push({ itemType: b.dataset.type, itemId: b.dataset.id, qty: 1 }); drawIn(); });
    $('#plLines', dr).addEventListener('input', e => { const l = e.target.closest('.line'); if (l) d.items[+l.dataset.i].qty = Number(e.target.value); });
    $('#plLines', dr).addEventListener('click', e => { if (e.target.closest('[data-del]')) { d.items.splice(+e.target.closest('.line').dataset.i, 1); drawIn(); } });
    const done = async x => { if (await save({ [v.key]: record(v, x) })) closeLayers(); };
    $('#plNone', dr).addEventListener('click', () => done({ none: true }));
    $('#plSave', dr).addEventListener('click', () => {
      const err = !d.items.length ? t('lk.pickOne') : d.items.some(x => !(x.qty > 0)) ? t('pu.needQty') : '';
      $('#plLErr', dr).textContent = err; if (err) { shake(dr); return; }
      done({ items: d.items });
    });
  }

  let deb;
  $('#plQ', view).addEventListener('input', e => { clearTimeout(deb); deb = setTimeout(() => { st.q = e.target.value.trim(); st.page = 1; draw(); }, 120); });
  $('#plAll', view).addEventListener('change', e => { slice.forEach(v => { if (v.sug && st.tab === 'todo') e.target.checked ? st.sel.add(v.key) : st.sel.delete(v.key); }); $$('[data-sel]', view).forEach(c => { c.checked = e.target.checked; }); drawSel(); });
  view.addEventListener('change', e => { if (e.target.dataset.sel == null) return; const k = e.target.closest('tr').dataset.k; e.target.checked ? st.sel.add(k) : st.sel.delete(k); drawSel(); });
  $('#plOkSel', view).addEventListener('click', async () => {
    const list = PL.vars.filter(v => st.sel.has(v.key) && v.sug && stateOf(v) === 'todo'); if (!list.length) return;
    st.sel.clear(); await save(Object.fromEntries(list.map(v => [v.key, record(v, { items: one(v.sug.e) })])));
  });
  view.addEventListener('click', e => {
    const pg = e.target.closest('[data-page]'); if (pg && !pg.disabled) { st.page = +pg.dataset.page; draw(); return; }
    const tab = e.target.closest('[data-tab]'); if (tab) { st.tab = tab.dataset.tab; st.page = 1; st.sel.clear(); draw(); return; }
    const b = e.target.closest('[data-pl]'); if (!b) return;
    const v = PL.vars.find(x => x.key === b.closest('tr').dataset.k); if (!v) return;
    ({ edit: () => edit(v), ok: () => save({ [v.key]: record(v, { items: one(v.sug.e) }) }), none: () => save({ [v.key]: record(v, { none: true }) }),
      back: () => save({ [v.key]: record(v, { skip: false }) }), clear: () => save({ [v.key]: v.skip ? record(v, { skip: false }) : null }) })[b.dataset.pl]();
  });

  const unsub = LIVE.watch(PL_PATHS, () => draw());
  draw();
  (async () => {
    try {
      const [cat] = await Promise.all([LIVE.platform('/catalog'), onlineFresh(), LIVE.whenLoaded(PL_PATHS)]);
      PL.cat = cat.catalog || cat; PL.err = false; plBuild(PL.cat); plSuggest(); ready = true;
    } catch (e) { PL.err = true; PL.cat = null; }
    draw();
  })();
  return () => { alive = false; unsub(); freshDrawer(false); };
};
