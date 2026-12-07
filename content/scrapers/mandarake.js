// まんだらけ order.mandarake.co.jp
// ✓ 在商品頁上實測可以抓到（2026/12/03）
// 分店名（札幌店、うめだ店…）加在書名最後面：「書名 [札幌店]」，運費會照分店分開算
//   分店名在 .content_head .shop（標題下面）和「発送店舗」那格 p.__shop
//   頁面下面「○○店以外のお店でも出品しています」也有 .shop，所以要限定在 .content_head 裡

WhaleScrape.register({
  code: 'M',
  match: (url) => url.includes('mandarake.co.jp'),
  scrape(doc, url) {
    const W = WhaleScrape;
    let name = W.text(doc, ['.content_head h1', '.product_name', 'h1']);
    const shop = W.text(doc, ['.content_head .shop', 'p.__shop']);
    if (name && shop && !name.endsWith(`[${shop}]`)) name = `${name} [${shop}]`;
    return {
      name,
      price: W.price(doc, ['.price .soldprice', '.price .pricetxt', '.price']),
      coverUrl: W.image(doc, ['.xzoom', '.product_img img', '#elevate_zoom'], url)
    };
  }
});
