// WhalePrinter — offscreen 解析器
// service worker 裡沒有 DOMParser，所以 HTML 交給這個看不見的頁面解析

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;

  if (msg.type === 'PARSE_PRODUCT') {
    sendResponse(parseProduct(msg.html, msg.url));
  }

  if (msg.type === 'FIND_PRODUCT_LINK') {
    sendResponse({ url: findProductLink(msg.html, msg.url) });
  }
});

function parseProduct(html, url) {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    // 讓相對網址（圖片等）以商品頁為基準
    const base = doc.createElement('base');
    base.href = url;
    doc.head.prepend(base);

    if (WhaleScrape.isChallengePage(doc)) {
      return { ok: false, error: '被網站的人機驗證（Cloudflare）擋住，背景抓不到', challenge: true };
    }
    const data = WhaleScrape.run(doc, url);
    if (!data) return { ok: false, error: '不支援的網站' };
    if (looksLikeAgeGate(doc, data)) {
      return { ok: false, error: '被年齡確認頁擋住（先在瀏覽器開一次該網站並按「18歲以上」再重抓）' };
    }
    if (!data.name && !data.price) return { ok: false, error: '頁面裡找不到書名和價格' };
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: '解析失敗：' + e.message };
  }
}

// 年齡確認頁通常沒有價格，標題/內文有「年齢認証」「18歳以上」之類的字
function looksLikeAgeGate(doc, data) {
  if (data.price) return false;
  const text = (doc.title + ' ' + (doc.body?.textContent || '').slice(0, 3000));
  return /年齢認証|年齢確認|18歳以上|18歳未満|adult.?check|age.?verification/i.test(text);
}

// share.google 之類的轉址頁：從 HTML 裡找第一個支援網站的連結
function findProductLink(html, url) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const candidates = [];
  doc.querySelectorAll('a[href], link[href], meta[content]').forEach(el => {
    const v = el.getAttribute('href') || el.getAttribute('content') || '';
    candidates.push(v);
  });
  // meta refresh: "0;url=https://..."
  candidates.push(...(html.match(/https?:\/\/[^\s"'<>\\]+/g) || []));

  for (let c of candidates) {
    const m = c.match(/https?:\/\/[^\s"'<>\\]+/);
    if (!m) continue;
    c = m[0].replace(/&amp;/g, '&');
    if (WhaleScrape.findSite(c)) return c;
  }
  return '';
}
