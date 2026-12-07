// WhalePrinter — scraper 共用工具
// 這個檔案和 scrapers/ 底下各網站的檔案會被載入兩個地方：
//   1. 商品頁上的 content script（你點開商品頁時抓）
//   2. offscreen/offscreen.html（匯入時在背景抓）
// 所以各網站的 scrape(doc, url) 只能用傳進來的 doc，不能直接用 document / location。

(function () {
  const W = (self.WhaleScrape = self.WhaleScrape || {});
  W.sites = W.sites || [];

  // 各網站檔案用這個註冊自己
  W.register = function (site) {
    W.sites.push(site);
  };

  W.findSite = function (url) {
    return W.sites.find(s => s.match(url)) || null;
  };

  // ---- 小工具 ----

  // 依序試每個 selector，回傳第一個找到的元素
  W.first = function (doc, selectors) {
    for (const sel of [].concat(selectors)) {
      try {
        const el = doc.querySelector(sel);
        if (el) return el;
      } catch (e) { }
    }
    return null;
  };

  W.text = function (doc, selectors) {
    const el = W.first(doc, selectors);
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  };

  // "1,200円（税込）" → 1200
  W.parsePrice = function (text) {
    if (!text) return 0;
    const m = String(text).replace(/[,，\s]/g, '').match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  };

  W.price = function (doc, selectors) {
    for (const sel of [].concat(selectors)) {
      let els = [];
      try { els = doc.querySelectorAll(sel); } catch (e) { }
      for (const el of els) {
        const n = W.parsePrice(el.getAttribute('content') || el.textContent);
        if (n > 0) return n;
      }
    }
    return 0;
  };

  // 圖片網址：處理 lazy-load 的 data-src，並轉成完整網址
  W.image = function (doc, selectors, baseUrl) {
    const el = W.first(doc, selectors);
    if (!el) return '';
    const img = el.tagName === 'IMG' ? el : (el.querySelector('img') || el);
    const src = img.getAttribute('data-src') || img.getAttribute('data-original') ||
      img.getAttribute('src') || img.getAttribute('href') || img.getAttribute('content') || '';
    return W.absUrl(src, baseUrl);
  };

  W.absUrl = function (src, baseUrl) {
    if (!src || src.startsWith('data:')) return '';
    try { return new URL(src, baseUrl).href; } catch (e) { return src; }
  };

  W.meta = function (doc, names) {
    for (const n of [].concat(names)) {
      const el = doc.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`);
      const v = el?.getAttribute('content');
      if (v) return v.trim();
    }
    return '';
  };

  // ---- 主流程：跑對應網站的 scraper，抓不到的欄位用 og:title / og:image 補 ----
  W.run = function (doc, url) {
    const site = W.findSite(url);
    if (!site) return null;

    let data = {};
    try {
      data = site.scrape(doc, url) || {};
    } catch (e) {
      console.warn('[WhalePrinter] scraper 出錯', site.code, e);
    }

    const name = data.name || cleanTitle(W.meta(doc, ['og:title', 'twitter:title']) || doc.title || '');
    const price = data.price ||
      W.parsePrice(W.meta(doc, ['product:price:amount', 'og:price:amount', 'price']));
    const coverUrl = data.coverUrl ||
      W.absUrl(W.meta(doc, ['og:image', 'twitter:image']), url);

    return {
      url,
      siteCode: site.code,
      name,
      price,
      coverUrl
    };
  };

  // Cloudflare 人機驗證頁（「Just a moment...」「請稍候...」那種）
  W.isChallengePage = function (doc) {
    if (doc.querySelector('script[src*="/cdn-cgi/challenge-platform/"], #challenge-form, #challenge-running')) return true;
    return [...doc.querySelectorAll('script:not([src])')].some(s => s.textContent.includes('_cf_chl_opt'));
  };

  // 網站標題常常會帶「｜とらのあな」之類的尾巴，去掉
  // Booth 是「書名 - 社團名 - BOOTH」
  function cleanTitle(t) {
    return t
      .replace(/\s+-\s+.*?\s+-\s+BOOTH\s*$/i, '')
      .replace(/\s*[|｜]\s*[^|｜]*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
})();
