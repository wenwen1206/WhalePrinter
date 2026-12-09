// ※ 這支不是鯨魚印表機的 Web App（Code.gs），而是放在「虎穴下單信」那份試算表的 GAS 專案裡，
//   跟 processToranoanaOrders 同一個專案。用時間觸發每小時跑 checkToranoanaShipping。
//   使用前：本子資訊第一列加「出貨日」欄，並把 BOOK_SS_ID 換成本子資訊試算表的 ID。
// ===== 虎穴出貨追蹤 =====
// 抓「發送手續完了」的信 → 依信裡每一本的「注文番号＋アイテムコード」
// 在虎穴表填 F 出貨日、G 追蹤號碼，再到本子資訊填「出貨日」
var TORA_SHIP_LABEL = "虎穴出貨已處理";
var TORA_SHIP_COL = 6;      // 虎穴表 F：出貨日
var TORA_TRACK_COL = 7;     // 虎穴表 G：追蹤號碼

// 「本子資訊」那份試算表
var BOOK_SS_ID = "貼上本子資訊試算表的ID";
var BOOK_SHEET = "本子資訊";
var BOOK_URL_HEADERS = ["購買連結", "商品連結"];
var BOOK_SHIP_HEADER = "出貨日";

// 出貨信只看最近幾天的（虎穴、蜜瓜共用）
var SHIP_SEARCH_DAYS = 60;

// ---- 防摺疊 ----
// Gmail 會把主旨一樣的信摺成同一串。新的出貨信掉進「已經貼過標籤」的那串時，
// 用 -label: 排除會連新信一起被跳過。所以不靠標籤判斷，改成：
// 搜最近 SHIP_SEARCH_DAYS 天的出貨信，一封一封看，用「信件 ID」記住哪些處理過。
// （標籤還是會貼，只是方便你在 Gmail 裡看，不拿來判斷）
function newShipMessages(subject, propKey) {
  var done = {};
  JSON.parse(PropertiesService.getScriptProperties().getProperty(propKey) || "[]")
    .forEach(function (id) { done[id] = true; });
  var out = [];
  GmailApp.search('subject:"' + subject + '" newer_than:' + SHIP_SEARCH_DAYS + 'd', 0, 100)
    .forEach(function (thread) {
      thread.getMessages().forEach(function (msg) {
        if (!done[msg.getId()]) out.push({ thread: thread, msg: msg });
      });
    });
  return out;
}

function rememberShipMessages(propKey, list, label) {
  var props = PropertiesService.getScriptProperties();
  var ids = JSON.parse(props.getProperty(propKey) || "[]");
  list.forEach(function (x) { ids.push(x.msg.getId()); x.thread.addLabel(label); });
  props.setProperty(propKey, JSON.stringify(ids.slice(-400))); // 只留最近 400 封，不會超過容量
}

// 試算表會把 040031350989 自動變成數字 40031350989，比對前先把開頭的 0 拿掉
function normCode(c) { return String(c).trim().replace(/^0+/, ""); }

// 從出貨信內文拆出：每一本的 {num, code}，以及追蹤號碼（可能好幾箱）
function parseToraShipMail(body) {
  var items = [], tracks = [], m;
  var itemRe = /注文番号\s*[：:]\s*([A-Za-z0-9-]+)\s*アイテムコード\s*[：:]\s*([A-Za-z0-9]+)/g;
  while ((m = itemRe.exec(body)) !== null) items.push({ num: m[1].trim(), code: normCode(m[2]) });
  var trackRe = /伝票番号\s*[：:]\s*([0-9-]+)/g;
  while ((m = trackRe.exec(body)) !== null) tracks.push(m[1]);
  return { items: items, track: tracks.join("、") };
}

function checkToranoanaShipping() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("虎穴");
    if (!sheet || sheet.getLastRow() === 0) return;

    var mails = newShipMessages("ご注文商品の発送手続きが完了致しました", "toraShipDone");
    if (!mails.length) return;
    var label = GmailApp.getUserLabelByName(TORA_SHIP_LABEL) || GmailApp.createLabel(TORA_SHIP_LABEL);

    // 虎穴表：「注文番号|アイテムコード」→ 還沒標出貨的列號
    var data = sheet.getRange(1, 1, sheet.getLastRow(), TORA_TRACK_COL).getValues();
    var rowsByKey = {}, known = {};
    data.forEach(function (r, i) {
      if (!r[0]) return;
      var key = String(r[0]).trim() + "|" + normCode(r[1]);
      known[key] = true;
      if (r[TORA_SHIP_COL - 1]) return; // 已經標過出貨
      (rowsByKey[key] = rowsByKey[key] || []).push(i + 1);
    });

    var tz = Session.getScriptTimeZone();
    var shipped = [], missing = [];
    mails.forEach(function (x) {
      var mail = parseToraShipMail(x.msg.getPlainBody());
      var date = Utilities.formatDate(x.msg.getDate(), tz, "yyyy/MM/dd");
      mail.items.forEach(function (it) {
        var key = it.num + "|" + it.code;
        var rows = rowsByKey[key];
        if (!rows || !rows.length) {
          if (!known[key]) missing.push(it.num + " " + it.code);
          return;
        }
        sheet.getRange(rows.shift(), TORA_SHIP_COL, 1, 2).setValues([[date, mail.track]]);
        shipped.push({ code: it.code, date: date });
      });
    });

    var marked = markBookShipped(shipped);
    rememberShipMessages("toraShipDone", mails, label); // 寫完才記成處理過
    Logger.log("出貨信 " + mails.length + " 封：虎穴表標了 " + shipped.length + " 本，本子資訊標了 " + marked + " 列");
    if (missing.length) Logger.log("虎穴表裡找不到（可能下單信沒抓到）：\n" + missing.join("\n"));
  } finally {
    lock.releaseLock();
  }
}

// 到本子資訊，用購買連結裡的號碼找對應的列，填出貨日
function markBookShipped(shipped) {
  if (!shipped.length) return 0;
  var sheet = SpreadsheetApp.openById(BOOK_SS_ID).getSheetByName(BOOK_SHEET);
  var last = sheet.getLastRow();
  if (last < 2) return 0;

  var head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h).trim(); });
  var urlCol = -1;
  BOOK_URL_HEADERS.forEach(function (h) { if (urlCol < 0) urlCol = head.indexOf(h); });
  var shipCol = head.indexOf(BOOK_SHIP_HEADER);
  if (urlCol < 0 || shipCol < 0) throw new Error("本子資訊找不到「購買連結」或「出貨日」欄");

  var urls = sheet.getRange(2, urlCol + 1, last - 1, 1).getValues();
  var ships = sheet.getRange(2, shipCol + 1, last - 1, 1).getValues();
  var marked = 0;
  shipped.forEach(function (s) {
    for (var i = 0; i < urls.length; i++) {
      if (ships[i][0]) continue;
      var m = String(urls[i][0]).match(/toranoana\.jp\/.*?item\/(\d+)/);
      if (m && normCode(m[1]) === s.code) {
        ships[i][0] = s.date;
        sheet.getRange(i + 2, shipCol + 1).setValue(s.date);
        marked++;
        return; // 一本只標一列（最早那筆還沒出貨的）
      }
    }
  });
  return marked;
}
