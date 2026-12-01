// 五年日記: the same date across a five-year cycle, with that day's time summary.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as P from '../photos.js';
import { zip, dataUrlBytes, download } from '../zip.js';
import { I, modal, closeAll, toast, confirmBox } from '../ui.js';
import { esc, ymd, addDays, parseYmd, pad, WD, dur } from '../util.js';

function photosHTML(ds, e, y) {
  const ids = (e.photos || []);
  const thumbs = ids.map((id) => {
    const rec = P.peek(id);
    if (rec === null) return ''; // deleted, or not synced to this device yet
    return rec !== P.LOADING
      ? `<button type="button" class="photo-thumb" data-act="photo-open" data-id="${id}" data-date="${ds}" aria-label="看照片"><img src="${rec.dataUrl}" alt="${y} 年 ${ds.slice(5).replace('-', '/')} 的照片" loading="lazy"></button>`
      : `<span class="photo-thumb loading" aria-hidden="true"></span>`;
  }).join('');
  return `<div class="photo-row">${thumbs}
    <label class="photo-add" for="ph-${y}" title="新增照片">${I.plus}<span>照片</span></label>
    <input id="ph-${y}" class="sr" type="file" accept="image/*" multiple data-change="diary-photo" data-date="${ds}">
  </div>`;
}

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
      ${photosHTML(ds, e, y)}
    </section>`;
  }
  return `<div class="page-head">
    <div><h1>五年日記</h1><p class="sub">同一天，${start}–${start + 4} 五個年份並排看</p></div>
    <div class="row"><button class="icon-btn" data-act="pick-date" data-date="${addDays(ctx.date, -1)}" aria-label="前一天">${I.left}</button>
      <label class="sr" for="dy-pick">選日期</label><input id="dy-pick" type="date" value="${ctx.date}" data-change="diary-pick" style="min-height:44px;border:1px solid var(--line);border-radius:10px;padding:0 10px;background:#fff">
      <button class="icon-btn" data-act="pick-date" data-date="${addDays(ctx.date, 1)}" aria-label="後一天">${I.right}</button>
      <button class="btn" data-act="diary-export">匯出日記</button><a class="icon-btn bare show-phone" href="#/settings" aria-label="設定">${I.gear}</a></div>
  </div>
  <div style="display:flex;flex-direction:column;gap:14px;max-width:900px">${rows}</div>`;
}

// ---------- export ----------
function entriesIn(from, to) {
  return S.all('diary').filter((e) => e.id >= from && e.id <= to && ((e.text || '').trim() || e.rating || (e.photos || []).length)).sort((a, b) => a.id.localeCompare(b.id));
}

async function buildExport(from, to, withPhotos, withTime) {
  const list = entriesIn(from, to);
  const files = [];
  let md = `# 五年日記\n\n${from} – ${to} · ${list.length} 天\n`;
  for (const e of list) {
    const d = parseYmd(e.id);
    md += `\n## ${e.id} 週${WD[d.getDay()]}${e.rating ? ' ' + '★'.repeat(e.rating) + '☆'.repeat(5 - e.rating) : ''}\n\n`;
    if ((e.text || '').trim()) md += e.text.trim() + '\n\n';
    if (withTime) {
      const st = C.dayStats(e.id);
      if (st.planned || st.actual) md += `> 計畫 ${dur(st.planned)} · 實際 ${dur(st.actual)}${st.accuracy !== null ? ' · 準確度 ' + Math.round(st.accuracy * 100) + '%' : ''}${st.unplanned ? ' · 計畫外 ' + dur(st.unplanned) : ''}\n\n`;
    }
    if (withPhotos) {
      let n = 0;
      for (const id of e.photos || []) {
        const rec = await P.get(id);
        if (!rec) continue;
        const name = `photos/${e.id}-${++n}.jpg`;
        files.push({ name, data: dataUrlBytes(rec.dataUrl) });
        md += `![](${name})\n`;
      }
      if (n) md += '\n';
    }
  }
  return { md, files, count: list.length };
}

function exportDialog(ctx) {
  const today = ymd();
  const y = today.slice(0, 4);
  const box = modal(`<form><h2>匯出日記</h2>
    <div class="field"><span class="lbl">範圍</span><div class="seg" role="group" aria-label="範圍" style="align-self:flex-start">
      <button type="button" data-r="all" class="on">全部</button><button type="button" data-r="year">${y} 年</button><button type="button" data-r="month">這個月</button><button type="button" data-r="custom">自訂</button></div></div>
    <div class="two"><div class="field"><label for="ex-f">從</label><input id="ex-f" type="date" name="from"></div><div class="field"><label for="ex-t">到</label><input id="ex-t" type="date" name="to"></div></div>
    <label class="row" style="font-size:14px;min-height:40px"><input type="checkbox" name="photos" checked style="width:20px;height:20px"> 包含照片（會變成 .zip：日記.md ＋ photos 資料夾）</label>
    <label class="row" style="font-size:14px;min-height:40px"><input type="checkbox" name="time" style="width:20px;height:20px"> 每天附上時間摘要（計畫、實際、準確度）</label>
    <p class="muted" data-count style="font-size:13px;margin:0"></p>
    <p class="muted" style="font-size:12px;margin:0">Markdown 格式，可以直接放進 Obsidian，或用任何文字編輯器打開。</p>
    <div class="modal-actions"><button type="button" class="btn" data-cancel>取消</button><button type="submit" class="btn primary">匯出</button></div></form>`);
  const all = S.all('diary').map((e) => e.id).sort();
  const f = box.querySelector('#ex-f'), t = box.querySelector('#ex-t'), cnt = box.querySelector('[data-count]');
  const set = (r) => {
    box.querySelectorAll('[data-r]').forEach((b) => b.classList.toggle('on', b.dataset.r === r));
    if (r === 'all') { f.value = all[0] || today; t.value = all[all.length - 1] || today; }
    if (r === 'year') { f.value = y + '-01-01'; t.value = y + '-12-31'; }
    if (r === 'month') { f.value = today.slice(0, 8) + '01'; t.value = today; }
    upd();
  };
  const upd = () => {
    const l = entriesIn(f.value, t.value);
    const ph = l.reduce((n, e) => n + (e.photos || []).length, 0);
    cnt.textContent = l.length ? `會匯出 ${l.length} 天的日記${ph ? '、' + ph + ' 張照片' : ''}` : '這段期間沒有日記';
  };
  box.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => set(b.dataset.r)));
  f.onchange = t.onchange = () => { box.querySelectorAll('[data-r]').forEach((b) => b.classList.toggle('on', b.dataset.r === 'custom')); upd(); };
  set('all');
  box.querySelector('[data-cancel]').onclick = closeAll;
  box.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const withPhotos = box.querySelector('[name=photos]').checked, withTime = box.querySelector('[name=time]').checked;
    const from = f.value <= t.value ? f.value : t.value, to = f.value <= t.value ? t.value : f.value;
    const { md, files, count } = await buildExport(from, to, withPhotos, withTime);
    if (!count) { toast('這段期間沒有日記'); return; }
    const base = 'twofold-diary_' + from + '_' + to; // ASCII: some browsers drop non-ASCII download names
    if (files.length) download(zip([{ name: base + '.md', data: md }, ...files]), base + '.zip');
    else download(new Blob([md], { type: 'text/markdown;charset=utf-8' }), base + '.md');
    closeAll();
    toast('已匯出 ' + count + ' 天' + (files.length ? '、' + files.length + ' 張照片' : ''));
  };
}

export const acts = {
  'diary-export'(el, ev, ctx) { exportDialog(ctx); return 'keep'; },
  'photo-open'(el) {
    const rec = P.peek(el.dataset.id); if (!rec || rec === P.LOADING) return 'keep';
    const ds = el.dataset.date;
    const box = modal(`<div class="photo-view"><img src="${rec.dataUrl}" alt="照片"></div>
      <div class="modal-actions"><button type="button" class="btn danger left" data-del>刪除這張</button><button type="button" class="btn primary" data-close>關閉</button></div>`);
    box.classList.add('photo-modal');
    box.querySelector('[data-close]').onclick = closeAll;
    box.querySelector('[data-del]').onclick = async () => {
      if (!(await confirmBox('刪除這張照片？', '刪除'))) return;
      const e = S.get('diary', ds) || { id: ds };
      S.put('diary', { ...e, id: ds, photos: (e.photos || []).filter((x) => x !== rec.id) });
      await P.remove(rec.id);
      toast('已刪除照片');
    };
    return 'keep';
  },
  'diary-rate'(el) {
    const ds = el.dataset.date, n = Number(el.dataset.n);
    const e = S.get('diary', ds) || { id: ds };
    S.put('diary', { ...e, id: ds, rating: e.rating === n ? 0 : n });
  }
};
export const change = {
  async 'diary-photo'(el) {
    const files = [...(el.files || [])].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    const ds = el.dataset.date;
    el.value = '';
    if (!files.length) return;
    toast(files.length > 1 ? '處理 ' + files.length + ' 張照片中…' : '處理照片中…');
    const ids = [];
    for (const f of files) {
      try { ids.push((await P.add(f, ds)).id); } catch (err) { console.error(err); toast('有一張照片讀不了（' + f.name + '）'); }
    }
    if (!ids.length) return;
    const e = S.get('diary', ds) || { id: ds };
    S.put('diary', { ...e, id: ds, photos: [...(e.photos || []), ...ids] });
    toast('已加入 ' + ids.length + ' 張照片');
  },
  'diary-text'(el) {
    const ds = el.dataset.date;
    const e = S.get('diary', ds) || { id: ds };
    if ((e.text || '') === el.value) return;
    S.put('diary', { ...e, id: ds, text: el.value });
  },
  'diary-pick'(el, ctx) { if (el.value) ctx.setDate(el.value); }
};
