// WhalePrinter — 商品頁 Scraper
// 在虎穴/Booth/駿河屋/まんだらけ/蜜瓜的商品頁面上執行

(function () {
  // 各平台的selector配置（需要根據實際頁面結構調整）
  const SITE_CONFIGS = {
    '虎': {
      match: (url) => url.includes('ec.toranoana.jp'),
      selectors: {
        name: '.product-detail-desc h1, .product-detail-name, h1',
        price: '.product-detail-price .price, .selling-price',
        image: '.product-detail-image img, .product-image img'
      }
    },
    'B': {
      match: (url) => url.includes('booth.pm'),
      selectors: {
        name: '[data-product-name], .u-tpg-title1, h1',
        price: '.u-text-primary .u-tpg-body2, .price, .u-text-primary',
        image: '.js-market-item-thumbnail img, .slick-slide img, .market-item-detail-item-image img'
      }
    },
    '駿': {
      match: (url) => url.includes('suruga-ya.jp'),
      selectors: {
        name: '.item_name h2, .item-detail h2, h2',
        price: '.price .text-red, .price_teika, .price',
        image: '.item_photo img, .item-image img'
      }
    },
    'M': {
      match: (url) => url.includes('mandarake.co.jp'),
      selectors: {
        name: '.content_head h1, .product_name, h1',
        price: '.price .soldprice, .price .pricetxt, .price',
        image: '.xzoom, .product_img img, #elevate_zoom'
      }
    },
    '蜜瓜': {
      match: (url) => url.includes('melonbooks.co.jp'),
      selectors: {
        name: '.page-header h1, #title, h1',
        price: '.yen, .price .yen, .item-price',
        image: '.item-img img, .item-detail-image img'
      }
    }
  };

  function detectSite() {
    const url = window.location.href;
    for (const [code, config] of Object.entries(SITE_CONFIGS)) {
      if (config.match(url)) return { code, config };
    }
    return null;
  }

  function scrape(config) {
    const { selectors } = config;
    const result = { url: window.location.href };

    // 商品名
    const nameEl = document.querySelector(selectors.name);
    result.name = nameEl?.textContent?.trim() || '';

    // 價格（抓數字部分）
    const priceEl = document.querySelector(selectors.price);
    if (priceEl) {
      const priceText = priceEl.textContent.trim();
      const priceMatch = priceText.replace(/[,，]/g, '').match(/(\d+)/);
      result.price = priceMatch ? parseInt(priceMatch[1]) : 0;
      result.priceRaw = priceText;
    }

    // 封面圖
    const imgEl = document.querySelector(selectors.image);
    result.coverUrl = imgEl?.src || imgEl?.getAttribute('data-src') || '';

    return result;
  }

  // === 啟動 ===
  const site = detectSite();
  if (!site) return;

  const data = scrape(site.config);
  data.siteCode = site.code;

  chrome.runtime.sendMessage({
    type: 'PRODUCT_DATA',
    data
  });

  // 在頁面上顯示一個小提示表示已抓取
  const badge = document.createElement('div');
  badge.textContent = `🐋 已抓取：${data.name || '(名稱未取得)'}`;
  badge.style.cssText = `
    position: fixed; bottom: 20px; right: 20px; z-index: 99999;
    background: #1a73e8; color: white; padding: 8px 16px;
    border-radius: 8px; font-size: 14px; box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    transition: opacity 0.3s; cursor: pointer;
  `;
  document.body.appendChild(badge);
  setTimeout(() => { badge.style.opacity = '0'; }, 3000);
  setTimeout(() => { badge.remove(); }, 3500);
})();
