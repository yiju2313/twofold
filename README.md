# Twofold · 計畫 vs 實際

時間紀錄觀察 app：左邊是計畫和實際疊在一起的時間軸，右邊是待辦；可以直接從時間軸、待辦或習慣開始計時，再到「洞察」看哪裡偏離計畫。

頁面：今天 · 目標 · 習慣 · 日曆（週/月）· 洞察（天/週/月）· 五年日記 · 設定

純 HTML/CSS/JavaScript，不需要安裝套件或 build。

## 在電腦上跑

```bash
cd twofold
python3 -m http.server 8000
```

打開 <http://localhost:8000>。（不能直接雙擊 `index.html`，瀏覽器不讓本機檔案載入 JS 模組。）

第一次打開是空的，可以到「設定 → 載入示範資料」先看看。

## 在 iPhone 上用（同一個 Wi‑Fi）

1. 電腦改用這行啟動，讓同網路的手機連得到：
   ```bash
   python3 -m http.server 8000 --bind 0.0.0.0
   ```
2. 查電腦的區網 IP：Mac 在「系統設定 → Wi‑Fi → 詳細資訊」，例如 `192.168.1.23`。
3. iPhone 的 Safari 打開 `http://192.168.1.23:8000`，按分享 →「加入主畫面」。

注意：這樣只有電腦開著 server 時手機才打得開。之後想隨時都能開，再把這個資料夾放上 GitHub Pages 就好（和 ShopLog 一樣，見最下面）。

## 手機與電腦同步（Firebase，免費）

資料平常存在每台裝置的瀏覽器裡；接上 Firebase 之後，每一筆資料會各自同步，同一筆以最後修改的為準，所以兩邊離線時都可以改。

1. 到 <https://console.firebase.google.com> →「新增專案」，名稱例如 `twofold`（Google Analytics 可以關掉）。
2. 左邊 **Build → Authentication** → 開始使用 → 登入方式選 **電子郵件/密碼** → 啟用。
3. 左邊 **Build → Firestore Database** → 建立資料庫 → 地區選 `northamerica-northeast2 (Toronto)` 或離你近的 → 用「正式版模式」。
4. Firestore 的 **規則（Rules）** 分頁，整段換成下面這段，按「發布」：
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid}/items/{doc} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
5. 專案首頁 → 齒輪「專案設定」→ 一般 → 最下面「你的應用程式」按 `</>`（網頁）→ 取個名字註冊 → 複製畫面上的 `const firebaseConfig = { ... };` 整段。
6. 在 Twofold 的 **設定 → 手機與電腦同步** 貼上 → 「儲存並連線」→ 按「建立帳號」（第一次）。
7. 另一台裝置一樣貼上同一段設定，用同一組 email/密碼「登入」。

`firebaseConfig` 不是密碼，放在前端是正常的；真正擋住別人的是第 4 步的規則。

## 資料怎麼算

- **計畫**：排在時間軸上的行程，可以設每週重複（例如 ENSF608 一三五）。
- **實際**：計時或補記的時間。從計畫開始計時的會連到那個計畫；沒有連到計畫、也沒有和同分類計畫重疊的，算「計畫外」。
- **準確度**：已經開始的計畫裡，有多少時間真的有對應的實際紀錄。
- **習慣**：計時達到每次目標時間 → 完成；有計時但不夠 → 時間不足；也可以直接打勾。
- **目標**：連結到目標的習慣、計畫、待辦，它們的預計時間和實際時間會加總到目標的「本週時間」。
- 少於 30 秒的計時會被當成誤按，不會記錄。

## 照片

五年日記每一天都可以加照片（可一次選多張）。照片會先縮小成 JPEG（長邊最多 1600px），存在瀏覽器的 IndexedDB；有接 Firebase 的話，每張照片會同步成一份 Firestore 文件（不需要另外開 Firebase Storage）。

## 備份

設定 → 匯出備份（JSON）。匯入時是合併，不會整個覆蓋。備份檔不含照片；照片靠 Firebase 同步保存。

## 檔案

```
index.html            入口
styles.css            全部樣式（≥900px 桌面版側欄；以下手機版底部分頁）
js/app.js             路由、事件、每秒更新計時
js/store.js           本機資料（localStorage），每筆有更新時間，刪除留墓碑以便同步
js/calc.js            計畫重複、實際時間、準確度、習慣、目標統計
js/actions.js         開始/停止計時、補記、打卡
js/forms.js           新增/編輯視窗
js/sync.js            Firebase 同步
js/views/*.js         各頁面
```

## 之後要放上 GitHub Pages

```bash
cd twofold
git remote add origin https://github.com/yiju2313/twofold.git
git push -u origin main
```

GitHub repo → Settings → Pages → Branch 選 `main`、資料夾 `/ (root)`。網址會是 `https://yiju2313.github.io/twofold/`。
