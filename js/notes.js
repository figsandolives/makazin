/* =====================================================================
   الملاحظات — a note on any record, on every page that has a ⋯ menu.
   The menu gets «ترك ملاحظة / تعديل / حذف» by itself (openRowMenu in app.js asks NOTES.actions),
   and a noted row shows a thread from its first cell to a bubble in the page margin.
   Stored apart from the records at rowNotes/{page}/{record} = { text, by, at }, so saving or
   editing a record never touches its note. Production vouchers keep theirs where they already
   were: production/{id}/note.
   ===================================================================== */
const NOTES = (() => {
  const safeKey = s => String(s).replace(/[.#$\[\]\/%\u0000-\u001f\u007f]/g, '_');
  const ROW = '[data-note-id],[data-id],[data-cid],[data-rid],[data-pid]';

  /* A voucher split over several records keeps its note on the first one */
  function voucherId(id) {
    const all = LIVE.cache.production || {}, n = all[id] && all[id].productionNumber;
    if (!n) return id;
    for (const k in all) if (all[k] && all[k].productionNumber === n) return k;
    return id;
  }
  /* Which record a row stands for → where its note is kept */
  function pathOf(row) {
    const d = row.dataset;
    if (d.rid) return `production/${voucherId(d.rid)}/note`;
    if (S.route === 'production' && d.id) return `production/${d.id}/note`;
    const key = d.noteId ? d.noteId : d.pid ? `${d.pid}~${d.key || ''}` : d.id || (d.cid ? `c~${d.cid}` : '');
    return key ? `rowNotes/${S.route}/${safeKey(key)}` : null;
  }
  const noteAt = path => {
    const n = path && path.split('/').reduce((c, k) => (c && typeof c === 'object' ? c[k] : null), LIVE.cache);
    return n && String(n.text || '').trim() ? n : null;
  };
  const rowOf = el => { const r = el.closest(ROW); return r && r.closest('#view') ? r : null; };
  const firstCell = row => row.querySelector('td:not(.sel-col)') || row;
  function titleOf(row) {
    const c = firstCell(row), el = c.querySelector('b') || c;
    return t('nt.on').replace('{n}', () => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80) || '-');
  }

  /* ---------- dialogs ---------- */
  // A small dialog in the confirm layer; resolves with the clicked button's value
  function dialog(html, onKey) {
    return new Promise(resolve => {
      const wrap = $('#confirm'), prev = document.activeElement;
      wrap.innerHTML = `<div class="cf-backdrop" data-nx="close"></div><div class="cf note-cf" role="dialog" aria-modal="true" aria-labelledby="ncT">${html}</div>`;
      requestAnimationFrame(() => wrap.classList.add('open'));
      const done = v => { wrap.classList.remove('open'); document.removeEventListener('keydown', key, true); setTimeout(() => { wrap.innerHTML = ''; prev && prev.focus && prev.focus({ preventScroll: true }); }, 250); resolve(v); };
      const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } else if (onKey) onKey(e); };
      document.addEventListener('keydown', key, true);
      wrap.onclick = e => { const b = e.target.closest('[data-nx]'); if (b) done(b.dataset.nx === 'close' ? null : b.dataset.nx); };
    });
  }
  async function edit(path, title) {
    const cur = noteAt(path), box = $('#confirm');
    const p = dialog(`<span class="cf-ic tone-info">${icon('note')}</span>
      <h2 id="ncT">${t(cur ? 'iv.pr.editNote' : 'iv.pr.addNote')}</h2>
      <p class="note-for">${esc(title)}</p>
      <textarea class="note-ta" id="noteTa" rows="5" maxlength="1000" dir="auto" placeholder="${t('iv.pr.notePh')}">${esc(cur ? cur.text : '')}</textarea>
      <div class="cf-btns"><button class="btn btn-ghost" data-nx="close">${t('cancel')}</button><button class="btn btn-primary" data-nx="save">${icon(cur ? 'check' : 'plus')}<span>${t(cur ? 'iv.pr.noteSave' : 'iv.pr.noteAdd')}</span></button></div>`,
      e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('[data-nx="save"]', box).click(); } });
    let text = '';
    const ta = () => $('#noteTa', box);
    setTimeout(() => { const el = ta(); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 80);
    // Keep the text before the dialog clears; refuse an empty note without closing
    const grab = e => {
      const b = e.target.closest('[data-nx="save"]'); if (!b) return;
      text = (ta() ? ta().value : '').trim();
      if (!text) { e.stopImmediatePropagation(); toast(t('iv.pr.noteEmpty'), { tone: 'info', ic: 'info' }); shake($('.note-cf', box)); ta() && ta().focus(); }
    };
    box.addEventListener('click', grab, true);
    const v = await p;
    box.removeEventListener('click', grab, true);
    if (v !== 'save' || !text) return;
    try { await LIVE.update({ [path]: { text, by: me().name || null, at: LIVE.now() } }); toast(t('iv.pr.noteSaved'), { tone: 'success', ic: 'note' }); }
    catch (e) { toast(t('pm.saveFailed'), { tone: 'danger', ic: 'alert' }); }
  }
  function show(path, title) {
    const n = noteAt(path); if (!n) return;
    dialog(`<span class="cf-ic tone-info">${icon('note')}</span>
      <h2 id="ncT">${esc(title)}</h2>
      <blockquote class="note-text" dir="auto">${esc(n.text)}</blockquote>
      <p class="note-meta">${icon('user')}<span>${esc(n.by || '-')}</span>${n.at ? `<span class="sep">·</span><span class="date">${fmtDateTime(n.at)}</span>` : ''}</p>
      <div class="cf-btns one"><button class="btn btn-primary" data-nx="close">${t('iv.pr.noteOk')}</button></div>`);
    setTimeout(() => { const b = $('#confirm [data-nx="close"].btn'); b && b.focus(); }, 80);
  }
  async function remove(path) {
    const n = noteAt(path); if (!n) return;
    const ok = await confirmDialog({ title: t('iv.pr.noteDelQ'), body: `<blockquote class="note-text sm" dir="auto">${esc(n.text)}</blockquote>`, ok: t('delete'), tone: 'danger', icon: 'trash' });
    if (!ok) return;
    try { await LIVE.update({ [path]: null }); toast(t('iv.pr.noteDeleted'), { tone: 'danger' }); }
    catch (e) { toast(t('pm.saveFailed'), { tone: 'danger', ic: 'alert' }); }
  }

  /* Buttons the ⋯ menu adds for this row (never put in the page: they only feed the menu) */
  function actions(menuBtn) {
    const row = LIVE_ROUTES.has(S.route) ? rowOf(menuBtn) : null, path = row && pathOf(row);
    if (!path) return [];
    const has = !!noteAt(path), title = titleOf(row);
    const mk = (ic, label, fn, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.innerHTML = icon(ic); b._menuOnly = true;
      b.addEventListener('click', fn);
      return b;
    };
    return [mk('note', t(has ? 'iv.pr.editNote' : 'iv.pr.addNote'), () => edit(path, title)),
      ...(has ? [mk('trash', t('iv.pr.delNote'), () => remove(path), 'danger')] : [])];
  }

  /* ---------- the thread and its bubble ---------- */
  function mount(view) {
    if (!LIVE_ROUTES.has(S.route)) return () => {};
    view.classList.add('note-host');
    const layer = document.createElement('div');
    layer.className = 'note-layer';
    view.appendChild(layer);
    let timer = 0, settle = 0, rows = [], last = '', seen = new Set();

    function place() {
      timer = 0;
      if (!view.isConnected) return;
      const vr = view.getBoundingClientRect(), rtl = document.documentElement.dir === 'rtl', shown = new Set();
      rows = [];
      const html = $$('.rm-btn', view).map(btn => {
        const row = rowOf(btn), path = row && pathOf(row);
        if (!path || !noteAt(path)) return '';
        const rr = row.getBoundingClientRect(); if (!rr.width) return '';
        shown.add(path);
        const cls = seen.has(path) ? '' : ' in', i = rows.push({ row, path }) - 1;
        const open = `data-note="${i}" aria-label="${t('iv.pr.noteOpen')}" data-tip="${t('iv.pr.noteOpen')}"><i class="note-line"></i><span class="note-bub">${icon('note')}<b class="note-dot"></b></span></button>`;
        // Folder tiles have no margin beside them: the bubble sits on the tile's corner
        if (!row.matches('tr')) return `<button type="button" class="note-pin corner${cls}" style="top:${Math.round(rr.top - vr.top + 2)}px;inset-inline-start:${Math.round((rtl ? vr.right - rr.right : rr.left - vr.left) - 8)}px" ${open}`;
        const wrap = row.closest('.table-wrap'), card = row.closest('.card') || wrap || row;
        const wr = (wrap || card).getBoundingClientRect(), cr = card.getBoundingClientRect();
        const range = document.createRange(); range.selectNodeContents(row.querySelector('td'));
        // Sideways from the cell's contents, level with the middle of the cell itself
        const nr = range.getBoundingClientRect(), td = row.querySelector('td').getBoundingClientRect(), cy = td.top + td.height / 2;
        if (!nr.width || nr.left < wr.left - 1 || nr.right > wr.right + 1 || cy < wr.top || cy > wr.bottom) return '';
        const edge = Math.max(0, rtl ? vr.right - cr.right : cr.left - vr.left);
        // Free margin beside the card: the bubble sits in its middle; with too little room it stays on the card's edge
        const out = Math.round(edge >= 36 ? Math.min(Math.max(32, edge / 2 + 15), edge - 4, 48) : Math.max(0, edge - 2));
        const len = Math.max(0, Math.round((rtl ? cr.right - nr.right : nr.left - cr.left) - 6));
        return `<button type="button" class="note-pin${cls}" style="top:${Math.round(cy - vr.top)}px;--at:${Math.round(edge)}px;--len:${len}px;--out:${out}px" ${open}`;
      }).join('');
      // Known notes don't replay their entrance while the page is redrawn or scrolled
      if (html !== last) { layer.innerHTML = html; last = html; }
      seen = shown;
    }
    const soon = () => { if (!timer) timer = setTimeout(place, 50); };
    // Rows and cards rise in when drawn: place again once they settle
    const drawn = () => { soon(); clearTimeout(settle); settle = setTimeout(place, 700); };
    const mo = new MutationObserver(list => { if (list.some(m => m.target !== layer && !layer.contains(m.target))) drawn(); });
    mo.observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    const ro = window.ResizeObserver ? new ResizeObserver(soon) : null;
    ro && ro.observe(view);
    view.addEventListener('scroll', soon, { passive: true, capture: true });
    addEventListener('resize', soon);
    layer.addEventListener('click', e => {
      const pin = e.target.closest('[data-note]'); if (!pin) return;
      e.stopPropagation();
      const x = rows[+pin.dataset.note]; if (x) show(x.path, titleOf(x.row));
    });
    const unsub = LIVE.watch(['rowNotes'], drawn);
    drawn();
    return () => { unsub(); mo.disconnect(); ro && ro.disconnect(); removeEventListener('resize', soon); clearTimeout(timer); clearTimeout(settle); layer.remove(); };
  }

  return { actions, mount };
})();
