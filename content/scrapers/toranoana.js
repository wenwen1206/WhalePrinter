// 虎穴 ec.toranoana.jp（一般向）/ ecs.toranoana.jp（女性向）
// ✓ 2026/12/03 用 ecs.toranoana.jp/joshi/ec/item/040031343157/ 的實際 HTML 確認過：
//   書名  <h1 class="product-detail-desc-title"><span>書名</span></h1>（og:title 也是乾淨的書名）
//   價格  <li class="pricearea__price pricearea__price--normal" data-price="880円" data-commodity-code="商品編號">
//   封面  <img src="https://ecdnimg.toranoana.jp/ec/img/04/0031/34/31/商品編號-1p.jpg">
//         ⚠ R18（joshi_r 等）的 og:image 是虎穴的通用擋圖 ogp.jpg，不能用
//         網址規則：商品編號 040031343157 → 04/0031/34/31/040031343157-1p.jpg

// 040031343157 → https://ecdnimg.toranoana.jp/ec/img/04/0031/34/31/040031343157-1p.jpg
function coverFromCode(code) {
  const m = String(code).match(/^(\d{2})(\d{4})(\d{2})(\d{2})(\d*)$/);
  if (!m) return '';
  return `https://ecdnimg.toranoana.jp/ec/img/${m[1]}/${m[2]}/${m[3]}/${m[4]}/${code}-1p.jpg`;
}

WhaleScrape.register({
  code: '虎',
  match: (url) => /\/\/ecs?\.toranoana\.jp\//.test(url),
  scrape(doc, url) {
    const code = (url.match(/\/item\/(\d+)/) || [])[1] || '';
    const W = WhaleScrape;

    const name =
      W.text(doc, ['h1.product-detail-desc-title', '.product-detail-desc-title']) ||
      W.meta(doc, 'og:title');

    // 價格：優先找這個商品編號的那一格（頁面下方可能有其他推薦商品的價格）
    let price = 0;
    const priceEls = [
      ...(code ? doc.querySelectorAll(`.pricearea__price--normal[data-commodity-code="${code}"]`) : []),
      ...doc.querySelectorAll('.pricearea__price--normal'),
      ...doc.querySelectorAll('.pricearea__price[data-price]')
    ];
    for (const el of priceEls) {
      price = W.parsePrice(el.getAttribute('data-price') || el.textContent);
      if (price) break;
    }

    // 封面：頁面上「商品編號-1p」的圖 → 用商品編號組網址 → og:image（要有商品編號才算數）
    let coverUrl = '';
    if (code) {
      coverUrl =
        W.image(doc, [`img[src*="${code}-1p"]`, `img[data-src*="${code}-1p"]`], url) ||
        coverFromCode(code);
    }
    if (!coverUrl) {
      const og = W.absUrl(W.meta(doc, 'og:image'), url);
      if (og && !/\/ogp\.jpg/.test(og)) coverUrl = og;
    }

    return { name, price, coverUrl };
  }
});
