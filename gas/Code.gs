// WhalePrinter — Google Apps Script
// 部署為Web App接收外掛送來的資料

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // 寫入「本子資訊」分頁
    if (data.bookInfo) {
      var bookSheet = ss.getSheetByName('本子資訊');
      if (bookSheet) {
        bookSheet.appendRow([
          data.bookInfo.site,        // 購買網站
          data.bookInfo.coverUrl,    // 封面網址
          data.bookInfo.bookName,    // 名稱
          data.bookInfo.plurkUrl,    // 委託/喊單噗
          data.bookInfo.productUrl,  // 購買連結
          data.bookInfo.jpyPrice,    // 日幣價格
          data.bookInfo.groupPrice   // 開團價格
        ]);
      }
    }

    // 寫入「登記表」分頁
    if (data.register) {
      var regSheet = ss.getSheetByName('登記表');
      if (regSheet) {
        regSheet.appendRow([
          data.register.account,    // 喊單帳號
          data.register.bookName,   // 書名
          data.register.groupName,  // 團名
          data.register.quantity,   // 數量
          data.register.note        // 備註
        ]);
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok' }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// 測試用：手動執行確認試算表連接正常
function testConnection() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var bookSheet = ss.getSheetByName('本子資訊');
  var regSheet = ss.getSheetByName('登記表');
  Logger.log('本子資訊: ' + (bookSheet ? '找到' : '沒找到'));
  Logger.log('登記表: ' + (regSheet ? '找到' : '沒找到'));
}
