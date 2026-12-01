// 五年日記: the same date across a five-year cycle, with that day's time summary.
import * as S from '../store.js';
import * as C from '../calc.js';
import { I } from '../ui.js';
import { esc, ymd, addDays, parseYmd, pad, WD, dur } from '../util.js';

function summary(ds) {
  const st = C.dayStats(ds);
  if (!st.planned && !st.actual) return '';
  const cats = Object.entries(st.byCat).filter(([, v]) => v.a > 0).sort((a, b) => b[1].a - a[1].a);
  return `<div style="display:flex;flex-direction:column;gap:6px;background:#F7F6F2;border-radius:12px;padding:10px 12px">
    <div class="row wrap" style="gap:4px 14px;font-size:13px;color:var(--ink2)"><span>計畫 <b style="color:var(--ink)">${dur(st.planned)}</b></span><span>實際 <b style="color:var(--ink)">${dur(st.actual)}</b></span>${st.accuracy !== null ? `<span>準確度 <b style="color:var(--accent)">${Math.round(st.accuracy * 100)}%</b></span>` : ''}${st.unplanned ? `<span>計畫外 <b style="color:var(--over)">${dur(st.unplanned)}</b></span>` : ''}</div>
    ${cats.length ? `<div class="stackbar" aria-hidden="true">${cats.map(([id, v]) => `<div style="flex:${Math.round(v.a)};background:${C.cat(id).color}"></div>`).join('')}</div>
    <div class="row wrap" style="gap:2px 12px;font-size:12px;color:var(--ink2)">${cats.map(([id, v]) => `<span>${esc(C.cat(id).name)} ${dur(v.a)}</span>`).join('')}</div>` : ''}
  </div>`;
}

export function render(ctx) {
  const d = parseYmd(ctx.date);
  const mm = d.getMonth() + 1, dd = d.getDate();
  const nowY = new Date().getFullYear();
  let start = S.meta().diaryStartYear || nowY;
  if (nowY > start + 4) start += 5 * Math.floor((nowY - start) / 5);
  const today = ymd();
  let rows = '';
  for (let y = start; y < start + 5; y++) {
    const ds = y + '-' + pad(mm) + '-' + pad(dd);
    const valid = parseYmd(ds).getDate() === dd;
    const wd = valid ? '週' + WD[parseYmd(ds).getDay()] : '';
    if (!valid) { rows += `<section class="card year-card future row" style="gap:16px"><h2 style="width:64px;color:#7A847F;font-size:20px">${y}</h2><span class="muted">這年沒有 ${mm}/${dd}</span></section>`; continue; }
    if (ds > today) {
      const yrs = y - nowY;
      rows += `<section class="card year-card future row wrap" style="gap:12px 20px" aria-label="${y}年"><h2 style="width:64px;color:#7A847F;font-size:20px">${y}</h2><span class="muted grow" style="font-size:14px">${yrs <= 0 ? '還沒到這一天。' : yrs === 1 ? '明年的今天，回來寫這一格。' : '還要 ' + yrs + ' 年。'}</span><span class="muted" style="font-size:12px">${wd}</span></section>`;
      continue;
    }
    const e = S.get('diary', ds) || {};
    const isT = ds === today;
    rows += `<section class="card year-card ${isT ? 'current' : ''}" aria-label="${y}年" style="display:flex;flex-direction:column;gap:12px">
      <div class="row wrap" style="justify-content:space-between">
        <div class="row" style="align-items:baseline;gap:10px"><h2 style="font-size:22px;font-weight:700;${isT ? 'color:var(--accent)' : ''}">${y}</h2><span class="muted" style="font-size:13px">${wd}${isT ? ' · 今天' : ''}</span></div>
        <div class="stars" role="group" aria-label="滿意度">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${(e.rating || 0) >= n ? 'on' : ''}" data-act="diary-rate" data-date="${ds}" data-n="${n}" aria-label="滿意度 ${n} 顆星" aria-pressed="${(e.rating || 0) >= n}">${(e.rating || 0) >= n ? I.star : I.starO}</button>`).join('')}</div>
      </div>
      ${summary(ds)}
      <label class="sr" for="dy-${y}">${y} 年的日記</label>
      <textarea id="dy-${y}" class="diary-text" data-change="diary-text" data-date="${ds}" rows="${isT ? 4 : 3}" placeholder="${isT ? '寫下今天發生的事…' : '補寫這一天…'}" style="width:100%;border:1px solid var(--line);border-radius:12px;padding:12px 14px;font-size:15px;line-height:1.6;background:#fff;resize:vertical">${esc(e.text || '')}</textarea>
    </section>`;
  }
  return `<div class="page-head">
    <div><h1>五年日記</h1><p class="sub">同一天，${start}–${start + 4} 五個年份並排看</p></div>
    <div class="row"><button class="icon-btn" data-act="pick-date" data-date="${addDays(ctx.date, -1)}" aria-label="前一天">${I.left}</button>
      <label class="sr" for="dy-pick">選日期</label><input id="dy-pick" type="date" value="${ctx.date}" data-change="diary-pick" style="min-height:44px;border:1px solid var(--line);border-radius:10px;padding:0 10px;background:#fff">
      <button class="icon-btn" data-act="pick-date" data-date="${addDays(ctx.date, 1)}" aria-label="後一天">${I.right}</button><a class="icon-btn bare show-phone" href="#/settings" aria-label="設定">${I.gear}</a></div>
  </div>
  <div style="display:flex;flex-direction:column;gap:14px;max-width:900px">${rows}</div>`;
}

export const acts = {
  'diary-rate'(el) {
    const ds = el.dataset.date, n = Number(el.dataset.n);
    const e = S.get('diary', ds) || { id: ds };
    S.put('diary', { ...e, id: ds, rating: e.rating === n ? 0 : n });
  }
};
export const change = {
  'diary-text'(el) {
    const ds = el.dataset.date;
    const e = S.get('diary', ds) || { id: ds };
    if ((e.text || '') === el.value) return;
    S.put('diary', { ...e, id: ds, text: el.value });
  },
  'diary-pick'(el, ctx) { if (el.value) ctx.setDate(el.value); }
};
