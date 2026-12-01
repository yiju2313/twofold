// "開始計時" sheet: pick what you're starting now.
import * as S from './store.js';
import * as C from './calc.js';
import * as A from './actions.js';
import { modal, closeAll, options, toast, I } from './ui.js';
import { esc, ymd, nowMin } from './util.js';

export function quickStart() {
  const today = ymd();
  const st = C.dayStats(today);
  const n = nowMin();
  const suggest = st.occInfo.filter((oi) => !oi.live && oi.occ.e > n - 30 && !oi.mine.length).slice(0, 4);
  const habits = C.habits().filter((h) => C.habitScheduled(h, today) && !['done'].includes(C.habitStatus(h, today)));
  const todos = S.all('todos').filter((t) => !t.done && (!t.date || t.date === today)).slice(0, 6);
  const chip = (attrs, label) => `<button type="button" class="btn sm" ${attrs}>${I.play} ${esc(label)}</button>`;
  const box = modal(`<form><h2>開始計時</h2>
    ${suggest.length || habits.length || todos.length ? `<div class="field"><span class="lbl">一鍵開始</span><div class="row wrap">
      ${suggest.map((oi) => chip(`data-occ="${oi.occ.key}"`, oi.occ.plan.title + ' ' + oi.occ.plan.start)).join('')}
      ${habits.map((h) => chip(`data-habit="${h.id}"`, h.name)).join('')}
      ${todos.map((t) => chip(`data-todo="${t.id}"`, t.title)).join('')}
    </div></div>` : ''}
    <div class="field"><label for="q-t">或輸入要做的事（計畫外）</label><input id="q-t" type="text" name="title" placeholder="例如：讀書、洗衣服" autofocus></div>
    <div class="field"><label for="q-c">分類</label><select id="q-c" name="catId">${options(C.cats(), '')}</select></div>
    <div class="modal-actions"><button type="button" class="btn" data-cancel>取消</button><button type="submit" class="btn primary">${I.play} 開始</button></div></form>`);
  box.querySelector('[data-cancel]').onclick = closeAll;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-occ],button[data-habit],button[data-todo]'); if (!b) return;
    e.preventDefault();
    if (b.dataset.occ) { const oi = st.occInfo.find((x) => x.occ.key === b.dataset.occ); A.startFromOcc(oi.occ); toast('開始計時：' + oi.occ.plan.title); }
    if (b.dataset.habit) { const h = S.get('habits', b.dataset.habit); A.startFromHabit(h); toast('開始計時：' + h.name); }
    if (b.dataset.todo) { const t = S.get('todos', b.dataset.todo); A.startFromTodo(t); toast('開始計時：' + t.title); }
    closeAll();
  });
  box.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    const title = box.querySelector('#q-t').value.trim();
    const catId = box.querySelector('#q-c').value;
    A.startTimer({ title: title || C.cat(catId).name, catId });
    closeAll(); toast('開始計時');
  };
}
