// Titik awal aplikasi: navigasi, penghubung tombol, dan urutan saat dibuka.
import { icon } from './icons.js';
import { mountCharts } from './charts.js';
import { auth } from './drive.js';
import { excel } from './excel-client.js';
import { emptyData, TABLE_NAMES } from './schema.js';
import { debtStatus, isDue, materialize } from './logic.js';
import { merge3 } from './merge.js';
import { store } from './store.js';
import { hasUnsynced, onStatus, startSync, status, syncNow } from './syncer.js';
import { anySheetOpen, choose, confirmSheet, onAction, openSheet, toast } from './ui.js';
import { html, today } from './util.js';
import * as form from './forms.js';
import { byNewest, get, link, list, txRow } from './views/common.js';
import { beranda, toggleHidden } from './views/beranda.js';
import { askFilter, showMore, transaksi } from './views/transaksi.js';
import { anggaran } from './views/anggaran.js';
import { laporan } from './views/laporan.js';
import { aset, neraca } from './views/neraca.js';
import { acara, berulang, dompet, hutang, kategori, lainnya, MENU, target } from './views/kelola.js';
import { pengaturan } from './views/pengaturan.js';

// Menambah halaman baru: buat fungsinya di views/, lalu daftarkan di sini dan di MENU.
const PAGES = { beranda, transaksi, anggaran, neraca, aset, laporan, dompet, target, hutang, berulang, acara, kategori, pengaturan, lainnya };
const MAIN = [['beranda', 'home', 'Beranda'], ['transaksi', 'list', 'Transaksi'], ['anggaran', 'budget', 'Anggaran']];

const $ = (s) => document.querySelector(s);

// ---------- Navigasi ----------
function route() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { page: Object.hasOwn(PAGES, path) ? path : 'beranda', params: Object.fromEntries(new URLSearchParams(query)) };
}
let shownPage = '';
function render() {
  const { page, params } = route();
  const view = PAGES[page](params);
  const main = $('#main');
  const typing = document.activeElement?.id === 'cari' ? document.activeElement.selectionEnd : null;
  $('#title').textContent = view.title;
  $('#back').hidden = !view.back;
  if (view.back) $('#back').href = view.back;
  document.title = `${view.title} · Catatan Keuangan`;
  $('#page-action').innerHTML = view.action ? html`<button type="button" class="btn small" data-act="${view.action.act}" data-id="${view.action.data || ''}">${icon('plus', 18)}<span class="full">${view.action.label}</span><span class="short" aria-hidden="true">${page === 'anggaran' && params.id ? 'Sub' : 'Baru'}</span></button>` : '';
  main.innerHTML = view.body;
  main.dataset.page = page;
  mountCharts(main);
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === (page === 'aset' ? 'neraca' : page) || (a.dataset.nav === 'lainnya' && !MAIN.some(([p]) => p === page));
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const place = page + (params.id || '');
  if (place !== shownPage) scrollTo(0, 0);
  shownPage = place;
  if (typing !== null) { $('#cari')?.focus(); $('#cari')?.setSelectionRange(typing, typing); }
}
const go = (path, params) => { location.hash = link(path, params); };

function renderShell() {
  const nav = ([path, ic, label]) => html`<a href="#/${path}" data-nav="${path}">${icon(ic)}<span>${label}</span></a>`;
  $('#side-nav').innerHTML = html`${MAIN.map(nav)}<hr>${MENU.map(nav)}`;
  $('#bottom-nav').innerHTML = html`${nav(MAIN[0])}${nav(MAIN[1])}<button type="button" class="fab" data-act="new-tx" aria-label="Catat transaksi">${icon('plus', 26)}</button>${nav(MAIN[2])}${nav(['lainnya', 'more', 'Lainnya'])}`;
  $('#side-add').innerHTML = html`${icon('plus')}Catat transaksi`;
}

// ---------- Status sinkronisasi ----------
const LOOK = {
  lepas: ['cloudOff', 'Belum terhubung'], masuk: ['login', 'Masuk lagi'], jalan: ['sync', 'Menyinkronkan'],
  beres: ['cloud', 'Tersimpan di Drive'], offline: ['cloudOff', 'Offline'], galat: ['cloudAlert', 'Perlu diperiksa'],
};
function renderStatus() {
  const [ic, label] = LOOK[status.state];
  document.querySelectorAll('.sync').forEach((b) => {
    b.innerHTML = html`${icon(ic, 18)}<span>${label}</span>`;
    b.dataset.state = status.state;
    b.title = status.message || label;
  });
  if (route().page === 'pengaturan' && !anySheetOpen() && document.activeElement?.id !== 'client-id') render();
}
function connect() {
  const input = $('#client-id');
  if (input) auth.clientId = input.value;
  if (!auth.clientId) { toast('Isi Google Client ID lebih dulu.'); go('pengaturan'); input?.focus(); return; }
  if (!/\.apps\.googleusercontent\.com$/.test(auth.clientId)) { toast('Client ID biasanya berakhiran .apps.googleusercontent.com. Periksa lagi salinannya.'); return; }
  auth.login();
}

// ---------- Tombol ----------
onAction({
  'toggle-hidden': () => { toggleHidden(); render(); },
  'new-tx': () => {
    const { page, params } = route();
    form.transactionForm(page === 'transaksi' ? { ...(get('wallets', params.dompet) && { walletId: params.dompet }), ...(get('events', params.acara) && { eventId: params.acara }) } : {});
  },
  'edit-tx': ({ id }) => form.transactionForm(get('transactions', id)),
  'show-more': () => { showMore(); render(); },
  filter: async ({ name }) => {
    const { params } = route();
    const v = await askFilter(name, params);
    if (v !== undefined) go('transaksi', { ...params, [name]: v });
  },
  'clear-filter': ({ name }) => go('transaksi', { ...route().params, [name]: '', ...(name === 'dari' && { sampai: '', anggaran: '' }) }),

  'new-wallet': () => form.walletForm(),
  'edit-wallet': ({ id }) => form.walletForm(get('wallets', id)),
  'new-goal': () => form.walletForm({ type: 'goal' }),
  'save-goal': ({ id }) => form.transactionForm({ type: 'transfer', toWalletId: id, note: 'Menabung' }),
  'wallet-menu': async ({ id }) => {
    const w = get('wallets', id);
    const v = await choose({ title: `${w.icon} ${w.name}`, choices: [{ value: 'lihat', label: 'Lihat transaksi', icon: 'list' }, { value: 'transfer', label: 'Transfer dari sini', icon: 'transfer' }, { value: 'sesuai', label: 'Sesuaikan saldo', icon: 'balance' }, { value: 'ubah', label: 'Ubah atau hapus', icon: 'edit' }] });
    if (v === 'lihat') go('transaksi', { dompet: id });
    if (v === 'transfer') form.transactionForm({ type: 'transfer', walletId: id });
    if (v === 'sesuai') form.adjustForm(w);
    if (v === 'ubah') form.walletForm(w);
  },

  'new-category': ({ id }) => form.categoryForm({ kind: id || 'expense' }),
  'edit-category': ({ id }) => form.categoryForm(get('categories', id)),
  'new-budget': () => form.budgetForm(),
  'edit-budget': ({ id }) => form.budgetForm(get('budgets', id)),
  'new-sub': ({ id }) => form.budgetForm({ parentId: id }),

  'new-asset': () => form.assetForm(),
  'edit-asset': ({ id }) => form.assetForm(get('assets', id)),
  'value-asset': ({ id }) => form.valuationForm(get('assets', id)),
  'edit-valuation': ({ id }) => { const v = get('valuations', id); form.valuationForm(get('assets', v.assetId), v); },
  'buy-asset': ({ id }) => form.transactionForm({ type: 'assetBuy', assetId: id }),
  'sell-asset': ({ id }) => form.transactionForm({ type: 'assetSell', assetId: id }),
  revalue: () => form.revalueForm(),

  'new-debt': () => form.debtForm(),
  'old-debt': () => form.debtForm({ walletId: '' }), // hutang yang sudah ada sebelum mulai mencatat
  'edit-debt': ({ id }) => form.debtForm(get('debts', id)),
  'pay-debt': ({ id }) => form.debtPayForm(get('debts', id)),
  'debt-history': ({ id }) => {
    const d = get('debts', id);
    const { txs } = debtStatus(store.data, d);
    const dlg = openSheet({ title: `Riwayat ${d.person}`, body: html`<ul class="rows">${txs.sort(byNewest).map((t) => txRow(t, { showDate: true }))}</ul><div class="actions"><button type="button" class="btn" data-act="edit-debt" data-id="${id}">Ubah atau hapus</button></div>` });
    dlg.addEventListener('click', (e) => { if (e.target.closest('[data-act]')) dlg.close(); });
  },

  'new-recurring': () => form.recurringForm(),
  'edit-recurring': ({ id }) => form.recurringForm(get('recurring', id)),
  'pay-bill': ({ id }) => form.payBill(get('recurring', id)),
  'skip-bill': ({ id }) => { const r = get('recurring', id); form.skipBill(r); toast('Tagihan kali ini dilewati.', { label: 'Urungkan', run: () => store.commit(({ put }) => put('recurring', r)) }); },
  'new-event': () => form.eventForm(),
  'edit-event': ({ id }) => form.eventForm(get('events', id)),

  sync: () => {
    if (status.state === 'masuk') connect();
    else if (status.state === 'beres' || status.state === 'offline') syncNow({ manual: true });
    else go('pengaturan');
  },
  'sync-now': () => syncNow({ manual: true }),
  connect,
  disconnect: async () => {
    const pending = await hasUnsynced();
    if (!(await confirmSheet({ title: 'Putuskan Google Drive?', text: `Catatan tetap ada di perangkat ini dan file Excel tetap ada di Drive.${pending ? ' Ada perubahan yang belum tersimpan ke Drive.' : ''}`, ok: 'Putuskan' }))) return;
    auth.logout();
    ['file', 'sinkron-terakhir'].forEach((k) => localStorage.removeItem(k));
    await store.forgetDrive();
    await syncNow();
    render();
  },
  copy: async ({ text }) => {
    try { await navigator.clipboard.writeText(text); toast('Alamat disalin.'); } catch { toast('Tidak bisa menyalin. Salin secara manual.'); }
  },
  export: async (_, el) => {
    el.disabled = true;
    try {
      const bytes = await excel.build(store.data);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `Catatan Keuangan ${today()}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) { toast(e.message); } finally { el.disabled = false; }
  },
  reset: async () => {
    const pending = await hasUnsynced();
    if (!(await confirmSheet({ title: 'Kosongkan perangkat ini?', text: pending ? 'Ada catatan di perangkat ini yang belum tersimpan ke Google Drive. Catatan itu akan hilang selamanya.' : 'Semua catatan dihapus dari browser ini dan sambungan ke Google Drive diputus.', ok: 'Kosongkan' }))) return;
    auth.logout();
    ['file', 'sinkron-terakhir', 'dompet-terakhir'].forEach((k) => localStorage.removeItem(k));
    await store.reset();
    await syncNow();
    toast('Perangkat ini sudah kosong.');
  },
});

async function importFile(input) {
  const [f] = input.files;
  input.value = '';
  if (!f) return;
  try {
    const { data } = await excel.parse(await f.arrayBuffer());
    // Tanpa versi dasar, penggabungan hanya menambah dan memperbarui; tidak ada yang terhapus.
    const merged = merge3(emptyData(), store.data, data);
    const before = list('transactions').length;
    await store.commit(({ data: draft }) => TABLE_NAMES.forEach((t) => { draft[t] = merged[t]; }));
    toast(`Impor selesai. ${list('transactions').length - before} transaksi baru ditambahkan.`);
  } catch (e) { toast(e.message); }
}

document.addEventListener('change', (e) => {
  if (e.target.id === 'import-file') importFile(e.target);
  if (e.target.name === 'tema') {
    localStorage.setItem('tema', e.target.value);
    if (e.target.value === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = e.target.value;
  }
  if (e.target.dataset.setting) localStorage.setItem(e.target.dataset.setting, e.target.checked ? 'nyala' : 'mati');
});
let searchTimer;
document.addEventListener('input', (e) => {
  if (e.target.id !== 'cari') return;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    history.replaceState(null, '', link('transaksi', { ...route().params, cari: e.target.value }));
    render();
  }, 250);
});

// ---------- Transaksi otomatis ----------
async function runRecurring() {
  const now = today();
  const due = list('recurring').filter((r) => r.auto && isDue(r, now));
  if (!due.length) return;
  let count = 0;
  await store.commit(({ put, data }) => {
    for (const { id } of due) {
      const rule = data.recurring[id];
      if (!rule) continue;
      const { created, next } = materialize(rule, now);
      for (const t of created) if (!data.transactions[t.id]) { put('transactions', { ...t, createdAt: new Date().toISOString() }); count++; }
      put('recurring', { ...rule, next });
    }
  });
  if (count) toast(`${count} transaksi berulang dicatat otomatis.`);
}

// ---------- Mulai ----------
const LOGIN_ERRORS = {
  access_denied: 'Izin ke Google Drive tidak diberikan.',
  state: 'Jawaban login tidak dikenali. Coba hubungkan lagi.',
  scope: 'Izin untuk menyimpan file di Drive belum dicentang. Hubungkan lagi dan centang izinnya.',
};
async function start() {
  const login = auth.consumeResponse();
  renderShell();
  try {
    await store.open();
  } catch (e) {
    console.error(e);
    $('#main').innerHTML = html`<div class="empty"><p>Browser ini tidak mengizinkan penyimpanan data. Tutup mode penyamaran (incognito), lalu buka lagi.</p></div>`;
    return;
  }
  render();
  onStatus(renderStatus);
  renderStatus();
  addEventListener('hashchange', render);
  store.subscribe(render);

  if (login?.ok && !login.silent) toast('Google Drive terhubung.');
  else if (login && !login.silent) toast(LOGIN_ERRORS[login.error] || `Login Google gagal (${login.error}).`);

  // Ambil dulu perubahan dari perangkat lain, baru proses jadwal, supaya tidak mencatat dua kali.
  await Promise.race([startSync(), new Promise((r) => setTimeout(r, 6000))]);
  await runRecurring();
  let day = today();
  setInterval(() => { if (today() !== day) { day = today(); if (!anySheetOpen()) render(); runRecurring(); } }, 60000);
}
start();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Mode offline tidak aktif:', e));
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data === 'versi-baru') toast('Versi baru aplikasi siap.', { label: 'Muat ulang', run: () => location.reload() });
  });
}
