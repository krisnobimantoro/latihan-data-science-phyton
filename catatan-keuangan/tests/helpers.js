import '../vendor/exceljs.min.js'; // sama seperti di Web Worker: mendaftar sebagai variabel global
import { defaultData, emptyData, normalize } from '../js/schema.js';
import { merge3 } from '../js/merge.js';
import { buildWorkbook, parseWorkbook } from '../js/excel.js';

export const { ExcelJS } = globalThis;
export const excel = {
  build: (data, template) => buildWorkbook(ExcelJS, data, template),
  parse: (bytes, base) => parseWorkbook(ExcelJS, bytes, base),
};
export const clone = (x) => structuredClone(x);

export function sample() {
  const d = defaultData();
  const put = (t, r) => { d[t][r.id] = normalize(t, { updatedAt: '2026-01-01T00:00:00.000Z', ...r }); };
  put('wallets', { id: 'w-bca', name: 'BCA', type: 'bank', initial: 1000000, icon: '🏦' });
  put('events', { id: 'e-bali', name: 'Liburan Bali' });
  put('debts', { id: 'd-budi', person: 'Budi', kind: 'loan', dueDate: '2026-04-01' });
  put('budgets', { id: 'b-1', name: 'Makan', categoryId: 'cat-makan', amount: 1500000 });
  put('recurring', { id: 'r-1', type: 'expense', categoryId: 'cat-internet', amount: 350000, walletId: 'w-bca', start: '2026-01-31', next: '2026-03-31', auto: true });
  put('transactions', { id: 't-1', date: '2026-03-01', type: 'income', amount: 8000000, categoryId: 'cat-gaji', walletId: 'w-bca', note: 'Gaji Maret' });
  put('transactions', { id: 't-2', date: '2026-03-02', type: 'expense', amount: 45500.5, categoryId: 'cat-kafe', walletId: 'dompet-tunai', note: '=SUM(A1) <b>"kopi"</b>\nbaris dua', eventId: 'e-bali' });
  put('transactions', { id: 't-3', date: '2026-03-02', type: 'transfer', amount: 500000, walletId: 'w-bca', toWalletId: 'dompet-tunai' });
  put('transactions', { id: 't-4', date: '2026-03-05', type: 'debtOut', amount: 200000, walletId: 'dompet-tunai', debtId: 'd-budi' });
  return d;
}

// Data contoh ditambah sub-anggaran dan aset.
export function richSample() {
  const d = sample();
  const put = (t, r) => { d[t][r.id] = normalize(t, { updatedAt: '2026-01-01T00:00:00.000Z', ...r }); };
  put('budgets', { id: 'b-2', name: 'Kafe', parentId: 'b-1', categoryId: 'cat-kafe', amount: 20000, period: 'daily' });
  put('assets', { id: 'a-emas', name: 'Emas Antam', type: 'gold', icon: '🪙' });
  put('valuations', { id: 'v-1', assetId: 'a-emas', date: '2026-02-10', amount: 10000000, createdAt: '2026-02-10T08:00:00.000Z' });
  put('transactions', { id: 't-5', date: '2026-03-06', type: 'assetBuy', amount: 1200000, walletId: 'w-bca', assetId: 'a-emas', createdAt: '2026-03-06T08:00:00.000Z' });
  return d;
}

// Google Drive tiruan: menyimpan semua revisi seperti Drive asli.
export class FakeDrive {
  constructor() { this.files = []; this.n = 0; this.hooks = {}; }
  async hook(name) { const h = this.hooks[name]; if (h) { delete this.hooks[name]; await h(); } }
  view(f) { return { id: f.id, rev: f.revs.at(-1).id, trashed: f.trashed }; }
  get(id) { const f = this.files.find((x) => x.id === id); if (!f) throw Object.assign(new Error('404'), { kind: 'hilang' }); return f; }
  async locate() { const f = this.files.find((x) => !x.trashed); return f ? this.view(f) : null; }
  async head(id) { return this.view(this.get(id)); }
  async download(id) { return this.get(id).revs.at(-1).bytes; }
  async create(bytes) { await this.hook('create'); const f = { id: `f${++this.n}`, revs: [{ id: `rev${++this.n}`, bytes }], trashed: false }; this.files.push(f); return this.view(f); }
  async upload(id, bytes) { await this.hook('upload'); const f = this.get(id); f.revs.push({ id: `rev${++this.n}`, bytes }); return this.view(f); }
  async revisions(id) { return this.get(id).revs.map((r) => r.id); }
  async downloadRevision(id, rev) { return this.get(id).revs.find((r) => r.id === rev).bytes; }
  async trash(id) { this.get(id).trashed = true; }
}

export class FakeStore {
  constructor(data = defaultData()) { this.s = { data, base: null, sync: {} }; }
  async readAll() { return clone(this.s); }
  async commitSync({ snapshot, merged, base, sync }) { this.s = clone({ data: merge3(snapshot, this.s.data, merged), base, sync }); }
  put(t, r) { this.s.data[t][r.id] = normalize(t, { updatedAt: new Date().toISOString(), ...r }); }
  remove(t, id) { delete this.s.data[t][id]; }
}
export { emptyData };
