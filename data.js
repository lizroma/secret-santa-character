import { FIREBASE_CONFIG } from './config.js';

const parts = (p) => p.split('/').filter(Boolean);

// ---------- Modo local (solo este navegador, útil para probar) ----------
function localAdapter() {
  const KEY = 'ss_local_db';
  const listeners = new Set();
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('ss_local') : null;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (t) => localStorage.setItem(KEY, JSON.stringify(t));
  const getAt = (t, ps) => {
    let n = t;
    for (const k of ps) { if (n == null || typeof n !== 'object') return null; n = n[k]; }
    return n === undefined ? null : n;
  };
  const setAt = (t, ps, val) => {
    let n = t;
    for (let i = 0; i < ps.length - 1; i++) {
      if (typeof n[ps[i]] !== 'object' || n[ps[i]] === null) n[ps[i]] = {};
      n = n[ps[i]];
    }
    const last = ps[ps.length - 1];
    if (val === null || val === undefined) delete n[last]; else n[last] = val;
    return t;
  };
  const emit = () => listeners.forEach((l) => l());
  if (bc) bc.onmessage = emit;
  window.addEventListener('storage', (e) => { if (e.key === KEY) emit(); });

  const api = {
    mode: 'local',
    async get(path) { return getAt(load(), parts(path)); },
    async set(path, val) {
      save(setAt(load(), parts(path), val));
      emit();
      if (bc) bc.postMessage(1);
    },
    async update(path, obj) {
      const t = load();
      for (const [k, v] of Object.entries(obj)) setAt(t, [...parts(path), ...parts(k)], v);
      save(t);
      emit();
      if (bc) bc.postMessage(1);
    },
    async remove(path) { return api.set(path, null); },
    on(path, cb) {
      const fn = () => cb(getAt(load(), parts(path)));
      listeners.add(fn);
      setTimeout(fn, 0);
      return () => listeners.delete(fn);
    },
  };
  return api;
}

// ---------- Firebase Realtime Database (compartido en tiempo real) ----------
async function firebaseAdapter(cfg) {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{ initializeApp }, { getDatabase, ref, onValue, set, update, remove, get }] = await Promise.all([
    import(base + 'firebase-app.js'),
    import(base + 'firebase-database.js'),
  ]);
  const dbi = getDatabase(initializeApp(cfg));
  return {
    mode: 'firebase',
    async get(p) { return (await get(ref(dbi, p))).val(); },
    set: (p, v) => set(ref(dbi, p), v === undefined ? null : v),
    update: (p, o) => update(ref(dbi, p), o),
    remove: (p) => remove(ref(dbi, p)),
    on: (p, cb) => onValue(ref(dbi, p), (s) => cb(s.val())),
  };
}

export async function createDb() {
  if (FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.databaseURL) {
    try { return await firebaseAdapter(FIREBASE_CONFIG); }
    catch (e) { console.error('No se pudo iniciar Firebase, uso modo local', e); }
  }
  return localAdapter();
}
