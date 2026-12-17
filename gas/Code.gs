// WhalePrinter — Google Apps Script
// 部署為 Web App 接收外掛送來的資料
//
// 外掛送來的格式：
// {
//   account:   喊單帳號,
//   plurkUrl:  委託/喊單噗,
//   orderDate: 下單日期（2026/12/02 23:25）,
//   items: [
//     { groupName, site, bookName, coverUrl, productUrl, jpyPrice, groupPrice, quantity, note },
//     ...
//   ],
//   registrations: [   // 開團模式才有：一本書（items[0]）、好幾位喊單的人，登記表每人一行
//     { account, quantity, orderDate, note },
//     ...
//   ],
//   shipping: [   // 虎穴以外的運費（每家店一筆），只寫進「登記表」
//     { bookName: '運費（Booth りりねさんち。）', groupName: '已下單', quantity: 1, price: 85 },
//     ...
//   ]
// }
// 每個 item 在「本子資訊」和「登記表」各寫一行；運費只在「登記表」寫一行。
//
// 暗號：外掛送來的 data.secret 要等於指令碼屬性 WP_SECRET（Apps Script → 專案設定 → 指令碼屬性）。
//   WP_SECRET 還沒設的時候照舊全收（過渡用），設了之後對不上就拒收、什麼都不寫。
//   暗號本身不要寫進這個檔案，這份程式碼在公開 repo。
//
// ⚠ 照第 1 列的標題找欄位寫入，只寫下面列到的欄位，其他欄（公式）完全不碰。
//   標題名稱對不上的話會回報錯誤，並列出試算表裡實際的標題。

// 欄位 → 第 1 列標題（可以有好幾個寫法，完全相同才算，不管空白）
var BOOK_COLS = {
  site:       ['購買網站', '網站'],
  coverUrl:   ['封面網址', '封面'],
  bookName:   ['名稱', '書名'],
  plurkUrl:   ['委託/喊單噗', '委託／喊單噗', '喊單噗', '委託噗'],
  productUrl: ['購買連結', '商品連結'],
  jpyPrice:   ['日幣價格', '日幣'],
  groupPrice: ['開團價格', '開團價']
};

var REG_COLS = {
  account:   ['喊單帳號', '帳號'],
  bookName:  ['書名', '名稱'],
  groupName: ['團名'],
  quantity:  ['數量'],
  note:      ['備註'],
  orderDate: ['下單日期', '委託日期'],
  price:     ['價格', '開團價格', '金額']   // 只有運費那行會寫
};

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000); // 避免兩次送出同時寫入時行數錯亂

    var data = JSON.parse(e.postData.contents);

    var expected = PropertiesService.getScriptProperties().getProperty('WP_SECRET');
    if (expected && String(data.secret || '') !== expected) {
      return json({ status: 'error', message: '暗號不對：外掛設定的暗號要跟 Apps Script 指令碼屬性 WP_SECRET 一模一樣' });
    }
    var items = data.items || [];
    var shipping = data.shipping || [];
    if (!items.length) throw new Error('沒有商品資料');

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var bookSheet = ss.getSheetByName('本子資訊');
    var regSheet = ss.getSheetByName('登記表');
    if (!bookSheet) throw new Error('找不到分頁「本子資訊」');
    if (!regSheet) throw new Error('找不到分頁「登記表」');

    var bookCols = findColumns(bookSheet, '本子資訊', BOOK_COLS,
      ['site', 'coverUrl', 'bookName', 'plurkUrl', 'productUrl', 'jpyPrice', 'groupPrice']);
    var regRequired = ['account', 'bookName', 'groupName', 'quantity', 'note', 'orderDate'];
    if (shipping.length) regRequired.push('price');
    var regCols = findColumns(regSheet, '登記表', REG_COLS, regRequired);

    var bookRows = items.map(function (it) {
      return {
        site: it.site || '',
        coverUrl: it.coverUrl || '',
        bookName: it.bookName || '',
        plurkUrl: data.plurkUrl || '',
        productUrl: it.productUrl || '',
        jpyPrice: toNumber(it.jpyPrice),
        groupPrice: toNumber(it.groupPrice)
      };
    });

    var regRows;
    if (data.registrations && data.registrations.length) {
      // 開團模式：一本書、好幾位喊單的人 → 登記表每個人一行（書名、團名都用那本書的）
      var book = items[0];
      regRows = data.registrations.map(function (r) {
        return {
          account: r.account || '',
          bookName: book.bookName || '',
          groupName: book.groupName || '已下單',
          quantity: toNumber(r.quantity) || 1,
          note: r.note || '',
          orderDate: r.orderDate || ''
        };
      });
    } else {
      regRows = items.map(function (it) {
        return {
          account: data.account || '',
          bookName: it.bookName || '',
          groupName: it.groupName || '已下單',
          quantity: toNumber(it.quantity),
          note: it.note || '',
          orderDate: data.orderDate || ''
        };
      });
    }
    shipping.forEach(function (s) {
      regRows.push({
        account: data.account || '',
        bookName: s.bookName || '運費',
        groupName: s.groupName || '已下單',
        quantity: toNumber(s.quantity) || 1,
        note: s.note || '',
        orderDate: data.orderDate || '',
        price: toNumber(s.price)
      });
    });

    writeRows(bookSheet, bookCols, bookRows);
    writeRows(regSheet, regCols, regRows);

    return json({ status: 'ok', count: items.length, registrations: regRows.length, shipping: shipping.length });

  } catch (err) {
    return json({ status: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

// 讀第 1 列標題，回傳 { 欄位: 欄號(1 起算) }。required 裡有找不到的就報錯
function findColumns(sheet, sheetName, spec, required) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var norm = function (s) { return String(s || '').replace(/\s+/g, ''); };
  var normHeaders = headers.map(norm);

  var cols = {};
  var missing = [];
  Object.keys(spec).forEach(function (field) {
    var names = spec[field].map(norm);
    var idx = -1;
    for (var i = 0; i < names.length && idx < 0; i++) idx = normHeaders.indexOf(names[i]);
    if (idx >= 0) cols[field] = idx + 1;
    else if (required.indexOf(field) >= 0) missing.push(spec[field][0]);
  });

  if (missing.length) {
    throw new Error('「' + sheetName + '」第 1 列找不到標題：' + missing.join('、') +
      '（目前的標題：' + headers.filter(String).join('、') + '）');
  }
  return cols;
}

// 從「書名」那一欄最後一個有字的列往下寫，只寫有對應到的欄位
// （其他欄如果事先拉好了公式，getLastRow 會算到很下面，所以不用 getLastRow）
function writeRows(sheet, cols, rows) {
  if (!rows.length) return;
  var start = nextEmptyRow(sheet, cols.bookName);
  ensureRows(sheet, start + rows.length - 1);
  extendFormulas(sheet, start, cols, rows);
  Object.keys(cols).forEach(function (field) {
    var values = rows.map(function (r) { return [r[field] === undefined ? '' : r[field]]; });
    // 有些行沒有這一欄（例如登記表的「價格」只有運費行有）→ 只寫有資料的那幾格，其他格的公式不動
    if (rows.some(function (r) { return r[field] === undefined; })) {
      rows.forEach(function (r, i) {
        if (r[field] !== undefined) sheet.getRange(start + i, cols[field]).setValue(r[field]);
      });
      return;
    }
    sheet.getRange(start, cols[field], rows.length, 1).setValues(values);
  });
}

// 試算表的列不夠就在最後面加列（不然寫到超出範圍會出錯）
function ensureRows(sheet, lastRow) {
  var max = sheet.getMaxRows();
  if (lastRow > max) sheet.insertRowsAfter(max, lastRow - max);
}

// 要寫的那幾列，公式欄如果是空的，就從上面最近一個有公式的格子把公式接下來
// （運費那行的「價格」是直接寫數字，所以會跳過它，往上找真正的公式）
// 用 R1C1 格式複製，B3、D3 這種相對位置會自動變成新的那一列
var FORMULA_LOOKBACK = 30; // 往上找幾列
function extendFormulas(sheet, start, cols, rows) {
  var lastCol = sheet.getLastColumn();
  var from = Math.max(2, start - FORMULA_LOOKBACK);
  if (start <= from || lastCol < 1) return;
  var above = sheet.getRange(from, 1, start - from, lastCol).getFormulasR1C1();
  var target = sheet.getRange(start, 1, rows.length, lastCol);
  var tFormulas = target.getFormulas();
  var tValues = target.getValues();

  var fieldOfCol = {};
  Object.keys(cols).forEach(function (f) { fieldOfCol[cols[f]] = f; });

  for (var c = 1; c <= lastCol; c++) {
    var tpl = '';
    for (var r = above.length - 1; r >= 0 && !tpl; r--) tpl = above[r][c - 1];
    if (!tpl) continue;
    var field = fieldOfCol[c];
    for (var i = 0; i < rows.length; i++) {
      if (field && rows[i][field] !== undefined) continue;              // 這格等一下會寫資料
      if (tFormulas[i][c - 1] || tValues[i][c - 1] !== '') continue;   // 已經有公式或內容，不動
      sheet.getRange(start + i, c).setFormulaR1C1(tpl);
    }
  }
}

function nextEmptyRow(sheet, col) {
  var last = sheet.getLastRow();
  if (last < 2) return 2;
  var vals = sheet.getRange(2, col, last - 1, 1).getValues();
  for (var i = vals.length - 1; i >= 0; i--) {
    if (vals[i][0] !== '' && vals[i][0] !== null) return i + 3;
  }
  return 2;
}

// "1,200" → 1200；空白就留空白
function toNumber(v) {
  if (v === null || v === undefined || v === '') return '';
  var n = Number(String(v).replace(/[,，\s]/g, ''));
  return isNaN(n) ? v : n;
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// 測試用：手動執行，確認兩個分頁和標題都對得上（看「執行記錄」）
function testConnection() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var bookSheet = ss.getSheetByName('本子資訊');
  var regSheet = ss.getSheetByName('登記表');
  Logger.log('本子資訊: ' + (bookSheet ? '找到' : '沒找到'));
  Logger.log('登記表: ' + (regSheet ? '找到' : '沒找到'));
  if (bookSheet) Logger.log('本子資訊欄位: ' + JSON.stringify(findColumns(bookSheet, '本子資訊', BOOK_COLS, [])));
  if (regSheet) Logger.log('登記表欄位: ' + JSON.stringify(findColumns(regSheet, '登記表', REG_COLS, [])));
}
