// ※ 跟 ToranoanaShipping.gs、MelonShipping.gs、BoothShipping.gs 放在同一個 GAS 專案（會用到那幾個檔案裡的共用函式和設定）。
//   用時間觸發每小時跑 checkMandarakeShipping。

// ===== まんだらけ 出貨追蹤 =====
// 抓「【まんだらけ ○○店】発送致しました [注文番号: …]」的信 →
// 依「注文番号＋品名」在まんだらけ表填 E 出貨日、F 追蹤號碼、G 出貨方式，
// 再到本子資訊用書名（＋分店名）找まんだらけ的那幾列填「出貨日」
var MANDARAKE_SHIP_SHEET = "まんだらけ";
var MANDARAKE_SHIP_LABEL = "まんだらけ出貨已處理";
var MANDARAKE_SHIP_COL = 5;    // E：出貨日（F 追蹤號碼、G 出貨方式 緊接在後面）
var MANDARAKE_SHIP_WIDTH = 3;  // E～G 三欄

// 「： nitem-00M6R9BS]めんたいマルチーズ (うりめっこ) 愛の才能 [7～9]」→「めんたいマルチーズ (うりめっこ) 愛の才能」
// （跟下單信 GAS 的 cleanMandarakeName 一樣的整理方式，兩邊寫法才對得起來）
function mandarakeItemName(s) {
  return String(s)
    .replace(/^[\s\S]*?(?:nitem-[A-Za-z0-9]+|[:：]\s*[A-Za-z0-9][A-Za-z0-9_-]*)\s*[\]］]\s*/, "") // nitem- 以外的 live-、L- 之類代碼也拿掉
    .replace(/\s+/g, " ")
    .replace(/^[\]］:：\s]+/, "")
    .replace(/\s*[\[［][^\]］]*[\]］]\s*$/, "")
    .trim();
}

// 從出貨信拆出：{ num, shop, items:[{name}], track, method }
function parseMandarakeShipMail(subject, body) {
  var num = (body.match(/注文番号\s*[：:]\s*(\d+)/) || subject.match(/注文番号\s*[：:]\s*(\d+)/) || [])[1] || "";
  var shop = (subject.match(/【\s*まんだらけ\s*([^】]+?)\s*】/) || [])[1] || "";  // 大宮店
  var items = [], m;
  var itemRe = /通販商品番号([\s\S]*?)\n\s*[￥¥]\s*[\d,]+\s*\n\s*数量\s*[：:]\s*\d+\s*個/g;
  while ((m = itemRe.exec(body)) !== null) items.push({ name: mandarakeItemName(m[1]) });
  // 発送オプション: 的下一行是出貨方式（ネコポス／ゆうメール／佐川急便…）；[発送番号] 是追蹤號碼（ゆうメール沒有）
  var method = (body.match(/発送オプション\s*[：:]?\s*\n\s*([^\n\[]+)/) || [])[1] || "";
  var tracks = [], trackRe = /\[発送番号\]\s*([0-9-]+)/g;
  while ((m = trackRe.exec(body)) !== null) tracks.push(m[1]);
  return { num: num, shop: shop, items: items, track: tracks.join("、"), method: method.trim() };
}

function checkMandarakeShipping() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MANDARAKE_SHIP_SHEET);
    if (!sheet || sheet.getLastRow() === 0) return;

    // 防摺疊：用信件 ID 記住處理過的信（newShipMessages 在 ToranoanaShipping.gs）
    var mails = newShipMessages("発送致しました", "mandarakeShipDone").filter(function (x) {
      return /まんだらけ/.test(x.msg.getSubject());
    });
    if (!mails.length) return;
    mails.sort(function (a, b) { return a.msg.getDate() - b.msg.getDate(); });
    var label = GmailApp.getUserLabelByName(MANDARAKE_SHIP_LABEL) || GmailApp.createLabel(MANDARAKE_SHIP_LABEL);

    // まんだらけ表：注文番号 → 還沒標出貨的列
    var data = sheet.getRange(1, 1, sheet.getLastRow(), MANDARAKE_SHIP_COL).getValues();
    var pending = {}, knownOrder = {};
    data.forEach(function (r, i) {
      if (!r[0]) return;
      var num = String(r[0]).trim();
      knownOrder[num] = true;
      if (r[MANDARAKE_SHIP_COL - 1]) return; // 已經標過出貨
      (pending[num] = pending[num] || []).push({ row: i + 1, keys: nameKeys(r[1]) });
    });

    var tz = Session.getScriptTimeZone();
    var shipped = [], missing = [];
    mails.forEach(function (x) {
      var mail = parseMandarakeShipMail(x.msg.getSubject(), x.msg.getPlainBody());
      if (!mail.num) return;
      var date = Utilities.formatDate(x.msg.getDate(), tz, "yyyy/MM/dd");
      var list = pending[mail.num] = pending[mail.num] || [];
      mail.items.forEach(function (it) {
        var k = pickBoothRow(list, it.name, mail.items.length); // 在 BoothShipping.gs（挑品名最像的那列）
        if (k < 0) {
          if (!knownOrder[mail.num] || list.length) missing.push(mail.num + " " + it.name);
          return; // 這張單都標完了 → 已處理過，不用報
        }
        var p = list.splice(k, 1)[0];
        sheet.getRange(p.row, MANDARAKE_SHIP_COL, 1, MANDARAKE_SHIP_WIDTH).setValues([[date, mail.track, mail.method]]);
        shipped.push({ name: it.name, date: date, shop: mail.shop });
      });
    });

    // 本子資訊的まんだらけ書名後面有 [大宮店]，跟信裡的分店名一樣就加分
    var notFound = markBookShippedByName(shipped, /mandarake\.co\.jp/); // 在 MelonShipping.gs
    rememberShipMessages("mandarakeShipDone", mails, label);            // 寫完才記成處理過
    Logger.log("出貨信 " + mails.length + " 封：まんだらけ表標了 " + shipped.length + " 本，本子資訊標了 " + (shipped.length - notFound.length) + " 列");
    if (missing.length) Logger.log("まんだらけ表裡找不到（可能下單信沒抓到）：\n" + missing.join("\n"));
    if (notFound.length) Logger.log("本子資訊對不到書名（請手動填出貨日）：\n" + notFound.join("\n"));
  } finally {
    lock.releaseLock();
  }
}
