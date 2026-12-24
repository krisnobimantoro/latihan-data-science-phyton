// Komponen tampilan yang dipakai bersama: aksi klik, lembar (dialog), formulir, pemilih, dan toast.
import { icon } from './icons.js';
import { addDays, fmtMoney, formatAmountInput, html, parseAmount, today } from './util.js';

// ---------- Aksi klik ----------
// Tombol cukup ditulis <button data-act="nama" data-id="...">; fungsinya didaftarkan lewat onAction.
const actions = {};
export const onAction = (map) => Object.assign(actions, map);
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  const fn = el && !el.disabled && actions[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset, el); }
});

// ---------- Lembar ----------
export function openSheet({ title, body, wide = false, modal = false, onClose }) {
  const dlg = document.createElement('dialog');
  dlg.className = `sheet${wide ? ' wide' : ''}`;
  dlg.setAttribute('aria-label', title);
  dlg.innerHTML = html`<div class="sheet-inner">
    <header class="sheet-head"><h2>${title}</h2><button type="button" class="icon-btn" data-close aria-label="Tutup">${icon('close')}</button></header>
    <div class="sheet-body">${body}</div></div>`;
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || (e.target === dlg && !modal)) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
export const anySheetOpen = () => !!document.querySelector('dialog[open]');

// Menampilkan pilihan tombol; hasilnya nilai tombol yang ditekan, atau null bila ditutup.
export function choose({ title, text = '', choices }) {
  return new Promise((resolve) => {
    let answer = null;
    const dlg = openSheet({
      title, onClose: () => resolve(answer),
      body: html`${text && html`<p class="sheet-text">${text}</p>`}<div class="stack">${choices.map((c) => html`<button type="button" class="btn ${c.style || ''}" data-value="${c.value}">${c.icon && icon(c.icon)}${c.label}</button>`)}</div>`,
    });
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-value]');
      if (b) { answer = b.dataset.value; dlg.close(); }
    });
  });
}
export const confirmSheet = async ({ title, text, ok, danger = true }) =>
  (await choose({ title, text, choices: [{ value: 'ya', label: ok, style: danger ? 'danger' : 'primary' }, { value: '', label: 'Batal' }] })) === 'ya';

// ---------- Toast ----------
let toastTimer;
export function toast(message, action) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = html`<span>${message}</span>${action && html`<button type="button">${action.label}</button>`}`;
  if (action) el.querySelector('button').onclick = () => { el.remove(); action.run(); };
  if ('popover' in el) el.popover = 'manual';
  document.body.append(el);
  el.showPopover?.(); // supaya tampil di atas dialog
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), action ? 7000 : 3500);
}

// ---------- Pemilih ----------
// options: [{ value, label, icon, sub, meta, group }]. layout: 'list' atau 'chips'.
export function pick({ title, options, selected, empty, layout = 'list', onCreate, createLabel }) {
  return new Promise((resolve) => {
    let answer;
    const btn = (o) => html`<button type="button" class="${layout === 'chips' ? 'choice-chip' : 'choice'}${o.child ? ' child' : ''}" data-value="${o.value}" aria-pressed="${String(o.value === selected)}">
      <span class="emoji">${o.icon}</span><span class="grow">${o.label}${o.sub && html`<small>${o.sub}</small>`}</span>${o.meta && html`<span class="meta">${o.meta}</span>`}</button>`;
    const groups = [];
    for (const o of options) {
      if (!groups.length || groups.at(-1).name !== o.group) groups.push({ name: o.group, items: [] });
      groups.at(-1).items.push(o);
    }
    const dlg = openSheet({
      title, onClose: () => resolve(answer),
      body: html`${options.length > 12 && html`<label class="search">${icon('search', 18)}<input type="search" placeholder="Cari" aria-label="Cari pilihan"></label>`}
        ${empty && html`<button type="button" class="choice" data-value="" aria-pressed="${String(!selected)}"><span class="emoji">–</span><span class="grow">${empty}</span></button>`}
        ${groups.map((g) => html`<div class="choice-group ${layout}">${g.name === 'sering' && html`<small class="group-label">Sering dipakai</small>`}${g.items.map(btn)}</div>`)}
        ${!options.length && !onCreate && html`<p class="sheet-text">Belum ada pilihan.</p>`}
        ${onCreate && html`<button type="button" class="btn" data-create>${icon('plus')}${createLabel}</button>`}`,
    });
    dlg.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      dlg.querySelectorAll('.choice-group [data-value]').forEach((b) => { b.hidden = !b.textContent.toLowerCase().includes(q); });
    });
    dlg.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-value]');
      if (b) { answer = b.dataset.value; dlg.close(); return; }
      if (e.target.closest('[data-create]')) {
        const id = await onCreate();
        if (id) { answer = id; dlg.close(); }
      }
    });
    dlg.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
  });
}

const EMOJI = '💵 🏦 💳 📱 👛 🪙 💰 🐷 🍜 🍚 🍗 ☕ 🧋 🥬 🍎 🍰 🛒 🛍️ 👕 👟 💄 💇 🛵 🚗 ⛽ 🅿️ 🚕 🚌 🚆 ✈️ 🔧 🏠 💡 🚿 🔥 📶 📺 🧾 🛋️ 🧹 💊 🏥 🦷 🏋️ ⚽ 🎓 📚 ✏️ 💻 🎬 🎮 🎵 📷 🏝️ ⛺ 🎉 🎁 💍 👪 👶 🐱 🌱 🕌 🙏 💼 🏪 📈 🤝 ⚖️ 📦 ⭐'.split(' ');
function pickIcon(selected) {
  return new Promise((resolve) => {
    let answer;
    const dlg = openSheet({
      title: 'Pilih ikon', onClose: () => resolve(answer),
      body: html`<label class="field"><span class="label">Atau ketik emoji lain</span><input type="text" maxlength="16" placeholder="Emoji"></label>
        <div class="emoji-grid">${EMOJI.map((e) => html`<button type="button" data-value="${e}" aria-pressed="${String(e === selected)}">${e}</button>`)}</div>`,
    });
    dlg.querySelector('input').addEventListener('change', (e) => { if (e.target.value.trim()) { answer = e.target.value.trim(); dlg.close(); } });
    dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-value]'); if (b) { answer = b.dataset.value; dlg.close(); } });
  });
}

// ---------- Formulir ----------
// fields: daftar kolom. Jenis yang tersedia:
//   amount | text | number | date | segmented | select | pick | toggle | icon | note (keterangan saja)
//   custom: mount(elemen, nilai, ubah) menggambar sendiri dan mengembalikan fungsi penyegar.
// Khusus amount: compact = kecil tanpa tombol hitung, negative = boleh minus, filled = boleh 0 tetapi tidak boleh kosong.
// Setiap kolom boleh punya showIf(nilai), required, hint, dan options (daftar atau fungsi dari nilai).
const call = (x, v) => (typeof x === 'function' ? x(v) : x);
let fieldSeq = 0;

export function formSheet({ title, fields, value, submit = 'Simpan', onSubmit, onChange, extra = [] }) {
  const v = { ...value };
  const uidOf = Object.fromEntries(fields.map((f) => [f.key, `f${++fieldSeq}`]));

  const control = (f) => {
    const id = uidOf[f.key], val = v[f.key];
    switch (f.type) {
      case 'amount':
        return html`<div class="amount-box"><span aria-hidden="true">Rp</span><input id="${id}" name="${f.key}" inputmode="decimal" autocomplete="off" placeholder="0" value="${val ? formatAmountInput(String(val).replace('.', ',')) : ''}"></div>
          ${!f.compact && html`<div class="amount-keys" aria-label="Tombol hitung">${['000', '+', '−', '×', '÷'].map((k) => html`<button type="button" tabindex="-1" data-key="${k}" data-for="${id}">${k}</button>`)}</div>`}`;
      case 'note':
        return html`<p class="sheet-text">${call(f.label, v)}</p>`;
      case 'segmented':
        return html`<div class="segmented" role="radiogroup" aria-label="${call(f.label, v)}">${call(f.options, v).map((o) => html`<label><input type="radio" name="${f.key}" value="${o.value}" ${o.value === val ? html`checked` : ''}><span>${o.label}</span></label>`)}</div>`;
      case 'select':
        return html`<select id="${id}" name="${f.key}">${call(f.options, v).map((o) => html`<option value="${o.value}" ${o.value === val ? html`selected` : ''}>${o.label}</option>`)}</select>`;
      case 'toggle':
        return html`<label class="toggle"><span>${call(f.label, v)}${f.hint && html`<small>${call(f.hint, v)}</small>`}</span><input id="${id}" name="${f.key}" type="checkbox" role="switch" ${val ? html`checked` : ''}></label>`;
      case 'custom':
        return html`<div data-custom></div>`;
      case 'pick':
      case 'icon':
        return html`<button type="button" id="${id}" class="pick-btn" data-pick="${f.key}"></button>`;
      case 'date':
        return html`<div class="date-row"><input id="${id}" name="${f.key}" type="date" value="${val || ''}">${f.quick && [['Hari ini', 0], ['Kemarin', -1]].map(([l, n]) => html`<button type="button" class="chip" data-date="${addDays(today(), n)}" data-for="${id}">${l}</button>`)}</div>`;
      default:
        return html`<input id="${id}" name="${f.key}" type="${f.type === 'number' ? 'number' : 'text'}" ${f.type === 'number' ? html`min="1" step="1" inputmode="numeric"` : ''} value="${val ?? ''}" placeholder="${f.placeholder || ''}" maxlength="500" autocomplete="off" ${f.list ? html`list="${id}-l"` : ''}>${f.list && html`<datalist id="${id}-l">${f.list.map((x) => html`<option value="${x}"></option>`)}</datalist>`}`;
    }
  };
  const field = (f) => html`<div class="field${f.compact ? ' compact' : ''}" data-field="${f.key}">
    ${!['toggle', 'segmented', 'note', 'custom'].includes(f.type) && html`<label class="label" for="${uidOf[f.key]}">${call(f.label, v)}</label>`}
    ${control(f)}<p class="hint" ${f.hint && f.type !== 'toggle' ? '' : html`hidden`}></p><p class="error" role="alert" hidden></p></div>`;

  const dlg = openSheet({
    title, modal: true,
    body: html`<form novalidate>${fields.filter((f) => !f.more).map(field)}
      ${fields.some((f) => f.more) && html`<details class="more"><summary>Detail lain${icon('down', 18)}</summary>${fields.filter((f) => f.more).map(field)}</details>`}
      <div class="form-actions"><button type="submit" class="btn primary">${submit}</button>
      ${extra.map((x, i) => html`<button type="button" class="btn ${x.style || ''}" data-extra="${i}">${x.icon && icon(x.icon, 18)}${x.label}</button>`)}</div></form>`,
  });
  const form = dlg.querySelector('form');
  const wrap = (key) => form.querySelector(`[data-field="${key}"]`);
  const setError = (key, message) => {
    const p = wrap(key).querySelector('.error');
    p.textContent = message || '';
    p.hidden = !message;
    if (message) wrap(key).closest('details')?.setAttribute('open', '');
  };

  // Menyesuaikan kolom yang tampil dan labelnya setiap kali ada nilai berubah.
  function refresh() {
    for (const f of fields) {
      const w = wrap(f.key);
      w.hidden = !!f.showIf && !f.showIf(v);
      const label = w.querySelector(':scope > .label');
      if (label) label.textContent = call(f.label, v);
      const math = f.type === 'amount' && /[+−×÷]/.test(w.querySelector('input').value); // hasil hitungan sedang tampil di sini
      if (f.hint && f.type !== 'toggle' && !math) {
        const h = call(f.hint, v), p = w.querySelector('.hint');
        p.textContent = h || '';
        p.hidden = !h;
      }
      if (f.type === 'pick') {
        const opts = call(f.options, v);
        const o = opts.find((x) => x.value === v[f.key]);
        if (!o) v[f.key] = '';
        w.querySelector('button').innerHTML = html`${o && html`<span class="emoji">${o.icon}</span>`}<span class="grow${o ? '' : ' muted'}">${o ? o.label : f.empty || 'Pilih'}</span>${icon('right', 18)}`;
      }
      if (f.type === 'select' && typeof f.options === 'function') {
        const opts = f.options(v), el = w.querySelector('select');
        if (!opts.some((o) => o.value === v[f.key])) v[f.key] = opts[0].value;
        el.innerHTML = html`${opts.map((o) => html`<option value="${o.value}">${o.label}</option>`)}`;
        el.value = v[f.key];
      }
      if (f.type === 'segmented') { const on = w.querySelector(`input[value="${v[f.key]}"]`); if (on) on.checked = true; }
      if (f.type === 'toggle') w.querySelector('input').checked = !!v[f.key];
      redraw[f.key]?.();
      if (f.type === 'icon') w.querySelector('button').innerHTML = html`<span class="emoji">${v[f.key]}</span><span class="grow">Ganti ikon</span>${icon('right', 18)}`;
    }
  }
  const change = (key) => { onChange?.(v, key); setError(key, ''); refresh(); };
  const redraw = Object.fromEntries(fields.filter((f) => f.type === 'custom').map((f) => [f.key, f.mount(wrap(f.key).querySelector('[data-custom]'), v, () => change(f.key))]));

  form.addEventListener('input', (e) => {
    const f = fields.find((x) => x.key === e.target.name);
    if (!f) return;
    if (f.type === 'amount') {
      const el = e.target, tail = el.value.length - el.selectionEnd;
      el.value = formatAmountInput(el.value);
      const pos = Math.max(0, el.value.length - tail);
      el.setSelectionRange(pos, pos);
      v[f.key] = parseAmount(el.value);
      const p = wrap(f.key).querySelector('.hint');
      const isMath = /[+−×÷]/.test(el.value);
      setError(f.key, '');
      refresh();
      if (isMath) { p.hidden = v[f.key] === null; p.textContent = `= ${fmtMoney(v[f.key] ?? 0)}`; } else if (!f.hint) p.hidden = true;
      return;
    }
    v[f.key] = f.type === 'toggle' ? e.target.checked : f.type === 'number' ? Number(e.target.value) : e.target.value;
    change(f.key);
  });
  form.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.key || t.dataset.date) {
      const input = document.getElementById(t.dataset.for);
      input.value = t.dataset.date || input.value + t.dataset.key;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (t.dataset.key) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    } else if (t.dataset.pick) {
      const f = fields.find((x) => x.key === t.dataset.pick);
      const got = f.type === 'icon' ? await pickIcon(v[f.key])
        : await pick({ title: call(f.label, v), options: call(f.options, v), selected: v[f.key], empty: f.empty, layout: f.layout, createLabel: f.createLabel, onCreate: f.onCreate && (() => f.onCreate(v)) });
      if (got !== undefined) { v[f.key] = got; change(f.key); }
    } else if (t.dataset.extra) {
      if ((await extra[Number(t.dataset.extra)].run(v, { validate, reset })) !== false) dlg.close();
    }
  });
  function validate() {
    let first = null;
    for (const f of fields) {
      if (wrap(f.key).hidden) continue;
      let message = '';
      if (f.type === 'amount') {
        const input = wrap(f.key).querySelector('input');
        const n = parseAmount(input.value);
        v[f.key] = n ?? 0;
        if (input.value.trim() && n === null) message = 'Hitungannya belum lengkap.';
        else if (f.required && !(n > 0)) message = 'Isi jumlah lebih dari 0.';
        else if (f.filled && !input.value.trim()) message = 'Isi nilainya, atau 0 bila sudah tidak ada.';
        else if (n < 0 && !f.negative) message = 'Jumlah tidak boleh minus.';
      } else if (f.required && !String(v[f.key] ?? '').trim()) message = f.required === true ? `${call(f.label, v)} perlu diisi.` : f.required;
      message ||= f.check?.(v) || '';
      setError(f.key, message);
      if (message && !first) first = wrap(f.key).querySelector('input, select, button');
    }
    first?.focus();
    return !first;
  }
  // Mengosongkan sebagian kolom, untuk "simpan lalu tambah lagi".
  function reset(patch) {
    Object.assign(v, patch);
    for (const k in patch) { const i = form.elements[k]; if (i) i.value = patch[k] || ''; const h = wrap(k).querySelector('.hint'); h.hidden = true; }
    refresh();
    form.querySelector('.amount-box input')?.focus();
  }
  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !validate()) return;
    busy = true;
    try { if ((await onSubmit(v)) !== false) dlg.close(); } finally { busy = false; }
  });
  refresh();
  const auto = form.querySelector('.amount-box input, input[type="text"]');
  if (auto && !auto.value) auto.focus();
  return dlg;
}
