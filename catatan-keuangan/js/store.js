// Penyimpanan lokal (IndexedDB). Aplikasi selalu membaca dan menulis di sini dulu,
// jadi tetap berfungsi tanpa internet. Google Drive menyusul lewat sinkronisasi.
import { defaultData, emptyData, normalize, SCHEMA_ID, upgrade } from './schema.js';
import { merge3 } from './merge.js';

const DB = 'catatan-keuangan', STORE = 'kv';
const listeners = new Set();
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel(DB) : null;
let db;
let mem = { data: emptyData(), sync: {} };

const wrap = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });

// Baca-ubah-tulis dalam satu transaksi IndexedDB, supaya dua tab tidak saling menimpa.
function transact(mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
    const os = tx.objectStore(STORE);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(tx.error);
    fn((k) => wrap(os.get(k)), (k, v) => { os.put(v, k); }).then((r) => { result = r; }, (e) => { try { tx.abort(); } catch { /* sudah selesai */ } reject(e); });
  });
}
const emit = (source) => listeners.forEach((fn) => fn(source));
function publish(source) {
  channel?.postMessage('ubah');
  emit(source);
}

export const store = {
  get data() { return mem.data; },
  get sync() { return mem.sync; },
  subscribe(fn) { listeners.add(fn); },

  async open() {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    db = await wrap(req);
    await transact('readwrite', async (get, put) => {
      const [data, base, version] = await Promise.all([get('data'), get('base'), get('skema')]);
      if (data && version === SCHEMA_ID) return;
      put('data', data ? upgrade(data) : defaultData());
      if (base) put('base', upgrade(base));
      put('skema', SCHEMA_ID);
    });
    await this.reload();
    if (channel) channel.onmessage = async () => { await this.reload(); emit('tab-lain'); };
    navigator.storage?.persist?.().catch(() => {});
  },
  async reload() {
    const { data, sync } = await this.readAll();
    mem = { data, sync };
  },
  // Salinan lengkap; tabel yang belum dikenal versi lama diisi kosong.
  readAll: () => transact('readonly', async (get) => {
    const [data, base, sync] = await Promise.all([get('data'), get('base'), get('sync')]);
    return { data: { ...emptyData(), ...data }, base: base ? { ...emptyData(), ...base } : null, sync: sync || {} };
  }),

  // fn menerima { put(tabel, baris), remove(tabel, id), data } dan boleh mengubah banyak baris sekaligus.
  async commit(fn) {
    const data = await transact('readwrite', async (get, put) => {
      const draft = { ...emptyData(), ...(await get('data')) };
      const now = new Date().toISOString();
      fn({
        data: draft,
        put: (table, rec) => { draft[table][rec.id] = normalize(table, { ...rec, updatedAt: now }); },
        remove: (table, id) => { delete draft[table][id]; },
      });
      put('data', draft);
      return draft;
    });
    mem = { ...mem, data };
    publish('ubah');
  },

  // Menyimpan hasil sinkronisasi. Perubahan yang dibuat pengguna selama proses berjalan ikut digabung.
  async commitSync({ snapshot, merged, base, sync }) {
    mem = await transact('readwrite', async (get, put) => {
      const data = merge3(snapshot, { ...emptyData(), ...(await get('data')) }, merged);
      put('data', data);
      put('base', base);
      put('sync', sync);
      return { data, sync };
    });
    publish('sinkron');
  },
  async forgetDrive() {
    await transact('readwrite', async (get, put) => { put('base', undefined); put('sync', {}); });
    mem = { ...mem, sync: {} };
    publish('sinkron');
  },
  async reset() {
    await transact('readwrite', async (get, put) => { put('data', defaultData()); put('base', undefined); put('sync', {}); });
    await this.reload();
    publish('ubah');
  },
};
