// 蜜瓜 Melonbooks www.melonbooks.co.jp（含 /fromagee/ 女性向）
// ✓ 2026/12/04 用 fromagee/detail/detail.php?product_id=3938696 的實際 HTML 確認過：
//   書名  <div class="item-header"><h1 class="page-header">書名</h1>
//   價格  <div class="item-meta3"><p class="price"><span class="price--value">2,042&nbsp;</span>
//         ⚠ 頁面下方推薦商品也有 .item-price（¥785 之類），不能用
//   封面  <div class="item-img"> 裡第一張 img（og:image 是 300px 縮圖）

WhaleScrape.register({
  code: '蜜瓜',
  match: (url) => url.includes('melonbooks.co.jp'),
  scrape(doc, url) {
    const W = WhaleScrape;
    return {
      name: W.text(doc, ['.item-header h1.page-header', '.item-header h1']),
      price: W.price(doc, [
        '.item-page .item-meta3 .price .price--value',
        '.item-meta3 .price--value'
      ]),
      coverUrl: W.image(doc, ['.item-img .slider img', '.item-img img'], url)
    };
  }
});
