// WhalePrinter — Plurk MAIN World Script
// run_at: document_start — 在噗浪的JS之前覆寫fetch

(function () {
  // === 1. 馬上覆寫 fetch（不用等DOM）===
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

  // === 2. 讀主噗資料（要等頁面載入完，plurk變數才會存在）===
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

  window.addEventListener('load', readPlurkData);
})();
