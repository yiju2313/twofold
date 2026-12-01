// User actions that touch several collections.
import * as S from './store.js';
import { goalOf, running, habitStatus } from './calc.js';
import { ymd, dayStartMs, hm2min } from './util.js';

export function startTimer(opts = {}) {
  stopTimer();
  return S.put('entries', {
    title: opts.title || '',
    catId: opts.catId || '',
    planId: opts.planId || null,
    occDate: opts.occDate || null,
    habitId: opts.habitId || null,
    todoId: opts.todoId || null,
    goalId: opts.goalId || goalOf(opts),
    start: opts.start || Date.now(),
    end: null
  });
}

export function stopTimer() {
  const r = running();
  if (!r) return null;
  const end = Date.now();
  if (end - r.start < 30000) { S.remove('entries', r.id); return null; } // under 30s: treat as accidental
  const done = S.patch('entries', r.id, { end });
  // A to-do started from the list gets ticked when its timer stops.
  if (r.todoId) S.patch('todos', r.todoId, { done: true, doneAt: end });
  return done;
}

export function startFromOcc(occ) {
  const p = occ.plan;
  return startTimer({ title: p.title, catId: p.catId, planId: p.id, occDate: occ.date });
}
export function startFromHabit(h) { return startTimer({ title: h.name, catId: h.catId, habitId: h.id }); }
export function startFromTodo(t) { return startTimer({ title: t.title, catId: t.catId, todoId: t.id }); }

// Manual "補記": date + HH:MM range.
export function logEntry({ date, start, end, title, catId, planId, occDate, habitId, todoId }) {
  const d0 = dayStartMs(date);
  let s = hm2min(start), e = hm2min(end);
  if (e <= s) e += 1440;
  return S.put('entries', {
    title, catId, planId: planId || null, occDate: occDate || (planId ? date : null), habitId: habitId || null, todoId: todoId || null,
    goalId: goalOf({ planId, habitId, todoId }), start: d0 + s * 60000, end: d0 + e * 60000
  });
}

export function toggleTodo(t) {
  S.patch('todos', t.id, t.done ? { done: false, doneAt: null } : { done: true, doneAt: Date.now() });
}

export function toggleHabit(h, date = ymd()) {
  const id = h.id + '|' + date;
  const st = habitStatus(h, date);
  const cur = S.get('checks', id);
  if (st === 'done' && cur?.done) S.put('checks', { id, done: false });
  else if (st === 'done') S.put('checks', { id, done: false }); // done by timer; cannot un-time, keep as is
  else S.put('checks', { id, done: true });
}

export function deleteOccurrence(occ, all) {
  const p = occ.plan;
  if (!p.rep || all) S.remove('plans', p.id);
  else S.patch('plans', p.id, { skip: [...(p.skip || []), occ.date] });
}
