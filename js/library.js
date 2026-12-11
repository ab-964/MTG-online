/* MTG Tabletop — your own stuff kept in this browser's database (IndexedDB):
 * custom art, your card collection, and the pictures of games you host.
 * Much roomier than localStorage (which is ~5 MB for everything).
 */
(function (root) {
  'use strict';

  const DB_NAME = 'mtgtt';
  const DB_VERSION = 1;
  let dbPromise = null;

  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error('This browser has no database storage.'));
      const req = root.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('arts')) d.createObjectStore('arts', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('collection')) d.createObjectStore('collection', { keyPath: 'name' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Could not open the database.'));
      req.onblocked = () => reject(new Error('Close other tabs of this site and try again.'));
    });
    return dbPromise;
  }

  async function tx(store, mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then((v) => (out = v));
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error || new Error('Database error'));
      t.onabort = () => reject(t.error || new Error('Database error (storage full?)'));
    });
  }
  const req2p = (r) =>
    new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });

  const rid = () => Math.random().toString(16).slice(2, 10) + Date.now().toString(16).slice(-4);

  /* ------------------------------------------------------------ art */

  /** art: { id, name, kind: 'local'|'drive', data?: dataURL, driveId?, added } */
  async function addArt(art) {
    const a = { id: rid(), added: Date.now(), ...art };
    // don't store the same Drive picture twice
    if (a.kind === 'drive') {
      const all = await listArts();
      const same = all.find((x) => x.kind === 'drive' && x.driveId === a.driveId);
      if (same) return same;
    }
    await tx('arts', 'readwrite', (s) => s.put(a));
    if (root.MTGCloud) root.MTGCloud.changed();
    return a;
  }
  /** Store an art exactly as given (used when it comes from your account). */
  const putArtRaw = (a) => tx('arts', 'readwrite', (s) => s.put(a));
  const listArts = () => tx('arts', 'readonly', (s) => req2p(s.getAll())).then((l) => (l || []).sort((a, b) => b.added - a.added));
  const getArt = (id) => tx('arts', 'readonly', (s) => req2p(s.get(id)));
  const deleteArt = (id) => tx('arts', 'readwrite', (s) => s.delete(id));

  /** Link for a Google Drive picture (MPCFill stores its art on Drive). */
  const driveUrl = (id, w = 600) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w}`;

  /** What an art reference looks like on screen. */
  async function artSrc(ref) {
    if (!ref) return null;
    if (ref.kind === 'drive') return driveUrl(ref.driveId);
    if (ref.kind === 'local') {
      const a = await getArt(ref.id);
      return a ? a.data : null;
    }
    return null;
  }

  /** Shrink a picture file to a good card size (keeps it ~100 KB). */
  async function fileToData(file, W = 420, H = 586, q = 0.86) {
    if (!file || !/^image\//.test(file.type)) throw new Error(`${file ? file.name : 'That'} isn't a picture.`);
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error(`Couldn't open ${file.name}.`));
        i.src = url;
      });
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext('2d');
      // MPC print files have a 1/8" bleed all round (2.72 × 3.70 in for a 2.48 × 3.46 in card): trim it
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;
      if (hasBleed(img.width, img.height)) {
        sx = img.width * BLEED_X;
        sy = img.height * BLEED_Y;
        sw = img.width - 2 * sx;
        sh = img.height - 2 * sy;
      }
      const sc = Math.max(W / sw, H / sh);
      const w = sw * sc;
      const h = sh * sc;
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, (W - w) / 2, (H - h) / 2, w, h);
      return cv.toDataURL('image/jpeg', q);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /** Print-ready (bleed) images are 2.72 × 3.70 in; a card is 2.48 × 3.46 in. */
  const BLEED_X = 0.12 / 2.72;
  const BLEED_Y = 0.12 / 3.7;
  const hasBleed = (w, h) => Math.abs(w / h - 2.72 / 3.7) < 0.008;

  /* ------------------------------------------------------ collection */

  /** Cards saved from games: { name, tpl, art?, backArt?, savedAt } */
  const putCollection = (item) =>
    tx('collection', 'readwrite', (s) => s.put({ savedAt: Date.now(), ...item })).then((v) => {
      if (root.MTGCloud) root.MTGCloud.changed();
      return v;
    });
  const listCollection = () => tx('collection', 'readonly', (s) => req2p(s.getAll())).then((l) => (l || []).sort((a, b) => a.name.localeCompare(b.name)));
  const getCollection = (name) => tx('collection', 'readonly', (s) => req2p(s.get(name)));
  const removeCollection = (name) => tx('collection', 'readwrite', (s) => s.delete(name));

  /* -------------------------------------------------- key / value */

  const kvGet = (k) => tx('kv', 'readonly', (s) => req2p(s.get(k)));
  const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
  const kvDel = (k) => tx('kv', 'readwrite', (s) => s.delete(k));

  /** Pictures uploaded in a game you host are kept here, not in the (small) game save. */
  const saveGameImages = (code, images) => kvSet(`gameImages.${code}`, images || {});
  const loadGameImages = (code) => kvGet(`gameImages.${code}`).catch(() => null);
  const deleteGameImages = (code) => kvDel(`gameImages.${code}`).catch(() => {});

  /* ------------------------------------------------- name matching */

  /** MPCFill-style: lower case, no punctuation, no "the". "The Rise of Sozin" → "rise of sozin". */
  function normName(n) {
    return String(n || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\/\//g, ' ') // both halves of split cards
      .replace(/['’`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\bthe\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  /** "Sol Ring (Donut).jpg" / "Lightning Bolt {2289}.jpg" / "Infernal Grasp [INR] {310}.jpg" → "sol ring" */
  function nameFromFile(file) {
    return normName(
      String(file || '')
        .replace(/\.[a-z0-9]{2,5}$/i, '')
        .replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ')
        .replace(/\s_\s/g, ' '),
    );
  }

  /* ---------------------------------------------------------- MPCFill */

  /** Parse an MPCFill order (.xml). Returns { fronts, backs } with { driveId, slots, name, query }. */
  function parseMpcXml(text) {
    const doc = new DOMParser().parseFromString(String(text), 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error("That doesn't look like an MPCFill .xml file.");
    const read = (sel) =>
      [...doc.querySelectorAll(`${sel} > card`)]
        .map((c) => ({
          driveId: (c.querySelector('id') || {}).textContent || '',
          slots: String((c.querySelector('slots') || {}).textContent || '')
            .split(',')
            .map((x) => Number.parseInt(x, 10))
            .filter(Number.isFinite),
          name: (c.querySelector('name') || {}).textContent || '',
          query: (c.querySelector('query') || {}).textContent || '',
        }))
        .filter((c) => /^[\w-]{10,90}$/.test(c.driveId.trim()))
        .map((c) => ({ ...c, driveId: c.driveId.trim() }));
    const fronts = read('fronts');
    const backs = read('backs');
    if (!fronts.length) throw new Error('No cards found in that .xml file.');
    return { fronts, backs };
  }

  /* ---------------------------------------------------- backups */

  /** Everything in one file: saved decks, effects, art, collection. */
  async function exportBackup(decks, effects) {
    const [arts, collection] = await Promise.all([listArts(), listCollection()]);
    return { kind: 'mtgtt-backup', version: 1, exportedAt: Date.now(), decks, effects, arts, collection };
  }
  async function importBackup(data) {
    if (!data || data.kind !== 'mtgtt-backup') throw new Error("That isn't a deck backup file.");
    for (const a of data.arts || []) await tx('arts', 'readwrite', (s) => s.put(a));
    for (const c of data.collection || []) await tx('collection', 'readwrite', (s) => s.put(c));
    return { decks: data.decks || [], effects: data.effects || {}, arts: (data.arts || []).length, collection: (data.collection || []).length };
  }

  /** How much space is used / allowed (where the browser tells us). */
  async function usage() {
    try {
      const e = await navigator.storage.estimate();
      return { used: e.usage || 0, quota: e.quota || 0 };
    } catch {
      return null;
    }
  }
  /** Ask the browser not to clear our data when space is low (Chrome / Firefox). */
  async function persist() {
    try {
      if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
    } catch {
      /* ignore */
    }
    return false;
  }

  const api = {
    addArt, putArtRaw, listArts, getArt, deleteArt, driveUrl, artSrc, fileToData,
    putCollection, listCollection, getCollection, removeCollection,
    saveGameImages, loadGameImages, deleteGameImages,
    normName, nameFromFile, parseMpcXml, exportBackup, importBackup, usage, persist,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MTGLibrary = api;
})(typeof window !== 'undefined' ? window : globalThis);
