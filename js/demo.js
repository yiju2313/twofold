// Sample data so every page has something to show. Loaded only from Settings.
import * as S from './store.js';
import { ymd, addDays, dayStartMs, hm2min, weekday } from './util.js';

export function loadDemo() {
  const today = ymd();
  const now = Date.now();
  const g1 = S.put('goals', { name: '英文 B1 → B2', note: '三個月計畫', deadline: addDays(today, 90), color: '#2F7D7A', order: 0 });
  const g2 = S.put('goals', { name: 'France', note: '法文入門', color: '#6D5BB8', order: 1 });
  const g3 = S.put('goals', { name: '秋季學期', note: 'ENSF608 · 611 · 612', color: '#3F6FD8', order: 2 });
  if (!S.get('cats', 'english')) S.put('cats', { id: 'english', name: 'English', color: '#2F7D7A', order: 4 });
  if (!S.get('cats', 'french')) S.put('cats', { id: 'french', name: 'French', color: '#6D5BB8', order: 5 });

  const from = addDays(today, -29);
  const h = [
    S.put('habits', { name: 'voc', target: 20, catId: 'english', goalId: g1.id, color: '#2F7D7A', from, order: 0 }),
    S.put('habits', { name: 'Speak', target: 15, catId: 'english', goalId: g1.id, color: '#3F6FD8', from, order: 1 }),
    S.put('habits', { name: '復盤', target: 10, catId: 'life', color: '#A0662A', from, order: 2 }),
    S.put('habits', { name: 'France', target: 15, catId: 'french', goalId: g2.id, color: '#6D5BB8', from, order: 3 })
  ];
  const logs = ['ddxdddpddxddddddxdddpdddddddd', 'xdxpxdxxddxdxpxxdxdxdxxdpxdxd', 'dxdxddxxdddxdxddpxddxddxdddxd', 'dddddxddddddddddddddddddddddd'];
  const avg = [17, 12, 12, 16];
  h.forEach((hab, i) => {
    for (let k = 0; k < 29; k++) {
      const c = logs[i][k];
      if (c === 'x') continue;
      const d = addDays(from, k);
      const startMin = 21 * 60 + i * 25;
      const len = c === 'p' ? Math.round(hab.target * 0.6) : avg[i] + ((k * 7 + i) % 5) - 2;
      const s = dayStartMs(d) + startMin * 60000;
      S.put('entries', { title: hab.name, catId: hab.catId, habitId: hab.id, goalId: hab.goalId || null, start: s, end: s + len * 60000 });
    }
  });

  const plan = (title, catId, start, end, extra = {}) => S.put('plans', { title, catId, start, end, date: extra.date || today, ...extra });
  // Recurring schedule (from a week ago so past days have it too).
  const since = addDays(today, -7);
  const pEat = plan('吃飯', 'life', '12:15', '13:00', { date: since, rep: { days: [0, 1, 2, 3, 4, 5, 6] } });
  const p608 = plan('ENSF608 Databases', 'school', '14:00', '14:50', { date: since, rep: { days: [1, 3, 5] }, goalId: g3.id });
  const p611c = plan('ENSF611 Machine Learn Software Engg', 'school', '12:30', '13:45', { date: since, rep: { days: [2, 4] }, goalId: g3.id });
  S.put('todos', { title: '612 project', catId: 'assign', goalId: g3.id, date: null, done: false });

  // Yesterday in full, today only up to now.
  [addDays(today, -1), today].forEach((day) => {
    const wd = weekday(day);
    const pPlay = plan('Play', 'play', '07:45', '09:15', { date: day });
    const pAsg = plan('Assignments', 'assign', '09:25', '11:25', { date: day });
    const pMeet = wd === 2 || wd === 4 ? null : plan('group meeting', 'school', '13:00', '14:00', { date: day, goalId: g3.id });
    const p611 = plan('611 project', 'assign', '16:30', '18:00', { date: day, goalId: g3.id });
    const d0 = dayStartMs(day);
    const ent = (title, catId, s, e, p) => {
      const a = d0 + hm2min(s) * 60000, b = d0 + hm2min(e) * 60000;
      if (a >= now) return;
      S.put('entries', { title, catId, planId: p ? p.id : null, occDate: p ? day : null, goalId: p?.goalId || null, start: a, end: b > now ? null : b });
    };
    ent('Play', 'play', '07:45', '09:15', pPlay);
    ent('Assignments', 'assign', '09:25', '11:18', pAsg);
    ent('Play', 'play', '11:23', '12:16');
    ent('吃飯', 'life', '12:16', '13:00', pEat);
    if (pMeet) ent('group meeting', 'school', '13:00', '14:00', pMeet);
    if (wd === 2 || wd === 4) ent('ENSF611 Machine Learn Software Engg', 'school', '13:00', '13:45', p611c);
    if ([1, 3, 5].includes(wd)) ent('ENSF608 Databases', 'school', '14:00', '14:50', p608);
    ent('611 project', 'assign', '16:30', '17:45', p611);
  });
}
