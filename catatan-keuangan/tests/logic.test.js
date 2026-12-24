import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { addMonths, formatAmountInput, parseAmount } from '../js/util.js';
import { normalize } from '../js/schema.js';
import { sample } from './helpers.js';

test('saldo dompet memperhitungkan transfer dan pinjaman', () => {
  const d = sample();
  assert.deepEqual(L.balances(d), { 'dompet-tunai': 500000 - 45500.5 - 200000, 'w-bca': 1000000 + 8000000 - 500000 });
  assert.equal(L.balances(d, '2026-03-01')['w-bca'], 9000000);
  d.wallets['w-bca'].excluded = true;
  assert.equal(L.totalBalance(d), 254499.5);
});

test('transfer dan pinjaman tidak dihitung sebagai pemasukan atau pengeluaran', () => {
  assert.deepEqual(L.summary(Object.values(sample().transactions)), { income: 8000000, expense: 45500.5, net: 7954499.5 });
});

test('pengeluaran subkategori masuk ke kategori induk dan anggarannya', () => {
  const d = sample();
  const { rows, total } = L.byCategory(d, Object.values(d.transactions), 'expense');
  assert.equal(rows[0].id, 'cat-makan');
  assert.equal(total, 45500.5);
  const s = L.budgetStatus(d, d.budgets['b-1'], '2026-03-10');
  assert.equal(s.spent, 45500.5);
  assert.equal(s.daysLeft, 22); // 10 s.d. 31 Maret, termasuk hari ini
  assert.equal(s.level, 'ok');
});

test('periode anggaran', () => {
  assert.deepEqual(L.budgetRange({ period: 'weekly' }, '2026-12-27'), { from: '2026-12-21', to: '2026-12-27' }); // Minggu
  assert.deepEqual(L.budgetRange({ period: 'monthly' }, '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' });
});

test('hutang: sisa berkurang setelah dibayar', () => {
  const d = sample();
  d.transactions.p = normalize('transactions', { id: 'p', date: '2026-03-09', type: 'debtIn', amount: 50000, walletId: 'w-bca', debtId: 'd-budi' });
  const s = L.debtStatus(d, d.debts['d-budi']);
  assert.deepEqual([s.principal, s.paid, s.remaining, s.settled], [200000, 50000, 150000, false]);
});

test('jadwal tanggal 31 kembali ke 31 setelah Februari', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  const rule = { id: 'r', freq: 'monthly', interval: 1, start: '2026-01-31', next: '2026-01-31', type: 'expense', amount: 1 };
  const { created, next } = L.materialize(rule, '2026-04-01');
  assert.deepEqual(created.map((t) => t.date), ['2026-01-31', '2026-02-28', '2026-03-31']);
  assert.equal(next, '2026-04-30');
  assert.equal(created[0].id, 'ulang-r-2026-01-31');
  assert.equal(L.nextAfter({ freq: 'weekly', interval: 2, start: '2026-01-05' }, '2026-01-20'), '2026-02-02');
  assert.equal(L.nextAfter({ freq: 'yearly', interval: 1, start: '2024-02-29' }, '2025-01-01'), '2025-02-28');
});

test('jadwal berhenti setelah tanggal berakhir', () => {
  const rule = { id: 'r', freq: 'daily', interval: 1, start: '2026-01-01', next: '2026-01-01', end: '2026-01-03', type: 'expense', amount: 1 };
  assert.equal(L.materialize(rule, '2026-02-01').created.length, 3);
});

test('kolom jumlah menerima hitungan', () => {
  assert.equal(parseAmount('25.000 + 12.500'), 37500);
  assert.equal(parseAmount('3 × 15.000 − 5.000'), 40000);
  assert.equal(parseAmount('10.000 ÷ 4'), 2500);
  assert.equal(parseAmount('Rp 1.250,50'), 1250.5);
  for (const bad of ['', '12+', 'abc', '5/0', '..']) assert.equal(parseAmount(bad), null, bad);
  assert.equal(formatAmountInput('25000+12500'), '25.000 + 12.500');
  assert.equal(formatAmountInput('007'), '7');
  assert.equal(formatAmountInput('1250,505'), '1.250,50');
});
