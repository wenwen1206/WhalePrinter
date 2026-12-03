// WhalePrinter — Plurk Content Script
// 在噗浪永久連結頁面（/p/xxx）上執行

(function () {
  const MY_USER_ID = 17062069; // wen120606

  // === 1. 從頁面JS變數讀取主噗資料 ===
  function injectPlurkReader() {
    const script = document.createElement('script');
    script.textContent = `
      (function() {
        if (typeof plurk === 'undefined') return;
        window.postMessage({
          type: '__WHALE_PLURK_DATA__',
          data: {
            id: plurk.plurk_id || plurk.id,
            userId: plurk.user_id,
            contentRaw: plurk.content_raw,
            posted: plurk.posted instanceof Date ? plurk.posted.toISOString() : plurk.posted,
            responseCount: plurk.response_count,
            limitedTo: plurk.limited_to
          }
        }, '*');
      })();
    `;
    document.documentElement.appendChild(script);
    script.remove();
  }

  // 接收inject script傳回的資料
  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    if (e.data?.type === '__WHALE_PLURK_DATA__') {
      const plurkData = e.data.data;
      // 解析content_raw：抓出帳號、網址、數字
      const parsed = parseContent(plurkData.contentRaw);
      chrome.runtime.sendMessage({
        type: 'PLURK_DATA',
        data: {
          ...plurkData,
          parsed,
          pageUrl: window.location.href
        }
      });
    }
  });

  // === 2. 攔截留言API回應 ===
  function interceptResponses() {
    const script = document.createElement('script');
    script.textContent = `
      (function() {
        const _fetch = window.fetch;
        window.fetch = async function(...args) {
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
            } catch(e) {}
          }
          return response;
        };
      })();
    `;
    document.documentElement.appendChild(script);
    script.remove();
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    if (e.data?.type === '__WHALE_RESPONSES__') {
      const data = e.data.data;
      if (!data.responses) return;

      // 過濾掉自己的留言，解析每則留言
      const parsed = data.responses
        .filter(r => r.user_id !== MY_USER_ID)
        .map(r => ({
          id: r.id,
          userId: r.user_id,
          contentRaw: r.content_raw,
          posted: r.posted,
          parsed: parseContent(r.content_raw),
          userName: findUserName(data.users, r.user_id)
        }));

      chrome.runtime.sendMessage({
        type: 'PLURK_RESPONSES',
        data: {
          responses: parsed,
          users: data.users
        }
      });
    }
  });

  // === 解析工具 ===

  function parseContent(text) {
    if (!text) return { urls: [], numbers: [] };

    // 抓所有網址
    const urlRegex = /https?:\/\/[^\s<>"')\]]+/g;
    const urls = (text.match(urlRegex) || []).map(url => ({
      url,
      site: identifySite(url)
    }));

    // 抓所有數字（帶上下文）
    const numberRegex = /(\d+)\s*(本|冊|個|件|元|円|¥|NT|TWD|JPY)?/g;
    const numbers = [];
    let match;
    while ((match = numberRegex.exec(text)) !== null) {
      numbers.push({
        value: match[1],
        unit: match[2] || '',
        context: text.substring(
          Math.max(0, match.index - 5),
          Math.min(text.length, match.index + match[0].length + 5)
        )
      });
    }

    return { urls, numbers };
  }

  function identifySite(url) {
    if (url.includes('ec.toranoana.jp')) return '虎';
    if (url.includes('booth.pm')) return 'B';
    if (url.includes('suruga-ya.jp')) return '駿';
    if (url.includes('order.mandarake.co.jp') || url.includes('mandarake.co.jp')) return 'M';
    if (url.includes('melonbooks.co.jp')) return '蜜瓜';
    return '';
  }

  function findUserName(users, userId) {
    if (!users) return '';
    const user = users.find(u => u.id === userId);
    return user ? (user.display_name || user.nick_name) : '';
  }

  // === 啟動 ===
  interceptResponses();
  setTimeout(injectPlurkReader, 500);
})();
