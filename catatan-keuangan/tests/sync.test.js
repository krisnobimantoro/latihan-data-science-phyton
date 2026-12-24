import test from 'node:test';
import assert from 'node:assert/strict';
import { runSync } from '../js/sync.js';
import { sameData } from '../js/merge.js';
import { ExcelJS, FakeDrive, FakeStore, excel, sample } from './helpers.js';

const tx = (id, amount = 1000, extra = {}) => ({ id, date: '2026-03-10', type: 'expense', amount, categoryId: 'cat-makan', walletId: 'dompet-tunai', ...extra });
const ids = (s) => Object.keys(s.s.data.transactions).sort();
function setup(...stores) {
  const drive = new FakeDrive();
  const go = (store, confirmDelete = () => assert.fail('tidak seharusnya bertanya')) => runSync({ drive, store, excel, confirmDelete });
  return { drive, go, devices: stores };
}

test('dua perangkat saling menerima tambahan, ubahan, dan hapusan', async () => {
  const laptop = new FakeStore(sample()), hp = new FakeStore();
  const { drive, go } = setup();
  await go(laptop);
  await go(hp);
  assert.ok(sameData(laptop.s.data, hp.s.data));

  laptop.put('transactions', tx('dari-laptop'));
  hp.put('transactions', tx('dari-hp'));
  hp.remove('transactions', 't-4');
  await go(laptop); await go(hp); await go(laptop);
  assert.deepEqual(ids(laptop), ['dari-hp', 'dari-laptop', 't-1', 't-2', 't-3']);
  assert.ok(sameData(laptop.s.data, hp.s.data));

  const before = drive.files[0].revs.length;
  await go(laptop); await go(hp);
  assert.equal(drive.files[0].revs.length, before, 'tanpa perubahan tidak mengunggah');
});

test('baris yang sama diubah di dua perangkat: yang terakhir menang; edit mengalahkan hapus', async () => {
  const a = new FakeStore(sample()), b = new FakeStore();
  const { go } = setup();
  await go(a); await go(b);
  a.put('transactions', { ...a.s.data.transactions['t-1'], amount: 1, updatedAt: '2026-05-01T10:00:00.000Z' });
  b.put('transactions', { ...b.s.data.transactions['t-1'], amount: 2, updatedAt: '2026-05-01T11:00:00.000Z' });
  a.remove('transactions', 't-3');
  b.put('transactions', { ...b.s.data.transactions['t-3'], amount: 99 });
  await go(b); await go(a); await go(b);
  for (const s of [a, b]) { assert.equal(s.s.data.transactions['t-1'].amount, 2); assert.equal(s.s.data.transactions['t-3'].amount, 99); }
});

test('perangkat lain mengunggah tepat sebelum kita: tidak ada transaksi hilang', async () => {
  const a = new FakeStore(sample()), b = new FakeStore();
  const { drive, go } = setup();
  await go(a); await go(b);
  a.put('transactions', tx('a-1'));
  b.put('transactions', tx('b-1'));
  b.remove('transactions', 't-2');
  // Saat A sudah lolos pemeriksaan terakhir dan mulai mengunggah, B selesai lebih dulu.
  drive.hooks.upload = () => go(b);
  await go(a); await go(b);
  assert.deepEqual(ids(a), ['a-1', 'b-1', 't-1', 't-3', 't-4']);
  assert.ok(sameData(a.s.data, b.s.data));
});

test('dua perangkat membuat file pertama bersamaan: tersisa satu file berisi keduanya', async () => {
  const a = new FakeStore(), b = new FakeStore();
  a.put('transactions', tx('a-1')); b.put('transactions', tx('b-1'));
  const { drive, go } = setup();
  drive.hooks.create = () => go(b);
  await go(a); await go(b);
  assert.equal(drive.files.filter((f) => !f.trashed).length, 1);
  assert.deepEqual(ids(a), ['a-1', 'b-1']);
  assert.ok(sameData(a.s.data, b.s.data));
});

test('transaksi yang dicatat saat sinkronisasi berjalan tidak hilang', async () => {
  const a = new FakeStore(sample());
  const { drive, go } = setup();
  await go(a);
  a.put('transactions', tx('satu'));
  drive.hooks.upload = async () => a.put('transactions', tx('dua'));
  await go(a);
  const b = new FakeStore();
  await go(b);
  assert.ok(ids(b).includes('satu') && ids(b).includes('dua'));
});

test('kategori bawaan yang sudah dihapus tidak muncul lagi dari perangkat baru', async () => {
  const a = new FakeStore(sample());
  a.remove('categories', 'cat-hiburan');
  const { go } = setup();
  await go(a);
  const b = new FakeStore();
  await go(b);
  assert.equal(b.s.data.categories['cat-hiburan'], undefined);
  await go(a);
  assert.equal(a.s.data.categories['cat-hiburan'], undefined);
});

test('penghapusan besar di Excel meminta persetujuan', async () => {
  const a = new FakeStore(sample());
  for (let i = 0; i < 30; i++) a.put('transactions', tx(`banyak-${i}`));
  const { drive, go } = setup();
  await go(a);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(drive.files[0].revs.at(-1).bytes);
  for (let i = 2; i <= 26; i++) wb.getWorksheet('Transaksi').getRow(i).values = [];
  await drive.upload(drive.files[0].id, await wb.xlsx.writeBuffer());

  let asked = 0;
  assert.ok((await go(a, async (n) => { asked = n; return 'batal'; })).cancelled);
  assert.equal(asked, 25);
  assert.equal(ids(a).length, 34);
  await go(a, async () => 'pulihkan');
  assert.equal(ids(a).length, 34);
  const b = new FakeStore();
  await go(b);
  assert.equal(ids(b).length, 34);
});

test('file yang dibuang ke Sampah dibuat ulang dari data perangkat', async () => {
  const a = new FakeStore(sample());
  const { drive, go } = setup();
  await go(a);
  drive.files[0].trashed = true;
  await go(a);
  assert.equal(drive.files.filter((f) => !f.trashed).length, 1);
  assert.equal(ids(a).length, 4);
});
