// Masuk dengan akun Google dan mengakses satu file Excel di Google Drive.
//
// Izin yang diminta hanya "drive.file": aplikasi cuma bisa melihat file yang dibuatnya
// sendiri, bukan seluruh isi Drive Anda.
import { CONFIG } from '../config.js';
import { uid } from './util.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const APP_KEY = 'aplikasi', APP_VALUE = 'catatan-keuangan';
const FIELDS = 'id,name,headRevisionId,webViewLink,createdTime,trashed';

export class DriveError extends Error {
  // kind: 'masuk' (perlu login) | 'offline' | 'galat'
  constructor(kind, message) { super(message); this.name = 'DriveError'; this.kind = kind; }
}

// ---------- Login ----------
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)));

export const auth = {
  get clientId() { return (CONFIG.googleClientId || read('klien') || '').trim(); },
  set clientId(v) { write('klien', v.trim() || null); },
  get redirectUri() { return location.origin + location.pathname.replace(/index\.html$/, ''); },
  // Alamat selain localhost wajib HTTPS menurut aturan Google.
  get originAllowed() { return location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname); },
  get account() { return read('akun'); },
  set account(v) { write('akun', v); },
  get token() {
    const t = read('token');
    return t && t.until > Date.now() + 60000 ? t.value : null;
  },
  get connected() { return !!read('terhubung'); },

  // silent: minta token baru tanpa menampilkan layar apa pun (hanya berhasil bila sudah pernah masuk).
  login({ silent = false } = {}) {
    const state = uid('s');
    write('login', { state, hash: location.hash, silent });
    const p = new URLSearchParams({
      client_id: this.clientId, redirect_uri: this.redirectUri, response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'false',
    });
    if (silent) p.set('prompt', 'none');
    if (this.account?.email) p.set('login_hint', this.account.email);
    else if (!silent) p.set('prompt', 'select_account');
    location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${p}`);
  },
  // Dipanggil saat aplikasi dibuka: menangkap jawaban Google di alamat halaman.
  // Mengembalikan null bila memang tidak ada jawaban.
  consumeResponse() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (!p.has('access_token') && !(p.has('error') && p.has('state'))) return null;
    const pending = read('login');
    write('login', null);
    history.replaceState(null, '', location.pathname + location.search + (pending?.hash || ''));
    if (!pending || pending.state !== p.get('state')) return { ok: false, silent: false, error: 'state' };
    if (p.has('error')) return { ok: false, silent: pending.silent, error: p.get('error') };
    if (!(p.get('scope') || '').split(' ').includes(SCOPE)) return { ok: false, silent: false, error: 'scope' };
    write('token', { value: p.get('access_token'), until: Date.now() + Number(p.get('expires_in') || 3600) * 1000 });
    write('terhubung', true);
    return { ok: true, silent: pending.silent };
  },
  dropToken() { write('token', null); },
  logout() { ['token', 'terhubung', 'akun', 'login'].forEach((k) => write(k, null)); },
};

// ---------- API Drive ----------
async function call(url, { method = 'GET', headers = {}, body, as = 'json' } = {}) {
  if (!auth.token) throw new DriveError('masuk', 'Sesi Google sudah berakhir.');
  let res;
  try {
    res = await fetch(url, { method, body, cache: 'no-store', headers: { Authorization: `Bearer ${auth.token}`, ...headers } });
  } catch {
    throw new DriveError('offline', 'Tidak ada koneksi ke Google Drive.');
  }
  if (res.ok) {
    try {
      return as === 'bytes' ? await res.arrayBuffer() : await res.json();
    } catch {
      throw new DriveError('offline', 'Koneksi terputus saat mengunduh.');
    }
  }
  if (res.status === 401) {
    auth.dropToken();
    throw new DriveError('masuk', 'Sesi Google sudah berakhir.');
  }
  const info = await res.json().catch(() => null);
  const reason = info?.error?.errors?.[0]?.reason || '';
  if (res.status === 404) throw new DriveError('hilang', 'File tidak ditemukan di Google Drive.');
  if (reason === 'accessNotConfigured') throw new DriveError('galat', 'Google Drive API belum diaktifkan di Google Cloud Console (README, langkah 2).');
  if (reason === 'storageQuotaExceeded') throw new DriveError('galat', 'Penyimpanan Google Drive Anda penuh.');
  if (res.status === 429 || res.status >= 500 || /rateLimit/i.test(reason)) throw new DriveError('offline', 'Google Drive sedang sibuk. Akan dicoba lagi.');
  throw new DriveError('galat', `Google Drive menolak permintaan (${res.status}${reason && ' ' + reason}).`);
}
const file = (f) => ({ id: f.id, name: f.name, rev: f.headRevisionId, link: f.webViewLink, trashed: !!f.trashed });
const enc = encodeURIComponent;

export const drive = {
  async whoami() {
    const { user } = await call(`${API}/about?fields=user(displayName,emailAddress)`);
    return { name: user.displayName, email: user.emailAddress };
  },
  // File dicari lewat penanda tersembunyi, bukan namanya, jadi boleh diganti nama atau dipindah folder.
  // Bila ada lebih dari satu, semua perangkat sepakat memakai yang paling lama.
  async locate() {
    const q = `appProperties has { key='${APP_KEY}' and value='${APP_VALUE}' } and trashed = false`;
    const { files } = await call(`${API}/files?q=${enc(q)}&orderBy=createdTime&pageSize=10&fields=files(${FIELDS})`);
    return files.length ? file(files[0]) : null;
  },
  async head(id) {
    return file(await call(`${API}/files/${enc(id)}?fields=${FIELDS}`));
  },
  download: (id) => call(`${API}/files/${enc(id)}?alt=media`, { as: 'bytes' }),
  async create(bytes) {
    const mark = uid('batas');
    const meta = { name: CONFIG.namaFile, mimeType: XLSX, appProperties: { [APP_KEY]: APP_VALUE } };
    const body = new Blob([
      `--${mark}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${mark}\r\nContent-Type: ${XLSX}\r\n\r\n`,
      bytes, `\r\n--${mark}--`,
    ]);
    return file(await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, { method: 'POST', body, headers: { 'Content-Type': `multipart/related; boundary=${mark}` } }));
  },
  async upload(id, bytes) {
    return file(await call(`${UPLOAD}/files/${enc(id)}?uploadType=media&fields=${FIELDS}`, { method: 'PATCH', body: new Blob([bytes]), headers: { 'Content-Type': XLSX } }));
  },
  trash: (id) => call(`${API}/files/${enc(id)}?fields=id`, { method: 'PATCH', body: '{"trashed":true}', headers: { 'Content-Type': 'application/json' } }),
  // ID revisi dari yang terlama ke yang terbaru.
  async revisions(id) {
    const out = [];
    let page = '';
    do {
      const r = await call(`${API}/files/${enc(id)}/revisions?pageSize=1000&fields=nextPageToken,revisions(id)${page && '&pageToken=' + enc(page)}`);
      out.push(...(r.revisions || []).map((x) => x.id));
      page = r.nextPageToken || '';
    } while (page);
    return out;
  },
  // Google hanya mengizinkan unduhan revisi lama yang ditandai "simpan selamanya",
  // jadi tandanya dipasang sebentar lalu dilepas lagi.
  async downloadRevision(id, rev) {
    const url = `${API}/files/${enc(id)}/revisions/${enc(rev)}`;
    const keep = (v) => call(`${url}?fields=id`, { method: 'PATCH', body: JSON.stringify({ keepForever: v }), headers: { 'Content-Type': 'application/json' } });
    await keep(true);
    try {
      return await call(`${url}?alt=media`, { as: 'bytes' });
    } finally {
      await keep(false).catch(() => {});
    }
  },
};
