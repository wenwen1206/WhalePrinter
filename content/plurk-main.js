// WhalePrinter — Plurk MAIN World Script
// 在噗浪頁面的JS context裡執行，可以直接讀 window.plurk

(function () {
  // === 1. 讀主噗資料 ===
  function readPlurkData() {
    if (typeof plurk === 'undefined') return;
    window.postMessage({
      type: '__WHALE_PLURK_DATA__',
      data: {
        id: plurk.plurk_id || plurk.id,
        userId: plurk.user_id,
        contentRaw: plurk.content_raw,
        posted: plurk.posted instanceof Date ? plurk.posted.toISOString() : String(plurk.posted),
        responseCount: plurk.response_count,
        limitedTo: plurk.limited_to
      }
    }, '*');
  }

  // === 2. 攔截留言API ===
  const _fetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await _fetch.apply(this, args);
    const url = (typeof args[0] === 'string') ? args[0] : args[0]?.url || '';
    if (url.includes('/v2/plurk/') && url.includes('/responses')) {
      try {
        const clone = response.clone();
        const data = await clone.json();
        window.postMessage({
          type: '__WHALE_RESPONSES__',
          data: data
        }, '*');
      } catch (e) { }
    }
    return response;
  };

  // 頁面載入完成後讀取
  if (document.readyState === 'complete') {
    readPlurkData();
  } else {
    window.addEventListener('load', readPlurkData);
  }
})();
