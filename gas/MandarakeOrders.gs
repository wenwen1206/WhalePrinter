// ※ 放在「下單信／出貨追蹤」那個 GAS 專案裡（線上檔名：まんだらけ）。由 RunAll.gs 的 runAllMailJobs 叫。
//   用到 processToranoanaOrders 那段的 readSeenOrders、recentOrderMails（那段還沒放進 repo）。

// ===== まんだらけ 下單信 =====
// 跟 processToranoanaOrders / processMelonOrders / processBoothOrders 同一個做法
// （用到那段的 readSeenOrders、recentOrderMails）：搜最近 ORDER_SEARCH_DAYS 天的下單信，
// 用 A 欄已經有的注文番号擋重複，不怕 Gmail 摺疊。
// 工作表欄位：A 注文番号｜B 注文内容｜C 數量｜D 金額｜E 出貨日｜F 追蹤號碼（E、F 留給出貨追蹤）
var MANDARAKE_SHEET = "まんだらけ";

// 「： nitem-00M6R9BS]めんたいマルチーズ (うりめっこ) 愛の才能 [7～9]」→「めんたいマルチーズ (うりめっこ) 愛の才能」
// 前面的通販商品番号、最後的 [7～9] 本子資訊裡都沒有，寫進表之前先拿掉（全形的［］也算）
function cleanMandarakeName(s) {
  return String(s)
    .replace(/^[\s\S]*?(?:nitem-[A-Za-z0-9]+|[:：]\s*[A-Za-z0-9][A-Za-z0-9_-]*)\s*[\]］]\s*/, "") // 前面的「： nitem-xxxx]」（中間換行也行）
    .replace(/\s+/g, " ")
    .replace(/^[\]］:：\s]+/, "")                        // 萬一還剩括號或冒號
    .replace(/\s*[\[［][^\]］]*[\]］]\s*$/, "")          // 最後的 [7～9]
    .trim();
}

function processMandarakeOrders() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(MANDARAKE_SHEET) || ss.insertSheet(MANDARAKE_SHEET);
    var labelName = "まんだらけ訂單已傳送";
    var label = GmailApp.getUserLabelByName(labelName) || GmailApp.createLabel(labelName);

    var seen = readSeenOrders(sheet); // 用 A 欄已經有的注文番号防重
    // 主旨像「【まんだらけ 大宮店】ご注文を確定致しました(自動送信) [注文番号: 9384756]」
    var found = recentOrderMails('subject:"ご注文を確定致しました" from:mandarake.co.jp');
    var rows = [];

    found.messages.forEach(function (msg) {
      var body = msg.getPlainBody();
      var m = body.match(/注文番号\s*[：:]\s*(\d+)/);
      if (!m) return;
      var orderNum = m[1];
      if (seen[orderNum]) return; // 這張單寫過了
      seen[orderNum] = true; var shopName = (msg.getSubject().match(/【\s*まんだらけ\s*([^】]+?)\s*】/) || [])[1] || ""; var shopTail = shopName ? " [" + shopName + "]" : ""; // 品名後面接「 [分店名]」，跟鯨魚印表機一樣

      // [通販商品番号： nitem-xxxx]書名
      // ￥ 660
      // 数量： 1 個
      var itemRegex = /通販商品番号([\s\S]*?)\n\s*[￥¥]\s*([\d,]+)\s*\n\s*数量\s*[：:]\s*(\d+)\s*個/g;
      var it;
      while ((it = itemRegex.exec(body)) !== null) {
        var price = Number(it[2].replace(/,/g, ""));
        var qty = Number(it[3]);
        rows.push([orderNum, cleanMandarakeName(it[1]) + shopTail, qty, price * qty]); // 金額＝單價×數量（跟其他家一樣是這一行的小計）
      }
    });

    if (rows.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    }
    found.threads.forEach(function (thread) { thread.addLabel(label); }); // 寫成功才貼標籤
  } finally {
    lock.releaseLock();
  }
}
