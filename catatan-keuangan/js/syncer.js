// Menentukan KAPAN sinkronisasi berjalan dan status yang ditampilkan. Langkahnya ada di sync.js.
import { auth, drive } from './drive.js';
import { excel } from './excel-client.js';
import { runSync } from './sync.js';
import { store } from './store.js';
import { sameData } from './merge.js';
import { anySheetOpen, choose } from './ui.js';

const AFTER_EDIT = 2500; // jeda setelah mencatat, supaya beberapa perubahan terkirim sekaligus
const POLL = 45000; // seberapa sering memeriksa perubahan dari perangkat lain selama aplikasi terbuka
const SILENT_GAP = 10 * 60000;

// lepas: belum terhubung | masuk: perlu login ulang | jalan | beres | offline | galat
export const status = { state: 'lepas', message: '' };
const listeners = new Set();
export const onStatus = (fn) => listeners.add(fn);
function set(state, message = '') {
  if (state === status.state && message === status.message) return;
  Object.assign(status, { state, message });
  listeners.forEach((fn) => fn(status));
}

let timer, running = null, declined = false;
export function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(syncNow, delay);
}

async function askDelete(count) {
  if (declined) return 'batal';
  const answer = await choose({
    title: `${count} transaksi hilang dari file Excel`,
    text: 'Transaksi ini ada di perangkat ini, tetapi barisnya sudah tidak ada di file Excel di Google Drive. Apa yang harus dilakukan?',
    choices: [
      { value: 'pulihkan', label: 'Kembalikan ke file Excel', style: 'primary' },
      { value: 'hapus', label: `Hapus ${count} transaksi di sini juga`, style: 'danger' },
      { value: 'batal', label: 'Putuskan nanti' },
    ],
  });
  declined = !answer || answer === 'batal';
  return answer || 'batal';
}

export function syncNow({ manual = false } = {}) {
  if (manual) declined = false;
  if (running) return running.then(() => { if (store.data) schedule(500); });
  if (!auth.connected) { set('lepas'); return Promise.resolve(); }
  if (!auth.token) { set('masuk'); return Promise.resolve(); }
  if (!navigator.onLine) { set('offline', 'Tidak ada internet.'); return Promise.resolve(); }
  const work = async () => {
    const quiet = setTimeout(() => set('jalan'), 400); // pemeriksaan singkat tidak perlu mengganti status
    try {
      if (!auth.account) auth.account = await drive.whoami();
      const { file, cancelled } = await runSync({ drive, store, excel, confirmDelete: askDelete });
      clearTimeout(quiet);
      localStorage.setItem('file', JSON.stringify({ name: file.name, link: file.link }));
      localStorage.setItem('sinkron-terakhir', String(Date.now()));
      if (cancelled) set('galat', 'Menunggu keputusan Anda tentang transaksi yang hilang dari Excel. Tekan Sinkronkan untuk memilih.');
      else set('beres');
    } catch (e) {
      clearTimeout(quiet);
      if (e.kind === 'masuk') set('masuk');
      else if (e.kind === 'offline') set('offline', e.message);
      else {
        console.error(e);
        set('galat', e.message);
      }
    }
  };
  // Kunci antar-tab: hanya satu tab yang menyinkronkan pada satu waktu.
  running = (navigator.locks ? navigator.locks.request('sinkron', work) : work()).finally(() => { running = null; });
  return running;
}

// Token Google berlaku satu jam. Bila sudah habis, minta yang baru tanpa layar login,
// asalkan internet benar-benar ada dan pengguna belum mulai menyentuh apa pun.
async function renewSilently() {
  if (!auth.connected || auth.token || !auth.clientId || !navigator.onLine || anySheetOpen()) return;
  if (localStorage.getItem('masuk-otomatis') === 'mati') return;
  if (Date.now() - Number(sessionStorage.getItem('coba-masuk') || 0) < SILENT_GAP) return;
  let touched = false;
  const touch = () => { touched = true; };
  ['pointerdown', 'keydown'].forEach((t) => addEventListener(t, touch, { once: true, capture: true }));
  try {
    await fetch('https://www.googleapis.com/generate_204', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(2500) });
  } catch {
    return;
  }
  if (touched || anySheetOpen() || document.hidden) return;
  sessionStorage.setItem('coba-masuk', String(Date.now()));
  auth.login({ silent: true });
}

export async function startSync() {
  store.subscribe((source) => { if (source === 'ubah') schedule(AFTER_EDIT); });
  addEventListener('online', () => schedule(0));
  addEventListener('offline', () => auth.connected && set('offline', 'Tidak ada internet.'));
  document.addEventListener('visibilitychange', () => {
    if (!auth.connected) return;
    if (document.hidden) { if (running === null && timer) syncNow(); } else if (auth.token) syncNow(); else { set('masuk'); renewSilently(); }
  });
  setInterval(() => { if (!document.hidden) syncNow(); }, POLL);
  const first = syncNow();
  renewSilently();
  return first;
}
export async function hasUnsynced() {
  const { data, base } = await store.readAll();
  return !base || !sameData(data, base);
}
