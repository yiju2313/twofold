// Editors (modals) for plans, actual entries, to-dos, habits, goals, categories.
import * as S from './store.js';
import * as C from './calc.js';
import * as A from './actions.js';
import { modal, closeAll, swatches, daysPicker, wireForm, formData, options, toast, confirmBox } from './ui.js';
import { esc, ymd, pad, hm2min, min2hm, dayStartMs, weekday } from './util.js';

const hhmm = (m) => { m = Math.round(Math.max(0, Math.min(1439, m))); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
const catOpts = (v) => options(C.cats(), v);
const goalOpts = (v) => options(C.goals(), v, '（不連結目標）');

function actions(isEdit, delLabel = '刪除') {
  return `<div class="modal-actions">${isEdit ? `<button type="button" class="btn danger left" data-del>${delLabel}</button>` : ''}<button type="button" class="btn" data-cancel>取消</button><button type="submit" class="btn primary">儲存</button></div>`;
}
function wire(box, onSave, onDel) {
  wireForm(box);
  box.querySelector('[data-cancel]').onclick = closeAll;
  box.querySelector('form').onsubmit = (e) => { e.preventDefault(); if (onSave(formData(box)) !== false) closeAll(); };
  const d = box.querySelector('[data-del]');
  if (d && onDel) d.onclick = onDel;
}

// ---------- plan ----------
export function editPlan({ plan, date = ymd(), start, end } = {}) {
  const p = plan || {};
  const isEdit = !!plan;
  const s = p.start || hhmm(start ?? Math.ceil((new Date().getHours() * 60 + new Date().getMinutes()) / 15) * 15);
  const e = p.end || hhmm(end ?? hm2min(s) + 60);
  const days = p.rep?.days || [];
  const box = modal(`<form><h2>${isEdit ? '編輯計畫' : '新增計畫'}</h2>
    <div class="field"><label for="f-t">名稱</label><input id="f-t" type="text" name="title" value="${esc(p.title || '')}" required autofocus></div>
    <div class="two">
      <div class="field"><label for="f-c">分類</label><select id="f-c" name="catId">${catOpts(p.catId)}</select></div>
      <div class="field"><label for="f-g">目標</label><select id="f-g" name="goalId">${goalOpts(p.goalId)}</select></div>
    </div>
    <div class="field"><label for="f-d">${days.length ? '從哪天開始' : '日期'}</label><input id="f-d" type="date" name="date" value="${p.date || date}" required></div>
    <div class="two">
      <div class="field"><label for="f-s">開始</label><input id="f-s" type="time" name="start" value="${s}" required></div>
      <div class="field"><label for="f-e">結束</label><input id="f-e" type="time" name="end" value="${e}" required></div>
    </div>
    <div class="field"><span class="lbl">每週重複（不選＝只有這一天）</span>${daysPicker('days', days)}</div>
    <div class="field"><label for="f-u">重複到（可留空）</label><input id="f-u" type="date" name="until" value="${p.until || ''}"></div>
    ${actions(isEdit)}</form>`);
  wire(box, (f) => {
    if (!f.title.trim()) return false;
    const ds = f.days ? f.days.split(',').filter(Boolean).map(Number) : [];
    S.put('plans', { ...p, title: f.title.trim(), catId: f.catId, goalId: f.goalId || null, date: f.date, start: f.start, end: f.end, rep: ds.length ? { days: ds } : null, until: f.until || null, skip: p.skip || [] });
    toast(isEdit ? '已更新計畫' : '已新增計畫');
  }, async () => {
    if (p.rep) {
      const all = await confirmBox('要刪掉整個重複系列嗎？（取消＝只刪這一天）', '刪整個系列');
      A.deleteOccurrence({ plan: p, date }, all);
    } else S.remove('plans', p.id);
    closeAll(); toast('已刪除');
  });
}

// ---------- actual entry (補記 / edit) ----------
export function editEntry({ entry, date = ymd(), start, end, planId, occDate, habitId, todoId, title, catId } = {}) {
  const en = entry || {};
  const isEdit = !!entry;
  const d = en.start ? ymd(new Date(en.start)) : date;
  const s = en.start ? hhmm((en.start - dayStartMs(d)) / 60000) : hhmm(start ?? 0);
  const eM = en.end ? (en.end - dayStartMs(d)) / 60000 : (en.start ? (Date.now() - dayStartMs(d)) / 60000 : (end ?? hm2min(s) + 30));
  const e = hhmm(eM);
  const occs = C.occurrences(d);
  const pid = en.planId ?? planId ?? '';
  const hid = en.habitId ?? habitId ?? '';
  const box = modal(`<form><h2>${isEdit ? '編輯實際紀錄' : '補記實際時間'}</h2>
    <div class="field"><label for="e-t">做了什麼</label><input id="e-t" type="text" name="title" value="${esc(en.title ?? title ?? '')}" autofocus></div>
    <div class="two">
      <div class="field"><label for="e-c">分類</label><select id="e-c" name="catId">${catOpts(en.catId ?? catId)}</select></div>
      <div class="field"><label for="e-d">日期</label><input id="e-d" type="date" name="date" value="${d}" required></div>
    </div>
    <div class="two">
      <div class="field"><label for="e-s">開始</label><input id="e-s" type="time" name="start" value="${s}" required></div>
      <div class="field"><label for="e-e">結束${isEdit && !en.end ? '（計時中）' : ''}</label><input id="e-e" type="time" name="end" value="${e}" ${isEdit && !en.end ? 'disabled' : 'required'}></div>
    </div>
    <div class="field"><label for="e-p">對應的計畫</label><select id="e-p" name="planId"><option value="">計畫外</option>${occs.map((o) => `<option value="${o.plan.id}" ${o.plan.id === pid ? 'selected' : ''}>${esc(o.plan.title)} ${o.plan.start}–${o.plan.end}</option>`).join('')}</select></div>
    <div class="field"><label for="e-h">算進習慣</label><select id="e-h" name="habitId">${options(C.habits(), hid, '（不算）')}</select></div>
    ${actions(isEdit)}</form>`);
  // Picking a plan fills title + category.
  box.querySelector('#e-p').onchange = (ev) => {
    const p = S.get('plans', ev.target.value);
    if (p) { box.querySelector('#e-t').value = p.title; box.querySelector('#e-c').value = p.catId; }
  };
  box.querySelector('#e-h').onchange = (ev) => {
    const h = S.get('habits', ev.target.value);
    if (h && !box.querySelector('#e-t').value) { box.querySelector('#e-t').value = h.name; if (h.catId) box.querySelector('#e-c').value = h.catId; }
  };
  wire(box, (f) => {
    const t = f.title.trim() || S.get('plans', f.planId)?.title || C.cat(f.catId).name;
    if (isEdit) {
      const d0 = dayStartMs(f.date);
      const st = d0 + hm2min(f.start) * 60000;
      let endMs = en.end ? d0 + hm2min(f.end) * 60000 : null;
      if (endMs && endMs <= st) endMs += 86400000;
      S.put('entries', { ...en, title: t, catId: f.catId, planId: f.planId || null, occDate: f.planId ? f.date : null, habitId: f.habitId || null, goalId: C.goalOf({ planId: f.planId, habitId: f.habitId, todoId: en.todoId }) || en.goalId || null, start: st, end: endMs });
    } else {
      A.logEntry({ date: f.date, start: f.start, end: f.end, title: t, catId: f.catId, planId: f.planId, habitId: f.habitId, todoId });
    }
    toast('已記下實際時間');
  }, () => { S.remove('entries', en.id); closeAll(); toast('已刪除紀錄'); });
}

// ---------- to-do ----------
export function editTodo(todo, defaults = {}) {
  const t = todo || defaults;
  const isEdit = !!todo;
  const box = modal(`<form><h2>${isEdit ? '編輯待辦' : '新增待辦'}</h2>
    <div class="field"><label for="t-t">待辦事項</label><input id="t-t" type="text" name="title" value="${esc(t.title || '')}" required autofocus></div>
    <div class="two">
      <div class="field"><label for="t-c">分類</label><select id="t-c" name="catId">${catOpts(t.catId)}</select></div>
      <div class="field"><label for="t-g">目標</label><select id="t-g" name="goalId">${goalOpts(t.goalId)}</select></div>
    </div>
    <div class="field"><label for="t-d">日期（留空＝隨時）</label><input id="t-d" type="date" name="date" value="${t.date || ''}"></div>
    ${actions(isEdit)}</form>`);
  wire(box, (f) => {
    if (!f.title.trim()) return false;
    S.put('todos', { ...(todo || {}), title: f.title.trim(), catId: f.catId, goalId: f.goalId || null, date: f.date || null, done: todo?.done || false });
  }, () => { S.remove('todos', todo.id); closeAll(); });
}

// ---------- habit ----------
export function editHabit(habit, defaults = {}) {
  const h = habit || defaults;
  const isEdit = !!habit;
  const box = modal(`<form><h2>${isEdit ? '編輯習慣' : '新增習慣'}</h2>
    <div class="field"><label for="h-n">習慣名稱</label><input id="h-n" type="text" name="name" value="${esc(h.name || '')}" required autofocus></div>
    <div class="two">
      <div class="field"><label for="h-m">每次目標（分鐘）</label><input id="h-m" type="number" min="0" step="5" name="target" value="${h.target ?? 15}"></div>
      <div class="field"><label for="h-c">分類</label><select id="h-c" name="catId">${catOpts(h.catId)}</select></div>
    </div>
    <div class="field"><label for="h-g">連結到目標</label><select id="h-g" name="goalId">${goalOpts(h.goalId)}</select></div>
    <div class="field"><span class="lbl">哪幾天要做（不選＝每天）</span>${daysPicker('days', h.days || [])}</div>
    <div class="field"><span class="lbl">顏色</span>${swatches('color', h.color || '#2F7D7A')}</div>
    ${actions(isEdit)}</form>`);
  wire(box, (f) => {
    if (!f.name.trim()) return false;
    const ds = f.days ? f.days.split(',').filter(Boolean).map(Number) : [];
    S.put('habits', { ...(habit || {}), name: f.name.trim(), target: Number(f.target) || 0, catId: f.catId, goalId: f.goalId || null, days: ds, color: f.color, from: habit?.from || ymd(), order: habit?.order ?? C.habits().length });
  }, async () => { if (await confirmBox('刪除這個習慣？過去的時間紀錄會保留。', '刪除')) S.remove('habits', habit.id); });
}

// ---------- goal ----------
export function editGoal(goal) {
  const g = goal || {};
  const isEdit = !!goal;
  const box = modal(`<form><h2>${isEdit ? '編輯目標' : '新增目標'}</h2>
    <div class="field"><label for="g-n">目標</label><input id="g-n" type="text" name="name" value="${esc(g.name || '')}" required autofocus></div>
    <div class="field"><label for="g-o">說明</label><input id="g-o" type="text" name="note" value="${esc(g.note || '')}" placeholder="例如：三個月計畫"></div>
    <div class="field"><label for="g-d">期限（可留空）</label><input id="g-d" type="date" name="deadline" value="${g.deadline || ''}"></div>
    <div class="field"><span class="lbl">顏色</span>${swatches('color', g.color || '#2F7D7A')}</div>
    ${actions(isEdit)}</form>`);
  wire(box, (f) => {
    if (!f.name.trim()) return false;
    S.put('goals', { ...(goal || {}), name: f.name.trim(), note: f.note.trim(), deadline: f.deadline || null, color: f.color, order: goal?.order ?? C.goals().length });
  }, async () => { if (await confirmBox('刪除這個目標？連結的習慣和計畫會保留。', '刪除')) S.remove('goals', goal.id); });
}

// ---------- category ----------
export function editCat(c) {
  const isEdit = !!c;
  const box = modal(`<form><h2>${isEdit ? '編輯分類' : '新增分類'}</h2>
    <div class="field"><label for="c-n">名稱</label><input id="c-n" type="text" name="name" value="${esc(c?.name || '')}" required autofocus></div>
    <div class="two">
      <div class="field"><label for="c-e">小組件圖示（可放一個 emoji）</label><input id="c-e" type="text" name="emoji" value="${esc(c?.emoji || '')}" maxlength="4" placeholder="例如 📚"></div>
      <div class="field"><span class="lbl">顯示在小組件</span><label class="row" style="min-height:44px;font-size:14px"><input type="checkbox" name="quick" ${c?.quick === false ? '' : 'checked'} style="width:20px;height:20px"> 放進快速計時</label></div>
    </div>
    <div class="field"><span class="lbl">顏色</span>${swatches('color', c?.color || '#3F6FD8')}</div>
    ${actions(isEdit)}</form>`);
  wire(box, (f) => {
    if (!f.name.trim()) return false;
    S.put('cats', { ...(c || {}), name: f.name.trim(), color: f.color, emoji: f.emoji.trim(), quick: !!f.quick, order: c?.order ?? C.cats().length });
  }, async () => { if (await confirmBox('刪除這個分類？用到它的紀錄會變成「未分類」。', '刪除')) S.remove('cats', c.id); });
}

export { hhmm, min2hm, weekday };
