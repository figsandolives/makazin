/* تحديث سندات الصرف السابقة — «order» vouchers saved before their invoice was checked.
   A manager sees a bar on the issue page while there are any, previews the change, then applies it once:
   - online invoice: the voucher takes its stock now, except the lines whose item was counted at that
     branch after the voucher (the count already found it gone) — those are marked noStock
   - cashier invoice: only labelled, the sale took the stock
   - invoice not found or cancelled: left as it is
   Every voucher handled gets invoiceChecked, so none is ever taken twice. */

const IU_PATHS = ['stockIssue', 'inventoryCount', 'orders', 'products', 'stockMaterials', 'branches', 'storageLocations', 'production', 'units'];
const iuPending = () => Object.values(LIVE.cache.stockIssue || {}).filter(r => r && r.issueType === 'order' && !r.invoiceChecked).length;

function issueUpdateBar(view, page) {
  const off = page();
  if (me().role !== 'manager') return off;
  const bar = document.createElement('div');
  view.insertBefore(bar, view.querySelector('.kpis'));
  const draw = () => {
    const n = LIVE.complete(['stockIssue']) ? iuPending() : 0;
    setHtml(bar, n ? `<p class="note-box">${icon('info')}<span>${t('iv.up.bar').replace('{n}', fmtNum(n))}</span><span class="tb-spacer"></span><button type="button" class="btn btn-primary" data-iu>${icon('eye')}<span>${t('iv.up.open')}</span></button></p>` : '');
  };
  bar.addEventListener('click', e => { if (e.target.closest('[data-iu]')) issueUpdateOpen(); });
  const unsub = LIVE.watch(['stockIssue'], draw);
  LIVE.whenLoaded(['stockIssue']).then(draw);
  draw();
  return () => { unsub(); off && off(); };
}

/* What the update would do with the data as it is: {up, online, cashier, left, items, counted} */
function issueUpdatePlan() {
  const main = mainBranch(), sales = new Map(), online = onlineNoIdx();
  Object.entries(LIVE.cache.orders || {}).forEach(([id, o]) => {
    if (!o || typeof o !== 'object') return;
    new Set([o.invoiceNumber, o.orderNumber].map(v => (v == null || v === '' ? null : issueNo(v))).filter(x => x && !x.letter).map(x => x.num)).forEach(n => { if (!sales.has(n)) sales.set(n, []); sales.get(n).push({ id, ...o }); });
  });
  // When each item was last counted at each branch
  const lastCount = new Map();
  Object.values(LIVE.cache.inventoryCount || {}).forEach(c => { if (c) ivItems(c).forEach(it => { const k = `${keyOf(it)}@${c.branchId}`; lastCount.set(k, Math.max(lastCount.get(k) || 0, Number(c.createdAt) || 0)); }); });

  const up = {}, moves = [], items = new Map(), out = { up, online: 0, cashier: 0, left: [], counted: 0, items: [] };
  Object.entries(LIVE.cache.stockIssue || {}).forEach(([id, r]) => {
    if (!r || r.issueType !== 'order' || r.invoiceChecked) return;
    const path = `stockIssue/${id}`, no = issueNo(r.invoiceNumber || '');
    up[`${path}/invoiceChecked`] = true;
    if (r.invoiceSource === 'online') return; // already took its stock when saved
    const x = no ? issuePick(r.invoiceNumber, Number(r.createdAt) || 0, sales.get(no.num) || [], online.get(no.num) || []) : { state: 'missing' };
    if (x.state !== 'ok') { out.left.push({ num: r.issueNumber, inv: r.invoiceNumber, at: r.createdAt, why: x.state }); return; }
    up[`${path}/invoiceSource`] = x.source;
    if (x.source === 'cashier') { out.cashier++; return; }
    out.online++;
    if (String(r.invoiceNumber) !== x.number) { up[`${path}/invoiceNumber`] = x.number; up[`${path}/invoiceNumberTyped`] = r.invoiceNumber; }
    const branch = r.branchId || main, take = [];
    Object.entries(r.items || {}).forEach(([i, raw]) => {
      if (!raw) return;
      const it = ivItems({ items: [raw] })[0];
      if (!itemData(it.itemType, it.itemId)) return;
      if ((lastCount.get(`${keyOf(it)}@${branch}`) || 0) > (Number(r.createdAt) || 0)) { up[`${path}/items/${i}/noStock`] = true; out.counted++; return; }
      take.push(raw);
      const k = `${keyOf(it)}@${branch}`, g = items.get(k) || { type: it.itemType, id: it.itemId, branch, qty: 0 };
      g.qty += it.qty; items.set(k, g);
    });
    moves.push(movesAt({ ...r, items: take }, branch, -1));
  });
  Object.entries(mergeMoves(...moves)).forEach(([p, q]) => { if (Math.abs(q) > 1e-9) up[p] = LIVE.increment(q); });
  out.items = [...items.values()].map(g => { const item = itemData(g.type, g.id), now = stockAt(item, g.branch); return { ...g, name: nameOf(item) || arName(item), now, after: now - g.qty }; }).sort((a, b) => b.qty - a.qty);
  return out;
}

async function issueUpdateOpen() {
  const dr = freshDrawer(true);
  const shell = (body, foot = '') => {
    dr.innerHTML = `<header class="dr-head"><span class="ph-ic sm">${icon('out')}</span><div><h2 id="drawerTitle">${t('iv.up.title')}</h2><p>${t('iv.up.sub')}</p></div>
      <button class="btn-icon" data-close aria-label="${t('close')}">${icon('x')}</button></header><div class="dr-body">${body}</div>
      <footer class="dr-foot iv-foot"><button class="btn btn-ghost" data-close>${t('cancel')}</button><span class="tb-spacer"></span>${foot}</footer>`;
  };
  shell(`<div class="empty-state">${icon('clock')}<b>${t('iv.up.loading')}</b></div>`);
  openLayer('#drawer');
  LIVE.watch(IU_PATHS, () => {});
  const read = async () => {
    await Promise.all([LIVE.whenLoaded(IU_PATHS), onlineFresh()]);
    if (OO.error) throw new Error('online');
    // The copy on this device may be behind for a moment: vouchers and counts straight from the server
    const [iss, cnt] = await Promise.all([LIVE.fresh('stockIssue'), LIVE.fresh('inventoryCount')]);
    LIVE.cache.stockIssue = iss; LIVE.cache.inventoryCount = cnt;
    return issueUpdatePlan();
  };
  const sign = p => JSON.stringify([p.online, p.cashier, p.counted, p.items.map(g => [g.id, g.branch, g.qty])]);
  let plan, busy = false;
  const show = () => {
    const neg = plan.items.filter(g => g.after < -1e-9).length, num = v => `<bdi dir="ltr">${qtyFmt(v)}</bdi>`;
    shell(`<div class="info-grid three">${[['online', fmtNum(plan.online)], ['cashier', fmtNum(plan.cashier)], ['left', fmtNum(plan.left.length)], ['qty', qtyFmt(plan.items.reduce((s, g) => s + g.qty, 0))]].map(([k, v]) => `<div><small>${t(`iv.up.${k}`)}</small><b>${v}</b></div>`).join('')}</div>
      ${plan.counted ? `<p class="note-box">${icon('clipcheck')}<span>${t('iv.up.counted').replace('{n}', fmtNum(plan.counted))}</span></p>` : ''}
      ${neg ? `<p class="note-box warn-box">${icon('alert')}<span>${t('iv.up.neg').replace('{n}', fmtNum(neg))}</span></p>` : ''}
      <div class="dr-items" style="max-height:none;flex:none"><table class="dt compact"><thead><tr><th>${t('c.name')}</th><th class="end">${t('iv.up.now')}</th><th class="end">${t('iv.up.take')}</th><th class="end">${t('iv.up.after')}</th></tr></thead>
        <tbody>${plan.items.map(g => `<tr><td data-label="${t('c.name')}"><b>${esc(g.name)}</b></td><td class="end num" data-label="${t('iv.up.now')}">${num(g.now)}</td><td class="end num" data-label="${t('iv.up.take')}">${num(g.qty)}</td><td class="end num" data-label="${t('iv.up.after')}"><b class="${g.after < -1e-9 ? 'neg' : ''}">${num(g.after)}</b></td></tr>`).join('')}</tbody></table></div>
      ${plan.left.length ? `<p class="note-box">${icon('info')}<span>${t('iv.up.leftNote')} ${plan.left.map(x => `#${esc(x.num ?? '-')} (${esc(x.inv || '—')})`).join('، ')}</span></p>` : ''}`,
      `<button class="btn btn-primary" id="iuGo">${icon('check')}<span>${t('iv.up.apply')}</span></button>`);
    $('#iuGo', dr).addEventListener('click', apply);
  };
  const LOCK = 'meta/issueUpdateLock';
  async function apply() {
    if (busy) return;
    if (!await confirmDialog({ title: t('iv.up.ask'), body: `<p class="cf-note">${t('iv.up.askNote')}</p>`, ok: t('iv.up.apply'), icon: 'out' })) return;
    busy = true; $('#iuGo', dr).classList.add('loading');
    const mine = `${LIVE.deviceId()}-${Date.now()}`;
    let locked = false;
    try {
      // One device at a time: a second one would take the same stock again
      const res = await LIVE.transaction(LOCK, c => (c && Date.now() - Number(c.at || 0) < 5 * 60000 ? undefined : { id: mine, at: Date.now() }));
      locked = !!(res && res.committed && (res.snapshot.val() || {}).id === mine);
      if (!locked) { toast(t('iv.up.busy'), { tone: 'info', ic: 'info' }); return; }
      const next = await read();
      if (sign(next) !== sign(plan)) { plan = next; show(); toast(t('iv.up.changed'), { tone: 'info', ic: 'info' }); return; }
      await LIVE.update(withBatchSeed({ ...next.up, [LOCK]: null }));
      locked = false;
      toast(t('iv.up.done')); closeLayers();
    } catch (e) {
      // The lock stays: if the answer was lost after the server saved, a quick retry must not run beside it
      locked = false;
      toast(t(e.message === 'online' ? 'iv.up.noOnline' : 'pm.saveFailed'), { tone: 'danger', ic: 'alert' });
    } finally {
      if (locked) LIVE.update({ [LOCK]: null }).catch(() => {});
      busy = false; const b = $('#iuGo', dr); if (b) b.classList.remove('loading');
    }
  }
  try { plan = await read(); show(); }
  catch (e) { shell(`<div class="empty-state">${icon('alert')}<b>${t(e.message === 'online' ? 'iv.up.noOnline' : 'pm.saveFailed')}</b></div>`); }
}
