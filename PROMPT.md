# WhalePrinter 開發提示詞

把這份丟給新的 Claude session 當作起始指令。

---

## 專案概述

WhalePrinter 是一個 Chrome Extension (Manifest V3)，用來加速代購委託的處理流程。
GitHub repo: `wenwen1206/WhalePrinter`

使用者（問問/wen120606）是日本同人誌代購業者，工作流程是：
1. 客人在噗浪上喊單（在她的代購團噗底下留言，或開私噗給她）
2. 她到日本商品網站找到對應商品、確認價格
3. 把資料填進 Google 試算表

這個外掛要把上面的流程自動化——自動抓噗浪委託內容、自動抓商品頁資訊、一鍵送進試算表。

## 技術架構

### UI：獨立小視窗（非 side panel）

使用 `chrome.windows.create` 開一個獨立的 popup 小視窗（大約 400×600），點擊外掛 icon 時開啟。這個視窗在切換分頁時不會消失，可以自由拖放到螢幕角落。

需要把目前的 sidePanel 實作改成 windows.create 的方式。

### 噗浪端

噗浪永久連結頁面（`https://www.plurk.com/p/xxx`）：

**主噗資料**：頁面 HTML 裡面直接有一個全域 JS 變數 `plurk`，包含：
- `plurk.content_raw` — 噗的原始純文字內容（包含帳號、網址、數量等）
- `plurk.posted` — Date 物件，精確的發噗時間
- `plurk.user_id` — 發噗者 ID
- `plurk.plurk_id` — 噗的 ID

用 Manifest V3 的 `world: "MAIN"` 讓 content script 在頁面 JS context 裡執行，直接讀取這個變數。不能用 inline script injection，噗浪有 CSP 限制。

**留言資料**：噗浪頁面載入留言時會打這個 API：
```
https://www.plurk.com/v2/plurk/{plurk_id}/responses/seen
```
回應是 JSON，結構如下：
```json
{
  "users": [{ "id": 15612555, "nick_name": "tracy0102", "display_name": "tracy0102", ... }],
  "responses": [{
    "id": 641069109253269,
    "user_id": 15612555,
    "content_raw": "委託內容...",
    "posted": "2026-12-02T15:25:05Z"
  }]
}
```
在 MAIN world 的 content script 裡攔截 `window.fetch`，當 URL 包含 `/v2/plurk/` 和 `/responses` 時，clone response 讀取 JSON。

使用者的噗浪 user_id 是 `17062069`（nick_name: `wen120606`），用來過濾掉她自己的留言。
注意：「喊單帳號」是客人的 `nick_name`，不是 `user_id` 也不是 `display_name`。

**重要**：很多客人會直接在留言裡喊單（不只是主噗）。外掛需要能讓使用者從留言列表中選取要處理的委託。

**噗浪留言區 DOM 結構（已確認）：**

噗首（主噗）：
```html
<div class="plurk cboxAnchor divplurk bigplurk" 
     data-pid="噗ID" data-uid="發文者ID" data-type="plurk">
    <div class="avatar">...</div>
    <div class="user"><a href="/帳號" data-uid="ID" class="name">顯示名稱</a></div>
    <div class="time"><time datetime="2026-12-02T15:20:05Z" class="timeago">...</time></div>
    <div class="content"><div class="text_holder">噗的內容</div></div>
    <div class="controls clearfix"></div>
</div>
```

每則留言：
```html
<div class="plurk cboxAnchor response clearfix divresponse" 
     data-pid="噗ID" data-rid="留言ID" data-type="response">
    <div class="avatar">...</div>
    <div class="user"><a href="/帳號" data-uid="ID" class="name">顯示名稱</a></div>
    <div class="content"><div class="text_holder">留言內容</div></div>
    <div class="video_holder"></div>
    <div data-component="plurk-response-reactions" ...>...</div>
</div>
```

辨識方式：
- 噗首 → `data-type="plurk"` / class `.divplurk`
- 留言 → `data-type="response"` / class `.divresponse`
- `data-rid` = 留言 ID（可定位具體哪則）
- `data-uid` = 發文者 user_id（在 `.user a.name` 上）
- 留言內容在 `.text_holder` 裡面
- 匯入按鈕注入位置：`.content` 後面
- 數字框起來：改 `.text_holder` 裡面的文字

### 商品網站端

支援 5 個平台，每個平台的 scraper 獨立一個檔案（方便 debug）。
content script 在商品頁面自動抓取：商品名、日幣價格、封面圖 URL。

| 代碼 | 網站 | 域名 | 檔案 |
|------|------|------|------|
| 虎 | 虎穴 | `ec.toranoana.jp`（一般向）、`ecs.toranoana.jp`（女性向） | `content/scrapers/toranoana.js` |
| B | Booth | `*.booth.pm` | `content/scrapers/booth.js` |
| 駿 | 駿河屋 | `www.suruga-ya.jp` | `content/scrapers/surugaya.js` |
| M | まんだらけ | `order.mandarake.co.jp` | `content/scrapers/mandarake.js` |
| 蜜瓜 | Melonbooks | `www.melonbooks.co.jp` | `content/scrapers/melonbooks.js` |

各平台的 CSS selector 目前是猜測值，需要實際測試調整。最好直接開各網站的商品頁面看 HTML 結構來確認。

有些客人貼的不是直接的商品網址，而是 Google 分享連結（`share.google/xxx`）會跳轉到商品頁。外掛不需要自動 follow redirect——使用者會自己點開連結跳到商品頁，外掛在商品頁上自動抓取即可。

### 試算表端

用 GAS (Google Apps Script) Web App 接收資料，`doPost` 寫入兩個分頁。
一次送出可能包含多筆商品（一則委託裡有多個網址），每個商品在兩個分頁各寫一行。

**分頁「本子資訊」欄位：**
1. 購買網站（虎/B/駿/M/蜜瓜，不在列表則空白）
2. 封面網址
3. 名稱（書名）
4. 委託/喊單噗（噗浪頁面的 URL）
5. 購買連結（商品頁的 URL）
6. 日幣價格
7. 開團價格（手動填）

**分頁「登記表」欄位：**
1. 喊單帳號
2. 書名（同「本子資訊」的名稱，送出時自動帶入兩個分頁）
3. 團名（預設「已下單」，另一個選項「蹲入荷中」）
4. 數量
5. 備註
6. 下單日期（新增！抓噗浪留言的 `posted` 時間作為委託日期）

### UI 功能

有兩個操作介面：噗浪頁面上的注入UI + 獨立小視窗。

**噗浪頁面上（content script 注入）：**
- 每則留言（包含噗首）旁邊注入一個「匯入」按鈕，點了才抓該則的內容（不是一次抓全部）
- 留言裡的數字直接在頁面上用 `<span>` 框起來，變成可點擊的元素。點了就填入獨立小視窗裡目前 focus 的欄位
- 數字帶上下文智能標記：後面跟著「本」「冊」→ 數量類、「元」「円」→ 價格類
- 用 MutationObserver 監聽留言區 DOM 變化（留言是動態載入的，要等出現才注入按鈕和框數字）
- 使用者自己的留言也要注入按鈕和框數字（因為報價數字在自己的回覆裡）

**獨立小視窗的 UI 結構：**

```
┌─ 固定區（整則噗共用）─────────────┐
│  喊單帳號：tracy0102               │
│  委託/喊單噗：plurk.com/p/xxx      │
│  下單日期：12/02 15:25（該則留言的）│
└────────────────────────────────────┘

┌─ 商品 1 ──────────────────────────┐
│  團名：[已下單 ▾]      ← 最前面    │
│  購買網站：虎                       │
│  名稱（書名）：xxxxxx              │
│  封面網址：(自動帶入)               │
│  購買連結：(自動帶入)               │
│  日幣價格：800                      │
│  開團價格：（手動）                  │
│  數量：1                            │
│  備註：                             │
└────────────────────────────────────┘

┌─ 商品 2 ──────────────────────────┐
│  團名：[蹲入荷中 ▾]    ← 這本要蹲  │
│  ...                                │
└────────────────────────────────────┘

[送出到試算表] ← 所有商品一次送完
```

- 固定區的「喊單帳號」「委託/喊單噗」是整則噗共用的
- **「下單日期」跟著匯入的那則留言走**（抓該則留言的 `posted` 時間），不是整個噗共用。噗首=一則留言，每則回覆=一則留言
- **「團名」放在每個商品卡的最前面**，因為同一則留言裡有些要蹲、有些要直接買
- 每個網址/商品是一張獨立的卡片，各自有自己的欄位
- 「名稱（書名）」只在商品卡片上顯示一次，送出時自動帶入「本子資訊」和「登記表」兩個分頁
- 商品卡片的資訊來源：商品頁 scraper 自動抓取（購買網站、名稱、封面、購買連結、日幣價格），或從噗浪頁面上的數字 chip 手動點擊帶入
- 送出時每個商品在兩個分頁各產生一行

**其他功能：**
- 網址 chip（在獨立小視窗）：自動辨認平台，點擊帶入購買連結和購買網站
- 商品卡片（從 scraper 自動生成）：顯示封面圖、商品名、價格，點擊帶入對應商品欄位
- GAS endpoint 設定

### 資料流

```
噗浪頁面 content script (MAIN world)
  → window.postMessage
    → content script (ISOLATED world)
      → chrome.runtime.sendMessage
        → background service worker
          → chrome.storage.local

獨立小視窗
  ← chrome.storage.onChanged (即時更新)
  → chrome.runtime.sendMessage (送出到 GAS)
    → background service worker
      → fetch(GAS endpoint)
```

## 目前檔案結構

```
whaleprinter/
├── manifest.json          — 外掛配置
├── background.js          — service worker
├── content/
│   ├── plurk-main.js      — 噗浪 MAIN world（讀 window.plurk + 攔截 fetch）
│   ├── plurk.js           — 噗浪 ISOLATED world（接收 postMessage → 轉發 background）
│   └── scraper.js         — ⚠️ 要拆分成獨立檔案
├── sidepanel/             — ⚠️ 要改成獨立小視窗（改名為 window/ 或 popup/）
│   ├── panel.html
│   ├── panel.js
│   └── panel.css
├── gas/
│   └── Code.gs            — GAS doPost 參考程式碼
└── icons/                 — 空的，需要加 icon
```

**目標檔案結構：**
```
whaleprinter/
├── manifest.json
├── background.js
├── content/
│   ├── plurk-main.js      — 噗浪 MAIN world
│   ├── plurk.js           — 噗浪 ISOLATED world
│   └── scrapers/          — 每個網站獨立一個檔案
│       ├── toranoana.js
│       ├── booth.js
│       ├── surugaya.js
│       ├── mandarake.js
│       └── melonbooks.js
├── window/                — 獨立小視窗
│   ├── window.html
│   ├── window.js
│   └── window.css
├── gas/
│   └── Code.gs
└── icons/
```

## 待完成

1. **把 side panel 改成獨立小視窗**（chrome.windows.create，約 400×600，點 icon 開啟）
2. **拆分 scraper** — 把 scraper.js 拆成 scrapers/ 目錄下每個網站各自一個檔案
3. **重做獨立小視窗 UI** — 固定區（帳號+噗URL+日期+團名）在上方 + 商品列表（每個網址一張卡）+ 送出按鈕。書名只顯示一次
4. **噗浪頁面注入 UI** — 在每則留言旁邊加「匯入」按鈕 + 數字框起來可點擊。用 MutationObserver 監聽留言區動態載入。噗首也要有匯入按鈕
5. **更新 GAS doPost** — 一次接收多筆商品，每筆在兩個分頁各寫一行。加入「下單日期」欄位
6. **確認噗浪留言區 DOM 結構** — 需要知道每則留言的容器 class、噗首的容器 class，才能在正確位置注入匯入按鈕。在噗浪頁面上對留言右鍵→檢查來確認
7. **測試噗浪 content script** — 確認 MAIN world 能正確讀到 `window.plurk` 和攔截留言 API
7. **調整商品頁 selector** — 實際開各網站商品頁確認 CSS selector
8. **GAS 部署** — 使用者需要在她的試算表裡建立 Apps Script 並部署為 Web App
9. **加 icon** — 目前沒有圖標
10. **背景抓取商品資訊**（進階）— 在 service worker 裡用 fetch 直接背景抓取所有網址的商品資訊，不用使用者自己點開商品頁
11. **錯誤處理和邊界情況** — 商品頁抓不到資訊的 fallback、GAS 超時等

## 已知問題 & 踩過的坑

### 噗浪 CSP 限制
噗浪有嚴格的 Content Security Policy，不能用 inline script injection（`document.createElement('script'); script.textContent = '...'`）。必須用 Manifest V3 的 `world: "MAIN"` 搭配獨立 JS 檔案。

### fetch 攔截時機
`run_at: "document_end"` 或 `"document_idle"` 都太晚——噗浪自己的 JS 在頁面載入時就會 call fetch 拿留言，如果覆寫 fetch 的時機在噗浪 JS 之後，就攔不到。**必須用 `run_at: "document_start"`**。

但 `document_start` 時 `window.plurk` 變數還不存在（噗浪的 JS 還沒跑），所以：
- fetch 覆寫 → 馬上執行（不等任何事件）
- 讀 `window.plurk` → 延遲到 `window.addEventListener('load', ...)` 

### 帳號欄位是 nick_name 不是 user_id
噗浪 API 裡：
- `user_id` — 純數字 ID（如 `15612555`），內部用，不顯示
- `nick_name` — 帳號名（如 `tracy0102`），就是網址裡的那個，**這才是「喊單帳號」**
- `display_name` — 顯示名稱，可以自訂，不一定等於 nick_name

代碼裡用 `nick_name` 當作喊單帳號，不要用 `display_name` 或 `user_id`。

### ID 對應關係
- `plurk_id`（如 `359594094134453`）— 整則噗的 ID
- response `id`（如 `641069109253269`）— 單則留言的 ID，對應 DOM 裡的 `data-rid`
- `user_id` — 發文者的數字 ID，對應 DOM 裡的 `data-uid`

### 留言時間不在 DOM 裡
噗浪留言區的 DOM 裡沒有精確的留言時間（只有模糊的 timeago）。精確時間只在 API response 的 `posted` 欄位裡。所以必須靠攔截 fetch 拿到的 JSON 資料，用 `data-rid`（留言 ID）把 DOM 元素跟 API 資料配對起來。

### 噗浪留言是動態載入的
留言區不是一次全部渲染，會在滾動時動態載入。所以注入匯入按鈕和數字框必須用 MutationObserver 監聽 DOM 變化。不過噗浪預設會自動滾到最新留言（向上載入更多），通常不會漏。

### 使用者自己的留言也需要處理
雖然過濾掉使用者自己的留言不送進委託清單，但使用者自己的留言裡可能有報價數字，所以匯入按鈕和數字框起來的功能要包含自己的留言。
