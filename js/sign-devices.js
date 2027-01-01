/* =====================================================================
   أجهزة التوقيع — signDevices/{id}: every phone that opened the driver signing link registers itself
   (the app at SIGN_URL writes kind, model, screen, online, lastSeenAt). Choosing a branch here writes
   branchId + branchName; the phone unlocks at once and signs only for that branch's orders.
   ===================================================================== */
LIVE_ROUTES.add('sign-devices');

PAGES['sign-devices'] = view => {
  const SIGN_URL = 'https://figsandolives.github.io/orders/sign/';
  const PATHS = ['signDevices', 'branches'];
  const st = (S.sd ||= { per: 10, page: 1 });
  let held = false, first = true;
  view.innerHTML = `
    ${pageHeader('sign-devices', '', t('sd.sub'))}
    <section class="card dv-cur" data-anim>
      <div class="dv-cur-head"><span class="ph-ic sm">${icon('signature')}</span><div><h2 class="card-t">${t('sd.link')}</h2><p class="muted">${t('sd.linkSub')}</p></div></div>
      <div class="sd-link"><b class="mono" dir="ltr">${SIGN_URL}</b><button class="btn btn-primary" data-sd="copy">${icon('copy')}<span>${t('sd.copy')}</span></button></div>
    </section>
    <section class="card table-card" data-anim>
      <div class="toolbar it-tools"><h2 class="card-t">${icon('signature')}<span>${t('sign-devices')}</span></h2><span class="tb-spacer"></span>${perHtml(st)}</div>
      <div class="table-wrap"><table class="dt it-table dv-table">
        <thead><tr><th>${t('sd.device')}</th><th>${t('dv.label')}</th><th>${t('c.status')}</th><th>${t('sd.lastSeen')}</th><th>${t('sd.branch')}</th><th class="act-col"></th></tr></thead>
        <tbody id="sdBody"></tbody></table></div>
      <footer class="pager" id="sdPager"></footer>
    </section>`;

  const devices = () => LIVE.cache.signDevices || {}, branches = () => LIVE.cache.branches || {};
  const title = d => [d.kind, d.model].filter(Boolean).join(' ') || t('sd.device');
  const when = ms => (ms ? new Date(ms).toLocaleString(S.lang === 'en' ? 'en-GB' : 'ar-KW', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '-');
  const opts = sel => `<option value="">${t('sd.pick')}</option>${Object.entries(branches()).filter(([, b]) => b).map(([id, b]) => `<option value="${esc(id)}" ${id === sel ? 'selected' : ''}>${esc(nameOf(b) || id)}</option>`).join('')}`;

  function draw() {
    const body = $('#sdBody', view); if (!body) return;
    if (!LIVE.loaded(PATHS)) { setHtml(body, skeletonRows(3, 6)); return; }
    if (view.contains(document.activeElement) && document.activeElement.matches('.dv-table input')) { held = true; return; }
    held = false;
    // Phones waiting for a branch first, then the ones open now
    const list = Object.entries(devices()).filter(([, d]) => d && d.firstSeenAt)
      .sort(([, a], [, b]) => !!a.branchId - !!b.branchId || !!b.online - !!a.online || Number(b.lastSeenAt || 0) - Number(a.lastSeenAt || 0));
    const pages = Math.max(1, Math.ceil(list.length / st.per)); if (st.page > pages) st.page = pages;
    setHtml($('#sdPager', view), pagerHtml(st, list.length));
    setHtml(body, list.length ? list.slice((st.page - 1) * st.per, st.page * st.per).map(([id, d], i) => `<tr data-id="${esc(id)}" class="${first ? 'row-in' : ''}" style="--r:${i}">
        <td data-label="${t('sd.device')}"><span class="cell-2"><b><bdi dir="ltr">${esc(title(d))}</bdi></b><small class="mono">${esc(id.slice(-6))} · ${esc(d.screen || '')}</small></span></td>
        <td data-label="${t('dv.label')}"><input class="dv-label" value="${esc(d.label || '')}" placeholder="${t('sd.labelHint')}" aria-label="${t('dv.label')}" autocomplete="off"></td>
        <td data-label="${t('c.status')}"><span class="badge tone-${!d.branchId ? 'warning' : d.online ? 'success' : 'neutral'}"><i></i>${t(!d.branchId ? 'sd.waiting' : d.online ? 'online' : 'offline')}</span></td>
        <td data-label="${t('sd.lastSeen')}">${esc(when(d.lastSeenAt))}</td>
        <td data-label="${t('sd.branch')}"><div class="select dv-br">${icon('chevDown')}<select data-f="branch" aria-label="${t('sd.branch')}">${opts(d.branchId || '')}</select></div></td>
        <td class="act-col"><div class="row-acts">${rowMenuBtn()}<button class="btn-icon sm danger" data-sd="delete" aria-label="${t('delete')}" data-tip="${t('delete')}">${icon('trash')}</button></div></td></tr>`).join('')
      : `<tr class="empty"><td colspan="6"><div class="empty-state">${icon('signature')}<b>${t('sd.none')}</b><small>${t('sd.noneSub')}</small></div></td></tr>`);
    first = false;
  }
  const failed = () => { toast(t('pm.saveFailed'), { tone: 'danger', ic: 'alert' }); draw(); };
  async function setBranch(id, branchId) {
    const b = branches()[branchId];
    try {
      await LIVE.update({ [`signDevices/${id}/branchId`]: b ? branchId : null, [`signDevices/${id}/branchName`]: b ? b.nameAr || b.name || b.nameEn : null });
      toast(t(b ? 'sd.activated' : 'sd.stopped'), b ? {} : { tone: 'danger' });
    } catch (e) { failed(); }
  }
  async function saveLabel(input) {
    const id = input.closest('tr').dataset.id, d = devices()[id], label = input.value.trim();
    if (!d || label === (d.label || '')) return;
    try { await LIVE.update({ [`signDevices/${id}/label`]: label || null }); toast(t('saved')); } catch (e) { failed(); }
  }
  async function remove(id) {
    const d = devices()[id]; if (!d) return;
    const ok = await confirmDialog({ title: t('dv.deleteQ'), body: `<div class="cf-sum"><div><small>${t('sd.device')}</small><b>${esc(d.label || title(d))}</b></div><div><small>${t('sd.branch')}</small><b>${esc(nameOf(branches()[d.branchId] || {}) || '-')}</b></div></div><p class="cf-note">${t('sd.deleteNote')}</p>`, ok: t('delete'), tone: 'danger', icon: 'trash' });
    if (!ok) return;
    try { await LIVE.update({ [`signDevices/${id}`]: null }); toast(t('deleted'), { tone: 'danger' }); } catch (e) { failed(); }
  }

  $('[data-per]', view).addEventListener('change', e => { st.per = +e.target.value; st.page = 1; draw(); });
  view.addEventListener('click', async e => {
    const pg = e.target.closest('[data-page]'); if (pg && !pg.disabled) { st.page = +pg.dataset.page; draw(); return; }
    const b = e.target.closest('[data-sd]'); if (!b) return;
    if (b.dataset.sd === 'copy') { try { await navigator.clipboard.writeText(SIGN_URL); toast(t('sd.copied')); } catch (x) { getSelection().selectAllChildren($('.sd-link b', view)); } return; }
    remove(b.closest('tr').dataset.id);
  });
  view.addEventListener('change', e => {
    const tr = e.target.closest('.dv-table tr[data-id]'); if (!tr) return;
    if (e.target.dataset.f === 'branch') setBranch(tr.dataset.id, e.target.value); else if (e.target.matches('.dv-label')) saveLabel(e.target);
  });
  view.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.dv-label')) e.target.blur(); });
  view.addEventListener('focusout', () => setTimeout(() => { if (held) draw(); }, 0));
  const unsub = LIVE.watch(PATHS, draw);
  draw();
  return () => { unsub(); freshDrawer(false); };
};
