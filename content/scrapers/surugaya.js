// 駿河屋 www.suruga-ya.jp
// ✓ 2026/12/04 使用者實測：在商品頁上（過完人機驗證後）書名、價格、封面都抓得到
// ⚠ 網站有 Cloudflare 人機驗證，背景抓會被擋（background.js 會回報清楚的錯誤）

WhaleScrape.register({
  code: '駿',
  match: (url) => url.includes('suruga-ya.jp'),
  scrape(doc, url) {
    return {
      name: WhaleScrape.text(doc, ['#item_title', '.item_name h2', '.item-detail h2', 'h1', 'h2']),
      price: WhaleScrape.price(doc, ['.price .text-red', '.price-buy', '.price_teika', '.price']),
      coverUrl: WhaleScrape.image(doc, ['.item_photo img', '.item-image img', '#imagecaption img'], url)
    };
  }
});
