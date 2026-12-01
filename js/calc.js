// Derived data: plan occurrences, actual time per day, plan-vs-actual stats, habits, goals.
import * as S from './store.js';
import { addDays, weekday, hm2min, ymd, dayStartMs, overlap, nowMin, daysBetween } from './util.js';

export function cat(id) {
  return S.get('cats', id) || { id: '', name: '未分類', color: '#8C918E' };
}
export function cats() { return S.all('cats').sort((a, b) => (a.order ?? 99) - (b.order ?? 99)); }

// ---------- plans ----------
export function planOccursOn(p, date) {
  if (p.skip && p.skip.includes(date)) return false;
  if (!p.rep) return p.date === date;
  if (date < p.date) return false;
  if (p.until && date > p.until) return false;
  return (p.rep.days || []).includes(weekday(date));
}

export function occurrences(date) {
  return S.all('plans')
    .filter((p) => planOccursOn(p, date))
    .map((p) => ({ plan: p, date, s: hm2min(p.start), e: Math.max(hm2min(p.end), hm2min(p.start) + 5), key: p.id + '@' + date }))
    .sort((a, b) => a.s - b.s);
}

// ---------- actual entries ----------
export function running() { return S.all('entries').find((e) => !e.end) || null; }

// Per-render memo; app.js clears it before each render.
let memo = new Map();
export function clearCache() { memo = new Map(); }

export function entriesOn(date) {
  const k = 'e' + date;
  if (!memo.has(k)) memo.set(k, computeEntriesOn(date));
  return memo.get(k);
}

function computeEntriesOn(date) {
  const d0 = dayStartMs(date), d1 = d0 + 86400000, now = Date.now();
  return S.all('entries')
    .map((en) => {
      const end = en.end || now;
      if (end <= d0 || en.start >= d1) return null;
      return { entry: en, s: (Math.max(en.start, d0) - d0) / 60000, e: (Math.min(end, d1) - d0) / 60000, live: !en.end };
    })
    .filter(Boolean)
    .sort((a, b) => a.s - b.s);
}

function linked(occ, ent) {
  return ent.entry.planId === occ.plan.id && (ent.entry.occDate === occ.date || !ent.entry.occDate);
}

// Plan vs actual for one day.
export function dayStats(date) {
  const k = 'd' + date;
  if (!memo.has(k)) memo.set(k, computeDayStats(date));
  return memo.get(k);
}

function computeDayStats(date) {
  const today = ymd();
  const occs = occurrences(date);
  const ents = entriesOn(date);
  const cut = date < today ? 1440 : date > today ? -1 : nowMin();
  const byCat = {};
  const add = (cid, k, v) => { byCat[cid] = byCat[cid] || { p: 0, a: 0 }; byCat[cid][k] += v; };

  let planned = 0, plannedSoFar = 0, matched = 0;
  const occInfo = occs.map((o) => {
    const len = o.e - o.s;
    planned += len;
    add(o.plan.catId, 'p', len);
    const mine = ents.filter((en) => linked(o, en) || (!en.entry.planId && en.entry.catId === o.plan.catId && overlap(o.s, o.e, en.s, en.e) > 0));
    const actualMin = mine.reduce((t, en) => t + (en.e - en.s), 0);
    const ov = mine.reduce((t, en) => t + overlap(o.s, o.e, en.s, en.e), 0);
    const started = cut > o.s;
    if (started) { plannedSoFar += Math.min(o.e, cut) - o.s; matched += Math.min(ov, Math.min(o.e, cut) - o.s); }
    const first = mine[0], last = mine[mine.length - 1];
    return { occ: o, actualMin, started, first, last, live: mine.some((m) => m.live), mine };
  });

  let actual = 0, unplanned = 0;
  const unplannedList = [];
  ents.forEach((en) => {
    const len = en.e - en.s;
    actual += len;
    add(en.entry.catId, 'a', len);
    const matches = occInfo.some((oi) => oi.mine.includes(en));
    // Habit time was planned by the habit itself, so it isn't "計畫外".
    if (!matches && !en.entry.habitId) { unplanned += len; unplannedList.push(en); }
  });

  const accuracy = plannedSoFar > 0 ? matched / plannedSoFar : null;

  // Deviations in plain words.
  const devs = [];
  occInfo.forEach((oi) => {
    const o = oi.occ, t = o.plan.title;
    if (!oi.started) return;
    if (!oi.mine.length) {
      if (cut >= o.e) devs.push({ at: o.s, kind: 'skip', title: t + ' 沒有做', note: '計畫 ' + fmt(o.s) + '–' + fmt(o.e) });
      return;
    }
    const startDiff = oi.first.s - o.s;
    if (Math.abs(startDiff) >= 5) devs.push({ at: oi.first.s, kind: startDiff > 0 ? 'late' : 'early', title: t + (startDiff > 0 ? ' 晚 ' : ' 早 ') + Math.round(Math.abs(startDiff)) + ' 分鐘開始', note: '計畫 ' + fmt(o.s) + '，實際 ' + fmt(oi.first.s) });
    if (oi.live) return;
    const endDiff = oi.last.e - o.e;
    if (Math.abs(endDiff) >= 5) devs.push({ at: oi.last.e, kind: endDiff > 0 ? 'over' : 'short', title: t + (endDiff > 0 ? ' 超時 ' : ' 提早 ') + Math.round(Math.abs(endDiff)) + ' 分鐘結束', note: '計畫 ' + Math.round(o.e - o.s) + ' 分鐘，實際 ' + Math.round(oi.actualMin) + ' 分鐘' });
  });
  unplannedList.forEach((en) => devs.push({ at: en.s, kind: 'unplanned', title: '計畫外：' + (en.entry.title || cat(en.entry.catId).name) + ' ' + Math.round(en.e - en.s) + ' 分鐘', note: fmt(en.s) + '–' + fmt(en.e) }));
  devs.sort((a, b) => a.at - b.at);

  return { date, occs, ents, occInfo, planned, actual, unplanned, unplannedList, accuracy, byCat, devs };
}

function fmt(m) { m = Math.round(m); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); }

export function rangeStats(from, days) {
  const out = { planned: 0, actual: 0, unplanned: 0, byCat: {}, days: [], accNum: 0, accDen: 0 };
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    const st = dayStats(d);
    out.days.push(st);
    out.planned += st.planned; out.actual += st.actual; out.unplanned += st.unplanned;
    Object.entries(st.byCat).forEach(([k, v]) => { out.byCat[k] = out.byCat[k] || { p: 0, a: 0 }; out.byCat[k].p += v.p; out.byCat[k].a += v.a; });
    if (st.accuracy !== null) {
      const w = st.occInfo.filter((x) => x.started).reduce((t, x) => t + (x.occ.e - x.occ.s), 0);
      out.accNum += st.accuracy * w; out.accDen += w;
    }
  }
  out.accuracy = out.accDen ? out.accNum / out.accDen : null;
  return out;
}

// ---------- habits ----------
export function habits() { return S.all('habits').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.u - b.u); }

export function habitScheduled(h, date) {
  if (h.from && date < h.from) return false;
  return !h.days || h.days.length === 0 || h.days.includes(weekday(date));
}

export function habitMinutes(h, date) {
  return entriesOn(date).filter((en) => en.entry.habitId === h.id).reduce((t, en) => t + (en.e - en.s), 0);
}

// 'done' | 'partial' | 'miss' | 'today' | 'future' | 'off'
export function habitStatus(h, date) {
  const today = ymd();
  if (!habitScheduled(h, date)) return 'off';
  const checked = !!S.get('checks', h.id + '|' + date)?.done;
  const min = habitMinutes(h, date);
  const target = h.target || 0;
  if (checked || (min > 0 && min >= target)) return 'done';
  if (min > 0) return 'partial';
  if (date > today) return 'future';
  if (date === today) return 'today';
  return 'miss';
}

export function habitStreak(h) {
  let d = ymd(), n = 0;
  if (['today', 'off'].includes(habitStatus(h, d))) d = addDays(d, -1);
  for (let i = 0; i < 800; i++) {
    const st = habitStatus(h, d);
    if (st === 'done' || st === 'partial') n++;
    else if (st !== 'off') break;
    if (h.from && d <= h.from) break;
    d = addDays(d, -1);
  }
  return n;
}

export function habitRange(h, from, days) {
  let sched = 0, done = 0, minSum = 0, minDays = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i);
    if (d > ymd()) break;
    const st = habitStatus(h, d);
    if (st === 'off' || st === 'today' || st === 'future') continue;
    sched++;
    if (st === 'done' || st === 'partial') done++;
    const m = habitMinutes(h, d);
    if (m > 0) { minSum += m; minDays++; }
  }
  return { sched, done, rate: sched ? done / sched : null, avg: minDays ? minSum / minDays : null, minSum };
}

// ---------- goals ----------
export function goals() { return S.all('goals').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.u - b.u); }

export function goalWeek(goal, weekStart) {
  const hs = habits().filter((h) => h.goalId === goal.id);
  const ps = S.all('plans').filter((p) => p.goalId === goal.id);
  const ts = S.all('todos').filter((t) => t.goalId === goal.id);
  let planned = 0, actual = 0, doneCount = 0, totalCount = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    hs.forEach((h) => {
      if (!habitScheduled(h, d)) return;
      planned += h.target || 0; totalCount++;
      const st = habitStatus(h, d);
      if (st === 'done' || st === 'partial') doneCount++;
    });
    ps.forEach((p) => {
      if (!planOccursOn(p, d)) return;
      planned += hm2min(p.end) - hm2min(p.start); totalCount++;
      if (entriesOn(d).some((en) => en.entry.planId === p.id && (en.entry.occDate || d) === d)) doneCount++;
    });
    entriesOn(d).forEach((en) => { if (en.entry.goalId === goal.id) actual += en.e - en.s; });
  }
  return { hs, ps, ts, planned, actual, doneCount, totalCount };
}

export function goalOf({ planId, habitId, todoId }) {
  if (planId) return S.get('plans', planId)?.goalId || null;
  if (habitId) return S.get('habits', habitId)?.goalId || null;
  if (todoId) return S.get('todos', todoId)?.goalId || null;
  return null;
}

export function daysUntil(date) { return daysBetween(ymd(), date); }
