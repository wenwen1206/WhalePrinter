// WhalePrinter — 獨立小視窗

const FIXED_FIELDS = ['account', 'plurkUrl', 'orderDate'];

// 從噗浪點數字、但小視窗裡還沒點過任何欄位時，依數字種類決定要填哪格
const KIND_TO_FIELD = { qty: 'quantity', jpy: 'jpyPrice', twd: 'groupPrice' };

let draft = blankDraft();
let products = [];
let activeIndex = 0;
let lastFocusKey = null; // { fixed: 'account' } 或 { index: 0, field: 'jpyPrice' } 或 { buyer: 'key', field: 'quantity' }
let mode = 'normal';     // 'normal' 一般（一則留言 = 一位客人好幾本）/ 'group' 開團（一本書 = 好幾位客人）

// 釘選功能：原本的視窗（host）會開一個子母畫面視窗，裡面用 iframe 再載入一次這個頁面（?pip=1）
// 兩邊都在跑這支 script，用 INSTANCE 分辨「這次存檔是不是我自己存的」
const INSTANCE = Math.random().toString(36).slice(2);
const IS_PIP = new URLSearchParams(location.search).has('pip');
let pipWin = null;
let paused = false; // host 在釘選期間暫停，所有操作交給釘選視窗

const HAS_CHROME = typeof chrome !== 'undefined' && !!chrome.storage?.local;
// 在一般瀏覽器裡直接打開 window.html 預覽時，沒有 chrome.storage，用記憶體代替
const store = HAS_CHROME ? chrome.storage.local : memoryStore();

document.addEventListener('DOMContentLoaded', init);

async function init() {
  document.getElementById('btn-settings').addEventListener('click', toggleSettings);
  document.getElementById('btn-save-settings').addEventListener('click', saveSettings);
  document.getElementById('btn-submit').addEventListener('click', submit);
  document.getElementById('btn-clear').addEventListener('click', clearDraft);
  document.getElementById('btn-clear-items').addEventListener('click', clearAllItems);
  document.getElementById('btn-clear-scraped').addEventListener('click', () => clearScraped());
  setupPin();
  setupScrapedToggle();
  document.getElementById('btn-add-item').addEventListener('click', () => {
    draft.items.push(blankItem());
    activeIndex = draft.items.length - 1;
    renderItems();
    saveDraft();
    document.querySelector(`.item[data-index="${activeIndex}"]`)?.scrollIntoView({ behavior: 'smooth' });
  });

  document.getElementById('btn-mode').addEventListener('click', () => setMode(mode === 'group' ? 'normal' : 'group', true));
  document.getElementById('btn-add-buyer').addEventListener('click', () => {
    const b = blankBuyer();
    draft.buyers.push(b);
    renderBuyers();
    saveDraft();
    focusBuyer(b.key, 'account');
  });

  // 固定區輸入
  document.querySelectorAll('[data-fixed]').forEach(el => {
    el.addEventListener('input', () => {
      draft[el.dataset.fixed] = el.value;
      saveDraft();
    });
    el.addEventListener('focus', () => { lastFocusKey = { fixed: el.dataset.fixed }; });
  });

  const data = await store.get(['draft', 'currentProducts', 'gasEndpoint', 'gasSecret', 'fetchResults', 'importMode']);
  if (data.gasEndpoint) document.getElementById('gas-endpoint').value = data.gasEndpoint;
  if (data.gasSecret) document.getElementById('gas-secret').value = data.gasSecret;
  setMode(data.importMode === 'group' ? 'group' : 'normal');
  if (data.draft) draft = normalizeDraft(data.draft);
  products = data.currentProducts || [];
  applyFetchResults(data.fetchResults);
  render();

  if (HAS_CHROME) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || paused) return;

      if (changes.draft) {
        const v = changes.draft.newValue;
        if (!v) {
          draft = blankDraft();
          activeIndex = 0;
          render();
        } else if (v.by !== INSTANCE) {
          // 別人改的（background 匯入新留言，或另一個視窗）→ 重畫
          const isNewImport = v.by === 'bg';
          draft = normalizeDraft(v);
          if (isNewImport) { activeIndex = 0; lastFocusKey = null; setStatus(''); }
          render();
          // 開團模式從留言加了一位 → 跳到那一位，數量格先選好（直接點噗浪上的數字就會填進去）
          if (v.by === 'bg-buyer' && v.lastBuyer) onBuyerImported(v.lastBuyer);
        }
      }

      if (changes.importMode) setMode(changes.importMode.newValue === 'group' ? 'group' : 'normal');

      if (changes.currentProducts) {
        const before = products;
        products = changes.currentProducts.newValue || [];
        renderScraped();
        // 新抓到一筆（在商品頁上抓的）→ 自動填進網址相同的商品卡
        const newest = products[0];
        if (newest && !before.some(p => p.url === newest.url && p.ts === newest.ts)) {
          autoFillFromProduct(newest);
        }
      }

      // 背景抓取的結果
      if (changes.fetchResults) {
        if (applyFetchResults(changes.fetchResults.newValue)) {
          renderItems();
          saveDraft();
        }
      }

      if (changes.numberPick?.newValue) {
        applyNumber(changes.numberPick.newValue);
      }

      if (changes.pagePick?.newValue) {
        applyPagePick(changes.pagePick.newValue);
      }

      if (changes.submitQueue) {
        queue = changes.submitQueue.newValue || [];
        renderQueue();
      }

      if (changes.lastSubmitOk?.newValue) {
        setStatus(`✓ 已寫進試算表：${changes.lastSubmitOk.newValue.label}`, 'success');
      }
    });

    queue = (await store.get('submitQueue')).submitQueue || [];
    renderQueue();

    // 視窗是因為右鍵「填入」才剛打開的 → 補套用那一筆
    const { pagePick } = await store.get('pagePick');
    if (pagePick && Date.now() - pagePick.ts < 10000) applyPagePick(pagePick);
  }
}

// ============ 右鍵選單「🐋 填入…」（任何網頁都能用）============
// 填進網址相同的商品卡；沒有的話填進目前選中的商品卡（覆蓋，因為是你自己選的）
const PICK_LABEL = { bookName: '書名', jpyPrice: '日幣價格', coverUrl: '封面' };
let lastPagePickTs = 0;

function applyPagePick({ field, value, pageUrl, ts }) {
  if (paused || !field || !value || ts === lastPagePickTs) return;
  lastPagePickTs = ts;

  let index = draft.items.findIndex(it => sameUrl(it.productUrl, pageUrl));
  if (index < 0) index = Math.min(activeIndex, draft.items.length - 1);
  const item = draft.items[index];

  item[field] = value;
  if (!item.productUrl && pageUrl) item.productUrl = pageUrl;
  if (!item.site) item.site = identifySite(pageUrl);
  if (item.fetchStatus === 'fail' || item.fetchStatus === 'loading') {
    item.fetchStatus = '';
    item.fetchError = '';
  }

  activeIndex = index;
  renderItems();
  saveDraft();
  const el = document.querySelector(`.item[data-index="${index}"] [data-field="${field}"]`);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 600);
  }
  setStatus(`已填入「商品 ${index + 1}」的${PICK_LABEL[field] || field}`);
}

// ============ 資料 ============

function newKey() {
  return Math.random().toString(36).slice(2, 10);
}

function blankItem() {
  return {
    key: newKey(),
    groupName: '已下單', site: '', bookName: '', coverUrl: '', productUrl: '',
    jpyPrice: '', groupPrice: '', quantity: '1', note: '',
    fetchStatus: '', fetchError: '',
    groupPriceAuto: false, // true = 開團價是自動算的（日幣改了會跟著改）；手動改過就是 false
    groupTotal: ''         // 有值 = 開團價是從這個總價依本數平分出來的（數量改了會重新平分）
  };
}

// 這些欄位是內部用的，不算「有填東西」也不送出
const INTERNAL_FIELDS = ['key', 'fetchStatus', 'fetchError', 'groupName', 'groupPriceAuto', 'groupTotal'];

// 總價 ÷ 本數，除不盡就保留小數（不四捨五入），試算表「開團價 × 數量」才會剛好等於總價
// 1000 ÷ 3 → "333.3333333333333"，× 3 = 1000
function splitPrice(total, qty) {
  return String(toNum(total) / qty);
}

// 價格字串 → 數字（可以有小數點）。"1,200" → 1200；"333.33" → 333.33
function toNum(v) {
  const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

// 顯示用：最多 2 位小數，除不盡的加「…」
function showNum(n) {
  const r = Math.round(n * 100) / 100;
  return r === n ? String(r) : `${r}…`;
}

function blankDraft() {
  return { account: '', plurkUrl: '', orderDate: '', sourceText: '', urls: [], items: [blankItem()], shipping: {}, buyers: [] };
}

// 開團模式的喊單名單：一個人一行（rid = 噗浪留言 id，避免同一則留言重複匯入）
function blankBuyer() {
  return { key: newKey(), rid: '', account: '', quantity: '1', orderDate: '', note: '' };
}

function normalizeDraft(d) {
  const out = { ...blankDraft(), ...d };
  out.items = (d.items?.length ? d.items : [blankItem()]).map(it => ({ ...blankItem(), ...it }));
  out.items.forEach(it => { if (!it.key) it.key = newKey(); });
  out.urls = d.urls || [];
  out.shipping = d.shipping || {};
  out.buyers = (Array.isArray(d.buyers) ? d.buyers : []).map(b => ({ ...blankBuyer(), ...b }));
  delete out.lastBuyer;
  return out;
}

// ============ 一般 / 開團模式 ============
// 模式存在 importMode（不放在 draft 裡，送出清空後還是同一個模式；background 匯入時也看這個）

function setMode(next, save = false) {
  mode = next;
  document.body.classList.toggle('group-mode', mode === 'group');
  const btn = document.getElementById('btn-mode');
  btn.textContent = mode === 'group' ? '開團模式' : '一般模式';
  btn.classList.toggle('group', mode === 'group');
  if (save) {
    store.set({ importMode: mode });
    setStatus(mode === 'group'
      ? '開團模式：噗首按「匯入」帶入那本書，留言按「匯入」加一位喊單的人'
      : '一般模式：一則留言 = 一位客人');
  }
  if (lastFocusKey?.buyer && mode !== 'group') lastFocusKey = null;
  render();
}

function renderBuyers() {
  const list = document.getElementById('buyers-list');
  const tpl = document.getElementById('buyer-template');
  list.innerHTML = '';
  draft.buyers.forEach((b, i) => {
    const row = tpl.content.firstElementChild.cloneNode(true);
    row.dataset.key = b.key;
    row.querySelector('.buyer-num').textContent = i + 1;
    row.querySelectorAll('[data-bfield]').forEach(el => {
      const field = el.dataset.bfield;
      el.value = b[field] ?? '';
      el.addEventListener('input', () => {
        b[field] = el.value;
        saveDraft();
        if (field === 'quantity') updateBuyersCount();
      });
      el.addEventListener('focus', () => { lastFocusKey = { buyer: b.key, field }; });
    });
    row.querySelector('.buyer-remove').addEventListener('click', () => {
      draft.buyers = draft.buyers.filter(x => x.key !== b.key);
      if (lastFocusKey?.buyer === b.key) lastFocusKey = null;
      renderBuyers();
      saveDraft();
    });
    list.appendChild(row);
  });
  updateBuyersCount();
}

function updateBuyersCount() {
  const people = draft.buyers.filter(b => b.account.trim());
  const total = people.reduce((s, b) => s + (toInt(b.quantity) || 0), 0);
  document.getElementById('buyers-count').textContent = draft.buyers.length ? `${people.length} 人，共 ${total} 本` : '';
}

function focusBuyer(key, field) {
  const row = document.querySelector(`.buyer-row[data-key="${key}"]`);
  const el = row?.querySelector(`[data-bfield="${field}"]`);
  if (!el) return;
  row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  lastFocusKey = { buyer: key, field };
  el.focus({ preventScroll: true });
  if (field === 'quantity') el.select();
}

let lastBuyerTs = 0;
function onBuyerImported({ key, dup, ts }) {
  if (ts === lastBuyerTs) return;
  lastBuyerTs = ts;
  const i = draft.buyers.findIndex(b => b.key === key);
  if (i < 0) return;
  const b = draft.buyers[i];
  // 選好數量格：喊 2 本以上的，直接點噗浪留言上的「2」就會填進去
  lastFocusKey = { buyer: key, field: 'quantity' };
  const row = document.querySelector(`.buyer-row[data-key="${key}"]`);
  if (row) {
    row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    row.classList.add('flash-row');
    setTimeout(() => row.classList.remove('flash-row'), 800);
  }
  setStatus(dup
    ? `這則留言已經匯入過了（第 ${i + 1} 位：${b.account}）`
    : `已加入第 ${i + 1} 位：${b.account}（數量 ${b.quantity}，喊多本的話點留言上的數字）`);
}

// ============ 開團價（日幣 × 0.25，無條件進位到 5 的倍數）============
// 2042 → 510.5 → 515；800 → 200
function autoGroupPrice(jpy) {
  const n = parseInt(String(jpy || '').replace(/[^\d]/g, ''), 10);
  return n ? Math.ceil(n / 20) * 5 : 0;
}

// 開團價是空的、或之前是自動算的 → 照日幣重算；手動填過的不動。有改到回傳 true
// 駿河屋：賣掉後商品頁就沒有價格了，所以開團價一律 0，整筆錢都算在運費那行（含運報價）
function syncGroupPrice(item) {
  if (item.groupPrice && !item.groupPriceAuto) return false;
  let next;
  if ((item.site || identifySite(item.productUrl)) === '駿') next = '0';
  else {
    const v = autoGroupPrice(item.jpyPrice);
    next = v ? String(v) : '';
  }
  const changed = item.groupPrice !== next || !item.groupPriceAuto;
  item.groupPrice = next;
  item.groupPriceAuto = true;
  return changed;
}

// ============ 運費（虎穴以外，每家店一筆）============
// 店 = 網站（Booth 再加上社團名、まんだらけ再加上分店名，因為各自出貨）
// 運費 = 含運報價 − 這家店每本的「開團價 × 數量」→ 加起來剛好等於報價，不會有尾差
const SHOP_NAME = { 'B': 'Booth', '駿': '駿河屋', 'M': 'まんだらけ', '蜜瓜': '蜜瓜' };

function shopOf(item) {
  if (!item.bookName && !item.productUrl) return '';
  const site = item.site || identifySite(item.productUrl);
  if (site === '虎') return '';
  let name = SHOP_NAME[site];
  if (!name) {
    try { name = new URL(item.productUrl).hostname.replace(/^www\./, ''); } catch (e) { name = '其他'; }
  }
  // Booth：書名最後的 [社團名]；まんだらけ：書名最後的 [分店名]（各自出貨，運費分開算）
  if (site === 'B' || site === 'M') {
    const tail = (item.bookName.match(/\[([^\]]+)\]\s*$/) || [])[1];
    if (tail) name += ' ' + tail.trim();
  }
  return name;
}

function toInt(v) {
  const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10);
  return isNaN(n) ? 0 : n;
}

// [{ shop, items:[{item,index}], sum, quote, fee, missing:[商品編號] }]
function shippingGroups() {
  const groups = new Map();
  draft.items.forEach((item, index) => {
    const shop = shopOf(item);
    if (!shop) return;
    if (!groups.has(shop)) groups.set(shop, { shop, items: [] });
    groups.get(shop).items.push({ item, index });
  });
  return [...groups.values()].map(g => {
    // 開團價可能是平分出來的小數，乘回去再四捨五入到小數 2 位，避免 999.9999999 這種浮點誤差
    const raw = g.items.reduce((s, { item }) => s + toNum(item.groupPrice) * (toInt(item.quantity) || 1), 0);
    const sum = Math.round(raw * 100) / 100;
    const quoteRaw = draft.shipping[g.shop] || '';
    const quote = toInt(quoteRaw);
    return {
      ...g,
      sum,
      quoteRaw,
      quote,
      fee: quoteRaw ? Math.round((quote - sum) * 100) / 100 : null,
      missing: g.items.filter(({ item }) => String(item.groupPrice ?? '').trim() === '').map(({ index }) => index + 1)
    };
  });
}

function renderShipping() {
  const panel = document.getElementById('shipping-panel');
  const list = document.getElementById('shipping-list');
  const groups = shippingGroups();
  panel.classList.toggle('hidden', !groups.length);

  // 店家清單沒變 → 只更新數字，不重畫輸入框（避免打字打到一半游標跑掉）
  const sig = groups.map(g => g.shop).join('\n');
  if (list.dataset.sig !== sig) {
    list.dataset.sig = sig;
    list.innerHTML = '';
    groups.forEach(g => {
      const row = document.createElement('div');
      row.className = 'ship-row';
      row.dataset.shop = g.shop;
      row.innerHTML = `
        <div class="ship-shop"></div>
        <div class="ship-calc">
          <label class="field">含運報價<input type="text" inputmode="numeric" class="ship-quote" placeholder="台幣"></label>
          <div class="ship-fee"></div>
        </div>
        <div class="ship-detail"></div>`;
      row.querySelector('.ship-shop').textContent = g.shop;
      const input = row.querySelector('.ship-quote');
      input.value = g.quoteRaw;
      input.addEventListener('input', () => {
        if (input.value.trim()) draft.shipping[g.shop] = input.value.trim();
        else delete draft.shipping[g.shop];
        saveDraft();
        renderShipping();
      });
      // 記住游標在這格 → 之後點噗浪上的數字會填進來
      input.addEventListener('focus', () => { lastFocusKey = { ship: g.shop }; });
      list.appendChild(row);
    });
  }

  groups.forEach(g => {
    const row = [...list.children].find(r => r.dataset.shop === g.shop);
    if (!row) return;
    const nums = g.items.map(({ index }) => index + 1).join('、');
    row.querySelector('.ship-detail').textContent =
      `商品 ${nums}，開團價合計 ${g.sum}` + (g.missing.length ? `（商品 ${g.missing.join('、')} 還沒有開團價）` : '');
    const feeEl = row.querySelector('.ship-fee');
    if (g.fee === null) {
      feeEl.textContent = '';
      feeEl.className = 'ship-fee';
    } else {
      feeEl.textContent = `運費 ${g.fee}`;
      feeEl.className = 'ship-fee' + (g.fee < 0 ? ' bad' : '');
    }
  });
}

function shippingRowName(shop) {
  return `運費（${shop}）`;
}

let saveTimer = null;
function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    store.set({ draft: { ...draft, by: INSTANCE } });
  }, 250);
}

// 背景抓取結果 → 填進對應的商品卡（只填空白欄位）。有改到東西就回傳 true
function applyFetchResults(results) {
  if (!results) return false;
  let changed = false;
  draft.items.forEach(item => {
    const r = results[item.key];
    if (!r || item.fetchStatus !== 'loading') return;
    if (r.status === 'loading') return;
    if (r.status === 'ok' && r.data) {
      // 原本是 share.google 之類的轉址連結 → 換成真正的商品網址
      if (r.data.url && !identifySite(item.productUrl)) item.productUrl = r.data.url;
      fillFromScraped(item, r.data);
      item.fetchStatus = 'ok';
      item.fetchError = '';
    } else {
      item.fetchStatus = 'fail';
      item.fetchError = r.error || '沒抓到';
    }
    changed = true;
  });
  return changed;
}

// 在商品頁上抓到新商品 → 網址相同的卡自動帶入（只填空白欄位）
function autoFillFromProduct(p) {
  let changed = false;
  draft.items.forEach(item => {
    if (!sameUrl(item.productUrl, p.url)) return;
    fillFromScraped(item, p);
    if (item.fetchStatus !== 'ok') { item.fetchStatus = 'ok'; item.fetchError = ''; }
    changed = true;
  });
  if (changed) {
    renderItems();
    saveDraft();
  }
}

// ============ 畫面 ============

function render() {
  FIXED_FIELDS.forEach(k => {
    const el = document.querySelector(`[data-fixed="${k}"]`);
    if (el && document.activeElement !== el) el.value = draft[k] || '';
  });

  const hasSource = !!draft.sourceText;
  document.getElementById('empty-hint').classList.toggle('hidden', hasSource || !!draft.account || mode === 'group');
  document.getElementById('group-hint').classList.toggle('hidden', hasSource || draft.buyers.length > 0);
  renderBuyers();
  document.getElementById('source-box').classList.toggle('hidden', !hasSource);
  document.getElementById('source-text').textContent = draft.sourceText || '';

  renderUrlChips();
  renderScraped();
  renderItems();
}

function renderUrlChips() {
  const box = document.getElementById('url-chips');
  box.innerHTML = '';
  draft.urls.forEach(u => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.title = `${u.url}\n點一下填進目前的商品卡`;
    const site = document.createElement('b');
    site.textContent = u.site || '連結';
    chip.append(site, ' ' + shortUrl(u.url));
    chip.addEventListener('click', () => {
      const item = draft.items[activeIndex];
      if (!item) return;
      item.productUrl = u.url;
      if (u.site) item.site = u.site;
      const scraped = products.find(p => sameUrl(p.url, u.url));
      if (scraped) fillFromScraped(item, scraped);
      renderItems();
      saveDraft();
    });
    box.appendChild(chip);
  });
}

function setupScrapedToggle() {
  const panel = document.getElementById('scraped-panel');
  try {
    if (localStorage.getItem('whaleScrapedCollapsed') === '1') panel.classList.add('collapsed');
  } catch (e) { }
  document.getElementById('scraped-toggle').addEventListener('click', () => {
    panel.classList.toggle('collapsed');
    try {
      localStorage.setItem('whaleScrapedCollapsed', panel.classList.contains('collapsed') ? '1' : '0');
    } catch (e) { }
  });
}

// 「抓到的商品」上面顯示：點了會填進哪一張
function updateScrapedTarget() {
  const el = document.getElementById('scraped-target-name');
  if (el) el.textContent = `商品 ${activeIndex + 1}`;
}

// 填完之後讓那張商品卡閃一下，看得出填到哪
function flashItem(index) {
  const card = document.querySelector(`.item[data-index="${index}"]`);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  card.querySelectorAll('input').forEach(el => {
    if (el.value) {
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 600);
    }
  });
}

function renderScraped() {
  const panel = document.getElementById('scraped-panel');
  const list = document.getElementById('scraped-list');
  list.innerHTML = '';
  panel.classList.toggle('hidden', !products.length);
  document.getElementById('scraped-count').textContent = products.length ? `(${Math.min(products.length, 5)})` : '';
  updateScrapedTarget();

  products.slice(0, 5).forEach(p => {
    const row = document.createElement('div');
    row.className = 'scraped';
    row.title = p.url;
    row.tabIndex = 0;

    const img = document.createElement('img');
    if (p.coverUrl) img.src = p.coverUrl;
    img.alt = '';

    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = p.name || '(名稱未取得)';
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = p.siteCode || '';
    if (p.price) {
      const price = document.createElement('span');
      price.className = 'price';
      price.textContent = '¥' + Number(p.price).toLocaleString();
      meta.appendChild(price);
    }
    info.append(name, meta);

    const del = document.createElement('button');
    del.className = 'scraped-del';
    del.type = 'button';
    del.title = '從清單移除';
    del.textContent = '✕';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      clearScraped(p.url);
    });

    row.append(img, info, del);

    row.addEventListener('click', () => {
      const item = draft.items[activeIndex];
      if (!item) return;
      item.productUrl = p.url;
      fillFromScraped(item, p, true);
      item.fetchStatus = 'ok';
      item.fetchError = '';
      renderItems();
      saveDraft();
      flashItem(activeIndex);
      row.classList.add('just-used');
      setTimeout(() => row.classList.remove('just-used'), 800);
    });
    list.appendChild(row);
  });
}

// 清掉「抓到的商品」：給 url 就只清那一筆，不給就全部清
async function clearScraped(url) {
  products = url ? products.filter(p => p.url !== url) : [];
  if (products.length) await store.set({ currentProducts: products });
  else await store.remove('currentProducts');
  renderScraped();
}

function fillFromScraped(item, p, overwrite = false) {
  const map = {
    site: p.siteCode,
    bookName: p.name,
    coverUrl: p.coverUrl,
    jpyPrice: p.price ? String(p.price) : ''
  };
  for (const [k, v] of Object.entries(map)) {
    if (v && (overwrite || !item[k])) item[k] = v;
  }
}

const FETCH_BADGE = {
  loading: { text: '⏳ 背景抓取中…', cls: 'loading' },
  ok: { text: '✓ 已自動帶入', cls: 'ok' },
  fail: { text: '⚠ 沒抓到', cls: 'fail' }
};

function renderItems() {
  const container = document.getElementById('items');
  const tpl = document.getElementById('item-template');

  // 重畫前記住游標在哪，重畫完放回去（背景抓取完成時，你可能正在打字）
  const focused = document.activeElement;
  let restore = null;
  if (focused?.dataset?.field && container.contains(focused)) {
    restore = {
      index: focused.closest('.item')?.dataset.index,
      field: focused.dataset.field,
      start: focused.selectionStart,
      end: focused.selectionEnd
    };
  }

  container.innerHTML = '';
  if (activeIndex >= draft.items.length) activeIndex = draft.items.length - 1;
  updateScrapedTarget();

  // 日幣有了、開團價還空著（或是自動算的）→ 自動算開團價
  let synced = false;
  draft.items.forEach(item => { if (syncGroupPrice(item)) synced = true; });
  if (synced) saveDraft();

  draft.items.forEach((item, index) => {
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.index = index;
    node.classList.toggle('active', index === activeIndex);
    node.querySelector('.item-title').textContent = `商品 ${index + 1}`;

    // 背景抓取狀態
    const badge = node.querySelector('.fetch-badge');
    const b = FETCH_BADGE[item.fetchStatus];
    if (b) {
      badge.textContent = b.text;
      badge.className = `fetch-badge ${b.cls}`;
    }
    if (item.fetchStatus === 'fail') {
      const err = node.querySelector('.fetch-error');
      err.textContent = `${item.fetchError || '沒抓到'}。可以按「開啟」到商品頁上抓，或按「重抓」`;
      err.classList.remove('hidden');
    }
    const canFetch = /^https?:\/\//.test(item.productUrl || '');
    const refetchBtn = node.querySelector('.btn-refetch');
    const openBtn = node.querySelector('.btn-open');
    refetchBtn.classList.toggle('hidden', !canFetch || item.fetchStatus === 'loading');
    openBtn.classList.toggle('hidden', !canFetch);
    refetchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      refetchItem(item);
    });
    openBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (HAS_CHROME) chrome.tabs.create({ url: item.productUrl });
      else window.open(item.productUrl, '_blank');
    });

    const cover = node.querySelector('.cover');
    setCover(cover, item.coverUrl);

    // 團名：點一下切換 已下單 ⇄ 蹲入荷中
    const groupBtn = node.querySelector('.group-toggle');
    const showGroup = () => {
      const g = item.groupName || '已下單';
      groupBtn.textContent = g;
      groupBtn.classList.toggle('waiting', g === '蹲入荷中');
    };
    showGroup();
    groupBtn.addEventListener('click', () => {
      item.groupName = (item.groupName || '已下單') === '已下單' ? '蹲入荷中' : '已下單';
      showGroup();
      saveDraft();
    });

    // 開團價依本數平分：好幾本一起報價時，開團價先填總價，再按「÷ N 本平分」
    // 試算表是「開團價 × 數量」，所以這裡要填每本的價格
    const splitLine = node.querySelector('.split-line');
    const splitText = node.querySelector('.split-text');
    const splitBtn = node.querySelector('.btn-split');
    const groupInput = node.querySelector('[data-field="groupPrice"]');
    const updateSplit = () => {
      const qty = toInt(item.quantity);
      if (item.groupTotal) {
        splitText.textContent = `總價 ${item.groupTotal} ÷ ${qty} 本 ＝ 每本 ${showNum(toNum(item.groupPrice))}`;
        splitBtn.textContent = '還原';
        splitLine.classList.add('done');
        splitLine.classList.remove('hidden');
      } else {
        // 數量 2 本以上就顯示；開團價還沒填的話按鈕先灰掉
        const has = toNum(item.groupPrice) > 0;
        splitText.textContent = has ? '開團價填的是總價？' : '好幾本一起報價：開團價先填總價';
        splitBtn.textContent = `÷ ${qty} 本平分`;
        splitBtn.disabled = !has;
        splitLine.classList.remove('done');
        splitLine.classList.toggle('hidden', qty < 2);
      }
    };
    updateSplit();
    splitBtn.addEventListener('click', () => {
      const qty = toInt(item.quantity);
      if (item.groupTotal) {               // 還原成總價
        item.groupPrice = item.groupTotal;
        item.groupTotal = '';
      } else if (qty >= 2) {
        item.groupTotal = String(toNum(item.groupPrice));
        item.groupPrice = splitPrice(item.groupTotal, qty);
        item.groupPriceAuto = false;
      }
      groupInput.value = item.groupPrice;
      updateSplit();
      saveDraft();
      renderShipping();
    });

    node.querySelectorAll('[data-field]').forEach(el => {
      const field = el.dataset.field;
      el.value = item[field] ?? '';
      el.addEventListener('input', () => {
        item[field] = el.value;
        if (field === 'coverUrl') setCover(cover, el.value);
        if (field === 'productUrl') {
          const site = identifySite(el.value);
          if (site && !item.site) {
            item.site = site;
            node.querySelector('[data-field="site"]').value = site;
          }
          const ok = /^https?:\/\//.test(el.value);
          refetchBtn.classList.toggle('hidden', !ok);
          openBtn.classList.toggle('hidden', !ok);
        }
        if (['jpyPrice', 'site', 'productUrl'].includes(field) && syncGroupPrice(item)) {
          node.querySelector('[data-field="groupPrice"]').value = item.groupPrice;
        }
        if (field === 'groupPrice') {
          item.groupPriceAuto = false; // 手動改過，之後日幣變了也不動它
          item.groupTotal = '';        // 自己改了開團價 → 不算平分出來的了
        }
        if (field === 'quantity' && item.groupTotal) {
          // 平分過的：數量改了就照新的本數重新平分；改回 1 本就變回總價
          const qty = toInt(item.quantity);
          if (qty >= 2) item.groupPrice = splitPrice(item.groupTotal, qty);
          else if (qty === 1) { item.groupPrice = item.groupTotal; item.groupTotal = ''; }
          groupInput.value = item.groupPrice;
        }
        if (['groupPrice', 'quantity', 'jpyPrice', 'site', 'productUrl'].includes(field)) updateSplit();
        saveDraft();
        if (SHIPPING_FIELDS.includes(field)) renderShipping();
      });
      el.addEventListener('focus', () => {
        lastFocusKey = { index, field };
        setActive(index);
      });
    });

    node.addEventListener('mousedown', () => setActive(index));

    // 清空這張：欄位回到預設，卡片留著
    node.querySelector('.btn-item-clear').addEventListener('click', (e) => {
      e.stopPropagation();
      draft.items[index] = blankItem();
      activeIndex = index;
      lastFocusKey = null;
      renderItems();
      saveDraft();
    });

    // 刪除這張：整張卡拿掉（只剩一張時等於清空）
    node.querySelector('.btn-remove').addEventListener('click', (e) => {
      e.stopPropagation();
      draft.items.splice(index, 1);
      if (!draft.items.length) draft.items.push(blankItem());
      if (activeIndex >= index && activeIndex > 0) activeIndex--;
      lastFocusKey = null;
      renderItems();
      saveDraft();
    });

    container.appendChild(node);
  });

  if (restore) {
    const el = container.querySelector(`.item[data-index="${restore.index}"] [data-field="${restore.field}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      try { el.setSelectionRange(restore.start, restore.end); } catch (e) { }
    }
  }

  renderShipping();
}

// 改到這些欄位，運費的計算要跟著更新
const SHIPPING_FIELDS = ['site', 'bookName', 'productUrl', 'jpyPrice', 'groupPrice', 'quantity'];

// 叫 background 重新抓這張卡的網址
function refetchItem(item) {
  if (!HAS_CHROME || !item.productUrl) return;
  item.fetchStatus = 'loading';
  item.fetchError = '';
  renderItems();
  saveDraft();
  chrome.runtime.sendMessage({ type: 'FETCH_ITEM', data: { key: item.key, url: item.productUrl } });
}

function setActive(index) {
  if (activeIndex === index) return;
  activeIndex = index;
  document.querySelectorAll('.item').forEach(el => {
    el.classList.toggle('active', Number(el.dataset.index) === index);
  });
  updateScrapedTarget();
}

function setCover(img, url) {
  if (url) img.src = url;
  else img.removeAttribute('src');
}

// ============ 從噗浪點數字 ============

function applyNumber({ value, kind }) {
  if (paused) return;
  let el = null;

  if (lastFocusKey?.fixed) {
    el = document.querySelector(`[data-fixed="${lastFocusKey.fixed}"]`);
  } else if (lastFocusKey?.ship) {
    const row = [...document.querySelectorAll('.ship-row')].find(r => r.dataset.shop === lastFocusKey.ship);
    el = row?.querySelector('.ship-quote') || null;
  } else if (lastFocusKey?.buyer) {
    el = document.querySelector(`.buyer-row[data-key="${lastFocusKey.buyer}"] [data-bfield="${lastFocusKey.field}"]`);
  } else if (lastFocusKey) {
    el = document.querySelector(`.item[data-index="${lastFocusKey.index}"] [data-field="${lastFocusKey.field}"]`);
  }

  // 開團模式、還沒點過欄位、是「N 本」→ 填進最後一位的數量
  if (!el && mode === 'group' && kind === 'qty' && draft.buyers.length) {
    el = document.querySelector(`.buyer-row[data-key="${draft.buyers[draft.buyers.length - 1].key}"] [data-bfield="quantity"]`);
  }

  // 還沒點過任何欄位 → 依數字種類猜（本/冊→數量、円→日幣、元→開團價）
  if (!el) {
    const field = KIND_TO_FIELD[kind];
    if (!field) {
      setStatus('先在小視窗點一下要填的欄位，再點噗浪上的數字', 'error');
      return;
    }
    el = document.querySelector(`.item[data-index="${activeIndex}"] [data-field="${field}"]`);
  }
  if (!el || el.tagName !== 'INPUT') return;

  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 600);
}

// ============ 釘選在最上層 ============
// 用 Chrome 的「子母畫面」(Document Picture-in-Picture) 視窗，它會一直浮在所有視窗上面

function setupPin() {
  const btn = document.getElementById('btn-pin');

  if (IS_PIP) {
    // 我就是釘選視窗裡的那份 → 按鈕變成「取消釘選」
    btn.classList.add('on');
    btn.title = '取消釘選';
    btn.addEventListener('click', () => window.parent.close());
    return;
  }

  if (!HAS_CHROME || !('documentPictureInPicture' in window)) {
    btn.classList.add('hidden'); // Chrome 太舊（116 以前）不支援
    return;
  }

  btn.addEventListener('click', () => (pipWin ? pipWin.close() : pin()));
  document.getElementById('btn-unpin').addEventListener('click', () => pipWin?.close());
  window.addEventListener('pagehide', () => {
    if (pipWin) chrome.storage.session?.set({ pinned: false });
  });
}

async function pin() {
  clearTimeout(saveTimer);
  await store.set({ draft: { ...draft, by: INSTANCE } }); // 先把還沒存的存起來，釘選視窗才拿得到

  try {
    pipWin = await documentPictureInPicture.requestWindow({
      width: Math.max(window.innerWidth, 380),
      height: Math.max(window.innerHeight, 560)
    });
  } catch (e) {
    setStatus('無法釘選：' + e.message, 'error');
    return;
  }

  const d = pipWin.document;
  d.title = 'WhalePrinter';
  const style = d.createElement('style');
  style.textContent = 'html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}';
  d.head.appendChild(style);
  const iframe = d.createElement('iframe');
  iframe.src = chrome.runtime.getURL('window/window.html?pip=1');
  d.body.appendChild(iframe);

  pipWin.addEventListener('pagehide', () => {
    pipWin = null;
    setPaused(false);
  });
  setPaused(true);
}

async function setPaused(on) {
  paused = on;
  document.getElementById('pinned-overlay').classList.toggle('hidden', !on);
  document.getElementById('btn-pin').classList.toggle('on', on);
  document.getElementById('btn-pin').title = on ? '取消釘選' : '釘選在最上層';
  // 告訴 background：釘選中，匯入時不要把這個視窗叫到前面
  chrome.storage.session?.set({ pinned: on });

  if (!on) {
    // 回來了 → 讀最新的內容（釘選視窗那邊可能改過）
    const data = await store.get(['draft', 'currentProducts', 'fetchResults', 'submitQueue']);
    draft = data.draft ? normalizeDraft(data.draft) : blankDraft();
    products = data.currentProducts || [];
    applyFetchResults(data.fetchResults);
    activeIndex = Math.min(activeIndex, draft.items.length - 1);
    lastFocusKey = null;
    render();
    queue = data.submitQueue || [];
    renderQueue();
  }
}

// ============ 設定 ============

function toggleSettings() {
  document.getElementById('settings-panel').classList.toggle('hidden');
}

async function saveSettings() {
  const endpoint = document.getElementById('gas-endpoint').value.trim();
  const secret = document.getElementById('gas-secret').value.trim();
  await store.set({ gasEndpoint: endpoint, gasSecret: secret });
  toggleSettings();
  setStatus('設定已儲存', 'success');
}

// ============ 送出 / 清除 ============

function itemPayload(it) {
  return {
    groupName: it.groupName,
    site: it.site,
    bookName: it.bookName.trim(),
    coverUrl: it.coverUrl.trim(),
    productUrl: it.productUrl.trim(),
    jpyPrice: it.jpyPrice,
    groupPrice: it.groupPrice,
    quantity: it.quantity,
    note: it.note
  };
}

// 開團模式：本子資訊寫 1 行（那本書），登記表每位喊單的人各寫 1 行
function buildGroupPayload() {
  const items = draft.items.filter(it => it.bookName || it.productUrl);
  if (!items.length) return { error: '還沒有那本書：到噗首按「匯入」，或在商品卡手動填' };
  if (items.length > 1) return { error: `開團模式只能有一本書，現在有 ${items.length} 張商品卡，把多的刪掉` };
  if (!items[0].bookName.trim()) return { error: '商品卡還沒有書名（登記表要用書名對到本子資訊）' };
  const blankAcc = draft.buyers.findIndex(b => !b.account.trim() && (b.orderDate || b.note));
  if (blankAcc >= 0) return { error: `喊單名單第 ${blankAcc + 1} 位還沒填帳號` };
  const buyers = draft.buyers.filter(b => b.account.trim());
  if (!buyers.length) return { error: '喊單名單還沒有人：到留言旁邊按「匯入」加進來' };
  const badQty = buyers.findIndex(b => !(toInt(b.quantity) > 0));
  if (badQty >= 0) return { error: `${buyers[badQty].account} 的數量不對` };

  const total = buyers.reduce((s, b) => s + toInt(b.quantity), 0);
  return {
    label: `開團：${items[0].bookName.trim().slice(0, 20)}（${buyers.length} 人 ${total} 本）`,
    payload: {
      mode: 'group',
      account: '',
      plurkUrl: draft.plurkUrl.trim(),
      orderDate: '',
      shipping: [],
      items: [itemPayload(items[0])],
      registrations: buyers.map(b => ({
        account: b.account.trim(),
        quantity: b.quantity,
        orderDate: b.orderDate.trim(),
        note: b.note
      }))
    }
  };
}

async function submit() {
  if (mode === 'group') {
    const g = buildGroupPayload();
    if (g.error) return setStatus(g.error, 'error');
    return enqueue(g.payload, g.label);
  }

  const items = draft.items.filter(it => it.bookName || it.productUrl);
  if (!draft.account.trim()) return setStatus('還沒填喊單帳號', 'error');
  if (!items.length) return setStatus('至少要有一張填了書名或購買連結的商品卡', 'error');

  // 運費：有填含運報價的店才寫
  const shipping = [];
  for (const g of shippingGroups()) {
    if (g.fee === null) continue;
    if (g.missing.length) return setStatus(`${g.shop}：商品 ${g.missing.join('、')} 還沒有開團價，算不出運費`, 'error');
    if (g.fee < 0) return setStatus(`${g.shop}：含運報價 ${g.quote} 比開團價合計 ${g.sum} 還少`, 'error');
    if (g.fee === 0) continue;
    shipping.push({ bookName: shippingRowName(g.shop), groupName: '已下單', quantity: 1, price: g.fee });
  }

  const payload = {
    shipping,
    account: draft.account.trim(),
    plurkUrl: draft.plurkUrl.trim(),
    orderDate: draft.orderDate.trim(),
    items: items.map(itemPayload)
  };

  const label = `${payload.account}（${items.length} 本${shipping.length ? `＋${shipping.length} 筆運費` : ''}）`;
  return enqueue(payload, label);
}

// 排進背景佇列就清空，可以直接做下一筆（實際寫入在背景一筆一筆送）
async function enqueue(payload, label) {
  const btn = document.getElementById('btn-submit');
  btn.disabled = true;
  let ok = false;
  try {
    const r = await chrome.runtime.sendMessage({
      type: 'ENQUEUE_SUBMIT',
      data: { payload, label, draft: { ...draft, by: undefined, mode } }
    });
    ok = !!r?.ok;
  } catch (e) {
    setStatus(`排進送出佇列失敗：${e.message}`, 'error');
  }
  btn.disabled = false;
  if (!ok) return;

  await resetAll();
  setStatus(`已排進背景送出：${label}`, 'success');
}

// ============ 送出佇列 ============
// 送出中 / 失敗的那幾筆顯示在底部；成功的就消失，狀態列顯示「✓ 已寫進試算表」

let queue = [];

function renderQueue() {
  const panel = document.getElementById('queue-panel');
  const list = document.getElementById('queue-list');
  panel.classList.toggle('hidden', !queue.length);
  list.innerHTML = '';
  queue.forEach(job => {
    const row = document.createElement('div');
    row.className = `queue-row ${job.status}`;
    const text = document.createElement('div');
    text.className = 'queue-text';
    const icon = job.status === 'failed' ? '⚠ 送出失敗' : job.status === 'sending' ? '⏳ 送出中' : '🕒 排隊中';
    text.textContent = `${icon}：${job.label}`;
    row.appendChild(text);

    if (job.status === 'failed') {
      const err = document.createElement('div');
      err.className = 'queue-error';
      err.textContent = job.error || '不明錯誤';
      row.appendChild(err);

      const btns = document.createElement('div');
      btns.className = 'queue-buttons';
      const mk = (label, title, fn) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.title = title;
        b.addEventListener('click', fn);
        btns.appendChild(b);
      };
      mk('重送', '原封不動再送一次', () => chrome.runtime.sendMessage({ type: 'QUEUE_RETRY', data: { id: job.id } }));
      mk('拿回來編輯', '放回小視窗修改後再送', () => takeBackJob(job));
      mk('刪除', '不送了', () => {
        if (confirm(`刪掉「${job.label}」這筆？（不會寫進試算表）`)) {
          chrome.runtime.sendMessage({ type: 'QUEUE_REMOVE', data: { id: job.id } });
        }
      });
      row.appendChild(btns);
    }
    list.appendChild(row);
  });
}

// 失敗的那筆放回小視窗。小視窗正在填別的 → 先問，不會默默蓋掉
async function takeBackJob(job) {
  const busy = draft.account || draft.items.some(hasContent) || draft.buyers.length;
  if (busy && !confirm(`小視窗現在有填到一半的內容（${draft.account || (draft.buyers.length ? `喊單名單 ${draft.buyers.length} 人` : '未填帳號')}）。\n要換成「${job.label}」嗎？目前的內容會被清掉。\n\n（想保留的話，先把目前這筆送出，再回來按「拿回來編輯」）`)) return;
  // 拿回來的是開團模式送的 → 切回開團模式（反過來也一樣）
  const jobMode = job.draft?.mode === 'group' ? 'group' : 'normal';
  if (jobMode !== mode) setMode(jobMode, true);
  draft = normalizeDraft(job.draft || {});
  activeIndex = 0;
  lastFocusKey = null;
  render();
  saveDraft();
  chrome.runtime.sendMessage({ type: 'QUEUE_REMOVE', data: { id: job.id } });
  setStatus(`已拿回來：${job.label}，改好再按送出`);
}

// 清空所有商品卡（帳號、噗網址、日期保留），「抓到的商品」也一起清
async function clearAllItems() {
  if ((draft.items.some(hasContent) || products.length) &&
    !confirm('清空所有商品卡和「抓到的商品」？\n（喊單帳號、噗網址、下單日期會保留）')) return;
  draft.items = [blankItem()];
  draft.shipping = {};
  activeIndex = 0;
  lastFocusKey = null;
  renderItems();
  saveDraft();
  await clearScraped();
  await store.remove('fetchResults');
}

function hasContent(item) {
  const blank = blankItem();
  return Object.keys(blank).some(k => !INTERNAL_FIELDS.includes(k) && (item[k] || '') !== blank[k]);
}

async function clearDraft() {
  if (!confirm('全部清除？\n（喊單帳號、噗網址、下單日期、所有商品卡、抓到的商品都會清掉）')) return;
  await resetAll();
  setStatus('');
}

async function resetAll() {
  clearTimeout(saveTimer);
  draft = blankDraft();
  products = [];
  activeIndex = 0;
  lastFocusKey = null;
  await store.remove(['draft', 'currentProducts', 'fetchResults']);
  render();
}

function setStatus(text, cls = '') {
  const el = document.getElementById('submit-status');
  el.textContent = text;
  el.className = cls;
}

// ============ 工具 ============

function identifySite(url) {
  if (!url) return '';
  if (/\/\/ecs?\.toranoana\.jp\//.test(url)) return '虎'; // ec = 一般向、ecs = 女性向
  if (url.includes('booth.pm')) return 'B';
  if (url.includes('suruga-ya.jp')) return '駿';
  if (url.includes('mandarake.co.jp')) return 'M';
  if (url.includes('melonbooks.co.jp')) return '蜜瓜';
  return '';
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

function shortUrl(url) {
  try {
    const u = new URL(url);
    const s = u.host.replace(/^www\./, '') + u.pathname + u.search;
    return s.length > 32 ? s.slice(0, 32) + '…' : s;
  } catch (e) {
    return url.length > 32 ? url.slice(0, 32) + '…' : url;
  }
}

function memoryStore() {
  const mem = {};
  return {
    async get(keys) {
      const out = {};
      [].concat(keys).forEach(k => { if (k in mem) out[k] = mem[k]; });
      return out;
    },
    async set(obj) { Object.assign(mem, obj); },
    async remove(k) { [].concat(k).forEach(x => delete mem[x]); }
  };
}
