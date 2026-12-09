// ※ 跟 ToranoanaShipping.gs、MelonShipping.gs 放在同一個 GAS 專案（會用到那兩個檔案裡的共用函式和設定）。
//   用時間觸發每小時跑 checkBoothShipping。

// ===== BOOTH 出貨追蹤 =====
// 抓「商品を発送しました [BOOTH]」的信 → 依「注文番号＋品名」在 BOOTH 表填 E 出貨日、F 追蹤號碼，
// 再到本子資訊用書名（＋店名）找 BOOTH 的那幾列填「出貨日」（BOOTH 的信沒有商品編號，只能比書名）
var BOOTH_SHIP_LABEL = "BOOTH出貨已處理";
var BOOTH_SHIP_COL = 5;   // BOOTH 表 E：出貨日
var BOOTH_TRACK_COL = 6;  // BOOTH 表 F：追蹤號碼

// 從出貨信內文拆出每張單：{ num, shop, shopHost, items:[{name, qty}] }，以及追蹤號碼
function parseBoothShipMail(body) {
  var m, tracks = [], heads = [], shops = [], hosts = [];
  var trackRe = /\[伝票番号\]\s*([0-9-]+)/g;
  while ((m = trackRe.exec(body)) !== null) tracks.push(m[1]);
  var shopRe = /\[ショップ名\]\s*([^\n]+)/g;
  while ((m = shopRe.exec(body)) !== null) shops.push({ at: m.index, v: m[1].trim() });
  var hostRe = /\[ショップURL\]\s*https?:\/\/([^\/\s]+)/g;
  while ((m = hostRe.exec(body)) !== null) hosts.push({ at: m.index, v: m[1].trim() });
  var headRe = /\[注文番号\]\s*(\d+)/g;
  while ((m = headRe.exec(body)) !== null) heads.push({ num: m[1], at: m.index });

  function lastBefore(list, at) {
    var v = "";
    list.forEach(function (x) { if (x.at < at) v = x.v; });
    return v;
  }

  var orders = heads.map(function (h, k) {
    var part = body.slice(h.at, k + 1 < heads.length ? heads[k + 1].at : body.length);
    var items = [];
    var detail = part.match(/\[発送詳細\][^\n]*\n([\s\S]*?)(?=\n[ \t　]*\n|\n\+|$)/);
    if (detail) {
      detail[1].split("\n").forEach(function (line) {
        var it = line.trim().match(/^(.+)\s+[xｘ×]\s*(\d+)\s*点$/);
        if (it) items.push({ name: it[1].trim(), qty: Number(it[2]) });
      });
    }
    return { num: h.num, shop: lastBefore(shops, h.at), shopHost: lastBefore(hosts, h.at), items: items };
  });
  return { orders: orders, track: tracks.join("、") };
}

function checkBoothShipping() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("BOOTH");
    if (!sheet || sheet.getLastRow() === 0) return;

    // 防摺疊：用信件 ID 記住處理過的信（newShipMessages 在 ToranoanaShipping.gs）
    var mails = newShipMessages("商品を発送しました [BOOTH]", "boothShipDone");
    if (!mails.length) return;
    var label = GmailApp.getUserLabelByName(BOOTH_SHIP_LABEL) || GmailApp.createLabel(BOOTH_SHIP_LABEL);

    // BOOTH 表：注文番号 → 還沒標出貨的列
    var data = sheet.getRange(1, 1, sheet.getLastRow(), BOOTH_TRACK_COL).getValues();
    var pending = {}, knownOrder = {};
    data.forEach(function (r, i) {
      if (!r[0]) return;
      var num = String(r[0]).trim();
      knownOrder[num] = true;
      if (r[BOOTH_SHIP_COL - 1]) return; // 已經標過出貨
      (pending[num] = pending[num] || []).push({ row: i + 1, keys: nameKeys(r[1]) });
    });

    var tz = Session.getScriptTimeZone();
    var shipped = [], missing = [];
    mails.forEach(function (x) {
      var mail = parseBoothShipMail(x.msg.getPlainBody());
      var date = Utilities.formatDate(x.msg.getDate(), tz, "yyyy/MM/dd");
      mail.orders.forEach(function (o) {
        var list = pending[o.num] || [];
        o.items.forEach(function (it) {
          // 同一張單裡挑品名最像的那列；品名對不太上、但這張單只剩一列又只寄一樣時，就是它
          var wants = nameKeys(it.name), best = -1, bestScore = 0;
          list.forEach(function (p, k) {
            var score = 0;
            p.keys.forEach(function (h) { wants.forEach(function (w) { score = Math.max(score, nameScore(h, w)); }); });
            if (score > bestScore) { best = k; bestScore = score; }
          });
          if (best < 0 && list.length === 1 && o.items.length === 1) best = 0;
          if (best < 0) {
            if (!knownOrder[o.num] || list.length) missing.push(o.num + " " + it.name);
            return; // 這張單都標完了 → 已處理過，不用報
          }
          var p = list.splice(best, 1)[0];
          sheet.getRange(p.row, BOOTH_SHIP_COL, 1, 2).setValues([[date, mail.track]]);
          shipped.push({ name: it.name, date: date, shop: o.shop, shopHost: o.shopHost });
        });
      });
    });

    var notFound = markBookShippedByName(shipped, /booth\.pm/); // 在 MelonShipping.gs
    rememberShipMessages("boothShipDone", mails, label);      // 寫完才記成處理過
    Logger.log("出貨信 " + mails.length + " 封：BOOTH 表標了 " + shipped.length + " 本，本子資訊標了 " + (shipped.length - notFound.length) + " 列");
    if (missing.length) Logger.log("BOOTH 表裡找不到（可能下單信沒抓到）：\n" + missing.join("\n"));
    if (notFound.length) Logger.log("本子資訊對不到書名（請手動填出貨日）：\n" + notFound.join("\n"));
  } finally {
    lock.releaseLock();
  }
}
