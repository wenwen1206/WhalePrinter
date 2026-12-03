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

使用者的噗浪 user_id 是 `17062069`（wen120606），用來過濾掉她自己的留言。

**重要**：很多客人會直接在留言裡喊單（不只是主噗）。外掛需要能讓使用者從留言列表中選取要處理的委託。

### 商品網站端

支援 5 個平台，content script 在商品頁面自動抓取：商品名、日幣價格、封面圖 URL。

| 代碼 | 網站 | 域名 |
|------|------|------|
| 虎 | 虎穴 | `ec.toranoana.jp` |
| B | Booth | `*.booth.pm` |
| 駿 | 駿河屋 | `www.suruga-ya.jp` |
| M | まんだらけ | `order.mandarake.co.jp` |
| 蜜瓜 | Melonbooks | `www.melonbooks.co.jp` |

各平台的 CSS selector 目前是猜測值，需要實際測試調整。最好直接開各網站的商品頁面看 HTML 結構來確認。

有些客人貼的不是直接的商品網址，而是 Google 分享連結（`share.google/xxx`）會跳轉到商品頁。外掛不需要自動 follow redirect——使用者會自己點開連結跳到商品頁，外掛在商品頁上自動抓取即可。

### 試算表端

用 GAS (Google Apps Script) Web App 接收資料，`doPost` 寫入兩個分頁：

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
2. 書名
3. 團名（預設「已下單」，另一個選項「蹲入荷中」）
4. 數量
5. 備註

### UI 功能

有兩個操作介面：噗浪頁面上的注入UI + 獨立小視窗。

**噗浪頁面上（content script 注入）：**
- 每則留言（包含噗首）旁邊注入一個「匯入」按鈕，點了才抓該則的內容（不是一次抓全部）
- 留言裡的數字直接在頁面上用 `<span>` 框起來，變成可點擊的元素。點了就填入獨立小視窗裡目前 focus 的欄位
- 數字帶上下文智能標記：後面跟著「本」「冊」→ 數量類、「元」「円」→ 價格類
- 用 MutationObserver 監聽留言區 DOM 變化（留言是動態載入的，要等出現才注入按鈕和框數字）
- 使用者自己的留言也要注入按鈕和框數字（因為報價數字在自己的回覆裡）

**獨立小視窗：**
- 顯示目前收集到的資料（從噗浪匯入的帳號、從商品頁抓的資訊等）
- 網址 chip：自動辨認平台，點擊帶入購買連結和購買網站
- 商品卡片：顯示封面圖、商品名、價格，點擊一次帶入所有對應欄位
- 表單欄位對應兩個分頁
- 一鍵送出到試算表（同時寫兩個分頁）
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
│   └── scraper.js         — 商品頁 scraper（selector 需要根據實際頁面調整）
├── sidepanel/             — ⚠️ 要改成獨立小視窗
│   ├── panel.html
│   ├── panel.js
│   └── panel.css
├── gas/
│   └── Code.gs            — GAS doPost 參考程式碼
└── icons/                 — 空的，需要加 icon
```

## 待完成

1. **把 side panel 改成獨立小視窗**（chrome.windows.create，約 400×600，點 icon 開啟）
2. **噗浪頁面注入 UI** — 在每則留言旁邊加「匯入」按鈕 + 數字框起來可點擊。用 MutationObserver 監聽留言區動態載入。噗首也要有匯入按鈕
3. **測試噗浪 content script** — 確認 MAIN world 能正確讀到 `window.plurk` 和攔截留言 API
4. **調整商品頁 selector** — 實際開各網站商品頁確認 CSS selector
5. **GAS 部署** — 使用者需要在她的試算表裡建立 Apps Script 並部署為 Web App
6. **加 icon** — 目前沒有圖標
7. **背景抓取商品資訊**（進階）— 在 service worker 裡用 fetch 直接背景抓取所有網址的商品資訊，不用使用者自己點開商品頁
8. **錯誤處理和邊界情況** — 商品頁抓不到資訊的 fallback、GAS 超時等
