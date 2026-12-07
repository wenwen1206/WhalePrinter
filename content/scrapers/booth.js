// Booth *.booth.pm
// ✓ 2026/12/03 實測：價格、封面、R18 都抓得到
//   書名  用 og:title「書名 - サークル名 - BOOTH」整理成「書名 [サークル名]」（跟虎穴的寫法一樣）
//         （頁面上的標題元素會把「COMIC CITY 東京 153」之類的活動標籤一起包進去，不能直接用）
//   封面  og:image

// 「君への誓い - りりねさんち。 - BOOTH」→「君への誓い [りりねさんち。]」
function boothTitle(t) {
  if (!t) return '';
  const parts = t.split(' - ');
  if (parts.length >= 3 && /^BOOTH$/i.test(parts[parts.length - 1].trim())) {
    const title = parts.slice(0, -2).join(' - ').trim();
    const circle = parts[parts.length - 2].trim();
    return circle ? `${title} [${circle}]` : title;
  }
  return t.replace(/\s+-\s+BOOTH\s*$/i, '').trim();
}

WhaleScrape.register({
  code: 'B',
  match: (url) => /(^|\.|\/\/)booth\.pm\//.test(url),
  scrape(doc, url) {
    const W = WhaleScrape;
    return {
      name: boothTitle(W.meta(doc, 'og:title') || doc.title),
      price: W.price(doc, ['.variation-price', '.price', '.u-text-primary']),
      coverUrl: W.absUrl(W.meta(doc, 'og:image'), url) || W.image(doc, [
        '.market-item-detail-item-image img',
        '.js-market-item-thumbnail img',
        '.slick-slide img'
      ], url)
    };
  }
});
