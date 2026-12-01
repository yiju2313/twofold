// Optional cloud sync through Firebase (Auth email/password + Firestore).
// Each item is its own document: users/{uid}/items/{collection}__{id} = { col, u, data }.
// Merge rule: the copy with the newer `u` wins, item by item, so phone and computer can both edit offline.
import * as S from './store.js';
import * as P from './photos.js';

const CFG_KEY = 'twofold:firebase';
const V = '10.12.2';
let fb = null;       // loaded SDK pieces
let user = null;
let unsubSnap = null;
let status = { state: 'off', text: '尚未設定' };
const statusListeners = new Set();
const pending = new Map();
let flushTimer = null;
let remoteU = new Map(); // key -> u (what the server has)

export function getConfig() { try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch { return null; } }
export function setConfig(cfg) { if (cfg) localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); else localStorage.removeItem(CFG_KEY); }
export function getStatus() { return status; }
export function getUser() { return user; }
export function onStatus(fn) { statusListeners.add(fn); return () => statusListeners.delete(fn); }
function setStatus(state, text) { status = { state, text }; statusListeners.forEach((f) => f(status)); }

// Accepts the JS snippet Firebase shows ("const firebaseConfig = {...}") or plain JSON.
export function parseConfig(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('找不到設定內容');
  const body = m[0].replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*}/g, '}');
  const cfg = JSON.parse(body);
  if (!cfg.apiKey || !cfg.projectId) throw new Error('設定缺少 apiKey 或 projectId');
  return cfg;
}

async function load() {
  if (fb) return fb;
  const base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [app, auth, fs] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  fb = { app, auth, fs };
  return fb;
}

let started = false;
export async function init() {
  const cfg = getConfig();
  if (!cfg) { setStatus('off', '尚未設定'); return; }
  if (started) return;
  started = true;
  setStatus('busy', '連線中…');
  try {
    await load();
    const app = fb.app.initializeApp(cfg);
    fb.authI = fb.auth.getAuth(app);
    fb.db = fb.fs.getFirestore(app);
    fb.auth.onAuthStateChanged(fb.authI, (u) => {
      user = u;
      if (u) startSync(); else { stopSync(); setStatus('out', '尚未登入'); }
    });
    const queue = (col, item) => {
      if (!user) return;
      pending.set(col + '__' + item.id, { col, item });
      clearTimeout(flushTimer);
      flushTimer = setTimeout(flush, 700);
    };
    S.onLocalChange(queue);
    P.onLocalChange((rec) => queue('photos', rec));
    window.addEventListener('online', () => user && flush());
  } catch (e) {
    console.error(e);
    started = false;
    setStatus('error', '無法載入 Firebase：' + (e.message || e));
  }
}

export async function signIn(email, password, create) {
  const a = fb.auth;
  if (create) await a.createUserWithEmailAndPassword(fb.authI, email, password);
  else await a.signInWithEmailAndPassword(fb.authI, email, password);
}
export async function signOut() { await fb.auth.signOut(fb.authI); }

function itemsRef() { return fb.fs.collection(fb.db, 'users', user.uid, 'items'); }
const clean = (x) => JSON.parse(JSON.stringify(x));

function startSync() {
  stopSync();
  setStatus('busy', '同步中…');
  let first = true;
  unsubSnap = fb.fs.onSnapshot(itemsRef(), (snap) => {
    snap.docChanges().forEach((ch) => {
      if (ch.type === 'removed') return;
      const d = ch.doc.data();
      if (!d || !d.col || !d.data) return;
      remoteU.set(ch.doc.id, d.u || 0);
      if (d.col === 'photos') P.mergeRemote(d.data);
      else S.mergeRemote(d.col, d.data);
    });
    if (first) {
      first = false;
      // Push everything local that the server doesn't have (or has older).
      S.forEachItem((col, item) => {
        const k = col + '__' + item.id;
        if ((remoteU.get(k) || 0) < (item.u || 0)) pending.set(k, { col, item });
      });
      P.all().then((recs) => {
        recs.forEach((rec) => { const k = 'photos__' + rec.id; if ((remoteU.get(k) || 0) < (rec.u || 0)) pending.set(k, { col: 'photos', item: rec }); });
        flush();
      }).catch(() => flush());
    }
    if (!pending.size) setStatus('on', '已同步 ' + new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }));
  }, (err) => { console.error(err); setStatus('error', '同步錯誤：' + err.message); });
}

function stopSync() { if (unsubSnap) { unsubSnap(); unsubSnap = null; } remoteU = new Map(); }

async function flush() {
  if (!user || !pending.size) return;
  setStatus('busy', '上傳中…');
  const items = [...pending.entries()];
  pending.clear();
  try {
    // Firestore caps a batch at 10MB; photos are up to ~0.7MB each.
    const chunks = [];
    let cur = [], size = 0;
    items.forEach((it) => {
      const n = it[1].item.dataUrl ? it[1].item.dataUrl.length : 2000;
      if (cur.length >= 400 || size + n > 7000000) { chunks.push(cur); cur = []; size = 0; }
      cur.push(it); size += n;
    });
    if (cur.length) chunks.push(cur);
    for (const chunk of chunks) {
      const batch = fb.fs.writeBatch(fb.db);
      chunk.forEach(([k, { col, item }]) => {
        batch.set(fb.fs.doc(fb.db, 'users', user.uid, 'items', k.replace(/\//g, '_')), { col, u: item.u || 0, data: clean(item) });
        remoteU.set(k, item.u || 0);
      });
      await batch.commit();
    }
    setStatus('on', '已同步 ' + new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }));
  } catch (e) {
    console.error(e);
    items.forEach(([k, v]) => { if (!pending.has(k)) pending.set(k, v); });
    setStatus('error', navigator.onLine ? '上傳失敗：' + e.message : '離線中，連上網路後會自動上傳');
  }
}
