// Queen Aurora — penyimpanan lokal (IndexedDB). Semua data tetap di perangkat pengguna.
const DB_NAME = 'queen-aurora';
const DB_VERSION = 1;
const STORES = {
  tracks: { keyPath: 'id', indexes: ['folderId'] },
  blobs: {},        // isi audio untuk lagu yang diimpor (HP / browser tanpa akses folder)
  art: {},          // sampul album: key → Blob
  folders: { keyPath: 'id' },
  handles: {},      // trackId → FileSystemFileHandle (file tunggal di desktop)
  playlists: { keyPath: 'id' },
  stations: { keyPath: 'id' },
  kv: {},           // pengaturan, preset EQ, status pemutaran
};

let dbp = null;
export function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      // Migrasi bertahap: setiap versi hanya menambah apa yang belum ada.
      for (const [name, cfg] of Object.entries(STORES)) {
        let st;
        if (!db.objectStoreNames.contains(name)) st = db.createObjectStore(name, cfg.keyPath ? { keyPath: cfg.keyPath } : undefined);
        else st = req.transaction.objectStore(name);
        for (const ix of cfg.indexes || []) if (!st.indexNames.contains(ix)) st.createIndex(ix, ix);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); location.reload(); };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => console.warn('Database sedang dipakai jendela lain');
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

async function store(name, mode = 'readonly') {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export const db = {
  async get(name, key) { return wrap((await store(name)).get(key)); },
  async all(name) { return wrap((await store(name)).getAll()); },
  async keys(name) { return wrap((await store(name)).getAllKeys()); },
  async put(name, value, key) { return wrap((await store(name, 'readwrite')).put(value, key)); },
  async del(name, key) { return wrap((await store(name, 'readwrite')).delete(key)); },
  async clear(name) { return wrap((await store(name, 'readwrite')).clear()); },
  async byIndex(name, index, value) { return wrap((await store(name)).index(index).getAll(value)); },
  /** Tulis banyak data dalam satu transaksi (aman & cepat). */
  async putMany(name, values) {
    if (!values.length) return;
    const d = await openDB();
    await new Promise((res, rej) => {
      const tx = d.transaction(name, 'readwrite'); const st = tx.objectStore(name);
      for (const v of values) st.put(v);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    });
  },
  async delMany(name, keys) {
    if (!keys.length) return;
    const d = await openDB();
    await new Promise((res, rej) => {
      const tx = d.transaction(name, 'readwrite'); const st = tx.objectStore(name);
      for (const k of keys) st.delete(k);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  },
};

export const kv = {
  get: (k, d = null) => db.get('kv', k).then(v => (v === undefined ? d : v)).catch(() => d),
  set: (k, v) => db.put('kv', v, k).catch(e => console.warn('kv.set', k, e)),
};

/** Minta penyimpanan permanen agar browser tidak menghapus data saat ruang menipis. */
export async function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) {}
  return false;
}
export async function storageEstimate() {
  try { if (navigator.storage && navigator.storage.estimate) return await navigator.storage.estimate(); } catch (e) {}
  return null;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
