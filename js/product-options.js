/* خيارات المنتج — the options section of the product form (catalog.js openForm).
   Saved as products/{id}/optionGroups; the cashier (cashier-options.js) shows them as boxes when the product is picked:
   [{ id, nameAr, nameEn, kind: one|many|size|fill, required,
      items: [{ id, nameAr, nameEn, price, pieces (size), sec/secEn, once (fill), bySize: {sizeId: price} }] }]
   bySize: on a filling it is the size's whole price with that filling; on one/many it is the rise for that size.
   No groups = the product goes straight on the invoice. */
Object.assign(I18N.ar, {
  'opt.title': 'خيارات المنتج', 'opt.hint': 'تطلع للكاشير بمربعات لما يختار المنتج. بدون خيارات ينضاف المنتج للفاتورة على طول.',
  'opt.add': 'إضافة خيارات', 'opt.addMore': 'إضافة قسم خيارات ثاني', 'opt.group': 'عنوان القسم', 'opt.groupEn': 'العنوان بالإنجليزي', 'opt.kind': 'طريقة الاختيار',
  'opt.one': 'اختيار واحد', 'opt.many': 'أكثر من اختيار', 'opt.size': 'حجم وكمية', 'opt.fill': 'حشوات تتوزع على عدد الحبات',
  'opt.required': 'لازم يختار', 'opt.rmGroup': 'حذف القسم', 'opt.item': 'الخيار', 'opt.itemEn': 'بالإنجليزي', 'opt.pieces': 'عدد الحبات', 'opt.sec': 'المجموعة',
  'opt.price': 'السعر', 'opt.rise': 'زيادة السعر', 'opt.addItem': 'إضافة خيار', 'opt.once': 'الزيادة تنحسب مرة وحدة مع باقي الحشوات المعلّمة', 'opt.bySize': 'سعر الحجم مع هذه الحشوة', 'opt.set': 'محدد', 'opt.riseBySize': 'زيادة مختلفة حسب الحجم', 'opt.up': 'قدّم القسم', 'opt.down': 'أخّر القسم',
  'opt.basePrice': 'السعر الأساسي (تنضاف عليه أسعار الخيارات)', 'opt.needGroup': 'اكتب عنوان القسم', 'opt.needItem': 'اكتب اسم الخيار', 'opt.noItems': 'القسم ما فيه خيارات',
  'o.optManual': 'هذا المنتج له خيارات: اكتب سعره، واكتب الحجم والحشوات في ملاحظة الصنف'
});
Object.assign(I18N.en, {
  'opt.title': 'Product options', 'opt.hint': 'The cashier sees them as boxes when picking the product. Without options the product goes straight on the invoice.',
  'opt.add': 'Add options', 'opt.addMore': 'Add another options section', 'opt.group': 'Section title (Arabic)', 'opt.groupEn': 'Section title (English)', 'opt.kind': 'How to choose',
  'opt.one': 'One choice', 'opt.many': 'Several choices', 'opt.size': 'Size and quantity', 'opt.fill': 'Fillings shared over the pieces',
  'opt.required': 'Must choose', 'opt.rmGroup': 'Delete section', 'opt.item': 'Option (Arabic)', 'opt.itemEn': 'Option (English)', 'opt.pieces': 'Pieces', 'opt.sec': 'Group',
  'opt.price': 'Price', 'opt.rise': 'Price increase', 'opt.addItem': 'Add option', 'opt.once': 'Count this increase once with the other ticked fillings', 'opt.bySize': 'Size price with this filling', 'opt.set': 'set', 'opt.riseBySize': 'Different increase per size', 'opt.up': 'Move section up', 'opt.down': 'Move section down',
  'opt.basePrice': 'Base price (option prices are added)', 'opt.needGroup': 'Write the section title', 'opt.needItem': 'Write the option name', 'opt.noItems': 'This section has no options',
  'o.optManual': 'This product has options: write its price, and the size and fillings in the item note'
});

const optList = v => (Array.isArray(v) ? v : Object.values(v || {})).filter(Boolean);
const hasOptions = p => optList(p && p.optionGroups).length > 0;

/* Draws the editor in box. onCount(n) is told the number of groups, for the price label. */
function optionsEditor(box, saved, onCount) {
  const KINDS = ['one', 'many', 'size', 'fill'];
  const newId = () => 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const groups = JSON.parse(JSON.stringify(optList(saved))).map(g => ({ ...g, items: optList(g.items) }));
  const openRows = new Set();
  const sizes = () => groups.find(g => g.kind === 'size');
  const at = path => { const ks = path.split('.'), k = ks.pop(); return [ks.reduce((o, x) => (o[x] ??= {}), groups), k]; };
  const inp = (path, label, v, attr = '') => `<div class="field"><label for="opt-${path}">${label}</label><input id="opt-${path}" data-of="${path}" value="${esc(v ?? '')}" autocomplete="off" ${attr}><small class="err"></small></div>`;
  const money = 'type="number" inputmode="decimal" step="any" min="0" dir="ltr"';

  function row(g, gi, it, ii) {
    const b = `${gi}.items.${ii}`, sz = sizes(), fill = g.kind === 'fill';
    return `<div class="opt-row">
      <div class="opt-cols">${inp(b + '.nameAr', t('opt.item'), it.nameAr, 'dir="rtl"')}${inp(b + '.nameEn', t('opt.itemEn'), it.nameEn, 'dir="ltr"')}
        ${g.kind === 'size' ? inp(b + '.pieces', t('opt.pieces'), it.pieces ?? 1, 'type="number" min="1" step="1" dir="ltr"') : ''}${fill ? inp(b + '.sec', t('opt.sec'), it.sec) : ''}
        ${inp(b + '.price', t(g.kind === 'size' ? 'opt.price' : 'opt.rise'), it.price ?? 0, money)}
        <button type="button" class="chip-x" data-orm="${gi}.${ii}" aria-label="${t('delete')} ${esc(it.nameAr || '')}">${icon('x')}</button></div>
      ${fill ? `<label class="check-line"><input type="checkbox" data-once="${gi}.${ii}" ${it.once ? 'checked' : ''}> ${t('opt.once')}</label>` : ''}
      ${g.kind !== 'size' && sz ? `<details data-row="${esc(it.id)}" ${openRows.has(it.id) ? 'open' : ''}><summary>${t(fill ? 'opt.bySize' : 'opt.riseBySize')}${Object.values(it.bySize || {}).some(v => v !== '' && v != null) ? ` (${t('opt.set')})` : ''}</summary>
        <div class="form-grid">${sz.items.map(s => inp(`${b}.bySize.${s.id}`, esc(nameOf(s) || t('opt.item')), it.bySize?.[s.id], `${money} placeholder="${esc((fill ? s.price : it.price) ?? 0)}"`)).join('')}</div></details>` : ''}
    </div>`;
  }
  function draw(focus) {
    const sz = sizes();
    box.innerHTML = `<h3>${t('opt.title')}</h3><p class="hint">${t('opt.hint')}</p>${groups.map((g, gi) => `
      <section class="opt-group"><div class="opt-gh"><div class="form-grid">${inp(`${gi}.nameAr`, t('opt.group'), g.nameAr, 'dir="rtl"')}${inp(`${gi}.nameEn`, t('opt.groupEn'), g.nameEn, 'dir="ltr"')}
        <div class="field"><label for="optk-${gi}">${t('opt.kind')}</label><div class="select"><select id="optk-${gi}" data-native data-kind="${gi}">${KINDS.map(k => `<option value="${k}" ${k === g.kind ? 'selected' : ''} ${k === 'size' && sz && sz !== g ? 'disabled' : ''}>${t('opt.' + k)}</option>`).join('')}</select>${icon('chevDown')}</div></div></div>
        <div class="opt-gt"><label class="check-line"><input type="checkbox" data-req="${gi}" ${g.required ? 'checked' : ''}> ${t('opt.required')}</label><span class="opt-move"><button type="button" class="btn btn-ghost btn-sm" data-omv="${gi}.-1" ${gi ? '' : 'disabled'}>↑ <span>${t('opt.up')}</span></button><button type="button" class="btn btn-ghost btn-sm" data-omv="${gi}.1" ${gi < groups.length - 1 ? '' : 'disabled'}>↓ <span>${t('opt.down')}</span></button></span><button type="button" class="btn btn-ghost btn-sm" data-org="${gi}">${icon('trash')}<span>${t('opt.rmGroup')}</span></button></div></div>
        ${g.items.map((it, ii) => row(g, gi, it, ii)).join('')}
        <button type="button" class="btn btn-soft btn-sm" data-oadd="${gi}">${icon('plus')}<span>${t('opt.addItem')}</span></button></section>`).join('')}
      <button type="button" class="btn btn-soft" data-ogadd>${icon('plus')}<span>${t(groups.length ? 'opt.addMore' : 'opt.add')}</span></button>`;
    onCount && onCount(groups.length);
    if (focus) { const f = box.querySelector(`[data-of="${focus}"]`); f && f.focus(); }
  }
  box.addEventListener('input', e => {
    const f = e.target.dataset.of; if (!f) return;
    const [o, k] = at(f);
    o[k] = e.target.type !== 'number' ? e.target.value : e.target.value === '' ? '' : Math.max(0, Number(e.target.value) || 0);
    const w = e.target.closest('.field'); w.classList.remove('invalid'); w.querySelector('.err').textContent = '';
  });
  box.addEventListener('change', e => {
    const d = e.target.dataset;
    if (d.kind) { groups[d.kind].kind = e.target.value; draw(); }
    else if (d.req) groups[d.req].required = e.target.checked;
    else if (d.once) { const [g, i] = d.once.split('.'), it = groups[g].items[i]; if (e.target.checked) it.once = 'shared'; else delete it.once; }
  });
  box.addEventListener('toggle', e => { const id = e.target.dataset.row; if (id) e.target.open ? openRows.add(id) : openRows.delete(id); }, true);
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.orm) { const [g, i] = d.orm.split('.'); groups[g].items.splice(+i, 1); draw(); }
    else if (d.omv) { const [g, by] = d.omv.split('.').map(Number); groups.splice(g + by, 0, groups.splice(g, 1)[0]); draw(); }
    else if (d.org) { groups.splice(+d.org, 1); draw(); }
    else if (d.oadd) {
      // A new filling starts with the group and size prices of the one before it
      const g = groups[d.oadd], prev = g.items[g.items.length - 1];
      g.items.push({ id: newId(), nameAr: '', nameEn: '', price: 0, ...(g.kind === 'size' ? { pieces: 1 } : {}),
        ...(g.kind === 'fill' && prev ? { sec: prev.sec || '', secEn: prev.secEn || '', bySize: { ...(prev.bySize || {}) } } : {}) });
      draw(`${d.oadd}.items.${g.items.length - 1}.nameAr`);
    } else if ('ogadd' in d) { groups.push({ id: newId(), nameAr: '', nameEn: '', kind: 'one', required: true, items: [{ id: newId(), nameAr: '', nameEn: '', price: 0 }] }); draw(`${groups.length - 1}.nameAr`); }
  });
  draw();

  const fail = (path, msg) => { const f = box.querySelector(`[data-of="${path}"]`), w = f.closest('.field'); w.classList.add('invalid'); w.querySelector('.err').textContent = msg; f.focus(); return false; };
  return {
    check() {
      for (const [gi, g] of groups.entries()) {
        if (!String(g.nameAr || '').trim()) return fail(`${gi}.nameAr`, t('opt.needGroup'));
        if (!g.items.length) return fail(`${gi}.nameAr`, t('opt.noItems'));
        const i = g.items.findIndex(it => !String(it.nameAr || '').trim());
        if (i >= 0) return fail(`${gi}.items.${i}.nameAr`, t('opt.needItem'));
      }
      return true;
    },
    // Only the fields that belong to each kind are saved
    value() {
      const sizeIds = new Set((sizes()?.items || []).map(s => s.id));
      const txt = v => String(v || '').trim();
      return groups.length ? groups.map(g => ({ id: g.id, nameAr: txt(g.nameAr), nameEn: txt(g.nameEn), ...(g.nameTe ? { nameTe: g.nameTe, nameTeEn: g.nameTeEn || '' } : {}), kind: g.kind, required: !!g.required,
        items: g.items.map(it => {
          const by = Object.entries(it.bySize || {}).filter(([k, v]) => sizeIds.has(k) && v !== '' && v != null);
          return { id: it.id, nameAr: txt(it.nameAr), nameEn: txt(it.nameEn), ...(it.nameTe ? { nameTe: it.nameTe, nameTeEn: it.nameTeEn || '' } : {}), price: Number(it.price) || 0,
            ...(g.kind === 'size' ? { pieces: Math.max(1, Math.round(Number(it.pieces) || 1)) } : {}),
            ...(g.kind === 'fill' ? { ...(txt(it.sec) ? { sec: txt(it.sec), secEn: txt(it.secEn) } : {}), ...(it.once ? { once: it.once } : {}) } : {}),
            ...(g.kind !== 'size' && by.length ? { bySize: Object.fromEntries(by.map(([k, v]) => [k, Number(v) || 0])) } : {}) };
        }) })) : null;
    }
  };
}
