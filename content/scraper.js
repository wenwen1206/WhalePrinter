// WhalePrinter — 商品頁 content script
// 在商品頁上用 scrapers/ 裡對應網站的規則抓資料，送給 background
// （規則本身在 content/scrapers/*.js，背景抓取也共用同一份）

(function () {
  // 人機驗證頁（Cloudflare）不抓；過完驗證後網站會重新載入真正的商品頁，到時再抓
  if (WhaleScrape.isChallengePage(document)) return;
  const data = WhaleScrape.run(document, location.href);
  if (!data) return;
  if (!data.name && !data.price) return; // 不是商品頁（搜尋頁、首頁等）

  chrome.runtime.sendMessage({ type: 'PRODUCT_DATA', data });

  // 在頁面上顯示一個小提示表示已抓取
  const badge = document.createElement('div');
  badge.textContent = `🐋 已抓取：${data.name || '(名稱未取得)'}${data.price ? ' ¥' + data.price.toLocaleString() : ''}`;
  badge.style.cssText = `
    position: fixed; bottom: 20px; right: 20px; z-index: 2147483647;
    background: #1a73e8; color: white; padding: 8px 16px; max-width: 360px;
    border-radius: 8px; font-size: 14px; box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    transition: opacity 0.3s; pointer-events: none;
  `;
  document.body.appendChild(badge);
  setTimeout(() => { badge.style.opacity = '0'; }, 3000);
  setTimeout(() => { badge.remove(); }, 3500);
})();
