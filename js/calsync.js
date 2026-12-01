// Two-way sync between Twofold plans and iCloud Calendar, through serve.py on the Mac.
//  - Events from the calendars you pick become plans (all-day events become dated to-dos).
//  - Plans made in Twofold are written to a calendar named "Twofold".
//  - Editing a plan in Twofold updates its event; editing the event in Calendar updates the plan.
//  - Deleting on either side deletes on the other.
// Links (plan id ↔ event) are kept on this Mac only, in localStorage.
import * as S from './store.js';
import { ymd, addDays } from './util.js';

const KEY = 'twofold:icloud';
const WINDOW_BACK = 14, WINDOW_AHEAD = 120;

let cfg = load();
let server = null;          // null = unknown, false = not running under serve.py, object = /status
let running = false, again = false, timer = null;
let last = { at: cfg.lastAt || 0, msg: cfg.lastMsg || '', error: '' };
const listeners = new Set();

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} }
const emit = () => listeners.forEach((f) => f());
export function onChange(f) { listeners.add(f); }
export function config() { return cfg; }
export function lastResult() { return last; }
export function serverInfo() { return server; }
export function linkFor(planId) { return cfg.links?.[planId] || null; }

async function api(path, body) {
  const r = await fetch('/api/cal/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  let j = {};
  try { j = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return j;
}

export async function probe() {
  try { server = await api('status'); } catch { server = false; }
  if (server && server.configured && !cfg.calendars) { try { await refreshCalendars(); } catch {} }
  emit();
  return server;
}

export async function login(user, password) {
  const r = await api('login', { user, password });
  await probe();
  cfg.calendars = r.calendars;
  save(); emit();
  return r.calendars;
}

export async function logout() {
  await api('logout', {});
  cfg = {}; save();
  await probe();
}

export async function refreshCalendars() {
  const r = await api('calendars');
  cfg.calendars = r.calendars;
  save(); emit();
  return r.calendars;
}

export function setImport(url, on, catId) {
  cfg.imports = cfg.imports || {};
  if (on) cfg.imports[url] = { catId: catId ?? cfg.imports[url]?.catId ?? '' };
  else delete cfg.imports[url];
  save(); emit();
}

export async function enable(on) {
  cfg.enabled = on;
  if (on && !cfg.twofoldCal) {
    const r = await api('ensure', {});
    cfg.twofoldCal = r.url;
  }
  save(); emit();
  if (on) syncNow();
}

// ---------------------------------------------------------------- mapping

function planFromEvent(ev, existing) {
  const catId = ev.twofoldCat && S.get('cats', ev.twofoldCat) ? ev.twofoldCat
    : existing?.catId ?? cfg.imports?.[ev.cal]?.catId ?? '';
  return {
    ...(existing || {}),
    title: ev.title, catId, date: ev.date, start: ev.start, end: ev.end,
    rep: ev.days && ev.days.length ? { days: ev.days } : null,
    until: ev.until || null, skip: ev.skip || [],
    goalId: existing?.goalId ?? null
  };
}

function payload(p) {
  return { id: p.id, title: p.title, date: p.date, start: p.start, end: p.end, days: p.rep?.days || [], until: p.until || null, skip: p.skip || [], cat: p.catId || '' };
}

function sameAsEvent(p, ev) {
  const a = payload(p);
  return a.title === ev.title && a.date === ev.date && a.start === ev.start && a.end === ev.end &&
    JSON.stringify(a.days) === JSON.stringify(ev.days || []) && (a.until || null) === (ev.until || null) &&
    JSON.stringify([...a.skip].sort()) === JSON.stringify([...(ev.skip || [])].sort());
}

function inWindow(p, from, to) {
  if (p.rep) return !p.until || p.until >= from;
  return p.date >= from && p.date <= to;
}

// ---------------------------------------------------------------- the sync

export function syncSoon(ms = 8000) {
  if (!cfg.enabled || !server || !server.configured) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, ms);
}

export async function syncNow() {
  if (!cfg.enabled) return;
  if (running) { again = true; return; }
  running = true; last.error = ''; emit();
  const n = { in: 0, out: 0, del: 0, todo: 0 };
  try {
    if (server === null) await probe();
    if (!server || !server.configured) throw new Error('serve.py 沒有在跑，或還沒登入 iCloud');
    cfg.links = cfg.links || {};
    cfg.todoLinks = cfg.todoLinks || {};
    const today = ymd();
    const from = addDays(today, -WINDOW_BACK), to = addDays(today, WINDOW_AHEAD);
    const urls = [...Object.keys(cfg.imports || {}), cfg.twofoldCal].filter(Boolean);
    const res = await fetch('/api/cal/events?from=' + from + '&to=' + to + '&cals=' + encodeURIComponent(urls.join('\n'))).then((r) => r.json());
    if (res.error) throw new Error(res.error);
    const failed = new Set(res.events.filter((e) => e.calError).map((e) => e.calError));
    const events = res.events.filter((e) => !e.calError);
    const byKey = new Map(events.map((e) => [e.key, e]));
    const linkByKey = new Map(Object.entries(cfg.links).map(([pid, l]) => [l.key, pid]));

    // 1) calendar → Twofold
    for (const ev of events) {
      if (ev.allDay) {
        const tid = Object.keys(cfg.todoLinks).find((id) => cfg.todoLinks[id].key === ev.key);
        const t = tid && S.get('todos', tid);
        if (!tid) {
          const nt = S.put('todos', { title: ev.title, catId: cfg.imports?.[ev.cal]?.catId || '', date: ev.date, done: false, goalId: null });
          cfg.todoLinks[nt.id] = { key: ev.key, etag: ev.etag }; n.todo++;
        } else if (t && cfg.todoLinks[tid].etag !== ev.etag) {
          S.patch('todos', tid, { title: ev.title, date: ev.date });
          cfg.todoLinks[tid].etag = ev.etag;
        }
        continue;
      }
      let pid = linkByKey.get(ev.key);
      // An event Twofold wrote earlier but whose link was lost (e.g. browser data cleared).
      if (!pid && ev.twofoldId && S.raw('plans')[ev.twofoldId]) {
        pid = ev.twofoldId;
        cfg.links[pid] = { key: ev.key, href: ev.href, etag: '', cal: ev.cal, syncedU: 0 };
      }
      if (!pid) {
        const p = S.put('plans', planFromEvent(ev, null));
        cfg.links[p.id] = { key: ev.key, href: ev.href, etag: ev.etag, cal: ev.cal, readonly: !!ev.readonly, syncedU: S.raw('plans')[p.id].u };
        n.in++;
        continue;
      }
      const link = cfg.links[pid];
      const raw = S.raw('plans')[pid];
      if (!raw || raw.del) continue; // deleted in Twofold — handled below
      if (link.ignored) continue;
      const localChanged = (raw.u || 0) > (link.syncedU || 0);
      const remoteChanged = ev.etag !== link.etag;
      if (remoteChanged && (!localChanged || link.readonly || (ev.lastMod && ev.lastMod > raw.u))) {
        if (!sameAsEvent(raw, ev)) { S.put('plans', planFromEvent(ev, raw)); n.in++; }
        Object.assign(link, { etag: ev.etag, href: ev.href, syncedU: S.raw('plans')[pid].u });
      } else if (localChanged && !link.readonly) {
        if (sameAsEvent(raw, ev)) link.syncedU = raw.u;
        else {
          try {
            const r = await api('save', { href: link.href, etag: link.etag, cal: link.cal, plan: payload(raw) });
            Object.assign(link, { etag: r.etag, syncedU: raw.u }); n.out++;
          } catch (e) { if (e.status !== 409) throw e; link.etag = ''; /* retry next round with the server's version */ }
        }
      } else if (remoteChanged) link.etag = ev.etag;
    }

    // 2) events that disappeared from the calendar → delete the plan / to-do
    for (const [pid, link] of Object.entries(cfg.links)) {
      if (byKey.has(link.key) || failed.has(link.cal) || !urls.includes(link.cal)) continue;
      const raw = S.raw('plans')[pid];
      if (!raw || raw.del) { delete cfg.links[pid]; continue; }
      if (!inWindow(raw, from, to)) continue;
      if (link.ignored) { delete cfg.links[pid]; continue; }
      S.remove('plans', pid); delete cfg.links[pid]; n.del++;
    }
    for (const [tid, l] of Object.entries(cfg.todoLinks)) {
      if (byKey.has(l.key)) continue;
      const t = S.raw('todos')[tid];
      if (t && !t.del && !t.done && t.date >= from && t.date <= to) S.remove('todos', tid);
      if (!t || t.del || (t.date >= from && t.date <= to)) delete cfg.todoLinks[tid];
    }

    // 3) plans deleted in Twofold → delete the event
    for (const [pid, link] of Object.entries(cfg.links)) {
      const raw = S.raw('plans')[pid];
      if (raw && !raw.del) continue;
      if (link.readonly) { link.ignored = true; continue; } // can't delete one instance of a fancy repeat; just stop showing it
      try { await api('delete', { href: link.href, etag: link.etag || null }); } catch (e) { if (e.status !== 409) throw e; }
      delete cfg.links[pid]; n.del++;
    }

    // 4) new plans made in Twofold → the "Twofold" calendar
    if (cfg.twofoldCal) {
      for (const p of S.all('plans')) {
        if (cfg.links[p.id] || !inWindow(p, from, to)) continue;
        const r = await api('save', { cal: cfg.twofoldCal, plan: payload(p) });
        cfg.links[p.id] = { key: r.uid, href: r.href, etag: r.etag, cal: cfg.twofoldCal, syncedU: p.u };
        n.out++;
      }
    }

    last = { at: Date.now(), msg: `收到 ${n.in}、寫入 ${n.out}、刪除 ${n.del}${n.todo ? '、全天事件 ' + n.todo : ''}${res.errors?.length ? '（' + res.errors.length + ' 筆讀不懂，略過）' : ''}`, error: '' };
    cfg.lastAt = last.at; cfg.lastMsg = last.msg;
  } catch (e) {
    console.error(e);
    last.error = e.message || String(e);
  } finally {
    save();
    running = false;
    emit();
    if (again) { again = false; syncSoon(1000); }
  }
}

export function isSyncing() { return running; }

export async function start() {
  await probe();
  if (!server) return; // plain static server or hosted page: feature unavailable
  if (server.configured && cfg.enabled) syncNow();
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncSoon(1500); });
  S.onLocalChange((col) => { if (col === 'plans') syncSoon(); });
}
