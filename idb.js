// Tiny IndexedDB key/value store. Needed because FileSystemDirectoryHandle
// objects can be stored in IndexedDB but not in chrome.storage.
const idb = (() => {
  const DB = 'text-file-saver';
  const STORE = 'kv';

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function run(mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  return {
    get: (key) => run('readonly', (s) => s.get(key)),
    set: (key, val) => run('readwrite', (s) => s.put(val, key)),
    del: (key) => run('readwrite', (s) => s.delete(key)),
  };
})();
