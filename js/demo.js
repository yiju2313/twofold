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

  const plan = (title, catId, start, end, extra = {}) => S.put('plans', { title, catId, start, end, date: today, ...extra });
  const pPlay = plan('Play', 'play', '07:45', '09:15');
  const pAsg = plan('Assignments', 'assign', '09:25', '11:25');
  const pEat = plan('吃飯', 'life', '12:15', '13:00', { rep: { days: [0, 1, 2, 3, 4, 5, 6] } });
  const pMeet = plan('group meeting', 'school', '13:00', '14:00', { rep: { days: [weekday(today)] }, goalId: g3.id });
  const p608 = plan('ENSF608 Databases', 'school', '14:00', '14:50', { rep: { days: [1, 3, 5] }, goalId: g3.id });
  plan('ENSF611 Machine Learn Software Engg', 'school', '12:30', '13:45', { rep: { days: [2, 4] }, goalId: g3.id });
  const p611 = plan('611 project', 'assign', '16:30', '18:00', { goalId: g3.id });
  S.put('todos', { title: '612 project', catId: 'assign', goalId: g3.id, date: null, done: false });

  // Today's actual time, only up to now.
  const d0 = dayStartMs(today);
  const ent = (title, catId, s, e, planId) => {
    const a = d0 + hm2min(s) * 60000, b = d0 + hm2min(e) * 60000;
    if (a >= now) return;
    const plan = planId && S.get('plans', planId);
    S.put('entries', { title, catId, planId: planId || null, occDate: planId ? today : null, goalId: plan?.goalId || null, start: a, end: b > now ? null : b });
  };
  ent('Play', 'play', '07:45', '09:15', pPlay.id);
  ent('Assignments', 'assign', '09:25', '11:18', pAsg.id);
  ent('Play', 'play', '11:23', '12:16');
  ent('吃飯', 'life', '12:16', '13:00', pEat.id);
  ent('group meeting', 'school', '13:00', '14:00', pMeet.id);
  if ([1, 3, 5].includes(weekday(today))) ent('ENSF608 Databases', 'school', '14:00', '14:50', p608.id);
  ent('611 project', 'assign', '16:30', '17:45', p611.id);
}
