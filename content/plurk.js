// WhalePrinter — Plurk Content Script (ISOLATED world)
// 1. 接收 plurk-main.js 傳來的主噗 / 留言資料，存在這支 script 裡
// 2. 在噗首和每則留言旁注入「匯入」按鈕
// 3. 把留言裡的數字框起來，點了就填進小視窗

(function () {
  const pageUrl = location.origin + location.pathname;

  // === 從 MAIN world 收到的資料 ===
  let plurkInfo = null;              // 主噗
  const responsesById = new Map();   // 留言 id → 留言資料
  const usersById = new Map();       // user id → { nick_name, display_name }

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;

    if (e.data?.type === '__WHALE_PLURK_DATA__') {
      plurkInfo = e.data.data;
    }

    if (e.data?.type === '__WHALE_RESPONSES__') {
      const data = e.data.data;
      if (!Array.isArray(data?.responses)) return;
      const users = Array.isArray(data.users) ? data.users : Object.values(data.users || {});
      users.forEach(u => { if (u?.id != null) usersById.set(String(u.id), u); });
      data.responses.forEach(r => responsesById.set(String(r.id), r));
    }
  });

  // ============ 注入 UI ============

  const CONTAINER_SEL = '.divplurk, .divresponse';

  function scan() {
    document.querySelectorAll(CONTAINER_SEL).forEach(container => {
      // 匯入按鈕
      if (!container.querySelector(':scope > .whale-import')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'whale-import';
        btn.textContent = '🐋 匯入';
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          importEntry(container, btn);
        });
        const content = container.querySelector(':scope > .content');
        if (content) content.insertAdjacentElement('afterend', btn);
        else container.appendChild(btn);
      }

      // 數字框（text_holder 被噗浪重畫時會再處理一次）
      const holder = container.querySelector('.text_holder');
      if (holder && !holder.dataset.whaleNums) {
        holder.dataset.whaleNums = '1';
        wrapNumbers(holder);
      }
    });
  }

  let scheduled = false;
  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  }

  function startObserver() {
    scan();
    new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver);

  // ============ 數字框 ============

  const QTY_UNITS = ['本', '冊', '册', '個', '件', '份', '套', '張', '組'];
  const JPY_UNITS = ['円', '日幣', '日圓', '日元', 'JPY', 'jpy', 'yen'];
  const TWD_UNITS = ['元', '塊', 'NT', 'TWD', 'twd'];
  // (前綴 NT$/¥) (數字，可含千分位 1,200) (單位)
  const NUM_RE = new RegExp(
    '(?:(NT\\$?|\\$|¥|￥)\\s?)?(\\d+(?:[,，]\\d{3})*)(?:\\s?(' +
    [...QTY_UNITS, ...JPY_UNITS, ...TWD_UNITS].join('|') + '))?',
    'g'
  );

  function wrapNumbers(holder) {
    const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p || p.closest('a, .whale-num, script, style')) return NodeFilter.FILTER_REJECT;
        return /\d/.test(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(wrapTextNode);
  }

  function wrapTextNode(node) {
    const text = node.nodeValue;
    const frag = document.createDocumentFragment();
    let last = 0;
    let m;
    NUM_RE.lastIndex = 0;
    while ((m = NUM_RE.exec(text)) !== null) {
      const [whole, prefix = '', digits, unit = ''] = m;
      const value = digits.replace(/[,，]/g, '');
      if (!value) continue;

      frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const span = document.createElement('span');
      span.className = 'whale-num';
      span.textContent = whole;
      span.dataset.value = value;
      span.dataset.kind = numberKind(prefix, unit);
      span.title = '點一下填進 WhalePrinter 小視窗';
      span.addEventListener('click', onNumberClick);
      frag.appendChild(span);
      last = m.index + whole.length;
    }
    if (last === 0) return;
    frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }

  function numberKind(prefix, unit) {
    if (QTY_UNITS.includes(unit)) return 'qty';
    if (JPY_UNITS.includes(unit) || /[¥￥]/.test(prefix)) return 'jpy';
    if (TWD_UNITS.includes(unit) || /NT|\$/.test(prefix)) return 'twd';
    return '';
  }

  function onNumberClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const span = e.currentTarget;
    send({ type: 'PICK_NUMBER', data: { value: span.dataset.value, kind: span.dataset.kind } });
    span.classList.add('whale-picked');
    setTimeout(() => span.classList.remove('whale-picked'), 600);
  }

  // ============ 匯入 ============

  function importEntry(container, btn) {
    const isMain = container.matches('.divplurk, [data-type="plurk"]');
    const holder = container.querySelector('.text_holder');
    const domText = holder ? holder.innerText.trim() : '';
    const domNick = nickFromDom(container);

    let account = domNick;
    let contentRaw = domText;
    let posted = '';

    if (isMain) {
      if (plurkInfo) {
        contentRaw = plurkInfo.contentRaw || domText;
        posted = plurkInfo.posted || '';
        if (!account) account = nickById(plurkInfo.ownerId) || nickById(plurkInfo.userId);
      }
      // 噗首的 DOM 有精確的 <time datetime>
      if (!posted) posted = container.querySelector('time[datetime]')?.getAttribute('datetime') || '';
    } else {
      const r = responsesById.get(String(container.dataset.rid));
      if (r) {
        contentRaw = r.content_raw || domText;
        posted = r.posted || '';
        // 喊單帳號 = nick_name（API 的優先，DOM 的當備援）
        account = nickById(r.user_id) || domNick;
      }
    }

    const urls = collectUrls(contentRaw, holder);

    send({
      type: 'IMPORT_ENTRY',
      data: {
        pageUrl,
        isMain,                                   // 噗首 or 留言（開團模式要分開處理）
        rid: isMain ? '' : String(container.dataset.rid || ''),
        account,
        orderDate: formatDateTime(posted),
        contentRaw,
        urls
      }
    }, () => {
      document.querySelectorAll('.whale-imported').forEach(el => el.classList.remove('whale-imported'));
      container.classList.add('whale-imported');
      btn.textContent = '✓ 已匯入';
      setTimeout(() => { btn.textContent = '🐋 匯入'; }, 1500);
    });

    if (!posted && !isMain) {
      console.warn('[WhalePrinter] 這則留言沒有從 API 拿到時間，下單日期會是空的。重新整理頁面再試試。');
    }
  }

  // 網址：content_raw 裡的 + DOM 連結的 href（噗浪會把長網址縮短顯示）
  function collectUrls(text, holder) {
    const found = [];
    const add = (url) => {
      url = url.replace(/[。，、！？）」』]+$/, '');
      if (!/^https?:\/\//.test(url)) return;
      if (/^https?:\/\/(www\.)?plurk\.com\//.test(url)) return;
      if (!found.includes(url)) found.push(url);
    };
    (text?.match(/https?:\/\/[^\s<>"')\]]+/g) || []).forEach(add);
    holder?.querySelectorAll('a[href]').forEach(a => add(a.href));
    return found.map(url => ({ url, site: identifySite(url) }));
  }

  // ============ 工具 ============

  function send(msg, onOk) {
    try {
      chrome.runtime.sendMessage(msg, () => {
        if (chrome.runtime.lastError) return;
        onOk && onOk();
      });
    } catch (e) {
      // 外掛重新載入過，舊頁面的 script 已經失效
      alert('WhalePrinter 已更新，請重新整理這個噗浪頁面再試一次');
    }
  }

  function nickById(id) {
    if (id == null) return '';
    return usersById.get(String(id))?.nick_name || '';
  }

  // .user a.name 的連結 → /帳號
  function nickFromDom(container) {
    const a = container.querySelector('.user a.name');
    if (!a) return '';
    try {
      const path = new URL(a.getAttribute('href'), location.origin).pathname;
      const m = path.match(/^\/([^/?#]+)/);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) {
      return '';
    }
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function identifySite(url) {
    if (/\/\/ecs?\.toranoana\.jp\//.test(url)) return '虎'; // ec = 一般向、ecs = 女性向
    if (url.includes('booth.pm')) return 'B';
    if (url.includes('suruga-ya.jp')) return '駿';
    if (url.includes('mandarake.co.jp')) return 'M';
    if (url.includes('melonbooks.co.jp')) return '蜜瓜';
    return '';
  }
})();
