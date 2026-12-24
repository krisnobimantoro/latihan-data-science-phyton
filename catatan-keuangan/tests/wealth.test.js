import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { normalize } from '../js/schema.js';
import { emptyData } from './helpers.js';

function world() {
  const d = emptyData();
  let n = 0;
  const put = (t, r) => { const id = r.id || `${t}-${++n}`; d[t][id] = normalize(t, { id, createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`, ...r }); };
  const tx = (date, type, amount, more) => put('transactions', { date, type, amount, walletId: 'bank', ...more });
  put('wallets', { id: 'bank', name: 'Bank', type: 'bank', initial: 10000 });
  return { d, put, tx };
}
const sheet = (d, date) => { const s = L.balanceSheet(d, date); return [s.totalAssets, s.totalLiabilities, s.netWorth]; };

test('nilai aset: penilaian terakhir ditambah pembelian sesudahnya', () => {
  const { d, put, tx } = world();
  put('assets', { id: 'emas', name: 'Emas', type: 'gold' });
  put('valuations', { assetId: 'emas', date: '2026-02-01', amount: 1000 });
  tx('2026-02-01', 'assetBuy', 300, { assetId: 'emas' }); // dicatat setelah penilaian di hari yang sama
  tx('2026-03-01', 'assetSell', 100, { assetId: 'emas' });
  put('valuations', { assetId: 'emas', date: '2026-04-01', amount: 1500 });
  assert.deepEqual(['2026-01-31', '2026-02-01', '2026-03-31', '2026-04-01'].map((t) => L.assetValue(d, 'emas', t)), [0, 1300, 1200, 1500]);
});

test('membeli aset dari dompet tidak mengubah kekayaan bersih dan bukan pengeluaran', () => {
  const { d, put, tx } = world();
  put('assets', { id: 'emas', name: 'Emas', type: 'gold' });
  tx('2026-02-01', 'assetBuy', 4000, { assetId: 'emas' });
  assert.deepEqual(sheet(d, '2026-02-28'), [10000, 0, 10000]);
  assert.equal(L.balances(d).bank, 6000);
  assert.deepEqual(L.summary(Object.values(d.transactions)), { income: 0, expense: 0, net: 0 });
  assert.equal(L.assetGain(d, d.assets.emas).gain, 0);
  tx('2026-03-01', 'assetSell', 5000, { assetId: 'emas' }); // dijual untung
  assert.equal(L.balances(d).bank, 11000);
  assert.equal(L.assetGain(d, d.assets.emas).gain, 1000);
});

test('hutang, kartu kredit, dan piutang masuk ke sisi yang benar', () => {
  const { d, put, tx } = world();
  put('wallets', { id: 'cc', name: 'Kartu', type: 'credit', initial: -700 });
  put('wallets', { id: 'titipan', name: 'Titipan', initial: 9999, excluded: true });
  put('debts', { id: 'kpr', person: 'Bank BTN', kind: 'debt', dueDate: '2040-01-01' });
  put('debts', { id: 'teman', person: 'Rian', kind: 'debt' });
  put('debts', { id: 'budi', person: 'Budi', kind: 'loan' });
  tx('2026-01-05', 'debtIn', 50000, { debtId: 'kpr', walletId: '' }); // hutang lama, uangnya tidak masuk dompet
  tx('2026-01-06', 'debtIn', 1000, { debtId: 'teman' });
  tx('2026-01-07', 'debtOut', 400, { debtId: 'budi' });
  tx('2026-02-01', 'debtOut', 2000, { debtId: 'kpr' }); // bayar pokok
  const s = L.balanceSheet(d, '2026-02-28');
  assert.deepEqual(s.assets.map((g) => [g.label, g.total]), [['Aset lancar', 10000 + 1000 - 400 - 2000 + 400]]);
  assert.deepEqual(s.liabilities.map((g) => [g.key, g.total]), [['short', 1700], ['long', 48000]]);
  assert.equal(s.netWorth, 9000 - 49700);
  // Setahun sebelum lunas, hutang jangka panjang berubah menjadi jangka pendek.
  assert.deepEqual(L.balanceSheet(d, '2039-06-01').liabilities.map((g) => g.key), ['short']);
});

test('penyebab perubahan kekayaan dipisahkan dan jumlahnya selalu cocok', () => {
  const { d, put, tx } = world();
  put('assets', { id: 'rumah', name: 'Rumah', type: 'home' });
  put('assets', { id: 'emas', name: 'Emas', type: 'gold' });
  put('valuations', { assetId: 'rumah', date: '2026-01-10', amount: 100000 });
  tx('2026-02-01', 'income', 5000);
  tx('2026-02-03', 'expense', 2000);
  tx('2026-02-05', 'assetBuy', 1000, { assetId: 'emas' });
  put('valuations', { assetId: 'emas', date: '2026-02-20', amount: 1150 });
  put('valuations', { assetId: 'rumah', date: '2026-02-25', amount: 104000 });
  const feb = L.wealthChange(d, '2026-01-31', '2026-02-28');
  assert.deepEqual(feb, { total: 7150, saved: 3000, revalued: 4150, other: 0 });
  const jan = L.wealthChange(d, '2025-12-31', '2026-01-31');
  assert.deepEqual(jan, { total: 100000, saved: 0, revalued: 0, other: 100000 }); // rumah lama baru dicatat
});

test('rasio kesehatan menunggu data cukup', () => {
  const { d, tx } = world();
  tx('2026-03-01', 'income', 6000);
  tx('2026-03-02', 'expense', 3000);
  assert.deepEqual(L.healthRatios(d, '2026-03-10'), { emergency: null, debt: 0, saving: null });
  const r = L.healthRatios(d, '2026-03-31');
  assert.equal(r.saving, 0.5);
  assert.ok(Math.abs(r.emergency - 13000 / ((3000 / 31) * 30.4375)) < 1e-9);
});
