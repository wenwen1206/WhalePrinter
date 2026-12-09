// ※ 這支跟 ToranoanaShipping.gs 一樣，放在「下單信」那份試算表的 GAS 專案裡，
//   而且要跟 ToranoanaShipping.gs 在同一個專案：共用那邊的 BOOK_SS_ID、BOOK_SHEET 等設定。
//   用時間觸發每小時跑 checkMelonShipping。

// ===== 蜜瓜出貨追蹤 =====
// 抓「発送完了のお知らせ」的信 → 依「注文番号＋商品名」在蜜瓜表填 E 出貨日、F 追蹤號碼，
// 再到本子資訊用書名找蜜瓜的那幾列填「出貨日」（蜜瓜的信沒有商品編號，只能比書名）
var MELON_SHIP_LABEL = "蜜瓜出貨已處理";
var MELON_SHIP_COL = 5;   // 蜜瓜表 E：出貨日
var MELON_TRACK_COL = 6;  // 蜜瓜表 F：追蹤號碼
var BOOK_NAME_HEADERS = ["名稱", "書名"];

// 書名比對用：全形半形統一、大小寫統一、去掉空白和常見符號
function normName(s) {
  return String(s).normalize("NFKC").toLowerCase()
    .replace(/[\s\-‐‑–—―ー~〜～・･:!?「」『』【】()\[\]〈〉《》<>.,、。'"＂]/g, "");
}

// 從出貨信內文拆出：每一本的 {num, name}，以及追蹤號碼
// （合併寄送時一封信可能有好幾個「●ご注文番号」，每段各自對應自己的商品）
function parseMelonShipMail(body) {
  var tracks = [], heads = [], items = [], m;
  var trackRe = /●送り状番号\s*([0-9-]+)/g;
  while ((m = trackRe.exec(body)) !== null) tracks.push(m[1]);

  var headRe = /●ご注文番号\s*(\d+)/g;
  while ((m = headRe.exec(body)) !== null) heads.push({ num: m[1], at: m.index });
  heads.forEach(function (h, k) {
    var part = body.slice(h.at, k + 1 < heads.length ? heads[k + 1].at : body.length);
    var itemRe = /商品名\s*[:：]\s*([^\n]+)[\s\S]*?数量\s*[:：]\s*(\d+)\s*個/g, it;
    while ((it = itemRe.exec(part)) !== null) items.push({ num: h.num, name: it[1].trim() });
  });
  return { items: items, track: tracks.join("、") };
}

function checkMelonShipping() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("蜜瓜");
    if (!sheet || sheet.getLastRow() === 0) return;

    // 防摺疊：用信件 ID 記住處理過的信（newShipMessages 在 ToranoanaShipping.gs）
    var mails = newShipMessages("発送完了のお知らせ(メロンブックス/フロマージュブックス)", "melonShipDone");
    if (!mails.length) return;
    var label = GmailApp.getUserLabelByName(MELON_SHIP_LABEL) || GmailApp.createLabel(MELON_SHIP_LABEL);

    // 蜜瓜表：「注文番号|書名」→ 還沒標出貨的列號
    var data = sheet.getRange(1, 1, sheet.getLastRow(), MELON_TRACK_COL).getValues();
    var rowsByKey = {}, known = {};
    data.forEach(function (r, i) {
      if (!r[0]) return;
      var key = String(r[0]).trim() + "|" + normName(r[1]);
      known[key] = true;
      if (r[MELON_SHIP_COL - 1]) return; // 已經標過出貨
      (rowsByKey[key] = rowsByKey[key] || []).push(i + 1);
    });

    var tz = Session.getScriptTimeZone();
    var shipped = [], missing = [];
    mails.forEach(function (x) {
      var mail = parseMelonShipMail(x.msg.getPlainBody());
      var date = Utilities.formatDate(x.msg.getDate(), tz, "yyyy/MM/dd");
      mail.items.forEach(function (it) {
        var key = it.num + "|" + normName(it.name);
        var rows = rowsByKey[key];
        if (!rows || !rows.length) {
          if (!known[key]) missing.push(it.num + " " + it.name);
          return;
        }
        sheet.getRange(rows.shift(), MELON_SHIP_COL, 1, 2).setValues([[date, mail.track]]);
        shipped.push({ name: it.name, date: date });
      });
    });

    var notFound = markBookShippedByName(shipped, /melonbooks\.co\.jp/);
    rememberShipMessages("melonShipDone", mails, label); // 寫完才記成處理過
    Logger.log("出貨信 " + mails.length + " 封：蜜瓜表標了 " + shipped.length + " 本，本子資訊標了 " + (shipped.length - notFound.length) + " 列");
    if (missing.length) Logger.log("蜜瓜表裡找不到（可能下單信沒抓到）：\n" + missing.join("\n"));
    if (notFound.length) Logger.log("本子資訊對不到書名（請手動填出貨日）：\n" + notFound.join("\n"));
  } finally {
    lock.releaseLock();
  }
}

// 書名像不像：10 完全一樣、5 開頭一樣（後面多了【特典】之類）、3 中間包含、0 不像
// ⚠ 開頭一樣但後面接數字的不算（「Dr.X」不能配到「Dr.X 2」）
function nameScore(have, want) {
  if (!have || !want) return 0;
  if (have === want) return 10;
  var short = have.length < want.length ? have : want;
  var long = short === have ? want : have;
  if (short.length >= 2 && long.indexOf(short) === 0 && !/^\d/.test(long.slice(short.length))) return 5;
  if (short.length >= 4 && long.indexOf(short) >= 0) return 3;
  return 0;
}

// 拿掉書名最後的 [サークル名] / (バリエーション)，比對時兩種寫法都試
function stripTail(s) {
  return String(s).normalize("NFKC").replace(/\s*(\[[^\]]*\]|\([^)]*\))\s*$/, "");
}
function nameKeys(s) {
  var a = normName(s), b = normName(stripTail(s));
  return a === b ? [a] : [a, b];
}

// 到本子資訊，在「購買連結符合 urlRe」的列裡用書名比對，填出貨日；回傳對不到的書名
// 每本挑分數最高的列（同分取最上面那列）。shipped 可以帶 shop / shopHost，店名也對得上的加分
function markBookShippedByName(shipped, urlRe) {
  urlRe = urlRe || /melonbooks\.co\.jp/;
  if (!shipped.length) return [];
  var sheet = SpreadsheetApp.openById(BOOK_SS_ID).getSheetByName(BOOK_SHEET);
  var last = sheet.getLastRow();
  if (last < 2) return shipped.map(function (s) { return s.name; });

  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h).trim(); });
  function col(names) {
    for (var k = 0; k < names.length; k++) { var c = head.indexOf(names[k]); if (c >= 0) return c; }
    return -1;
  }
  var urlCol = col(BOOK_URL_HEADERS), nameCol = col(BOOK_NAME_HEADERS), shipCol = head.indexOf(BOOK_SHIP_HEADER);
  if (urlCol < 0 || nameCol < 0 || shipCol < 0) throw new Error("本子資訊找不到「購買連結」「書名」或「出貨日」欄");

  var urls = sheet.getRange(2, urlCol + 1, last - 1, 1).getValues();
  var names = sheet.getRange(2, nameCol + 1, last - 1, 1).getValues();
  var ships = sheet.getRange(2, shipCol + 1, last - 1, 1).getValues();
  var notFound = [];

  shipped.forEach(function (s) {
    var wants = nameKeys(s.name);
    var shop = s.shop ? normName(s.shop) : "";
    var best = -1, bestScore = 0;
    for (var i = 0; i < urls.length; i++) {
      var url = String(urls[i][0]);
      if (ships[i][0] || !urlRe.test(url)) continue;
      var haves = nameKeys(names[i][0]);
      var score = 0;
      haves.forEach(function (h) { wants.forEach(function (w) { score = Math.max(score, nameScore(h, w)); }); });
      if (!score) continue;
      if (s.shopHost && url.indexOf(s.shopHost) >= 0) score += 2;          // 連結是同一家店
      else if (shop) {
        var circle = String(names[i][0]).normalize("NFKC").match(/\[([^\]]*)\]\s*$/);
        if (circle && normName(circle[1]) === shop) score += 2;            // 書名後的 [サークル名] 是同一家
      }
      if (score > bestScore) { best = i; bestScore = score; }
    }
    if (best < 0) { notFound.push(s.name); return; }
    ships[best][0] = s.date;
    sheet.getRange(best + 2, shipCol + 1).setValue(s.date);
  });
  return notFound;
}
