// 設定: categories, diary cycle, backup, sync.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as F from '../forms.js';
import * as Y from '../sync.js';
import { loadDemo } from '../demo.js';
import { I, toast, confirmBox } from '../ui.js';
import { esc, ymd } from '../util.js';

function base() { return location.href.split('#')[0].replace(/[^/]*$/, ''); }

function widgetCard() {
  const b = base();
  const rows = [
    ...C.cats().map((c) => ({ label: (c.emoji ? c.emoji + ' ' : '') + c.name, url: b + 'index.html#/start?cat=' + encodeURIComponent(c.id) })),
    ...C.habits().map((h) => ({ label: '習慣 · ' + h.name, url: b + 'index.html#/start?habit=' + encodeURIComponent(h.id) })),
    { label: '停止計時', url: b + 'index.html#/stop' }
  ];
  return `<section class="card" style="display:flex;flex-direction:column;gap:12px"><div class="card-head" style="margin:0"><h2>小組件與一鍵計時</h2><a class="btn sm primary" href="widget.html" target="_blank">打開小組件</a></div>
    <details><summary style="cursor:pointer;font-size:14px;font-weight:600">Mac：放在桌面一角</summary>
      <ol style="font-size:14px;line-height:1.7;padding-left:20px;margin:8px 0 0">
        <li>用 Chrome 打開「小組件」這頁。</li>
        <li>網址列右邊的安裝圖示（或選單 →「投放、儲存及分享」→「將頁面安裝為應用程式」）。Safari 則是「檔案 → 加入 Dock」。</li>
        <li>它會變成一個獨立的小視窗，拉成想要的大小放在桌面角落就好，下次從 Dock 或 Launchpad 打開。</li>
      </ol></details>
    <details><summary style="cursor:pointer;font-size:14px;font-weight:600">iPhone：主畫面圖示</summary>
      <ol style="font-size:14px;line-height:1.7;padding-left:20px;margin:8px 0 0">
        <li>Safari 打開「小組件」這頁 → 分享 →「加入主畫面」，會多一個「Twofold 計時」圖示，打開就是快速計時面板。</li>
        <li>想要「按一下就開始某個計時」：打開「捷徑」app → 新增捷徑 →「打開 URL」→ 貼上下面的連結 → 捷徑設定裡「加入主畫面」，換個圖示和名字。</li>
        <li>捷徑會用 Safari 打開，而主畫面的 Twofold 有自己的一份資料；要讓兩邊看到同一個計時，請先開啟「手機與電腦同步」。</li>
      </ol></details>
    <div><div class="list-h" style="margin-top:0">一鍵計時連結</div>
      ${rows.map((r) => `<div class="link-row"><span style="min-width:110px">${esc(r.label)}</span><code>${esc(r.url)}</code><button class="btn sm" data-act="copy-link" data-url="${esc(r.url)}">複製</button></div>`).join('')}
    </div>
    <p class="muted" style="font-size:12px">在分類裡可以設定小組件上的 emoji 圖示，或把某個分類從快速計時拿掉。</p>
  </section>`;
}

export function render() {
  const st = Y.getStatus();
  const cfg = Y.getConfig();
  const u = Y.getUser();
  const m = S.meta();
  return `<div class="page-head"><div><h1>設定</h1><p class="sub">分類、備份與同步</p></div></div>
  <div class="cols">
    <div class="col-main">
      <section class="card"><div class="card-head"><h2>分類</h2><button class="btn sm" data-act="cat-new">＋ 新增分類</button></div>
        ${C.cats().map((c) => `<div class="item" data-act="cat-edit" data-id="${c.id}" style="cursor:pointer"><span class="dot" style="background:${c.color};width:14px;height:14px;border-radius:7px"></span><span class="grow" style="font-size:15px">${esc(c.name)}</span><span class="muted">${I.right}</span></div>`).join('')}
      </section>
      <section class="card" style="display:flex;flex-direction:column;gap:12px"><div class="card-head" style="margin:0"><h2>手機與電腦同步</h2><span class="chip ${st.state === 'on' ? 'ok' : st.state === 'error' ? 'over' : 'under'}">${esc(st.text)}</span></div>
        ${!cfg ? `<p class="muted" style="font-size:14px;line-height:1.6">同步用你自己的免費 Firebase 專案。照 README 的步驟建立專案後，把 Firebase 給你的 <code>firebaseConfig</code> 整段貼在下面。</p>
          <div class="field"><label for="fb-cfg">Firebase 設定</label><textarea id="fb-cfg" placeholder="const firebaseConfig = { apiKey: &quot;...&quot;, authDomain: &quot;...&quot;, projectId: &quot;...&quot;, ... };" style="min-height:140px;font-family:ui-monospace,Menlo,monospace;font-size:12px"></textarea></div>
          <div class="row"><button class="btn primary" data-act="fb-save">儲存並連線</button></div>`
        : u ? `<p style="font-size:14px">已登入：<b>${esc(u.email)}</b>。這台裝置的資料會自動和雲端合併；同一筆資料以最後修改的為準。</p>
          <div class="row wrap"><button class="btn" data-act="fb-signout">登出</button><button class="btn ghost danger" data-act="fb-clear">移除同步設定</button></div>`
        : `<p class="muted" style="font-size:14px">用 email 和密碼登入。第一次用請按「建立帳號」，其他裝置用同一組帳密登入。</p>
          <div class="two"><div class="field"><label for="fb-em">Email</label><input id="fb-em" type="email" autocomplete="username"></div><div class="field"><label for="fb-pw">密碼（至少 6 碼）</label><input id="fb-pw" type="password" autocomplete="current-password"></div></div>
          <div class="row wrap"><button class="btn primary" data-act="fb-signin">登入</button><button class="btn" data-act="fb-create">建立帳號</button><button class="btn ghost danger" data-act="fb-clear">移除同步設定</button></div>`}
      </section>
      ${widgetCard()}
    </div>
    <div class="col-side">
      <section class="card" style="display:flex;flex-direction:column;gap:10px"><h2>五年日記</h2>
        <div class="field"><label for="dy-start">從哪一年開始</label><input id="dy-start" type="number" min="2000" max="2100" value="${m.diaryStartYear || new Date().getFullYear()}" data-change="diary-start"></div>
      </section>
      <section class="card" style="display:flex;flex-direction:column;gap:10px"><h2>備份</h2>
        <p class="muted" style="font-size:13px">匯出一個 JSON 檔；匯入時會和現有資料合併，不會整個覆蓋。</p>
        <div class="row wrap"><button class="btn" data-act="export">匯出備份</button><label class="btn" for="imp">匯入備份</label><input id="imp" type="file" accept="application/json,.json" class="sr" data-change="import"></div>
      </section>
      <section class="card" style="display:flex;flex-direction:column;gap:10px"><h2>其他</h2>
        <button class="btn" data-act="demo">載入示範資料</button>
        <button class="btn danger" data-act="reset">清空這台裝置的資料</button>
        <p class="muted" style="font-size:12px">Twofold · 資料存在這個瀏覽器裡${cfg ? '，並同步到你的 Firebase' : ''}。</p>
      </section>
    </div>
  </div>`;
}

export const acts = {
  async 'copy-link'(el) {
    const url = el.dataset.url;
    try { await navigator.clipboard.writeText(url); toast('已複製連結'); }
    catch { const r = document.createRange(); r.selectNodeContents(el.previousElementSibling); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('已選取連結，請按複製'); }
  },
  'cat-new'() { F.editCat(); },
  'cat-edit'(el) { F.editCat(S.get('cats', el.dataset.id)); },
  async 'fb-save'() {
    try {
      const cfg = Y.parseConfig(document.getElementById('fb-cfg').value);
      Y.setConfig(cfg);
      await Y.init();
      toast('已儲存設定');
    } catch (e) { toast('設定看不懂：' + e.message); }
  },
  async 'fb-signin'() { await auth(false); },
  async 'fb-create'() { await auth(true); },
  async 'fb-signout'() { await Y.signOut(); toast('已登出'); },
  async 'fb-clear'() {
    if (!(await confirmBox('移除同步設定？這台裝置的資料會保留。', '移除'))) return;
    Y.setConfig(null); location.reload();
  },
  'export'() {
    const blob = new Blob([S.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'twofold-backup-' + ymd() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  async 'demo'() {
    if (!(await confirmBox('載入示範資料？會加進現有資料裡（目標、習慣、今天的行程）。', '載入'))) return;
    loadDemo(); toast('已載入示範資料');
  },
  async 'reset'() {
    if (!(await confirmBox('確定清空這台裝置的所有資料？（雲端上的不會被刪）', '清空'))) return;
    S.resetAll(); toast('已清空');
  }
};

async function auth(create) {
  const em = document.getElementById('fb-em').value.trim(), pw = document.getElementById('fb-pw').value;
  if (!em || pw.length < 6) { toast('請輸入 email 和至少 6 碼的密碼'); return; }
  try { await Y.signIn(em, pw, create); toast(create ? '帳號已建立' : '已登入'); }
  catch (e) {
    const msg = { 'auth/invalid-credential': 'email 或密碼不對', 'auth/email-already-in-use': '這個 email 已經有帳號，請直接登入', 'auth/weak-password': '密碼太短', 'auth/operation-not-allowed': 'Firebase 還沒開啟 Email/密碼 登入', 'auth/network-request-failed': '連不上網路' }[e.code];
    toast(msg || e.message);
  }
}

export const change = {
  'diary-start'(el) { const v = Number(el.value); if (v > 1900) S.setMeta({ diaryStartYear: v }); },
  'import'(el) {
    const f = el.files[0]; if (!f) return;
    f.text().then((t) => { try { const n = S.importJSON(t); toast('已匯入 ' + n + ' 筆'); } catch (e) { toast('檔案讀不懂'); } });
    el.value = '';
  }
};
