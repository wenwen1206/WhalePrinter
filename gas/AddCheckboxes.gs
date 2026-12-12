// ※ 放在「下單信／出貨追蹤」那個 GAS 專案裡（跟 RunAll.gs 同一個專案）。
//   用法：在 RunAll.gs 的 MAIL_JOBS 最後面加一行 "addMissingCheckboxes"（前一行記得補逗號），
//   這樣每次下單信、出貨信都跑完之後，就會順便幫新的列補上勾選框。

// ===== 幫新寫進來的列補上「運匠已登記」勾選框 =====
// 只補「A 欄有訂單號、但勾選欄還沒有框」的列；空白列不碰，
// 所以不會讓 getLastRow 跑到最底下（下單信是接在 getLastRow 的下一列寫的）。
// ⚠ 搬動欄位的話，要回來改這裡的欄號：虎穴 H、蜜瓜 G、BOOTH G、まんだらけ H
var CHECK_COLS = { "虎穴": 8, "蜜瓜": 7, "BOOTH": 7, "まんだらけ": 8 };

function addMissingCheckboxes() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(CHECK_COLS).forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) return;
    var last = sheet.getLastRow();
    if (last < 2) return;
    var col = CHECK_COLS[name];
    var ids = sheet.getRange(2, 1, last - 1, 1).getValues();
    var rules = sheet.getRange(2, col, last - 1, 1).getDataValidations();
    for (var i = 0; i < ids.length; i++) {
      if (ids[i][0] === "") continue; // 沒訂單號的列不碰
      var r = rules[i][0];
      if (r && r.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.CHECKBOX) continue; // 已經有框
      sheet.getRange(i + 2, col).insertCheckboxes();
    }
  });
}
