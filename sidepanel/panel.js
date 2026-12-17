// WhalePrinter — Side Panel

document.addEventListener('DOMContentLoaded', init);

let lastFocusedInput = null;

async function init() {
  // 設定面板
  document.getElementById('btn-settings').addEventListener('click', toggleSettings);
  document.getElementById('btn-save-settings').addEventListener('click', saveSettings);
  document.getElementById('btn-submit').addEventListener('click', submitData);
  document.getElementById('btn-clear').addEventListener('click', clearData);

  // 追蹤最後focus的輸入框（用於chip點擊帶入）
  document.querySelectorAll('input, select').forEach(el => {
    el.addEventListener('focus', () => { lastFocusedInput = el; });
  });

  // 載入已儲存的設定
  const config = await chrome.storage.local.get(['gasEndpoint', 'gasSecret']);
  if (config.gasSecret) document.getElementById('gas-secret').value = config.gasSecret;
  if (config.gasEndpoint) {
    document.getElementById('gas-endpoint').value = config.gasEndpoint;
  }

  // 載入已抓取的資料
  loadStoredData();

  // 監聽storage變化（即時更新）
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.currentPlurkData || changes.currentProducts) {
      loadStoredData();
    }
  });
}

// === 設定 ===

function toggleSettings() {
  document.getElementById('settings-panel').classList.toggle('hidden');
}

async function saveSettings() {
  const endpoint = document.getElementById('gas-endpoint').value.trim();
  const secret = document.getElementById('gas-secret').value.trim();
  await chrome.storage.local.set({ gasEndpoint: endpoint, gasSecret: secret });
  toggleSettings();
}

// === 載入資料 ===

async function loadStoredData() {
  const data = await chrome.storage.local.get(['currentPlurkData', 'currentProducts']);

  if (data.currentPlurkData) {
    renderPlurkData(data.currentPlurkData);
  }

  if (data.currentProducts?.length) {
    renderProducts(data.currentProducts);
  }
}

// === 噗浪資料渲染 ===

function renderPlurkData(data) {
  const { plurk, responses, users } = data;

  // 噗網址：主噗資料還沒到時，也可以先用留言那邊帶來的
  if (data.pageUrl) {
    document.getElementById('field-plurk-url').value = data.pageUrl;
  }

  if (plurk) {
    document.getElementById('plurk-status').classList.add('hidden');
    const mainEl = document.getElementById('plurk-main');
    mainEl.classList.remove('hidden');

    // 發噗者帳號：先用 DOM 抓到的，抓不到再從留言 API 的 users 找
    const ownerNick = plurk.ownerNickName ||
      findNick(users, plurk.ownerId) || findNick(users, plurk.userId) || '';
    document.getElementById('plurk-user').textContent = ownerNick || `(id ${plurk.userId})`;
    document.getElementById('plurk-time').textContent = formatTime(plurk.posted);

    // 點主噗 → 帶入發噗者帳號 + 發噗時間（私噗委託用）
    mainEl.onclick = (e) => {
      if (e.target.closest('.chip')) return;
      selectCard(mainEl);
      document.getElementById('field-account').value = ownerNick;
      document.getElementById('field-order-date').value = formatDateTime(plurk.posted);
    };

    // 渲染網址chips
    const urlContainer = document.getElementById('plurk-urls');
    urlContainer.innerHTML = '';
    if (plurk.parsed?.urls?.length) {
      plurk.parsed.urls.forEach(u => {
        const chip = createChip(
          `${u.site || '連結'} ${truncate(u.url, 30)}`,
          'chip-url',
          () => fillProductUrl(u.url, u.site)
        );
        urlContainer.appendChild(chip);
      });
    }

    // 渲染數字chips
    const numContainer = document.getElementById('plurk-numbers');
    numContainer.innerHTML = '';
    if (plurk.parsed?.numbers?.length) {
      plurk.parsed.numbers.forEach(n => {
        const chip = createChip(
          `${n.value}${n.unit}`,
          'chip-number',
          () => fillNumber(n.value)
        );
        numContainer.appendChild(chip);
      });
    }
  }

  // 渲染留言
  if (responses?.length) {
    renderResponses(responses);
  }
}

function renderResponses(responses) {
  const container = document.getElementById('responses-list');
  container.innerHTML = '';

  responses.forEach(r => {
    const card = document.createElement('div');
    card.className = 'response-card';

    const meta = document.createElement('div');
    meta.className = 'meta';
    const who = document.createElement('span');
    who.textContent = r.nickName
      ? (r.displayName && r.displayName !== r.nickName ? `${r.displayName} (@${r.nickName})` : `@${r.nickName}`)
      : `(id ${r.userId})`;
    const when = document.createElement('span');
    when.textContent = formatTime(r.posted);
    meta.append(who, when);

    const content = document.createElement('div');
    content.className = 'content';
    content.textContent = r.contentRaw;

    card.appendChild(meta);
    card.appendChild(content);

    // 留言裡的chips
    if (r.parsed) {
      if (r.parsed.urls.length) {
        const urlChips = document.createElement('div');
        urlChips.className = 'chip-container';
        r.parsed.urls.forEach(u => {
          urlChips.appendChild(createChip(
            `${u.site || '連結'}`,
            'chip-url',
            () => fillProductUrl(u.url, u.site)
          ));
        });
        card.appendChild(urlChips);
      }
      if (r.parsed.numbers.length) {
        const numChips = document.createElement('div');
        numChips.className = 'chip-container';
        r.parsed.numbers.forEach(n => {
          numChips.appendChild(createChip(
            `${n.value}${n.unit}`,
            'chip-number',
            () => fillNumber(n.value)
          ));
        });
        card.appendChild(numChips);
      }
    }

    // 點擊留言 → 帶入喊單帳號（nick_name）+ 下單日期（該則留言時間）
    card.addEventListener('click', (e) => {
      if (e.target.closest('.chip')) return; // chip有自己的handler
      selectCard(card);
      document.getElementById('field-account').value = r.nickName || '';
      document.getElementById('field-order-date').value = formatDateTime(r.posted);
    });

    container.appendChild(card);
  });
}

// === 商品資料渲染 ===

function renderProducts(products) {
  const container = document.getElementById('products-list');
  container.innerHTML = '';

  products.forEach(p => {
    const card = document.createElement('div');
    card.className = 'product-card';

    if (p.coverUrl) {
      const img = document.createElement('img');
      img.src = p.coverUrl;
      img.alt = p.name || '';
      card.appendChild(img);
    }

    const info = document.createElement('div');
    info.className = 'info';

    const siteChip = `<span class="chip chip-site">${p.siteCode}</span>`;
    info.innerHTML = `
      ${siteChip}
      <div class="name">${p.name || '(名稱未取得)'}</div>
      <div class="price">${p.price ? '¥' + p.price.toLocaleString() : ''}</div>
    `;

    card.appendChild(info);

    // 點擊商品卡 → 帶入表單
    card.addEventListener('click', () => {
      document.getElementById('field-site').value = p.siteCode || '';
      document.getElementById('field-cover-url').value = p.coverUrl || '';
      document.getElementById('field-book-name').value = p.name || '';
      document.getElementById('field-reg-book-name').value = p.name || '';
      document.getElementById('field-product-url').value = p.url || '';
      document.getElementById('field-jpy-price').value = p.price || '';
    });

    container.appendChild(card);
  });
}

// === 填入功能 ===

function fillProductUrl(url, siteCode) {
  document.getElementById('field-product-url').value = url;
  if (siteCode) {
    document.getElementById('field-site').value = siteCode;
  }
}

function fillNumber(value) {
  if (lastFocusedInput && (lastFocusedInput.type === 'number' || lastFocusedInput.type === 'text')) {
    lastFocusedInput.value = value;
    lastFocusedInput.focus();
  }
}

// === 送出 ===

async function submitData() {
  const payload = {
    bookInfo: {
      site: document.getElementById('field-site').value,
      coverUrl: document.getElementById('field-cover-url').value,
      bookName: document.getElementById('field-book-name').value,
      plurkUrl: document.getElementById('field-plurk-url').value,
      productUrl: document.getElementById('field-product-url').value,
      jpyPrice: document.getElementById('field-jpy-price').value,
      groupPrice: document.getElementById('field-group-price').value
    },
    register: {
      account: document.getElementById('field-account').value,
      bookName: document.getElementById('field-reg-book-name').value,
      groupName: document.getElementById('field-group-name').value,
      quantity: document.getElementById('field-quantity').value,
      note: document.getElementById('field-note').value,
      orderDate: document.getElementById('field-order-date').value
    }
  };

  const statusEl = document.getElementById('submit-status');
  statusEl.textContent = '送出中...';
  statusEl.className = '';

  const result = await chrome.runtime.sendMessage({
    type: 'SUBMIT_TO_SHEET',
    data: payload
  });

  if (result.success) {
    statusEl.textContent = '送出成功！';
    statusEl.className = 'success';
  } else {
    statusEl.textContent = `失敗：${result.error}`;
    statusEl.className = 'error';
  }
}

// === 清除 ===

async function clearData() {
  await chrome.storage.local.remove(['currentPlurkData', 'currentProducts']);
  document.querySelectorAll('.form-grid input').forEach(el => {
    if (!el.readOnly) el.value = '';
  });
  document.getElementById('field-quantity').value = '1';
  document.getElementById('field-group-name').value = '已下單';
  document.getElementById('plurk-main').classList.add('hidden');
  document.getElementById('plurk-status').classList.remove('hidden');
  document.getElementById('plurk-status').textContent = '等待開啟噗浪頁面...';
  document.getElementById('products-list').innerHTML = '<div class="status">尚未抓取商品</div>';
  document.getElementById('responses-list').innerHTML = '';
  document.getElementById('submit-status').textContent = '';
}

// === 工具 ===

function createChip(text, className, onClick) {
  const chip = document.createElement('span');
  chip.className = `chip ${className}`;
  chip.textContent = text;
  chip.addEventListener('click', onClick);
  return chip;
}

function selectCard(card) {
  document.querySelectorAll('.response-card').forEach(c => c.classList.remove('selected'));
  card.classList.add('selected');
}

function findNick(users, id) {
  if (!users || id == null) return '';
  const u = users.find(u => String(u.id) === String(id));
  return u ? u.nick_name : '';
}

// 給試算表用的完整日期：2026/12/02 23:25（使用者電腦的時區）
function formatDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

function truncate(str, len) {
  return str.length > len ? str.substring(0, len) + '...' : str;
}
