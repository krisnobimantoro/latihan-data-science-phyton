import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { normalize, upgrade } from '../js/schema.js';
import { sample } from './helpers.js';

const range = (b, now, shift) => Object.values(L.budgetRange(b, now, shift)).join(' ');
function world(budgets, txs = []) {
  const d = sample();
  d.budgets = {};
  d.transactions = {};
  budgets.forEach((b) => { d.budgets[b.id] = normalize('budgets', b); });
  txs.forEach(([date, amount, categoryId, walletId = 'w-bca'], i) => { d.transactions['t' + i] = normalize('transactions', { id: 't' + i, date, amount, categoryId, walletId, type: 'expense' }); });
  return d;
}

test('periode mengikuti kalender bila tanggal mulai kosong', () => {
  const now = '2026-12-24';
  const cases = {
    daily: '2026-12-24 2026-12-24', weekly: '2026-12-21 2026-12-27', monthly: '2026-12-01 2026-12-31', quarterly: '2026-10-01 2026-12-31',
    semester: '2026-07-01 2026-12-31', yearly: '2026-01-01 2026-12-31', triennial: '2025-01-01 2027-12-31',
  };
  for (const [period, want] of Object.entries(cases)) assert.equal(range({ period }, now), want, period);
  assert.equal(range({ period: 'quarterly' }, now, -1), '2026-07-01 2026-09-30');
  assert.equal(range({ period: 'daily' }, now, -1), '2026-12-23 2026-12-23');
});

test('periode bisa dimulai dari tanggal gajian dan diatur sendiri', () => {
  assert.equal(range({ period: 'monthly', start: '2026-01-25' }, '2026-12-24'), '2026-11-25 2026-12-24');
  assert.equal(range({ period: 'monthly', start: '2026-01-25' }, '2026-12-25'), '2026-12-25 2027-01-24');
  assert.equal(range({ period: 'monthly', start: '2026-01-31' }, '2026-03-01'), '2026-02-28 2026-03-30');
  assert.equal(range({ period: 'triennial', start: '2026-04-01' }, '2026-12-24'), '2026-04-01 2029-03-31');
  assert.equal(range({ period: 'interval', every: 10, unit: 'day', start: '2026-12-01' }, '2026-12-24'), '2026-12-21 2026-12-30');
  assert.equal(range({ period: 'interval', every: 2, unit: 'week', start: '2026-12-01' }, '2026-12-24'), '2026-12-15 2026-12-28');
  assert.equal(range({ period: 'interval', every: 2, unit: 'year', start: '2025-07-01' }, '2026-12-24'), '2025-07-01 2027-06-30');
  assert.equal(range({ period: 'yearly', start: '2027-01-01' }, '2026-12-24'), '2027-01-01 2027-12-31'); // belum dimulai
  assert.equal(range({ period: 'custom', start: '2026-12-20', end: '2027-01-05' }, '2026-12-24'), '2026-12-20 2027-01-05');
});

test('setiap tanggal berada tepat di satu periode', () => {
  for (const b of [{ period: 'weekly' }, { period: 'monthly', start: '2025-01-31' }, { period: 'quarterly', start: '2025-02-15' }, { period: 'interval', every: 5, unit: 'month', start: '2025-01-30' }]) {
    for (let day = Date.UTC(2025, 5, 1); day < Date.UTC(2028, 5, 1); day += 86400000) {
      const now = new Date(day).toISOString().slice(0, 10);
      const { from, to } = L.budgetRange(b, now);
      assert.ok(from <= now && now <= to, `${JSON.stringify(b)} ${now} ${from} ${to}`);
    }
  }
});

test('batas sub-anggaran disetarakan ke periode induk', () => {
  const now = '2026-12-24';
  const share = (sub, parent) => {
    const d = world([{ id: 'p', scope: 'all', amount: 1, period: 'monthly', ...parent }, { id: 's', parentId: 'p', categoryId: 'cat-makan', amount: 100, ...sub }]);
    return L.subShare(d, d.budgets.s, d.budgets.p, now);
  };
  assert.equal(share({ period: 'inherit' }), 100);
  assert.equal(share({ period: 'daily' }), 3100); // Desember 31 hari
  assert.equal(share({ period: 'yearly', amount: 3600000 }), 300000);
  assert.equal(share({ period: 'monthly' }, { period: 'triennial' }), 3600);
  assert.equal(share({ period: 'quarterly' }, { period: 'yearly' }), 400);
  assert.equal(share({ period: 'daily' }, { period: 'weekly' }), 700);
  assert.equal(share({ period: 'custom', start: '2026-12-22', end: '2027-01-10' }), 50); // 10 dari 20 harinya di bulan Desember
  assert.equal(share({ period: 'custom', start: '2027-03-01', end: '2027-03-10' }), 0);
});

test('induk otomatis menjumlahkan sub, dan memisahkan pengeluaran di luar sub', () => {
  const now = '2026-12-24';
  const d = world([
    { id: 'rumah', name: 'Rumah', scope: 'subs', auto: true, period: 'monthly' },
    { id: 'l', parentId: 'rumah', categoryId: 'cat-listrik', amount: 500000, period: 'inherit' },
    { id: 'j', parentId: 'rumah', categoryId: 'cat-dapur', amount: 50000, period: 'daily' },
    { id: 'semua', name: 'Total', scope: 'all', amount: 3000000 },
    { id: 'm', parentId: 'semua', categoryId: 'cat-makan', amount: 1000000, period: 'inherit' },
  ], [['2026-12-02', 400000, 'cat-listrik'], ['2026-12-24', 60000, 'cat-dapur'], ['2026-12-10', 700000, 'cat-belanja'], ['2026-11-30', 999, 'cat-listrik']]);
  const rumah = L.budgetTree(d, d.budgets.rumah, now);
  assert.equal(rumah.s.limit, 500000 + 50000 * 31);
  assert.equal(rumah.s.spent, 460000);
  assert.deepEqual([rumah.unallocated, rumah.outside], [0, 0]);
  const harian = rumah.subs.find((x) => x.b.id === 'j').s;
  assert.deepEqual([harian.spent, harian.limit, harian.level, harian.daysLeft], [60000, 50000, 'over', 1]);
  const semua = L.budgetTree(d, d.budgets.semua, now);
  assert.equal(semua.s.spent, 1160000);
  assert.equal(semua.unallocated, 2000000);
  assert.equal(semua.outside, 1100000); // listrik dan belanja; dapur termasuk Makan
});

test('sub mengikuti dompet dan tanggal mulai induknya', () => {
  const d = world([{ id: 'p', scope: 'all', amount: 100, walletId: 'w-bca', start: '2026-01-25' }, { id: 's', parentId: 'p', categoryId: 'cat-makan', amount: 50, period: 'inherit' }],
    [['2026-11-26', 10, 'cat-makan'], ['2026-11-26', 7, 'cat-makan', 'dompet-tunai']]);
  const s = L.budgetStatus(d, d.budgets.s, '2026-12-24');
  assert.deepEqual([s.from, s.to, s.spent], ['2026-11-25', '2026-12-24', 10]);
});

test('sub yang induknya hilang, dan hubungan melingkar dari Excel, tetap bisa dihitung', () => {
  const d = world([{ id: 'x', parentId: 'hilang', categoryId: 'cat-makan', amount: 5, period: 'inherit' }, { id: 'a', parentId: 'b', scope: 'subs' }, { id: 'b', parentId: 'a', scope: 'subs' }, { id: 'c', parentId: 'c', scope: 'subs' }], [['2026-12-01', 3, 'cat-makan']]);
  assert.equal(L.budgetStatus(d, d.budgets.x, '2026-12-24').spent, 3);
  for (const id of ['a', 'b', 'c']) assert.equal(L.budgetTree(d, d.budgets[id], '2026-12-24').s.spent, 0);
});

test('riwayat dimulai dari periode pertama yang punya transaksi', () => {
  const d = world([{ id: 'b', scope: 'all', amount: 100 }], [['2026-10-05', 30, 'cat-makan'], ['2026-12-05', 40, 'cat-makan']]);
  assert.deepEqual(L.budgetHistory(d, d.budgets.b, '2026-12-24').map((s) => s.spent), [30, 0, 40]);
});

test('anggaran dari versi lama ikut dinaikkan', () => {
  const old = { categories: sample().categories, budgets: { a: { id: 'a', categoryId: '', amount: 5, period: 'monthly', start: '', end: '', walletId: '', updatedAt: 'u' }, b: { id: 'b', categoryId: 'cat-makan', amount: 6, period: 'yearly', updatedAt: 'u' } } };
  const { budgets } = upgrade(old);
  assert.deepEqual([budgets.a.scope, budgets.a.name, budgets.a.updatedAt], ['all', 'Semua pengeluaran', 'u']);
  assert.deepEqual([budgets.b.scope, budgets.b.name, budgets.b.period], ['category', 'Makan & Minum', 'yearly']);
});
