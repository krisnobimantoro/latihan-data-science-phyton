// Kolom formulir "Pecah kategori": satu struk dibagi ke beberapa kategori.
// Nilainya v.parts: null bila tidak dipecah, atau [{ id?, categoryId, text, amount }].
import { icon } from './icons.js';
import { splitPlan } from './logic.js';
import { pick } from './ui.js';
import { fmtMoney, fmtNumber, formatAmountInput, html, parseAmount, uid } from './util.js';
import { catInfo } from './views/common.js';

const toText = (n) => formatAmountInput(String(n).replace('.', ','));
export const partsOf = (txs) => txs.map((t) => ({ id: t.id, categoryId: t.categoryId, amount: t.amount, text: toText(t.amount) }));
const blank = (categoryId = '') => ({ categoryId, amount: null, text: '' });

function statusText(v) {
  const { rows, left, rest } = splitPlan(v.amount, v.parts);
  const used = v.parts.some((p) => p.amount);
  if (!v.amount) return ['Isi total struk di atas, lalu bagi ke kategori di sini.'];
  if (left < 0) return [`Kelebihan ${fmtMoney(-left)} dari total struk.`, 'over'];
  if (rest) return [`Sisa ${fmtMoney(left)} otomatis masuk ke ${rest.categoryId ? catInfo(rest.categoryId).name : 'bagian yang jumlahnya kosong'}.`];
  if (left > 0) return [`Belum dibagi ${fmtMoney(left)}.${used && rows.every((p) => p.text) ? ' Kosongkan satu jumlah supaya terisi sisanya.' : ''}`, 'near'];
  return ['Pas dengan total struk.', 'ok'];
}

export const splitField = ({ showIf, options, onCreate }) => ({
  key: 'parts', type: 'custom', showIf,
  check: (v) => (v.parts ? splitPlan(v.amount, v.parts).error : ''),
  mount(el, v, change) {
    const base = uid('bagian');
    let drawn;
    const partRow = (p, i) => html`<li data-part="${i}"><button type="button" class="pick-btn" data-part-pick></button>
      <div class="amount-box"><span aria-hidden="true">Rp</span><input id="${base}-${i}" data-part-amount inputmode="decimal" autocomplete="off" value="${p.text}"></div>
      <button type="button" class="icon-btn" data-part-remove aria-label="Hapus bagian ${i + 1}" ${v.parts.length > 2 ? '' : html`hidden`}>${icon('close', 18)}</button><small class="part-sum" hidden></small></li>`;
    const draw = () => {
      drawn = v.parts;
      el.innerHTML = !v.parts ? html`<button type="button" class="btn small" data-split-on>${icon('tag', 16)}Pecah ke beberapa kategori</button>`
        : html`<div class="split-head"><span class="label">Dibagi ke kategori</span><button type="button" class="more-link" data-split-off>Satu kategori saja</button></div>
          <ul class="split-parts">${v.parts.map(partRow)}</ul>
          <div class="amount-keys" aria-label="Tombol hitung">${['000', '+', '−', '×', '÷'].map((k) => html`<button type="button" tabindex="-1" data-key="${k}" data-for="${base}-0">${k}</button>`)}</div>
          <p class="split-status" role="status"></p>
          <button type="button" class="btn small" data-part-add>${icon('plus', 16)}Tambah kategori</button>`;
    };
    const set = (parts) => { v.parts = parts; change(); };
    const choose = async (part) => {
      const got = await pick({ title: 'Kategori', options: options(v), selected: part.categoryId, layout: 'chips', createLabel: 'Kategori baru', onCreate: () => onCreate(v) });
      if (got) { part.categoryId = got; change(); }
    };

    el.addEventListener('focusin', (e) => {
      if (e.target.matches('[data-part-amount]')) el.querySelectorAll('[data-key]').forEach((b) => { b.dataset.for = e.target.id; });
    });
    el.addEventListener('input', (e) => {
      const input = e.target, tail = input.value.length - input.selectionEnd;
      const part = v.parts[input.closest('[data-part]').dataset.part];
      input.value = part.text = formatAmountInput(input.value);
      const pos = Math.max(0, input.value.length - tail);
      input.setSelectionRange(pos, pos);
      part.amount = parseAmount(input.value);
      change();
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const at = Number(b.closest('[data-part]')?.dataset.part);
      if ('splitOn' in b.dataset) set([blank(v.categoryId), blank()]);
      else if ('splitOff' in b.dataset) { v.categoryId = v.parts.find((p) => p.categoryId)?.categoryId || ''; set(null); }
      else if ('partAdd' in b.dataset) set([...v.parts, blank()]);
      else if ('partRemove' in b.dataset) set(v.parts.filter((_, i) => i !== at));
      else if ('partPick' in b.dataset) choose(v.parts[at]);
    });

    return () => {
      if (drawn !== v.parts || !el.firstChild) draw();
      if (!v.parts) return;
      const { left, rest } = splitPlan(v.amount, v.parts);
      v.parts.forEach((p, i) => {
        const li = el.querySelector(`[data-part="${i}"]`), sum = li.querySelector('.part-sum');
        const c = p.categoryId && catInfo(p.categoryId), name = c ? c.name : 'Pilih kategori';
        li.querySelector('.pick-btn').innerHTML = html`${c && html`<span class="emoji">${c.icon}</span>`}<span class="grow${c ? '' : ' muted'}">${name}</span>`;
        const input = li.querySelector('input');
        input.setAttribute('aria-label', `Jumlah untuk ${c ? c.name : `bagian ${i + 1}`}`);
        input.placeholder = p === rest ? fmtNumber(left) : '0';
        sum.hidden = !/[+−×÷]/.test(p.text) || p.amount === null;
        sum.textContent = `= ${fmtMoney(p.amount ?? 0)}`;
      });
      const [text, level = ''] = statusText(v), status = el.querySelector('.split-status');
      status.textContent = text;
      status.className = `split-status ${level}`;
    };
  },
});
