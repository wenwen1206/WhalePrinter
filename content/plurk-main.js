// WhalePrinter — Plurk MAIN World Script
// run_at: document_start — 在噗浪的JS之前覆寫fetch / XHR

(function () {
  function isResponsesUrl(url) {
    return typeof url === 'string' && url.includes('/v2/plurk/') && url.includes('/responses');
  }

  function postResponses(data) {
    if (!data || !data.responses) return;
    window.postMessage({ type: '__WHALE_RESPONSES__', data }, '*');
  }

  // === 1. 馬上覆寫 fetch（不用等DOM）===
  const _fetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await _fetch.apply(this, args);
    try {
      const input = args[0];
      const url = typeof input === 'string' ? input : (input?.url || String(input || ''));
      if (isResponsesUrl(url)) {
        response.clone().json().then(postResponses).catch(() => { });
      }
    } catch (e) { }
    return response;
  };

  // === 1b. 保險：也攔 XMLHttpRequest（萬一噗浪某些地方用 XHR 載留言）===
  const _open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__whaleUrl = String(url || '');
    return _open.call(this, method, url, ...rest);
  };
  const _send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    if (isResponsesUrl(this.__whaleUrl)) {
      this.addEventListener('load', () => {
        try {
          const data = this.responseType === 'json'
            ? this.response
            : JSON.parse(this.responseText);
          postResponses(data);
        } catch (e) { }
      });
    }
    return _send.apply(this, args);
  };

  // === 2. 讀主噗資料（要等頁面載入完，plurk變數才會存在）===
  function readPlurkData() {
    if (typeof plurk === 'undefined' || !plurk) return false;
    let posted = '';
    if (plurk.posted instanceof Date) posted = plurk.posted.toISOString();
    else if (plurk.posted) posted = new Date(plurk.posted).toISOString();

    window.postMessage({
      type: '__WHALE_PLURK_DATA__',
      data: {
        id: plurk.plurk_id || plurk.id,
        userId: plurk.user_id,
        ownerId: plurk.owner_id,
        contentRaw: plurk.content_raw,
        posted,
        responseCount: plurk.response_count,
        limitedTo: plurk.limited_to
      }
    }, '*');
    return true;
  }

  // load 後讀；讀不到就每 500ms 再試一次，最多 10 次
  window.addEventListener('load', () => {
    let tries = 0;
    (function attempt() {
      if (readPlurkData()) return;
      if (++tries < 10) setTimeout(attempt, 500);
    })();
  });
})();
