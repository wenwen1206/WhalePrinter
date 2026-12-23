// ※ 放在「下單信／出貨追蹤」那個 GAS 專案裡（線上檔名：BOOTH）。由 RunAll.gs 的 runAllMailJobs 叫。
//   用到 processToranoanaOrders 那段的 readSeenOrders、recentOrderMails（那段還沒放進 repo）。

// ===== BOOTH 下單信 =====
// 跟 processToranoanaOrders / processMelonOrders 同一個做法（用到那段的 readSeenOrders、recentOrderMails）：
// 搜最近 ORDER_SEARCH_DAYS 天的下單信，用 A 欄已經有的注文番号擋重複，不怕 Gmail 摺疊。
function processBoothOrders() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("BOOTH") || ss.insertSheet("BOOTH");
    var labelName = "BOOTH訂單已傳送";
    var label = GmailApp.getUserLabelByName(labelName) || GmailApp.createLabel(labelName);

    // 舊版的「已讀信件 ID 名單」用不到了；它會越存越大，超過容量（約 9KB）就會讓整支出錯，順手清掉
    PropertiesService.getScriptProperties().deleteProperty("PROCESSED_BOOTH_IDS");

    var seen = readSeenOrders(sheet); // 用 A 欄已經有的注文番号防重
    var found = recentOrderMails('subject:"ご注文の確認 [BOOTH]"');
    var rows = [];

    found.messages.forEach(function (msg) {
      var body = msg.getPlainBody();
      var orderNumMatch = body.match(/\[注文番号\]\s*(\d+)/);
      if (!orderNumMatch) return;
      var orderNum = orderNumMatch[1].trim();
      if (seen[orderNum]) return; // 這張單寫過了
      seen[orderNum] = true; var shopM = body.match(/ショップ名[：:][ \t]*([^\n\r]+)/); var shopTail = shopM ? " [" + shopM[1].trim() + "]" : ""; // 品名後面接「 [店名]」，跟鯨魚印表機一樣

      var itemsBlockMatch = body.match(/\[注文内容\]([\s\S]*?)\[お支払金額\]/);
      if (!itemsBlockMatch) return;
      var itemRegex = /([^\n]+?)[:：]\s*(?:¥|￥|\\)?\s*[\d,]+\s*[xｘ×]\s*(\d+)\s*(?:点|個)\s*=\s*(?:¥|￥|\\)?\s*([\d,]+)/g;
      var it;
      while ((it = itemRegex.exec(itemsBlockMatch[1])) !== null) {
        rows.push([orderNum, it[1].trim() + shopTail, it[2].trim(), it[3].trim()]);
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
