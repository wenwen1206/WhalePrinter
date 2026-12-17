// WhalePrinter — Background Service Worker

const WINDOW_URL = 'window/window.html';
const WINDOW_SIZE = { width: 420, height: 680 };

// ============ 獨立小視窗 ============

// 點外掛 icon → 開小視窗（已經開著就叫到最前面）
chrome.action.onClicked.addListener(() => openWindow());

async function openWindow() {
  const { whaleWindowId, pinned } = await chrome.storage.session.get(['whaleWindowId', 'pinned']);
  if (whaleWindowId != null) {
    try {
      // 釘選中：釘選視窗本來就在最上層，不要把原本的視窗叫到前面擋住
      if (pinned) {
        await chrome.windows.get(whaleWindowId); // 確認視窗還在
        return;
      }
      await chrome.windows.update(whaleWindowId, { focused: true });
      return;
    } catch (e) {
      // 視窗已經被關掉了，往下重開
    }
  }
  const win = await chrome.windows.create({
    url: WINDOW_URL,
    type: 'popup',
    ...WINDOW_SIZE
  });
  await chrome.storage.session.set({ whaleWindowId: win.id });
}

chrome.windows.onRemoved.addListener(async (id) => {
  const { whaleWindowId } = await chrome.storage.session.get('whaleWindowId');
  if (id === whaleWindowId) await chrome.storage.session.remove(['whaleWindowId', 'pinned']);
});

// 只在小視窗沒開的時候開（不搶焦點，你還在原本的網頁上）
async function ensureWindowOpen() {
  const { whaleWindowId } = await chrome.storage.session.get('whaleWindowId');
  if (whaleWindowId != null) {
    try {
      await chrome.windows.get(whaleWindowId);
      return;
    } catch (e) { /* 已經關掉了 */ }
  }
  await openWindow();
}

// ============ 右鍵選單：任何網頁都能手動填入 ============
// 反白文字 →「填入書名」；圖片上按右鍵 →「填入封面圖片」（存圖片網址）
// （反白只放一個選項，才會直接出現在右鍵選單裡，不會被收進🐋子選單）

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'whale-name', title: '🐋 填入書名：%s', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'whale-cover', title: '🐋 填入封面圖片', contexts: ['image'] });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const pageUrl = info.pageUrl || tab?.url || '';
  let field = '';
  let value = '';

  if (info.menuItemId === 'whale-name') {
    field = 'bookName';
    value = (info.selectionText || '').replace(/\s+/g, ' ').trim();
  } else if (info.menuItemId === 'whale-cover') {
    field = 'coverUrl';
    // data: / blob: 的圖片網址不能存進試算表
    value = /^https?:\/\//.test(info.srcUrl || '') ? info.srcUrl : '';
  }
  if (!field || !value) return;

  await chrome.storage.local.set({ pagePick: { field, value, pageUrl, ts: Date.now() } });
  await ensureWindowOpen();
});

// ============ 訊息 ============

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg.type) {
    case 'IMPORT_ENTRY':
      handleImport(msg.data).then(() => sendResponse({ ok: true }));
      return true;
    case 'PICK_NUMBER':
      chrome.storage.local.set({ numberPick: { ...msg.data, ts: Date.now() } });
      break;
    case 'PRODUCT_DATA': {
      addProduct(msg.data);
      // 如果是背景分頁抓的（駿河屋人機驗證那種），通知正在等的人
      const waiter = sender.tab && tabWaiters.get(sender.tab.id);
      if (waiter) waiter(msg.data);
      break;
    }
    case 'FETCH_ITEM':
      fetchForItem(msg.data.key, msg.data.url);
      break;
    case 'ENQUEUE_SUBMIT':
      enqueueSubmit(msg.data).then(() => sendResponse({ ok: true }));
      return true;
    case 'QUEUE_RETRY':
      setJob(msg.data.id, { status: 'pending', error: '' }).then(processQueue);
      break;
    case 'QUEUE_REMOVE':
      updateQueue(q => q.filter(x => x.id !== msg.data.id));
      break;
  }
});

// ============ 草稿（小視窗正在編輯的那筆委託）============
// draft = { account, plurkUrl, orderDate, sourceText, urls:[{url,site}], items:[...], by }
// background 只在「匯入」時寫 draft（by: 'bg'）；之後的修改都由小視窗負責，
// 背景抓取的結果寫在 fetchResults，由小視窗自己填進商品卡，避免和正在打字的內容互相覆蓋。

function newKey() {
  return Math.random().toString(36).slice(2, 10);
}

function emptyItem(overrides = {}) {
  return {
    key: newKey(),
    groupName: '已下單',
    site: '',
    bookName: '',
    coverUrl: '',
    productUrl: '',
    jpyPrice: '',
    groupPrice: '',
    quantity: '1',
    note: '',
    fetchStatus: '',
    fetchError: '',
    ...overrides
  };
}

// 噗浪頁面按「匯入」→ 用這則留言建立新的草稿，然後在背景抓每個網址
// 開團模式：噗首 = 那一本書；留言 = 加一位喊單的人（帳號、數量、喊單時間）
async function handleImport(entry) {
  const { importMode } = await chrome.storage.local.get('importMode');
  if (importMode === 'group' && !entry.isMain) return addBuyer(entry);
  return importProducts(entry, importMode === 'group');
}

// 開團模式：留言 → 加進喊單名單（同一則留言不會重複加）
async function addBuyer(entry) {
  const { draft } = await chrome.storage.local.get('draft');
  const d = draft || { account: '', plurkUrl: '', orderDate: '', sourceText: '', urls: [], items: [emptyItem()] };
  const buyers = Array.isArray(d.buyers) ? d.buyers : [];

  let key;
  const dup = entry.rid && buyers.find(b => b.rid === entry.rid);
  if (dup) key = dup.key;
  else {
    key = newKey();
    buyers.push({ key, rid: entry.rid || '', account: entry.account || '', quantity: '1', orderDate: entry.orderDate || '', note: '' });
  }

  await chrome.storage.local.set({
    draft: { ...d, plurkUrl: d.plurkUrl || entry.pageUrl || '', buyers, lastBuyer: { key, dup: !!dup, ts: Date.now() }, by: 'bg-buyer' }
  });
  await ensureWindowOpen();
}

async function importProducts(entry, groupMode) {
  const { currentProducts = [] } = await chrome.storage.local.get('currentProducts');

  // 每個網址一張商品卡；之前已經在商品頁抓過的直接帶入，其他的丟去背景抓
  const toFetch = [];
  const items = (entry.urls || []).map(u => {
    const scraped = currentProducts.find(p => sameUrl(p.url, u.url));
    const item = emptyItem({
      site: u.site || scraped?.siteCode || '',
      productUrl: u.url,
      ...(scraped ? fromScraped(scraped) : {})
    });
    if (scraped) item.fetchStatus = 'ok';
    else if (canFetch(u.url)) {
      item.fetchStatus = 'loading';
      toFetch.push(item);
    }
    return item;
  });
  if (!items.length) items.push(emptyItem());

  // 開團模式重新匯入同一個噗首 → 已經加進來的喊單名單留著；換了別的噗就重來
  let buyers = [];
  if (groupMode) {
    const { draft: old } = await chrome.storage.local.get('draft');
    if (old?.plurkUrl === entry.pageUrl && Array.isArray(old.buyers)) buyers = old.buyers;
  }

  await chrome.storage.local.set({
    draft: {
      account: groupMode ? '' : (entry.account || ''),
      plurkUrl: entry.pageUrl || '',
      orderDate: groupMode ? '' : (entry.orderDate || ''),
      sourceText: entry.contentRaw || '',
      urls: entry.urls || [],
      items,
      buyers,
      by: 'bg'
    },
    fetchResults: {}
  });

  await openWindow();
  toFetch.forEach(item => fetchForItem(item.key, item.productUrl));
}

function fromScraped(p) {
  const out = {};
  if (p.siteCode) out.site = p.siteCode;
  if (p.name) out.bookName = p.name;
  if (p.coverUrl) out.coverUrl = p.coverUrl;
  if (p.price) out.jpyPrice = String(p.price);
  return out;
}

// 抓到商品（商品頁上 or 背景）→ 加進「抓到的商品」清單最前面
let productQueue = Promise.resolve();
function addProduct(data) {
  productQueue = productQueue.then(async () => {
    const result = await chrome.storage.local.get('currentProducts');
    const products = (result.currentProducts || []).filter(p => !sameUrl(p.url, data.url));
    products.unshift({ ...data, ts: Date.now() });
    await chrome.storage.local.set({ currentProducts: products.slice(0, 20) });
  }).catch(err => console.error('[WhalePrinter]', err));
  return productQueue;
}

// ============ 背景抓取 ============

const FETCH_TIMEOUT = 20000;

// 支援的網站，或是轉址連結（share.google 等）才去抓
function canFetch(url) {
  return /^https?:\/\//.test(url || '') &&
    (!!siteOf(url) || /share\.google|goo\.gl|g\.co\//.test(url));
}

function siteOf(url) {
  if (/\/\/ecs?\.toranoana\.jp\//.test(url)) return '虎'; // ec = 一般向、ecs = 女性向
  if (/(^|\.|\/\/)booth\.pm\//.test(url)) return 'B';
  if (url.includes('suruga-ya.jp')) return '駿';
  if (url.includes('mandarake.co.jp')) return 'M';
  if (url.includes('melonbooks.co.jp')) return '蜜瓜';
  return '';
}

// 抓一個網址，結果寫進 fetchResults[key]（小視窗會自己填進商品卡）
async function fetchForItem(key, url) {
  if (!canFetch(url)) {
    await setFetchResult(key, { status: 'fail', error: '不是支援的網站，沒辦法背景抓' });
    return;
  }
  await setFetchResult(key, { status: 'loading' });
  let result;
  try {
    result = await scrapeUrl(url);
  } catch (e) {
    result = { ok: false, error: e.name === 'AbortError' ? '連線逾時' : (e.message || '抓取失敗'), challenge: !!e.challenge };
  }

  // 被人機驗證擋住 → 改成在背景分頁真的打開商品頁，讓商品頁上的 content script 抓
  // （瀏覽器之前驗證過的話，分頁會直接放行；要手動勾驗證的話就逾時失敗，不會幫忙點）
  if (!result.ok && result.challenge) {
    result = await scrapeViaTab(url);
  }

  if (result.ok) {
    await addProduct(result.data);
    await setFetchResult(key, { status: 'ok', data: result.data });
  } else {
    await setFetchResult(key, { status: 'fail', error: result.error });
  }
}

let resultQueue = Promise.resolve();
function setFetchResult(key, value) {
  resultQueue = resultQueue.then(async () => {
    const { fetchResults = {} } = await chrome.storage.local.get('fetchResults');
    fetchResults[key] = { ...value, ts: Date.now() };
    await chrome.storage.local.set({ fetchResults });
  }).catch(err => console.error('[WhalePrinter]', err));
  return resultQueue;
}

// ---- 背景分頁抓取（給有人機驗證的網站用）----
// 在一般視窗開一個不切換過去的分頁，等商品頁的 content script 送 PRODUCT_DATA 回來，然後關掉
const TAB_TIMEOUT = 30000;
const tabWaiters = new Map(); // tabId → resolve(data)
let tabQueue = Promise.resolve();

// 一次只開一個分頁，避免一口氣開一堆
function scrapeViaTab(url) {
  const run = tabQueue.then(() => openTabAndScrape(url));
  tabQueue = run.catch(() => {});
  return run;
}

async function openTabAndScrape(url) {
  let tabId = null;
  let ownWindowId = null;
  try {
    const [win] = await chrome.windows.getAll({ windowTypes: ['normal'] });
    if (win) {
      tabId = (await chrome.tabs.create({ windowId: win.id, url, active: false })).id;
    } else {
      // 沒有一般視窗（只剩小視窗）→ 開一個縮小的視窗
      const w = await chrome.windows.create({ url, focused: false, state: 'minimized' });
      ownWindowId = w.id;
      tabId = w.tabs[0].id;
    }
    const data = await new Promise(resolve => {
      tabWaiters.set(tabId, resolve);
      setTimeout(() => resolve(null), TAB_TIMEOUT);
    });
    if (data) return { ok: true, data };
    return { ok: false, error: '被網站的人機驗證（Cloudflare）擋住，要先在瀏覽器手動過一次驗證' };
  } catch (e) {
    return { ok: false, error: '背景分頁開不起來：' + e.message };
  } finally {
    if (tabId != null) tabWaiters.delete(tabId);
    if (ownWindowId != null) chrome.windows.remove(ownWindowId).catch(() => {});
    else if (tabId != null) chrome.tabs.remove(tabId).catch(() => {});
  }
}

async function scrapeUrl(url, depth = 0) {
  const { html, finalUrl } = await fetchHtml(url);

  // 轉址連結：跳轉後還不是商品頁 → 從頁面裡找商品網址再抓一次
  if (!siteOf(finalUrl)) {
    if (depth > 0) return { ok: false, error: '轉址後不是支援的網站' };
    const found = await sendToOffscreen({ type: 'FIND_PRODUCT_LINK', html, url: finalUrl });
    if (!found?.url) return { ok: false, error: '轉址連結裡找不到商品網址，請手動點開' };
    return scrapeUrl(found.url, depth + 1);
  }

  return sendToOffscreen({ type: 'PARSE_PRODUCT', html, url: finalUrl });
}

async function fetchHtml(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  try {
    const res = await fetch(url, {
      credentials: 'include', // 帶上瀏覽器的 cookie（年齡確認、登入狀態）
      redirect: 'follow',
      signal: ctrl.signal
    });
    // Cloudflare 人機驗證（駿河屋常見）：背景沒辦法過，請使用者自己開頁面
    if (res.headers.get('cf-mitigated') === 'challenge' ||
        (res.status === 403 && /cloudflare/i.test(res.headers.get('server') || ''))) {
      const err = new Error('被網站的人機驗證（Cloudflare）擋住，背景抓不到');
      err.challenge = true;
      throw err;
    }
    if (!res.ok) throw new Error(`網站回應 ${res.status}`);
    const buf = await res.arrayBuffer();
    return { html: decodeHtml(buf, res.headers.get('content-type')), finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

// 日本網站有些是 Shift_JIS / EUC-JP，照 header 或 <meta charset> 解碼
function decodeHtml(buf, contentType) {
  let charset = (contentType || '').match(/charset=["']?([\w-]+)/i)?.[1];
  if (!charset) {
    const head = new TextDecoder('ascii').decode(buf.slice(0, 4096));
    charset = head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  }
  try {
    return new TextDecoder(charset || 'utf-8').decode(buf);
  } catch (e) {
    return new TextDecoder('utf-8').decode(buf);
  }
}

// ---- offscreen document（用來跑 DOMParser）----

let creatingOffscreen = null;
async function ensureOffscreen() {
  const url = chrome.runtime.getURL('offscreen/offscreen.html');
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [url]
  });
  if (contexts.length) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen.createDocument({
      url: 'offscreen/offscreen.html',
      reasons: ['DOM_PARSER'],
      justification: '解析商品頁 HTML 取得書名、價格、封面'
    }).finally(() => { creatingOffscreen = null; });
  }
  await creatingOffscreen;
}

async function sendToOffscreen(msg) {
  await ensureOffscreen();
  return chrome.runtime.sendMessage({ ...msg, target: 'offscreen' });
}

// 比對網址：忽略 http/https、hash、結尾斜線、追蹤參數（utm_ 之類）
// ⚠ query 要留著：まんだらけ 是用 ?itemCode= 分辨商品
function sameUrl(a, b) {
  if (!a || !b) return false;
  return normUrl(a) === normUrl(b);
}

function normUrl(s) {
  try {
    const u = new URL(s);
    const params = [...u.searchParams]
      .filter(([k]) => !/^(utm_|fbclid|gclid|ref$|ref_|__cf_chl)/i.test(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const q = params.length ? '?' + new URLSearchParams(params).toString() : '';
    return (u.host.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + q).toLowerCase();
  } catch (e) {
    return String(s).trim().toLowerCase();
  }
}

// ============ 送出到試算表 ============

// ============ 送出佇列 ============
// 小視窗按送出 → 存進 submitQueue 就馬上清空，可以直接做下一筆
// 背景一次只送一筆（排隊），送完才送下一筆，不會撞車
// 失敗的留在佇列裡，等你按「重送」或「拿回來」，不會自己塞回小視窗
// job = { id, label, payload, draft, status: 'pending'|'sending'|'failed', error, ts }

async function getQueue() {
  return (await chrome.storage.local.get('submitQueue')).submitQueue || [];
}

let queueLock = Promise.resolve();
function updateQueue(fn) {
  queueLock = queueLock.then(async () => {
    const q = await getQueue();
    const next = fn(q) || q;
    await chrome.storage.local.set({ submitQueue: next });
    updateBadge(next);
  }).catch(err => console.error('[WhalePrinter]', err));
  return queueLock;
}

function setJob(id, patch) {
  return updateQueue(q => {
    const j = q.find(x => x.id === id);
    if (j) Object.assign(j, patch);
  });
}

// 外掛圖示上的小紅字：有失敗的就顯示筆數
function updateBadge(q) {
  const failed = q.filter(j => j.status === 'failed').length;
  chrome.action.setBadgeText({ text: failed ? String(failed) : '' });
  if (failed) chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
}

let processing = false;
async function processQueue() {
  if (processing) return;
  processing = true;
  try {
    while (true) {
      const job = (await getQueue()).find(j => j.status === 'pending');
      if (!job) break;
      await setJob(job.id, { status: 'sending', error: '' });
      const r = await submitToSheet(job.payload);
      if (r.success) {
        await updateQueue(q => q.filter(x => x.id !== job.id));
        await chrome.storage.local.set({ lastSubmitOk: { label: job.label, ts: Date.now() } });
      } else {
        await setJob(job.id, { status: 'failed', error: r.error });
      }
    }
  } finally {
    processing = false;
  }
}

async function enqueueSubmit({ payload, draft, label }) {
  await updateQueue(q => {
    q.push({ id: newKey(), label, payload, draft, status: 'pending', error: '', ts: Date.now() });
  });
  processQueue();
}

// service worker 重新啟動時：上次「送出中」的那筆不知道到底有沒有寫進去 → 標成失敗讓你自己確認
// （自動重送可能會重複寫兩次，所以不自動重送）
(async () => {
  await updateQueue(q => {
    q.forEach(j => {
      if (j.status === 'sending') {
        j.status = 'failed';
        j.error = '送出途中被中斷，不確定有沒有寫進去，先看一下試算表再決定要不要重送';
      }
    });
  });
  processQueue();
})();

async function submitToSheet(data) {
  const config = await chrome.storage.local.get(['gasEndpoint', 'gasSecret']);
  const endpoint = config.gasEndpoint;
  const secret = config.gasSecret || '';
  if (!endpoint) {
    return { success: false, error: 'GAS endpoint 尚未設定（右上角 ⚙️）' };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      // text/plain 避免 CORS 預檢；GAS 一樣用 e.postData.contents 讀
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      // 暗號跟資料一起送，GAS 那邊比對指令碼屬性 WP_SECRET
      body: JSON.stringify({ ...data, secret }),
      signal: ctrl.signal
    });
    const text = await res.text();
    let result;
    try {
      result = JSON.parse(text);
    } catch (e) {
      return { success: false, error: 'GAS 回傳的不是 JSON，可能部署設定有誤' };
    }
    if (result.status !== 'ok') {
      return { success: false, error: result.message || 'GAS 回報錯誤' };
    }
    return { success: true, result };
  } catch (err) {
    if (err.name === 'AbortError') {
      return { success: false, error: '試算表等太久沒回應，不確定有沒有寫進去，先看一下試算表再決定要不要重送' };
    }
    return { success: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}
