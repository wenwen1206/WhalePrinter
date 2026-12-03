// WhalePrinter — Plurk Content Script (ISOLATED world)
// 接收 plurk-main.js 透過 postMessage 傳來的資料，轉發給 background

(function () {
  const MY_USER_ID = 17062069; // wen120606

  // 接收主噗資料
  window.addEventListener('message', (e) => {
    if (e.source !== window) return;

    if (e.data?.type === '__WHALE_PLURK_DATA__') {
      const plurkData = e.data.data;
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

    if (e.data?.type === '__WHALE_RESPONSES__') {
      const data = e.data.data;
      if (!data.responses) return;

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

    const urlRegex = /https?:\/\/[^\s<>"')\]]+/g;
    const urls = (text.match(urlRegex) || []).map(url => ({
      url,
      site: identifySite(url)
    }));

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
})();
