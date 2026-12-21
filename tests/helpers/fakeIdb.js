'use strict';
// A small in-memory IndexedDB for tests: open/upgrade, transactions that complete after their requests,
// and put/get/delete/getAllKeys. Values are kept as given (a real browser copies Blobs into its storage).

/** @param {{failPut?: (key: string) => boolean}} opts  failPut: make that put fail with QuotaExceededError */
function createFakeIdb({ failPut } = {}) {
  const dbs = new Map(); // name -> {version, stores: Map<string, Map>}
  const later = fn => setTimeout(fn, 0);
  const newRequest = () => ({ result: undefined, error: null, onsuccess: null, onerror: null });

  function connection(db) {
    return {
      createObjectStore(name) { if (!db.stores.has(name)) db.stores.set(name, new Map()); },
      transaction(storeName, mode) {
        const store = db.stores.get(storeName);
        if (!store) throw Object.assign(new Error(`no store ${storeName}`), { name: 'NotFoundError' });
        const tx = { mode, error: null, oncomplete: null, onerror: null, onabort: null };
        let pending = 0;
        let failed = false;
        let done = false;
        const settle = () => later(() => {
          if (pending || done) return;
          done = true;
          if (failed) { if (tx.onerror) tx.onerror(); if (tx.onabort) tx.onabort(); } else if (tx.oncomplete) tx.oncomplete();
        });
        settle(); // a transaction with no requests completes too
        const op = fn => {
          const req = newRequest();
          pending++;
          later(() => {
            try { req.result = fn(); if (req.onsuccess) req.onsuccess(); } catch (err) { req.error = err; tx.error = err; failed = true; if (req.onerror) req.onerror(); }
            pending--;
            settle();
          });
          return req;
        };
        const writable = () => { if (mode !== 'readwrite') throw Object.assign(new Error('read-only transaction'), { name: 'ReadOnlyError' }); };
        tx.objectStore = () => ({
          put: (value, key) => op(() => {
            writable();
            if (failPut && failPut(key)) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
            store.set(key, value);
            return key;
          }),
          get: key => op(() => store.get(key)),
          delete: key => op(() => { writable(); store.delete(key); }),
          getAllKeys: () => op(() => [...store.keys()]),
        });
        return tx;
      },
    };
  }

  return {
    dbs,
    /** The keys currently in a store, for assertions. */
    keys(dbName, storeName) { const db = dbs.get(dbName); return db && db.stores.get(storeName) ? [...db.stores.get(storeName).keys()] : []; },
    open(name, version = 1) {
      const req = newRequest();
      later(() => {
        let db = dbs.get(name);
        const upgrade = !db || db.version < version;
        if (!db) { db = { version, stores: new Map() }; dbs.set(name, db); }
        req.result = connection(db);
        if (upgrade) { db.version = version; if (req.onupgradeneeded) req.onupgradeneeded(); }
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    },
  };
}

module.exports = { createFakeIdb };
